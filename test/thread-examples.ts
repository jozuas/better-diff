import type { ThreadPlace, ThreadPosition } from "../shared/pull-threads";
import type { CommentTarget } from "../shared/review";
import { lineAt } from "./line-at";
import { threadAt } from "./pull-places";

// The path of the file in the examples of threads.
export const path = "a.txt";

export const ref = "refs/remotes/origin/main";

// What git takes for a binary file.
export const binary = Buffer.from("1\0\n");

export function nowhere(
  why: Extract<ThreadPlace, { kind: "nowhere" }>["why"],
  file: string | null = path,
): ThreadPlace {
  return { kind: "nowhere", why, path: file };
}

export function on(
  targets: readonly Omit<CommentTarget, "path">[],
  file = path,
): Extract<ThreadPlace, { kind: "lines" }> {
  function inFile(target: Omit<CommentTarget, "path">): CommentTarget {
    return { path: file, ...target };
  }

  return { kind: "lines", on: targets.map(inFile) };
}

// The line at the number of the file's text, as a comment on it there is kept.
export function at(text: string, line: number): ReturnType<typeof lineAt> {
  return lineAt(text.split("\n").slice(0, -1), line - 1);
}

// A thread on the line the pull request's commit has at the number.
export function onRight(line: number, file = path): ThreadPosition {
  return threadAt({ path: file, side: "RIGHT", line });
}

// A thread on the line the pull request's merge base has at the number.
export function onLeft(line: number, file = path): ThreadPosition {
  return threadAt({ path: file, side: "LEFT", line });
}
