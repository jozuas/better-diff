import type { PullThread } from "../shared/pull-threads";

// Code in a block, up to a fence like the one it starts with, or the end.
const blocks =
  /^(?<indent> {0,3})(?<fence>`{3,}|~{3,})(?<language>[^\n`]*)$(?<own>(?:\n(?! {0,3}\k<fence>)[^\n]*)*)(?:\n {0,3}\k<fence>)?/gmu;

// What a block that suggests a change starts with, as GitHub has them.
const suggests = /^ *suggestion\b/iu;

// The Markdown with each change suggested in it as a diff, under a heading that says it's one: the lines it
// replaces, where they're known, and its own.
export function withSuggestions(markdown: string, replaced: readonly string[] = []): string {
  return markdown.replaceAll(blocks, (block, indent: string, fence: string, ...rest: string[]) => {
    const [language = "", own = ""] = rest;

    if (!suggests.test(language)) {
      return block;
    }

    // Without as much of its indentation as the fence has, which isn't the line's own.
    const indented = new RegExp(`^ {0,${indent.length}}`, "u");
    const added = own.split("\n").slice(1);

    return [
      "",
      "**Suggested change**",
      "",
      `${fence}diff`,
      ...replaced.map((line) => `-${line}`),
      ...added.map((line) => `+${line.replace(indented, "")}`),
      fence,
    ].join(`\n${indent}`);
  });
}

// The lines a change suggested in the thread replaces, those it's on, where GitHub shows them all with it.
// None of them where a line's on the old side, which has nothing to change.
export function replacedIn({
  position: { side, made },
  hunk,
}: Pick<PullThread, "position" | "hunk">): string[] {
  if (made === null || side === "LEFT" || made.start?.side === "LEFT") {
    return [];
  }

  const count = made.line - (made.start?.line ?? made.line) + 1;
  const shown = hunk.split("\n").filter((line) => /^[ +]/u.test(line));

  return shown.length < count ? [] : shown.slice(-count).map((line) => line.slice(1));
}
