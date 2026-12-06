import * as fc from "fast-check";
import { expect, test } from "vitest";

import { rowDates, writtenOn } from "./commit-dates";

const dates = rowDates("en-GB", "UTC");

// The time in UTC, in seconds since 1970.
function at(year: number, month: number, day: number, hours: number, minutes: number): number {
  return Date.UTC(year, month - 1, day, hours, minutes) / 1000;
}

// Sunday 6 December 2026, at noon in UTC, in milliseconds since 1970.
const sunday = at(2026, 12, 6, 12, 0) * 1000;

test.each([
  ["today", at(2026, 12, 6, 10, 57), "10:57"],
  ["today, as it starts", at(2026, 12, 6, 0, 0), "00:00"],
  ["today, later than now", at(2026, 12, 6, 23, 59), "23:59"],
  ["yesterday, as it ends", at(2026, 12, 5, 23, 59), "Sat 23:59"],
  ["six days before, in the month before", at(2026, 11, 30, 9, 5), "Mon 09:05"],
  ["seven days before", at(2026, 11, 29, 23, 59), "29 Nov"],
  ["in another year", at(2025, 11, 28, 9, 5), "28 Nov 2025"],
  ["tomorrow", at(2026, 12, 7, 9, 5), "7 Dec"],
  ["next year", at(2027, 1, 1, 9, 5), "1 Jan 2027"],
])("a commit's row dates one written %s as Sublime Merge does", (_, time, written) => {
  expect(writtenOn(time, sunday, dates)).toBe(written);
});

test("a commit's row names the year of one written in the last week only once it's more than six days before", () => {
  const now = at(2027, 1, 2, 10, 0) * 1000;

  expect(writtenOn(at(2026, 12, 31, 18, 0), now, dates)).toBe("Thu 18:00");
  expect(writtenOn(at(2026, 12, 20, 18, 0), now, dates)).toBe("20 Dec 2026");
});

test("a commit's row dates one by the day it was written in the time zone", () => {
  const time = at(2026, 12, 5, 23, 30);
  const now = at(2026, 12, 6, 0, 30) * 1000;

  expect(writtenOn(time, now, dates)).toBe("Sat 23:30");
  expect(writtenOn(time, now, rowDates("en-GB", "Asia/Tokyo"))).toBe("08:30");
  expect(writtenOn(at(2026, 12, 6, 7, 0), at(2026, 12, 6, 9, 0) * 1000, dates)).toBe("07:00");
  expect(
    writtenOn(
      at(2026, 12, 6, 7, 0),
      at(2026, 12, 6, 9, 0) * 1000,
      rowDates("en-GB", "America/Los_Angeles"),
    ),
  ).toBe("Sat 23:00");
});

test.each([
  ["today", at(2026, 12, 5, 23, 30), "08:30"],
  ["in the six days before", at(2026, 12, 5, 14, 0), "Sat 23:00"],
  ["more than six days before", at(2026, 11, 28, 20, 0), "29 Nov"],
  ["in a year that starts later than in UTC", at(2025, 12, 31, 20, 0), "1 Jan"],
  ["in another year", at(2025, 11, 28, 20, 0), "29 Nov 2025"],
])("a commit's row dates one written %s as the time zone has it", (_, time, written) => {
  expect(writtenOn(time, at(2026, 12, 6, 12, 0) * 1000, rowDates("en-GB", "Asia/Tokyo"))).toBe(
    written,
  );
});

test("a commit's row dates one by its day in a locale that writes its numbers in other digits", () => {
  const arabic = rowDates("ar-EG", "UTC");

  expect(writtenOn(at(2026, 12, 6, 10, 57), sunday, arabic)).toBe("١٠:٥٧ ص");
  expect(writtenOn(at(2026, 11, 29, 9, 5), sunday, arabic)).toBe("٢٩ نوفمبر");
});

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sept",
  "Oct",
  "Nov",
  "Dec",
];

const dayLength = 24 * 60 * 60 * 1000;

// How a commit's row dates one written at the time, in milliseconds since 1970, as of `now`, in
// en-GB and UTC, by the days since 1970 and their names.
function modelOf(time: number, now: number): string {
  const written = new Date(time);
  const before = Math.floor(now / dayLength) - Math.floor(time / dayLength);
  const clock = `${String(written.getUTCHours()).padStart(2, "0")}:${String(written.getUTCMinutes()).padStart(2, "0")}`;
  const day = `${written.getUTCDate()} ${months[written.getUTCMonth()] ?? ""}`;

  if (before === 0) {
    return clock;
  }

  if (before > 0 && before < 7) {
    return `${weekdays[written.getUTCDay()] ?? ""} ${clock}`;
  }

  return written.getUTCFullYear() === new Date(now).getUTCFullYear()
    ? day
    : `${day} ${written.getUTCFullYear()}`;
}

// A time to the minute between 1971 and 2099, in milliseconds since 1970.
const minute = fc.integer({ min: 525_600, max: 68_000_000 }).map((minutes) => minutes * 60_000);

// A time to the minute, and another, as often as not in the fortnight either side of it.
const times = minute.chain((now) =>
  fc.tuple(
    fc.constant(now),
    fc.oneof(
      fc
        .integer({ min: -14 * 24 * 60, max: 14 * 24 * 60 })
        .map((minutes) => now + minutes * 60_000),
      minute,
    ),
  ),
);

test("a commit's row says the time of one written today, the weekday too in the six days before, and else its day, with its year where it's another", () => {
  fc.assert(
    fc.property(times, ([now, time]) => {
      expect(writtenOn(time / 1000, now, dates)).toBe(modelOf(time, now));
    }),
    {
      examples: [
        [[sunday, at(2026, 11, 29, 23, 59) * 1000]],
        [[sunday, at(2026, 11, 30, 0, 0) * 1000]],
        [[sunday, at(2026, 12, 6, 0, 0) * 1000]],
        [[sunday, at(2026, 12, 7, 0, 0) * 1000]],
      ],
    },
  );
});
