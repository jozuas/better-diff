import { randomUUID } from "node:crypto";

import type { RpcOutput } from "@getpaseo/plugin";

import { postings } from "../server/posting";
import type { Input } from "../server/to-post";
import { inTurns } from "../server/workspace-metadata";
import { keepingReplies, repliesKeptIn } from "../shared/kept-replies";
import { keeping, keptIn } from "../shared/kept-review";
import { postingToldRpc, postReviewRpc, settlePostingRpc } from "../shared/posting";
import type { Posting } from "../shared/posting";
import type { Reply } from "../shared/replies";
import type { CommentTarget, Review, ReviewComment, SeenThread } from "../shared/review";
import { hashOf } from "./commits";
import { host as gitHub, viewer } from "./github";
import { withPull } from "./github-asking";
import type { Opened } from "./github-asking";
import type { PostedReview } from "./github-model";
import { commentPlaces } from "./pull-places";
import { reviewHost } from "./review-host";
import type { ReviewHost } from "./review-host";

const pullRequest = {
  number: 1,
  branch: "fix-login",
  base: "main",
  repository: "ada/app",
  host: gitHub,
  isGitHub: true,
};

const ref = "refs/remotes/origin/main";

// What pends on the workspace.
export interface Pending extends Pick<Review, "comments" | "message" | "messageTo"> {
  replies: Reply[];
}

// What else the workspace keeps of its review, which posting it leaves as it is.
const others = {
  reviewed: { tree: "c".repeat(40), sent: 1 },
  marks: [{ path: "a.txt", version: "deleted" }],
} satisfies Partial<Review>;

// One of the host's servers.
interface Server {
  // Posts it, as the RPC's schemas take and give it.
  post: (input: Input) => Promise<Posting>;
  settle: () => Promise<boolean>;
  // Settles what's left, and says what came of the attempt, or of the first that's left.
  cameOf: (attempt: string | null) => Promise<RpcOutput<typeof settlePostingRpc>>;
  // Has the workspace keep that what came of the attempt is told.
  told: (attempt: string) => Promise<void>;
}

export interface Reviewing extends Opened, Server {
  workspace: ReviewHost;
  // Has the workspace keep these pending, beside what else it keeps.
  keep: (pending: Partial<Pending>) => void;
  pending: () => Pending;
  // What the view posts all that pends with, as a comment, at the places it shows each goes.
  input: () => Promise<Input>;
  // Posts that, but for what's given.
  postAll: (given?: Partial<Input>) => Promise<Posting>;
  // The threads it keeps that the viewer has seen resolved, or resolved, as they were then.
  seen: () => SeenThread[];
  // Whether all else it keeps of the review is as it was.
  keepsOthers: () => boolean;
  // Another copy of the plugin's.
  another: () => Server;
  // The viewer's reviews on GitHub.
  posted: () => PostedReview[];
}

function serverOf(workspace: ReviewHost): Server {
  const { post, settle, told } = postings(inTurns());

  async function cameOf(attempt: string | null): Promise<RpcOutput<typeof settlePostingRpc>> {
    const whole = settlePostingRpc.input.parse({ workspace: "w", pullRequest, attempt });

    return settlePostingRpc.output.parse(await settle(whole, workspace));
  }

  return {
    post: async (input) => {
      const whole = postReviewRpc.input.parse(input);

      return postReviewRpc.output.parse(await post(whole, workspace));
    },
    settle: async () => {
      const { isSettled } = await cameOf(null);

      return isSettled;
    },
    cameOf,
    told: async (attempt) => {
      await told(postingToldRpc.input.parse({ workspace: "w", attempt }), workspace);
    },
  };
}

function readable<Kept>(kept: Kept | "unreadable"): Kept {
  if (kept === "unreadable") {
    throw new Error("What the workspace keeps can't be read.");
  }

  return kept;
}

// Each comment and reply has an ID no other has had, as views give them.
let last = 0;

export function newId(): number {
  last += 1;

  return last;
}

export function commentOn(on: Omit<CommentTarget, "path">, body = "Why?"): ReviewComment {
  return { path: "a.txt", id: newId(), body, ...on };
}

// A comment there is on the line of the merge base.
export function onBase(repository: string, line: number): Omit<CommentTarget, "path"> {
  return { side: "old", line, base: { ref, commit: hashOf(repository, "main") } };
}

// Runs the test with a workspace at the pull request's last commit, whose review is of the branch since
// its merge base with `main`.
export async function withPending(
  run: (reviewing: Reviewing) => Promise<void>,
  author?: string,
): Promise<void> {
  await withPull(async (opened) => {
    const { github, repository, url } = opened;
    const workspace = reviewHost();
    const base = hashOf(repository, "main");
    const compared = { head: hashOf(repository, "HEAD"), base, reviewBase: { ref, commit: base } };

    function keep({
      comments = [],
      replies = [],
      message = "",
      ...forWhom
    }: Partial<Pending>): void {
      workspace.add("w", {
        ...workspace.metadata("w"),
        ...keeping({ review: { ...others, comments, message, ...forWhom }, taken: [] }),
        ...keepingReplies({ replies, taken: [] }),
      });
    }

    function pending(): Pending {
      const metadata = workspace.metadata("w");
      const { comments, message } = readable(keptIn(metadata)).review;

      return { comments, message, replies: readable(repliesKeptIn(metadata)).replies };
    }

    async function input(): Promise<Input> {
      const { comments, ...rest } = pending();
      const places = (await commentPlaces(repository, compared, comments)) ?? [];

      return {
        ...rest,
        ...compared,
        comments: comments.flatMap((comment, at) => {
          const place = places[at];

          return place?.kind === "postable" ? [{ comment, place: place.place }] : [];
        }),
        directory: repository,
        hideWhitespace: false,
        workspace: "w",
        pullRequest,
        attempt: randomUUID(),
        verdict: "COMMENT",
      };
    }

    keep({});

    const server = serverOf(workspace);

    await run({
      ...opened,
      ...server,
      workspace,
      keep,
      pending,
      input,
      postAll: async (given) => {
        const answer = await server.post({ ...(await input()), ...given });

        return answer;
      },
      seen: () => readable(keptIn(workspace.metadata("w"))).review.seen ?? [],
      keepsOthers: () => {
        const { marks, reviewed } = readable(keptIn(workspace.metadata("w"))).review;

        return JSON.stringify({ reviewed, marks }) === JSON.stringify(others);
      },
      another: () => serverOf(workspace),
      posted: () => github.reviews(url).filter((review) => review.author === viewer),
    });
  }, author);
}

// Whether what's answered to posting is so, by the viewer's reviews on GitHub then: that it's posted, or
// that nothing is, or left there.
export function isSo(answer: Posting, posted: readonly PostedReview[]): boolean {
  return answer.kind === "posted"
    ? posted.some(({ state }) => state !== "PENDING")
    : posted.length === 0 || (answer.kind === "stopped" && answer.why === "unsettled");
}
