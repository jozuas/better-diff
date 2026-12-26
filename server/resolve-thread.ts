import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { resolveThreadRpc } from "../shared/pull-threads";
import { dataOf, readOrFailure } from "./github";
import { questions } from "./thread-questions";

// Resolves the thread, or unresolves it. Where GitHub doesn't say that it has, it's asked how the
// thread is, as it can have all the same, or someone else can: then it's done.
export async function resolveThread({
  pullRequest: { host },
  thread,
  isResolved,
}: RpcInput<typeof resolveThreadRpc>): Promise<RpcOutput<typeof resolveThreadRpc>> {
  const question = isResolved ? questions.resolve : questions.unresolve;

  const answer = await readOrFailure(async () => {
    await dataOf<unknown>({ host, ...question, variables: { input: { threadId: thread } } });

    return { kind: "done" as const };
  });

  if (answer.kind === "done") {
    return answer;
  }

  const now = await readOrFailure(async () => ({
    kind: "read" as const,
    isResolved: await dataOf({ host, ...questions.isResolved, variables: { thread } }),
  }));

  return now.kind === "read" && now.isResolved === isResolved ? { kind: "done" } : answer;
}
