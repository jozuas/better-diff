import { z } from "zod";

import { answerOf, Thing } from "./github-answers";
import type { Value } from "./github-answers";
import { mutationsOf, nodesOf } from "./github-mutations";
import { startReview } from "./github-reviews";
import { newPull, newReview, pullChange, readBranches, Refusal, timeOf } from "./github-state";
import type { Next, Pull } from "./github-state";
import { wrongWith } from "./github-types";
import { userOf, viewOf } from "./github-view";
import type { View } from "./github-view";
import { documentIn } from "./graphql";
import type { Document, Json, Variables } from "./graphql";

export const postedReview = z.object({
  id: z.string(),
  author: z.string(),
  state: z.enum(["PENDING", "COMMENTED", "APPROVED", "CHANGES_REQUESTED", "DISMISSED"]),
  body: z.string(),
  commit: z.string(),
  comments: z.array(
    z.object({
      // The thread's ID.
      thread: z.string(),
      isReply: z.boolean(),
      path: z.string(),
      side: z.enum(["LEFT", "RIGHT"]),
      line: z.int(),
      // Null where the thread is on one line.
      startSide: z.enum(["LEFT", "RIGHT"]).nullable(),
      startLine: z.int().nullable(),
      body: z.string(),
    }),
  ),
});

// A review as it was posted, its lines as they were then.
export type PostedReview = z.infer<typeof postedReview>;

export const startedReview = z.object({ review: z.string(), threads: z.array(z.string()) });

// What else asks GitHub, as gh and Paseo do for themselves, which the tests' GitHub answers as far as
// it can, rather than refusing what it doesn't know.
export interface Others {
  // Whether a document with the name is one of theirs.
  ask: (name: string) => boolean;
  // A field Better Diff has no use for.
  field: (thing: Thing, name: string, args: Variables, view: View, pulls: readonly Pull[]) => Value;
}

interface Answered {
  body: Json;
  // Why it was refused as nonsense, which GitHub would refuse too.
  problems: string[];
}

interface Asker {
  // As `github.localhost`.
  host: string;
  login: string;
  // From which number on a pending review counts as started beside what's asked, not before it.
  beside: number;
}

export interface Model {
  pulls: readonly Pull[];
  // Each pull request goes by its URL.
  open: (pull: z.input<typeof newPull>) => string;
  change: (url: string, change: z.input<typeof pullChange>) => void;
  // Has someone leave a review on GitHub's own page, and gives its ID and its threads'.
  review: (url: string, review: z.input<typeof newReview>) => z.infer<typeof startedReview>;
  reviews: (url: string) => PostedReview[];
  // Has the pull request be without any, as it was opened.
  clear: (url: string) => void;
  // The ID GitHub has the pull request by.
  idOf: (url: string) => string;
  // Whether what's asked names the pull request, or anything in it.
  mentions: (url: string, body: string) => boolean;
  answer: (query: string, variables: Variables, asker: Asker) => Answered;
  next: Next;
}

const repositoryNamed = z.object({ owner: z.string(), name: z.string() });

const identified = z.object({ id: z.string() });

function postedOn(pull: Pull): PostedReview[] {
  return pull.reviews.map((review) => {
    const { id, author, state, body, commit } = review;

    const comments = pull.threads.flatMap((thread) =>
      thread.comments.flatMap((comment, index) => {
        if (comment.review !== review) {
          return [];
        }

        const { path, side, line, startSide, startLine = null } = thread;

        return [
          {
            thread: thread.id,
            isReply: index > 0,
            path,
            side,
            line,
            startSide: startLine === null ? null : startSide,
            startLine,
            body: comment.body,
          },
        ];
      }),
    );

    return { id, author, state, body, commit, comments };
  });
}

function unknownField({ type }: Thing, name: string): Value {
  throw new Error(`The tests' GitHub doesn't say what a ${type}'s ${name} is.`);
}

// A GitHub of the tests' own: pull requests, and what's done to them, by whoever asks, or by a test.
// It does as GitHub was seen to, on a pull request made to try it. How GitHub refuses to delete a
// review that's submitted, or changes requested of one's own pull request, wasn't seen, so those words
// are its own.
export function gitHubModel(others: Others | undefined): Model {
  const pulls: Pull[] = [];
  let made = 0;

  function next(): number {
    made += 1;

    return made;
  }

  function pullAt(url: string): Pull {
    const pull = pulls.find((one) => one.url === url);

    if (pull === undefined) {
      throw new Error(`No pull request ${url}`);
    }

    readBranches(pull);

    return pull;
  }

  function rootOf({ host, login, beside }: Asker, document: Document): Thing {
    const own = pulls.filter((pull) => pull.host === host);
    const view = viewOf(login, own);
    const nodes = nodesOf(own, view);

    if (document.operation === "mutation") {
      return mutationsOf(next, { viewer: login, view, nodes, beside });
    }

    return new Thing(
      "Query",
      {
        viewer: userOf(login),
        rateLimit: new Thing("RateLimit", {
          cost: 1,
          limit: 5000,
          nodeCount: 100,
          remaining: 4999,
          resetAt: "2100-01-01T00:00:00Z",
        }),
      },
      {
        node: (args) => nodes.node(identified.parse(args).id),
        repository: (args) => {
          const { owner, name } = repositoryNamed.parse(args);
          const full = `${owner}/${name}`;

          const at = own.filter(
            ({ repository, fork }) => repository === full || fork?.repository === full,
          );

          if (at.length === 0) {
            throw new Refusal(
              "NOT_FOUND",
              `Could not resolve to a Repository with the name '${full}'.`,
            );
          }

          return view.repository(full, at);
        },
      },
    );
  }

  function answer(document: Document, variables: Variables, asker: Asker): Answered {
    const isTheirs = document.name !== undefined && others?.ask(document.name) === true;
    const theirs = isTheirs ? others : undefined;
    const problems = theirs === undefined ? wrongWith(document, variables) : [];

    if (problems.length > 0) {
      return { body: { errors: problems.map((message) => ({ message })) }, problems };
    }

    const { data, errors } = answerOf(
      document,
      variables,
      rootOf(asker, document),
      theirs === undefined
        ? unknownField
        : (thing, name, args) => theirs.field(thing, name, args, viewOf(asker.login, pulls), pulls),
    );

    return { body: errors.length > 0 ? { data, errors } : { data }, problems: [] };
  }

  return {
    pulls,
    next,

    open: (opened) => {
      const number = next();
      const { base, head, createdAt = timeOf(number), ...pull } = newPull.parse(opened);
      const url = `https://${pull.host}/${pull.repository}/pull/${pull.number}`;
      const id = `PR_${number}`;

      const one: Pull = {
        ...pull,
        id,
        ids: [id],
        url,
        createdAt,
        state: "OPEN",
        isDraft: false,
        isLocked: false,
        permission: "WRITE",
        isHeadGone: false,
        isTooSoon: false,
        goneAccounts: [],
        goneCommits: [],
        base: { name: base, commit: "" },
        head: { name: head, commits: [] },
        reviews: [],
        threads: [],
      };

      readBranches(one);
      pulls.push(one);

      return url;
    },

    change: (url, change) => {
      const pull = pullAt(url);
      const { resolved, into = pull.base.name, ...changes } = pullChange.parse(change);

      Object.assign(pull, changes);
      pull.base.name = into;

      for (const thread of pull.threads) {
        if (thread.id === resolved?.thread) {
          thread.resolvedBy = resolved.by;
        }
      }
    },

    review: (url, review) => {
      const pull = pullAt(url);
      const { review: one, threads } = startReview(next, pull, newReview.parse(review), true);

      return { review: one.id, threads: threads.map(({ id }) => id) };
    },

    reviews: (url) => postedOn(pullAt(url)),

    clear: (url) => {
      Object.assign(pullAt(url), { reviews: [], threads: [], isTooSoon: false });
    },

    idOf: (url) => pullAt(url).id,

    mentions: (url, body) => {
      const { repository = "", ids = [] } = pulls.find((pull) => pull.url === url) ?? {};

      return [repository.split("/"), ...ids.map((id) => [id])].some((named) =>
        named.every((part) => body.includes(JSON.stringify(part))),
      );
    },

    answer: (query, variables, asker) => {
      try {
        return answer(documentIn(query), variables, asker);
      } catch (error) {
        const problem = error instanceof Error ? error.message : String(error);

        return { body: { errors: [{ message: problem }] }, problems: [problem] };
      }
    },
  };
}
