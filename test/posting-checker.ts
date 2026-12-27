import { next } from "./posting-replay";
import type { Next, Run } from "./posting-replay";
import { done, listed } from "./posting-world";
import type { Answer, Operation, Rules, World } from "./posting-world";

// Something the checker runs, whose operations it does in every order with those of others, and with
// whatever can go wrong with any of them.
export interface Runner<Came> {
  name: string;
  run: Run<Came>;
  // Whether nothing goes wrong with it, as with what a user does by hand.
  isReliable?: boolean;
}

// What came of what's run, or that it failed, or crashed.
type End<Came> = { came: Came } | { failed: true } | { crashed: true };

// What there is once some of it has run.
export interface Reached<Came> {
  world: World;
  // Of those over, by their names.
  ends: ReadonlyMap<string, End<Came>>;
  // Whether nothing GitHub was asked for can still be done, and whether everything else is over too.
  isQuiet: boolean;
  isOver: boolean;
}

export interface Case<Came> extends Partial<Rules> {
  // What's run at once, and once that's over, what's run after it, and so on.
  stages: readonly (readonly Runner<Came>[])[];
  world: World;
  // How many things can go wrong.
  faults: number;
  // Whether what GitHub was asked for in one stage is done, if it is, before the next, as where that's
  // much later.
  isDoneBetween?: boolean;
}

export interface Found {
  // How many states were looked at.
  states: number;
  // The first way found to one that's wrong, of those with the fewest steps: why it is, and what was
  // done to get there.
  wrong: { why: string; steps: string[] } | undefined;
}

// Gives each value a number, the same to one that's the same.
interface Numbered<Value> {
  numberOf: (value: Value) => number;
  at: (number: number) => Value;
}

function numbered<Value>(): Numbered<Value> {
  const values: Value[] = [];
  const numbers = new Map<string, number>();

  return {
    numberOf: (value) => {
      const key = JSON.stringify(value);
      const number = numbers.get(key) ?? values.push(value) - 1;

      numbers.set(key, number);

      return number;
    },
    at: (number) => {
      const value = values[number];

      if (value === undefined) {
        throw new Error(`No value has the number ${number}.`);
      }

      return value;
    },
  };
}

// The answers one's had: the last, and those before it, by their number.
interface Had {
  before: number;
  answer: Answer;
}

const none = -1;

interface Running {
  had: number;
  hasCrashed: boolean;
}

interface State {
  world: number;
  // Of each that's run, in the order of the stages.
  running: readonly Running[];
  // What GitHub was asked for without an answer, and can do yet.
  late: readonly Operation[];
  faults: number;
}

interface Way {
  state: State;
  said: string;
  before: Way | undefined;
}

function stepsOf(way: Way): string[] {
  return way.before === undefined ? [] : [...stepsOf(way.before), way.said];
}

const lost = { kind: "unanswered", reason: "No answer" } as const;

const refused = { kind: "refused", reason: "Refused" } as const;

// What GitHub's asked to change, which it can do though its answer never comes, or long after.
const changes = ["create", "reply", "submit", "remove", "resolve"] as const;

function changeOf(to: Operation["to"]): (typeof changes)[number] | undefined {
  return changes.find((change) => change === to);
}

// What's answered where no answer comes, or an error does, which says nothing of whether it was done.
function unanswered({ to }: Operation): Answer {
  if (to === "mine" || to === "read") {
    return { to, came: lost };
  }

  const change = changeOf(to);

  if (change === undefined) {
    return { to: "nothing" };
  }

  return change === "resolve"
    ? { to: change, came: lost }
    : { to: change, came: { kind: "unsure", failure: lost } };
}

// What's answered where GitHub refuses the change.
function refusedTo(change: (typeof changes)[number]): Answer {
  return change === "resolve"
    ? { to: change, came: refused }
    : { to: change, came: { kind: "notDone", failure: refused } };
}

// One thing that can come of what's asked.
interface Outcome {
  said: string;
  world: World;
  // None where whoever asked crashed.
  answer: Answer | undefined;
  late: readonly Operation[];
  isFault: boolean;
}

// All that can come of it, with what can go wrong.
function outcomesOf(world: World, asks: Operation, rules: Rules, canFail: boolean): Outcome[] {
  const change = changeOf(asks.to);
  const lists = asks.to === "mine" && rules.isBehind;
  const made = done(world, asks, rules);
  const fault = { world, late: [], isFault: true };
  const answer = unanswered(asks);

  const right: Outcome[] = [
    { said: "", ...made, late: [], isFault: false },
    ...(lists
      ? [
          {
            said: ", as it was before",
            world,
            answer: { to: "mine", came: listed(world.before) } as const,
            late: [],
            isFault: false,
          },
        ]
      : []),
  ];

  if (!canFail) {
    return right;
  }

  return [
    ...right,
    { ...fault, said: ", but crashes before", answer: undefined },
    { ...fault, said: ", which is never done, nor answered", answer },
    ...(change === undefined && asks.to !== "keep"
      ? []
      : [{ ...fault, said: ", which is done, but not answered", world: made.world, answer }]),
    ...(change === undefined
      ? []
      : [
          { ...fault, said: ", which is refused", answer: refusedTo(change) },
          { ...fault, said: ", which isn't answered, and can be done yet", answer, late: [asks] },
          {
            ...fault,
            said: ", and crashes, though it can be done yet",
            answer: undefined,
            late: [asks],
          },
        ]),
  ];
}

// Tries every order of what's run asks, with whatever can go wrong with any of it, as many times as
// given: it crashes, or what it asks isn't done, or is done, and isn't answered, or is only done later,
// or never. Looks at every state reached, and gives the first that's wrong.
export async function explore<Came>(
  {
    stages,
    world: first,
    faults,
    allowsSeveral = false,
    isBehind = false,
    isDoneBetween = false,
  }: Case<Came>,
  wrong: (reached: Reached<Came>) => string | undefined,
): Promise<Found> {
  const rules = { allowsSeveral, isBehind };
  const runners = stages.flatMap((stage, at) => stage.map((runner) => ({ ...runner, stage: at })));
  const worlds = numbered<World>();
  const histories = numbered<Had>();
  const nexts = new Map<string, Next<Came>>();
  const seen = new Set<string>();

  function answersIn(had: number): Answer[] {
    if (had === none) {
      return [];
    }

    const { before, answer } = histories.at(had);

    return [...answersIn(before), answer];
  }

  // What each that's started does next, once that's known, by its place.
  function nextOf(state: State, at: number): Next<Came> | { crashed: true } | undefined {
    const running = state.running[at];

    return running?.hasCrashed === true
      ? { crashed: true }
      : nexts.get(JSON.stringify([at, running?.had]));
  }

  function isOver(state: State, at: number): boolean {
    const now = nextOf(state, at);

    return now !== undefined && !("asks" in now);
  }

  function hasStarted(state: State, at: number): boolean {
    const stage = runners[at]?.stage ?? 0;

    if (isDoneBetween && stage > 0 && state.late.length > 0) {
      return false;
    }

    return runners.every((each, other) => each.stage >= stage || isOver(state, other));
  }

  // Runs those that have started as far as they've had answers, one stage after another, as whether the
  // next starts takes knowing that the one before is over.
  async function runAll(states: readonly State[], stage = 0): Promise<void> {
    const unknown = new Map<string, { run: Run<Came>; had: number }>();

    for (const state of states) {
      for (const [at, runner] of runners.entries()) {
        const running = state.running[at];
        const key = JSON.stringify([at, running?.had]);

        if (
          runner.stage === stage &&
          running?.hasCrashed === false &&
          !nexts.has(key) &&
          hasStarted(state, at)
        ) {
          unknown.set(key, { run: runner.run, had: running.had });
        }
      }
    }

    await Promise.all(
      [...unknown].map(async ([key, { run, had }]) => {
        nexts.set(key, await next(run, answersIn(had)));
      }),
    );

    if (stage < stages.length - 1) {
      await runAll(states, stage + 1);
    }
  }

  function reached(state: State): Reached<Came> {
    const ends = new Map<string, End<Came>>();

    for (const [at, { name }] of runners.entries()) {
      const now = hasStarted(state, at) ? nextOf(state, at) : undefined;

      if (now !== undefined && !("asks" in now)) {
        ends.set(name, now);
      }
    }

    const isQuiet = state.late.length === 0;

    return {
      world: worlds.at(state.world),
      ends,
      isQuiet,
      isOver: isQuiet && ends.size === runners.length,
    };
  }

  function waysFrom(way: Way): Way[] {
    const { state } = way;
    const world = worlds.at(state.world);

    const late = state.late.map((asked, at) => ({
      before: way,
      said: `GitHub does it after all: ${JSON.stringify(asked)}`,
      state: {
        ...state,
        world: worlds.numberOf(done(world, asked, rules).world),
        late: state.late.toSpliced(at, 1),
      },
    }));

    const others = runners.flatMap(({ name, isReliable = false }, at) => {
      const now = hasStarted(state, at) ? nextOf(state, at) : undefined;

      if (now === undefined || !("asks" in now)) {
        return [];
      }

      const { had = none } = state.running[at] ?? {};

      return outcomesOf(world, now.asks, rules, state.faults > 0 && !isReliable).map(
        ({ said, world: after, answer, late: more, isFault }) => ({
          before: way,
          said: `${name} asks ${JSON.stringify(now.asks)}${said}`,
          state: {
            world: worlds.numberOf(after),
            running: state.running.with(at, {
              had: answer === undefined ? had : histories.numberOf({ before: had, answer }),
              hasCrashed: answer === undefined,
            }),
            late: [...state.late, ...more],
            faults: state.faults - (isFault ? 1 : 0),
          },
        }),
      );
    });

    return [...late, ...others];
  }

  async function look(ways: readonly Way[]): Promise<Found> {
    await runAll(ways.map(({ state }) => state));

    for (const way of ways) {
      const why = wrong(reached(way.state));

      if (why !== undefined) {
        return { states: seen.size, wrong: { why, steps: stepsOf(way) } };
      }
    }

    const further: Way[] = [];

    for (const way of ways.flatMap(waysFrom)) {
      const key = JSON.stringify(way.state);

      if (!seen.has(key)) {
        seen.add(key);
        further.push(way);
      }
    }

    return further.length === 0 ? { states: seen.size, wrong: undefined } : look(further);
  }

  const found = await look([
    {
      said: "",
      before: undefined,
      state: {
        world: worlds.numberOf(first),
        running: runners.map(() => ({ had: none, hasCrashed: false })),
        late: [],
        faults,
      },
    },
  ]);

  return found;
}
