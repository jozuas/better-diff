// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useContext, useMemo } from "react";
import { Platform } from "react-native";

import type { FilePlace, FocusedAt } from "./file-place";
import { KeyboardFocusContext } from "./focus";
import type { CommentKey } from "./focus-into";
import { visiting } from "./visiting";
import type { Listed, Visiting } from "./visiting";
import { useLatest } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageElement {
  readonly parentElement: PageElement | null;
  readonly dataset: Readonly<Record<string, string | undefined>>;
  closest: (selectors: string) => PageElement | null;
}

declare const document: { readonly activeElement: PageElement | null };

// What marks what's of the file at the path on the page: its row, its bar and its diff.
export function fileMark(path: string): Record<"file", string> {
  return { file: path };
}

// What marks what's at a line of its file, by the line's place among those of the worktree, as
// file-place.ts has it: a hunk's bar, and what shows under a line.
export function lineMark(place: number): Record<"place", string> {
  return { place: String(place) };
}

// What marks a comment, a reply or a thread under its line.
export function visitMark(key: CommentKey): Record<"visit", string> {
  return { visit: String(key) };
}

// What marks a part of a pull request's overview.
export const partMark = { part: "true" } as const;

export type PlaceMark = Record<"file" | "place" | "visit", string>;

// What marks what's listed elsewhere of what shows at the place, and has the key: a thread's row.
export function placeMark({ path, line }: FilePlace, key: CommentKey): PlaceMark {
  return { ...fileMark(path), ...lineMark(line), ...visitMark(key) };
}

// The keys of what the element's in under a line, from the innermost.
function keysAround(element: PageElement): string[] {
  const within = element.closest("[data-visit]");

  return within === null
    ? []
    : [
        within.dataset["visit"] ?? "",
        ...(within.parentElement === null ? [] : keysAround(within.parentElement)),
      ];
}

// Where focus is in the files listed, or in their diffs, by what those are marked with: undefined
// where it's in none.
function focusedPlace(): FocusedAt | undefined {
  const focused = Platform.OS === "web" ? document.activeElement : null;
  const path = focused?.closest("[data-file]")?.dataset["file"];

  return focused === null || path === undefined
    ? undefined
    : {
        path,
        line: Number(focused.closest("[data-place]")?.dataset["place"] ?? 0),
        keys: keysAround(focused),
      };
}

// What moves focus through what's listed as of the latest render, from where it is on the page, as
// visiting has it.
export function useVisits(now: Listed): Visiting {
  const focus = useContext(KeyboardFocusContext);
  const latest = useLatest(now);

  return useMemo(() => visiting(focus, () => latest.current, focusedPlace), [focus, latest]);
}
