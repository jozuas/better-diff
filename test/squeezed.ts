// The whitespace git's --ignore-all-space ignores, as Hide whitespace does.
const gitWhitespace = new Set([" ", "\t", "\r", "\n"]);

// The text without that whitespace, as a version's lines are compared with what a comment's line
// was.
export function squeezed(text: string): string {
  return text
    .split("")
    .filter((character) => !gitWhitespace.has(character))
    .join("");
}
