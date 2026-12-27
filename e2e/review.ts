import type { Locator, Page } from "@playwright/test";

import { commitAll, runGit, writeFile } from "../test/repository";
import { expect } from "./fixtures";
import { box, button, line } from "./panel";

// Commits `a.txt`, then changes its third line and adds one at its end, in one hunk.
export function changeA(repository: string): void {
  writeFile(repository, "a.txt", "kept\nalpha\nbravo\ncharlie\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\ncharlie\ndelta\n");
}

// Commits `b.txt` as one line, alongside `a.txt` as changeA does, and then adds one to it.
export function changeAAndB(repository: string): void {
  writeFile(repository, "b.txt", "one\n");
  changeA(repository);
  writeFile(repository, "b.txt", "one\nTWO\n");
}

// Commits `a.txt`, stages a change to its second line, and changes that line again in the worktree,
// so that the staged diff adds a line only the index has.
export function changeOnlyInIndex(repository: string): void {
  writeFile(repository, "a.txt", "one\ntwo\nthree\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "one\nTWO\nthree\n");
  runGit(repository, ["add", "a.txt"]);
  writeFile(repository, "a.txt", "one\nTwo\nthree\n");
}

export function editor(scope: Page | Locator): Locator {
  return scope.getByRole("textbox", { name: "Review comment", exact: true });
}

// Starts a comment on the line, the first with the text, with the button the pointer over it shows.
export async function startComment(page: Page, text: string): Promise<void> {
  await line(page, text).first().hover();
  await button(page, "Add review comment").click();
}

// Saves what's being written with Enter, and waits for long enough that what's typed next isn't typed
// on, which does nothing.
export async function saveWithEnter(page: Page): Promise<void> {
  await page.keyboard.press("Enter");
  await page.waitForTimeout(600);
}

// Answers what's asked with the key, once that has shown for long enough to be read, as before that no key
// does.
export async function answerWith(page: Page, key: string): Promise<void> {
  await page.waitForTimeout(500);
  await page.keyboard.press(key);
}

// The lines of the branch's diff of `a.txt` as commitTwice commits it, as a review of the branch sends
// them around one.
export const committedLines = [
  { oldLineNumber: 1, newLineNumber: 1, type: "context", content: "kept" },
  { oldLineNumber: 2, newLineNumber: 2, type: "context", content: "alpha" },
  { oldLineNumber: 3, newLineNumber: null, type: "remove", content: "bravo" },
  { oldLineNumber: null, newLineNumber: 3, type: "add", content: "BRAVO" },
  { oldLineNumber: 4, newLineNumber: 4, type: "context", content: "charlie" },
  { oldLineNumber: null, newLineNumber: 5, type: "add", content: "delta" },
];

// The comment of the name that says each of the body's lines, under its line or in the review.
function saying(scope: Page | Locator, name: string, body: string): Locator {
  let shown = scope.getByRole("group", { name, exact: true });

  for (const said of body.split("\n")) {
    shown = shown.filter({ hasText: said });
  }

  return shown;
}

export function pending(scope: Page | Locator, body: string): Locator {
  return saying(scope, "Pending review comment", body);
}

export function unfinished(scope: Page | Locator, body: string): Locator {
  return saying(scope, "Unfinished review comment", body);
}

// The lines something on others now says it was on.
export function originalLines(shown: Locator): Locator {
  return shown.getByRole("group", { name: "Original lines", exact: true });
}

// Comments on the line, and waits for the comment to show, which is shorter than where it's written,
// so the lines under it move up.
export async function comment(page: Page, text: string, body: string): Promise<void> {
  await startComment(page, text);
  await editor(page).fill(body);
  await button(page, "Save review comment").click();
  await expect(pending(page, body).first()).toBeVisible();
}

// The pending comment's button that deletes it, which asks for confirmation.
export function deleteButton(shown: Locator): Locator {
  return shown.getByRole("button", { name: "Delete review comment", exact: true });
}

export function confirmDelete(shown: Locator): Locator {
  return shown.getByRole("button", { name: "Confirm delete?", exact: true });
}

// Deletes the pending comment with its button, pressed again to confirm it.
export async function deleteComment(shown: Locator): Promise<void> {
  await deleteButton(shown).click();
  await confirmDelete(shown).click();
}

// What Paseo's own diff sends an agent with a review.
export const prompt = { type: "text", text: "Please address this code review." };

export function review(page: Page): Locator {
  return page.getByRole("dialog", { name: "Review", exact: true });
}

// Opens the review from the bar under the diff, whose button says how many comments are pending.
export async function openReview(page: Page, count: number): Promise<Locator> {
  await button(page, `Review (${String(count)})`).click();
  await expect(review(page)).toBeVisible();

  return review(page);
}

// What the review lists under the heading.
export function listedUnder(opened: Locator, heading: string): Locator {
  return opened.getByRole("list", { name: heading, exact: true });
}

export function sendButton(scope: Locator): Locator {
  return scope.getByRole("button", { name: "Send to agent\u2026", exact: true });
}

// The menu of agents to send the review to, which Send to agent… opens.
export function agentMenu(page: Page): Locator {
  return page.getByRole("menu", { name: "Choose an agent", exact: true });
}

// The item of the menu of agents for the agent with the title, whatever it says the agent's doing.
export function agentItem(page: Page, agent: string): Locator {
  return agentMenu(page)
    .getByRole("menuitem")
    .filter({ has: page.getByText(agent, { exact: true }) });
}

// Sends the review to the agent with the title, chosen from the menu Send to agent… opens, once the
// review has found the workspace's agents.
export async function sendTo(page: Page, opened: Locator, agent: string): Promise<void> {
  await sendButton(opened).click();
  await agentItem(page, agent).click();
}

// The button that restores the review, or the comment, last sent, whoever that went to.
export function restoreButton(page: Page): Locator {
  return page.getByRole("button", { name: /^Restore (?:review|comment) sent to /u });
}

export function messageBox(scope: Locator): Locator {
  return scope.getByRole("textbox", { name: /^Message for/u });
}

// Expects the pending comment that says the body to be under the line with the text, and above the
// one with the other.
export async function expectBetween(
  page: Page,
  body: string,
  above: string,
  below: string,
): Promise<void> {
  await expect(pending(page, body)).toBeVisible();

  const over = await box(line(page, above));
  const shown = await box(pending(page, body));
  const under = await box(line(page, below));

  expect(shown.y).toBeGreaterThan(over.y);
  expect(shown.y).toBeLessThan(under.y);
}

// Whether the pending comment that says the body is under the line with the text, and above the one
// with the other, as they show now, as a poll that waits for it asks.
export async function isBetween(
  page: Page,
  body: string,
  above: string,
  below: string,
): Promise<boolean> {
  const over = await box(line(page, above));
  const shown = await box(pending(page, body));
  const under = await box(line(page, below));

  return over.y < shown.y && shown.y < under.y;
}

// Expects the pending comment that says the body to be under the line with the text.
export async function expectUnder(page: Page, body: string, above: string): Promise<void> {
  await expect(pending(page, body)).toBeVisible();

  const over = await box(line(page, above));
  const shown = await box(pending(page, body));

  expect(shown.y).toBeGreaterThan(over.y);
}
