import { ValidationError } from "./api-errors.js";

export function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isNonEmptyText(value, maxLength) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maxLength;
}

export function isLocalPhone(value) {
  return typeof value === "string" && value.length === 8 && /^\d{8}$/.test(value);
}

export function isPositiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

export function isCalendarDate(value) {
  if (typeof value !== "string" || value.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isDateTimeWithOffset(value) {
  if (typeof value !== "string") {
    return false;
  }
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  return Boolean(match && match[0] === value && isCalendarDate(match[1]));
}

export function validateJsonObject(validateFields) {
  return (req, _res, next) => {
    const details = isObject(req.body)
      ? validateFields(req.body)
      : [{ field: "body", message: "Debe ser un objeto JSON." }];

    return details.length > 0 ? next(new ValidationError(details)) : next();
  };
}
