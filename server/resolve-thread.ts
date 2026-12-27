import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import { writtenSince } from "../shared/pull-threads";
import type { resolveThreadRpc } from "../shared/pull-threads";
import type { Resolution } from "./finishing";
import { dataOf, readOrFailure } from "./github";
import { questions } from "./thread-questions";

type Resolving = Omit<RpcInput<typeof resolveThreadRpc>, "pullRequest"> & {
  pullRequest: Pick<RpcInput<typeof resolveThreadRpc>["pullRequest"], "host">;
};

// Resolves the thread, or unresolves it. Where GitHub doesn't say that it has, it's asked how the
// thread is, as it can have all the same, or someone else can: then it's done.
export async function resolveThread({
  pullRequest: { host },
  thread,
  isResolved,
}: Resolving): Promise<RpcOutput<typeof resolveThreadRpc>> {
  const question = isResolved ? questions.resolve : questions.unresolve;

  const answer = await readOrFailure(async () => {
    await dataOf<unknown>({ host, ...question, variables: { input: { threadId: thread } } });

    return { kind: "done" as const };
  });

  if (answer.kind === "done") {
    return answer;
  }

  const now = await readOrFailure(async () => {
    const isNow = await dataOf({ host, ...questions.isResolved, variables: { thread } });

    return isNow === isResolved ? { kind: "done" as const } : answer;
  });

  return now.kind === "done" ? now : answer;
}

// Resolves the thread, unless it is already, or someone else has written in it since it had just the
// comments seen, by their IDs.
export async function resolveSeen(
  host: string,
  thread: string,
  seen: readonly string[],
): Promise<Resolution> {
  const now = await readOrFailure(async () => {
    const read = await dataOf({
      host,
      ...questions.written,
      variables: { thread, page: 100 },
    });

    return { kind: "read" as const, ...read };
  });

  if (now.kind !== "read") {
    return now;
  }

  if (now.isResolved) {
    return { kind: "already" };
  }

  const by = writtenSince(seen, now.comments, now.viewer);

  if (by !== undefined) {
    return { kind: "written", by };
  }

  const answer = await resolveThread({ pullRequest: { host }, thread, isResolved: true });

  return answer.kind === "done" ? { kind: "resolved" } : answer;
}
