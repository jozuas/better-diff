// What stands for an image that says nothing of itself.
const unnamed = "image";

// Shows as nothing, and has what's on its sides start nothing together.
const joiner = "\u2060";

// Code, in which nothing's an image: fenced, up to a fence like the one it starts with, or the end, or
// in a line, up to as many backticks as it starts with.
const fenced =
  "^ {0,3}(?<fence>`{3,}|~{3,})[^\\n]*(?:\\n(?! {0,3}\\k<fence>)[^\\n]*)*(?:\\n {0,3}\\k<fence>)?";

const inLine = "(?<!`)(?<ticks>`+)(?!`)[^]*?[^`]\\k<ticks>(?!`)";

// A link of an image alone, but for where it goes, an image up to its text, or all of that where it
// says nothing, and one as GitHub writes those pasted into it.
const linked = "\\[!\\[(?<linked>[^[\\]]*)\\]\\([^()]*\\)\\](?=\\()";
const image = "(?<![\\\\!])!\\[(?<unsaid>\\s*\\])?";
const pasted = "(?<pasted><img\\s[^<>]*>)";

const images = new RegExp(`${fenced}|${inLine}|${linked}|${image}|${pasted}`, "gimu");

function said(text: string | undefined): string {
  return text === undefined || text.trim() === "" ? unnamed : text;
}

// The value of the attribute of the HTML tag, if it has it, in quotes.
function attribute(tag: string, name: string): string | undefined {
  const quoted = new RegExp(`\\s${name}\\s*=\\s*(?<quote>["'])(?<value>.*?)\\k<quote>`, "isu");
  const { value } = quoted.exec(tag)?.groups ?? {};

  return value;
}

// A link to the image of the HTML tag, or the tag, where it has none.
function pastedLink(tag: string): string {
  const source = attribute(tag, "src");
  const text = said(attribute(tag, "alt")).replaceAll(/[[\]\\]/gu, "\\$&");

  return source === undefined ? tag : `[${text}](<${source}>)`;
}

// What takes the place of what the pattern found: a link to the image it's of, or of the link, or
// what's found, where it's code.
function linkFor({ 0: found, groups = {} }: RegExpExecArray): string {
  const { linked: link, pasted: tag, unsaid } = groups;

  if (tag !== undefined) {
    return pastedLink(tag);
  }

  if (link !== undefined) {
    return `[${said(link)}]`;
  }

  if (found.startsWith("![")) {
    return unsaid === undefined ? "[" : `[${unnamed}]`;
  }

  return found;
}

// The Markdown with a link to each image in place of it, or where the image is all of a link, that
// link, so that nothing's loaded from anywhere as it shows, which would tell whoever wrote it who's
// reading it, and from where. Code stays as it is, but that nothing in it can be taken for an image,
// though it's wrongly taken for code here.
export function withoutImages(markdown: string): string {
  let end = 0;
  let shown = "";

  for (const found of markdown.matchAll(images)) {
    shown += markdown.slice(end, found.index) + linkFor(found);
    end = found.index + found[0].length;
  }

  return (shown + markdown.slice(end)).replaceAll("![", `!${joiner}[`);
}
