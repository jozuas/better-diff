import { expect, test } from "vitest";

import { commit, hashOf } from "./commits";
import { viewer, withGitHub } from "./github";
import { answered, readPage, readPull, readThread, refused, withPull } from "./github-asking";
import { documents } from "./github-documents";
import { lines } from "./lines";
import { writeFile } from "./repository";

const onLine = { path: "a.txt", line: 5, body: "Why?" };

test("a review started is seen by whoever started it alone, until it's submitted, by its ID and once, with a body in place of its own", async () => {
  await withPull(async ({ github, url, start }) => {
    const review = await start([onLine], "Ours");
    const submitted = { input: { pullRequestReviewId: review, event: "COMMENT", body: "Hi" } };

    expect(github.reviews(url)).toMatchObject([{ author: viewer, state: "PENDING", body: "Ours" }]);
    await expect(answered(documents.submit, submitted)).resolves.toMatchObject({
      state: "COMMENTED",
      body: "Hi",
    });
    await expect(refused(documents.submit, submitted)).resolves.toBe(
      "UNPROCESSABLE: Could not comment pull request review.",
    );
    await expect(answered(documents.node, { id: review })).resolves.toMatchObject({
      state: "COMMENTED",
    });
  });
});

test("another's pending review isn't seen, nor its threads", async () => {
  await withPull(async ({ github, url }) => {
    const { review } = github.review(url, { author: "bob", state: "PENDING", threads: [onLine] });

    await expect(readPull()).resolves.toMatchObject({ reviews: [], threads: [] });
    await expect(refused(documents.node, { id: review })).resolves.toContain("NOT_FOUND");
  });
});

test("a second review can't be started while one's pending, but two started at once both can", async () => {
  await withPull(async ({ github, url, id, start }) => {
    github.atOnce("addPullRequestReview", 2);

    await Promise.all([start([onLine]), start([onLine])]);

    await expect(
      refused(documents.start, { input: { pullRequestId: id, threads: [onLine] } }),
    ).resolves.toBe("UNPROCESSABLE: User can only have one pending review per pull request");
    expect(github.reviews(url).map(({ state }) => state)).toStrictEqual(["PENDING", "PENDING"]);
  });
});

test("a review starts at the commit it's given, though its branch has moved on, and not at one that isn't the pull request's", async () => {
  await withPull(async ({ repository, id }) => {
    const before = hashOf(repository, "HEAD");

    writeFile(repository, "a.txt", lines([20]));
    commit(repository);

    const input = { pullRequestId: id, threads: [onLine] };

    await expect(refused(documents.start, { input })).resolves.toBe(
      "UNPROCESSABLE: Line could not be resolved",
    );
    await expect(
      refused(documents.start, { input: { ...input, commitOID: hashOf(repository, "main") } }),
    ).resolves.toBe("VALIDATION: The commitOID is not part of the pull request");
    await expect(
      answered(documents.start, { input: { ...input, commitOID: before } }),
    ).resolves.toMatchObject({ commit: { oid: before } });
  });
});

test("a reply joins the review pending, or the one it names, and without one is published at once", async () => {
  await withPull(async ({ github, url, start }) => {
    const { threads } = github.review(url, { author: "bob", threads: [onLine] });
    const [thread = ""] = threads;
    const input = { pullRequestReviewThreadId: thread, body: "Because" };

    await expect(answered(documents.reply, { input })).resolves.toMatchObject({
      state: "SUBMITTED",
    });

    const review = await start([]);

    await expect(answered(documents.reply, { input })).resolves.toStrictEqual({
      state: "PENDING",
      review,
    });
    await expect(
      answered(documents.reply, { input: { ...input, pullRequestReviewId: review } }),
    ).resolves.toStrictEqual({ state: "PENDING", review });
    await answered(documents.submit, { input: { pullRequestReviewId: review, event: "COMMENT" } });

    expect(
      github.reviews(url).map(({ state, comments }) => [state, comments.length]),
    ).toStrictEqual([
      ["COMMENTED", 1],
      ["COMMENTED", 1],
      ["COMMENTED", 2],
    ]);
  });
});

test("one's own pull request can't be approved, and the review stays pending, as does one that says nothing", async () => {
  await withPull(async ({ github, url, start }) => {
    const input = { pullRequestReviewId: await start([]) };

    await expect(
      refused(documents.submit, { input: { ...input, event: "APPROVE" } }),
    ).resolves.toBe(
      "UNPROCESSABLE: Could not approve for pull request review. Can not approve your own pull request",
    );
    await expect(
      refused(documents.submit, { input: { ...input, event: "COMMENT" } }),
    ).resolves.toBe("UNPROCESSABLE: ");
    expect(github.reviews(url)).toMatchObject([{ state: "PENDING" }]);
  }, viewer);
});

test("a pending review can be deleted, with its threads, and is gone then", async () => {
  await withPull(async ({ github, url, start }) => {
    const input = { pullRequestReviewId: await start([onLine]) };

    await answered(documents.delete, { input });

    await expect(readPull()).resolves.toMatchObject({ reviews: [], threads: [] });
    await expect(refused(documents.node, { id: input.pullRequestReviewId })).resolves.toContain(
      "NOT_FOUND",
    );
    expect(github.reviews(url)).toStrictEqual([]);
  });
});

test("a thread is resolved, again too, and unresolved, by whoever may", async () => {
  await withPull(async ({ github, url }) => {
    const { threads } = github.review(url, { author: "bob", threads: [onLine] });
    const [thread = ""] = threads;
    const input = { threadId: thread };

    await answered(documents.resolve, { input });
    await answered(documents.resolve, { input });
    await expect(readThread()).resolves.toMatchObject({ isResolved: true });

    await answered(documents.unresolve, { input });
    await expect(readThread()).resolves.toMatchObject({ isResolved: false });

    github.change(url, { permission: "READ" });
    await expect(refused(documents.resolve, { input })).resolves.toContain("FORBIDDEN");
  });
});

test("a closed pull request takes a review, and a locked one only from those who can write to its repository", async () => {
  await withPull(async ({ github, url, id, start }) => {
    github.change(url, { state: "CLOSED" });

    const closed = { pullRequestReviewId: await start([onLine]), event: "COMMENT" };

    await answered(documents.submit, { input: closed });
    github.change(url, { isLocked: true });

    const locked = { pullRequestReviewId: await start([onLine]), event: "COMMENT" };

    await answered(documents.submit, { input: locked });
    github.change(url, { permission: "READ" });

    await expect(
      refused(documents.start, { input: { pullRequestId: id, threads: [onLine] } }),
    ).resolves.toBe("UNPROCESSABLE: Issue is locked");
  });
});

test("a review of fifty comments is made though GitHub says it took too long, and one too soon after it isn't", async () => {
  await withPull(async ({ github, url, id, start }) => {
    const threads = Array.from({ length: 50 }, () => onLine);

    await expect(
      refused(documents.start, { input: { pullRequestId: id, threads } }),
    ).resolves.toContain("RESOURCE_LIMITS_EXCEEDED");

    const { reviews } = await readPull();

    expect(github.reviews(url).map(({ comments }) => comments.length)).toStrictEqual([50]);
    await Promise.all(
      reviews.map(async (review) => {
        await answered(documents.delete, { input: { pullRequestReviewId: review.id } });
      }),
    );

    await expect(
      refused(documents.start, { input: { pullRequestId: id, threads: [onLine, onLine] } }),
    ).resolves.toBe("UNPROCESSABLE: was submitted too quickly, was submitted too quickly");
    expect(github.reviews(url)).toStrictEqual([]);

    github.change(url, { isTooSoon: false });
    await start([onLine, onLine]);
  });
});

test("a page goes on from the last one's end, though a thread on that is gone since", async () => {
  await withPull(async ({ github, url, start }) => {
    const review = await start([onLine]);

    const [first, second] = ["bob", "eve"].map(
      (author) => github.review(url, { author, threads: [onLine] }).threads[0],
    );

    const before = await readPage({ first: 2 });

    expect(before).toMatchObject({ threads: [{}, { id: first }], hasNext: true });
    await answered(documents.delete, { input: { pullRequestReviewId: review } });

    await expect(readPage({ first: 2, after: before.end })).resolves.toMatchObject({
      threads: [{ id: second }],
      hasNext: false,
    });
  });
});

test("a request can fail before GitHub does it", async () => {
  await withPull(async ({ github, url, start }) => {
    github.fail({ of: "addPullRequestReview", answer: "drop" });

    await expect(start([onLine])).rejects.toThrow("unanswered");
    expect(github.reviews(url)).toStrictEqual([]);
    await start([onLine]);
    expect(github.reviews(url)).toHaveLength(1);
  });
});

test("a request can fail though GitHub does it", async () => {
  await withPull(async ({ github, url, start }) => {
    const body = '{"errors":[{"type":"RESOURCE_LIMITS_EXCEEDED","message":"Too much"}]}';

    github.fail({ of: "addPullRequestReview", isDone: true, answer: { body } });

    await expect(start([onLine])).rejects.toThrow("RESOURCE_LIMITS_EXCEEDED");
    expect(github.reviews(url)).toHaveLength(1);
  });
});

test.each([
  ["a field there isn't", "query Q { viewer { nope } }", {}],
  ["a field with nothing selected of it", "query Q { viewer }", {}],
  ["an argument there isn't", 'query Q { viewer { login(as: "x") } }', {}],
  ["an argument missing", 'query Q { repository(owner: "ada") { id } }', {}],
  ["a variable that isn't declared", "query Q { node(id: $id) { id } }", {}],
  ["a variable of another type", "query Q($id: Int!) { node(id: $id) { id } }", { id: 1 }],
  ["a variable that isn't given", "query Q($id: ID!) { node(id: $id) { id } }", {}],
  ["a variable that isn't used", "query Q($id: ID) { viewer { login } }", {}],
  ["a fragment there isn't", "query Q { viewer { ...Nope } }", {}],
  ["what isn't GraphQL", "query Q { viewer { login }", {}],
  [
    "an input's field there isn't",
    "mutation M($input: ResolveReviewThreadInput!) { resolveReviewThread(input: $input) { thread { id } } }",
    { input: { threadId: "PRRT_1", nope: 1 } },
  ],
])("a test fails that asks for %s, though it takes the refusal", async (_, document, variables) => {
  await expect(
    withGitHub(async () => {
      await refused({ ...documents.node, document }, variables);
    }),
  ).rejects.toThrow("GitHub was asked nonsense");
});

test("a failure that no request has fails the test", async () => {
  await expect(
    withPull(async ({ github }) => {
      github.fail({ of: "submitPullRequestReview", answer: "drop" });

      await expect(readPull()).resolves.toMatchObject({ reviews: [] });
    }),
  ).rejects.toThrow("GitHub wasn't asked what the test had fail.");
});
