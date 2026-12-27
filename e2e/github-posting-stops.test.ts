import type { Page } from "@playwright/test";
import { z } from "zod";

import { viewer } from "../test/github";
import { showTab } from "./commits";
import { askAbout, openDiscussed, threadSaying } from "./discussed";
import { changesSettings, expect, test } from "./fixtures";
import type { App } from "./fixtures";
import type { PullOnGitHub } from "./github";
import { button } from "./panel";
import { paseoUi, pluginId } from "./paseo";
import type { Daemon } from "./paseo";
import { notice, postAs } from "./posting";
import { comment, openReview, pending, review } from "./review";
import { buttonIn, pendingReply, replyEditor, threadOf } from "./threads";
import { metadataSetter } from "./workspace-metadata";

// For a daemon whose plugin no other test uses as it stops.
changesSettings();

test.slow();

function questionOf({ repository }: PullOnGitHub): string {
  return `Post 1 comment to ${repository} #12, as ${viewer}?`;
}

interface Paseo {
  app: App;
  page: Page;
  daemon: Daemon;
}

// Has the server that posts the review stop once it's asked GitHub for the field, and start again.
async function stopAt(
  { app, page, daemon }: Paseo,
  pull: PullOnGitHub,
  field: string,
): Promise<void> {
  await pull.askedFor(field);
  // As one who's left, whose page would say the plugin's gone.
  await page.goto("about:blank");
  await paseoUi(daemon, ["paseo", "plugin", "reload", pluginId]);
  await app.showWorkspace();
  await showTab(page, "Commits");
}

// Comments on the pull request's last line, and has the review be posted by a server that stops as
// it's submitted, and starts again.
async function postAndStop(paseo: Paseo, pull: PullOnGitHub): Promise<void> {
  const { app, page } = paseo;

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");
  await postAs(await openReview(page, 1), "Comment", questionOf(pull));
  await stopAt(paseo, pull, "submitPullRequestReview");
}

// What a workspace keeps of an attempt to post its review that hasn't ended.
const started = z.looseObject({ state: z.literal("started"), at: z.int() });

// Has it be longer since the workspace's review was tried to be posted than another copy of the plugin
// could take to, which the plugin's new server can't know there's none of.
async function letTimePass(set: Awaited<ReturnType<typeof metadataSetter>>): Promise<void> {
  const kept = Object.entries(await set({})).flatMap(([key, value]) => {
    const { success, data } = started.safeParse(value);

    return success ? [[key, { ...data, at: data.at - 120_000 }] as const] : [];
  });

  expect(kept).toHaveLength(1);
  await set(Object.fromEntries(kept));
}

const checking =
  "GitHub didn't answer. Checking whether your review got there: this can take two minutes.";

test("a review the host stopped posting before GitHub had it submitted isn't there, and its comments are still pending", async ({
  app,
  daemon,
  page,
  pullRequest,
  repository,
  workspace,
}) => {
  const set = await metadataSetter(page, workspace);
  const pull = await askAbout(repository, pullRequest);

  await pull.fail({ of: "submitPullRequestReview", answer: "hang" });
  await postAndStop({ app, page, daemon }, pull);

  const opened = await openReview(page, 1);

  await expect(opened.getByText(checking, { exact: true })).toBeVisible();
  expect(await pull.reviews()).toMatchObject([{ author: "bob" }, { state: "PENDING" }]);

  await letTimePass(set);

  await expect(
    opened.getByText("It didn't get there, and nothing was posted.", { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(pending(opened, "Not needed")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([{ author: "bob" }]);

  await postAs(opened, "Comment", questionOf(pull));

  await expect(threadSaying(page, viewer, "Not needed")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, state: "COMMENTED", body: "", comments: [{ body: "Not needed" }] },
  ]);
});

test("a review the host stopped posting once GitHub had it submitted is there once, and its comments no longer pend", async ({
  app,
  daemon,
  page,
  pullRequest,
  repository,
  workspace,
}) => {
  const set = await metadataSetter(page, workspace);
  const pull = await askAbout(repository, pullRequest);

  await pull.fail({ of: "submitPullRequestReview", isDone: true, answer: "hang" });
  await postAndStop({ app, page, daemon }, pull);
  await expect(notice(await openReview(page, 1), checking)).toBeVisible();
  await letTimePass(set);

  await expect(notice(review(page), "It got there: posted 1 comment.")).toBeVisible({
    timeout: 20_000,
  });
  await expect(pending(page, "Not needed")).toHaveCount(0);
  await expect(button(page, "Review")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(threadSaying(page, viewer, "Not needed")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, state: "COMMENTED", body: "", comments: [{ body: "Not needed" }] },
  ]);
});

test("a thread the host stopped resolving, once the reply that's to was posted, is resolved as the panel opens again", async ({
  app,
  daemon,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);
  const bobs = threadOf(page, "bob");

  await openDiscussed(page, app, pull);
  await buttonIn(bobs, "Reply to thread").click();
  await replyEditor(page).fill("So it's heard");
  await buttonIn(bobs, "Reply and resolve").click();
  await expect(pendingReply(bobs, "So it's heard")).toContainText("Resolves once posted");
  await pull.fail({ of: "resolveReviewThread", answer: "hang" });
  await postAs(
    await openReview(page, 1),
    "Comment",
    `Post 1 reply to ${pull.repository} #12, and resolve 1 thread, as ${viewer}?`,
  );
  await stopAt({ app, page, daemon }, pull, "resolveReviewThread");

  await expect(buttonIn(bobs, `Resolved by ${viewer}`)).toBeVisible({ timeout: 20_000 });
  await expect(pendingReply(page, "So it's heard")).toHaveCount(0);
  await expect(button(page, "Review")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, state: "COMMENTED", comments: [{ body: "So it's heard" }] },
  ]);
});
