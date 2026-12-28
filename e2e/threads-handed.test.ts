import type { Locator, Page } from "@playwright/test";

import { writeFile } from "../test/repository";
import { showTab } from "./commits";
import { expect, test } from "./fixtures";
import { openA, send, threads } from "./handed";
import { box, button, openFile } from "./panel";
import { agentItem, changeA, comment, openReview, sendTo } from "./review";
import {
  answerGitHub,
  buttonIn,
  noteField,
  pressOnRow,
  pullIn,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

// Expects what's said of the thread's agent to be at the other end from its buttons.
async function expectApart(thread: Locator, said: string): Promise<void> {
  const [all, last, note] = await Promise.all([
    box(thread),
    box(buttonIn(thread, "Send to agent")),
    box(thread.getByText(said, { exact: true })),
  ]);

  expect(note.x).toBeGreaterThan(last.x + last.width + 100);
  expect(note.x + note.width).toBeGreaterThan(all.x + all.width - 20);
}

function sinceSentRow(page: Page, none = false): Locator {
  return button(page, none ? "No changes since last sent" : "Changes since last sent");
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
  await expect(threadOf(page, "grace")).toHaveAccessibleDescription(
    "“Why grace?” Queued for Reviewer",
  );
  await expectApart(threadOf(page, "grace"), "Queued for Reviewer");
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
  await showPull(page);

  await expect(threadRow(page, "grace")).toContainText("Reviewer finished");
  await expect(threadRow(page, "grace")).toHaveAccessibleDescription(/^Reviewer finished/u);
  await expect(threadRow(page, "linus")).toHaveAccessibleDescription("");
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
  await showPull(page);
  await expect(buttonIn(pullIn(page), "Send 1 to agent")).toBeVisible();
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
  await showPull(page);
  await expect(buttonIn(pullIn(page), "Send 2 to agent")).toBeVisible();
});

test("a thread's resolving takes away which agent it was sent to, and someone else's comment on it since doesn't", async ({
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
  await expect(threadOf(page, "linus")).toContainText("Reviewer finished");
  await expect(threadOf(page, "grace")).not.toContainText("Reviewer");
});

test("the button over the threads in the Pull request tab sends those no agent has had, and says how many, and once there's none, all again", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, threads());
  await openA(page, app);

  const reviewer = await agents.start("Reviewer");

  await showPull(page);
  await expect(buttonIn(pullIn(page), "Send 2 to agent")).toBeVisible();
  await pressOnRow(page, "grace", "Send to agent");
  await agentItem(page, "Reviewer").click();

  await buttonIn(pullIn(page), "Send 1 to agent").click();
  await agentItem(page, "Reviewer").click();
  await expect.poll(reviewer.sent).toHaveLength(2);
  expect(JSON.stringify(reviewer.sent()[1])).not.toContain("Why grace?");

  await buttonIn(pullIn(page), "Send all again").click();
  await expect(noteField(page)).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByText("2 threads sent to Reviewer.", { exact: true })).toBeVisible();
  await expect(buttonIn(pullIn(page), "Send all again")).toBeFocused();
});

test("once threads are sent, what's changed since is told from then, but while an agent has some, from when they were sent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await openA(page, app);

  const reviewer = await agents.startWorking("Reviewer");

  await send(page, "grace", "Reviewer");
  await showTab(page, "Commits");
  await expect(sinceSentRow(page, true)).toBeVisible();

  writeFile(repository, "new.txt", "new\n");

  await expect(sinceSentRow(page)).toHaveText(/1 file$/u);

  await sinceSentRow(page).click();
  await expect(page.getByText(/^Since the threads sent .+ · Just now$/u)).toBeVisible();
  await showTab(page, "Files");
  await expect(button(page, "SINCE LAST SENT (1)")).toBeVisible();

  await openFile(page, "SINCE LAST SENT (1)", "new.txt");
  await showPull(page);
  await buttonIn(pullIn(page), "Send 1 to agent").click();
  await agentItem(page, "Reviewer").click();
  await expect(
    page.getByText("Thread queued for Reviewer until its turn ends.").last(),
  ).toBeVisible();
  await showTab(page, "Commits");

  await expect(sinceSentRow(page)).toHaveText(/1 file$/u);

  reviewer.finish();
  await showPull(page);
  await expect(threadRow(page, "linus")).toContainText("Reviewer finished", {
    timeout: 30_000,
  });
  await buttonIn(pullIn(page), "Send all again").click();
  await agentItem(page, "Reviewer").click();
  await showTab(page, "Commits");

  await expect(sinceSentRow(page, true)).toBeVisible();
});

test("a thread sent by itself leaves what's changed since the last review as it is, and threads sent together start it anew", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await openA(page, app);
  await agents.start("Reviewer");
  await comment(page, "delta", "Not needed");
  await sendTo(page, await openReview(page, 1), "Reviewer");
  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();
  writeFile(repository, "new.txt", "new\n");
  await send(page, "grace", "Reviewer");
  await expect(threadOf(page, "grace")).toContainText("Reviewer finished", { timeout: 15_000 });
  await showTab(page, "Commits");

  await expect(button(page, "Changes since last review")).toHaveText(/1 file$/u);

  await showPull(page);
  await buttonIn(pullIn(page), "Send 1 to agent").click();
  await agentItem(page, "Reviewer").click();
  await expect(threadRow(page, "linus")).toContainText("Reviewer finished", { timeout: 15_000 });
  await showTab(page, "Commits");

  await expect(sinceSentRow(page, true)).toBeVisible();
});

test("a review sent to another agent while one has threads leaves what's changed since they were sent as it is", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await openA(page, app);

  const reviewer = await agents.startWorking("Reviewer");
  const second = await agents.start("Second");

  await send(page, "grace", "Reviewer");
  await showTab(page, "Commits");
  await expect(sinceSentRow(page, true)).toBeVisible();

  writeFile(repository, "new.txt", "new\n");
  await comment(page, "delta", "Not needed");
  await sendTo(page, await openReview(page, 1), "Second");

  await expect.poll(second.sent).toHaveLength(1);
  await showTab(page, "Commits");
  await expect(sinceSentRow(page)).toHaveText(/1 file$/u);

  reviewer.finish();
  await expect(threadOf(page, "grace")).toContainText("Reviewer finished", { timeout: 15_000 });
  await comment(page, "delta", "Nor this");
  await sendTo(page, await openReview(page, 1), "Second");
  await expect.poll(second.sent).toHaveLength(2);
  await showTab(page, "Commits");

  await expect(button(page, "No changes since last review")).toBeVisible();
});
