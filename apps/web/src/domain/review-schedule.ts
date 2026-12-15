/** Review scheduling helpers: due-date classification and .ics export (pure). */

export type ReviewDueState = "overdue" | "due_soon" | "upcoming";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Parse a YYYY-MM-DD string into a UTC-midnight timestamp, or null if invalid. */
export function parseIsoDate(value: string): number | null {
  const m = ISO_DATE.exec(value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ts = Date.UTC(y, mo - 1, d);
  const check = new Date(ts);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return ts;
}

/** Today's date as YYYY-MM-DD in the given IANA time zone (default Europe/London). */
export function todayIso(now: Date = new Date(), timeZone = "Europe/London"): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return parts; // en-CA formats as YYYY-MM-DD
}

export function addDaysIso(date: string, days: number): string {
  const ts = parseIsoDate(date);
  if (ts === null) throw new Error(`Invalid date: ${date}`);
  return new Date(ts + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `today` until `due` (negative when overdue). */
export function daysUntil(due: string, today: string): number {
  const a = parseIsoDate(due);
  const b = parseIsoDate(today);
  if (a === null || b === null) throw new Error("Invalid date");
  return Math.round((a - b) / DAY_MS);
}

export function classifyReviewDue(due: string, today: string, soonDays = 14): ReviewDueState {
  const days = daysUntil(due, today);
  if (days < 0) return "overdue";
  if (days <= soonDays) return "due_soon";
  return "upcoming";
}

export const DEFAULT_REVIEW_DAYS = 90;

export function defaultReviewDate(today: string, days = DEFAULT_REVIEW_DAYS): string {
  return addDaysIso(today, days);
}

export type DueReviewItem = {
  decisionId: string;
  question: string;
  reviewDueAt: string;
};

export type ClassifiedDueReview = DueReviewItem & { state: ReviewDueState; daysUntil: number };

/** Classify and sort (most overdue first). Items beyond the soon window are dropped unless includeUpcoming. */
export function buildDueReviewList(
  items: DueReviewItem[],
  today: string,
  options: { soonDays?: number; includeUpcoming?: boolean } = {},
): ClassifiedDueReview[] {
  const soonDays = options.soonDays ?? 14;
  return items
    .filter((i) => parseIsoDate(i.reviewDueAt) !== null)
    .map((i) => ({
      ...i,
      state: classifyReviewDue(i.reviewDueAt, today, soonDays),
      daysUntil: daysUntil(i.reviewDueAt, today),
    }))
    .filter((i) => options.includeUpcoming || i.state !== "upcoming")
    .sort((a, b) => a.daysUntil - b.daysUntil);
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Fold lines longer than 75 octets per RFC 5545. */
function foldLine(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const ch of line) {
    const len = new TextEncoder().encode(ch).length;
    const limit = out.length === 0 ? 75 : 74;
    if (currentBytes + len > limit) {
      out.push(current);
      current = "";
      currentBytes = 0;
    }
    current += ch;
    currentBytes += len;
  }
  out.push(current);
  return out.join("\r\n ");
}

function icsDate(date: string): string {
  return date.replace(/-/g, "");
}

function icsTimestamp(now: Date): string {
  return now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** A single all-day VEVENT reminding the operator to review a decision. */
export function buildReviewIcs(input: {
  uid: string;
  title: string;
  description: string;
  dueDate: string;
  url?: string;
  now?: Date;
}): string {
  if (parseIsoDate(input.dueDate) === null) throw new Error("Invalid review date");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Decision Council OS//Review reminder//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${input.uid}`,
    `DTSTAMP:${icsTimestamp(input.now ?? new Date())}`,
    `DTSTART;VALUE=DATE:${icsDate(input.dueDate)}`,
    `DTEND;VALUE=DATE:${icsDate(addDaysIso(input.dueDate, 1))}`,
    `SUMMARY:${escapeIcsText(input.title)}`,
    `DESCRIPTION:${escapeIcsText(input.description)}`,
    ...(input.url ? [`URL:${input.url}`] : []),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:PT9H",
    `DESCRIPTION:${escapeIcsText(input.title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
