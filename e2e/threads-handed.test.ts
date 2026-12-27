import type { Locator, Page } from "@playwright/test";

import { writeFile } from "../test/repository";
import { showTab } from "./commits";
import { expect, test } from "./fixtures";
import { button, openFile } from "./panel";
import { agentItem, changeA, review } from "./review";
import { answerGitHub, buttonIn, noteField, onLine, onSide, threadBy, threadOf } from "./threads";

// A thread by grace, and one by linus.
function threads() {
  return [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onSide("new", 5) },
  ];
}

async function openA(page: Page, app: { openPanel: () => Promise<void> }): Promise<void> {
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
}

// Sends the thread to the agent, from its button under its line, with a note, if it says anything.
async function send(page: Page, thread: string, agent: string, note = ""): Promise<void> {
  await buttonIn(threadOf(page, thread), "Send to agent").click();
  await noteField(page).fill(note);
  await agentItem(page, agent).click();
  await expect(noteField(page)).toHaveCount(0);
}

function sinceSentRow(page: Page, none = false): Locator {
  return button(page, none ? "No changes since last review" : "Changes since last review");
}

test("a thread says it's queued for the agent it was sent to, then with it, and once its turn on it ends, that it's finished, whatever it does next, though Paseo reloads, and on the host's other clients", async ({
  agents,
  app,
  otherDevice,
  page,
  repository,
}) => {
  const other = otherDevice.page;

  changeA(repository);
  await answerGitHub(page, threads());
  await answerGitHub(other, threads());
  await openA(page, app);
  await openA(other, otherDevice.app);

  const reviewer = await agents.startWorking("Reviewer");

  await send(page, "grace", "Reviewer");

  await expect(threadOf(page, "grace")).toContainText("Queued for Reviewer");
  await expect(threadOf(page, "grace")).toHaveAccessibleDescription("Queued for Reviewer");
  await expect(threadOf(other, "grace")).toContainText("Queued for Reviewer");
  await expect(threadOf(page, "linus")).not.toContainText("Reviewer");

  await page.reload();

  await expect(threadOf(page, "grace")).toContainText("Queued for Reviewer");

  reviewer.finish();

  await expect.poll(reviewer.sent, { timeout: 15_000 }).toHaveLength(1);
  await expect(threadOf(page, "grace")).toContainText(/Reviewer finished·Just now/u, {
    timeout: 15_000,
  });
  await expect(threadOf(other, "grace")).toContainText("Reviewer finished", { timeout: 15_000 });

  await reviewer.work();
  await page.reload();
  await button(page, "Review").click();

  await expect(threadOf(review(page), "grace")).toContainText("Reviewer finished");
  await expect(threadOf(review(page), "grace")).toHaveAccessibleDescription(/^Reviewer finished/u);
  await expect(threadOf(review(page), "linus")).toHaveAccessibleDescription("");
});

test("a thread says it's with the agent while that's at work on it, though Paseo reloads, and that it failed at it once it has", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, threads());
  await openA(page, app);

  const reviewer = await agents.start("Reviewer");

  await send(page, "grace", "Reviewer", "Work");
  await expect.poll(reviewer.working).toBe(true);
  await page.reload();

  await expect(threadOf(page, "grace")).toContainText(/With Reviewer·Just now/u);

  reviewer.finish();

  await expect(threadOf(page, "grace")).toContainText("Reviewer finished", { timeout: 15_000 });

  await send(page, "linus", "Reviewer", "Fail");

  await expect(threadOf(page, "linus")).toContainText("Reviewer failed", { timeout: 15_000 });
  await button(page, "Review").click();
  await expect(buttonIn(review(page), "Send 1 to agent")).toBeVisible();
});

test("a thread queued behind a turn that's stopped says the agent hasn't started it, and is sent again with the others", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, threads());
  await openA(page, app);

  const reviewer = await agents.startWorking("Reviewer");

  await send(page, "grace", "Reviewer");
  await expect(threadOf(page, "grace")).toContainText("Queued for Reviewer");
  await reviewer.stop();

  await expect(threadOf(page, "grace")).toContainText("Not started by Reviewer", {
    timeout: 15_000,
  });
  await button(page, "Review").click();
  await expect(buttonIn(review(page), "Send 2 to agent")).toBeVisible();
});

test("a thread's resolving, or a comment on it since, takes away which agent it was sent to", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  await openA(page, app);
  await agents.start("Reviewer");
  await send(page, "grace", "Reviewer");
  await send(page, "linus", "Reviewer");

  await expect(threadOf(page, "linus")).toContainText("Reviewer finished", { timeout: 15_000 });
  await expect(threadOf(page, "grace")).toContainText("Reviewer finished", { timeout: 15_000 });

  await buttonIn(threadOf(page, "grace"), "Resolve thread").click();
  await expect(threadOf(page, "grace")).not.toContainText("Reviewer");

  github.threads = [
    threadBy("grace", { isResolved: true }),
    threadBy("linus", {
      comments: [...threadBy("linus").comments, ...threadBy("later").comments],
    }),
  ];
  await page.reload();

  await expect(threadOf(page, "linus")).toContainText("Why later?");
  await expect(threadOf(page, "linus")).not.toContainText("Reviewer");
});

test("the button over the review's threads sends those no agent has had, and says how many, and once there's none, all again", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, threads());
  await openA(page, app);

  const reviewer = await agents.start("Reviewer");

  await button(page, "Review").click();
  await expect(buttonIn(review(page), "Send 2 to agent")).toBeVisible();
  await buttonIn(threadOf(review(page), "grace"), "Send to agent").click();
  await agentItem(page, "Reviewer").click();

  await buttonIn(review(page), "Send 1 to agent").click();
  await agentItem(page, "Reviewer").click();
  await expect.poll(reviewer.sent).toHaveLength(2);
  expect(JSON.stringify(reviewer.sent()[1])).not.toContain("Why grace?");

  await buttonIn(review(page), "Send all again").click();
  await expect(noteField(page)).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByText("2 threads sent to Reviewer.", { exact: true })).toBeVisible();
  await expect(buttonIn(review(page), "Send all again")).toBeFocused();
});

test("once threads are sent, what's changed since is told from then, but while an agent has some, from when they were sent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, threads());
  await openA(page, app);

  const reviewer = await agents.startWorking("Reviewer");

  await send(page, "grace", "Reviewer");
  await showTab(page, "Commits");
  await expect(sinceSentRow(page, true)).toBeVisible();

  writeFile(repository, "new.txt", "new\n");

  await expect(sinceSentRow(page)).toHaveText(/1 file$/u);

  await sinceSentRow(page).click();
  await expect(page.getByText(/^Since the review sent .+ · Just now$/u)).toBeVisible();
  await showTab(page, "Files");
  await expect(button(page, "SINCE LAST REVIEW (1)")).toBeVisible();

  await openFile(page, "SINCE LAST REVIEW (1)", "new.txt");
  await button(page, "Review").click();
  await buttonIn(review(page), "Send 1 to agent").click();
  await agentItem(page, "Reviewer").click();
  await expect(
    page.getByText("Thread queued for Reviewer until its turn ends.").last(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await showTab(page, "Commits");

  await expect(sinceSentRow(page)).toHaveText(/1 file$/u);

  reviewer.finish();
  await button(page, "Review").click();
  await expect(threadOf(review(page), "linus")).toContainText("Reviewer finished", {
    timeout: 30_000,
  });
  await buttonIn(review(page), "Send all again").click();
  await agentItem(page, "Reviewer").click();
  await page.keyboard.press("Escape");

  await expect(sinceSentRow(page, true)).toBeVisible();
});
