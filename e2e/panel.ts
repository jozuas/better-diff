import type { Locator, Page } from "@playwright/test";
import { z } from "zod";

// A group's files' rows in the sidebar, by the group's heading.
export function group(page: Page, heading: string): Locator {
  return page.getByRole("list", { name: heading }).getByRole("listitem");
}

// A file's row in the sidebar, with its actions.
export function row(page: Page, heading: string, path: string): Locator {
  return group(page, heading).filter({
    has: page.getByRole("button", { name: path, exact: true }),
  });
}

// What the rows of the files at the paths say, with the marks that have folders read from left to right,
// though they're cut short at their start.
export function rowsOf(...paths: readonly string[]): string[] {
  return paths.map((path) => path.replace(/^.*\//su, "\u200E$&\u200E"));
}

export async function openFile(page: Page, heading: string, path: string): Promise<void> {
  await row(page, heading, path).getByRole("button", { name: path, exact: true }).click();
}

export function line(page: Page, text: string): Locator {
  return page.getByText(text, { exact: true });
}

export function button(page: Page, name: string): Locator {
  return page.getByRole("button", { name, exact: true });
}

// The bar over selected lines, with their actions.
export function selectionBar(page: Page): Locator {
  return page.getByRole("toolbar", { name: "Selection", exact: true });
}

// An element on the page, which the tests typecheck without the DOM library to describe.
interface Scrollable {
  scrollIntoView: (options: { block: "start" }) => void;
}

// Scrolls the line's view to show the line at its top.
export async function scrollToTop(page: Page, text: string): Promise<void> {
  await line(page, text)
    .first()
    .evaluate((shown: Scrollable) => {
      shown.scrollIntoView({ block: "start" });
    });
}

// Drags across the lines' text, from the start of the first to the end of the last, as selecting
// them does.
export async function selectLines(page: Page, first: string, last = first): Promise<void> {
  const from = await line(page, first).boundingBox();
  const to = await line(page, last).boundingBox();

  if (from === null || to === null) {
    throw new Error(`The lines ${first} and ${last} aren't shown.`);
  }

  await page.mouse.move(from.x + 1, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width - 1, to.y + to.height / 2, { steps: 5 });
  await page.mouse.up();
}

// Drags from the start of the first line's text to the start of the next's, as selecting whole
// lines from their left edge does.
export async function selectUpTo(page: Page, first: string, next: string): Promise<void> {
  const from = await line(page, first).boundingBox();
  const to = await line(page, next).boundingBox();

  if (from === null || to === null) {
    throw new Error(`The lines ${first} and ${next} aren't shown.`);
  }

  await page.mouse.move(from.x + 1, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 1, to.y + to.height / 2, { steps: 5 });
  await page.mouse.up();
}

// Where the element is on the page.
export async function box(
  locator: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> {
  const shown = await locator.boundingBox();

  if (shown === null) {
    throw new Error(`${locator.toString()} isn't shown.`);
  }

  return shown;
}

// Drags from the point, `dx` across the page.
export async function dragFrom(page: Page, x: number, y: number, dx: number): Promise<void> {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 5 });
  await page.mouse.up();
}

// Drags the element from its middle, `dx` across the page.
export async function dragBy(page: Page, locator: Locator, dx: number): Promise<void> {
  const { x, y, width, height } = await box(locator);

  await dragFrom(page, x + width / 2, y + height / 2, dx);
}

// Reads what the page's clipboard holds, each time it's called. A string, since the tests
// typecheck without the DOM library.
export function clipboardOf(page: Page): () => Promise<string> {
  return async () => z.string().parse(await page.evaluate("navigator.clipboard.readText()"));
}

// From now on, watches whether the line leaves the page, as the diff rendered again without it
// takes it, if only until the next render. What's returned says whether it has. A boolean, since
// the tests typecheck without the DOM library.
export async function watchLine(page: Page, text: string): Promise<() => Promise<boolean>> {
  const shown = await page.evaluate(`(() => {
    const shown = () => [...document.querySelectorAll("*")].some(
      (element) => element.childElementCount === 0 && element.textContent === ${JSON.stringify(text)},
    );

    window.lineLeft = false;
    new MutationObserver(() => {
      window.lineLeft ||= !shown();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });

    return shown();
  })()`);

  if (shown !== true) {
    throw new Error(`The line ${text} isn't shown.`);
  }

  return async () => z.boolean().parse(await page.evaluate("window.lineLeft"));
}

export function findInput(page: Page): Locator {
  return page.getByRole("textbox", { name: "Find in diff", exact: true });
}

// The pieces of the diff's lines the find bar highlights as matching the text, which no other
// element has as all of its text.
export function found(page: Page, text: string): Locator {
  return page.getByText(text, { exact: true });
}

// Clicks the line, which moves focus into the panel, and opens the find bar from there.
export async function openFind(page: Page, at: string): Promise<void> {
  await line(page, at).click();
  await page.keyboard.press("ControlOrMeta+f");
}
