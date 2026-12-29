/** One month as rows of a calendar, for picking a day. Pure; days stay plain `YYYY-MM-DD` strings. */
import { addDays, weekDays, weekStartOf, weekday, type IsoDay, type WeekStart } from './dates';

/** "2026-12". */
export type IsoMonth = string;
export type DayBounds = { min: IsoDay; max: IsoDay };

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const monthOf = (day: IsoDay): IsoMonth => day.slice(0, 7);

export function shiftMonth(month: IsoMonth, by: number): IsoMonth {
  const i = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
}

/** "December 2026". */
export const monthTitle = (month: IsoMonth) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** "Tuesday, December 29, 2026". */
export const spokenDay = (day: IsoDay) => `${WEEKDAYS[weekday(day)]}, ${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}, ${day.slice(0, 4)}`;

/** The month's weeks, seven cells each; null for cells that belong to a neighbouring month. */
export function monthGrid(month: IsoMonth, weekStart: WeekStart): (IsoDay | null)[][] {
  const rows: (IsoDay | null)[][] = [];
  for (let start = weekStartOf(`${month}-01`, weekStart); monthOf(start) <= month; start = addDays(start, 7)) {
    rows.push(weekDays(start).map((d) => (monthOf(d) === month ? d : null)));
  }
  return rows;
}

export const inBounds = (day: IsoDay, { min, max }: DayBounds) => day >= min && day <= max;

/** The month to open on: the chosen day's, else the one holding today, or the nearest that can be picked from. */
export function openingMonth(value: IsoDay | null, today: IsoDay, { min, max }: DayBounds): IsoMonth {
  const day = value ?? today;
  return monthOf(day < min ? min : day > max ? max : day);
}
