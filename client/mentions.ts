import { fenced, inTicks, notShown, quoted } from "./plain-text";

// What in a comment mentions nobody: code, what it quotes, which someone else wrote, what doesn't show,
// and addresses.
const others = [fenced, quoted, inTicks, notShown, /https?:\/\/\S+/giu];

// What's after an @, whole, as of "@octocat-bot", or "@octocat/tools", and not in "ada@octocat".
const named = /(?<=(?<![a-z0-9]_*)@)[a-z0-9]+(?:[-_./]+[a-z0-9]+)*/gu;

// Whether a comment, as Markdown, mentions the account, however it's capitalized, as GitHub has it.
export function mentions(markdown: string, login: string): boolean {
  let said = markdown;

  for (const other of others) {
    said = said.replaceAll(other, " ");
  }

  return Array.from(said.toLowerCase().matchAll(named), ([name]) => name).includes(
    login.toLowerCase(),
  );
}
