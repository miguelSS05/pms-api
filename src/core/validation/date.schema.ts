import { z } from 'zod';

const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const candidate = new Date(Date.UTC(year, month - 1, day));
  return (
    candidate.getUTCFullYear() === year &&
    candidate.getUTCMonth() === month - 1 &&
    candidate.getUTCDate() === day
  );
}

export function isValidIsoDateString(value: string): boolean {
  const dateOnlyMatch = ISO_DATE_ONLY_REGEX.exec(value);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    return isValidCalendarDate(year, month, day);
  }

  const dateTimeMatch = ISO_DATETIME_REGEX.exec(value);
  if (dateTimeMatch) {
    const year = Number(dateTimeMatch[1]);
    const month = Number(dateTimeMatch[2]);
    const day = Number(dateTimeMatch[3]);
    const hours = Number(dateTimeMatch[4]);
    const minutes = Number(dateTimeMatch[5]);
    const seconds = Number(dateTimeMatch[6]);

    if (hours > 23 || minutes > 59 || seconds > 59) {
      return false;
    }

    if (!isValidCalendarDate(year, month, day)) {
      return false;
    }

    return !Number.isNaN(Date.parse(value));
  }

  return false;
}

export function isoDateStringSchema(fieldName: string): z.ZodEffects<z.ZodString, string, string> {
  return z
    .string({
      required_error: `${fieldName} is required`,
      invalid_type_error: `${fieldName} must be an ISO 8601 date string (YYYY-MM-DD or YYYY-MM-DDTHH:mm:ssZ)`,
    })
    .trim()
    .refine(isValidIsoDateString, {
      message: `${fieldName} must be a valid ISO 8601 date (YYYY-MM-DD or YYYY-MM-DDTHH:mm:ssZ)`,
    });
}
