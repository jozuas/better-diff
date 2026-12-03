import { isAbsolute, join, relative, sep } from "node:path";

import * as fc from "fast-check";
import { expect, test } from "vitest";

import { filePath } from "../test/file-names";
import { inDirectory, inRepository, runGit, writeFile } from "../test/repository";
import { askedOnce, emptyTree, isIn } from "./repository";

// The root, or a path under it, whose names can start as another's do.
const absolutePath = fc
  .array(fc.oneof(fc.constantFrom("a", "ab"), filePath), { maxLength: 3 })
  .map((names) => join(sep, ...names));

// Whether `relative` finds a way from the directory down to the path.
function isBelow(path: string, directory: string): boolean {
  const way = relative(directory, path);

  return way !== "" && !way.startsWith("..") && !isAbsolute(way);
}

test("a path is in a directory, the root among them, where it's under it, and isn't it, as `relative` says", () => {
  fc.assert(
    fc.property(absolutePath, absolutePath, (path, directory) => {
      expect(isIn(path, directory)).toBe(isBelow(path, directory));
    }),
    {
      examples: [
        [join(sep, "app"), sep],
        [sep, sep],
        [join(sep, "ab"), join(sep, "a")],
      ],
    },
  );
});

// What's asked of each directory once, answering with the directory and how many it had been asked
// of by then, or failing while it's told to.
function counted() {
  const asked: string[] = [];
  let fails = false;

  const answers = askedOnce(async (directory) => {
    const count = asked.push(directory);

    await Promise.resolve();

    if (fails) {
      throw new Error(`Can't answer for ${directory}.`);
    }

    return `${directory} ${count}`;
  });

  return {
    ...answers,
    asked,
    fail: (failing: boolean) => {
      fails = failing;
    },
  };
}

test("each directory is asked of once, for those that ask at once and those that ask after, and each has its own answer", async () => {
  const { of, asked } = counted();

  await expect(Promise.all([of("a"), of("a"), of("b")])).resolves.toStrictEqual([
    "a 1",
    "a 1",
    "b 2",
  ]);
  await expect(of("a")).resolves.toBe("a 1");
  expect(asked).toStrictEqual(["a", "b"]);
});

test("an answer that failed fails for those that asked for it, and is asked for again by those that ask after", async () => {
  const { of, asked, fail } = counted();

  fail(true);

  await expect(Promise.all([of("a"), of("a")])).rejects.toThrow("Can't answer for a.");

  fail(false);

  await expect(of("a")).resolves.toBe("a 2");
  expect(asked).toStrictEqual(["a", "a"]);
});

test("an answer forgotten is asked for again, and the other directories' aren't", async () => {
  const { of, forget, asked } = counted();

  await of("a");
  await of("b");
  forget("a");

  await expect(of("a")).resolves.toBe("a 3");
  await expect(of("b")).resolves.toBe("b 2");
  expect(asked).toStrictEqual(["a", "b", "a"]);
});

test("asks git for a directory's empty tree once, by the hash algorithm of its repository", async () => {
  await inDirectory(async (elsewhere) => {
    await inRepository(async (repository) => {
      runGit(repository, ["init", "--quiet", "--separate-git-dir", join(elsewhere, "a")]);

      const first = await emptyTree(repository);

      expect(first).toBe(runGit(repository, ["hash-object", "-t", "tree", "--stdin"]).trim());

      runGit(elsewhere, ["init", "--quiet", "--object-format=sha256", "b"]);
      writeFile(repository, ".git", `gitdir: ${join(elsewhere, "b", ".git")}\n`);

      expect(runGit(repository, ["hash-object", "-t", "tree", "--stdin"]).trim()).not.toBe(first);
      await expect(emptyTree(repository)).resolves.toBe(first);
    });
  });
});
