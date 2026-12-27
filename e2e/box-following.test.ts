import type { Page } from "@playwright/test";

import { commitAll, deleteFile, runGit, writeFile } from "../test/repository";
import { branchOff } from "./commits";
import { expect, test } from "./fixtures";
import { status } from "./keyboard";
import { button, line, openFile, row } from "./panel";
import { changeA, comment, editor, originalLines, pending, review, startComment } from "./review";
import {
  answerGitHub,
  buttonIn,
  listedThread,
  onLine,
  onSide,
  replyEditor,
  threadBy,
  threadOf,
} from "./threads";

// Types the text into what has focus, as slowly as a person does, with what an agent does done once a
// few words are typed.
async function typeAs(page: Page, text: string, act: () => void): Promise<void> {
  const [first = "", ...rest] = text.split(/(?<=\w \w+ )/u);

  await page.keyboard.type(first);
  act();
  await page.keyboard.type(rest.join(""), { delay: 60 });
}

const sentence = "Could this read the words once, and keep them, rather than read each again?";

// Whether all that's typed is in the box, which has focus, with the caret at its end.
async function expectTyped(page: Page, text: string): Promise<void> {
  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue(text);
  await page.keyboard.type("!");
  await expect(editor(page)).toHaveValue(`${text}!`);
}

test("a comment goes on being typed as an agent stages its file and then commits it, in the diff that has its line then, and nothing typed runs a key's command", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "BRAVO");
  await typeAs(page, sentence, () => {
    runGit(repository, ["add", "a.txt"]);
  });
  await expectTyped(page, sentence);

  await expect(row(page, "STAGED FILES (1)", "a.txt")).toBeVisible();
  await expect(button(page, "Unstage Hunk")).toBeVisible();

  await typeAs(page, ` ${sentence}`, () => {
    commitAll(repository);
  });
  await expectTyped(page, `${sentence}! ${sentence}`);

  await expect(line(page, "BRAVO")).toBeVisible();
  await expect(button(page, "Unstage Hunk")).toHaveCount(0);
  expect(status(repository)).toBe("");

  await page.keyboard.press("Enter");
  await expect(pending(page, `${sentence}! ${sentence}!`)).toBeVisible();
});

test("a comment goes on being typed as an agent changes its line, whose text it then quotes as it was", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await startComment(page, "BRAVO");
  await typeAs(page, sentence, () => {
    writeFile(repository, "a.txt", "kept\nalpha\nBravo!\ncharlie\ndelta\n");
  });
  await expectTyped(page, sentence);

  await page.keyboard.press("Enter");

  await expect(originalLines(pending(page, `${sentence}!`))).toHaveText("BRAVO");
});

test("a reply goes on being typed as its thread's lines are committed", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onSide("new", 3) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();
  await typeAs(page, sentence, () => {
    commitAll(repository);
  });

  await expect(replyEditor(page)).toBeFocused();
  await expect(replyEditor(page)).toHaveValue(sentence);
  expect(status(repository)).toBe("");
});

test("once no diff can show a comment being typed, as its file is deleted, what's typed on does nothing, the view moves on, with focus in what's open, and the words go on in a comment on another line", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  writeFile(repository, "b.txt", "one\ntwo\n");
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(1) }]);

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "b.txt");
  await startComment(page, "two");
  await typeAs(page, sentence, () => {
    deleteFile(repository, "b.txt");
  });

  await expect(row(page, "MODIFIED FILES (1)", "a.txt")).toBeFocused();
  await expect(
    page.getByText(
      "The comment being written is no longer in its diffs. Comment on another line to go on with it",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(buttonIn(threadOf(page, "grace"), "Resolve thread")).toBeVisible();
  expect(status(repository)).toBe(" M a.txt\n");

  await startComment(page, "BRAVO");
  await expect(editor(page)).toHaveValue(/^Could this read the words/u);
});

test("an edit of a comment that no diff shows any more goes on in the review from the bar under the diff, and a reply in its thread's row", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  writeFile(repository, "b.txt", "one\ntwo\n");

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onSide("new", 3) }]);

  await app.openPanel();
  await openFile(page, "UNTRACKED FILES (1)", "b.txt");
  await comment(page, "two", "Why two?");
  await buttonIn(pending(page, "Why two?"), "Edit review comment").click();
  await editor(page).fill("Three would do.");
  deleteFile(repository, "b.txt");
  await button(page, "Show edit").click();

  await expect(editor(review(page))).toBeFocused();
  await expect(editor(review(page))).toHaveValue("Three would do.");

  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();
  await replyEditor(page).fill("So it's heard");
  github.places.set("grace", { kind: "nowhere", why: "gone", path: "a.txt" });
  writeFile(repository, "a.txt", "kept\nalpha\nBravo\ncharlie\ndelta\n");
  await button(page, "Show reply").click();

  await expect(replyEditor(listedThread(page, "grace"))).toBeFocused();
  await expect(replyEditor(listedThread(page, "grace"))).toHaveValue("So it's heard");
});
