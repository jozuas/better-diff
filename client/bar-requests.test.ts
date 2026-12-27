import { expect, test, vi } from "vitest";

import { barRequests } from "./bar-requests";
import type { BarRequests } from "./bar-requests";
import { at } from "./line-cursor";

// What hears a hunk asked to show the bar.
type Listener = Parameters<BarRequests["subscribe"]>[1];

test("a hunk asked to show the bar over its selected lines is heard by its listeners, until they stop, and by no other hunk's", () => {
  const requests = barRequests();
  const first = vi.fn<Listener>();
  const also = vi.fn<Listener>();
  const second = vi.fn<Listener>();
  const stop = requests.subscribe(0, first);

  requests.subscribe(0, also);
  requests.subscribe(1, second);
  requests.show(0, { head: 3 });
  stop();
  requests.show(0, { point: { x: 1, y: 2 } });
  requests.show(2, { head: 5 });

  expect(first.mock.calls).toStrictEqual([[{ head: 3 }]]);
  expect(also.mock.calls).toStrictEqual([[{ head: 3 }], [{ point: { x: 1, y: 2 } }]]);
  expect(second).not.toHaveBeenCalled();
});

test("a hunk asked to start a comment on its lines, or to take focus back into them, is heard only by what hears that of it, until it stops", () => {
  const requests = barRequests();
  const commented = vi.fn<Parameters<BarRequests["onComment"]>[1]>();
  const entered = vi.fn<Parameters<BarRequests["onEnter"]>[1]>();
  const shown = vi.fn<Listener>();

  const stops = [requests.onComment(1, commented), requests.onEnter(1, entered)];

  requests.subscribe(1, shown);
  requests.comment(1, true);
  requests.comment(0, true);
  requests.comment(1, false);
  requests.enter(1, at(2));
  requests.enter(1);
  requests.enter(2, at(3));

  for (const stop of stops) {
    stop();
  }

  requests.comment(1, true);
  requests.enter(1, at(4));

  expect(commented.mock.calls).toStrictEqual([[true], [false]]);
  expect(entered.mock.calls).toStrictEqual([[at(2)], []]);
  expect(shown).not.toHaveBeenCalled();
});
