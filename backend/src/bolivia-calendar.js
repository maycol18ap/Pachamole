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

export function boliviaDayStart(date) {
  const offset = offsetFormatter.formatToParts(new Date(`${date}T12:00:00Z`))
    .find(({ type }) => type === "timeZoneName").value.slice(3);
  return { midnight: Date.parse(`${date}T00:00:00${offset}`), offset };
}
