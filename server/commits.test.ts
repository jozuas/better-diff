import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commitRpc, commitsRpc, distanceRpc, resolveRpc } from "../shared/comparison";
import { branchAt, commit, hashOf, signedCommit } from "../test/commits";
import { inRepository, runGit, timeout, writeFile } from "../test/repository";
import { listCommits, mergeBaseOf, readCommit, readDistance, resolveCommit } from "./commits";

async function list(input: Parameters<typeof listCommits>[0]): ReturnType<typeof listCommits> {
  const listed = await listCommits(commitsRpc.input.parse(input));

  return commitsRpc.output.parse(listed);
}

async function read(input: Parameters<typeof readCommit>[0]): ReturnType<typeof readCommit> {
  const found = await readCommit(commitRpc.input.parse(input));

  return commitRpc.output.parse(found);
}

async function resolve(directory: string, text: string): ReturnType<typeof resolveCommit> {
  const found = await resolveCommit(resolveRpc.input.parse({ directory, text }));

  return resolveRpc.output.parse(found);
}

// What `git rev-list` lists, the newest first.
function revList(repository: string, args: readonly string[]): string[] {
  return runGit(repository, ["rev-list", ...args])
    .split("\n")
    .slice(0, -1);
}

// A subject as git keeps one: a line without whitespace at its ends, with what a message's
// encoding, a format's placeholders and a shell would break on.
const subject = fc
  .string({
    unit: fc.constantFrom("a", "B", " ", "\t", "%", "é", "中", "😀", '"', "-"),
    maxLength: 12,
  })
  .map((text) => text.trim());

// A history of a base branch and a branch that left it, each with commits of its own since.
const history = fc.record({
  shared: fc.array(subject, { minLength: 1, maxLength: 3 }),
  base: fc.array(subject, { maxLength: 3 }),
  head: fc.array(subject, { maxLength: 4 }),
  limit: fc.integer({ min: 1, max: 5 }),
});

// Commits each subject in turn, each a second after the one before, so git lists them in order.
function commitEach(repository: string, subjects: readonly string[], from: number): void {
  for (const [index, text] of subjects.entries()) {
    commit(repository, text, { committed: from + index });
  }
}

test(
  "lists the commits git log lists, the newest first, and says whether there are more",
  async () => {
    await fc.assert(
      fc.asyncProperty(history, async ({ shared, base, head, limit }) => {
        await inRepository(async (repository) => {
          commitEach(repository, shared, 1000);
          branchAt(repository, "base");
          commitEach(repository, base, 2000);
          branchAt(repository, "head", "HEAD~0");
          runGit(repository, ["reset", "--quiet", "--hard", `HEAD~${base.length}`]);
          commitEach(repository, head, 3000);

          const to = hashOf(repository, "head");
          const not = hashOf(repository, "base");

          const ahead = await list({ directory: repository, to, not, limit });
          const all = await list({ directory: repository, to, not: null, limit });

          expect(ahead.commits.map(({ hash }) => hash)).toStrictEqual(
            revList(repository, [`--max-count=${limit}`, `${not}..${to}`]),
          );
          expect(ahead.commits.map((listed) => listed.subject)).toStrictEqual(
            head.toReversed().slice(0, limit),
          );
          expect(ahead.more).toBe(head.length > limit);
          expect(all.commits.map(({ hash }) => hash)).toStrictEqual(
            revList(repository, [`--max-count=${limit}`, to]),
          );
          expect(all.more).toBe(shared.length + head.length > limit);
        });
      }),
      { numRuns: 30 },
    );
  },
  timeout,
);

test("lists each commit with its subject, author, short hash and when it was committed", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, ".mailmap", "Proper Name <test@example.com>\n");
    runGit(repository, ["config", "core.abbrev", "9"]);

    const hash = commit(repository, "A subject\n\nand a body\n", {
      committed: 1_700_000_000,
      author: "Somebody",
    });

    await expect(
      list({ directory: repository, to: hash, not: null, limit: 10 }),
    ).resolves.toStrictEqual({
      commits: [
        {
          hash,
          short: hash.slice(0, 9),
          subject: "A subject",
          author: "Proper Name",
          committed: 1_700_000_000,
        },
      ],
      more: false,
    });
  });
});

test("lists a signed commit without what checking its signature prints", async () => {
  await inRepository(async (repository) => {
    const signed = signedCommit(repository, "Signed");

    runGit(repository, ["config", "gpg.format", "ssh"]);
    runGit(repository, ["config", "log.showSignature", "true"]);

    // What git log prints before the commit, without the option that leaves it out.
    expect(runGit(repository, ["log", "--format=%s"])).toBe("No signature\nSigned\n");
    await expect(
      list({ directory: repository, to: signed, not: null, limit: 5 }),
    ).resolves.toMatchObject({
      commits: [{ hash: signed, subject: "Signed" }],
    });
  });
});

test.each([
  ["another encoding", "i18n.logOutputEncoding", "ISO-8859-1"],
  ["dates shown another way", "log.date", "relative"],
  ["another format", "format.pretty", "oneline"],
])(
  "lists commits as git does by default, though the user's config asks for %s",
  async (_, key, value) => {
    await inRepository(async (repository) => {
      const first = commit(repository, "é first");
      const second = commit(repository, "中 second");

      runGit(repository, ["config", key, value]);

      const { commits } = await list({ directory: repository, to: second, not: null, limit: 5 });

      expect(commits.map(({ hash, subject: text }) => [hash, text])).toStrictEqual([
        [second, "中 second"],
        [first, "é first"],
      ]);
    });
  },
);

test("reads a commit's whole message, without the newlines it ends with, and its first parent", async () => {
  await inRepository(async (repository) => {
    const root = commit(repository, "Root");

    branchAt(repository, "side");

    const side = commit(repository, "Side");

    runGit(repository, ["checkout", "--quiet", "-"]);

    const main = commit(repository, "  Subject\n\nA body\n\n  with two paragraphs\n\n");

    runGit(repository, ["merge", "--quiet", "--no-ff", "--message", "Merge", "side"]);

    const merge = hashOf(repository, "HEAD");

    await expect(
      read({ directory: repository, hash: main, to: merge, not: null }),
    ).resolves.toStrictEqual({
      commit: {
        hash: main,
        short: runGit(repository, ["rev-parse", "--short", main]).trim(),
        subject: "  Subject",
        author: "Test",
        committed: 946_684_800,
        message: "  Subject\n\nA body\n\n  with two paragraphs",
        parent: root,
      },
    });
    await expect(
      read({ directory: repository, hash: merge, to: merge, not: null }),
    ).resolves.toMatchObject({
      commit: { parent: main, message: "Merge" },
    });
    await expect(
      read({ directory: repository, hash: root, to: merge, not: null }),
    ).resolves.toMatchObject({
      commit: { parent: null },
    });
    await expect(
      read({ directory: repository, hash: side, to: merge, not: main }),
    ).resolves.toMatchObject({
      commit: { hash: side, parent: root },
    });
  });
});

test("reads no commit its range hasn't, or the repository hasn't", async () => {
  await inRepository(async (repository) => {
    const shared = commit(repository, "Shared");

    branchAt(repository, "base");

    const base = commit(repository, "Base");

    branchAt(repository, "head", shared);

    const head = commit(repository, "Head");
    const directory = repository;

    await expect(read({ directory, hash: head, to: head, not: base })).resolves.toMatchObject({
      commit: { hash: head },
    });
    // One the other has too.
    await expect(read({ directory, hash: shared, to: head, not: base })).resolves.toStrictEqual({
      commit: null,
    });
    await expect(read({ directory, hash: shared, to: head, not: null })).resolves.toMatchObject({
      commit: { hash: shared },
    });
    // One the range's end doesn't reach.
    await expect(read({ directory, hash: base, to: head, not: null })).resolves.toStrictEqual({
      commit: null,
    });
    await expect(
      read({ directory, hash: "0".repeat(head.length), to: head, not: null }),
    ).resolves.toStrictEqual({ commit: null });
  });
});

// A repository with two commits, the first tagged, and under a name git would read as an option.
function withTwoCommits(repository: string) {
  writeFile(repository, "file", "f\n");

  const first = commit(repository, "First");
  const second = commit(repository, "Second");

  runGit(repository, ["tag", "--annotate", "--message", "Tagged", "v1", first]);
  runGit(repository, ["update-ref", "refs/tags/-dashed", first]);

  return { first, second };
}

test.each([
  ["HEAD", "second"],
  ["HEAD~1", "first"],
  ["v1", "first"],
  ["-dashed", "first"],
] as const)(
  "resolves %j to the commit it names, as git rev-parse reads it",
  async (text, named) => {
    await inRepository(async (repository) => {
      const commits = withTwoCommits(repository);

      await expect(resolve(repository, text)).resolves.toMatchObject({
        commit: { hash: commits[named] },
      });
    });
  },
);

test("resolves a hash, or the start of one, to its commit, as a row shows it", async () => {
  await inRepository(async (repository) => {
    const { first } = withTwoCommits(repository);

    const found = {
      commit: {
        hash: first,
        short: runGit(repository, ["rev-parse", "--short", first]).trim(),
        subject: "First",
        author: "Test",
        committed: 946_684_800,
      },
    };

    await expect(resolve(repository, first)).resolves.toStrictEqual(found);
    await expect(resolve(repository, first.slice(0, 8))).resolves.toStrictEqual(found);
  });
});

test.each(["", "nothing", "--all", "HEAD~1..HEAD", "HEAD^{tree}", "HEAD:file", "-n1", "HEAD HEAD"])(
  "resolves no commit from %j, which names none",
  async (text) => {
    await inRepository(async (repository) => {
      withTwoCommits(repository);

      await expect(resolve(repository, text)).resolves.toStrictEqual({ commit: null });
    });
  },
);

test(
  "counts the commits each of two has that the other hasn't, as git rev-list does",
  async () => {
    await fc.assert(
      fc.asyncProperty(history, async ({ shared, base, head }) => {
        await inRepository(async (repository) => {
          commitEach(repository, shared, 1000);
          branchAt(repository, "base");
          commitEach(repository, base, 2000);
          branchAt(repository, "head", `HEAD~${base.length}`);
          commitEach(repository, head, 3000);

          const of = hashOf(repository, "head");
          const from = hashOf(repository, "base");

          const distance = await readDistance(
            distanceRpc.input.parse({ directory: repository, of, from }),
          );

          expect(distanceRpc.output.parse(distance)).toStrictEqual({
            ahead: head.length,
            behind: base.length,
          });
          await expect(mergeBaseOf(repository, from, of)).resolves.toBe(
            runGit(repository, ["merge-base", from, of]).trim(),
          );
        });
      }),
      { numRuns: 20 },
    );
  },
  timeout,
);

test("finds no merge base of commits without common history", async () => {
  await inRepository(async (repository) => {
    const one = commit(repository, "One");

    runGit(repository, ["checkout", "--quiet", "--orphan", "other"]);

    const other = commit(repository, "Other");

    await expect(mergeBaseOf(repository, one, other)).resolves.toBeNull();
    await expect(
      readDistance({ directory: repository, of: one, from: other }),
    ).resolves.toStrictEqual({ ahead: 1, behind: 1 });
  });
});

test("lists the commits of a branch other than the one checked out", async () => {
  await inRepository(async (repository) => {
    const first = commit(repository, "First");

    branchAt(repository, "other");

    const second = commit(repository, "Second");

    runGit(repository, ["checkout", "--quiet", "--detach", first]);

    await expect(
      list({ directory: repository, to: second, not: null, limit: 5 }),
    ).resolves.toMatchObject({
      commits: [{ hash: second }, { hash: first }],
      more: false,
    });
  });
});
