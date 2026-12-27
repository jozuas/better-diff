import type { Page } from "@playwright/test";

import type { CommentPlace } from "../shared/posting";
import { threadsRead } from "../test/pull-threads";
import { commitFile, commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { countSent, requestOf } from "./messages";
import { selectLines } from "./panel";
import {
  confirmButton,
  notice,
  onPull,
  openEmptyReview,
  postAs,
  postButton,
  verdictOption,
} from "./posting";
import { comment, editor, messageBox, openReview, pending, restoreButton, review } from "./review";

test("a review posted goes to the pull request at the places shown, by the server, which has it no longer pend, rather than the page, and then its threads are read again, and the review closes", async ({
  app,
  page,
  repository,
}) => {
  const changes = countSent(page, requestOf("review.change"));

  const reviewed = [
    countSent(page, requestOf("worktree.keep")),
    countSent(page, requestOf("worktree.keep-reviewed")),
    countSent(page, requestOf("worktree.mark")),
  ];

  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "bravo", "Was fine");

  const opened = await openReview(page, 2);
  const before = { changes: changes(), reads: pull.asked().reads };

  await postAs(opened, "Comment", "Post 2 comments to octo/sample #12, as ada?");

  await expect(
    page.getByText("Posted 2 comments to pull request #12.", { exact: true }),
  ).toBeVisible();
  await expect(review(page)).toBeHidden();
  await expect.poll(() => pull.asked().reads).toBeGreaterThan(before.reads);

  const { head, base } = threadsRead();

  expect(pull.posts).toMatchObject([
    {
      head,
      base,
      pullRequest: { number: 12, repository: "octo/sample", host: "github.com" },
      verdict: "COMMENT",
      comments: [
        {
          comment: { path: "a.txt", side: "new", line: 3, body: "Why uppercase?" },
          place: { path: "a.txt", side: "RIGHT", line: 3 },
        },
        {
          comment: { path: "a.txt", side: "old", line: 3, body: "Was fine" },
          place: { path: "a.txt", side: "LEFT", line: 3 },
        },
      ],
    },
  ]);
  expect(changes()).toBe(before.changes);
  expect(reviewed.map((count) => count())).toStrictEqual([0, 0, 0]);
  await expect(restoreButton(page)).toHaveCount(0);
});

const onBravo = {
  kind: "postable",
  place: { path: "a.txt", side: "RIGHT", line: 3 },
  isWhole: true,
} as const;

// Where the comments that say so go, each other on all its lines.
function placeOf({ body }: { body: string }): CommentPlace {
  if (body === "Unpushed") {
    return { kind: "not", why: "unpushed" };
  }

  return { ...onBravo, isWhole: body !== "Long" };
}

test("under each comment that can't be posted, the review says what to do about it, and that one goes on the last of its lines alone, and the question asked how many can't, which stay pending, as the review says, still open, once the others are posted", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, { placeOf });

  await app.openPanel();
  await comment(page, "BRAVO", "Whole");
  await comment(page, "charlie", "Long");
  await comment(page, "delta", "Unpushed");

  const opened = await openReview(page, 3);

  await expect(pending(opened, "Unpushed")).toContainText("Push its line to post it");
  await expect(pending(opened, "Long")).toContainText("Goes on the last of its lines alone");
  await expect(pending(opened, "Whole")).not.toContainText("post it");
  await expect(pending(opened, "Whole")).not.toContainText("alone");

  await postAs(
    opened,
    "Comment",
    "Post 2 comments to octo/sample #12, as ada?1 comment can't be posted and stays pending",
  );

  await expect(
    opened.getByText("Posted 2 comments. 1 comment is still pending: it says why below.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(pending(opened, "Unpushed")).toBeVisible();
  expect(pull.posts[0]?.comments.map(({ comment: { body } }) => body)).toStrictEqual([
    "Whole",
    "Long",
  ]);
});

test("where the comments go is asked again once the worktree changes", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);

  await app.openPanel();
  await comment(page, "BRAVO", "Whole");

  const opened = await openReview(page, 1);

  await expect.poll(() => pull.asked().places).toBeGreaterThan(0);
  pull.change({ placeOf: () => ({ kind: "not", why: "changed" }) });
  commitFile(repository, "b.txt", "b\n", "Add b.txt");

  await expect(pending(opened, "Whole")).toContainText(
    "Its line was changed on GitHub: pull to post it",
  );
});

test("while the pull request's commits aren't here, nothing can be posted, and the review says why, and tries again", async ({
  app,
  page,
  repository,
}) => {
  const said =
    "Nothing can be posted until the commits of pull request #12 are here. They couldn't be fetched.";

  const reason = "Could not resolve host: github.com";

  commitTwice(repository);

  const pull = await onPull(page, {
    placeOf: null,
    read: threadsRead({ threads: [], unfetched: reason }),
  });

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await expect(opened.getByText(said, { exact: true })).toBeVisible();
  await expect(opened.getByText(reason, { exact: true })).toBeVisible();
  await expect(postButton(opened)).toBeDisabled();

  pull.change({ read: threadsRead({ threads: [] }), placeOf: () => onBravo });
  await notice(opened, said).getByRole("button", { name: "Try again", exact: true }).click();

  await expect(notice(opened, said)).toHaveCount(0);
  await expect(postButton(opened)).toBeEnabled();
});

test("while the viewer has a review pending on GitHub, none can be posted, and the review says so, with a link to it", async ({
  app,
  page,
  repository,
}) => {
  const url = "https://github.com/octo/sample/pull/12#pullrequestreview-7";

  commitTwice(repository);
  await onPull(page, { read: threadsRead({ threads: [], pending: url }) });
  await app.openPanel();

  const opened = await openEmptyReview(page);

  const said = notice(
    opened,
    "You have a review pending on pull request #12 on GitHub. Submit or discard it there before you post another.",
  );

  await expect(said).toBeVisible();

  await page.context().route("https://github.com/**", async (route) => {
    await route.fulfill({ body: "" });
  });

  const opening = page.waitForEvent("popup");

  await said.getByRole("link", { name: "Open on GitHub", exact: true }).click();

  const gitHub = await opening;

  await expect(gitHub).toHaveURL(url);
  await gitHub.close();
  await expect(postButton(opened)).toBeDisabled();
});

// Answers what's posted once a test says so, as posted.
async function onSlowPull(page: Page): Promise<{ posted: () => number; answer: () => void }> {
  const answers: (() => void)[] = [];

  await onPull(page, {
    post: async () => {
      await new Promise<void>((resolve) => {
        answers.push(resolve);
      });

      return {
        kind: "posted",
        url: "",
        comments: 0,
        replies: 0,
        left: [],
        resolved: 0,
        unresolved: [],
      };
    },
  });

  return {
    posted: () => answers.length,
    answer: () => {
      answers.at(-1)?.();
    },
  };
}

test("what's typed on as the review closes, once it's posted, does nothing", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onSlowPull(page);

  await app.openPanel();
  await selectLines(page, "BRAVO");
  await page.keyboard.press("a");

  const opened = review(page);

  await messageBox(opened).fill("Reads well");
  await page.keyboard.press("ArrowDown");
  await expect(verdictOption(opened, "Comment")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(confirmButton(opened)).toBeEnabled();
  await page.keyboard.press("Enter");
  await expect.poll(pull.posted).toBe(1);

  const typed = page.keyboard.type("some more some more ", { delay: 100 });

  pull.answer();
  await typed;

  await expect(opened).toHaveCount(0);
  await expect(editor(page)).toHaveCount(0);

  await page.waitForTimeout(600);
  await page.keyboard.press("m");

  await expect(editor(page)).toBeFocused();
});

test("once a review's posted while it's closed, keys go on acting at once", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onSlowPull(page);

  await app.openPanel();
  await selectLines(page, "BRAVO");
  await page.keyboard.press("a");

  const opened = review(page);

  await messageBox(opened).fill("Reads well");
  await postAs(opened, "Comment", "Post the message to octo/sample #12, as ada?");
  await expect.poll(pull.posted).toBe(1);
  await page.keyboard.press("Escape");
  await expect(opened).toHaveCount(0);
  await expect(page.getByText("Posting to #12\u2026", { exact: true })).toBeVisible();
  pull.answer();
  await expect(page.getByText("Posting to #12\u2026", { exact: true })).toHaveCount(0);
  await page.keyboard.press("m");

  await expect(editor(page)).toBeFocused();
});
