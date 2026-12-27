import { commitAll, deleteFile, runGit, writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { headingOf } from "./keyboard";
import { button, line, openFile, row } from "./panel";
import { comment, expectBetween, openReview, pending, prompt, sendTo } from "./review";

test("a comment stays on its line as its file's hunks are staged, and shows under it in whichever of the file's diffs has it", async ({
  agents,
  app,
  page,
  repository,
}) => {
  const head = Array.from({ length: 40 }, (_, at) => `line ${String(at + 1)}`);
  const index = [...head.slice(0, 2), "new 1", "new 2", "new 3", ...head.slice(2)];
  const worktree = index.with(index.indexOf("line 33"), "LINE 33");

  writeFile(repository, "a.txt", `${head.join("\n")}\n`);
  commitAll(repository);
  writeFile(repository, "a.txt", `${worktree.join("\n")}\n`);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "line 33", "Keep it lowercase");

  // Staging the lines added above it numbers the line three lines on in the index.
  writeFile(repository, "a.txt", `${index.join("\n")}\n`);
  runGit(repository, ["add", "a.txt"]);
  writeFile(repository, "a.txt", `${worktree.join("\n")}\n`);

  await expect(row(page, "STAGED FILES (1)", "a.txt")).toBeVisible();
  await expect(line(page, "new 1")).toBeHidden();
  await expectBetween(page, "Keep it lowercase", "line 33", "LINE 33");

  runGit(repository, ["add", "a.txt"]);

  await expect(headingOf(page, "MODIFIED FILES")).toHaveCount(0);

  await openFile(page, "STAGED FILES (1)", "a.txt");
  await expectBetween(page, "Keep it lowercase", "line 33", "LINE 33");

  const reviewer = await agents.start("Reviewer");

  await sendTo(page, await openReview(page, 1), "Reviewer");

  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        comments: [
          {
            side: "old",
            lineNumber: 33,
            body: "Keep it lowercase",
            context: { targetLine: { type: "remove", content: "line 33" } },
          },
        ],
      },
    ],
  ]);
  expect(runGit(repository, ["show", "HEAD:a.txt"]).split("\n")[32]).toBe("line 33");
});

test("a line only the index has, staged and then changed in the worktree, can't be commented on", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "one\ntwo\nthree\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "one\nTWO\nthree\n");
  runGit(repository, ["add", "a.txt"]);
  writeFile(repository, "a.txt", "one\nTwo\nthree\n");

  await app.openPanel();
  await openFile(page, "STAGED FILES (1)", "a.txt");
  await line(page, "two").hover();

  await expect(button(page, "Add review comment")).toBeVisible();

  await line(page, "TWO").hover();

  await expect(button(page, "Add review comment")).toBeHidden();
  expect(runGit(repository, ["show", ":a.txt"])).toBe("one\nTWO\nthree\n");
});

test("a staged line of a file the worktree has as a binary file since, of which the review has no lines, can't be commented on, while a line of HEAD can, in HEAD", async ({
  app,
  page,
  repository,
}) => {
  writeFile(repository, "a.txt", "one\ntwo\nthree\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "one\nTWO\nthree\n");
  runGit(repository, ["add", "a.txt"]);
  writeFile(repository, "a.txt", Buffer.from([0x00, 0x0a]));

  await app.openPanel();
  await openFile(page, "STAGED FILES (1)", "a.txt");
  await line(page, "TWO").hover();

  await expect(button(page, "Add review comment")).toBeHidden();

  await comment(page, "three", "Keep three");

  const opened = await openReview(page, 1);

  await expect(pending(opened, "Keep three")).toContainText(
    /^On line 3 of a\.txt: “.+”3\s*three\s*Keep/u,
  );
  expect(runGit(repository, ["show", ":a.txt"])).toBe("one\nTWO\nthree\n");
});

test("a line removed from a file moved without git once it's staged is sent by its number in HEAD, and a line staged at the path the file no longer has can't be commented on", async ({
  agents,
  app,
  page,
  repository,
}) => {
  const head = Array.from({ length: 12 }, (_, at) => `line ${String(at + 1)}`);
  const index = ["new 1", "new 2", ...head];

  writeFile(repository, "a.txt", `${head.join("\n")}\n`);
  commitAll(repository);
  writeFile(repository, "a.txt", `${index.join("\n")}\n`);
  runGit(repository, ["add", "a.txt"]);
  deleteFile(repository, "a.txt");
  writeFile(repository, "b.txt", `${index.filter((text) => text !== "line 10").join("\n")}\n`);

  await app.openPanel();
  await openFile(page, "STAGED FILES (1)", "a.txt");
  await line(page, "new 1").hover();

  await expect(button(page, "Add review comment")).toBeHidden();

  await openFile(page, "MODIFIED FILES (1)", "b.txt");
  await comment(page, "line 10", "Keep it");

  const reviewer = await agents.start("Reviewer");

  await sendTo(page, await openReview(page, 1), "Reviewer");

  await expect.poll(reviewer.sent).toMatchObject([
    [
      prompt,
      {
        comments: [
          {
            filePath: "b.txt",
            side: "old",
            lineNumber: 10,
            context: { targetLine: { type: "remove", content: "line 10" } },
          },
        ],
      },
    ],
  ]);
  expect(runGit(repository, ["show", "HEAD:a.txt"]).split("\n")[9]).toBe("line 10");
});
