import type { Page } from "@playwright/test";

import { startedAgentsSent } from "./agents";
import type { Agents } from "./agents";
import { expect, test } from "./fixtures";
import { hint, hunkBar } from "./keyboard";
import { box, openFile } from "./panel";
import { agentItem, agentMenu, changeA, saveWithEnter } from "./review";
import {
  answerGitHub,
  listedThread,
  noteField,
  onLine,
  onSide,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

// Has a.txt changed, with a thread by grace and one by linus on its lines, and focus on the first.
async function onThread(page: Page, app: { openPanel: () => Promise<void> }): Promise<void> {
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onSide("new", 5) },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("t");
  await expect(threadOf(page, "grace")).toBeFocused();
}

// The text of the one message the agent was sent.
function textSent(agent: Awaited<ReturnType<Agents["start"]>>): () => string {
  return () => JSON.stringify(agent.sent());
}

test("on a thread, G and Enter send it to the first of the agents listed, with focus back on it, and nothing of a note", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await onThread(page, app);

  const reviewer = await agents.start("Reviewer");

  await threadOf(page, "grace").focus();
  await expect(hint(page, "G", "Send to agent")).toBeVisible();
  await page.keyboard.press("g");
  await expect(noteField(page)).toBeFocused();
  await expect(hint(page, "↩|Enter", "Send")).toBeVisible();
  await expect(page.getByText("Send a.txt:2 to", { exact: true })).toBeVisible();
  await expect(agentMenu(page).getByRole("menuitem")).toHaveText([/^Reviewer/u, /^New agent/u]);

  const first = await agentItem(page, "Reviewer").getAttribute("id");

  await expect(noteField(page)).toHaveAttribute("aria-activedescendant", String(first));

  await page.keyboard.press("Enter");

  await expect(page.getByText("Thread sent to Reviewer.", { exact: true })).toBeVisible();
  await expect(threadOf(page, "grace")).toBeFocused();
  expect(reviewer.sent()).toMatchObject([
    [{ type: "text", text: expect.stringMatching(/^Please address this review thread of/u) }],
  ]);
});

test("Enter pressed before the agents are listed sends the thread once they are, with what was typed meanwhile", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await onThread(page, app);

  const reviewer = await agents.start("Reviewer");

  await threadOf(page, "grace").focus();
  await page.keyboard.press("g");
  await page.keyboard.type("Now");
  await page.keyboard.press("Enter");

  await expect(page.getByText("Thread sent to Reviewer.", { exact: true })).toBeVisible();
  expect(reviewer.sent()).toMatchObject([
    [
      {
        text: expect.stringMatching(
          /^Now\n\nThis is about the review thread below, on someone else's/u,
        ),
      },
    ],
  ]);
});

test("what's typed in the menu goes in its note, whichever keys the panel has for the letters, and leads what the agent highlighted is sent, as it was typed", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await onThread(page, app);

  const other = await agents.start("Other");

  await agents.start("Reviewer");
  await threadOf(page, "grace").focus();
  await page.keyboard.press("g");
  await expect(agentItem(page, "Other")).toBeVisible();
  await page.keyboard.type("gdont srcbh > quote");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("?/");
  // In the note's first line, where it moves the caret, and then after its last.
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowDown");

  const highlighted = await agentItem(page, "Other").getAttribute("id");

  await expect(noteField(page)).toHaveAttribute("aria-activedescendant", String(highlighted));
  await expect(noteField(page)).toHaveValue("gdont srcbh > quote\n?/");

  await page.keyboard.press("Enter");

  await expect(page.getByText("Thread sent to Other.", { exact: true })).toBeVisible();
  expect(textSent(other)()).toContain(
    JSON.stringify("gdont srcbh > quote\n?/\n\nThis is about the").slice(1, -1),
  );
});

test("the pointer highlights the agent it moves over, as ↓ and ↑ do, with focus still in the note, and Enter sends to the one highlighted last", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await onThread(page, app);

  const other = await agents.start("Other");

  await agents.start("Reviewer");
  await threadOf(page, "grace").focus();
  await page.keyboard.press("g");

  async function expectHighlighted(agent: string): Promise<void> {
    const id = await agentItem(page, agent).getAttribute("id");

    await expect(noteField(page)).toHaveAttribute("aria-activedescendant", String(id));
    await expect(noteField(page)).toBeFocused();
  }

  await agentItem(page, "Other").hover();
  await expectHighlighted("Other");

  await page.keyboard.press("ArrowUp");
  await expectHighlighted("Reviewer");

  await agentItem(page, "Other").hover({ position: { x: 20, y: 10 } });
  await expectHighlighted("Other");

  await page.keyboard.press("Enter");

  await expect(page.getByText("Thread sent to Other.", { exact: true })).toBeVisible();
  await expect.poll(other.sent).toHaveLength(1);
});

test("the note's a line tall until more's written, and stays as written though the menu's closed, for the same thread alone, until it's sent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await onThread(page, app);
  await agents.start("Reviewer");
  await threadOf(page, "grace").focus();
  await page.keyboard.press("g");
  await expect(noteField(page)).toBeFocused();

  const { height } = await box(noteField(page));

  async function heightNow(): Promise<number> {
    const now = await box(noteField(page));

    return now.height;
  }

  await page.keyboard.type("One");
  await expect(noteField(page)).toHaveValue("One");
  await expect.poll(heightNow).toBe(height);
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Two");
  await expect.poll(heightNow).toBe(2 * height);

  await page.keyboard.press("Escape");

  await expect(noteField(page)).toHaveCount(0);
  await expect(threadOf(page, "grace")).toBeFocused();

  await page.keyboard.press("t");
  await expect(threadOf(page, "linus")).toBeFocused();
  await page.keyboard.press("g");

  await expect(noteField(page)).toHaveValue("");

  await page.keyboard.press("Escape");
  await expect(threadOf(page, "linus")).toBeFocused();
  await page.keyboard.press("Shift+T");
  await expect(threadOf(page, "grace")).toBeFocused();
  await page.keyboard.press("g");

  await expect(noteField(page)).toHaveValue("One\nTwo");

  await page.keyboard.type("!");

  await expect(noteField(page)).toHaveValue("One\nTwo!");

  await agentItem(page, "Reviewer").click();
  await expect(page.getByText("Thread sent to Reviewer.", { exact: true })).toBeVisible();
  await expect(threadOf(page, "grace")).toBeFocused();
  await page.keyboard.press("g");

  await expect(noteField(page)).toHaveValue("");
});

test("what's typed on right after Enter sent a note does nothing, and after one that says nothing, keys act at once", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await onThread(page, app);

  const reviewer = await agents.start("Reviewer");

  await threadOf(page, "grace").focus();
  await page.keyboard.press("g");
  await expect(agentItem(page, "Reviewer")).toBeVisible();
  await page.keyboard.type("Keep the API");
  await page.keyboard.press("Enter");
  await expect(noteField(page)).toHaveCount(0);
  await page.keyboard.type("gt");

  await expect(threadOf(page, "grace")).toBeFocused();
  await expect(noteField(page)).toHaveCount(0);
  await expect.poll(reviewer.sent).toHaveLength(1);

  await page.waitForTimeout(600);
  await page.keyboard.press("g");
  await expect(agentItem(page, "Reviewer")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(noteField(page)).toHaveCount(0);
  await expect(threadOf(page, "grace")).toBeFocused();
  await page.keyboard.press("t");

  await expect(threadOf(page, "linus")).toBeFocused();
});

test("a thread the agent refuses says why, and its note is there to send again", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await onThread(page, app);
  await agents.startRefusing("Refusing");
  await threadOf(page, "grace").focus();
  await page.keyboard.press("g");
  await page.keyboard.type("Keep the API");
  await saveWithEnter(page);

  await expect(threadOf(page, "grace")).toContainText("Couldn't send the thread: Refused.");
  await expect(threadOf(page, "grace")).toBeFocused();
  await expect(threadOf(page, "grace")).not.toContainText("Refusing");

  await page.keyboard.press("g");

  await expect(noteField(page)).toHaveValue("Keep the API");
});

test("in the Pull request tab, G on a thread's row sends it, with focus back on the row, and Shift+G sends the unresolved ones", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await onThread(page, app);

  const reviewer = await agents.start("Reviewer");

  await showPull(page);

  const row = threadRow(page, "linus");

  await row.click();
  await expect(hint(page, "G", "Send to agent")).toBeVisible();
  await expect(hint(page, "Shift\\+G|⇧G", "Send threads")).toBeVisible();
  await page.keyboard.press("g");
  await expect(noteField(page)).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByText("Thread sent to Reviewer.", { exact: true })).toBeVisible();
  await expect(row).toBeFocused();
  await expect(listedThread(page, "linus")).toContainText(/(?:With Reviewer|Reviewer finished)/u);
  expect(textSent(reviewer)()).toContain("Why linus?");

  await page.keyboard.press("Shift+G");
  await expect(noteField(page)).toBeFocused();
  await page.keyboard.press("Enter");

  await expect.poll(reviewer.sent).toHaveLength(2);
  await expect(row).toBeFocused();
  expect(JSON.stringify(reviewer.sent()[1])).toContain("Why grace?");
  expect(JSON.stringify(reviewer.sent()[1])).not.toContain("Why linus?");
});

test("Shift+G anywhere in the panel sends the unresolved threads, to a new agent too, and types a G in a text field", async ({
  app,
  elsewhere,
  page,
  repository,
}) => {
  changeA(repository);
  await onThread(page, app);
  await elsewhere.start("Elsewhere");
  await threadOf(page, "grace").focus();
  await page.keyboard.press("Escape");
  await expect(hint(page, "Shift\\+G|⇧G", "Send threads")).toBeVisible();
  await page.keyboard.press("Shift+G");
  await expect(page.getByText("Send a.txt:2 and a.txt:5 to", { exact: true })).toBeVisible();
  await expect(noteField(page)).toBeFocused();
  await page.keyboard.press("Shift+G");
  await expect(noteField(page)).toHaveValue("G");
  await expect(agentMenu(page).getByRole("menuitem")).toHaveText([/^New agent/u]);
  await page.keyboard.press("Enter");

  await expect(page.getByText("2 threads sent to a new agent.", { exact: true })).toBeVisible();
  await expect(hunkBar(page, "a.txt")).toBeFocused();
  await expect
    .poll(() => startedAgentsSent(repository))
    .toMatchObject([
      [{ text: expect.stringMatching(/^G\n\nThis is about the 2 review threads below/u) }],
    ]);
  await expect(threadOf(page, "grace")).toContainText("Follow-up on #12 finished·Just now", {
    timeout: 15_000,
  });
});
