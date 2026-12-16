import { BOLIVIA_TIME_ZONE, boliviaDate, boliviaDayStart, isBoliviaWeekend } from "../../bolivia-calendar.js";
import { ValidationError } from "../../middleware/api-errors.js";
import { isCalendarDate } from "../../middleware/validation.js";

export const ORDER_TIME_ZONE = BOLIVIA_TIME_ZONE;
const minute = 60_000;
const latestCloseTime = 19 * 60 * minute;

function readTime(value, name) {
  if (value.length !== 5 || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new Error(`${name} debe tener formato HH:mm en hora de Bolivia.`);
  }
  const [hours, minutes] = value.split(":").map(Number);
  return (hours * 60 + minutes) * minute;
}

function readInteger(value, name, min, max = Number.MAX_SAFE_INTEGER) {
  const number = Number(value);
  if (!value || /\D/.test(value) || !Number.isSafeInteger(number) || number < min || number > max) {
    throw new Error(`${name} debe ser un entero entre ${min} y ${max}.`);
  }
  return number;
}

export function occupiedOrders(start, end) {
  return {
    requestedFor: { gte: new Date(start), lt: new Date(end) },
    orderStatus: { not: "cancelled" },
  };
}

export function createOrderSchedule(env = process.env) {
  const openTime = readTime(env.ORDER_OPEN_TIME ?? "11:00", "ORDER_OPEN_TIME");
  const closeTime = env.ORDER_CLOSE_TIME == null
    ? latestCloseTime
    : Math.min(readTime(env.ORDER_CLOSE_TIME, "ORDER_CLOSE_TIME"), latestCloseTime);
  if (openTime >= closeTime) throw new Error("ORDER_OPEN_TIME debe ser anterior a ORDER_CLOSE_TIME.");

  const interval = readInteger(env.ORDER_SLOT_INTERVAL_MINUTES ?? "30", "ORDER_SLOT_INTERVAL_MINUTES", 1, 1440) * minute;
  const notice = readInteger(env.ORDER_MIN_NOTICE_MINUTES ?? "30", "ORDER_MIN_NOTICE_MINUTES", 0);
  const capacity = readInteger(env.ORDER_SLOT_CAPACITY ?? "5", "ORDER_SLOT_CAPACITY", 1);

  function businessDay(date) {
    const { midnight, offset } = boliviaDayStart(date);
    return { midnight, offset, opensAt: midnight + openTime, closesAt: midnight + closeTime };
  }

  function hasNotice(start, now) {
    return start > now && (start - now) / minute >= notice;
  }

  function requireSlot(requestedFor, now) {
    const start = requestedFor.getTime();
    const date = hasNotice(start, now) ? boliviaDate(requestedFor) : null;
    if (isCalendarDate(date)) {
      if (!isBoliviaWeekend(date)) {
        throw new ValidationError([{
          field: "requestedFor", message: "Las entregas solo se programan para sábados y domingos en hora de Bolivia.",
        }]);
      }
      const { opensAt, closesAt } = businessDay(date);
      if (start >= opensAt && start < closesAt && (start - opensAt) % interval === 0) {
        return { start, end: Math.min(start + interval, closesAt) };
      }
    }
    throw new ValidationError([{
      field: "requestedFor", message: "Elige una franja futura dentro del horario de Bolivia con la anticipación requerida.",
    }]);
  }

  async function getAvailability(db, date, now) {
    if (!isCalendarDate(date)) {
      throw new ValidationError([{ field: "date", message: "Indica una fecha válida en formato YYYY-MM-DD." }]);
    }
    const isOpenDay = isBoliviaWeekend(date);
    if (!isOpenDay || date < boliviaDate(new Date(now))) return { isOpenDay, slots: [] };

    const { midnight, offset, opensAt, closesAt } = businessDay(date);
    const starts = [];
    for (let start = opensAt; start < closesAt; start += interval) {
      if (hasNotice(start, now)) starts.push(start);
    }
    if (starts.length === 0) return { isOpenDay, slots: [] };

    const orders = await db.order.findMany({
      where: occupiedOrders(starts[0], closesAt), select: { requestedFor: true },
    });
    const counts = new Map();
    for (const { requestedFor } of orders) {
      const start = opensAt + Math.floor((requestedFor.getTime() - opensAt) / interval) * interval;
      counts.set(start, (counts.get(start) ?? 0) + 1);
    }
    const slots = starts.filter((start) => (counts.get(start) ?? 0) < capacity).map((start) => {
      const localTime = new Date(start - midnight).toISOString().slice(11, 19);
      return { requestedFor: `${date}T${localTime}${offset}` };
    });
    return { isOpenDay, slots };
  }

  return { capacity, getAvailability, requireSlot };
}
