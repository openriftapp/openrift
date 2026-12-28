/**
 * Coercers for untyped JSON read from third-party APIs. Each returns `null`
 * for anything outside its shape, so a projection can drop or default a field.
 */

import { isRecord } from "@openrift/shared/type-guards";

export function record(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

/** Trimmed non-empty string without NUL, which Postgres rejects; a finite number is stringified. */
export function text(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.replaceAll("\0", "").trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

const MAX_URL_LENGTH = 2000;

/** An absolute http(s) URL without credentials; one published without a scheme gets https. */
export function webUrl(value: unknown): string | null {
  const raw = text(value);
  if (raw === null || /\s/u.test(raw)) {
    return null;
  }
  const url = URL.parse(/^[a-z][a-z\d+.-]*:\/\//iu.test(raw) ? raw : `https://${raw}`);
  if (url === null || !/^https?:$/u.test(url.protocol) || !url.hostname.includes(".")) {
    return null;
  }
  if (url.username !== "" || url.password !== "") {
    return null;
  }
  return url.href.length <= MAX_URL_LENGTH ? url.href : null;
}

const MAX_EMAIL_LENGTH = 320;

export function email(value: unknown): string | null {
  const raw = text(value);
  return raw !== null && raw.length <= MAX_EMAIL_LENGTH && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(raw)
    ? raw
    : null;
}

export function latitude(value: unknown): number | null {
  const n = coord(value);
  return n !== null && n >= -90 && n <= 90 ? n : null;
}

export function longitude(value: unknown): number | null {
  const n = coord(value);
  return n !== null && n >= -180 && n <= 180 ? n : null;
}

export function count(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

export function coord(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function fraction(value: unknown): number | null {
  const raw = typeof value === "string" ? text(value) : value;
  const n = typeof raw === "string" ? Number(raw) : raw;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
}

export function sourceId(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

export function instant(value: unknown): Date | null {
  const raw = text(value);
  if (raw === null) {
    return null;
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const MAX_RECORDED_ERRORS = 50;

export function recordCapped(
  errors: string[],
  messages: readonly string[],
  cap = MAX_RECORDED_ERRORS,
): void {
  for (const message of messages) {
    if (errors.length >= cap) {
      return;
    }
    errors.push(message);
  }
}
