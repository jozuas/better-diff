import { branchOff, commitFile, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { button, clipboardOf } from "./panel";
import { answerPullRequest } from "./pull-request";

const command = "gh auth login --hostname github.com";

test("Commits says how to see the pull request of a branch pushed to GitHub while gh is signed out, with the command to copy, until that's taken away, for good", async ({
  app,
  context,
  page,
  repository,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  branchOff(repository);
  commitFile(repository, "a.txt", "changed a\n");
  await answerPullRequest(page, {
    read: true,
    pullRequest: null,
    unasked: { kind: "signedOut", host: "github.com" },
  });
  await app.openPanel();
  await showTab(page, "Commits");

  await expect(
    page.getByText(/^Sign in to gh .* to see this branch's pull request/u),
  ).toBeVisible();
  await expect(page.getByText(command, { exact: true })).toBeVisible();

  await button(page, "Copy command").click();

  await expect.poll(clipboardOf(page)).toBe(command);

  await button(page, "Don't show again").click();

  await expect(page.getByText(command, { exact: true })).toHaveCount(0);

  await page.reload();
  await showTab(page, "Commits");

  await expect(page.getByRole("button", { name: /^COMMITS \(1\)/u })).toBeVisible();
  await expect(page.getByText(command, { exact: true })).toHaveCount(0);
});
