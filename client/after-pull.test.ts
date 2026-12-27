import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullApart } from "../shared/pull-apart";
import type { ThreadPlace } from "../shared/pull-threads";
import type { CommentTarget } from "../shared/review";
import { place, unpostables } from "../test/posting";
import { apartAfter, commentAfter, threadAfter } from "./after-pull";

const some = fc.integer({ min: 1, max: 3 });
const few = fc.integer({ min: 0, max: 3 });

// Those whose branch here has commits that the pull request hasn't, or not.
const goneOn: fc.Arbitrary<PullApart> = fc.oneof(
  fc.record({ behind: few, ahead: some }),
  fc.record({ behind: few, ahead: some, rewritten: fc.constant("onGitHub" as const) }),
  fc.record({ behind: fc.constant(0), ahead: some, rewritten: fc.constant("here" as const) }),
);

const notGoneOn: fc.Arbitrary<PullApart | null> = fc.oneof(
  fc.record({ behind: few, ahead: fc.constant(0) }),
  fc.record({ behind: few, ahead: fc.constant(0), rewritten: fc.constant("onGitHub" as const) }),
  fc.constant(null),
);

test("once the pull request's merged, nothing's said to push, nor to pull where the branch has gone on here, but what isn't here still is where it hasn't", () => {
  fc.assert(
    fc.property(goneOn, notGoneOn, (gone, apart) => {
      expect(apartAfter({ state: "merged" }, gone)).toBeUndefined();
      expect(apartAfter({ state: "merged" }, apart)).toBe(apart);
    }),
  );
});

function isRewrittenHere(apart: PullApart | null): boolean {
  return apart?.rewritten === "here";
}

test("once it's closed, what's said to pull and push stays, as it can be opened again, but not that commits were rewritten here, to push by force, which it couldn't be after", () => {
  const rewritten: PullApart = { behind: 0, ahead: 2, rewritten: "here" };

  fc.assert(
    fc.property(fc.oneof(goneOn, notGoneOn), (apart) => {
      fc.pre(!isRewrittenHere(apart));

      expect(apartAfter({ state: "closed" }, apart)).toBe(apart);
    }),
  );
  expect(apartAfter({ state: "closed" }, rewritten)).toBeUndefined();
});

test("while it's open, or not read, how far it's apart stays as it is", () => {
  fc.assert(
    fc.property(fc.oneof(goneOn, notGoneOn), (apart) => {
      const { unread } = { unread: undefined };

      expect(apartAfter({ state: "open" }, apart)).toBe(apart);
      expect(apartAfter(unread, apart)).toBe(apart);
    }),
  );
});

const on: CommentTarget[] = [{ path: "a.txt", side: "new", line: 2 }];
const was = [{ text: "a", isKept: false }];

function changedBy(by: "uncommitted" | "unpushed" | "unpulled" | null): ThreadPlace {
  return { kind: "lines", on, change: { how: "changed", by, instead: on, was }, order: 2 };
}

test("a thread's lines that commits only here have changed are only changed once it's merged, and where they aren't, its file isn't said to be", () => {
  const nowhere: ThreadPlace = { kind: "nowhere", why: "gone", path: "a.txt" };

  expect(threadAfter("merged", changedBy("unpushed"))).toStrictEqual(changedBy(null));
  expect(threadAfter("merged", { kind: "lines", on, file: "unpushed" })).toStrictEqual({
    kind: "lines",
    on,
  });
  expect(threadAfter("merged", { ...nowhere, file: "unpushed" })).toStrictEqual(nowhere);
});

test("where a thread is stays as it is until it's merged, and then where nothing's to be pushed", () => {
  const places: ThreadPlace[] = [
    changedBy("uncommitted"),
    changedBy("unpulled"),
    { kind: "lines", on },
    { kind: "lines", on, file: "uncommitted" },
    { kind: "nowhere", why: "gone", path: null },
  ];

  const unpushed: ThreadPlace[] = [changedBy("unpushed"), { kind: "lines", on, file: "unpushed" }];

  expect(places.map((each) => threadAfter("merged", each))).toStrictEqual(places);
  expect([...places, ...unpushed].map((each) => threadAfter("closed", each))).toStrictEqual([
    ...places,
    ...unpushed,
  ]);
});

test("a comment on a line that isn't committed, or pushed, can't be posted once the pull request's merged without it, and any other goes where it did", () => {
  const onLine = { kind: "postable", place, isWhole: true } as const;

  const after = unpostables.map((why) => commentAfter("merged", { kind: "not", why }));

  expect(after).toStrictEqual(
    [
      "gone",
      "unread",
      "merged",
      "merged",
      "rewritten",
      "changed",
      "merged",
      "notInBase",
      "outside",
      "posted",
    ].map((why) => ({ kind: "not", why })),
  );
  expect(commentAfter("merged", onLine)).toBe(onLine);
  expect(unpostables.map((why) => commentAfter("closed", { kind: "not", why }))).toStrictEqual(
    unpostables.map((why) => ({ kind: "not", why })),
  );
});
