import type { Came } from "./posting-cases";
import type { Runner } from "./posting-checker";
import { next } from "./posting-replay";
import { done } from "./posting-world";
import type { Answer, Operation, World } from "./posting-world";

// GitHub as something else that's asked of it at once can have two reviews pend.
const rules = { allowsSeveral: true, isBehind: false };

type Asks = Operation["to"];

// Something that happens just before one of the operations asked for, or that's answered to it, which
// then isn't done.
interface Happening {
  // What it's to, and which of those that are to that, the first being 1.
  to: Asks;
  nth?: number;
  happens?: (world: World) => World;
  answer?: Answer;
}

export interface Went {
  // What came of it, or nothing where it failed.
  came: Came | undefined;
  world: World;
  // What it asked for, in order.
  asked: Asks[];
}

// What there is of the reviews on GitHub: the state of each, with what its comments say.
export function reviewsIn({ reviews }: World): string[][] {
  return reviews
    .filter(({ isDeleted }) => !isDeleted)
    .map(({ state, comments }) => [state, comments.map(({ body }) => body)].flat());
}

// Has the operations be done.
export function doing(...operations: readonly Operation[]): (world: World) => World {
  return (world) => {
    let now = world;

    for (const operation of operations) {
      now = done(now, operation, rules).world;
    }

    return now;
  };
}

// Runs it alone in the world, with what's to happen meanwhile, all of which has to.
export async function goThrough(
  { run }: Runner<Came>,
  world: World,
  ...happenings: readonly Happening[]
): Promise<Went> {
  const left = new Set(happenings);
  const asked: Asks[] = [];
  const answers: Answer[] = [];

  async function goOn(before: World): Promise<Went> {
    const now = await next(run, answers);

    if (!("asks" in now)) {
      return { came: "came" in now ? now.came : undefined, world: before, asked };
    }

    const { to } = now.asks;

    asked.push(to);

    const nth = asked.filter((each) => each === to).length;
    const happening = happenings.find((each) => each.to === to && (each.nth ?? 1) === nth);
    const here = happening?.happens?.(before) ?? before;
    const came = done(here, now.asks, rules);

    if (happening !== undefined) {
      left.delete(happening);
    }

    answers.push(happening?.answer ?? came.answer);

    const went = await goOn(happening?.answer === undefined ? came.world : here);

    return went;
  }

  const went = await goOn(world);

  if (left.size > 0) {
    throw new Error(`It never asked for ${JSON.stringify([...left])}: ${asked.join(", ")}.`);
  }

  return went;
}
