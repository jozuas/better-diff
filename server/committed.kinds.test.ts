import { expect, test } from "vitest";

import { commit, hashOf } from "../test/commits";
import { listFiles, plainFile, readFileDiff, readFileDiffs } from "../test/committed";
import { inRepository, makeExecutable, runGit, writeFile, writeSymlink } from "../test/repository";
import { withSubmodule } from "../test/submodules";

test("shows a committed mode change, symlink and binary file as uncommitted ones show", async () => {
  await inRepository(async (repository) => {
    const directory = repository;

    writeFile(repository, "script", "echo\n");
    writeFile(repository, "binary", Buffer.from([0, 1, 2]));

    const from = commit(repository);

    makeExecutable(repository, "script");
    writeFile(repository, "binary", Buffer.from([0, 1, 3]));
    writeSymlink(repository, "link", "script");

    const to = commit(repository);

    await expect(
      readFileDiff({ directory, from, to, file: plainFile("script") }),
    ).resolves.toMatchObject({ kind: "mode", mode: { old: "100644", new: "100755" } });
    await expect(
      readFileDiff({ directory, from, to, file: plainFile("binary") }),
    ).resolves.toMatchObject({ kind: "binary", hunks: [] });
    await expect(
      readFileDiff({ directory, from, to, file: plainFile("link") }),
    ).resolves.toMatchObject({ kind: "symlink", hunks: [] });
  });
});

test.each(["made", "package-lock.json"])(
  "collapses the committed diff of %s, which the worktree's attributes say is generated",
  async (path) => {
    await inRepository(async (repository) => {
      const directory = repository;

      writeFile(repository, path, "a\n");

      const from = commit(repository);

      writeFile(repository, path, "b\n");

      const to = commit(repository);

      // Only the worktree has the attribute: neither commit does.
      writeFile(repository, ".gitattributes", "made linguist-generated\n");

      const collapsed = { collapsed: "generated", hunks: [], added: 1, removed: 1 };
      const file = plainFile(path);

      await expect(readFileDiff({ directory, from, to, file })).resolves.toMatchObject(collapsed);
      await expect(readFileDiffs({ directory, from, to, files: [file] })).resolves.toMatchObject({
        files: [{ path, ...collapsed }],
      });

      const expanded = await readFileDiff({ directory, from, to, file, expand: true });

      expect(expanded.collapsed).toBeUndefined();
      expect(expanded.hunks).toHaveLength(1);
    });
  },
);

test("shows a committed submodule's change of commit as a submodule's", async () => {
  await withSubmodule(async (repository) => {
    const directory = repository;
    const from = hashOf(repository, "HEAD");

    writeFile(repository, "sub/d/s", "changed\n");
    runGit(`${repository}/sub`, ["commit", "--quiet", "--all", "--message", "Change"]);
    writeFile(repository, "file", "f\n");

    const to = commit(repository);
    const found = await listFiles(repository, from, to);
    const sub = { path: "sub", renamedFrom: null, submodule: true };

    expect(found).toStrictEqual([plainFile("file"), sub]);
    await expect(readFileDiff({ directory, from, to, file: sub })).resolves.toMatchObject({
      kind: "submodule",
      hunks: [],
      added: 0,
      removed: 0,
    });
    await expect(readFileDiffs({ directory, from, to, files: found })).resolves.toMatchObject({
      files: [
        { path: "file", kind: "text" },
        { path: "sub", kind: "submodule", hunks: [] },
      ],
    });
  });
});
