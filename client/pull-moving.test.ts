import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { ListPlace } from "./list-focus";
import { pullFocus } from "./pull-focus";
import { pullMoving } from "./pull-moving";
import type { PullPlace } from "./thread-sections";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const places: PullPlace[] = [
  "bar",
  "heading:waiting",
  "thread:t1",
  "thread:t2",
  "heading:resolved",
  "thread:t3",
];

// What moves focus through a tab that lists the places, with where it's moved to, and what's shown.
function moving(listed: readonly PullPlace[] = places) {
  const moved: ListPlace[] = [];
  const shown: ListPlace[] = [];
  const focus = pullFocus();

  for (const place of listed) {
    focus.add(place, {
      focus: () => {
        moved.push(place);
      },
    });
  }

  focus.lists({ shown: listed, all: listed });

  return {
    moved,
    shown,
    moves: pullMoving(focus, (place) => {
      shown.push(place);
    }),
  };
}

test("focus moves on at once as a key's held down, and only what it stops at shows, once it's stayed there a while", () => {
  const { moved, shown, moves } = moving();

  moves.movesFrom("bar").onStep(1);
  vi.advanceTimersByTime(199);
  moves.movesFrom("heading:waiting").onStep(1);
  moves.movesFrom("thread:t1").onStep(1);
  vi.advanceTimersByTime(199);

  expect(moved).toStrictEqual(["heading:waiting", "thread:t1", "thread:t2"]);
  expect(shown).toStrictEqual([]);

  vi.advanceTimersByTime(1);

  expect(shown).toStrictEqual(["thread:t2"]);
});

test("what focus stopped at shows as soon as the key's let go, and once", () => {
  const { shown, moves } = moving();

  moves.movesFrom("thread:t2").onStep(-1);
  moves.flush();
  moves.flush();
  vi.runAllTimers();

  expect(shown).toStrictEqual(["thread:t1"]);
});

test("an arrow with Alt moves focus to the next section, or the one before, and neither key moves it past the ends", () => {
  const { moved, shown, moves } = moving();

  moves.movesFrom("thread:t1").onSection(1);
  moves.movesFrom("heading:resolved").onSection(-1);
  moves.movesFrom("heading:resolved").onSection(1);
  moves.movesFrom("thread:t3").onStep(1);
  moves.movesFrom("bar").onStep(-1);
  vi.runAllTimers();

  expect(moved).toStrictEqual(["heading:resolved", "heading:waiting"]);
  expect(shown).toStrictEqual(["heading:waiting"]);
});

test("nothing more shows once the tab's gone", () => {
  const { shown, moves } = moving();

  moves.to("thread:t3");
  moves.dispose();
  vi.runAllTimers();

  expect(shown).toStrictEqual([]);
});

// Which ways keys move focus on from the place in a tab that lists the places, and which it's said they do.
function leading(listed: readonly PullPlace[], place: PullPlace, by: "onStep" | "onSection") {
  const { moved, moves } = moving(listed);
  const said = moves.leadsFrom(place);

  const ways = ([1, -1] as const).filter((way) => {
    const before = moved.length;

    moves.movesFrom(place)[by](way);

    return moved.length > before;
  });

  return { said, ways };
}

test("focus leads on from a place, by one or by a section, exactly the ways the keys that move it so move it", () => {
  for (const listed of [places, places.slice(0, 1), places.slice(0, 2), places.slice(2, 4)]) {
    for (const place of listed) {
      const step = leading(listed, place, "onStep");
      const section = leading(listed, place, "onSection");

      expect(step.said).toStrictEqual({ moves: step.ways, sections: section.ways });
    }
  }
});
