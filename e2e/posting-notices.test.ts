import type { Came, CommentPlace, Posting } from "../shared/posting";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { button, line } from "./panel";
import { notice, onPull, openEmptyReview, postAs, postButton, postQuestion } from "./posting";
import { losePosts } from "./refusing";
import { comment, deleteComment, messageBox, openReview, pending, review } from "./review";
import { openedBy } from "./threads";

const question = "Post 1 comment to octo/sample #12, as ada?";

const checking =
  "GitHub didn't answer. Checking whether your review got there: this can take two minutes.";

const changed =
  "Nothing was posted, as pull request #12, or the files here, changed meanwhile. Look at where the comments go now, and post them again.";

test("where nothing's posted, the review says why at its top, and what to do, in place of a toast, until the next try, with everything still pending", async ({
  app,
  page,
  repository,
}) => {
  const signedOut =
    "Nothing was posted. Sign in with gh auth login --hostname github.com to post to pull request #12.";

  commitTwice(repository);

  const pull = await onPull(page, { post: () => ({ kind: "stopped", why: "changed", url: null }) });

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await postAs(opened, "Comment", question);
  await expect(opened.getByText(changed, { exact: true })).toBeVisible();
  await expect(page.getByText(changed, { exact: true })).toHaveCount(1);
  await expect(pending(opened, "Why uppercase?")).toBeVisible();

  pull.change({ post: () => ({ kind: "signedOut" }) });
  await postAs(opened, "Comment", question);
  await expect(opened.getByText(signedOut, { exact: true })).toBeVisible();
  await expect(page.getByText(signedOut, { exact: true })).toHaveCount(1);
  await expect(opened.getByText(changed, { exact: true })).toHaveCount(0);
  await expect(postButton(opened)).toBeEnabled();
});

test("where GitHub refuses a comment's line, the review says which, or of several, that GitHub doesn't say, and what to do", async ({
  app,
  page,
  repository,
}) => {
  const reason = "Pull request review thread line could not be resolved";

  commitTwice(repository);
  await onPull(page, { post: () => ({ kind: "refused", reason }) });
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await postAs(await openReview(page, 1), "Comment", question);
  await expect(
    notice(review(page), "GitHub refused the comment's line, a.txt:3. Nothing was posted."),
  ).toBeVisible();

  await page.keyboard.press("Escape");
  await comment(page, "delta", "Not needed");
  await postAs(await openReview(page, 2), "Comment", "Post 2 comments to octo/sample #12, as ada?");
  await expect(
    notice(
      review(page),
      "GitHub refused the line of one of the comments, and doesn't say which. Nothing was posted: delete the one it may be, or send the review to an agent instead.",
    ),
  ).toBeVisible();
  await expect(pending(review(page), "Why uppercase?")).toBeVisible();
});

test("where an organization's single sign-on refuses the review, that says so, with the page that authorizes who's signed in, and where GitHub refuses it for something else, what GitHub says", async ({
  app,
  page,
  repository,
}) => {
  const signOn = "https://github.com/orgs/octo/sso";

  commitTwice(repository);

  const pull = await onPull(page, {
    post: () => ({ kind: "unauthorized", url: `${signOn}?authorization_request=A1` }),
  });

  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await postAs(opened, "Comment", question);

  const said = notice(
    opened,
    "Nothing was posted. Authorize your sign-in to GitHub for this organization to post to pull request #12.",
  );

  expect(
    await openedBy(
      page,
      async () => {
        await said.getByRole("link", { name: "Open on GitHub", exact: true }).click();
      },
      signOn,
    ),
  ).toBe(`${signOn}?authorization_request=A1`);

  pull.change({ post: () => ({ kind: "refused", reason: "Validation failed" }) });
  await postAs(opened, "Comment", question);
  await expect(
    opened.getByText("Nothing was posted, as GitHub refused the review.", { exact: true }),
  ).toBeVisible();
  await expect(opened.getByText("Validation failed", { exact: true })).toBeVisible();
});

test("where GitHub couldn't do what it was asked, the review says so in words, when to try again, and then what GitHub says", async ({
  app,
  page,
  repository,
}) => {
  const reason = "API rate limit already exceeded for user ID 1.";

  const limited = "Nothing was posted: GitHub is limiting how often you can ask. Try again later.";

  commitTwice(repository);
  await onPull(page, { post: () => ({ kind: "limited", reason }) });
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await postAs(opened, "Comment", question);

  await expect(notice(opened, limited)).toBeVisible();
  await expect(opened.getByText(reason, { exact: true })).toBeVisible();
  await expect(pending(opened, "Why uppercase?")).toBeVisible();
});

test("what came of posting while the review's closed is said in a toast, and in the review once it's opened, until it's dismissed", async ({
  app,
  page,
  repository,
}) => {
  const answers: ((posting: Posting) => void)[] = [];

  commitTwice(repository);
  await onPull(page, {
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

  await postAs(opened, "Comment", question);
  await expect.poll(() => answers.length).toBe(1);
  await page.keyboard.press("Escape");
  await expect(opened).toHaveCount(0);

  for (const answer of answers) {
    answer({ kind: "stopped", why: "changed", url: null });
  }

  await expect(page.getByText(changed, { exact: true })).toBeVisible();
  await openReview(page, 1);
  await expect(opened.getByText(changed, { exact: true })).toBeVisible();
  await notice(opened, changed).getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(opened.getByText(changed, { exact: true })).toHaveCount(0);
});

function placeOf({ body }: { body: string }): CommentPlace {
  if (body === "Unpushed") {
    return { kind: "not", why: "unpushed" };
  }

  return { kind: "postable", place: { path: "a.txt", side: "RIGHT", line: 3 }, isWhole: true };
}

test("the review says how many comments are left pending only while those are, and until it's closed", async ({
  app,
  page,
  repository,
}) => {
  const left = "Posted 1 comment. 1 comment is still pending: it says why below.";

  commitTwice(repository);
  await onPull(page, { placeOf });
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Unpushed");

  const opened = await openReview(page, 2);

  await postAs(opened, "Comment", question);
  await expect(opened.getByText(left, { exact: true })).toBeVisible();
  // As the plugin's server does as it posts it.
  await deleteComment(pending(opened, "Why uppercase?"));
  await expect(pending(opened, "Why uppercase?")).toHaveCount(0);
  await expect(opened.getByText(left, { exact: true })).toBeVisible();
  await deleteComment(pending(opened, "Unpushed"));

  await expect(opened.getByText(left, { exact: true })).toHaveCount(0);

  await page.keyboard.press("Escape");
  await comment(page, "BRAVO", "Why uppercase?");
  await comment(page, "delta", "Unpushed");
  await openReview(page, 2);
  await postAs(opened, "Comment", question);
  await expect(opened.getByText(left, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(opened).toHaveCount(0);
  await openReview(page, 2);

  await expect(pending(opened, "Unpushed")).toContainText("Push its line to post it");
  await expect(opened.getByText(left, { exact: true })).toHaveCount(0);
});

test("the review says how to sign in until GitHub's read again, and why else nothing was posted until it's closed", async ({
  app,
  page,
  repository,
}) => {
  const signedOut = "Nothing was posted. Sign in with gh auth login --hostname github.com";

  commitTwice(repository);

  const pull = await onPull(page, { post: () => ({ kind: "signedOut" }) });

  await page.clock.install();
  await app.openPanel();
  await comment(page, "BRAVO", "Why uppercase?");

  const opened = await openReview(page, 1);

  await postAs(opened, "Comment", question);
  await expect(notice(opened, signedOut)).toBeVisible();

  const { reads } = pull.asked();

  await page.clock.runFor(61_000);
  await expect.poll(() => pull.asked().reads).toBeGreaterThan(reads);
  await expect(notice(opened, signedOut)).toHaveCount(0);

  pull.change({ post: () => ({ kind: "stopped", why: "changed", url: null }) });
  await postAs(opened, "Comment", question);
  await expect(notice(opened, changed)).toBeVisible();
  await page.clock.runFor(61_000);
  await expect(notice(opened, changed)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(opened).toHaveCount(0);
  await openReview(page, 1);

  await expect(pending(opened, "Why uppercase?")).toBeVisible();
  await expect(notice(opened, changed)).toHaveCount(0);
});

const cames: { came: Came; said: string; toast: string }[] = [
  {
    came: { kind: "nothing" },
    said: "It didn't get there, and nothing was posted.",
    toast: "Your review didn't get to pull request #12, and nothing was posted.",
  },
  {
    came: {
      kind: "posted",
      comments: 1,
      replies: 0,
      hasMessage: false,
      verdict: "COMMENT",
      resolved: 0,
      unresolved: [],
    },
    said: "It got there: posted 1 comment.",
    toast: "Your review got to pull request #12: posted 1 comment.",
  },
];

for (const { came, said, toast } of cames) {
  test.describe(`where ${came.kind} got there`, () => {
    test("a review GitHub doesn't answer as it's posted is being found out about, with nothing more posted meanwhile, and then what came of it is said", async ({
      app,
      page,
      repository,
    }) => {
      commitTwice(repository);

      const pull = await onPull(page);
      const posts = await losePosts(page);

      await page.clock.install();
      await app.openPanel();
      await comment(page, "BRAVO", "Why uppercase?");

      const opened = await openReview(page, 1);

      await posts.refuse();
      pull.change({ settled: { isSettled: false, attempt: "a1" } });
      await postAs(opened, "Comment", question);
      await expect(opened.getByText(checking, { exact: true })).toBeVisible();
      await expect(postButton(opened)).toBeDisabled();
      await messageBox(opened).press("Enter");
      await expect(postQuestion(opened)).toHaveCount(0);

      pull.change({ settled: { isSettled: true, came } });
      await page.clock.runFor(16_000);

      await expect(opened.getByText(said, { exact: true })).toBeVisible();
      await expect(opened.getByText(checking, { exact: true })).toHaveCount(0);
      await expect(page.getByText(toast, { exact: true })).toHaveCount(0);
      await expect(postButton(opened)).toBeEnabled();
      expect(await posts.refused()).toBe(1);
    });
  });
}

test("what posting left where it stopped in between is settled as the panel opens, and asked for again until it is, and then its threads are read again", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await onPull(page, { settled: { isSettled: false, attempt: "a1" } });

  await page.clock.install();
  await app.openPanel();

  const opened = await openEmptyReview(page);

  await expect(opened.getByText(checking, { exact: true })).toBeVisible();
  expect(pull.asked().settles).toBeGreaterThan(0);

  const { reads } = pull.asked();

  pull.change({ settled: { isSettled: true, came: { kind: "nothing" } } });
  await page.clock.runFor(16_000);

  await expect(opened.getByText(checking, { exact: true })).toHaveCount(0);
  await expect.poll(() => pull.asked().reads).toBeGreaterThan(reads);
  await messageBox(opened).fill("Again");
  await expect(postButton(opened)).toBeEnabled();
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
