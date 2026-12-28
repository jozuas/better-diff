import type { ThreadPlace } from "../shared/pull-threads";
import { commitAll, writeFile } from "../test/repository";
import { branchOff, commitFile, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { fileBar, hint, hunkBar } from "./keyboard";
import { button, line, openFile } from "./panel";
import { changeA, changeAAndB } from "./review";
import {
  answerGitHub,
  expectDown,
  onSide,
  pullIn,
  pullOfFixLogin,
  reply,
  showPull,
  threadBy,
  threadOf,
  threadRow,
} from "./threads";

const position = { ...threadBy("alan").position, isFile: true, now: null };

// Where a thread on the file as a whole is.
function onFile(path: string): ThreadPlace {
  return { kind: "nowhere", why: "file", path };
}

test("a thread on a whole file shows under its bar, over its first hunk, in its own view and a group's, once its row's pressed too, with the replies to it", async ({
  app,
  page,
  repository,
}) => {
  changeAAndB(repository);
  await answerGitHub(page, [
    { thread: threadBy("alan", { position }), place: onFile("b.txt") },
    { thread: threadBy("grace"), place: onSide("new", 2) },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (2)", "a.txt");

  await expect(threadOf(page, "grace")).toBeVisible();
  await expect(threadOf(page, "alan")).toHaveCount(0);

  await showPull(page);

  await expect(pullIn(page).getByRole("listitem").filter({ hasText: "alan" })).toContainText(
    "On the file",
  );

  await threadRow(page, "alan").click();

  await expectDown(
    fileBar(page, "MODIFIED b.txt"),
    threadOf(page, "alan"),
    hunkBar(page, "b.txt"),
    line(page, "TWO"),
  );
  await expect(threadOf(page, "alan")).toContainText(/alan.*On the file.*Why alan\?/su);

  await reply(page, "alan", "It's what it's called elsewhere");
  await showTab(page, "Files");
  await button(page, "MODIFIED FILES (2)").click();

  await expectDown(
    threadOf(page, "grace"),
    fileBar(page, "MODIFIED b.txt"),
    threadOf(page, "alan"),
    page.getByText("It's what it's called elsewhere", { exact: true }),
    hunkBar(page, "b.txt"),
  );
});

test("T moves focus to a thread on a whole file before those on the file's lines, and Escape from it to the file's bar", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onSide("new", 2) },
    { thread: threadBy("alan", { position }), place: onFile("a.txt") },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await fileBar(page, "MODIFIED a.txt").focus();
  await page.keyboard.press("t");

  await expect(threadOf(page, "alan")).toBeFocused();
  await expect(hint(page, "Esc", "File bar")).toBeVisible();

  await page.keyboard.press("t");

  await expect(threadOf(page, "grace")).toBeFocused();

  await page.keyboard.press("Shift+T");

  await expect(threadOf(page, "alan")).toBeFocused();

  await page.keyboard.press("Escape");

  await expect(fileBar(page, "MODIFIED a.txt")).toBeFocused();
});

test("a thread on a whole file shows in its diff among the branch's commits, and under what's said of a file without lines to show", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "logo.bin", Buffer.from([0, 1, 2]));
  commitAll(repository);
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  writeFile(repository, "logo.bin", Buffer.from([0, 1, 3]));
  await answerGitHub(
    page,
    [
      { thread: threadBy("alan", { position }), place: onFile("a.txt") },
      { thread: threadBy("grace", { position }), place: onFile("logo.bin") },
    ],
    pullOfFixLogin,
  );
  await app.openPanel();
  await showPull(page);
  await threadRow(page, "alan").click();

  await expectDown(
    fileBar(page, "COMMITTED a.txt"),
    threadOf(page, "alan"),
    line(page, "changed a"),
  );

  await threadRow(page, "grace").click();

  await expectDown(
    fileBar(page, "MODIFIED logo.bin"),
    page.getByText("Binary file, changed", { exact: true }),
    threadOf(page, "grace"),
  );
});
