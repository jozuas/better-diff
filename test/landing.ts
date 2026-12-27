import type { PullAwaited } from "../client/landing";
import { committedFile, readCompared, readOf } from "./compared";
import { threadsRead } from "./pull-threads";

// The pull request of the branch a tab starts on, as Paseo gives it.
export const asked = {
  number: 12,
  branch: "fix-login",
  base: "main",
  repository: "octo/sample",
  host: "github.com",
  isGitHub: true,
};

// The same, as far as it's known before it's read, and where there's none, and as read where it's someone
// else's, and where it's the viewer's.
export const unread: PullAwaited = {
  asked,
  read: undefined,
  failure: undefined,
  isOwn: undefined,
  isLate: false,
};

export const noPull: PullAwaited = { ...unread, asked: null };
export const theirs: PullAwaited = { ...unread, read: threadsRead({ isOwn: false }) };
export const ours: PullAwaited = { ...unread, read: threadsRead({ isOwn: true }) };
export const failure = { kind: "unanswered", reason: "Offline" } as const;

// What the tab compares: nothing uncommitted, and one file committed.
export const compared = readCompared({
  changes: { modified: [], untracked: [], staged: [], head: "aaaa1111" },
  files: readOf([committedFile("a")]),
});

// What's selected in a tab that's starting with the branch's commits, as nothing's uncommitted.
export const commits = { selected: undefined, keep: "commits", opens: undefined } as const;

// What it opens then, where nothing's to be known first, but for whether it still starts.
export const first = {
  listing: compared.listing,
  opens: undefined,
  selected: "commits",
  placeholder: "No uncommitted changes",
  awaits: undefined,
  waits: undefined,
};

// What its sidebar hides: nothing.
export const hidden = { filter: "", collapsed: [] };
