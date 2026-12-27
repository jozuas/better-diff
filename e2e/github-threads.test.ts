import { readFileSync } from "node:fs";
import { join } from "node:path";

import { commit } from "../test/commits";
import { lines } from "../test/lines";
import { runGit, writeFile } from "../test/repository";
import { nestRepository, submodule } from "../test/submodules";
import { commitFile, gitLines, showTab, uncommittedRow } from "./commits";
import { discussPull, openDiscussed, threadSaying } from "./discussed";
import { expect, test } from "./fixtures";
import { line, openFile } from "./panel";
import { buttonIn, expectDown, showPull, threadOf } from "./threads";

// What git shows of the repository and its submodule that a fetch can change: their branches, remote
// branches and tags, and where each has been.
function shownOf(repository: string): string[] {
  return [repository, join(repository, "sub")].flatMap((directory) =>
    [["for-each-ref"], ["reflog", "show", "--all"]].flatMap((args) => gitLines(directory, args)),
  );
}

// What git says the repository fetched last.
function lastFetched(repository: string): string {
  return readFileSync(join(repository, ".git", "FETCH_HEAD"), "utf8");
}

test("each of a pull request's threads shows under the line GitHub has it on, on either side, or in the Pull request tab, with why it's on none", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const { pull } = await discussPull(repository, pullRequest);

  await openDiscussed(page, app, pull);

  await expect(page.getByText("5 unresolved", { exact: true })).toBeVisible();
  await expectDown(
    line(page, "line 5"),
    threadSaying(page, "grace", "Keep this one"),
    line(page, "changed 5"),
    threadSaying(page, "bob", "Why this?"),
    line(page, "line 6"),
  );
  await expectDown(
    line(page, "line 12"),
    threadSaying(page, "grace", "Change this too"),
    line(page, "line 17"),
  );
  await expectDown(
    line(page, "changed 20"),
    buttonIn(threadOf(page, "bob"), "Resolved by ada"),
    line(page, "line 21"),
    line(page, "line 30"),
    threadSaying(page, "bob", "Not needed"),
    line(page, "line 31"),
  );
  await expect(threadSaying(page, "bob", "Not needed")).toContainText(
    /changed 30.*bob.*Line changed.*Not needed/su,
  );
  await expect(threadSaying(page, "bob", "Why this?")).toContainText(
    /Why this\?.*ada.*Because.*ghost.*Hidden as spam.*octocat.*I see/su,
  );
  await expect(page.getByText("Buy now")).toHaveCount(0);

  const listed = await showPull(page);
  const gone = listed.getByRole("listitem").filter({ hasText: "Not needed" });

  await gone.getByRole("button", { name: /Not needed/u }).click();

  await expect(gone).toContainText(/Line changed.*Not needed/su);
  await expect(listed.getByRole("button", { name: /Rename this/u })).toContainText("On the file");
});

test("a thread made on a commit someone else has pushed over since is found, once that's fetched, which git shows nothing of", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const nested = join(".git", "sub-source");
  const source = join(repository, nested);

  nestRepository(repository, nested);
  submodule(repository, ["add", "--quiet", source, "sub"]);
  runGit(repository, ["config", "fetch.recurseSubmodules", "true"]);

  const { pull } = await discussPull(repository, pullRequest);

  // Has none of Paseo's own fetches, which go over ssh, and which git shows, reach GitHub.
  runGit(repository, ["config", "core.sshCommand", "false"]);
  await openDiscussed(page, app, pull);

  const before = shownOf(repository);
  const fetched = lastFetched(repository);
  const moved = commit(source, "Move the submodule");

  const over = pull.push((clone) => {
    runGit(clone, ["update-index", "--cacheinfo", `160000,${moved},sub`]);
    writeFile(clone, "a.txt", `first\n${lines([5, 20])}`);
  });

  await pull.review({
    author: "linus",
    threads: [{ path: "a.txt", line: 37, body: "Not needed any more" }],
  });

  pull.push((clone) => {
    runGit(clone, ["config", "remote.origin.push", "+HEAD:refs/heads/fix-login"]);
    runGit(clone, ["reset", "--quiet", "--hard", "HEAD~1"]);
    writeFile(clone, "a.txt", lines([5, 20, 36]));
  });
  await page.reload();

  await expectDown(line(page, "line 36"), threadOf(page, "linus"));
  await expect(threadOf(page, "linus")).toContainText("Changed on GitHub, not here yet");
  expect(gitLines(repository, ["cat-file", "-t", over])).toStrictEqual(["commit"]);
  expect(shownOf(repository)).toStrictEqual(before);
  // Paseo's own fetches empty it as they fail.
  expect(fetched).toContain(lastFetched(repository));
});

test("threads follow their lines as those move, with what's committed and what isn't, though others say the same", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const { pull } = await discussPull(repository, pullRequest);

  await openDiscussed(page, app, pull);

  commitFile(repository, "a.txt", `changed 5\nline 12\n${lines([5, 20])}`);
  writeFile(repository, "a.txt", `line 5\nchanged 5\nline 12\n${lines([5, 20])}`);

  await expectDown(
    line(page, "line 5"),
    threadSaying(page, "grace", "Keep this one"),
    line(page, "changed 5").nth(1),
    threadSaying(page, "bob", "Why this?"),
    line(page, "line 6"),
  );

  await uncommittedRow(page).click();
  await showTab(page, "Files");
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expectDown(
    line(page, "line 1"),
    line(page, "changed 5").nth(1),
    threadSaying(page, "bob", "Why this?"),
    line(page, "line 12").nth(1),
    threadSaying(page, "grace", "Change this too"),
  );
  await expect(threadSaying(page, "grace", "Keep this one")).toHaveCount(0);
});
