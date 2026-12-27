import * as fc from "fast-check";
import { expect, test } from "vitest";

import { announcer } from "./announcer";
import type { Announcer } from "./announcer";

function textsIn(said: Announcer, region: string): string[] {
  return said.saidIn(region).map(({ text }) => text);
}

test("a region has the last three of what's been said, each apart from the others, however often it's been said", () => {
  fc.assert(
    fc.property(fc.array(fc.constantFrom("Saved", "Deleted", "")), (texts) => {
      const said = announcer();

      said.open("panel");

      for (const text of texts) {
        said.say(text);
      }

      expect(textsIn(said, "panel")).toStrictEqual(texts.slice(-3));
      expect(new Set(said.saidIn("panel").map(({ id }) => id)).size).toBe(
        said.saidIn("panel").length,
      );
    }),
  );
});

test("what's said again after more was is apart from it the first time", () => {
  const said = announcer();

  said.open("panel");
  said.say("Saved");

  const [first] = said.saidIn("panel");

  said.say("Saved");

  expect(said.saidIn("panel")).toHaveLength(2);
  expect(said.saidIn("panel")[0]).toStrictEqual(first);
});

test("what's said is read out in the region opened last alone, and once that's gone, in the one before, which it left as it was", () => {
  const said = announcer();

  said.open("panel");
  said.say("Selected");

  const close = said.open("review");

  expect(textsIn(said, "review")).toStrictEqual([]);

  said.say("Saved");

  expect([textsIn(said, "panel"), textsIn(said, "review")]).toStrictEqual([
    ["Selected"],
    ["Saved"],
  ]);

  close();
  said.say("Deleted");

  expect([textsIn(said, "panel"), textsIn(said, "review")]).toStrictEqual([
    ["Selected", "Deleted"],
    [],
  ]);
});

test("what listens hears each thing said, where there's a region to say it in, until it's told not to, and reads the same list meanwhile", () => {
  const said = announcer();
  let heard = 0;

  const stop = said.subscribe(() => {
    heard += 1;
  });

  said.say("Lost");

  expect(heard).toBe(0);

  said.open("panel");
  said.say("Saved");

  expect(heard).toBe(1);
  expect(said.saidIn("panel")).toBe(said.saidIn("panel"));
  expect(textsIn(said, "panel")).toStrictEqual(["Saved"]);

  stop();
  said.say("Deleted");

  expect(heard).toBe(1);
});
