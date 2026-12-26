import { reviewKey, laterReview } from "../test/review-writes";
import { expect, test } from "./fixtures";
import { openFile } from "./panel";
import { changeA, comment, pending } from "./review";
import { metadataSetter } from "./workspace-metadata";

test("a review another version of Better Diff kept that this one can't read stays on the workspace as it is, though it's commented on, and a message says so, until one that can be read is kept", async ({
  app,
  page,
  repository,
  workspace,
}) => {
  changeA(repository);

  const setMetadata = await metadataSetter(page, workspace);

  await app.showWorkspace();
  await setMetadata({ [reviewKey]: laterReview });
  await app.openPanel();

  await expect(page.getByText(/which this one can't read/u)).toBeVisible();

  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");

  await expect(page.getByText(/The review isn't saved on the workspace yet/u)).toBeVisible();
  await expect(pending(page, "Why uppercase?")).toBeVisible();
  expect(await setMetadata({})).toMatchObject({ [reviewKey]: laterReview });

  await setMetadata({
    [reviewKey]: { review: { comments: [], message: "", marks: [] }, taken: [["later", 3]] },
  });

  await expect(async () => {
    expect(await setMetadata({})).toMatchObject({
      [reviewKey]: { review: { comments: [{ path: "a.txt", body: "Why uppercase?" }] } },
    });
  }).toPass();
  await expect(pending(page, "Why uppercase?")).toBeVisible();
});
