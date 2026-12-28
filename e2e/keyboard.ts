import type { Locator, Page } from "@playwright/test";

import { commitAll, runGit, writeFile } from "../test/repository";

export function status(repository: string): string {
  return runGit(repository, ["status", "--porcelain", "--untracked-files=all"]);
}

// Stops the page's time, which page.clock.install has follow the machine's until then, a little
// ahead of now, as it goes on until it stops. A key held down presses itself again sooner than what
// it passes opens, and the test's presses, each a round trip to the page, needn't be.
export async function stopTime(page: Page): Promise<void> {
  await page.clock.pauseAt(Date.now() + 5000);
}

export function staged(repository: string): string {
  return runGit(repository, ["diff", "--cached"]);
}

function numbered(name: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => `${name} ${index + 1}`);
}

// Commits `a.txt` as lines 1 to 9, then changes its first and last line, which makes two hunks.
export function changeTwoHunks(repository: string): void {
  writeFile(repository, "a.txt", "1\n2\n3\n4\n5\n6\n7\n8\n9\n");
  commitAll(repository);
  writeFile(repository, "a.txt", "first\n2\n3\n4\n5\n6\n7\n8\nlast\n");
}

// Commits `a.txt` as 100 lines, then adds 40 after line 10 and 40 after line 60, which makes two
// hunks taller than the view. The second's lines start at line 58.
export function changeTwoTallHunks(repository: string): void {
  const lines = numbered("line", 100);

  writeFile(repository, "a.txt", `${lines.join("\n")}\n`);
  commitAll(repository);
  writeFile(
    repository,
    "a.txt",
    `${[
      ...lines.slice(0, 10),
      ...numbered("first", 40),
      ...lines.slice(10, 60),
      ...numbered("second", 40),
      ...lines.slice(60),
    ].join("\n")}\n`,
  );
}

// Commits `a.txt` as 100 lines, then adds 8 after line 10, changes line 30, and adds 40 after line 60,
// which makes three hunks, the last taller than the view.
export function changeThreeHunks(repository: string): void {
  const lines = numbered("line", 100);

  writeFile(repository, "a.txt", `${lines.join("\n")}\n`);
  commitAll(repository);
  writeFile(
    repository,
    "a.txt",
    `${[
      ...lines.slice(0, 10),
      ...numbered("first", 8),
      ...lines.slice(10, 29),
      "second",
      ...lines.slice(30, 60),
      ...numbered("third", 40),
      ...lines.slice(60),
    ].join("\n")}\n`,
  );
}

// Writes the file as lines from "<name> 1" to "<name> 60", which makes a diff taller than the view.
export function writeLong(repository: string, path: string, name: string): void {
  writeFile(repository, path, `${numbered(name, 60).join("\n")}\n`);
}

// The bar of the file's hunk, from the first, 1.
export function hunkBar(page: Page, path: string, hunk = 1): Locator {
  return page.getByRole("group", { name: `Hunk ${hunk} of ${path}`, exact: true });
}

// The bar of the file's mode change.
export function modeBar(page: Page, path: string): Locator {
  return page.getByRole("group", { name: `Mode change of ${path}`, exact: true });
}

// A file's bar, by its status and path, as "MODIFIED a.txt", which focus moves to.
export function fileBar(page: Page, name: string): Locator {
  return page.getByRole("group", { name });
}

// A group's heading in the sidebar, by its title and count, as "MODIFIED FILES (2)".
export function heading(page: Page, name: string): Locator {
  return page.getByRole("button", { name, exact: true });
}

// A group's heading in the sidebar, by its title, whatever its count, which the sidebar has only
// while it lists the group.
export function headingOf(page: Page, title: string): Locator {
  return page.getByRole("button", { name: new RegExp(`^${title} \\(`, "u") });
}

// Reads the text the page's selection has, each time it's called, each line of it trimmed, as the
// lines it selects say.
export function selectionOf(page: Page): () => Promise<string[]> {
  return async () =>
    String(await page.evaluate("String(getSelection())"))
      .split("\n")
      .map((part) => part.trim())
      .filter((part) => part !== "");
}

// The strip along the bottom of the panel, of the keys that work where focus is.
export function strip(page: Page): Locator {
  return page.getByRole("note", { name: "Keys", exact: true });
}

// A hint in the strip, by its keys, as a Mac writes them or as other computers do, and what they do.
export function hint(page: Page, keys: string, does: string): Locator {
  return strip(page).getByText(new RegExp(`^(?:${keys}) ${does}$`, "u"));
}
