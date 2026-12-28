import { randomUUID } from "node:crypto";

import { commentsHere, writtenFor } from "../client/comment-pulls";
import { commentDeleted, commentSetAside, saved } from "../client/comments";
import type { ReviewComment } from "../client/comments";
import { postings } from "../server/posting";
import { reviewsKept } from "../server/reviews";
import { inTurns } from "../server/workspace-metadata";
import { keptIn } from "../shared/kept-review";
import type { CommentPlace } from "../shared/posting";
import { pullPage } from "../shared/pull-request";
import type { PullRequest } from "../shared/pull-request";
import { forPull, saidOf } from "../shared/review";
import type { ReviewChange } from "../shared/review";
import { finishedOf } from "../shared/unfinished";
import { pullRequest as pull12 } from "./posting";
import { pullsOnGitHub } from "./pulls-on-github";
import type { Came } from "./pulls-on-github";
import { change, hostWith } from "./review-writes";

// The pull requests that the workspace's branches have, two with one number.
export const pulls = [
  pull12,
  { ...pull12, number: 22 },
  { ...pull12, repository: "octo/other" },
] as const satisfies readonly PullRequest[];

// What's written in a view of the review: `at` picks which comment it's of, if it's of one.
export interface Write {
  view: number;
  does: "adds" | "edits" | "setsAside" | "deletes" | "moves" | "sendsAndRestores";
  at: number;
}

export type Step =
  | (Write & { by: "user" })
  // The view hears what the workspace keeps, and which pull request its branch has.
  | { by: "host"; view: number }
  // The branch comes to have another, or none.
  | { by: "git"; pull: PullRequest | null }
  // The view has the comments in the review it shows posted, or all that it knows of, each said to be for the
  // pull request it's posted to: with what's written before each thing GitHub's asked, and what comes of that.
  | {
      by: "posting";
      view: number;
      asks: "shown" | "all";
      meanwhile: readonly { write: Write | null; came: Came }[];
    }
  // What posting left is settled, as something GitHub's asked comes to that.
  | { by: "settling"; came: Came };

// A page with the workspace open: one of this version of the plugin, or of an earlier one, which doesn't know
// which pull request a comment's for. With what it last heard.
interface View {
  isEarlier: boolean;
  pending: readonly ReviewComment[];
  pull: PullRequest | undefined;
  writes: number;
}

// The pages of those a comment was written on, or moved to: any's, where it was written on none, or that isn't
// known.
type On = ReadonlySet<string> | "any";

interface Posting {
  take: (step: Step) => Promise<void>;
  // The comments that are on a pull request they weren't written on, or moved to by then, and those that are on
  // one twice.
  strays: () => string[];
  // Those the workspace keeps.
  pending: () => readonly ReviewComment[];
}

const target = { path: "a.txt", side: "new", line: 3 } as const;
const place = { path: "a.txt", side: "RIGHT", line: 3 } as const;

// Longer than GitHub can take to make a review.
const apart = 600_000;

// The page the view has comments be for as they're written.
function pageIn({ isEarlier, pull }: View): string | undefined {
  return isEarlier || pull === undefined ? undefined : pullPage(pull);
}

// Views of one workspace, each of an earlier version of the plugin or of this one, whose comments the server
// posts to the pull requests that its branches have.
export function postingElsewhere(earlier: readonly boolean[]): Posting {
  const host = hostWith();
  const turns = inTurns();
  const reviews = reviewsKept(turns);
  // By what each comment says, as no two say the same.
  const writtenOn = new Map<string, On>();
  const posted = new Set<string>();
  const strays: string[] = [];
  let branch: PullRequest | undefined;
  let meanwhile: Extract<Step, { by: "posting" }>["meanwhile"] = [];
  let time = 0;

  const views = earlier.map((isEarlier): View => ({
    isEarlier,
    pending: [],
    pull: undefined,
    writes: 0,
  }));

  function pending(): readonly ReviewComment[] {
    const kept = keptIn(host.metadata("w"));

    if (kept === "unreadable") {
      throw new Error("The review can't be read.");
    }

    return kept.review.comments;
  }

  async function send(view: View, ...changes: ReviewChange[]): Promise<void> {
    view.writes += 1;
    await change(reviews, host, {
      writer: `view ${views.indexOf(view)}`,
      write: view.writes,
      changes,
    });
  }

  function onOf({ body }: ReviewComment): On {
    return writtenOn.get(body) ?? "any";
  }

  // What a new comment says, or an edit.
  function text(on: On): string {
    const body = `Comment ${writtenOn.size + 1}`;

    writtenOn.set(body, on);

    return body;
  }

  async function add(view: View): Promise<void> {
    const page = pageIn(view);
    const writing = writtenFor({ target, id: undefined, where: "line" }, page);
    const added = saved(view.pending, writing, text(page === undefined ? "any" : new Set([page])));

    await send(view, ...(added === undefined ? [] : [added]));
  }

  async function edit(view: View, comment: ReviewComment, isAside: boolean): Promise<void> {
    const { id, body: said, pullRequest } = comment;
    const isThere = pending().some((each) => each.id === id);
    // An earlier version doesn't say what a comment that no longer pends was for.
    const says = text(view.isEarlier && !isThere ? "any" : onOf(comment));
    const its = pullRequest === undefined ? {} : { pullRequest };
    const editing = { target: comment, id, said, ...its };
    const edited = saved(view.pending, editing, says);

    await send(
      view,
      ...(isAside || edited === undefined
        ? commentSetAside(view.pending, editing, says)
        : [edited]),
    );
  }

  async function move(view: View, { id }: ReviewComment): Promise<void> {
    const page = pageIn(view);
    const its = pending().find((each) => each.id === id);

    if (page === undefined || its === undefined) {
      return;
    }

    const on = onOf(its);

    writtenOn.set(its.body, on === "any" ? on : new Set([...on, page]));
    await send(view, { kind: "move", id, pullRequest: page });
  }

  async function restore(view: View): Promise<void> {
    const comments = finishedOf(view.pending);

    await send(view, { kind: "sent", comments });

    const left = new Set(pending().map(({ body }) => body));

    for (const { body } of comments) {
      if (view.isEarlier && !left.has(body)) {
        writtenOn.set(body, "any");
      }
    }

    await send(view, { kind: "restore", comments, message: "" });
  }

  async function write({ view: number, does, at }: Write): Promise<void> {
    const view = views[number];
    const comment = view?.pending[at % Math.max(1, view.pending.length)];

    if (view !== undefined && does === "adds") {
      await add(view);
    } else if (view !== undefined && does === "sendsAndRestores") {
      await restore(view);
    } else if (view !== undefined && comment !== undefined && does === "moves") {
      await move(view, comment);
    } else if (view !== undefined && comment !== undefined && does === "deletes") {
      await send(view, commentDeleted(comment));
    } else if (view !== undefined && comment !== undefined) {
      await edit(view, comment, does === "setsAside");
    }
  }

  const { reviewsOf } = pullsOnGitHub(
    async () => {
      const [next, ...rest] = meanwhile;

      meanwhile = rest;
      time += apart;

      if (next !== undefined && next.write !== null) {
        await write(next.write);
      }

      return next?.came ?? "done";
    },
    (body, page) => {
      const on = writtenOn.get(body);

      if ((on !== "any" && on?.has(page) !== true) || posted.has(body)) {
        strays.push(`${body} on ${page}`);
      }

      posted.add(body);
    },
  );

  const { post, settle } = postings(turns, {
    reviewsOf,
    placesOf: async ({ comments }) => {
      const at: CommentPlace = { kind: "postable", place, isWhole: true };

      const places = await Promise.resolve(
        comments.map(({ comment }) => [comment.id, at] as const),
      );

      return new Map(places);
    },
    keepPostedFrom: async () => {},
    resolve: async () => {
      const came = await Promise.resolve({ kind: "resolved" as const });

      return came;
    },
    now: () => time,
  });

  async function postFrom(
    { pending: all, pull, isEarlier }: View,
    asks: Extract<Step, { by: "posting" }>["asks"],
  ): Promise<void> {
    if (pull === undefined) {
      return;
    }

    const shown = isEarlier ? all : commentsHere(all, { pullRequest: pull });

    const asked = asks === "shown" ? shown : all.map((each) => forPull(each, pullPage(pull)));

    await post(
      {
        attempt: randomUUID(),
        directory: "/app",
        workspace: "w",
        pullRequest: pull,
        head: "a".repeat(40),
        base: "b".repeat(40),
        reviewBase: null,
        hideWhitespace: false,
        verdict: "COMMENT",
        message: "",
        replies: [],
        comments: finishedOf(asked).map((comment) => ({ comment, place })),
      },
      host,
    );
  }

  return {
    take: async (step) => {
      if (step.by === "user") {
        await write(step);
      } else if (step.by === "git") {
        branch = step.pull ?? undefined;
      } else if (step.by === "settling") {
        meanwhile = [{ write: null, came: step.came }];
        await settle({ workspace: "w", pullRequest: branch ?? pull12, attempt: null }, host);
      } else {
        const view = views[step.view];

        if (view !== undefined && step.by === "host") {
          const heard = pending();

          view.pending = view.isEarlier ? finishedOf(heard).map(saidOf) : heard;
          view.pull = branch;
        } else if (view !== undefined && step.by === "posting") {
          ({ meanwhile } = step);
          await postFrom(view, step.asks);
        }
      }

      meanwhile = [];
    },
    strays: () => strays,
    pending,
  };
}
