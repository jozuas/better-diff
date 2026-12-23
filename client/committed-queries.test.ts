import { keepPreviousData, QueryObserver } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";

import { committedOver, diffAt, queryClient, reading } from "../test/committed-reads";
import { selectedCommit } from "../test/compared";
import { committedQueries } from "./committed-queries";
import { refreshOf } from "./refresh";

const where = { directory: "/repository", hideWhitespace: true };
const between = { from: "aaaa", to: "bbbb" };
const renamed = { path: "new", renamedFrom: "old", submodule: false };
const plain = { path: "a.txt", renamedFrom: null, submodule: false };
const betweenKey = '{"from":"aaaa","to":"bbbb"}';

// The queries of the committed files given, whose diffs go between the two commits, and can be
// commented on or not, with the client that reads them and what's asked of the server.
function queriesOf(
  commentable: boolean,
  committed = committedOver(between, commentable, [renamed]),
) {
  const client = queryClient();
  const { read, asked } = reading(["failed"]);

  return { client, asked, queries: committedQueries(where, committed, client, read) };
}

test("a committed file's diff that can't be commented on is read between the commits, of the file as listed, as asked, without how the review numbers its lines", async () => {
  const { client, asked, queries } = queriesOf(false);

  await expect(
    client.fetchQuery(queries.committedQuery("new", true, false)),
  ).resolves.toStrictEqual(diffAt("diff 1"));
  expect(asked.diff).toStrictEqual([
    {
      directory: "/repository",
      ...between,
      file: renamed,
      expand: true,
      entire: false,
      hideWhitespace: true,
    },
  ]);
  expect(asked.numbering).toStrictEqual([]);
});

test("a committed file's diff that can't be commented on is of the directory's commits, and is read once, however long ago, by whatever asks for it or shows it", async () => {
  const { client, asked, queries } = queriesOf(false);
  const query = queries.committedQuery("new", false, true);

  expect(query.queryKey).toStrictEqual([
    "commits",
    "/repository",
    "committed diff",
    "new",
    false,
    true,
    true,
    betweenKey,
  ]);

  await client.fetchQuery(query);
  await client.fetchQuery(query);

  const stop = new QueryObserver(client, query).subscribe(() => {});

  await vi.waitFor(() => {
    expect(client.isFetching()).toBe(0);
  });

  expect(asked.diff).toHaveLength(1);

  stop();
});

test("a committed file's diff that can be commented on is read with how the review numbers the lines of the commit it goes to, and is of what's read of both the directory's commits and its changes", async () => {
  const { client, asked, queries } = queriesOf(true);
  const query = queries.committedQuery("new", true, false);

  expect(query.queryKey).toStrictEqual([
    "numbered",
    "/repository",
    "committed diff",
    "new",
    true,
    false,
    true,
    betweenKey,
  ]);
  await expect(client.fetchQuery(query)).resolves.toStrictEqual({
    ...diffAt("diff 1"),
    review: { path: "numbering 1", unstaged: [] },
  });
  expect(asked.diff).toStrictEqual([
    {
      directory: "/repository",
      ...between,
      file: renamed,
      expand: true,
      entire: false,
      hideWhitespace: true,
    },
  ]);
  expect(asked.numbering).toStrictEqual([
    { directory: "/repository", to: "bbbb", paths: ["new"], hideWhitespace: true },
  ]);
});

test("read again with the changes, a diff that can be commented on has its numbering read again, and the diff itself only once it's read again with the commits", async () => {
  const { client, asked, queries } = queriesOf(true);
  const shown = new QueryObserver(client, queries.committedQuery("new", false, false));
  const stop = shown.subscribe(() => {});

  await vi.waitFor(() => {
    expect(shown.getCurrentResult().data).toBeDefined();
  });
  await refreshOf(client, "/repository")();

  expect(shown.getCurrentResult().data).toStrictEqual({
    ...diffAt("diff 1"),
    review: { path: "numbering 2", unstaged: [] },
  });

  await refreshOf(client, "/repository", "commits")();

  expect(shown.getCurrentResult().data).toStrictEqual({
    ...diffAt("diff 2"),
    review: { path: "numbering 3", unstaged: [] },
  });
  expect([asked.diff.length, asked.numbering.length]).toStrictEqual([2, 3]);

  stop();
});

test("no committed file's diff is read while the diffs go between nothing", async () => {
  const { client, asked, queries } = queriesOf(true, committedOver(undefined, true));

  await expect(client.fetchQuery(queries.committedQuery("new", false, false))).rejects.toThrow(
    "There are no commits to read the file's diff between.",
  );
  expect([asked.diff, asked.numbering]).toStrictEqual([[], []]);
});

test("with no committed files to have diffs, none is read, of a file or of several, and they're of the directory's commits", async () => {
  const client = queryClient();
  const { read, asked } = reading();
  const queries = committedQueries(where, undefined, client, read);
  const query = queries.committedQuery("new", false, false);

  expect(query.queryKey.slice(0, 4)).toStrictEqual([
    "commits",
    "/repository",
    "committed diff",
    "new",
  ]);
  expect(query.queryKey.at(-1)).toBe("null");
  await expect(client.fetchQuery(query)).rejects.toThrow(
    "There are no commits to read the file's diff between.",
  );
  await expect(client.fetchQuery(queries.committedGroupQuery([renamed]))).resolves.toStrictEqual({
    files: [],
  });
  expect(asked).toStrictEqual({ diff: [], diffs: [], counts: [], numbering: [] });
});

test("diffs that could be commented on, but go between nothing, are of the directory's commits alone, as nothing numbers their lines", () => {
  const { queries } = queriesOf(true, committedOver(undefined, true, [renamed]));

  expect(queries.committedQuery("new", false, false).queryKey.slice(0, 2)).toStrictEqual([
    "commits",
    "/repository",
  ]);
  expect(queries.committedGroupQuery([renamed]).queryKey.slice(0, 2)).toStrictEqual([
    "commits",
    "/repository",
  ]);
});

test("the diffs of several committed files that can't be commented on are read together, between the commits, of the directory's commits, once", async () => {
  const { client, asked, queries } = queriesOf(false);
  const query = queries.committedGroupQuery([renamed, plain]);

  expect(query.queryKey).toStrictEqual([
    "commits",
    "/repository",
    "committed diffs",
    betweenKey,
    true,
    "new",
    "a.txt",
  ]);
  await expect(client.fetchQuery(query)).resolves.toStrictEqual({
    files: [
      { ...diffAt("diffs 1"), path: "new" },
      { ...diffAt("diffs 1"), path: "a.txt" },
    ],
  });

  await client.fetchQuery(query);

  expect(asked.diffs).toStrictEqual([
    { directory: "/repository", ...between, files: [renamed, plain], hideWhitespace: true },
  ]);
  expect(asked.numbering).toStrictEqual([]);
});

test("the diffs of several committed files that can be commented on are each read with how the review numbers its lines, but for one that can't be read, and are of what's read of both", async () => {
  const { client, asked, queries } = queriesOf(true);
  const failed = { path: "failed", renamedFrom: null, submodule: false };
  const query = queries.committedGroupQuery([renamed, failed]);

  expect(query.queryKey).toStrictEqual([
    "numbered",
    "/repository",
    "committed diffs",
    betweenKey,
    true,
    "new",
    "failed",
  ]);
  await expect(client.fetchQuery(query)).resolves.toStrictEqual({
    files: [
      { ...diffAt("diffs 1"), path: "new", review: { path: "numbering 1", unstaged: [] } },
      { path: "failed", error: "It can't be read." },
    ],
  });
  expect(asked.numbering).toStrictEqual([
    { directory: "/repository", to: "bbbb", paths: ["new", "failed"], hideWhitespace: true },
  ]);
});

test("read again with the changes, diffs that can be commented on have their numbering read again, and the diffs themselves only once they're read again with the commits", async () => {
  const { client, asked, queries } = queriesOf(true);
  const shown = new QueryObserver(client, queries.committedGroupQuery([renamed]));
  const stop = shown.subscribe(() => {});

  await vi.waitFor(() => {
    expect(shown.getCurrentResult().data).toBeDefined();
  });
  await refreshOf(client, "/repository")();

  expect([asked.diffs.length, asked.numbering.length]).toStrictEqual([1, 2]);

  await refreshOf(client, "/repository", "commits")();

  expect(shown.getCurrentResult().data).toStrictEqual({
    files: [{ ...diffAt("diffs 2"), path: "new", review: { path: "numbering 3", unstaged: [] } }],
  });

  stop();
});

test.each([true, false])(
  "no diffs are read of no committed files, nor between nothing, whether they can be commented on (%s) or not",
  async (commentable) => {
    const none = queriesOf(commentable);
    const nowhere = queriesOf(commentable, committedOver(undefined, commentable, [renamed]));

    await expect(
      none.client.fetchQuery(none.queries.committedGroupQuery([])),
    ).resolves.toStrictEqual({
      files: [],
    });
    await expect(
      nowhere.client.fetchQuery(nowhere.queries.committedGroupQuery([renamed])),
    ).resolves.toStrictEqual({ files: [] });
    expect([none.asked.diffs, nowhere.asked.diffs, nowhere.asked.numbering]).toStrictEqual([
      [],
      [],
      [],
    ]);
  },
);

test.each([true, false])(
  "a committed file's diff last read stays shown while another is read, but not in place of every line of the file, and the diffs of several do, whether they can be commented on (%s) or not",
  async (commentable) => {
    const { client, queries } = queriesOf(commentable);
    const shown = new QueryObserver(client, queries.committedQuery("new", false, false));
    const stop = shown.subscribe(() => {});

    await vi.waitFor(() => {
      expect(shown.getCurrentResult().data).toBeDefined();
    });

    const { data } = shown.getCurrentResult();

    shown.setOptions(queries.committedQuery("new", true, false));

    expect(shown.getCurrentResult()).toMatchObject({ data, isPlaceholderData: true });

    shown.setOptions(queries.committedQuery("new", true, true));

    expect(shown.getCurrentResult().data).toBeUndefined();
    expect(queries.committedGroupQuery([renamed]).placeholderData).toBe(keepPreviousData);

    stop();
  },
);

test("a commit's counts are read from its first parent to it, of the directory's commits, once", async () => {
  const { client, asked, queries } = queriesOf(false);
  const query = queries.countsQuery(selectedCommit({ parent: "9f8e", hash: "a1b2" }));

  expect(query.queryKey).toStrictEqual([
    "commits",
    "/repository",
    "committed counts",
    "9f8e",
    "a1b2",
  ]);
  await expect(client.fetchQuery(query)).resolves.toStrictEqual({ files: 1, added: 2, removed: 3 });

  await client.fetchQuery(query);

  expect(asked.counts).toStrictEqual([{ directory: "/repository", from: "9f8e", to: "a1b2" }]);
});

test("the queries of committed diffs are told apart by the commits they go between, their file, and how they're read", () => {
  const { queries } = queriesOf(false);
  const others = queriesOf(false, committedOver({ from: null, to: "bbbb" }, false)).queries;

  const keys = [
    queries.committedQuery("new", false, false),
    queries.committedQuery("old", false, false),
    queries.committedQuery("new", true, false),
    queries.committedQuery("new", false, true),
    others.committedQuery("new", false, false),
    committedQueries(
      { ...where, hideWhitespace: false },
      committedOver(between, false),
      queryClient(),
      reading().read,
    ).committedQuery("new", false, false),
    queries.committedGroupQuery([renamed]),
    queries.committedGroupQuery([plain]),
    others.committedGroupQuery([renamed]),
  ].map(({ queryKey }) => JSON.stringify(queryKey));

  expect(new Set(keys).size).toBe(keys.length);
});
