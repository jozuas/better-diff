import * as fc from "fast-check";
import { expect, test } from "vitest";

import { keepingOwn, ownIn } from "./kept-own";
import type { PullRequest } from "./pull-request";

const pullRequest = {
  number: 12,
  branch: "fix-login",
  base: "main",
  repository: "ada/app",
  host: "github.com",
  isGitHub: true,
};

const pulls = fc.record({
  number: fc.integer({ min: 1, max: 3 }),
  branch: fc.constantFrom("fix-login", "renamed"),
  base: fc.constantFrom("main", "next"),
  repository: fc.constantFrom("ada/app", "ada/other", "octo/app"),
  host: fc.constantFrom("github.com", "github.example.com"),
  isGitHub: fc.constant(true),
});

// What's known of it by what a workspace keeps of the other.
function known(asked: PullRequest, kept: PullRequest, isOwn: boolean): boolean | undefined {
  const isSame = (["number", "repository", "host"] as const).every(
    (each) => asked[each] === kept[each],
  );

  return isSame ? isOwn : undefined;
}

test("a workspace keeps whose its last pull request is, whatever branch it's of by now, and says nothing of another", () => {
  fc.assert(
    fc.property(pulls, pulls, fc.boolean(), (kept, asked, isOwn) => {
      const metadata = { other: "plugin", ...keepingOwn(kept, isOwn) };

      expect(ownIn(metadata, kept)).toBe(isOwn);
      expect(ownIn(metadata, asked)).toBe(known(asked, kept, isOwn));
    }),
  );
});

test.each([
  ["it has none", undefined],
  ["it keeps none", {}],
  ["another version keeps it otherwise", { "better-diff.own-pull": "github.com/ada/app#12" }],
])("whose a pull request is isn't known of a workspace's metadata where %s", (_, metadata) => {
  expect(ownIn(metadata, pullRequest)).toBeUndefined();
});
