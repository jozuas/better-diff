import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { changeA } from "./review";
import {
  answerGitHub,
  leaveList,
  onLine,
  sectionOf,
  showPull,
  standingAt,
  threadBy,
  threadRow,
} from "./threads";

// Two resolved threads, one of ada's by grace, without a word, and one by her.
function threads() {
  return [
    { thread: threadBy("ada", { isResolved: true, resolvedBy: "grace" }), place: onLine(2) },
    { thread: threadBy("dennis", { isResolved: true, resolvedBy: "ada" }), place: onLine(4) },
  ];
}

async function expectSeen(page: Page): Promise<void> {
  await expect(sectionOf(page, "RESOLVED (2)")).toBeVisible();
  await sectionOf(page, "RESOLVED (2)").click();
  await expect(threadRow(page, "ada")).toContainText("Resolved by grace, no reply");
  await expect(threadRow(page, "ada")).toHaveAccessibleName(
    /Why ada\?, Resolved by grace, no reply$/u,
  );
}

test("a thread of the viewer's that someone else resolved without a reply says so, and is new, as RESOLVED's heading says too, until the viewer's been on it, on the host's other clients as well", async ({
  app,
  otherDevice,
  page,
  repository,
}) => {
  const other = otherDevice.page;

  changeA(repository);
  await answerGitHub(page, threads());
  await answerGitHub(other, threads());
  await app.openPanel();
  await showPull(page);

  await expect(standingAt(page, "#12, All 2 threads resolved")).toBeVisible();

  const heading = sectionOf(page, "RESOLVED (2) · 1 new");

  await expect(heading).toHaveAttribute("aria-expanded", "false");

  await heading.click();

  await expect(threadRow(page, "ada")).toHaveText(
    /^a\.txt:2\s*Resolved by grace, no reply\s*ada Why ada\?$/u,
  );
  await expect(threadRow(page, "ada")).toHaveAccessibleName(
    /Why ada\?, new, Resolved by grace, no reply$/u,
  );
  await expect(threadRow(page, "dennis")).not.toContainText("Resolved");

  await threadRow(page, "ada").click();

  await expect(threadRow(page, "ada")).toBeFocused();
  await expect(threadRow(page, "ada")).toHaveAccessibleName(
    /Why ada\?, new, Resolved by grace, no reply$/u,
  );

  await leaveList(page);
  await page.keyboard.press("ArrowDown");

  await expect(threadRow(page, "ada")).toHaveAccessibleName(
    /Why ada\?, Resolved by grace, no reply$/u,
  );

  await sectionOf(page, "RESOLVED (2)").click();
  await page.reload();
  await expectSeen(page);
  await otherDevice.app.openPanel();
  await showPull(other);
  await expectSeen(other);
});
