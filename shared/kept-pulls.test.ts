import * as fc from "fast-check";
import { expect, test } from "vitest";

import { comingToHave, keepingPulls, pullsIn } from "./kept-pulls";
import type { Metadata } from "./kept-review";
import { pullKey } from "./pull-request";
import type { PullRequest } from "./pull-request";

const key = "better-diff.pull-requests";

const pull: fc.Arbitrary<PullRequest> = fc.record(
  {
    number: fc.integer({ min: 1, max: 30 }),
    branch: fc.string({ unit: "grapheme" }),
    base: fc.string({ unit: "grapheme" }),
    repository: fc.constantFrom("ada/app", "grace/app"),
    host: fc.constantFrom("github.com", "github.example.com"),
    isGitHub: fc.boolean(),
    state: fc.constantFrom("merged", "closed"),
  },
  {
    requiredKeys: ["number", "branch", "base", "repository", "host", "isGitHub"],
    noNullPrototype: true,
  },
);

const several = fc.uniqueArray(pull, { selector: pullKey });

// What can't be read as a pull request.
const unread: fc.Arbitrary<Metadata[string]> = fc.oneof(
  fc.constantFrom(null, 1, "ada/app#1", [], {}),
  pull.map((one) => ({ ...one, number: 0 })),
  pull.map((one) => ({ ...one, state: "locked" })),
);

test("a workspace's metadata keeps the pull requests it's set to keep, but for those the plugin can't read, and nothing once there are none", () => {
  fc.assert(
    fc.property(several, fc.array(unread), (pulls, others) => {
      expect(pullsIn({ other: "kept", ...keepingPulls(pulls) })).toStrictEqual(pulls);
      expect(pullsIn({ [key]: [...others, ...pulls] })).toStrictEqual(pulls);
    }),
    { examples: [[[], []]] },
  );

  expect(keepingPulls([])).toStrictEqual({ [key]: null });
});

test("a workspace whose metadata keeps no pull requests keeps none, whatever it keeps", () => {
  const noMetadata = undefined;

  expect(pullsIn(noMetadata)).toStrictEqual([]);
  expect(pullsIn({ [key]: "ada/app#1" })).toStrictEqual([]);
});

test("a workspace keeps each pull request once, as it last was, after those its branches had before, and no more than the last twenty", () => {
  fc.assert(
    fc.property(fc.array(pull, { maxLength: 60, size: "max" }), (given) => {
      let kept: PullRequest[] = [];

      for (const one of given) {
        kept = comingToHave(kept, [one]);
      }

      const last = given.filter(
        (one, index) => given.findLastIndex((other) => pullKey(other) === pullKey(one)) === index,
      );

      expect(kept).toStrictEqual(last.slice(-20));
      expect(comingToHave(kept, last.slice(-2))).toStrictEqual(kept);
    }),
  );
});
