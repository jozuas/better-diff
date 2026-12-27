import * as fc from "fast-check";
import { expect, test } from "vitest";

import { keyHints, tabsToShow } from "./hint-store";
import type { KeyHints } from "./hint-store";
import type { Hint, Needed } from "./key-hints";

// Hints of a few keys and words, so that two lists are often the same, or differ only in where
// one hint ends and the next begins.
const hint = fc.record(
  {
    keys: fc.constantFrom("", "a", "b", "ab", "a\tb"),
    does: fc.constantFrom("", "b", "c", "b\na", "bc"),
  },
  { noNullPrototype: true },
);

const hintList = fc.array(hint, { maxLength: 3 });

// A store, and how many times it's told its listener its hints changed.
function heard() {
  const store = keyHints();
  let changes = 0;

  const unsubscribe = store.subscribe(() => {
    changes += 1;
  });

  return { store, changes: () => changes, unsubscribe };
}

test("a store shows no hints until an owner shows some, and then the owner's, in place of any others", () => {
  fc.assert(
    fc.property(hintList, hintList, (first, second) => {
      const { store } = heard();

      expect(store.state()).toStrictEqual([]);

      store.show("a", first);

      expect(store.state()).toStrictEqual(first);

      store.show("b", second);

      expect(store.state()).toStrictEqual(second);
    }),
  );
});

// How many times the listeners are told of hints shown and then shown again, the same or not.
function toldOf(same: boolean): number {
  return same ? 1 : 2;
}

test("showing an owner's hints again tells the listeners only if they've changed, and leaves the list as it was if not", () => {
  fc.assert(
    fc.property(hintList, hintList, (first, second) => {
      const { store, changes } = heard();

      store.show("a", first);

      const shown = store.state();

      store.show("a", [...second]);

      const same = JSON.stringify(first) === JSON.stringify(second);

      expect(changes()).toBe(toldOf(same));
      expect(store.state() === shown).toBe(same);
      expect(store.state()).toStrictEqual(second);
    }),
    {
      examples: [
        [[{ keys: "a", does: "b" }], [{ keys: "a", does: "c" }]],
        [[{ keys: "ab", does: "c" }], [{ keys: "a", does: "bc" }]],
        [
          [
            { keys: "a", does: "b" },
            { keys: "c", does: "d" },
          ],
          [{ keys: "a", does: "bc\td" }],
        ],
        [[{ keys: "a", does: "b" }], [{ keys: "a", does: "b" }]],
      ],
    },
  );
});

test("the same hints shown by another owner are that owner's, which the first no longer hides", () => {
  const { store, changes } = heard();
  const hints: Hint[] = [{ keys: "a", does: "b" }];

  store.show("a", hints);
  store.show("b", hints);
  store.hide("a");

  expect([store.state(), changes()]).toStrictEqual([hints, 2]);

  store.hide("b");

  expect([store.state(), changes()]).toStrictEqual([[], 3]);

  store.hide("b");

  expect(changes()).toBe(3);
});

test("a listener hears nothing more once it's unsubscribed", () => {
  const { store, changes, unsubscribe } = heard();

  store.show("a", [{ keys: "a", does: "b" }]);
  unsubscribe();
  store.hide("a");

  expect([store.state(), changes()]).toStrictEqual([[], 1]);
});

const everything: readonly Needed[] = ["comments", "threads", "review"];

// The same hints, of keys that work whatever the panel has, or only while it has something.
const needing = fc.array(
  fc.record(
    {
      keys: fc.constantFrom("a", "b"),
      does: fc.constant("c"),
      needs: fc.constantFrom(...everything),
    },
    { noNullPrototype: true, requiredKeys: ["keys", "does"] },
  ),
  { maxLength: 4 },
);

const having: fc.Arbitrary<Parameters<KeyHints["having"]>[0]> = fc.record(
  { comments: fc.boolean(), threads: fc.boolean(), review: fc.boolean() },
  { requiredKeys: [] },
);

// What's done to a store: an owner shows or hides its hints, or the panel has something else.
const step = fc.oneof(
  fc.record({ show: needing, owner: fc.constantFrom("a", "b") }),
  fc.record({ hide: fc.constantFrom("a", "b") }),
  fc.record({ having }),
);

type Step = typeof step extends fc.Arbitrary<infer Each> ? Each : never;

// What a store that's had that done to it shows, as a simpler model has it: what was shown last, but
// for what the panel hasn't, as it was last told of each.
function modelled(steps: readonly Step[]): Hint[] {
  const hidden = steps.findLastIndex(
    (each, at) =>
      "hide" in each &&
      steps.slice(0, at).findLast((before) => "show" in before)?.owner === each.hide,
  );

  const shown = steps.slice(hidden + 1).findLast((each) => "show" in each)?.show ?? [];
  const told = steps.flatMap((each) => ("having" in each ? Object.entries(each.having) : []));

  return shown.filter(
    ({ needs }) => needs === undefined || told.findLast(([has]) => has === needs)?.[1] === true,
  );
}

function done(store: ReturnType<typeof keyHints>, each: Step): void {
  if ("show" in each) {
    store.show(each.owner, each.show);
  } else if ("hide" in each) {
    store.hide(each.hide);
  } else {
    store.having(each.having);
  }
}

// Whether the store shows other hints once that's done to it, with its listeners told nothing.
function changedUnheard({ store, changes }: ReturnType<typeof heard>, each: Step): boolean {
  const [before, told] = [store.state(), changes()];

  done(store, each);

  return store.state() !== before && changes() === told;
}

test("a store shows the hints of keys that act on what the panel has, as it's last told, and none that act on what it hasn't, whatever was shown or told first, and tells its listeners whenever they change", () => {
  fc.assert(
    fc.property(fc.array(step, { maxLength: 8 }), (steps) => {
      const hearing = heard();

      expect(steps.filter((each) => changedUnheard(hearing, each))).toStrictEqual([]);
      expect(hearing.store.state()).toStrictEqual(modelled(steps));
    }),
    {
      examples: [
        [
          [
            { show: [{ keys: "b", does: "c", needs: "comments" }], owner: "b" },
            { show: [{ keys: "b", does: "c" }], owner: "b" },
          ],
        ],
      ],
    },
  );
});

test("a store told that the panel has what it had tells its listeners nothing", () => {
  const { store, changes } = heard();

  store.show("a", [{ keys: "a", does: "b", needs: "threads" }]);
  store.having({ comments: true, threads: false, review: true });

  expect([store.state(), changes()]).toStrictEqual([[], 1]);

  store.having({ comments: false, threads: true, review: true });
  store.having({ comments: false, threads: true, review: false });

  expect([store.state().length, changes()]).toStrictEqual([1, 2]);
});

const discard: Hint = { keys: "Backspace", does: "Discard Hunk", button: "hunk:discard" };
const keep: Hint = { keys: "Esc", does: "Keep" };
const lines: Hint = { keys: "→", does: "Lines" };
const out: Hint = { keys: "Esc", does: "Hunk" };

test("while a button asks its question, the key that presses it again shows first, and then what takes the question back, in place of what else that key does, until it no longer asks", () => {
  const { store, changes } = heard();

  store.show("a", [lines, discard, out]);
  store.asking("hunk:discard", [keep]);

  expect([store.state(), changes()]).toStrictEqual([[discard, keep, lines], 2]);

  store.asking(undefined, [keep]);

  expect([store.state(), changes()]).toStrictEqual([[lines, discard, out], 3]);
});

test("a question that a button elsewhere asks leaves the hints as they are, though some press no button", () => {
  const { store, changes } = heard();

  store.show("a", [lines, discard, out]);
  store.asking("other:discard", [keep]);
  store.asking(undefined, [keep]);

  expect([store.state(), changes()]).toStrictEqual([[lines, discard, out], 1]);

  store.asking("hunk:discard", [keep]);
  store.show("b", [out]);

  expect(store.state()).toStrictEqual([out]);

  store.show("b", [out, discard]);

  expect(store.state()).toStrictEqual([discard, keep]);
});

test("the same keys and words that press another button are other hints", () => {
  const { store, changes } = heard();

  store.show("a", [discard]);
  store.show("a", [{ ...discard, button: "file:discard" }]);

  expect(changes()).toBe(2);
});

// The tabs keys show, of the sidebar's.
function toShow(...given: Parameters<typeof tabsToShow>): string[] {
  return Object.entries(tabsToShow(...given))
    .filter(([, isShown]) => isShown)
    .map(([tab]) => tab);
}

test("keys show the sidebar's other tabs, and the one that shows too while the sidebar's hidden", () => {
  expect(toShow({ list: "files", hidden: false }, true)).toStrictEqual(["commits", "pull"]);
  expect(toShow({ list: "commits", hidden: false }, true)).toStrictEqual(["files", "pull"]);
  expect(toShow({ list: "pull", hidden: false }, true)).toStrictEqual(["files", "commits"]);
  expect(toShow({ list: "files", hidden: true }, true)).toStrictEqual(["files", "commits", "pull"]);
  expect(toShow({ list: "commits", hidden: true }, true)).toStrictEqual([
    "files",
    "commits",
    "pull",
  ]);
});

test("keys show no tab the sidebar hasn't: the pull request's without one, and without tabs only its files, while it's hidden", () => {
  expect(toShow({ list: "files", hidden: false }, false)).toStrictEqual(["commits"]);
  expect(toShow({ list: "commits", hidden: true }, false)).toStrictEqual(["files", "commits"]);
  expect(toShow({ list: undefined, hidden: false }, true)).toStrictEqual([]);
  expect(toShow({ list: undefined, hidden: true }, true)).toStrictEqual(["files"]);
});
