import type { StoreHoursSlot, StoreOpeningHours } from "@openrift/shared/contracts/stores";

import { DATE_WORDS } from "@/lib/date-words";
import { m } from "@/paraglide/messages.js";

export const EMPTY_WEEK: StoreOpeningHours = [[], [], [], [], [], [], []];

/** `day` counts from Monday. */
export function storeDayName(day: number): string {
  return DATE_WORDS.weekdayName((day + 1) % 7);
}

export interface HoursRow {
  firstDay: number;
  lastDay: number;
  slots: StoreHoursSlot[];
}

function slotsKey(slots: readonly StoreHoursSlot[]): string {
  return slots.map((slot) => `${slot.from}-${slot.to}`).join(",");
}

/** Neighbouring days with the same hours share a row. */
export function hoursRows(week: StoreOpeningHours): HoursRow[] {
  const rows: HoursRow[] = [];
  week.forEach((slots, day) => {
    const last = rows.at(-1);
    if (last !== undefined && slotsKey(last.slots) === slotsKey(slots)) {
      last.lastDay = day;
    } else {
      rows.push({ firstDay: day, lastDay: day, slots });
    }
  });
  return rows;
}

export function hoursRowDays({ firstDay, lastDay }: HoursRow): string {
  return firstDay === lastDay
    ? storeDayName(firstDay)
    : m.stores_hours_day_range({ from: storeDayName(firstDay), to: storeDayName(lastDay) });
}

export function hoursRowTimes({ slots }: HoursRow): string {
  return slots.length === 0
    ? m.stores_hours_closed()
    : slots.map((slot) => `${slot.from}–${slot.to}`).join(", ");
}

/** By the viewer's clock, which is the store's for anyone near it. */
export function hoursToday(week: StoreOpeningHours): string {
  const day = (new Date().getDay() + 6) % 7;
  return hoursRowTimes({ firstDay: day, lastDay: day, slots: week[day] ?? [] });
}
