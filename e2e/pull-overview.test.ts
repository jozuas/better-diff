import type { Locator } from "@playwright/test";

import { viewer } from "../test/github";
import { runGit, writeFile } from "../test/repository";
import {
  committedBars,
  fact,
  hint,
  rangeBar,
  saying,
  showTab,
  sinceReviewRow,
  uncommittedRow,
} from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, heading, headingOf, hunkBar } from "./keyboard";
import { hold, requestOf } from "./messages";
import { box, button, line, openFile } from "./panel";
import { openOverview, openPullOf, paragraphs, pullBar, reviewBy } from "./pull-overview";
import { buttonIn, openedBy, pullIn } from "./threads";

// Expects the element to be as far down the page as given, to the pixel.
async function staysAt(element: Locator, y: number): Promise<void> {
  await expect
    .poll(async () => {
      const now = await box(element);

      return Math.round(now.y - y);
    })
    .toBe(0);
}

test("a tab opened on a branch with someone else's pull request, and nothing uncommitted, opens all of its files, under what it's for, whose it is and who reviewed it", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, {
    title: "Count requests in a window",
    body: "So that a burst can't get **through**.\n\n![A graph](https://images.invalid/graph.png)",
  });

  await pull.review({ author: "bob", state: "APPROVED" });
  await pull.review({ author: "grace", state: "CHANGES_REQUESTED", body: "It misses the *edge*." });
  await pull.review({ author: "ada", body: "Will do" });

  await openOverview(page, app, pull);

  const bar = pullBar(page);

  await expect(bar.getByText("Count requests in a window #12", { exact: true })).toBeVisible();
  await expect(fact(bar, "Author")).toHaveText(/^Authorada \u00B7 opened .+ ago$/u);
  await expect(fact(bar, "State")).toHaveText("StateOpen into main");
  await expect(fact(bar, "Changed")).toHaveText("Changed2 files +2 \u22121 \u00B7 2 commits");
  await expect(fact(bar, "Reviews")).toHaveText(
    /^Reviewsgrace requested changes .+ ago \u00B7 bob approved .+ ago$/u,
  );
  await expect(bar.getByText("So that a burst can't get through.")).toBeVisible();
  await expect(bar.getByRole("link", { name: "A graph", exact: true })).toBeVisible();
  await expect(reviewBy(page, "grace")).toContainText(
    /^grace requested changes.*It misses the edge\./u,
  );
  await expect(reviewBy(page, "bob")).toHaveCount(0);
  await expect(committedBars(page)).toHaveText([/a\.txt/u, /b\.txt/u]);
  await expect(rangeBar(page)).toHaveCount(0);
  await expect(button(page, "Show more")).toHaveCount(0);
  expect(
    await openedBy(
      page,
      async () => {
        await bar.getByRole("link", { name: "Open pull request on GitHub", exact: true }).click();
      },
      pull.url,
    ),
  ).toBe(pull.url);
});

test("to a screen reader, the overview says what the pull request is, and where it stands, and a review in it what it does, and how it starts", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  await pull.review({
    author: "grace",
    state: "CHANGES_REQUESTED",
    body: "It **misses** the edge.",
  });
  await openOverview(page, app, pull);

  await expect(pullBar(page)).toHaveAccessibleDescription(/^.+\. Open into main$/u);
  await expect(reviewBy(page, "grace")).toHaveAccessibleName("Review by grace, requested changes");
  await expect(reviewBy(page, "grace")).toHaveAccessibleDescription("It misses the edge.");
});

test("the overview follows the pull request as it changes on GitHub, and the view stays where it is", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, { body: "At first" });

  writeFile(repository, "c.txt", `${paragraphs("line", 80)}\n`);
  runGit(repository, ["add", "c.txt"]);
  runGit(repository, ["commit", "--quiet", "--message", "Add c"]);
  runGit(repository, ["push", "--quiet", "origin", "fix-login"]);
  await page.clock.install();
  await openOverview(page, app, pull);
  await expect(fact(pullBar(page), "Reviews")).toHaveText("ReviewsNone yet");

  await line(page, "line 20").scrollIntoViewIfNeeded();
  await expect(line(page, "line 20")).toBeInViewport();

  const { y } = await box(line(page, "line 20"));

  await pull.change({ body: paragraphs("since", 3), isDraft: true, isLocked: true });
  await pull.review({ author: "grace", state: "CHANGES_REQUESTED", body: "Not yet" });
  await page.clock.runFor("01:00");

  await expect(reviewBy(page, "grace")).toHaveCount(1);
  await expect(fact(pullBar(page), "State")).toHaveText(
    "StateDraft into main · conversation locked",
  );
  await staysAt(line(page, "line 20"), y);
});

test('a long description, and a long review, shows its start until "Show more" is pressed, and again once "Show less" is, and more than three reviews that say something once theirs is', async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, { body: paragraphs("reason", 40) });

  await pull.review({ author: "grace", body: paragraphs("remark", 40) });

  await pull.review({ author: "bob", state: "APPROVED", body: "Fine by bob" });
  await pull.review({ author: "carol", state: "APPROVED", body: "Fine by carol" });
  await pull.review({ author: "dave", state: "APPROVED", body: "Fine by dave" });
  await pull.review({ author: "erin", state: "APPROVED", body: "Fine by erin" });

  await openOverview(page, app, pull);

  const bar = pullBar(page);

  await expect(saying(page, "reason 1")).toBeInViewport();
  await expect(saying(page, "reason 40")).not.toBeInViewport();
  await expect(fileBar(page, "COMMITTED a.txt")).toBeInViewport();

  const { y } = await box(saying(page, "reason 1"));

  await buttonIn(bar, "Show more").click();

  await expect(buttonIn(bar, "Show less")).toBeAttached();
  await expect(bar).toBeFocused();
  await staysAt(saying(page, "reason 1"), y);

  await saying(page, "reason 40").scrollIntoViewIfNeeded();

  await expect(saying(page, "reason 40")).toBeInViewport();

  await buttonIn(bar, "Show less").click();

  await expect(bar).toBeFocused();
  await expect(saying(page, "reason 1")).toBeInViewport();
  await expect(saying(page, "reason 40")).not.toBeInViewport();

  await expect(reviewBy(page, "erin")).toBeVisible();
  await expect(reviewBy(page, "carol")).toBeVisible();
  await expect(reviewBy(page, "bob")).toHaveCount(0);

  await button(page, "Show 2 more reviews").click();

  await expect(reviewBy(page, "bob")).toContainText("Fine by bob");
  await expect(reviewBy(page, "bob")).toBeFocused();
  await buttonIn(reviewBy(page, "grace"), "Show more").click();
  await saying(page, "remark 40").scrollIntoViewIfNeeded();
  await expect(saying(page, "remark 40")).toBeInViewport();
});

test("with one of its files opened on its own, the pull request is on a line, with where it stands", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, { title: "Fix it", body: "Because" });

  await pull.review({ author: "grace", state: "CHANGES_REQUESTED", body: "No" });
  await openOverview(page, app, pull);
  await openFile(page, "COMMITTED FILES (2)", "b.txt");

  await expect(pullBar(page)).toHaveText("#12 Fix it \u00B7 ada \u00B7 Changes requested");
  await expect(saying(page, "Because")).toHaveCount(0);
  await expect(reviewBy(page, "grace")).toHaveCount(0);
});

test("keys move focus from the first file's bar into the overview and back, E shows all of a text and its start again, and O opens it on GitHub", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, { body: paragraphs("reason", 40) });

  await pull.review({ author: "grace", state: "CHANGES_REQUESTED", body: "No" });
  await openOverview(page, app, pull);
  await fileBar(page, "COMMITTED a.txt").focus();
  await page.keyboard.press("ArrowUp");

  await expect(reviewBy(page, "grace")).toBeFocused();
  await expect(hint(page, "O", "GitHub")).toBeVisible();
  await expect(hint(page, "E", "Show more")).toHaveCount(0);

  await page.keyboard.press("ArrowUp");

  await expect(pullBar(page)).toBeFocused();
  await expect(hint(page, "E", "Show more")).toBeVisible();

  await page.keyboard.press("e");

  await expect(buttonIn(pullBar(page), "Show less")).toBeVisible();
  await expect(hint(page, "E", "Show less")).toBeVisible();

  await page.keyboard.press("e");

  await expect(buttonIn(pullBar(page), "Show more")).toBeVisible();
  expect(
    await openedBy(
      page,
      async () => {
        await page.keyboard.press("o");
      },
      pull.url,
    ),
  ).toBe(pull.url);

  await page.keyboard.press("Alt+ArrowDown");

  await expect(fileBar(page, "COMMITTED a.txt")).toBeFocused();

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");

  await expect(hunkBar(page, "a.txt")).toBeFocused();

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowLeft");

  await expect(headingOf(page, "COMMITTED FILES")).toBeFocused();
});

test("once the pull request is read, → on its bar in the Pull request tab moves focus into its overview, showing that if one of its files is opened on its own, and ← goes back", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, { title: "Fix it" });
  const read = await hold(page, requestOf("pull-request.threads"));
  const bar = pullIn(page).getByRole("button", { name: /^#12/u });

  await app.openPanel(pull.found);
  await openFile(page, "COMMITTED FILES (2)", "b.txt");
  await page.keyboard.press("p");

  await expect(bar).toBeFocused();
  await expect(hint(page, "↩|Enter", "Open")).toBeVisible();
  await expect(hint(page, "→", "Overview")).toHaveCount(0);

  await page.keyboard.press("ArrowRight");
  read.release();

  await expect(pullBar(page)).toHaveText("#12 Fix it · ada");
  await expect(hint(page, "→", "Overview")).toBeVisible();
  await expect(bar).toBeFocused();

  await page.keyboard.press("ArrowRight");

  await expect(pullBar(page)).toBeFocused();
  await expect(fact(pullBar(page), "Author")).toBeVisible();
  await expect(hint(page, "←", "Pull request")).toBeVisible();

  await page.keyboard.press("ArrowLeft");

  await expect(bar).toBeFocused();

  await page.keyboard.press("ArrowRight");

  await expect(pullBar(page)).toBeFocused();
});

test("a tab opened on the viewer's own pull request opens the first of its files", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, { author: viewer, title: "Mine" });

  await app.openPanel(pull.found);

  await expect(pullBar(page)).toHaveText("#12 Mine \u00B7 you");
  await expect(committedBars(page)).toHaveText([/a\.txt/u]);
});

test("a tab opened with something uncommitted opens the first of that, though the branch has someone else's pull request", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  writeFile(repository, "a.txt", "changed again\n");
  await app.openPanel(pull.found);

  await expect(fileBar(page, "MODIFIED a.txt")).toBeVisible();
  await expect(button(page, "Review")).toBeVisible();
  await expect(pullBar(page)).toHaveCount(0);

  await showTab(page, "Commits");
  await headingOf(page, "COMMITS").click();

  await expect(fact(pullBar(page), "Author")).toBeVisible();
});

test("a tab waits to know whose pull request it is, but not once something is opened, or GitHub takes long", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, { title: "Fix it" });
  const read = await hold(page, requestOf("pull-request.threads"));

  await app.openPanel(pull.found);

  await expect(saying(page, "Reading #12\u2026")).toBeVisible();
  await expect(committedBars(page)).toHaveCount(0);

  await openFile(page, "COMMITTED FILES (2)", "b.txt");

  await expect(committedBars(page)).toHaveText([/b\.txt/u]);

  read.release();

  await expect(pullBar(page)).toHaveText("#12 Fix it \u00B7 ada");
  await expect(committedBars(page)).toHaveText([/b\.txt/u]);
});

test("Commits says how many of the pull request's commits on GitHub aren't here, and of those here aren't there, as does the overview", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  await openOverview(page, app, pull);
  await showTab(page, "Commits");
  await expect(heading(page, "COMMITS (2)")).toBeVisible();
  await expect(page.getByText(/aren't here yet|isn't here yet|pushed yet/u)).toHaveCount(0);

  const head = runGit(repository, ["rev-parse", "HEAD"]);

  pull.push((clone) => {
    writeFile(clone, "c.txt", "c\n");
  });
  await page.reload();

  await expect(fact(pullBar(page), "Changed")).toContainText(
    "\u00B7 2 commits \u00B7 1 commit on GitHub isn't here yet",
  );
  await expect(saying(page, "1 commit on GitHub isn't here yet")).toHaveCount(2);

  writeFile(repository, "d.txt", "d\n");
  runGit(repository, ["add", "d.txt"]);
  runGit(repository, ["commit", "--quiet", "--message", "Add d"]);

  await expect(
    saying(page, "1 commit on GitHub isn't here yet \u00B7 1 commit isn't pushed yet"),
  ).toBeVisible();
  await expect(uncommittedRow(page, true)).toBeVisible();
  await expect(sinceReviewRow(page)).toHaveCount(0);
  expect(runGit(repository, ["rev-parse", "HEAD~1"])).toBe(head);
});
