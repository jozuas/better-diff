import type { Locator, Page } from "@playwright/test";
import { z } from "zod";

import { commitTenLines, move, tenLines } from "../test/renames";
import { commitAll, deleteFile, runGit, writeFile, writeSymlink } from "../test/repository";
import { expect, test } from "./fixtures";
import { headingOf } from "./keyboard";
import { box, button, group, line, openFile, row, rowsOf } from "./panel";

test("changed files are grouped as modified, untracked and staged files, with how many each has", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "modified.txt", "a\n");
  writeFile(repository, "staged.txt", "a\n");
  commitAll(repository);
  writeFile(repository, "modified.txt", "b\n");
  writeFile(repository, "staged.txt", "b\n");
  runGit(repository, ["add", "staged.txt"]);
  writeFile(repository, "untracked.txt", "a\n");
  writeFile(repository, "dir/untracked.txt", "a\n");

  await app.openPanel();

  await expect(group(page, "MODIFIED FILES (1)")).toHaveText(["modified.txt"]);
  await expect(group(page, "UNTRACKED FILES (2)")).toHaveText(
    rowsOf("dir/untracked.txt", "untracked.txt"),
  );
  await expect(group(page, "STAGED FILES (1)")).toHaveText(["staged.txt"]);
});

interface Shade {
  color: string;
  opacity: string;
}

// An element on the page, which the tests typecheck without the DOM library to describe.
interface Styled {
  ownerDocument: { defaultView: { getComputedStyle: (element: Styled) => Shade } };
}

// The element's colour and opacity, as the page's computed styles give them. Runs in the page.
function shadeOf(element: Styled): Shade {
  const { color, opacity } = element.ownerDocument.defaultView.getComputedStyle(element);

  return { color, opacity };
}

test("group headings are in the theme's text colour, and files' paths dimmed from it as Paseo's Changes tab dims its file names, except on the open file's row and on one under the pointer or with focus in it", async ({
  app,
  page,
  repository,
}) => {
  // Paseo's Changes tab shows nothing on a branch without commits.
  writeFile(repository, "a.txt", "a\n");
  commitAll(repository);
  writeFile(repository, "b.txt", "b\n");
  writeFile(repository, "c.txt", "c\n");
  writeFile(repository, "d.txt", "d\n");

  await app.openPanel();
  await button(page, "Open Explorer sidebar").click();
  await button(page, "Working tree diff").click();

  const heading = page.getByRole("heading", { name: "UNTRACKED FILES (3)" });

  const paseos = await page
    .getByTestId(/^diff-tree-file-\d+-header-content$/u)
    .getByText("b.txt", { exact: true })
    .evaluate(shadeOf);

  function path(name: string): Locator {
    return row(page, "UNTRACKED FILES (3)", name).getByText(name, { exact: true });
  }

  expect(paseos.opacity).not.toBe("1");
  await expect(heading).toHaveCSS("color", paseos.color);
  await expect(heading).toHaveCSS("opacity", "1");
  await expect(path("c.txt")).toHaveCSS("color", paseos.color);
  await expect(path("c.txt")).toHaveCSS("opacity", paseos.opacity);

  await row(page, "UNTRACKED FILES (3)", "c.txt").hover();
  await expect(path("c.txt")).toHaveCSS("opacity", "1");

  await openFile(page, "UNTRACKED FILES (3)", "c.txt");
  await row(page, "UNTRACKED FILES (3)", "d.txt")
    .getByRole("button", { name: "d.txt", exact: true })
    .focus();
  await page.mouse.move(0, 0);

  await expect(path("b.txt")).toHaveCSS("opacity", paseos.opacity);
  await expect(path("c.txt")).toHaveCSS("opacity", "1");
  await expect(path("d.txt")).toHaveCSS("opacity", "1");
  await expect(path("c.txt")).toHaveCSS("color", paseos.color);
});

test("a file's diff is under a bar with its status and full path", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "dir/sub/new file.txt", "new line\n");

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "dir/sub/new file.txt");

  await expect(page.getByRole("heading", { name: "UNTRACKED dir/sub/new file.txt" })).toBeVisible();
  await expect(line(page, "new line")).toBeVisible();
});

test("each hunk's bar is as tall as the file's", async ({ app, page, repository }) => {
  writeFile(repository, "a.txt", "alpha\nbeta\ngamma\ndelta\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "alpha\nbeta\ngamma\nepsilon\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expect(line(page, "alpha").first()).toBeVisible();

  const fileBar = await box(page.getByRole("heading", { name: "MODIFIED a.txt" }));
  const firstLine = await box(line(page, "alpha").first());

  // The hunk's bar is all that's between the file's bar and the hunk's first line.
  expect(firstLine.y - (fileBar.y + fileBar.height)).toBe(fileBar.height);
});

// How wide a line's text is, rather than the line, which fills the diff's width.
async function textWidth(page: Page, text: string): Promise<number> {
  await expect(line(page, text)).toBeVisible();

  const width = await page.evaluate(
    `(() => { const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (walker.nextNode()) { if (walker.currentNode.data === ${JSON.stringify(text)}) { const range = document.createRange(); range.selectNodeContents(walker.currentNode); return range.getBoundingClientRect().width; } } })()`,
  );

  return z.number().parse(width);
}

test("a diff's lines are in a monospace font, not Paseo's UI font", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "iiiiiiii\nMMMMMMMM\n");

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "a.txt");

  const narrow = await textWidth(page, "iiiiiiii");

  expect(narrow).toBeGreaterThan(0);
  expect(narrow).toBe(await textWidth(page, "MMMMMMMM"));
});

test("a word longer than its line goes on on the next, clear of the lines' numbers", async ({
  app,
  page,
  repository,
}) => {
  const word = "word".repeat(100);

  writeFile(repository, "a.txt", `short\n${word}\n`);

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "a.txt");

  const short = await box(line(page, "short"));
  const long = await box(line(page, word));

  expect(long.x).toBe(short.x);
  expect(long.width).toBe(short.width);
  expect(long.height).toBeGreaterThan(short.height);
});

test("a line's five-digit numbers each show on one line", async ({ app, page, repository }) => {
  const lines = Array.from({ length: 10_001 }, (_, index) => `line ${index + 1}`);

  writeFile(repository, "a.txt", `${lines.join("\n")}\n`);
  commitAll(repository);
  writeFile(repository, "a.txt", `${lines.with(9999, "changed").join("\n")}\n`);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  // A line with four-digit numbers, which fit.
  const { height } = await box(line(page, "9999").first());

  expect(await box(line(page, "10000").first())).toMatchObject({ height });
  expect(await box(line(page, "10001").first())).toMatchObject({ height });
});

test("a partly staged file is in modified and staged files, and shows the unstaged part from one and the staged part from the other", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "one\ntwo\nthree\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "one\nstaged\nthree\n");
  runGit(repository, ["add", "a.txt"]);
  writeFile(repository, "a.txt", "one\nstaged\nthree\nunstaged\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(line(page, "unstaged")).toBeVisible();
  await expect(line(page, "two")).toBeHidden();

  await openFile(page, "STAGED FILES (1)", "a.txt");

  await expect(page.getByRole("heading", { name: "STAGED a.txt" })).toBeVisible();
  await expect(line(page, "two")).toBeVisible();
  await expect(line(page, "unstaged")).toBeHidden();
});

test('with no changes and no file open, the view says "No changes"', async ({
  app,
  page,
  repository,
}) => {
  await app.openPanel();

  await expect(page.getByText("No changes", { exact: true })).toBeVisible();

  writeFile(repository, "new.txt", "a\n");

  await expect(page.getByText("Select a file to see its changes.", { exact: true })).toBeVisible();
  await expect(page.getByText("No changes", { exact: true })).toBeHidden();
});

test("the view refreshes as the worktree and the index change, as an agent changes them", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "one\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "two\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(line(page, "two")).toBeVisible();

  writeFile(repository, "a.txt", "three\n");
  writeFile(repository, "new.txt", "a\n");

  await expect(line(page, "three")).toBeVisible();
  await expect(line(page, "two")).toBeHidden();
  await expect(group(page, "UNTRACKED FILES (1)")).toHaveText(["new.txt"]);

  runGit(repository, ["add", "new.txt"]);

  await expect(group(page, "STAGED FILES (1)")).toHaveText(["new.txt"]);
  await expect(headingOf(page, "UNTRACKED FILES")).toHaveCount(0);
});

test('once the open file\'s changes are gone and no file has any, the view closes it and says "No changes"', async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "one\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "two\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(line(page, "two")).toBeVisible();

  commitAll(repository);

  await expect(page.getByText("No changes", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "MODIFIED a.txt" })).toBeHidden();
});

test("once the open file leaves its group, the view moves on to the next file in it", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "one\n");
  writeFile(repository, "b.txt", "one\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "two\n");
  writeFile(repository, "b.txt", "next\n");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");

  await expect(line(page, "two")).toBeVisible();

  runGit(repository, ["checkout", "--", "a.txt"]);

  await expect(page.getByRole("heading", { name: "MODIFIED b.txt" })).toBeVisible();
  await expect(line(page, "next")).toBeVisible();
});

test('a binary file shows "Binary file" instead of its diff', async ({ app, page, repository }) => {
  writeFile(repository, "a.bin", Buffer.from([0, 1, 2]));

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "a.bin");

  await expect(page.getByText("Binary file", { exact: true })).toBeVisible();
});

test('a symlink shows "Symlink" instead of its diff', async ({ app, page, repository }) => {
  writeSymlink(repository, "link", "target");

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "link");

  await expect(page.getByText("Symlink", { exact: true })).toBeVisible();
});

test("a renamed file's bar shows the path it was renamed from, and its diff its other changes", async ({
  app,
  page,
  repository,
}) => {
  commitTenLines(repository);
  runGit(repository, ["mv", "a", "b"]);
  writeFile(repository, "b", tenLines.replace("10\n", "changed\n"));
  runGit(repository, ["add", "b"]);

  await app.openPanel();
  await openFile(page, "STAGED FILES (1)", "b");

  await expect(page.getByRole("heading", { name: "STAGED a → b" })).toBeVisible();
  await expect(line(page, "changed")).toBeVisible();
});

test('a renamed file with no other changes shows "Renamed"', async ({ app, page, repository }) => {
  commitTenLines(repository);
  runGit(repository, ["mv", "a", "b"]);

  await app.openPanel();
  await openFile(page, "STAGED FILES (1)", "b");

  await expect(page.getByRole("heading", { name: "STAGED a → b" })).toBeVisible();
  await expect(page.getByText("Renamed", { exact: true })).toBeVisible();
});

test("a file moved without git is a renamed file in modified files", async ({
  app,
  page,
  repository,
}) => {
  commitTenLines(repository);
  move(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "b");

  await expect(headingOf(page, "UNTRACKED FILES")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "MODIFIED a → b" })).toBeVisible();
  await expect(page.getByText("Renamed", { exact: true })).toBeVisible();
});

test("a file added with --intent-to-add is in modified files", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "intended\n");
  runGit(repository, ["add", "--intent-to-add", "a.txt"]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(headingOf(page, "UNTRACKED FILES")).toHaveCount(0);
  await expect(line(page, "intended")).toBeVisible();
});

test("a deleted file shows its whole old file as removed lines", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "first\nsecond\n");
  commitAll(repository);
  deleteFile(repository, "a.txt");

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(line(page, "first")).toBeVisible();
  await expect(line(page, "second")).toBeVisible();
});
