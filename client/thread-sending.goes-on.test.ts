import { expect, test } from "vitest";

import { handedNote, otherNote } from "../test/handed";
import { pullThread } from "../test/pull-threads";
import type { HandedNote } from "./handed";
import { listedThreads } from "./pull-threads";
import { goesOnSaid } from "./thread-sending";

const threads = listedThreads(
  ["t1", "t2", "t3", "t4"].map((id) => pullThread({ id })),
  new Map(),
);

// What a thread says of an agent called that, that's as far with it.
function by(title: string, standing: HandedNote["standing"] = "with"): HandedNote {
  return handedNote({ standing, says: { before: "", title, after: "" } });
}

// What's said before the first threads are sent, that many, by what each of them says.
function saidOf(count: number, ...notes: HandedNote[]): string | undefined {
  return goesOnSaid(
    { threads: threads.slice(0, count) },
    new Map(notes.map((note, at) => [`t${at + 1}`, note])),
  );
}

test("before a thread's sent, it's said which agent still has it, and goes on with it, or how many do", () => {
  const finished = {
    ...by("Sliding window", "finished"),
    others: [otherNote("a1", by("Auth fixes"))],
  };

  expect(
    [by("Auth fixes"), by("Auth fixes", "queued"), by("Auth fixes", "permission"), finished].map(
      (note) => saidOf(1, note),
    ),
  ).toStrictEqual([
    "With Auth fixes, which goes on with it",
    "With Auth fixes, which goes on with it",
    "With Auth fixes, which goes on with it",
    "With Auth fixes, which goes on with it",
  ]);
  expect(saidOf(1, { ...finished, ...by("Docs"), others: finished.others })).toBe(
    "With 2 agents, which go on with it",
  );
  expect(saidOf(1, by("Address review feedback on the sliding window"))).toBe(
    "With Address review feedback…, which goes on with it",
  );
});

test("before several threads are sent, it's said how many of them agents still have, and which, or how many", () => {
  expect(saidOf(4, by("Docs"))).toBe("1 is with Docs, which goes on with it");
  expect(saidOf(4, by("Docs"), by("Docs"), by("Docs", "failed"))).toBe(
    "2 are with Docs, which goes on with them",
  );
  expect(saidOf(4, by("Docs"), by("Tests"), by("Docs"))).toBe(
    "3 are with 2 agents, which go on with them",
  );
});

test("nothing's said before threads are sent that no agent has, whoever has others", () => {
  expect(saidOf(4)).toBeUndefined();
  expect(saidOf(1, by("Docs", "finished"), by("Docs"))).toBeUndefined();
});
