// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useLayoutEffect } from "react";
import { Platform } from "react-native";

import type { FontSizes } from "./fonts";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageStyleElement {
  textContent: string | null;
  remove: () => void;
}

declare const document: {
  createElement: (tagName: "style") => PageStyleElement;
  readonly head: { append: (element: PageStyleElement) => void };
};

declare const CSS: { escape: (identifier: string) => string };

// Has the page's styles have the rule, for what React Native's haven't. Nothing while it's undefined.
function useStyleRule(rule: string | undefined): void {
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || rule === undefined) {
      return () => {};
    }

    const style = document.createElement("style");

    style.textContent = rule;
    document.head.append(style);

    return () => {
      style.remove();
    };
  }, [rule]);
}

// Has the text selected in the element with the id highlighted in the colour, rather than in the
// browser's own, which suits no theme in particular. React Native's styles have no ::selection.
// Nothing while the colour is undefined.
export function useSelectionColor(id: string, color: string | undefined): void {
  useStyleRule(
    color === undefined
      ? undefined
      : `#${CSS.escape(id)} ::selection { background-color: ${color}; }`,
  );
}

// While `leaves`, has a selection in the element with the id `container` leave out what's in the
// elements in it, by their selectors, so that it's neither highlighted nor copied, but for in one the
// pointer is pressed in, as it selects its own text.
export function useLeftOutOfSelection(container: string, elements: string, leaves: boolean): void {
  useStyleRule(
    leaves
      ? `#${CSS.escape(container)} ${elements}:not(:active) :not(input, textarea) { user-select: none !important; }`
      : undefined,
  );
}

// What marks what has Markdown in it that shows in the size comments do.
export const commentTextMark = { commentText: "" };

const inComments = "[data-comment-text] .enrm-text";

// Has Paseo's Markdown in what's so marked show in the size of comments, and its code in the diff's
// size, as Paseo gives it sizes of its own, which its Markdown takes no others for: its headings a
// little larger, and what it has under each other as close as comments are. A word too long for a line
// goes on on the next, but in a table, which scrolls instead. Checkboxes are where bullets are, since
// it gives a list with one no room for the bullets of the rest.
export function useCommentTextSize({ commentText, codeLine, code }: FontSizes): void {
  useStyleRule(`
${inComments} {
  gap: 8px;
  font-size: ${commentText}px;
  line-height: ${codeLine}px;
  overflow-wrap: anywhere;
}
${inComments} table { overflow-wrap: normal; }
${inComments} :is(p, ul, ol, table, blockquote, h1, h2, h3, h4, h5, h6) {
  margin-block: 0 !important;
  font-size: 1em !important;
  line-height: inherit !important;
}
${inComments} > h1 { font-size: 1.25em !important; line-height: 1.4 !important; }
${inComments} > h2 { font-size: 1.15em !important; line-height: 1.4 !important; }
${inComments} :is(div, hr) { margin-block: 0 !important; }
${inComments} blockquote { padding-block: 0 !important; padding-inline: 10px 0 !important; }
${inComments} blockquote > :not(:first-child, :nth-child(2)) { margin-top: 8px !important; }
${inComments} li { margin-top: 2px !important; }
${inComments} li > :not(:first-child) { margin-block: 2px !important; }
${inComments} code { font-size: 0.9em !important; }
${inComments} :is(ul, ol) { padding-inline-start: 20px !important; }
${inComments} input {
  width: 1em !important;
  height: 1em !important;
  margin-inline-start: calc(-1em - 6px) !important;
}
${inComments} :is(th, td) { padding: 3px 8px !important; }
${inComments} div[style*="contents"] > div { padding: 8px !important; }
${inComments} div[style*="contents"] > div > div:first-child {
  font-size: ${code}px !important;
  line-height: 1.5 !important;
}`);
}
