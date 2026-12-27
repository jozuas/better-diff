import type { Locator } from "@playwright/test";

import { worktreeFile, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { changeTwoTallHunks, hunkBar } from "./keyboard";
import { box, line, openFile, scrollToTop } from "./panel";
import { editor, startComment } from "./review";
import { answerGitHub, onSide, threadBy, threadOf } from "./threads";

// The author's thread, several lines tall, on one of the lines the second hunk of changeTwoTallHunks
// adds, "second <number>", or as many before the first of them.
function threadOn(author: string, number: number) {
  const body = [author, "asks", "several", "things"].join("\n\n");

  return { thread: threadBy(author, { body }), place: onSide("new", 100 + number) };
}

async function topOf(shown: Locator): Promise<number> {
  const { y } = await box(shown);

  return y;
}

test("the box of a comment being typed stays where it is as threads show above it, and as an agent adds lines above it", async ({
  app,
  page,
  repository,
}) => {
  changeTwoTallHunks(repository);

  const github = await answerGitHub(page, [threadOn("grace", 3), threadOn("bob", 6)]);
  const answer = github.holdRead();

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await scrollToTop(page, "second 1");
  await startComment(page, "second 9");
  await page.keyboard.type("Could this ");

  const y = await topOf(editor(page));

  answer();

  await expect(threadOf(page, "bob")).toBeVisible();
  expect(await topOf(editor(page))).toBe(y);

  await page.keyboard.type("be read once");
  writeFile(
    repository,
    "a.txt",
    `${"new\n".repeat(20)}${String(worktreeFile(repository, "a.txt"))}`,
  );

  await expect(line(page, "new")).toHaveCount(20);
  expect(await topOf(editor(page))).toBe(y);
  await expect(editor(page)).toHaveValue("Could this be read once");
});

test("the line at the view's top stays where it is as threads show above it once they're read", async ({
  app,
  page,
  repository,
}) => {
  changeTwoTallHunks(repository);

  const github = await answerGitHub(page, [threadOn("grace", 3)]);
  const answer = github.holdRead();

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await scrollToTop(page, "second 8");

  const y = await topOf(line(page, "second 8"));

  answer();

  await expect(threadOf(page, "grace")).toHaveCount(1);
  expect(await topOf(line(page, "second 8"))).toBe(y);
});

test("what has focus in the diff stays where it is as threads show between it and the view's top", async ({
  app,
  page,
  repository,
}) => {
  changeTwoTallHunks(repository);

  const github = await answerGitHub(page, [threadOn("grace", -53)]);
  const answer = github.holdRead();

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await line(page, "line 58").click();
  await scrollToTop(page, "first 34");

  const bar = hunkBar(page, "a.txt", 2);
  const y = await topOf(bar);

  await expect(bar).toBeFocused();

  answer();

  await expect(threadOf(page, "grace")).toBeInViewport();
  expect(await topOf(bar)).toBe(y);
});
