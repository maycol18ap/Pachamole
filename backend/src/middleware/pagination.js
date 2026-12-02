function readInteger(value, { field, fallback, min, max }, details) {
  if (value === undefined) return fallback;

  const number = typeof value === "string" && value !== "" && !/\D/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    const message = field === "limit"
      ? "Debe ser un entero entre 1 y 100."
      : "Debe ser un entero no negativo representable con precisión.";
    details.push({ field, message });
  }
  return number;
}

export function readPagination(query, details) {
  const limit = readInteger(query.limit, { field: "limit", fallback: 50, min: 1, max: 100 }, details);
  const offset = readInteger(query.offset, {
    field: "offset", fallback: 0, min: 0, max: Number.MAX_SAFE_INTEGER,
  }, details);
  return { limit, offset };
}
