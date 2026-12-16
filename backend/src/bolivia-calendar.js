export const BOLIVIA_TIME_ZONE = "America/La_Paz";

const calendarDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: BOLIVIA_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});
const offsetFormatter = new Intl.DateTimeFormat("en", {
  timeZone: BOLIVIA_TIME_ZONE, timeZoneName: "longOffset",
});

export function boliviaDate(instant) {
  return calendarDate.format(instant);
}

export function isBoliviaWeekend(date) {
  // La fecha ya corresponde al calendario boliviano. UTC evita reinterpretarla en la zona del proceso.
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}

export function boliviaDayStart(date) {
  const offset = offsetFormatter.formatToParts(new Date(`${date}T12:00:00Z`))
    .find(({ type }) => type === "timeZoneName").value.slice(3);
  return { midnight: Date.parse(`${date}T00:00:00${offset}`), offset };
}
