import type { Page } from "@playwright/test";

import type { Posting } from "../shared/posting";
import { viewer } from "../test/github";
import { runGit } from "../test/repository";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import type { App } from "./fixtures";
import type { PullOnGitHub } from "./github";
import { confirmButton, notice, onPull, postAs, postButton, postQuestion } from "./posting";
import { openOverview, openPullOf } from "./pull-overview";
import { comment, messageBox, openReview, pending, sendTo } from "./review";

const question = "Post 1 comment to octo/sample #12, as ada?";

test("where the review was sent to an agent from another window as it was being posted, it says so, and else that it was changed", async ({
  agents,
  app,
  otherDevice,
  page,
  repository,
}) => {
  const answers: ((posting: Posting) => void)[] = [];

  const edited =
    "Nothing was posted, as the review was changed meanwhile. Look it over, and post it again.";

  commitTwice(repository);

  const pull = await onPull(page, {
    post: () => ({ kind: "stopped", why: "edited", url: null }),
  });

  await app.openPanel();
  await otherDevice.app.openPanel();
  await agents.start("Reviewer");
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await postAs(opened, "Comment", question);
  await expect(notice(opened, edited)).toBeVisible();

  pull.change({
    post: async () => {
      const posting = await new Promise<Posting>((resolve) => {
        answers.push(resolve);
      });

      return posting;
    },
  });
  await postAs(opened, "Comment", question);
  await expect.poll(() => answers.length).toBe(1);
  await sendTo(otherDevice.page, await openReview(otherDevice.page, 1), "Reviewer");
  await expect(pending(opened, "Why uppercase?")).toHaveCount(0);

  for (const answer of answers) {
    answer({ kind: "stopped", why: "edited", url: null });
  }

  await expect(
    notice(opened, "Nothing was posted, as the review was sent to an agent meanwhile."),
  ).toBeVisible();
});

// Asks whether to post a comment on `a.txt`, which the pull request changes from what `main` has, but not
// from what `next` has, which is on GitHub as well.
async function askOnA(
  page: Page,
  app: App,
  repository: string,
  pull: PullOnGitHub,
): ReturnType<typeof openReview> {
  runGit(repository, ["push", "--quiet", "origin", "HEAD~1:refs/heads/next"]);
  await openOverview(page, app, pull);
  await comment(page, "changed a", "Not needed");

  const opened = await openReview(page, 1);

  await postButton(opened).click();
  await expect(postQuestion(opened)).toContainText(
    `Post 1 comment to ${pull.repository} #12, as ${viewer}?`,
  );

  return opened;
}

test("what's asked before posting is taken back once Paseo finds the pull request into another branch", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);
  const opened = await askOnA(page, app, repository, pull);

  await pull.change({ into: "next" });
  await pull.found();

  await expect(postQuestion(opened)).toHaveCount(0, { timeout: 15_000 });
  await expect(messageBox(opened)).toBeFocused();
  await expect(pending(opened, "Not needed")).toContainText("Can't be posted");
  expect(await pull.reviews()).toStrictEqual([]);
});

test("where the pull request is into another branch since, and GitHub refuses a comment's line for that, the review says so, and marks the comment", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);
  const opened = await askOnA(page, app, repository, pull);

  await pull.change({ into: "next" });
  await confirmButton(opened).click();

  await expect(
    notice(
      opened,
      "Nothing was posted: the pull request is into next now. Post again without what's marked below.",
    ),
  ).toBeVisible();
  await expect(pending(opened, "Not needed")).toContainText("Can't be posted");
  expect(await pull.reviews()).toStrictEqual([]);
});
