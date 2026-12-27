import { runGit } from "../test/repository";
import { commitFile, fact, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { heading, hunkBar } from "./keyboard";
import { changeLines } from "./numbered";
import { box, line } from "./panel";
import { openOverview, openPullOf, paragraphs, pullBar } from "./pull-overview";
import {
  answerGitHub,
  buttonIn,
  onSide,
  pullIn,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

test("a thread pressed in the Pull request tab shows with its line, both whole and clear of the hunk's bar, or where they're taller than the view, with the line right under the bar", async ({
  app,
  page,
  repository,
}) => {
  await page.setViewportSize({ width: 1000, height: 560 });
  changeLines(
    repository,
    Array.from({ length: 80 }, (_, index) => index + 60),
  );
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onSide("new", 100) },
    { thread: threadBy("linus", { body: paragraphs("reason", 40) }), place: onSide("new", 120) },
  ]);
  await app.openPanel();
  await showPull(page);

  // How far below the hunk's bar the line shows.
  function belowBar(text: string): () => Promise<number> {
    return async () => {
      const bar = await box(hunkBar(page, "a.txt"));
      const { y } = await box(line(page, text));

      return Math.round(y - bar.y - bar.height);
    };
  }

  await threadRow(page, "grace").click();

  await expect(threadOf(page, "grace")).toBeInViewport({ ratio: 1 });
  await expect.poll(belowBar("a 100 changed")).toBeGreaterThan(20);

  await threadRow(page, "linus").click();

  await expect(threadOf(page, "linus")).toBeInViewport();
  await expect(threadOf(page, "linus")).not.toBeInViewport({ ratio: 1 });
  await expect.poll(belowBar("a 120 changed")).toBeLessThan(10);
  await expect.poll(belowBar("a 120 changed")).toBeGreaterThanOrEqual(0);
});

test("COMMITS's heading, and the pull request's bar in its tab, show the overview from its top each time they're pressed, wherever the view was scrolled to, and right after a thread's shown", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  commitFile(repository, "c.txt", `${paragraphs("line", 80)}\n`, "Add c");
  runGit(repository, ["push", "--quiet", "origin", "fix-login"]);
  await pull.review({
    author: "grace",
    threads: [{ path: "c.txt", line: 119, body: "Why sixty?" }],
  });
  await openOverview(page, app, pull);
  await showPull(page);

  const state = fact(pullBar(page), "State");
  const bar = buttonIn(pullIn(page), "#12 Fix the login");
  const commits = heading(page, "COMMITS (3)");

  await threadRow(page, "grace").click();
  await expect(threadOf(page, "grace")).toBeInViewport();
  await bar.click();
  await expect(state).toBeInViewport();
  await expect(threadOf(page, "grace")).not.toBeInViewport();

  await line(page, "line 60").scrollIntoViewIfNeeded();
  await expect(state).not.toBeInViewport();
  await bar.click();
  await expect(state).toBeInViewport();

  await threadRow(page, "grace").click();
  await expect(threadOf(page, "grace")).toBeInViewport();
  await showTab(page, "Commits");
  await commits.click();
  await expect(state).toBeInViewport();

  await line(page, "line 60").scrollIntoViewIfNeeded();
  await expect(state).not.toBeInViewport();
  await commits.click();
  await expect(state).toBeInViewport();
});
