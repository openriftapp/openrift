import { formatDay } from "./format-date.js";

/** Cards a store without Store Pro can have on each of its two lists. */
export const FREE_LIST_CARDS_MAX = 250;

const FREE_MONTHS = 3;

/** Set in the site settings, `YYYY-MM-DD`. Until that day every store has Store Pro. */
export const STORE_PRO_START_SETTING = "store-pro-starts-on";

export type StoreProStatus = "not-started" | "trial" | "paid" | "free";

export interface StorePro {
  status: StoreProStatus;
  /** Last day with Store Pro, `YYYY-MM-DD`; null without one or while no end is known. */
  lastDay: string | null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/u;

function isDay(value: string): boolean {
  return DAY.test(value) && formatDay(value) === value;
}

/** The day before the same day three months on, or that month's last day when it is shorter. */
export function trialLastDay(firstDay: string): string {
  const [year = 0, month = 1, day = 1] = firstDay.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month - 1 + FREE_MONTHS + 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(year, month - 1 + FREE_MONTHS, Math.min(day, daysInMonth) - 1));
  return formatDay(end);
}

/** A start that is missing or no date locks nobody out. All days are `YYYY-MM-DD`. */
export function storeProOf(input: {
  startsOn: string | null;
  managedSince: string;
  paidUntil: string | null;
  today: string;
}): StorePro {
  const { startsOn, managedSince, paidUntil, today } = input;
  if (startsOn === null || !isDay(startsOn) || today < startsOn) {
    return { status: "not-started", lastDay: null };
  }
  const trialEnd = trialLastDay(managedSince > startsOn ? managedSince : startsOn);
  if (paidUntil !== null && paidUntil >= today && paidUntil > trialEnd) {
    return { status: "paid", lastDay: paidUntil };
  }
  return today <= trialEnd
    ? { status: "trial", lastDay: trialEnd }
    : { status: "free", lastDay: null };
}
