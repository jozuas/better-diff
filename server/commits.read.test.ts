import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commitRpc } from "../shared/comparison";
import { branchAt, commit, hashOf } from "../test/commits";
import { inRepository, runGit, timeout } from "../test/repository";
import { readCommit } from "./commits";

async function read(input: Parameters<typeof readCommit>[0]): ReturnType<typeof readCommit> {
  const found = await readCommit(commitRpc.input.parse(input));

  return commitRpc.output.parse(found);
}

function shortOf(repository: string, hash: string): string {
  return runGit(repository, ["rev-parse", "--short", hash]).trim();
}

// Commits the message as it is, without git's cleanup of it, and returns the commit's hash.
function commitVerbatim(repository: string, message: string): string {
  runGit(
    repository,
    ["commit", "--quiet", "--allow-empty", "--allow-empty-message", "--cleanup=verbatim", "-F-"],
    message,
  );

  return hashOf(repository, "HEAD");
}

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
        short: shortOf(repository, main),
        subject: "  Subject",
        author: "Test",
        authored: 946_684_800,
        committed: 946_684_800,
        message: "  Subject\n\nA body\n\n  with two paragraphs",
        trailers: "",
        parent: root,
        parents: [shortOf(repository, root)],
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

test("reads when a commit was written and when it was committed, and all its parents as git abbreviates them, the first first", async () => {
  await inRepository(async (repository) => {
    runGit(repository, ["config", "core.abbrev", "9"]);

    const root = commit(repository, "Root", { authored: 1_600_000_000, committed: 1_700_000_000 });

    branchAt(repository, "one");

    const one = commit(repository, "One");

    branchAt(repository, "two", root);

    const two = commit(repository, "Two");

    branchAt(repository, "trunk", root);

    const trunk = commit(repository, "Trunk");

    runGit(repository, ["merge", "--quiet", "--no-ff", "--message", "Merge", "one", "two"]);

    const merge = hashOf(repository, "HEAD");
    const directory = repository;

    await expect(read({ directory, hash: root, to: merge, not: null })).resolves.toMatchObject({
      commit: { authored: 1_600_000_000, committed: 1_700_000_000, parents: [] },
    });
    await expect(read({ directory, hash: trunk, to: merge, not: null })).resolves.toMatchObject({
      commit: { parents: [shortOf(repository, root)] },
    });
    await expect(read({ directory, hash: merge, to: merge, not: null })).resolves.toMatchObject({
      commit: {
        parent: trunk,
        parents: [trunk, one, two].map((hash) => hash.slice(0, 9)),
      },
    });
  });
});

// A line of a message that no trailer is, without the `:` that ends a trailer's key, with what a
// message's encoding and its line endings break on, and something more than whitespace.
const text = fc
  .string({
    unit: fc.constantFrom("a", "B", " ", "\t", "\r", "é", "中", "😀", "%", "("),
    minLength: 1,
    maxLength: 8,
  })
  .filter((line) => line.trim() !== "");

// A paragraph of a message's body: lines with no blank line between them.
const paragraph = fc.array(text, { minLength: 1, maxLength: 3 }).map((lines) => lines.join("\n"));

// A trailer, as `Co-Authored-By: Claude <noreply@anthropic.com>`: a key of letters, digits and
// dashes, a `:`, and a value, ending a line of `\r\n` or of `\n`.
const trailer = fc
  .tuple(
    fc.stringMatching(/^[A-Za-z][\dA-Za-z-]{0,8}$/u),
    fc
      .string({
        unit: fc.constantFrom("a", "B", " ", "\t", "é", "中", "😀", ":", "<", "@", "."),
        minLength: 1,
        maxLength: 8,
      })
      .filter((value) => value.trim() !== ""),
    fc.boolean(),
  )
  .map(([key, value, crlf]) => `${key}: ${value}${crlf ? "\r" : ""}`);

test(
  "reads the trailers git finds at the end of a commit's message, as the message has them",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        text,
        fc.array(paragraph, { maxLength: 2 }),
        fc.array(trailer, { maxLength: 3 }),
        fc.constantFrom("", "\n", "\n\n"),
        async (subject, body, trailers, end) => {
          await inRepository(async (repository) => {
            const block = trailers.join("\n");
            const paragraphs = [subject, ...body, block].filter((part) => part !== "");
            const message = `${paragraphs.join("\n\n")}${end}`;
            const hash = commitVerbatim(repository, message);

            await expect(
              read({ directory: repository, hash, to: hash, not: null }),
            ).resolves.toMatchObject({
              commit: { message: message.trimEnd(), trailers: block.trimEnd() },
            });
          });
        },
      ),
      { numRuns: 30 },
    );
  },
  timeout,
);

test("reads no trailers where git's block of them is followed by a comment, in a message kept as it was written", async () => {
  await inRepository(async (repository) => {
    const hash = commitVerbatim(repository, "Subject\n\nKey: value\n# A comment\n");

    expect(runGit(repository, ["log", "--format=%(trailers)"])).toBe("Key: value\n\n");
    await expect(read({ directory: repository, hash, to: hash, not: null })).resolves.toMatchObject(
      {
        commit: { message: "Subject\n\nKey: value\n# A comment", trailers: "" },
      },
    );
  });
});
