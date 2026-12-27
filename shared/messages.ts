import {
  asideFor,
  asideWith,
  asideWithout,
  eachOnce,
  isBeside,
  isLeftBehind,
  isSameMessage,
  messageFor,
  typedOn,
} from "./aside";
import type { Addressee, AsideMessage, LateMessage } from "./aside";
import { afterPosted } from "./posted-message";
import type { Review, ReviewChange } from "./review";

// What a comment written as the text says, without whitespace at either end, or undefined if it
// says nothing, which isn't kept.
export function bodyOf(text: string): string | undefined {
  const body = text.trim();

  return body === "" ? undefined : body;
}

// The review once its message says the text, for whom that's given, or else for whom it was, as long as
// it says something.
export function saying(
  { messageTo: before, ...current }: Review,
  { text, messageTo: given }: { text: string; messageTo?: Addressee | undefined },
): Review {
  const wasFor = bodyOf(current.message) === undefined ? undefined : before;
  const messageTo = bodyOf(text) === undefined ? undefined : (given ?? wasFor);
  const now = { ...current, message: text };

  return messageTo === undefined ? now : { ...now, messageTo };
}

// The messages beside a review's own.
interface Beside {
  aside: readonly AsideMessage[];
  late: readonly LateMessage[];
}

export function besideOf({ aside = [], late = [] }: Review): Beside {
  return { aside, late };
}

// The review with those beside its own message, each there once, and no others.
export function beside(
  { aside: _aside, late: _late, ...current }: Review,
  { aside, late }: Beside,
): Review {
  return {
    ...current,
    ...(aside.length > 0 && { aside: eachOnce(aside) }),
    ...(late.length > 0 && { late: eachOnce(late) }),
  };
}

// The review once its message is typed. Where that starts with what's been posted since, neither says it any
// more. Where the message says something else by then than what it was typed over, that goes on from the one beside it that says that, as where what was typed before it came late
// too, or has been set aside since, or else comes late itself.
export function typed(
  current: Review,
  { said, ...change }: Extract<ReviewChange, { kind: "message" }>,
): Review {
  const { message, posted } = current;
  const { text, messageTo: to } = change;

  if (said === undefined || said === message) {
    return saying(current, change);
  }

  if (posted !== undefined && afterPosted(said, posted) === message) {
    return saying(current, { ...change, text: afterPosted(text, posted) ?? text });
  }

  const { aside, late } = besideOf(current);
  const isNews = text !== message && bodyOf(text) !== undefined;
  const over = { said, to };

  if ([...aside, ...late].some((each) => isBeside(each, over))) {
    const now = isNews ? text : undefined;

    return beside(current, { aside: typedOn(aside, over, now), late: typedOn(late, over, now) });
  }

  if (!isNews) {
    return current;
  }

  return bodyOf(message) === undefined
    ? saying(current, change)
    : beside(current, { aside, late: [...late, messageFor(text, to)] });
}

// The review with the message that came late as its own, and its own, if it says anything, in its place.
export function withLate(current: Review, { message: used }: { message: LateMessage }): Review {
  const { message, messageTo } = current;
  const { aside, late } = besideOf(current);
  const own = bodyOf(message) === undefined ? [] : [messageFor(message, messageTo)];

  return late.some((each) => isSameMessage(each, used))
    ? beside(saying(saying(current, { text: "" }), { text: used.text, messageTo: used.to }), {
        aside,
        late: late.flatMap((each) => (isSameMessage(each, used) ? own : [each])),
      })
    : current;
}

// The review without the message that came late.
export function withoutLate(current: Review, { message }: { message: LateMessage }): Review {
  const { aside, late } = besideOf(current);

  return beside(current, { aside, late: asideWithout(late, message) });
}

// The review with its message set aside, if it's for the pull request with the number.
export function settingAside(current: Review, { to }: { to: number }): Review {
  const { message: text, messageTo } = current;
  const { aside, late } = besideOf(current);

  return messageTo === to
    ? beside(saying(current, { text: "" }), { aside: asideWith(aside, { to, text }), late })
    : current;
}

// The review with the message that was set aside for the pull request with the number as its own, unless it
// has one, but for one for another pull request, which is set aside.
export function takingBack(current: Review, { to }: { to: number }): Review {
  const { messageTo, aside: before = [] } = current;
  const back = asideFor(before, to);
  const left = isLeftBehind(messageTo, to) ? settingAside(current, { to: messageTo }) : current;

  if (back === undefined || bodyOf(left.message) !== undefined) {
    return current;
  }

  const { aside, late } = besideOf(left);

  return beside(saying(left, { text: back.text, messageTo: to }), {
    aside: asideWithout(aside, back),
    late,
  });
}

// The review without the message, set aside or not, or once it came late.
export function forgetting(current: Review, { message }: { message: AsideMessage }): Review {
  const { aside, late } = besideOf(current);
  const isOwn = current.messageTo === message.to && current.message === message.text;

  return beside(isOwn ? saying(current, { text: "" }) : current, {
    aside: asideWithout(aside, message),
    late: asideWithout(late, message),
  });
}
