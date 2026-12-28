import * as fc from "fast-check";

import { leftOrAsked, nothingWritten, writtenOf } from "../client/being-written";
import type { BeingWritten, HeldDraft } from "../client/being-written";
import { commentBody, commentTarget } from "./comments";
import { commentPull } from "./review-parts";

// Few, so that two are often of the same comment or reply.
const id = fc.integer({ min: 1, max: 3 });

const where = fc.constantFrom("line", "list");

const said = fc.oneof(fc.constantFrom("Done.", "Why?"), commentBody);

const thread = fc.constantFrom("t1", "t2");

const pullRequest = fc.constant("https://github.com/octo/sample/pull/12");

// A new comment or reply being written.
export const newWritten: fc.Arbitrary<BeingWritten> = fc.oneof(
  fc
    .record(
      { target: commentTarget, keyed: fc.boolean(), pullRequest: commentPull },
      { requiredKeys: ["target", "keyed"], noNullPrototype: true },
    )
    .map((started): BeingWritten =>
      Object.assign(started, { id: undefined, where: "line" } as const),
    ),
  fc
    .record({ pullRequest, thread, where }, { noNullPrototype: true })
    .map((started): BeingWritten => Object.assign(started, { id: undefined, said: "" })),
);

// An edit of one of either.
export const editWritten: fc.Arbitrary<BeingWritten> = fc.oneof(
  fc.record(
    { target: commentTarget, id, where, said, pullRequest: commentPull },
    { requiredKeys: ["target", "id", "where", "said"], noNullPrototype: true },
  ),
  fc.record(
    { pullRequest, thread, id, where: fc.constantFrom("line", "list", "review"), said },
    { noNullPrototype: true },
  ),
);

export const beingWritten = fc.oneof(newWritten, editWritten);

const text = fc.string({ unit: "binary" });

// A draft of one of those that leaving loses words of, which may have asked whether to discard it.
export function losingDraft(writing = beingWritten): fc.Arbitrary<HeldDraft> {
  return fc
    .record({ draft: fc.tuple(writing, text), asked: fc.boolean() })
    .map(({ draft, asked }) => {
      const held = writtenOf(...draft);

      return asked ? leftOrAsked(held) : held;
    })
    .filter(({ losing }) => losing !== "same");
}

// A draft that leaving loses none of, as it says nothing, or what was kept of it, or there's none.
export const keptDraft: fc.Arbitrary<HeldDraft> = fc.oneof(
  { weight: 1, arbitrary: fc.constant(nothingWritten) },
  {
    weight: 4,
    arbitrary: beingWritten.map((writing) => writtenOf(writing, ` ${writing.said ?? ""}\n`)),
  },
);
