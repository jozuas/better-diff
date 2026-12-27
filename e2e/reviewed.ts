import type { Locator, Page } from "@playwright/test";

import { fileBar } from "./keyboard";
import { row } from "./panel";

// The checkbox that marks a file as reviewed, in its bar, named by the file's status and path.
export function reviewedBox(page: Page, bar: string): Locator {
  return fileBar(page, bar).getByRole("checkbox", { name: "Reviewed", exact: true });
}

// The check in the row of a file marked as reviewed, in the group the heading names.
export function reviewedCheck(page: Page, heading: string, path: string): Locator {
  return row(page, heading, path).getByRole("img", { name: "Reviewed", exact: true });
}

// The hollow dot in its place, once the file has changed since.
export function lapsedDot(page: Page, heading: string, path: string): Locator {
  return row(page, heading, path).getByRole("img", {
    name: "Changed since you reviewed it",
    exact: true,
  });
}
