import type { CommentPlace, Posting } from "../shared/posting";
import { threadsRead } from "../test/pull-threads";
import { commitFile, commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { countSent, requestOf } from "./messages";
import { button, line } from "./panel";
import {
  confirmPost,
  onPull,
  openEmptyReview,
  openMenu,
  postNotice,
  pullItem,
  pullMenu,
} from "./posting";
import { losePosts } from "./refusing";
import { comment, openReview, pending, review, sendButton } from "./review";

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
  await openMenu(page, await openReview(page, 2));

  const before = { changes: changes(), reads: pull.asked().reads };

  await confirmPost(page, "Comment", "Confirm: post 2 comments as ada?");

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
  await expect(button(page, "Restore sent review")).toHaveCount(0);
});

// Where the comments that say so go, each other on all its lines.
function placeOf({ body }: { body: string }): CommentPlace {
  if (body === "Unpushed") {
    return { kind: "not", why: "unpushed" };
  }

  return {
    kind: "postable",
    place: { path: "a.txt", side: "RIGHT", line: 3 },
    isWhole: body !== "Long",
  };
}

test("beside each comment that can't be posted, the review says why, and that one goes on the last of its lines alone, and the menu how many can't, which are left pending", async ({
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

  await expect(pending(opened, "Unpushed")).toContainText(
    "Can't be posted, as its line isn't pushed",
  );
  await expect(pending(opened, "Long")).toContainText("Goes on the last of its lines alone");
  await expect(pending(opened, "Whole")).not.toContainText("posted");
  await expect(pending(opened, "Whole")).not.toContainText("alone");

  await openMenu(page, opened);
  await expect(pullMenu(page)).toContainText("1 comment can't be posted");
  await confirmPost(page, "Comment", "Confirm: post 2 comments as ada?");

  await expect(
    page.getByText(
      "Posted 2 comments to pull request #12. 1 comment wasn't, as its line isn't pushed.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(opened).toBeVisible();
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
    "Can't be posted, as the pull request has changed its line since",
  );
});

test("while the pull request's commits aren't here, nothing can be posted, and the review and the menu say why", async ({
  app,
  page,
  repository,
}) => {
  const said =
    "Nothing can be posted until the commits of pull request #12 are here. They couldn't be fetched: Could not resolve host: github.com";

  commitTwice(repository);
  await onPull(page, {
    placeOf: null,
    read: threadsRead({ threads: [], unfetched: "Could not resolve host: github.com" }),
  });
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await expect(postNotice(opened)).toHaveText(said);
  await openMenu(page, opened);
  await expect(pullMenu(page)).toContainText(said);
  await expect(pullItem(page, "Comment")).toBeDisabled();
  await expect(pullItem(page, "Approve")).toBeDisabled();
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

  await expect(postNotice(opened)).toContainText(
    "You have a review pending on pull request #12 on GitHub. Submit or discard it there before you post another.",
  );

  await page.context().route("https://github.com/**", async (route) => {
    await route.fulfill({ body: "" });
  });

  const opening = page.waitForEvent("popup");

  await postNotice(opened).getByRole("link", { name: "Open on GitHub", exact: true }).click();

  const gitHub = await opening;

  await expect(gitHub).toHaveURL(url);
  await gitHub.close();
  await openMenu(page, opened);
  await expect(pullItem(page, "Approve")).toBeDisabled();
});

test("where nothing's posted, a toast says why, and what to do, and the review goes on saying it until the next try, with everything still pending", async ({
  app,
  page,
  repository,
}) => {
  const changed =
    "Nothing was posted, as pull request #12, or the files here, changed meanwhile. Look at where the comments go now, and post them again.";

  const signedOut =
    "Nothing was posted. Sign in with `gh auth login --hostname github.com` to post to pull request #12.";

  commitTwice(repository);

  const pull = await onPull(page, { post: () => ({ kind: "stopped", why: "changed", url: null }) });

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await openMenu(page, opened);
  await confirmPost(page, "Comment", "Confirm: post 1 comment as ada?");
  await expect(page.getByText(changed, { exact: true })).toHaveCount(2);
  await expect(postNotice(opened)).toHaveText(changed);
  await expect(pending(opened, "Why uppercase?")).toBeVisible();

  pull.change({ post: () => ({ kind: "signedOut" }) });
  await openMenu(page, opened);
  await confirmPost(page, "Comment", "Confirm: post 1 comment as ada?");
  await expect(postNotice(opened)).toHaveText(signedOut);
  await expect(page.getByText(signedOut, { exact: true })).toHaveCount(2);
  await expect(sendButton(opened)).toBeEnabled();
});

test("where the host stops answering as a review's posted, it isn't said to have failed, but to be being found out, and nothing's posted until it is", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page);
  const posts = await losePosts(page);

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  pull.change({ isSettled: false });
  await posts.refuse();
  await openMenu(page, opened);
  await confirmPost(page, "Comment", "Confirm: post 1 comment as ada?");

  await expect(
    page.getByText(
      "It isn't known yet whether the review was posted. Better Diff is finding out, and posts nothing twice.",
    ),
  ).toBeVisible();
  await expect(postNotice(opened)).toHaveText(
    "Nothing can be posted until it's known whether the review last posted reached GitHub. Better Diff is finding out.",
  );
  await openMenu(page, opened);
  await expect(pullItem(page, "Comment")).toBeDisabled();
});

test("what posting left where it stopped in between is settled as the panel opens, and asked for again until it is, once its threads are read again", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, { isSettled: false });

  await page.clock.install();
  await app.openPanel();

  const opened = await openEmptyReview(page);

  await expect(postNotice(opened)).toContainText("Nothing can be posted until it's known whether");
  expect(pull.asked().settles).toBeGreaterThan(0);

  const { reads } = pull.asked();

  pull.change({ isSettled: true });
  await page.clock.runFor(16_000);

  await expect(postNotice(opened)).toHaveCount(0);
  await expect.poll(() => pull.asked().reads).toBeGreaterThan(reads);
  await openMenu(page, opened);
  await expect(pullItem(page, "Approve")).toBeEnabled();
});

test("what posting left is settled though the pull request's threads are yet to be read, and the bar under the diff has nothing", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, { read: undefined });

  await app.openPanel();
  await expect(line(page, "BRAVO")).toBeVisible();
  await expect.poll(() => pull.asked().settles).toBeGreaterThan(0);
  await expect(button(page, "Review")).toHaveCount(0);
});

test("a review's posted once at a time, though the review's closed and opened again while it is", async ({
  app,
  page,
  repository,
}) => {
  const answers: ((posting: Posting) => void)[] = [];

  commitTwice(repository);

  const pull = await onPull(page, {
    post: async () => {
      const posting = await new Promise<Posting>((resolve) => {
        answers.push(resolve);
      });

      return posting;
    },
  });

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await openMenu(page, opened);
  await confirmPost(page, "Comment", "Confirm: post 1 comment as ada?");
  await expect(opened.getByRole("button", { name: "Posting review", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(opened).toBeHidden();
  await openReview(page, 1);
  await expect(opened.getByRole("button", { name: "Posting review", exact: true })).toBeDisabled();

  for (const answer of answers) {
    answer({ kind: "stopped", why: "elsewhere", url: null });
  }

  await expect(sendButton(opened)).toBeEnabled();
  await expect(postNotice(opened)).toContainText("is posting the review");
  expect(pull.posts).toHaveLength(1);
});
