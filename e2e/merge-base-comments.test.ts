import { remoteBranch } from "../test/commits";
import { runGit } from "../test/repository";
import {
  branchOff,
  commitFile,
  commitRow,
  commitTwice,
  comparisonBar,
  pickerRow,
  pressOn,
  showTab,
} from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading } from "./keyboard";
import { box, button, line } from "./panel";
import {
  comment,
  committedLines,
  expectBetween,
  openReview,
  pending,
  prompt,
  review,
  sendTo,
} from "./review";

// The button that starts a comment on the line the pointer is over.
const addComment = "Add review comment";

const body = "Why not this?";

// Commits the lines as `a.txt` on `main`, which `origin/main` follows, and rebases the branch onto it.
function rebaseOnto(repository: string, lines: string): void {
  runGit(repository, ["checkout", "--quiet", "main"]);
  commitFile(repository, "a.txt", lines, "Change the base");
  remoteBranch(repository, "origin/main");
  runGit(repository, ["checkout", "--quiet", "fix-login"]);
  runGit(repository, ["rebase", "--quiet", "main"]);
}

test("a line the branch removed is commented on as a line of where it left its base: the comment shows under it in each diff that goes from there, is listed as the base's, which it opens from, and is sent on the older side of the review of the branch", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  await app.openPanel();
  await comment(page, "bravo", body);
  await expectBetween(page, body, "bravo", "BRAVO");
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Shout bravo").click();

  await expect(line(page, "delta")).toHaveCount(0);
  await expectBetween(page, body, "bravo", "BRAVO");

  await commitRow(page, "COMMITS (2)", "Add delta").click();

  await expect(line(page, "delta")).toBeVisible();
  await expect(pending(page, body)).toHaveCount(0);

  const opened = await openReview(page, 1);

  await expect(pending(opened, body)).toContainText(
    /^On removed line 3 of a\.txt: “.+”−3\s*bravo\s*on origin\/main/u,
  );

  await button(page, "Show line 3 of a.txt").click();

  await expect(review(page)).toHaveCount(0);
  await expectBetween(page, body, "bravo", "BRAVO");

  const reviewer = await agents.start("Reviewer");

  await sendTo(page, await openReview(page, 1), "Reviewer");

  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        mode: "base",
        baseRef: "origin/main",
        comments: [
          {
            filePath: "a.txt",
            side: "old",
            lineNumber: 3,
            body,
            context: { targetLine: committedLines[2], lines: committedLines },
          },
        ],
      },
    ],
  ]);
});

test("a comment on a line the branch removed follows it as the branch is rebased, and is on the line in its place once the base has it changed too", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  await app.openPanel();
  await comment(page, "bravo", body);

  rebaseOnto(repository, "first\nkept\nalpha\nbravo\ncharlie\n");

  const opened = await openReview(page, 1);

  await expect(pending(opened, body)).toContainText(
    /^On removed line 4 of a\.txt: “.+”−4\s*bravo\s*on origin\/main/u,
  );

  rebaseOnto(repository, "first\nkept\nalpha\nBRAVO\ncharlie\n");

  await expect(pending(opened, body)).toContainText(
    /^On line 4 of a\.txt: “.+”\. Its line's changed since4\s*BRAVO\s*on origin\/main/u,
  );
  await expect(pending(opened, body)).toContainText("Its line's changed since");
});

test("a comment on a line the branch removed stays on it whichever base a tab picks for itself, and once another is kept for the branch, while the branch left that at the same commit, and else says it's no longer in its diffs", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  runGit(repository, ["branch", "later", "HEAD~1"]);
  runGit(repository, ["branch", "same", "origin/main"]);

  await app.openPanel();
  await comment(page, "bravo", body);
  await showTab(page, "Commits");
  await pressOn(page, "origin/main", "later", "Enter");

  await expect(comparisonBar(page, "later...fix-login")).toBeVisible();
  await expect(pending(page, body)).toHaveCount(0);
  await expect(pending(await openReview(page, 1), body)).toContainText(
    /^On removed line 3 of a\.txt: “.+”−3.*on origin\/main/u,
  );

  await page.keyboard.press("Escape");
  await pressOn(page, "later", "later", "Shift+Enter");

  await expect(pending(await openReview(page, 1), body)).toContainText(
    /^On removed line 3 of a\.txt: “.+”\. No longer in its diffs.+3\s*No longer in its diffs/u,
  );

  await page.keyboard.press("Escape");
  await pressOn(page, "later", "same", "Shift+Enter");
  await expectBetween(page, body, "bravo", "BRAVO");

  await expect(pending(await openReview(page, 1), body)).toContainText(
    /^On removed line 3 of a\.txt: “.+”−3.*on same/u,
  );
});

test("a removed line of a comparison with a base picked for the tab has no comment button until that's the base kept for the branch, which the review is then against", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  runGit(repository, ["branch", "next"]);
  commitFile(repository, "a.txt", "kept\nalpha\nBRAVO\ncharlie\nDELTA\n", "Shout delta");

  await app.openPanel();
  await showTab(page, "Commits");
  await pressOn(page, "origin/main", "next", "Enter");

  await expect(comparisonBar(page, "next...fix-login")).toBeVisible();

  await line(page, "DELTA").hover();

  await expect(button(page, addComment)).toBeVisible();

  await line(page, "delta").hover();

  await expect(button(page, addComment)).toHaveCount(0);

  await pressOn(page, "next", "next", "Shift+Enter");
  // Once the tab hears it's kept, the diff's rendered again, and a line hovered just then goes.
  await button(page, "Base: next").click();

  await expect(pickerRow(page, "base", "Default: next")).toContainText("Kept for fix-login");

  await page.keyboard.press("Escape");
  await comment(page, "delta", body);
  await expectBetween(page, body, "delta", "DELTA");

  const reviewer = await agents.start("Reviewer");

  await sendTo(page, await openReview(page, 1), "Reviewer");

  await expect
    .poll(reviewer.sent)
    .toMatchObject([
      [prompt, { mode: "base", baseRef: "next", comments: [{ side: "old", lineNumber: 5, body }] }],
    ]);
});

test("a removed line of a later commit's diff has no comment button, nor Comment in its menu, and nor has one of a file the uncommitted changes rename", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  commitFile(repository, "a.txt", "kept\nalpha\nBRAVO\ncharlie\nDELTA\n", "Shout delta");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (3)", "Shout delta").click();
  await line(page, "delta").hover();

  await expect(button(page, addComment)).toHaveCount(0);

  await line(page, "delta").click({ button: "right" });

  await expect(page.getByRole("menu", { name: "a.txt" }).getByRole("menuitem")).toHaveText([
    "Copy",
  ]);

  await page.keyboard.press("Escape");
  await heading(page, "COMMITS (3)").click();
  await line(page, "bravo").hover();

  await expect(button(page, addComment)).toBeVisible();

  runGit(repository, ["mv", "a.txt", "b.txt"]);

  await expect(button(page, addComment)).toHaveCount(0);

  await line(page, "BRAVO").hover();

  await expect(button(page, addComment)).toBeVisible();
});

test("a line of a file the branch deleted is commented on, and sent as removed", async ({
  agents,
  app,
  page,
  repository,
}) => {
  commitFile(repository, "gone.txt", "one\ntwo\n");
  branchOff(repository);
  runGit(repository, ["rm", "--quiet", "gone.txt"]);
  runGit(repository, ["commit", "--quiet", "--message", "Delete gone"]);

  await app.openPanel();

  await expect(fileBar(page, "COMMITTED gone.txt")).toBeVisible();

  await comment(page, "two", body);

  const reviewer = await agents.start("Reviewer");

  await sendTo(page, await openReview(page, 1), "Reviewer");

  await expect
    .poll(reviewer.sent)
    .toMatchObject([
      [
        prompt,
        { mode: "base", comments: [{ filePath: "gone.txt", side: "old", lineNumber: 2, body }] },
      ],
    ]);
});

test.describe("side by side", () => {
  // Wide enough for the shared daemon's Auto style to show diffs side by side.
  test.use({ viewport: { width: 2048, height: 720 } });

  test("any line on the older side of the branch's diff is commented on as where it left its base has it, under that side", async ({
    agents,
    app,
    page,
    repository,
  }) => {
    commitTwice(repository);

    await app.openPanel();
    await comment(page, "alpha", body);

    const older = await box(line(page, "alpha").first());
    const newer = await box(line(page, "alpha").last());
    const shown = await box(pending(page, body));

    expect(shown.y).toBeGreaterThan(older.y);
    expect(shown.x).toBeLessThan(newer.x);

    const reviewer = await agents.start("Reviewer");

    await sendTo(page, await openReview(page, 1), "Reviewer");

    await expect
      .poll(reviewer.sent)
      .toMatchObject([
        [prompt, { mode: "base", comments: [{ side: "old", lineNumber: 2, body }] }],
      ]);
  });
});
