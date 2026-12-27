import { z } from "zod";

// Why GitHub didn't do what it was asked, or isn't known to have, which is an answer rather than an
// error, for the client to say what to do about each.
export const gitHubFailure = z.discriminatedUnion("kind", [
  // The host has no `gh`.
  z.object({ kind: z.literal("missing") }),
  // `gh` isn't signed in to the pull request's host, or is no longer.
  z.object({ kind: z.literal("signedOut") }),
  // An organization's single sign-on has yet to let in who `gh` is signed in as, which the page on GitHub at
  // the URL has it do.
  z.object({ kind: z.literal("unauthorized"), url: z.string() }),
  // GitHub refused, and why, as it says.
  z.object({ kind: z.literal("refused"), reason: z.string() }),
  // It refused for being asked too often, or posted to too fast, and how it says so.
  z.object({ kind: z.literal("limited"), reason: z.string() }),
  // It had an error of its own, or took too long, and what it says of that.
  z.object({ kind: z.literal("failed"), reason: z.string() }),
  // No answer came, or not all of one, as offline, and why.
  z.object({ kind: z.literal("unanswered"), reason: z.string() }),
]);

export type GitHubFailure = z.infer<typeof gitHubFailure>;

// The side of a pull request's diff a line is on: of the merge base, or of the pull request's commit.
export const pullSide = z.enum(["LEFT", "RIGHT"]);

export type PullSide = z.infer<typeof pullSide>;
