import { existsSync } from "node:fs";
import { join } from "node:path";

import * as fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { branchAt } from "../test/commits";
import { keepForPaseo } from "../test/comparison";
import { host } from "../test/github";
import type { TestGitHub } from "../test/github";
import { withPull } from "../test/github-asking";
import type { Opened } from "../test/github-asking";
import { reading } from "../test/pull-request-read";
import type { WorkspaceRead } from "../test/pull-request-read";
import { timeout } from "../test/repository";
import { withVariable } from "../test/variables";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

// Has what GitHub last said of a pull request be too old to go by.
function later(): void {
  vi.setSystemTime(Date.now() + 60_000);
}

type State = NonNullable<Parameters<TestGitHub["change"]>[1]["state"]>;

const page = `https://${host}/ada/app/pull/`;

interface Given {
  branch?: string;
  directory?: string;
  repoName?: string;
  url?: string;
}

// What Paseo has read of the workspace, where it gives the pull request with the number of its branch.
function giving(number: number, given: Given = {}): NonNullable<WorkspaceRead> {
  const { branch = "fix-login", directory, repoName = "app", url = `${page}${number}` } = given;

  return {
    workspaceDirectory: directory,
    gitRuntime: { currentBranch: branch },
    githubRuntime: {
      pullRequest: {
        number,
        url,
        state: "open",
        baseRefName: number === 1 ? "main" : "next",
        repoOwner: "ada",
        repoName,
      },
    },
  };
}

// Opens others from the branch of the first pull request, into `next`, from the second on.
function openOthers({ github, repository }: Opened, others = 1): void {
  branchAt(repository, "next");

  for (let number = 2; number < others + 2; number += 1) {
    github.open({ directory: repository, head: "fix-login", base: "next", number });
  }
}

function numbers(pulls: readonly { number: number }[]): number[] {
  return pulls.map(({ number }) => number);
}

test.each<[string, State, string]>([
  ["merged", "MERGED", "merged"],
  ["closed", "CLOSED", "closed"],
])(
  "a second pull request opened from the branch doesn't take the first one's place until that's %s, which it's known to be then",
  async (_, state, become) => {
    await withPull(async (opened) => {
      const { read } = reading();
      const first = await read(giving(1));

      openOthers(opened);

      await expect(read(giving(2))).resolves.toStrictEqual(first);

      opened.github.change(opened.url, { state });
      later();

      const { pullRequest, before } = await read(giving(2));

      expect(pullRequest).toMatchObject({ number: 2, base: "next" });
      expect(before).toStrictEqual([{ ...first.pullRequest, state: become }]);
      await expect(read(giving(2))).resolves.toMatchObject({ pullRequest, before });
    });
  },
);

// What's opened again, or closed, before the branch's pull request is read again, whether the plugin's
// server has started again by then, and which of those open Paseo gives.
interface Step {
  number: number;
  isOpen: boolean;
  isRestarted: boolean;
  given: number;
}

const step: fc.Arbitrary<Step> = fc.record({
  number: fc.integer({ min: 1, max: 3 }),
  isOpen: fc.boolean(),
  isRestarted: fc.boolean(),
  given: fc.nat({ max: 2 }),
});

interface Seen {
  now: number | undefined;
  before: Set<number>;
}

// What the branch is to have after the steps, of the pull requests open, the first at first, by a simpler
// model: the one it had while that's open, or else the one Paseo gives. And what it's read to have.
async function tried(steps: readonly Step[], github: TestGitHub): Promise<Seen[][]> {
  const { read, restart } = reading();
  const open = new Set([1, 2, 3]);
  const had = [1];

  function changeTo({ number, isOpen, isRestarted }: Step): void {
    open[isOpen ? "add" : "delete"](number);
    github.change(`${page}${number}`, { state: isOpen ? "OPEN" : "CLOSED" });
    later();

    if (isRestarted) {
      restart();
    }
  }

  async function next(left: readonly Step[]): Promise<Seen[][]> {
    const [first, ...others] = left;

    if (first === undefined) {
      return [];
    }

    changeTo(first);

    const last = had.at(-1) ?? 0;
    const given = [...open, ...open, ...open][first.given] ?? last;
    const now = open.has(last) ? last : given;
    const { pullRequest, before } = await read(giving(given));

    had.push(now);

    const seen = [
      { now, before: new Set(had.filter((each) => each !== now)) },
      { now: pullRequest?.number, before: new Set(numbers(before)) },
    ];

    return [seen, ...(await next(others))];
  }

  for (const number of open) {
    github.change(`${page}${number}`, { state: "OPEN" });
  }

  await read(giving(1));

  return next(steps);
}

test(
  "whichever of those open from the branch Paseo gives, the one it had stays for as long as it's open, and the others it had are known",
  async () => {
    await withPull(async (opened) => {
      openOthers(opened, 2);

      await fc.assert(
        fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 5 }), async (steps) => {
          const all = await tried(steps, opened.github);

          for (const [expected, seen] of all) {
            expect(seen).toStrictEqual(expected);
          }
        }),
        { numRuns: 12 },
      );
    });
  },
  timeout,
);

const branch = "ada/fix-login";

// Has Paseo have made the worktree from the first pull request, checked out as that branch.
function madeForFirst(directory: string): void {
  keepForPaseo(
    directory,
    JSON.stringify({
      version: 2,
      changeRequestLookupTarget: {
        headRef: "fix-login",
        changeRequestNumber: 1,
        localBranchName: branch,
      },
    }),
  );
}

test("the pull request Paseo made the worktree from stays the branch's, though Paseo gives another first, and not while it's checked out as another branch", async () => {
  await withPull(async (opened) => {
    const { repository: directory } = opened;

    openOthers(opened);
    madeForFirst(directory);

    await expect(reading().read(giving(2, { directory, branch }))).resolves.toMatchObject({
      pullRequest: { number: 1, branch, base: "main" },
      before: [],
    });
    await expect(reading().read(giving(2, { directory }))).resolves.toMatchObject({
      pullRequest: { number: 2 },
    });
    await expect(reading().read(giving(2, { branch }))).resolves.toMatchObject({
      pullRequest: { number: 2 },
    });
  });
});

test("one that took that one's place stays the branch's too, though Paseo gives another", async () => {
  await withPull(async (opened) => {
    const { github, repository: directory, url } = opened;
    const { read } = reading();
    const given = { directory, branch };

    openOthers(opened, 2);
    madeForFirst(directory);
    github.change(url, { state: "CLOSED" });
    await read(giving(2, given));

    const { pullRequest, before } = await read(giving(3, given));

    expect(pullRequest).toMatchObject({ number: 2 });
    expect(numbers(before)).toStrictEqual([1]);
  });
});

test("whether Paseo made the worktree from one is read only where it says which directory that is, as git would run elsewhere without one", async () => {
  await withPull(async ({ repository: directory }) => {
    const trace = join(directory, "trace");

    await withVariable("GIT_TRACE", trace, async () => {
      await reading().read(giving(1));

      expect(existsSync(trace)).toBe(false);

      await reading().read(giving(1, { directory }));

      expect(existsSync(trace)).toBe(true);
    });
  });
});

test("a pull request of another branch, as once this one's pushed there, takes the place of one that's open, though others are open from its branch, and GitHub has only just been asked", async () => {
  await withPull(async (opened) => {
    const { github, repository: directory } = opened;
    const { read } = reading();
    const { pullRequest } = await read(giving(1));

    openOthers(opened);
    branchAt(directory, "other");
    github.open({ directory, head: "other", base: "next", number: 3 });

    await expect(read(giving(2))).resolves.toMatchObject({ pullRequest, before: [] });
    await expect(read(giving(3))).resolves.toMatchObject({
      pullRequest: { number: 3 },
      before: [pullRequest],
    });
  });
});

test("so does one that's in place of one that GitHub doesn't show, and while GitHub can't be asked, none does", async () => {
  await withPull(async (opened) => {
    const { read } = reading();

    openOthers(opened);
    await read(giving(1));
    opened.github.fail({ of: "repository", answer: { status: 502, headers: {} } });

    await expect(read(giving(2))).resolves.toMatchObject({ pullRequest: { number: 1 } });

    later();

    await expect(read(giving(2))).resolves.toMatchObject({ pullRequest: { number: 1 } });
    await expect(reading().read(giving(2))).resolves.toMatchObject({ pullRequest: { number: 2 } });

    const { read: readOther } = reading();

    await readOther(giving(9));

    await expect(readOther(giving(2))).resolves.toMatchObject({ pullRequest: { number: 2 } });
  });
});

test("whether the one it had is still open is asked at most once a minute, and not while Paseo gives it", async () => {
  await withPull(async (opened) => {
    const { read, changes } = reading();
    const { github } = opened;

    openOthers(opened);
    await read(giving(1));
    await read(giving(1));

    expect(github.asked()).toHaveLength(0);

    await read(giving(2));
    vi.setSystemTime(Date.now() + 59_999);
    await read(giving(2));

    expect(github.asked()).toHaveLength(1);

    vi.setSystemTime(Date.now() + 1);
    await read(giving(2));

    expect(github.asked()).toHaveLength(2);
    expect(changes()).toBe(1);
  });
});

test.each<[string, Partial<NonNullable<WorkspaceRead>>, Given]>([
  ["GitLab's", { forge: "gitlab" }, {}],
  ["another repository's", {}, { repoName: "other" }],
  ["another host's", {}, { url: "https://github.example.com/ada/app/pull/2" }],
])(
  "one that's %s takes the place of the one it had, and GitHub isn't asked",
  async (_, of, its) => {
    await withPull(async ({ github }) => {
      const { read } = reading();
      const { forge = "github" } = of;

      await read({ ...giving(1), forge });

      await expect(read({ ...giving(2, its), forge })).resolves.toMatchObject({
        pullRequest: { number: 2 },
        before: [{ number: 1 }],
      });
      expect(github.asked()).toHaveLength(0);
    });
  },
);
