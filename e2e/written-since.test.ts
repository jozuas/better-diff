import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { openA, send, threads } from "./handed";
import { changeA } from "./review";
import {
  answerGitHub,
  buttonIn,
  listUnder,
  pullIn,
  sectionOf,
  showPull,
  standingAt,
  threadBy,
  threadRow,
} from "./threads";

// Has GitHub say that someone else has written in grace's thread since, and reads it again.
async function writeInGraces(page: Page, github: Awaited<ReturnType<typeof answerGitHub>>) {
  const { comments } = threadBy("grace");

  github.threads = [
    threadBy("grace", { comments: [...comments, ...threadBy("later").comments] }),
    threadBy("linus"),
  ];
  await page.reload();
  await showPull(page);
  await expect(threadRow(page, "grace")).toContainText("Why later?");
}

test("a thread someone else writes in while an agent has it waits for the viewer, still says which agent has it, and isn't among those sent together until that's finished with it", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.read = { isOwn: true };
  await openA(page, app);

  const reviewer = await agents.start("Reviewer");

  await send(page, "grace", "Reviewer", "Work");
  await showPull(page);
  await expect(standingAt(page, "#12, 1 waiting for you, 1 with an agent")).toBeVisible();

  await writeInGraces(page, github);

  await expect(listUnder(page, "WAITING FOR YOU (2)")).toContainText("With Reviewer");
  await expect(standingAt(page, "#12, 2 waiting for you")).toBeVisible();
  await expect(buttonIn(pullIn(page), "Send 1 to agent")).toBeVisible();

  reviewer.finish();

  await expect(threadRow(page, "grace")).toContainText("Reviewer finished", { timeout: 15_000 });
  await expect(sectionOf(page, "WAITING FOR YOU (2)")).toBeVisible();
  await expect(buttonIn(pullIn(page), "Send 2 to agent")).toBeVisible();
});

test("an agent that failed at a thread is still said to have in its row, and in the bar under the diff, once someone else has written in it", async ({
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
  await send(page, "grace", "Reviewer", "Fail");
  await showPull(page);
  await expect(standingAt(page, "#12, Reviewer failed, 2 waiting for you")).toBeVisible({
    timeout: 15_000,
  });

  await writeInGraces(page, github);

  await expect(threadRow(page, "grace")).toContainText("Reviewer failed");
  await expect(standingAt(page, "#12, Reviewer failed, 2 waiting for you")).toBeVisible();
});
