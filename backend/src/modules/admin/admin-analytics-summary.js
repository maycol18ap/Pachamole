import { PaymentStatus } from "@prisma/client";
import { BOLIVIA_TIME_ZONE, boliviaDate, boliviaDayStart } from "../../bolivia-calendar.js";
import { ValidationError } from "../../middleware/api-errors.js";

const periodDays = new Map([["today", 1], ["7d", 7], ["30d", 30]]);
const batchSize = 1000;

function shiftDate(date, days) {
  const calendar = new Date(`${date}T00:00:00Z`);
  calendar.setUTCDate(calendar.getUTCDate() + days);
  return calendar.toISOString().slice(0, 10);
}

export function analyticsWindow(period, now) {
  const days = periodDays.get(period);
  if (!days) {
    throw new ValidationError([{ field: "period", message: "Elige today, 7d o 30d." }]);
  }
  const endDate = boliviaDate(now);
  const startDate = shiftDate(endDate, 1 - days);
  const previousStart = shiftDate(startDate, -days);
  const atMidnight = (date) => new Date(boliviaDayStart(date).midnight);
  return {
    dates: Array.from({ length: days }, (_, day) => shiftDate(startDate, day)),
    current: { startDate, endDate },
    previous: { startDate: previousStart, endDate: shiftDate(startDate, -1) },
    startAt: atMidnight(startDate),
    endAt: atMidnight(shiftDate(endDate, 1)),
    previousStartAt: atMidnight(previousStart),
  };
}

function emptyTotals() {
  return { foodTotalMinor: 0, orderCount: 0, quantity: 0 };
}

function countOrder(totals, foodTotalMinor, quantity) {
  totals.foodTotalMinor += foodTotalMinor;
  totals.orderCount += 1;
  totals.quantity += quantity;
}

function withAverage(totals) {
  return {
    ...totals,
    averageTicketMinor: totals.orderCount ? Math.round(totals.foodTotalMinor / totals.orderCount) : 0,
  };
}

export async function summarizeSales(db, period, now = new Date()) {
  const range = analyticsWindow(period, now);

  return db.$transaction(async (tx) => {
    const current = emptyTotals();
    const previous = emptyTotals();
    const daily = new Map(range.dates.map((date) => [date, 0]));
    const universities = new Map();
    const products = new Map();
    let lastOrderId;

    while (true) {
      const payments = await tx.payment.findMany({
        where: {
          paymentStatus: PaymentStatus.verified,
          verifiedAt: { gte: range.previousStartAt, lt: range.endAt },
          ...(lastOrderId && { orderId: { gt: lastOrderId } }),
        },
        orderBy: { orderId: "asc" },
        take: batchSize,
        select: {
          orderId: true,
          verifiedAt: true,
          order: { select: {
            foodTotalMinor: true,
            university: { select: { slug: true, name: true } },
            items: { select: { productId: true, quantity: true, lineTotalMinor: true } },
          } },
        },
      });

      for (const { verifiedAt, order } of payments) {
        const { foodTotalMinor, items, university } = order;
        const quantity = items.reduce((total, item) => total + item.quantity, 0);
        if (verifiedAt < range.startAt) {
          countOrder(previous, foodTotalMinor, quantity);
          continue;
        }

        countOrder(current, foodTotalMinor, quantity);
        const date = boliviaDate(verifiedAt);
        daily.set(date, daily.get(date) + foodTotalMinor);

        if (!universities.has(university.slug)) {
          universities.set(university.slug, { universityId: university.slug, name: university.name, ...emptyTotals() });
        }
        countOrder(universities.get(university.slug), foodTotalMinor, quantity);

        for (const item of items) {
          if (!products.has(item.productId)) {
            products.set(item.productId, { productId: item.productId, quantity: 0, foodTotalMinor: 0 });
          }
          const product = products.get(item.productId);
          product.quantity += item.quantity;
          product.foodTotalMinor += item.lineTotalMinor;
        }
      }

      if (payments.length < batchSize) break;
      lastOrderId = payments.at(-1).orderId;
    }

    const topProducts = [...products.values()]
      .sort((a, b) => b.quantity - a.quantity || a.productId.localeCompare(b.productId)).slice(0, 5);
    const catalog = topProducts.length ? await tx.product.findMany({
      where: { id: { in: topProducts.map(({ productId }) => productId) } },
      select: { id: true, name: true },
    }) : [];
    const productNames = new Map(catalog.map(({ id, name }) => [id, name]));

    return {
      period,
      timeZone: BOLIVIA_TIME_ZONE,
      current: { ...range.current, totals: withAverage(current) },
      previous: { ...range.previous, totals: withAverage(previous) },
      daily: [...daily].map(([date, foodTotalMinor]) => ({ date, foodTotalMinor })),
      universities: [...universities.values()]
        .sort((a, b) => b.foodTotalMinor - a.foodTotalMinor || a.universityId.localeCompare(b.universityId)),
      topProducts: topProducts.map((product) => ({ ...product, name: productNames.get(product.productId) ?? null })),
    };
  }, { isolationLevel: "RepeatableRead" });
}
