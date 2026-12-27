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
import { confirmPost, openMenu, postNotice } from "./posting";
import { comment, openReview, pending } from "./review";
import { metadataSetter } from "./workspace-metadata";

// For a daemon whose plugin no other test uses as it stops.
changesSettings();

test.slow();

// Comments on the pull request's last line, and has the review be posted by a server that stops as
// it's submitted, and starts again.
async function postAndStop(
  { app, page, daemon }: { app: App; page: Page; daemon: Daemon },
  pull: PullOnGitHub,
): Promise<void> {
  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");
  await openMenu(page, await openReview(page, 1));
  await confirmPost(page, "Comment", `Confirm: post 1 comment as ${viewer}?`);
  await pull.askedFor("submitPullRequestReview");
  // As one who's left, whose page would say the plugin's gone.
  await page.goto("about:blank");
  await paseoUi(daemon, ["paseo", "plugin", "reload", pluginId]);
  await app.showWorkspace();
  await showTab(page, "Commits");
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

const finding =
  "Nothing can be posted until it's known whether the review last posted reached GitHub. Better Diff is finding out.";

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

  await expect(postNotice(opened)).toHaveText(finding);
  expect(await pull.reviews()).toMatchObject([{ author: "bob" }, { state: "PENDING" }]);

  await letTimePass(set);

  await expect(postNotice(opened)).toHaveCount(0, { timeout: 20_000 });
  await expect(pending(opened, "Not needed")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([{ author: "bob" }]);

  await openMenu(page, opened);
  await confirmPost(page, "Comment", `Confirm: post 1 comment as ${viewer}?`);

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
  await expect(postNotice(await openReview(page, 1))).toHaveText(finding);
  await letTimePass(set);

  await expect(pending(page, "Not needed")).toHaveCount(0, { timeout: 20_000 });
  await expect(button(page, "Review")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(threadSaying(page, viewer, "Not needed")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, state: "COMMENTED", body: "", comments: [{ body: "Not needed" }] },
  ]);
});
