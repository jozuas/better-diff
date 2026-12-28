import { expect, test } from "vitest";

import { isPullOf, pullKey, pullPage } from "./pull-request";

const pullRequest = {
  number: 12,
  branch: "fix-login",
  base: "next",
  repository: "ada/app",
  host: "github.com",
  isGitHub: true,
};

test("a pull request is told apart from another, and from none", () => {
  const { other } = { other: undefined };

  expect([
    pullKey(pullRequest),
    pullKey({ ...pullRequest, number: 13 }),
    pullKey({ ...pullRequest, repository: "ada/other" }),
    pullKey({ ...pullRequest, host: "github.example.com" }),
    pullKey(other),
  ]).toStrictEqual([
    "github.com/ada/app#12",
    "github.com/ada/app#13",
    "github.com/ada/other#12",
    "github.example.com/ada/app#12",
    "",
  ]);
});

test("a pull request is of the branch it's named by, or by its name where a tag has that too, and of no other, or none", () => {
  const refs = [
    "refs/heads/fix-login",
    "refs/heads/fix/fix-login",
    "refs/heads/login",
    "refs/tags/fix-login",
    "fix-login",
    null,
  ];

  expect(refs.filter((ref) => isPullOf(pullRequest, ref))).toStrictEqual(["refs/heads/fix-login"]);
  expect(isPullOf({ branch: "heads/fix-login" }, "refs/heads/fix-login")).toBe(true);
});

test("a pull request's page is on its host, by its repository and its number", () => {
  expect(pullPage({ ...pullRequest, host: "github.example.com" })).toBe(
    "https://github.example.com/ada/app/pull/12",
  );
});
