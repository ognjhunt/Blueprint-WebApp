/**
 * Two kinds of date, never mixed.
 *
 * A calendar date a person picked ("2026-12-22": a start date, a visit day) has no time zone: it reads as that date
 * everywhere. A moment (a press, a posting) reads as the day it was where it is read: a page leaves the zone out and gets
 * the reader's own; an email, a PDF or a page the server writes cannot know it, and passes `SERVER_ZONE`.
 */
export const SERVER_ZONE = "America/New_York";

/** A "YYYY-MM-DD" date in words; anything else comes back as it was. */
export function calendarDateInWords(date: string, words: Intl.DateTimeFormatOptions): string {
  const day = new Date(`${date}T00:00:00.000Z`);
  return Number.isNaN(day.getTime()) ? date : day.toLocaleDateString("en-US", { ...words, timeZone: "UTC" });
}

/** The day of an instant, in words; null when it does not read. */
export function momentInWords(value: string | number, words: Intl.DateTimeFormatOptions, timeZone?: string): string | null {
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at.toLocaleDateString("en-US", { ...words, ...(timeZone ? { timeZone } : {}) });
}
