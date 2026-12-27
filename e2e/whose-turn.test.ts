import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { agentItem, changeA } from "./review";
import {
  answerGitHub,
  leaveList,
  listedThread,
  noteField,
  onLine,
  onSide,
  pressOnRow,
  pullIn,
  pullTab,
  showPull,
  standingAt,
  threadBy,
  threadRow,
} from "./threads";

// A thread by grace, and one by linus.
function threads() {
  return [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onSide("new", 5) },
  ];
}

// Sends the thread to the agent from its row, with a note, and moves focus on, to the section's heading.
async function sendOn(page: Page, thread: string, agent: string, note: string): Promise<void> {
  await pressOnRow(page, thread, "Send to agent");
  await noteField(page).fill(note);
  await agentItem(page, agent).click();
  await expect(threadRow(page, thread)).toBeFocused();
  await leaveList(page);
  await page.keyboard.press("Alt+ArrowUp");
}

function section(page: Page, heading: string): Locator {
  return pullIn(page).getByRole("list", { name: heading, exact: true });
}

test("on the viewer's own pull request, the threads an agent has are in a section of their own, once focus leaves them, and aren't counted as waiting for the viewer, until it's finished with them", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await app.openPanel();

  const reviewer = await agents.start("Reviewer");

  await showPull(page);
  await expect(standingAt(page, "#12, 2 waiting for you")).toBeVisible();
  await pressOnRow(page, "grace", "Send to agent");
  await noteField(page).fill("Work");
  await agentItem(page, "Reviewer").click();

  await expect(section(page, "WAITING FOR YOU (2)")).toContainText("With Reviewer");
  await expect(threadRow(page, "grace")).toBeFocused();

  await leaveList(page);
  await page.keyboard.press("Alt+ArrowUp");

  await expect(standingAt(page, "#12, 1 waiting for you, 1 with an agent")).toBeVisible();
  await expect(section(page, "WITH AGENTS (1)")).toContainText("Why grace?");
  await expect(section(page, "WAITING FOR YOU (1)")).toContainText("Why linus?");
  await expect(pullTab(page)).toHaveAccessibleName("Pull request #12, 1 waiting for you");

  reviewer.finish();

  await expect(section(page, "WAITING FOR YOU (2)")).toContainText("Reviewer finished", {
    timeout: 15_000,
  });
  await expect(standingAt(page, "#12, 2 waiting for you")).toBeVisible();
  await expect(pullTab(page)).toHaveAccessibleName("Pull request #12, 2 waiting for you");
});

// An element on the page, which the tests typecheck without the DOM library to describe.
interface Colored {
  ownerDocument: { defaultView: { getComputedStyle: (element: Colored) => { color: string } } };
}

// What color the text shows in.
async function colorOf(text: Locator): Promise<string> {
  const color = await text.evaluate(
    (element: Colored) => element.ownerDocument.defaultView.getComputedStyle(element).color,
  );

  return color;
}

test("an agent that needs permission to go on with a thread, or failed at it, says so in its row and in the bar under the diff, in the warning color, and the thread waits for the viewer, until it goes on, or the viewer has written there since", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await app.openPanel();

  const reviewer = await agents.start("Reviewer");

  await agents.start("Linter");
  await showPull(page);
  await sendOn(page, "grace", "Reviewer", "Ask");

  const asking = standingAt(page, "#12, Reviewer needs permission, 2 waiting for you");
  const said = threadRow(page, "grace").getByText("needs permission", { exact: true });

  await expect(asking).toBeVisible({ timeout: 15_000 });
  await expect(threadRow(page, "grace")).toHaveAccessibleDescription("Reviewer needs permission");
  expect(await colorOf(said)).toBe(
    await colorOf(asking.getByText("Reviewer needs permission", { exact: true })),
  );
  expect(await colorOf(said)).not.toBe(
    await colorOf(threadRow(page, "grace").getByText("a.txt", { exact: true })),
  );

  await reviewer.allow();
  await sendOn(page, "linus", "Linter", "Fail");

  await expect(standingAt(page, "#12, Linter failed, 2 waiting for you")).toBeVisible({
    timeout: 15_000,
  });
  await expect(listedThread(page, "linus")).toContainText("Linter failed");
  await expect(threadRow(page, "grace")).toContainText("Reviewer finished");

  github.threads = [
    threadBy("grace"),
    threadBy("linus", { comments: [...threadBy("linus").comments, ...threadBy("ada").comments] }),
  ];
  await page.reload();

  await expect(standingAt(page, "#12, 1 waiting for you, 1 other unresolved")).toBeVisible();
});

test("a long title of an agent is cut short in the thread's row and in the bar under the diff, but what became of the thread isn't, nor how long ago, nor what the bar says after it, and a screen reader reads all of it", async ({
  agents,
  app,
  page,
  repository,
}) => {
  const title = "Address review feedback on the sliding window";

  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await app.openPanel();
  await agents.start(title);
  await showPull(page);
  await sendOn(page, "grace", title, "Fail");

  const bar = standingAt(page, `#12, ${title} failed, 2 waiting for you`);
  const row = threadRow(page, "grace");

  await expect(bar).toBeVisible({ timeout: 15_000 });
  await expect(bar).toContainText("#12 · Address review feedback… failed · 2 waiting for you");
  await expect(row.getByText("failed", { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(row.getByText("Just now", { exact: true })).toBeInViewport({ ratio: 1 });
  await expect(row).toHaveAccessibleDescription(new RegExp(`^${title} failed`, "u"));
});
