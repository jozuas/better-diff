import type { Page } from "@playwright/test";

import { hashOf } from "../test/commits";
import { viewer } from "../test/github";
import { lines } from "../test/lines";
import { runGit, writeFile } from "../test/repository";
import { showTab } from "./commits";
import { askAbout, openDiscussed, threadSaying } from "./discussed";
import { expect, test } from "./fixtures";
import type { PullOnGitHub } from "./github";
import { heading } from "./keyboard";
import { button, line, selectLines } from "./panel";
import { confirmPost, openMenu, postNotice, pullItem } from "./posting";
import { comment, editor, messageBox, openReview, pending, sendTo } from "./review";
import { expectDown, openedBy, pendingReply, reply, threadOf } from "./threads";

// Comments on the lines from the first to the last, as dragging across them has it.
async function commentOn(page: Page, first: string, last: string, body: string): Promise<void> {
  await selectLines(page, first, last);
  await page
    .getByRole("toolbar", { name: "Selection", exact: true })
    .getByRole("button", { name: "Comment", exact: true })
    .click();
  await editor(page).fill(body);
  await button(page, "Save review comment").click();
  await expect(pending(page, body)).toBeVisible();
}

// Shows all that the branch changes, in place of what isn't committed.
async function showCommitted(page: Page): Promise<void> {
  await showTab(page, "Commits");
  await heading(page, "COMMITS (2)").click();
}

type Reviews = Awaited<ReturnType<PullOnGitHub["reviews"]>>;

// What each of the author's comments on GitHub says, its side there, and the lines it's on, by their
// text, from the first to the last.
function saidBy(repository: string, author: string, reviews: Reviews): (string | undefined)[][] {
  const branches = { LEFT: "main", RIGHT: "fix-login" };

  function textAt(side: keyof typeof branches, number: number): string | undefined {
    return runGit(repository, ["show", `${branches[side]}:a.txt`]).split("\n")[number - 1];
  }

  return reviews
    .filter((each) => each.author === author)
    .flatMap(({ comments }) =>
      comments.map(({ side, line: last, startLine, startSide, body }) => [
        body,
        side,
        ...(startLine === null ? [] : [textAt(startSide ?? side, startLine)]),
        textAt(side, last),
      ]),
    );
}

const verdicts = [
  { verdict: "Comment", state: "COMMENTED", asked: "post" },
  { verdict: "Approve", state: "APPROVED", asked: "approve with" },
  { verdict: "Request changes", state: "CHANGES_REQUESTED", asked: "request changes with" },
] as const;

for (const { verdict, state, asked } of verdicts) {
  test.describe(`with ${verdict}`, () => {
    test("the comments are posted on the lines they were made on, and each shows under its own as a thread, with the reply and the message, and nothing's pending any more", async ({
      app,
      page,
      pullRequest,
      repository,
    }) => {
      const pull = await askAbout(repository, pullRequest);

      writeFile(repository, "a.txt", "kept\nalpha\nBRAVO\ndelta\n");
      await app.openPanel(pull.found);
      await expect(threadOf(page, "bob")).toBeVisible();
      await comment(page, "charlie", "On what's removed here");
      await showCommitted(page);
      await comment(page, "bravo", "On what's removed there");
      await comment(page, "BRAVO", "On what's added");
      await comment(page, "alpha", "On what's as it was");
      await commentOn(page, "BRAVO", "delta", "On several");
      await commentOn(page, "bravo", "BRAVO", "On both sides");
      await reply(page, "bob", "So it's heard");

      const opened = await openReview(page, 7);

      await messageBox(opened).fill("All in all");
      await openMenu(page, opened);
      await confirmPost(
        page,
        verdict,
        `Confirm: ${asked} 6 comments, 1 reply and the message as ${viewer}?`,
      );

      await expect(opened).toBeHidden();
      await expectDown(
        line(page, "alpha"),
        threadSaying(page, viewer, "On what's as it was"),
        line(page, "bravo"),
        threadSaying(page, viewer, "On what's removed there"),
        line(page, "BRAVO"),
        threadSaying(page, viewer, "On both sides"),
        line(page, "charlie"),
        threadSaying(page, viewer, "On what's removed here"),
        line(page, "delta"),
        threadSaying(page, viewer, "On several"),
      );
      await expectDown(
        line(page, "BRAVO"),
        threadSaying(page, viewer, "On what's added"),
        line(page, "charlie"),
      );
      await expect(threadOf(page, "bob")).toContainText("So it's heard");
      await expect(pendingReply(page, "So it's heard")).toHaveCount(0);
      await expect(page.getByRole("group", { name: "Pending review comment" })).toHaveCount(0);
      await expect(button(page, "Review")).toBeVisible();

      const reviews = await pull.reviews();

      expect(reviews).toMatchObject([
        { author: "bob" },
        { author: viewer, state, body: "All in all", commit: hashOf(repository, "HEAD") },
      ]);
      expect(saidBy(repository, viewer, reviews)).toStrictEqual([
        ["So it's heard", "RIGHT", "BRAVO"],
        ["On what's removed here", "RIGHT", "charlie"],
        ["On what's removed there", "LEFT", "bravo"],
        ["On what's added", "RIGHT", "BRAVO"],
        ["On what's as it was", "RIGHT", "alpha"],
        ["On several", "RIGHT", "BRAVO", "delta"],
        ["On both sides", "RIGHT", "bravo", "BRAVO"],
      ]);
    });
  });
}

test("once a comment with focus is posted, focus moves to its thread, in its place", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await comment(page, "charlie", "Why at all?");
  await expect(pending(page, "Why at all?")).toBeFocused();

  const opened = await openReview(page, 1);

  await openMenu(page, opened);
  await confirmPost(page, "Comment", `Confirm: post 1 comment as ${viewer}?`);

  await expect(opened).toBeHidden();
  await expect(threadSaying(page, viewer, "Why at all?")).toBeFocused();
});

test("the comments GitHub can't have stay pending as the others are posted, with why, and can go to an agent then", async ({
  agents,
  app,
  page,
  pullRequest,
  repository,
}) => {
  writeFile(repository, "b.txt", lines());

  const pull = await askAbout(repository, pullRequest);

  writeFile(repository, "b.txt", lines([20]));
  await app.openPanel(pull.found);

  const reviewer = await agents.start("Reviewer");

  await comment(page, "changed 20", "Not committed");
  await comment(page, "line 21", "Not shown there");
  await showCommitted(page);
  await expect(threadOf(page, "bob")).toBeVisible();
  await comment(page, "BRAVO", "Too loud");

  const opened = await openReview(page, 3);

  await openMenu(page, opened);
  await confirmPost(page, "Comment", `Confirm: post 1 comment as ${viewer}?`);

  await expect(
    page.getByText(
      "Posted 1 comment to pull request #12. 1 comment wasn't, as its line isn't committed. 1 comment wasn't, as the pull request's diff doesn't show its line.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(pending(opened, "Not committed")).toContainText(
    "Can't be posted, as its line isn't committed",
  );
  await expect(pending(opened, "Not shown there")).toContainText(
    "Can't be posted, as the pull request's diff doesn't show its line",
  );
  await expect(pending(opened, "Too loud")).toHaveCount(0);

  await sendTo(page, opened, "Reviewer");

  await expect
    .poll(reviewer.sent)
    .toMatchObject([[{}, { comments: [{ body: "Not committed" }, { body: "Not shown there" }] }]]);
  await expect(button(page, "Review")).toBeVisible();
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, comments: [{ body: "Too loud" }] },
  ]);
});

test("a review posted once someone else has pushed is on the commit it was made of, and shows under its line here", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");

  const opened = await openReview(page, 1);

  await openMenu(page, opened);
  await expect(pullItem(page, "Comment")).toBeEnabled();
  pull.push((clone) => {
    writeFile(clone, "a.txt", "kept\nalpha\nBRAVO\ncharlie\necho\n");
  });
  await confirmPost(page, "Comment", `Confirm: post 1 comment as ${viewer}?`);

  await expect(opened).toBeHidden();
  await expectDown(line(page, "delta"), threadSaying(page, viewer, "Not needed"));
  await expect(threadSaying(page, viewer, "Not needed")).toContainText("Outdated");
  expect(await pull.reviews()).toMatchObject([
    { author: "bob" },
    { author: viewer, commit: hashOf(repository, "HEAD"), comments: [{ line: 5 }] },
  ]);
});

test("nothing's posted where the viewer has started a review on GitHub meanwhile, which stays as it was, with a link to it", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await askAbout(repository, pullRequest);

  await openDiscussed(page, app, pull);
  await comment(page, "delta", "Not needed");

  const opened = await openReview(page, 1);

  await openMenu(page, opened);
  await expect(pullItem(page, "Comment")).toBeEnabled();
  await pull.review({
    author: viewer,
    state: "PENDING",
    body: "Written there",
    threads: [{ path: "a.txt", line: 2, body: "Said there" }],
  });

  const before = await pull.reviews();

  await confirmPost(page, "Comment", `Confirm: post 1 comment as ${viewer}?`);

  await expect(postNotice(opened)).toContainText(/you have a review pending on pull request #12/iu);
  expect(
    await openedBy(
      page,
      async () => {
        await postNotice(opened).getByRole("link", { name: "Open on GitHub", exact: true }).click();
      },
      pull.url,
    ),
  ).toMatch(/#pullrequestreview-\d+$/u);
  await expect(pending(opened, "Not needed")).toBeVisible();
  await expect(page.getByText("Said there")).toHaveCount(0);
  expect(await pull.reviews()).toStrictEqual(before);
});
