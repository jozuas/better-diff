import type { Page } from "@playwright/test";

import type { PullThread } from "../shared/pull-threads";
import { pullReview } from "../test/pull-reviews";
import { threadComment } from "../test/pull-threads";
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

// A thread the author started two seconds into 1970.
function asked(author: string): PullThread {
  return threadBy(author, {
    comments: [threadComment({ id: author, author, body: `Why ${author}?`, written: 2000 })],
  });
}

test("a reply the viewer's posted takes the dot from its thread alone, and a review of theirs from every thread", async ({
  app,
  page,
  repository,
}) => {
  const [grace, linus] = [asked("grace"), asked("linus")];
  const first = pullReview({ id: "r1", author: "ada", body: "Not yet", submitted: 1000 });
  const reply = threadComment({ id: "c2", author: "ada", body: "Because", written: 3000 });
  const ofReply = { ...first, id: "r2", verdict: "commented", body: "", submitted: 3000 } as const;

  changeA(repository);

  const github = await answerGitHub(page, [
    { thread: grace, place: onLine(2) },
    { thread: linus, place: onLine(4) },
  ]);

  github.read = { reviews: [first] };
  await page.clock.install();
  await app.openPanel();
  await showPull(page);

  await expect(threadRow(page, "grace")).toHaveAccessibleName(/, new/u);
  await expect(threadRow(page, "linus")).toHaveAccessibleName(/, new/u);

  github.threads = [{ ...grace, comments: [...grace.comments, reply] }, linus];
  github.read = { reviews: [first, ofReply] };
  await page.clock.fastForward(60_000);

  await expect(threadRow(page, "grace")).not.toHaveAccessibleName(/, new/u);
  await expect(threadRow(page, "linus")).toHaveAccessibleName(/, new/u);

  github.read = { reviews: [first, ofReply, { ...first, id: "r3", submitted: 4000 }] };
  await page.clock.fastForward(60_000);

  await expect(threadRow(page, "linus")).not.toHaveAccessibleName(/, new/u);
});
