import { expect, test } from "vitest";

import { agoLabel, agoWithin } from "./ago";

test("how long ago something was is said in whole minutes, hours, days, months or years, and as just now under a minute", () => {
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const year = 365.25 * day;
  const month = year / 12;

  const said: [number, string][] = [
    [-minute, "Just now"],
    [0, "Just now"],
    [minute - 1, "Just now"],
    [minute, "1m ago"],
    [2 * minute - 1, "1m ago"],
    [hour - 1, "59m ago"],
    [hour, "1h ago"],
    [day - 1, "23h ago"],
    [day, "1d ago"],
    [month - 1, "30d ago"],
    [month, "1mo ago"],
    [45 * day, "1mo ago"],
    [year - 1, "11mo ago"],
    [year, "1y ago"],
    [26 * year + 300 * day, "26y ago"],
  ];

  expect(said.map(([elapsed]) => agoLabel(elapsed))).toStrictEqual(said.map(([, label]) => label));
});

test("within a sentence, how long ago something was is said as part of it", () => {
  expect([0, 60_000].map((elapsed) => agoWithin(elapsed))).toStrictEqual(["just now", "1m ago"]);
});
