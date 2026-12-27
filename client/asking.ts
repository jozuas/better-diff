// What posting the review asks first: nothing, or that it's to ask once the pull request has been read
// again, or as soon as it's known what it would post, or its question, by the key of all that it says and
// would post.
export type Asking = "nothing" | "reading" | "soon" | { key: string };

// Whether the review can be posted, with the key of all that asking first says and posting would post, or
// not, or that it isn't known yet.
export type Askable = { key: string } | "never" | "finding";

function keyOf(one: Asking | Askable): string | undefined {
  // Stryker disable next-line ConditionalExpression,LogicalOperator,StringLiteral: none of them has a key all the same.
  const isNone =
    one === "nothing" ||
    one === "reading" ||
    one === "soon" ||
    one === "never" ||
    one === "finding";

  return isNone ? undefined : one.key;
}

// The question that shows, by its key, if one does: none while it isn't known whether it's still the one
// to ask.
export function questionShown(asking: Asking, askable: Askable): string | undefined {
  const key = keyOf(asking);

  return key === keyOf(askable) ? key : undefined;
}

// Whether it's to ask, but doesn't yet.
export function isToAsk(asking: Asking): boolean {
  return asking === "reading" || asking === "soon";
}

// What's asked once that's how it can be posted, by the pull request as last read, and `isReading` while
// that's to be another: the question goes once it would be another, and what it was isn't asked again
// though it changes back.
export function askedNow(asking: Asking, askable: Askable, isReading: boolean): Asking {
  if (askable === "finding" || asking === "reading") {
    return asking;
  }

  if (asking === "soon" && askable !== "never") {
    return isReading ? asking : { key: askable.key };
  }

  return questionShown(asking, askable) === undefined ? "nothing" : asking;
}

// What pressing the button that posts the review, or Enter for it, comes to.
export interface Pressed {
  asking: Asking;
  posts: boolean;
}

// Has the pull request read again, to ask then, or answers the question that shows, once it can have been
// read, or before that, leaves it as it is, as for a press meant for what was there before it.
export function askPressed(asking: Asking, askable: Askable, isReadable: boolean): Pressed {
  if (askable === "never") {
    return { asking: "nothing", posts: false };
  }

  if (questionShown(asking, askable) === undefined) {
    return { asking: isToAsk(asking) ? asking : "reading", posts: false };
  }

  return isReadable ? { asking: "nothing", posts: true } : { asking, posts: false };
}
