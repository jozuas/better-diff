import { expect, test } from "vitest";

import { handedNote } from "../test/handed";
import { pullThread } from "../test/pull-threads";
import type { HandedNote } from "./handed";
import { listedThreads } from "./pull-threads";
import { knowingOf } from "./thread-sending";

const threads = listedThreads(
  ["t1", "t2"].map((id) => pullThread({ id })),
  new Map(),
);

// Which agent knows the threads, that many, by what the first of them say of the agents they were last
// sent to, and what's said of it.
function knowing(count: number, ...notes: HandedNote[]): (string | undefined)[] {
  const known = knowingOf(
    { threads: threads.slice(0, count) },
    new Map(notes.map((note, at) => [`t${at + 1}`, note])),
  );

  return [known?.agent, known?.says];
}

const nobody = [undefined, undefined];

test("the agent a thread was last sent to knows it, and it's said how far that got with it", () => {
  const standings = ["queued", "with", "permission", "finished", "failed", "dropped"] as const;

  expect(
    standings.map((standing) => knowing(1, handedNote({ agent: "a2", standing }))),
  ).toStrictEqual([
    ["a2", "has it"],
    ["a2", "has it"],
    ["a2", "has it"],
    ["a2", "finished it"],
    ["a2", "failed at it"],
    ["a2", "didn't start it"],
  ]);
});

test("the agent that all of the threads were last sent to knows them, though it's got further with some", () => {
  const [has, finished] = [handedNote(), handedNote({ standing: "finished" })];

  expect(knowing(2, finished, finished)).toStrictEqual(["a1", "finished them"]);
  expect(knowing(2, has, handedNote({ standing: "queued" }))).toStrictEqual(["a1", "has them"]);
  expect(knowing(2, has, finished)).toStrictEqual(["a1", "had them"]);
});

test("no agent knows the threads that were last sent to several, or of which some never were, or whose agent's gone", () => {
  const gone = handedNote({ agent: undefined, standing: "unknown" });

  expect(knowing(2, handedNote(), handedNote({ agent: "a2" }))).toStrictEqual(nobody);
  expect(knowing(2, handedNote())).toStrictEqual(nobody);
  expect(knowing(1)).toStrictEqual(nobody);
  expect(knowing(1, gone)).toStrictEqual(nobody);
});
