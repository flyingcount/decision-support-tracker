import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  buildDueReviewList,
  buildReviewIcs,
  classifyReviewDue,
  daysUntil,
  defaultReviewDate,
  parseIsoDate,
  todayIso,
} from "@/domain/review-schedule";

describe("dates", () => {
  it("parses only real YYYY-MM-DD dates", () => {
    expect(parseIsoDate("2026-12-14")).not.toBeNull();
    expect(parseIsoDate("2026-02-29")).toBeNull();
    expect(parseIsoDate("2026-1-1")).toBeNull();
  });

  it("does day arithmetic across month/year ends", () => {
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysUntil("2027-01-01", "2026-12-14")).toBe(18);
    expect(defaultReviewDate("2026-12-14")).toBe("2027-03-14");
  });

  it("todayIso uses the London calendar date", () => {
    // 23:30 UTC on 30 June is already 1 July in London (BST)
    expect(todayIso(new Date("2026-06-30T23:30:00Z"))).toBe("2026-07-01");
    expect(todayIso(new Date("2026-12-14T23:30:00Z"))).toBe("2026-12-14");
  });
});

describe("due classification", () => {
  it("classifies overdue, due soon and upcoming", () => {
    expect(classifyReviewDue("2026-12-13", "2026-12-14")).toBe("overdue");
    expect(classifyReviewDue("2026-12-14", "2026-12-14")).toBe("due_soon");
    expect(classifyReviewDue("2026-12-28", "2026-12-14")).toBe("due_soon");
    expect(classifyReviewDue("2026-12-29", "2026-12-14")).toBe("upcoming");
  });

  it("sorts most overdue first and drops upcoming unless asked", () => {
    const items = [
      { decisionId: "a", question: "A", reviewDueAt: "2027-03-01" },
      { decisionId: "b", question: "B", reviewDueAt: "2026-12-01" },
      { decisionId: "c", question: "C", reviewDueAt: "2026-12-20" },
      { decisionId: "d", question: "D", reviewDueAt: "bad" },
    ];
    expect(buildDueReviewList(items, "2026-12-14").map((i) => i.decisionId)).toEqual(["b", "c"]);
    expect(
      buildDueReviewList(items, "2026-12-14", { includeUpcoming: true }).map((i) => [i.decisionId, i.state]),
    ).toEqual([
      ["b", "overdue"],
      ["c", "due_soon"],
      ["a", "upcoming"],
    ]);
    expect(buildDueReviewList(items, "2026-12-14", { soonDays: 0 })).toHaveLength(1);
  });
});

describe("buildReviewIcs", () => {
  const ics = buildReviewIcs({
    uid: "review-1@test",
    title: "Review decision: Retainers, or projects; really?",
    description: "Expected: steady income\nConfidence: 70%",
    dueDate: "2027-06-14",
    url: "https://example.test/decisions/1/review",
    now: new Date("2026-12-14T10:00:00Z"),
  });

  it("produces an all-day VEVENT with escaped text and CRLF endings", () => {
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270614");
    expect(ics).toContain("DTEND;VALUE=DATE:20270615");
    expect(ics).toContain("DTSTAMP:20261214T100000Z");
    expect(ics).toContain("SUMMARY:Review decision: Retainers\\, or projects\\; really?");
    expect(ics).toContain("Expected: steady income\\nConfidence: 70%");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("folds long lines to 75 octets", () => {
    const long = buildReviewIcs({ uid: "u", title: "x".repeat(200), description: "d", dueDate: "2027-01-01" });
    for (const line of long.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
  });

  it("rejects invalid dates", () => {
    expect(() => buildReviewIcs({ uid: "u", title: "t", description: "d", dueDate: "nope" })).toThrow();
  });
});
