import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullThread, threadComment } from "../test/pull-threads";
import { partsOf } from "./details";
import { foldedNow, foldKey, foldsIn, foldsOf, foldStore, isUnfolded, nextFold } from "./folds";
import type { Fold, Folds } from "./folds";

interface Written {
  isOpen: boolean;
  inside: readonly Written[];
}

const { written } = fc.letrec<{ written: readonly Written[] }>((tie) => ({
  written: fc.array(
    fc.record({
      isOpen: fc.boolean(),
      inside: fc.oneof(
        { maxDepth: 2, withCrossShrink: true },
        fc.constant<readonly Written[]>([]),
        tie("written"),
      ),
    }),
    { maxLength: 3 },
  ),
}));

function asMarkdown(folds: readonly Written[]): string {
  return folds
    .map(
      ({ isOpen, inside }) =>
        `Why?\n<details${isOpen ? " open" : ""}><summary>é</summary>\n${asMarkdown(inside)}So\n</details>\n`,
    )
    .join("");
}

// Whether each is unfolded as it's written, what's in one after it.
function openness(folds: readonly Written[]): boolean[] {
  return folds.flatMap(({ isOpen, inside }) => [isOpen, ...openness(inside)]);
}

test("all that's folded in a text is found, in what's folded in it too, as it's written, each apart from the others", () => {
  fc.assert(
    fc.property(written, (folds) => {
      const found = foldsIn("text", asMarkdown(folds));

      expect(found.map(({ isOpen }) => isOpen)).toStrictEqual(openness(folds));
      expect(new Set(found.map(({ key }) => key)).size).toBe(found.length);
    }),
  );
});

test("what's folded has the key of where it is in the text, and what's folded in that, of where it is there", () => {
  const inner = "So\n<details><summary>b</summary>\nc\n</details>\n";
  const [{ at: outerAt } = { at: -1 }] = partsOf(`<details>${inner}</details>`);
  const [, { at: innerAt } = { at: -1 }] = partsOf(inner);
  const outer = foldKey("text", outerAt);

  expect(foldsIn("text", `<details>${inner}</details>`)).toStrictEqual([
    { key: outer, isOpen: false },
    { key: foldKey(outer, innerAt), isOpen: false },
  ]);
  expect(foldKey("a", 1)).not.toBe(foldKey("a", 2));
  expect(foldKey("a", 1)).not.toBe(foldKey("b", 1));
});

test("a thread has what's folded in each of its comments, but those GitHub hides", () => {
  const body = "<details><summary>a</summary>\nb\n</details>";

  const thread = pullThread({
    comments: [
      threadComment({ id: "one", body }),
      threadComment({ id: "two", body, hidden: "spam" }),
      threadComment({ id: "three", body: "Yes" }),
      threadComment({ id: "four", body }),
    ],
  });

  expect(foldsOf(thread)).toStrictEqual([...foldsIn("one", body), ...foldsIn("four", body)]);
  expect(foldsOf(thread)).toHaveLength(2);
});

// Something folded, as it is now.
interface Now extends Fold {
  unfolded: boolean;
}

const all = fc
  .array(fc.boolean(), { minLength: 1, maxLength: 5 })
  .map((open) =>
    open.map((isOpen, index): Now => ({ key: String(index), isOpen, unfolded: isOpen })),
  );

// What a step does to something folded, the one turned, or another.
const models = {
  turn: ({ unfolded }: Now, isTurned: boolean) => unfolded !== isTurned,
  unfold: () => true,
  foldBack: ({ isOpen, unfolded }: Now) => isOpen && unfolded,
};

// What the store's told by that step, of what's folded there, or of all of it, and whether it says that
// it folded any back.
const told = {
  turn: ({ onTurn }: Folds, folds: readonly Fold[], at: number) => {
    onTurn(folds[at] ?? { key: "", isOpen: false });

    return false;
  },
  unfold: ({ onUnfold }: Folds, folds: readonly Fold[]) => {
    onUnfold(folds);

    return false;
  },
  foldBack: ({ onFoldBack }: Folds, folds: readonly Fold[]) => onFoldBack(folds),
};

function isAnySince(now: readonly Now[]): boolean {
  return now.some(({ isOpen, unfolded }) => unfolded && !isOpen);
}

function foldsAny(step: keyof typeof told, now: readonly Now[]): boolean {
  return step === "foldBack" && isAnySince(now);
}

const steps = fc.array(fc.tuple(fc.constantFrom("turn", "unfold", "foldBack"), fc.nat()));

test("what's folded is as it was last turned, by itself, or with the others, which all unfold, and of which those unfolded since fold back", () => {
  fc.assert(
    fc.property(all, steps, (folds, taken) => {
      const store = foldStore();
      let now = folds;

      for (const [step, picked] of taken) {
        const at = picked % folds.length;

        const next = now.map((fold, index) => ({
          ...fold,
          unfolded: models[step](fold, index === at),
        }));

        expect(told[step](store, folds, at)).toBe(foldsAny(step, now));

        now = next;

        expect(folds.map((fold) => isUnfolded(fold, store.turned()))).toStrictEqual(
          now.map(({ unfolded }) => unfolded),
        );
        expect(foldedNow(folds, store.turned())).toStrictEqual({
          hasFolded: now.some(({ unfolded }) => !unfolded),
          hasUnfolded: isAnySince(now),
        });
      }
    }),
  );
});

test("what listens hears each change of what's folded, until it's told not to, and nothing of what changes nothing", () => {
  const store = foldStore();
  const fold = { key: "a", isOpen: false };
  let heard = 0;

  const stop = store.subscribe(() => {
    heard += 1;
  });

  const before = store.turned();

  expect([store.onFoldBack([fold]), heard, store.turned() === before]).toStrictEqual([
    false,
    0,
    true,
  ]);

  store.onUnfold([fold]);

  expect(heard).toBe(1);

  store.onUnfold([fold]);

  expect(heard).toBe(1);

  stop();
  store.onTurn(fold);

  expect(heard).toBe(1);
});

test("what E does to a part of an overview shows more of it while its start isn't all of it, or anything's folded in it, and else less, and where it could do either, what it didn't do last", () => {
  const start = { isStart: true, isLong: false, hasFolded: false, hasUnfolded: false };
  const whole = { ...start, isStart: false };

  expect([
    nextFold(start),
    nextFold(whole),
    nextFold({ ...start, isLong: true }),
    nextFold({ ...whole, isLong: true }),
  ]).toStrictEqual([undefined, undefined, "more", "less"]);

  for (const part of [start, whole]) {
    expect(nextFold({ ...part, hasFolded: true })).toBe("more");
    expect(nextFold({ ...part, hasUnfolded: true })).toBe("less");
  }

  expect([
    nextFold({ ...start, hasFolded: true, hasUnfolded: true }),
    nextFold({ ...whole, hasFolded: true, hasUnfolded: true }),
    nextFold({ ...start, isLong: true, hasUnfolded: true }),
    nextFold({ ...whole, isLong: true, hasFolded: true }),
  ]).toStrictEqual(["more", "less", "more", "less"]);
});
