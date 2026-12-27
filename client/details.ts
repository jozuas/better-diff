import { attributes, code } from "./markdown";
import { plainText } from "./plain-text";

// What a comment on GitHub has folded: what it's folded to, whether it's unfolded at first, and what's
// in it, as Markdown.
interface Details {
  summary: string;
  isOpen: boolean;
  body: string;
}

// A part of what's written as Markdown, by where it starts: some of it, as it's written, or what's
// folded there.
export type Part = { at: number } & ({ text: string } | { details: Details });

// What a browser says of what's folded to nothing.
const unnamed = "Details";

const folds = `<details${attributes}>`;

// What folds what's after it, and what ends that, outside code and quotes. What's folded starts at the
// start of a line, as elsewhere it's in a list, but what's folded in that starts anywhere.
const tags = new RegExp(
  `${code}|^ {0,3}>.*|(?<first>(?<=^ {0,3})${folds})|(?<within>${folds})|(?<ends></details\\s*>)`,
  "gimu",
);

const summed = new RegExp(`^\\s*<summary${attributes}>(?<said>[^]*?)</summary\\s*>`, "iu");

// One of those: where it starts and ends, and how much deeper what's after it is folded.
interface Tag {
  tag: string;
  index: number;
  end: number;
  deeper: 1 | -1;
  isFirst: boolean;
}

function tagsIn(text: string): Tag[] {
  return [...text.matchAll(tags)].flatMap(({ 0: tag, index, groups = {} }) => {
    const { first, within, ends } = groups;

    return first === undefined && within === undefined && ends === undefined
      ? []
      : [
          {
            tag,
            index,
            end: index + tag.length,
            deeper: ends === undefined ? 1 : -1,
            isFirst: first !== undefined,
          },
        ];
  });
}

function detailsOf(tag: string, inside: string): Details {
  const summary = summed.exec(inside);
  const { said = "" } = summary?.groups ?? {};

  return {
    summary: plainText(said) || unnamed,
    isOpen: /\sopen\b/iu.test(tag),
    body: inside.slice(summary?.[0].length ?? 0),
  };
}

function textAt(at: number, text: string): Part[] {
  return text.trim() === "" ? [] : [{ at, text }];
}

// What's written as Markdown, in parts: what's folded, up to what ends it, or without that, to the end,
// and what's before it and after.
export function partsOf(markdown: string, at = 0): Part[] {
  const found = tagsIn(markdown);
  const from = found.findIndex(({ isFirst }) => isFirst);
  const first = found[from];

  if (first === undefined) {
    return textAt(at, markdown);
  }

  let depth = 1;

  const last = found.slice(from + 1).find(({ deeper }) => {
    depth += deeper;

    return depth === 0;
  });

  const { index, end } = last ?? { index: markdown.length, end: markdown.length };

  return [
    ...textAt(at, markdown.slice(0, first.index)),
    { at: at + first.index, details: detailsOf(first.tag, markdown.slice(first.end, index)) },
    ...partsOf(markdown.slice(end), at + end),
  ];
}
