import { z } from "zod";

import { hunkTo, movedTo, ofCommits } from "./github-lines";
import type { Place, Side } from "./github-lines";
import { runGit } from "./repository";

// Why GitHub refuses what it's asked, as its GraphQL API says it.
export class Refusal extends Error {
  readonly type: string;

  constructor(type: string, message: string) {
    super(message);
    this.type = type;
  }
}

const side = z.enum(["LEFT", "RIGHT"]);

// A pull request a test opens.
export const newPull = z.object({
  host: z.string().default("github.localhost"),
  // As `ada/app`.
  repository: z.string().default("ada/app"),
  number: z.int().default(1),
  title: z.string().default("Fix the login"),
  body: z.string().default(""),
  author: z.string().default("ada"),
  // As `2026-01-01T00:00:00Z`: unless it's given, when GitHub makes it.
  createdAt: z.string().optional(),
  // Where GitHub keeps the repository's own copy, which its branches are read from each time.
  directory: z.string(),
  base: z.string().default("main"),
  head: z.string(),
  // Where the head is a branch of a fork's, which GitHub keeps too.
  fork: z.object({ repository: z.string(), directory: z.string() }).optional(),
});

// What the viewer may do in a repository, from the least.
export const permissions = z.enum(["READ", "TRIAGE", "WRITE", "MAINTAIN", "ADMIN"]);

// What can change of a pull request once it's open, but for its branches.
export const pullChange = z.object({
  // Once it isn't open, its commits stay as they were.
  state: z.enum(["OPEN", "CLOSED", "MERGED"]).optional(),
  title: z.string().optional(),
  body: z.string().optional(),
  isDraft: z.boolean().optional(),
  isLocked: z.boolean().optional(),
  // The branch it's into from now on, which its repository has.
  into: z.string().optional(),
  // What the viewer may do in the repository.
  permission: permissions.optional(),
  // Whether its branch has been deleted.
  isHeadGone: z.boolean().optional(),
  // Whether a review with comments comes too soon after others, as after one with many.
  isTooSoon: z.boolean().optional(),
  // The accounts that are gone, and the commits GitHub no longer has.
  goneAccounts: z.array(z.string()).optional(),
  goneCommits: z.array(z.string()).optional(),
  // A thread someone resolves on GitHub's own page, or with none, unresolves.
  resolved: z.object({ thread: z.string(), by: z.string().nullable() }).optional(),
});

// A thread as a review starts it.
export const draftThread = z.strictObject({
  path: z.string(),
  line: z.int(),
  side: side.default("RIGHT"),
  startLine: z
    .int()
    .nullish()
    .transform((line) => line ?? undefined),
  // Whatever side the last line is on, as on GitHub.
  startSide: side.default("RIGHT"),
  body: z.string(),
});

// Why a comment's hidden, as `SPAM`, empty where GitHub doesn't say: none where it isn't.
const hidden = z.string().nullable().default(null);

// A review as someone leaves it on GitHub's own page, where comments can also be on a file, and on a
// line the diff doesn't show, and where a pending one can be added to.
export const newReview = z.object({
  author: z.string(),
  // `DISMISSED` once someone has dismissed it since.
  state: z
    .enum(["PENDING", "COMMENTED", "APPROVED", "CHANGES_REQUESTED", "DISMISSED"])
    .default("COMMENTED"),
  body: z.string().default(""),
  // The pull request's last, unless it's given.
  commit: z.string().optional(),
  // As GitHub dates it, unless it's given: long before anything a test does otherwise.
  submittedAt: z.string().optional(),
  threads: z
    .array(
      draftThread.extend({
        subjectType: z.enum(["LINE", "FILE"]).default("LINE"),
        line: z.int().default(1),
        resolvedBy: z.string().nullable().default(null),
        hidden,
      }),
    )
    .default([]),
  // Each to a thread, by its id.
  replies: z.array(z.object({ thread: z.string(), body: z.string(), hidden })).default([]),
});

type DraftThread = z.output<typeof newReview>["threads"][number];

export interface Review {
  id: string;
  number: number;
  author: string;
  state: z.output<typeof newReview>["state"];
  body: string;
  commit: string;
  createdAt: string;
  submittedAt: string | null;
}

export interface Comment {
  id: string;
  number: number;
  review: Review;
  body: string;
  createdAt: string;
  hidden: string | null;
}

export interface Thread extends DraftThread {
  id: string;
  // The path its file has on the left.
  from: string;
  // The commit its lines are numbered in on the right, and on the left.
  commit: string;
  base: string;
  hunk: string;
  // The first is what it was started with.
  comments: Comment[];
}

export interface Pull extends Omit<z.output<typeof newPull>, "base" | "createdAt" | "head"> {
  id: string;
  url: string;
  createdAt: string;
  state: "OPEN" | "CLOSED" | "MERGED";
  isDraft: boolean;
  isLocked: boolean;
  permission: z.infer<typeof permissions>;
  isHeadGone: boolean;
  isTooSoon: boolean;
  goneAccounts: string[];
  goneCommits: string[];
  base: { name: string; commit: string };
  // Its commits, as GitHub has seen them, the last last.
  head: { name: string; commits: string[] };
  reviews: Review[];
  threads: Thread[];
  // Its own ID and those of all the reviews and threads it's had, deleted ones too.
  ids: string[];
}

// Gives a number nothing GitHub has made has yet, each higher than the last.
export type Next = () => number;

// When GitHub made what has the number: a second after what has the one before.
export function timeOf(number: number): string {
  return new Date(Date.UTC(2026, 0, 1, 0, 0, number)).toISOString().replace(".000Z", "Z");
}

export function headOf(pull: Pull): string {
  return pull.head.commits.at(-1) ?? "";
}

// The commit GitHub's diff of the pull request at the commit is from.
function mergeBaseOf({ directory, base }: Pull, commit: string): string {
  return ofCommits(directory, ["merge-base", base.commit, commit]).trim();
}

// The commits the branches are at.
function tipsOf(directory: string, ...branches: string[]): string[] {
  const refs = branches.map((branch) => `refs/heads/${branch}`);

  return runGit(directory, ["rev-parse", ...refs])
    .trim()
    .split("\n");
}

// Reads where the pull request's branches are, as GitHub does once they're pushed to while it's open,
// and keeps its last commit at the ref GitHub has it at, which a fork's is only there by.
export function readBranches(pull: Pull): void {
  if (pull.state !== "OPEN") {
    return;
  }

  const { directory, number, base, head, fork } = pull;
  const ref = `refs/pull/${number}/head`;
  const source = fork?.directory ?? directory;

  const [commit = "", into = ""] =
    fork === undefined
      ? tipsOf(directory, head.name, base.name)
      : [...tipsOf(source, head.name), ...tipsOf(directory, base.name)];

  base.commit = into;

  if (commit !== headOf(pull)) {
    runGit(directory, ["fetch", "--quiet", "--no-write-fetch-head", source, `+${commit}:${ref}`]);
    head.commits.push(commit);
  }
}

// Whether the commit is one of the pull request's, or was before its branch was pushed anew.
export function hasCommit({ directory, base, head }: Pull, commit: string): boolean {
  return head.commits.some((last) =>
    ofCommits(directory, ["rev-list", `${base.commit}..${last}`])
      .split("\n")
      .includes(commit),
  );
}

// Starts a thread on the pull request at the commit. GitHub's own page takes one anywhere in the
// file, and its API only where its diff shows its lines.
export function threadOn(
  { pull, commit, id }: { pull: Pull; commit: string; id: string },
  draft: DraftThread,
  isAnywhere: boolean,
): Thread {
  const { path, side: endSide, startSide, line, startLine } = draft;
  const base = mergeBaseOf(pull, commit);

  const thread = {
    ...draft,
    id,
    from: path,
    commit,
    base,
    hunk: "",
    comments: [],
  };

  if (draft.subjectType === "FILE") {
    return thread;
  }

  const end = hunkTo(pull.directory, [base, commit], { path, side: endSide, line });

  const start =
    startLine === undefined
      ? end
      : hunkTo(pull.directory, [base, commit], { path, side: startSide, line: startLine });

  // From either side to the other, whatever the lines. Whether GitHub takes one that runs backwards on
  // one side isn't known.
  const isForward = startLine === undefined || startSide !== endSide || startLine < line;

  if (end?.hunk !== undefined && start?.hunk !== undefined && isForward) {
    return { ...thread, ...end, hunk: end.hunk };
  }

  if (!isAnywhere) {
    throw new Refusal(
      "UNPROCESSABLE",
      `${end === undefined ? "Path" : "Line"} could not be resolved`,
    );
  }

  return { ...thread, ...end, hunk: end?.hunk ?? "" };
}

// Where a line of a thread is now, numbered in the pull request's last commit, or on the left, in its
// merge base, and the path its file has in that commit.
export function placeNow(pull: Pull, thread: Thread, on: Side, line: number): Place {
  const head = headOf(pull);

  const now = movedTo(pull.directory, [thread.commit, head], { path: thread.path, line });

  return on === "RIGHT"
    ? now
    : {
        path: now.path,
        line: movedTo(pull.directory, [thread.base, mergeBaseOf(pull, head)], {
          path: thread.from,
          line,
        }).line,
      };
}

// Whether the viewer may write to the pull request's repository.
export function mayWrite({ permission }: Pick<Pull, "permission">): boolean {
  return ["WRITE", "MAINTAIN", "ADMIN"].includes(permission);
}
