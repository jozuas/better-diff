import type { Came, Posting } from "../shared/posting";
import type { Attempts, Ended, Started } from "./attempts";

// The ID of the first that nobody's been told what came of, if there's one.
export function untoldIn(attempts: Attempts): string | null {
  const [first] = [...attempts]
    .filter(([, each]) => each.isUntold)
    .toSorted(([, one], [, other]) => one.at - other.at);

  return first?.[0] ?? null;
}

// What came of the attempt with the ID, once all there is to settle is, by the attempts the workspace
// keeps then: one it keeps as started still, or not at all, posted nothing. Null where it doesn't say.
export function cameOf(attempts: Attempts, id: string): Came | null {
  const each = attempts.get(id);

  if (each === undefined || each.state === "started") {
    return { kind: "nothing" };
  }

  if (each.state === "ended") {
    return each.came;
  }

  return each.summary === null ? null : { kind: "posted", ...each.summary };
}

// What stops one that's another attempt's to say what came of: it's posting the same, or has, or it isn't
// settled.
const anothers: ReadonlySet<string> = new Set<Extract<Posting, { kind: "stopped" }>["why"]>([
  "elsewhere",
  "unsettled",
]);

function cameOfStop(stop: Posting | undefined): Ended["came"] {
  if (stop === undefined) {
    return { kind: "nothing" };
  }

  // It says that it's posted where there's an approval already, and nothing else to say.
  return stop.kind === "posted" || (stop.kind === "stopped" && anothers.has(stop.why))
    ? { kind: "another" }
    : { kind: "nothing", why: stop };
}

// What's kept of an attempt once it's over, without having posted anything itself, by what stopped it, if
// that's known.
export function endedOf(
  { at, pullRequest, isUntold: untold }: Pick<Started, "at" | "pullRequest" | "isUntold">,
  stop?: Posting,
): Ended {
  const came = cameOfStop(stop);

  return {
    state: "ended",
    at,
    ...(untold && came.kind === "nothing" && { isUntold: untold }),
    pullRequest,
    came,
  };
}
