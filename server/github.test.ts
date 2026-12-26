import { expect, test } from "vitest";

import { viewerQuestion, withGitHub } from "../test/github";
import { dataOf } from "./github";

test("what needs an answer fails where none comes, and says why", async () => {
  await withGitHub(async () => {
    await expect(dataOf(viewerQuestion)).rejects.toThrow("GitHub gave no answer: signedOut");
  }, {});
});
