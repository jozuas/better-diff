import { viewer } from "../test/github";
import { runGit } from "../test/repository";
import {
  commitFile,
  commitRow,
  commitTwice,
  comparisonBar,
  fact,
  gitLines,
  showTab,
} from "./commits";
import { askAbout, openDiscussed } from "./discussed";
import { expect, test } from "./fixtures";
import { openFile } from "./panel";
import { openEmptyReview, postAs, postButton, postQuestion } from "./posting";
import { openOverview, openPullOf, pullBar } from "./pull-overview";
import { comment, messageBox, openReview, pending, startComment } from "./review";
import { pendingReply, pullTab, reply, showPull, standingAt, threadOf } from "./threads";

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

test("a branch started anew from the base, once its pull request's merged, isn't said to be rewritten, nor what to pull or push, and a comment on what's new says that it was merged without that", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  await pull.merge("squashed");
  runGit(repository, ["fetch", "--quiet", "origin"]);
  runGit(repository, ["reset", "--quiet", "--hard", "origin/main"]);
  commitFile(repository, "c.txt", "added c\n", "Go on");
  await openOverview(page, app, pull);

  await expect(standingAt(page, "#12, Merged")).toBeVisible();
  await expect(fact(pullBar(page), "Changed")).toHaveText(/1 commit$/u);
  await showTab(page, "Commits");
  await expect(commitRow(page, "COMMITS (1)", "Go on")).toBeVisible();
  await expect(page.getByText(/rewritten|pushed yet|here yet/iu)).toHaveCount(0);

  const opened = await openEmptyReview(page);

  await messageBox(opened).fill("Reads well");
  await postButton(opened).click();
  await expect(postQuestion(opened)).toHaveText(
    `Post the message to ${pull.repository} #12, as ${viewer}?It's merged already`,
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  const listed = await showPull(page);

  await expect(listed.getByRole("button", { name: /^#12 /u })).toBeVisible();
  await expect(listed.getByRole("status")).toHaveCount(0);

  await showTab(page, "Files");
  await openFile(page, "COMMITTED FILES (1)", "c.txt");
  await startComment(page, "added c");
  await expect(
    page.getByText("Can't be posted: the pull request was merged without its line"),
  ).toBeVisible();
});

test("a closed pull request whose commits are rewritten here isn't said to be, as it couldn't be opened again once they're pushed by force, but others still are to be pushed", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  await pull.change({ state: "CLOSED" });
  commitFile(repository, "c.txt", "c\n", "Go on");
  await openOverview(page, app, pull);

  await expect(standingAt(page, "#12, Closed")).toBeVisible();
  await expect(fact(pullBar(page), "Changed")).toHaveText(
    /3 commits \u00B7 1 commit isn't pushed yet$/u,
  );

  runGit(repository, ["reset", "--quiet", "--hard", "HEAD~2"]);
  commitFile(repository, "d.txt", "d\n", "Go on without b");

  await expect(fact(pullBar(page), "Changed")).toHaveText(/2 commits$/u);
  await expect(standingAt(page, "#12, Closed")).toBeVisible();

  const listed = await showPull(page);

  await expect(listed.getByRole("status")).toHaveCount(0);
});

test("a pull request closed without being merged stays, with its overview, its threads, what's written for it, which can still be posted, once it's said that it's closed, and its base, which its branch is still compared with", async ({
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
  await page.reload();

  await expect(fact(pullBar(page), "State")).toContainText("Closed");
  await expect(comparisonBar(page, "origin/next...fix-login")).toBeVisible();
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
      comments: [{ body: "Because" }, { body: "And this?" }],
    },
  ]);
});
