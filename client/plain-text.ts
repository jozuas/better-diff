import { withOtherTags } from "./markdown";

// How much of Markdown is read, of which only the start shows.
const read = 4000;

// A block of code, up to its end, or that of the text.
export const fenced = /^ *(?<fence>```+|~~~+)[^`\n]*\n(?<code>[^]*?)(?:\n *\k<fence>.*|(?![^]))/gmu;

export const quoted = /^ *>.*/gmu;

export const inTicks = /(?<ticks>`+)(?<code>[^`]|[^`][^]*?[^`])\k<ticks>(?!`)/gu;

// What's in a comment of HTML's, which doesn't show.
export const notShown = /<!--[^]*?-->/gu;

// A line that's only a rule, or makes a heading of the one before it.
const ruled = /^ *(?:[-*_=] *){3,}$/gmu;

// What makes a line a heading, or an item of a list, or of a list of what's to be done.
const started = /^\s*(?:#+|[-*+]|\d+[.)])\s+(?:\[[ x]\]\s)?/gmu;

// What Markdown writes otherwise than it reads, within a line: code, a mark of its own, what doesn't
// show, an address, a link or an image, and words that are stressed, with what those read as.
const marked = new RegExp(
  [
    inTicks,
    /\\(?<escaped>[!-/:-@[-`{-~])/u,
    notShown,
    /<(?<address>https?:[^\s>]+)>/u,
    /<\/?[a-z][^<>]*>/u,
    /!?\[(?<label>(?:[^[\]\\]|\\[^]|\[[^[\]]*\])*)\](?:\([^()]*\)|\[[^[\]]*\])/u,
    /(?<marks>\*+|~~)(?=\S)(?<strong>[^]*?\S)\k<marks>/u,
    /(?<![\p{L}\p{N}_])(?<lines>_+)(?=\S)(?<stressed>[^]*?\S)\k<lines>(?![\p{L}\p{N}_])/u,
  ]
    .map(({ source }) => source)
    .join("|"),
  "giu",
);

type Groups = NonNullable<RegExpMatchArray["groups"]>;

// The text with what the pattern finds in it as the one reads it, and what's between as the other does.
function readAs(
  text: string,
  pattern: RegExp,
  found: (groups: Partial<Groups>) => string,
  between: (rest: string) => string,
): string {
  let end = 0;
  let all = "";

  for (const { index, 0: whole, groups = {} } of text.matchAll(pattern)) {
    all += between(text.slice(end, index)) + found(groups);
    end = index + whole.length;
  }

  return all + between(text.slice(end));
}

function asIs(text: string): string {
  return text;
}

function withinLines(text: string): string {
  return readAs(
    text,
    marked,
    ({ code, escaped, address, label, strong, stressed }) =>
      code ?? escaped ?? address ?? withinLines(label ?? strong ?? stressed ?? ""),
    asIs,
  );
}

function outsideCode(text: string): string {
  return withinLines(text.replaceAll(ruled, "").replaceAll(started, ""));
}

function onOneLine(markdown: string, outside: (text: string) => string): string {
  return readAs(markdown, fenced, ({ code }) => ` ${code} `, outside)
    .replaceAll(/\s+/gu, " ")
    .trim();
}

// What Markdown says, on one line, without its marks: code as its text, a link as its own, and an image
// as what it's said to be, and what's only taken for a tag as it's written. What it quotes is someone
// else's, and left out, unless it says nothing else.
export function plainText(markdown: string): string {
  const start = withOtherTags(markdown.slice(0, read));
  const said = onOneLine(start, (text) => outsideCode(text.replaceAll(quoted, "")));

  return said === ""
    ? onOneLine(start, (text) => outsideCode(text.replaceAll(/^[ >]+/gmu, "")))
    : said;
}
