import { z } from "zod";

import { review } from "../shared/review";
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

const kept = z.object({
  [reviewKey]: z.object({ review, taken: z.array(z.tuple([z.string(), z.int()])) }),
});

test("comments another copy of Better Diff on the host kept on the workspace stay as more are made here", async ({
  app,
  page,
  repository,
  workspace,
}) => {
  changeA(repository);

  const setMetadata = await metadataSetter(page, workspace);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");

  await expect(async () => {
    expect(await setMetadata({})).toMatchObject({
      [reviewKey]: { review: { comments: [{ body: "Why uppercase?" }] } },
    });
  }).toPass();

  const { [reviewKey]: now } = kept.parse(await setMetadata({}));

  await setMetadata({
    [reviewKey]: {
      review: {
        ...now.review,
        comments: [
          ...now.review.comments,
          { path: "a.txt", side: "new", line: 5, id: 1000, body: "Is this needed?" },
        ],
      },
      taken: [...now.taken, ["another copy", 1]],
    },
  });

  await expect(pending(page, "Is this needed?")).toBeVisible();

  await comment(page, "charlie", "Rename this.");

  await expect(async () => {
    const { [reviewKey]: after } = kept.parse(await setMetadata({}));

    expect(after.review.comments.map(({ body }) => body).toSorted()).toStrictEqual([
      "Is this needed?",
      "Rename this.",
      "Why uppercase?",
    ]);
  }).toPass();
  await expect(pending(page, "Is this needed?")).toBeVisible();
});
