import { expect, test } from "vitest";

import { commentOn, withPending } from "../test/pending-review";
import { timeout } from "../test/repository";

const line = { side: "new", line: 5 } as const;

test(
  "a message for another pull request isn't posted to this one, and stays as the rest of the review is",
  async () => {
    await withPending(async ({ keep, postAll, posted, pending }) => {
      keep({ comments: [commentOn(line)], message: "Hm", messageTo: 12 });

      await expect(postAll()).resolves.toMatchObject({ kind: "stopped", why: "changed" });
      expect(posted()).toStrictEqual([]);
      await expect(postAll({ message: "" })).resolves.toMatchObject({
        kind: "posted",
        comments: 1,
      });
      expect(posted()).toMatchObject([{ body: "", comments: [{ body: "Why?" }] }]);
      expect(pending()).toStrictEqual({ comments: [], replies: [], message: "Hm" });
    });
  },
  timeout,
);

test.each([1, "agent"] as const)(
  "a message for %s is posted to pull request 1 with the review, and one that's emptied meanwhile isn't",
  async (messageTo) => {
    await withPending(async ({ keep, postAll, posted, pending }) => {
      keep({ message: "Hm", messageTo });

      await expect(postAll({ message: "" })).resolves.toMatchObject({ why: "changed" });
      await expect(postAll()).resolves.toMatchObject({ kind: "posted" });
      expect(posted()).toMatchObject([{ body: "Hm" }]);
      expect(pending().message).toBe("");
    });
  },
  timeout,
);
