import { expect, test } from "vitest";

import type { PullRequest } from "../shared/pull-request";
import { branchAt, commit, hashOf } from "../test/commits";
import { viewer } from "../test/github";
import type { TestGitHub } from "../test/github";
import { withPull } from "../test/github-asking";
import { lines } from "../test/lines";
import { runGit, writeFile } from "../test/repository";
import { pullRequest, threadsAnswered, threadsRead } from "../test/threads-read";
import { markerOf } from "./review-marker";

const on = { path: "a.txt", line: 30, body: "Why?" };

// Has someone push a commit to the branch that's checked out, which puts a line before the others.
function push(repository: string): void {
  writeFile(repository, "a.txt", `pushed\n${lines([5, 30])}`);
  commit(repository);
}

// Answers why commits can't be fetched, or only those with the one given, or that they're all here, and
// keeps what it's asked for.
function fetching(unfetched: string | null, gone?: string) {
  const asked: { directory: string; pullRequest: PullRequest; commits: readonly string[] }[] = [];

  return {
    asked,
    async fetchCommits(directory: string, pull: PullRequest, commits: readonly string[]) {
      asked.push({ directory, pullRequest: pull, commits });
      await Promise.resolve();

      return gone === undefined || commits.includes(gone) ? unfetched : null;
    },
  };
}

test.each([
  ["ada", false],
  [viewer, true],
])("a pull request of %s's is the viewer's own: %s", async (author, isOwn) => {
  await withPull(async ({ repository, url }) => {
    await expect(threadsAnswered()).resolves.toStrictEqual({
      kind: "read",
      viewer,
      url,
      title: "Fix the login",
      author,
      state: "open",
      isDraft: false,
      isLocked: false,
      canWrite: true,
      body: "",
      opened: Date.parse("2026-01-01T00:00:01Z"),
      head: hashOf(repository, "HEAD"),
      base: hashOf(repository, "main"),
      into: "main",
      isOwn,
      alsoOpen: [],
      pending: null,
      unfetched: null,
      threads: [],
      reviews: [],
    });
  }, author);
});

test("the others open from a pull request's branch into its repository are known, with what they're into, until the branch is gone", async () => {
  await withPull(async ({ github, repository: directory, url }) => {
    const next = { directory, base: "next", head: "fix-login" };

    branchAt(directory, "next");
    github.open({ ...next, number: 2 });
    github.change(github.open({ ...next, number: 3 }), { state: "CLOSED" });
    github.open({ ...next, number: 4, head: "main" });
    github.open({
      ...next,
      number: 5,
      repository: "grace/app",
      fork: { repository: "ada/app", directory },
    });

    await expect(threadsRead()).resolves.toMatchObject({
      alsoOpen: [{ number: 2, base: "next", url: url.replace(/1$/u, "2") }],
    });

    github.change(url, { state: "MERGED", isHeadGone: true });

    await expect(threadsRead()).resolves.toMatchObject({ state: "merged", alsoOpen: [] });
  });
});

test("a review the viewer has pending on GitHub is told of by its page, but for one Better Diff is posting", async () => {
  await withPull(async ({ github, url, pend }) => {
    pend([], markerOf("1a"));
    github.review(url, { author: "bob", state: "PENDING" });

    await expect(threadsRead()).resolves.toMatchObject({ pending: null });

    const id = pend([], "Mine");

    await expect(threadsRead()).resolves.toMatchObject({
      pending: `${url}#pullrequestreview-${id.replace("PRR_", "")}`,
    });
  });
});

test("a push while threads are read has them all read again, so that all are on lines of one commit", async () => {
  await withPull(async ({ github, repository, url }) => {
    github.review(url, { author: "bob", threads: [on, on, on] });
    github.before(2, () => {
      push(repository);
    });

    const read = await threadsRead(1);

    expect(read.head).toBe(hashOf(repository, "HEAD"));
    expect(read.threads.map(({ position }) => position.now?.line)).toStrictEqual([31, 31, 31]);
    // Two of the first try, which stops there, and three of the second.
    expect(github.asked()).toHaveLength(5);
  });
});

test("a push to the base while threads are read has them all read again too", async () => {
  await withPull(async ({ github, repository, url }) => {
    github.review(url, { author: "bob", threads: [on, on] });
    runGit(repository, ["checkout", "--quiet", "main"]);
    github.before(2, () => {
      writeFile(repository, "b.txt", "pushed\n");
      commit(repository);
    });

    const read = await threadsRead(1);

    expect(read.base).toBe(hashOf(repository, "main"));
    expect(read.threads).toHaveLength(2);
    expect(github.asked()).toHaveLength(4);
  });
});

test("threads aren't read for as long as someone pushes each time they are", async () => {
  await withPull(async ({ github, repository, url }) => {
    github.review(url, { author: "bob", threads: [on, on, on] });

    let count = 0;

    function pushAgain(): void {
      count += 1;
      writeFile(repository, "a.txt", `${count}\n${lines([5, 30])}`);
      commit(repository);
      github.before(2, pushAgain);
    }

    github.before(2, pushAgain);

    const { fetchCommits, asked } = fetching(null);

    await expect(threadsAnswered(1, fetchCommits)).resolves.toStrictEqual({
      kind: "unanswered",
      reason: "The pull request's branches kept moving as its threads were read.",
    });
    expect(count).toBe(3);
    expect(github.asked()).toHaveLength(6);
    expect(asked).toStrictEqual([]);
  });
});

test("threads are answered with why the commits they're on can't be fetched", async () => {
  await withPull(async ({ github, repository, url }) => {
    const made = hashOf(repository, "HEAD");

    github.review(url, {
      author: "bob",
      threads: [
        on,
        { ...on, line: 5 },
        { ...on, line: 5 },
        { path: "a.txt", subjectType: "FILE", body: "Why?" },
      ],
    });
    writeFile(repository, "a.txt", lines([30]));
    commit(repository);

    const { fetchCommits, asked } = fetching("No route to host");

    await expect(threadsRead(50, fetchCommits)).resolves.toMatchObject({
      unfetched: "No route to host",
      threads: [
        { isOutdated: false },
        { isOutdated: true },
        { isOutdated: true },
        { position: { isFile: true } },
      ],
    });
    expect(asked).toStrictEqual([
      {
        directory: "/repository",
        pullRequest,
        commits: [hashOf(repository, "HEAD"), hashOf(repository, "main"), made],
      },
    ]);
  });
});

test("no commits are fetched for threads on lines the pull request still has, but its own", async () => {
  await withPull(async ({ github, repository, url }) => {
    github.review(url, { author: "bob", threads: [on] });
    push(repository);

    const { fetchCommits, asked } = fetching(null);

    await expect(threadsRead(50, fetchCommits)).resolves.toMatchObject({ unfetched: null });
    expect(asked.map(({ commits }) => commits)).toStrictEqual([
      [hashOf(repository, "HEAD"), hashOf(repository, "main")],
    ]);
  });
});

test("the commit of the viewer's last review is fetched after them, though it can't be, which isn't told of", async () => {
  await withPull(async ({ github, repository, url }) => {
    const reviewed = hashOf(repository, "HEAD");

    github.review(url, { author: viewer, state: "APPROVED" });
    github.review(url, { author: "bob", state: "APPROVED" });
    push(repository);

    const { fetchCommits, asked } = fetching("No route to host", reviewed);

    await expect(threadsRead(50, fetchCommits)).resolves.toMatchObject({ unfetched: null });
    expect(asked).toStrictEqual(
      [[hashOf(repository, "HEAD"), hashOf(repository, "main")], [reviewed]].map((commits) => ({
        directory: "/repository",
        pullRequest,
        commits,
      })),
    );
  });
});

test.each<[string, string, (github: TestGitHub, url: string) => void]>([
  [
    "a later page of threads",
    "repository",
    (github, url) => {
      github.review(url, { author: "bob", threads: [on, on] });
    },
  ],
  [
    "a later page of reviews",
    "repository",
    (github, url) => {
      github.review(url, { author: "bob" });
      github.review(url, { author: "ada" });
    },
  ],
  [
    "the rest of a thread's comments",
    "node",
    (github, url) => {
      const { threads } = github.review(url, { author: "bob", threads: [on] });

      github.review(url, {
        author: "ada",
        replies: [{ thread: String(threads[0]), body: "Because" }],
      });
    },
  ],
])("what comes before %s isn't shown where that can't be read", async (_, of, discuss) => {
  await withPull(async ({ github, url }) => {
    discuss(github, url);
    github.before(2, () => {
      github.fail({ of, answer: { status: 502, headers: {} } });
    });

    const { fetchCommits, asked } = fetching(null);

    await expect(threadsAnswered(1, fetchCommits)).resolves.toStrictEqual({
      kind: "failed",
      reason: "gh: HTTP 502",
    });
    expect(asked).toStrictEqual([]);
  });
});
