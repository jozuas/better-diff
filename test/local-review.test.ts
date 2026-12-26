import * as fc from "fast-check";
import { expect, test } from "vitest";

import { versionsOf } from "../client/anchors";
import { readDiff } from "../server/diff";
import { readLocalFiles } from "../server/local-files";
import { squeezed } from "./comments";
import { inRepository, timeout } from "./repository";
import { diffAlgorithm, file, setUp } from "./staging";

test(
  "a file's lines that comments are posted from are those the view that shows them places them in, in HEAD and in the worktree",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        file,
        diffAlgorithm,
        fc.boolean(),
        async ({ path, versions }, algorithm, hideWhitespace) => {
          await inRepository(async (repository) => {
            setUp(repository, [{ path, versions }], algorithm);

            const asked = { directory: repository, path, hideWhitespace, entire: true };

            const shown = versionsOf(
              await readDiff({ ...asked, side: "unstaged" }),
              await readDiff({ ...asked, side: "staged" }),
            );

            const local = await readLocalFiles(repository, [path], hideWhitespace);
            const lines = local?.files[0]?.lines;

            expect({
              head: lines?.head?.map(squeezed),
              worktree: lines?.worktree?.map(squeezed),
            }).toStrictEqual(shown);
          });
        },
      ),
    );
  },
  timeout,
);
