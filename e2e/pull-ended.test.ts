import { viewer } from "../test/github";
import { runGit } from "../test/repository";
import { commitFile, commitRow, commitTwice, comparisonBar, fact, gitLines } from "./commits";
import { askAbout, openDiscussed } from "./discussed";
import { expect, test } from "./fixtures";
import { postAs } from "./posting";
import { pullBar } from "./pull-overview";
import { comment, messageBox, openReview, pending } from "./review";
import { pendingReply, pullTab, reply, threadOf } from "./threads";

test("once a pull request's merged with a merge commit, and that's fetched, what its branch changes stays, with its commits, its threads and what's commented on its lines, as Paseo reloads too", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "And this?");
  await expect(commitRow(page, "COMMITS (2)", "Shout bravo")).toBeVisible();

  await pull.merge();
  runGit(repository, ["fetch", "--quiet", "origin"]);
  expect(gitLines(repository, ["rev-list", "origin/main..fix-login"])).toStrictEqual([]);
  await pull.found();
  // Which shows once the commits have been read again since.
  commitFile(repository, "b.txt", "b\n", "Go on");

  await expect(commitRow(page, "COMMITS (3)", "Shout bravo")).toBeVisible();
  await expect(threadOf(page, "bob")).toBeVisible();
  await expect(pending(page, "And this?")).toBeVisible();

  await page.reload();

  await expect(commitRow(page, "COMMITS (3)", "Shout bravo")).toBeVisible();
  await expect(fact(pullBar(page), "State")).toContainText("Merged into main");
  await expect(threadOf(page, "bob")).toBeVisible();
  await expect(pending(page, "And this?")).toBeVisible();
});

test("a pull request closed without being merged stays, with its overview, its threads and what's written for it, which can still be posted, once it's said that it's closed, but its branch isn't compared with its base any more", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  commitTwice(repository);
  runGit(repository, ["branch", "next", "main"]);

  const pull = await pullRequest({ base: "next" });

  await pull.review({ author: "bob", threads: [{ path: "a.txt", line: 3, body: "Why loud?" }] });
  await openDiscussed(page, app, pull);
  await expect(comparisonBar(page, "origin/next...fix-login")).toBeVisible();
  await comment(page, "delta", "And this?");
  await reply(page, "bob", "Because");
  await messageBox(await openReview(page, 2)).fill("Good, but for this");
  await page.keyboard.press("Escape");

  await pull.change({ state: "CLOSED" });
  await pull.found();

  await expect(comparisonBar(page, "origin/main...fix-login")).toBeVisible({ timeout: 15_000 });

  await page.reload();

  await expect(fact(pullBar(page), "State")).toContainText("Closed");
  await expect(pullTab(page)).toBeVisible();
  await expect(pendingReply(threadOf(page, "bob"), "Because")).toBeVisible();

  const opened = await openReview(page, 2);

  await expect(messageBox(opened)).toHaveValue("Good, but for this");
  await expect(messageBox(opened)).toHaveAccessibleName("Message for pull request #12");

  await postAs(opened, "Comment", `#12, as ${viewer}?It's closed`);

  await expect.poll(pull.reviews).toMatchObject([
    { author: "bob" },
    {
      author: viewer,
      state: "COMMENTED",
      body: "Good, but for this",
      comments: [{ body: "And this?" }, { body: "Because" }],
    },
  ]);
});
