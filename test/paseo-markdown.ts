// The entities Paseo reads in code written in HTML, of those that can start an image.
const entities = new Map([
  ["excl", "!"],
  ["lsqb", "["],
  ["lbrack", "["],
  ["lt", "<"],
]);

function decoded(text: string): string {
  return text.replaceAll(
    /&(?:#x(?<hex>[\da-f]{1,4})|#(?<decimal>\d{1,4})|(?<name>[a-z]+));/giu,
    (found, hex?: string, decimal?: string, name?: string) =>
      name === undefined
        ? String.fromCodePoint(hex === undefined ? Number(decimal) : Number.parseInt(hex, 16))
        : (entities.get(name) ?? found),
  );
}

const value = "\"[^\"]*\"|'[^']*'|[^\\s\"'=<>`]+";

const html = new RegExp(
  `<!--[^]*?-->|<code\\b[^>]*>(?<code>[^]*?)<\\/code\\s*>|<(?<closes>\\/)?(?<name>[a-z][\\w-]*)(?:\\s+[a-z_:][\\w:.-]*(?:\\s*=\\s*(?:${value}))?)*\\s*\\/?>`,
  "giu",
);

// What the tags that aren't left out are, as they open and close.
const made = new Map([
  ["img", { opens: "![", closes: "" }],
  ["a", { opens: "[", closes: "](" }],
]);

// What Paseo's Markdown makes of a comment's HTML before it shows it as Markdown, as far as it can
// make an image: a tag of one is an image in Markdown, one of a link starts or ends a link, code has
// its entities read, and every other tag and comment is gone. Paseo leaves HTML in Markdown's code as
// it is, and this doesn't, so it finds each image Paseo does, and more.
export function htmlAsMarkdown(markdown: string): string {
  return markdown.replaceAll(html, (_, code?: string, closes?: string, name?: string) => {
    if (code !== undefined) {
      return decoded(code);
    }

    const tag = made.get(String(name).toLowerCase());

    return (closes === undefined ? tag?.opens : tag?.closes) ?? "";
  });
}
