import * as fc from "fast-check";
import { expect, test } from "vitest";

import { asideMessage } from "../test/aside";
import { commentBody, reviewChange } from "../test/comments";
import { isLeftBehind } from "./aside";
import type { AsideMessage } from "./aside";
import { changedBy, noReview } from "./review";
import type { Review } from "./review";

const { none } = { none: undefined };

const started: Review = { ...noReview, message: "Hm", messageTo: 12 };

// The messages of the review, its own and those set aside.
function messagesOf({ message, messageTo, aside = [] }: Review): AsideMessage[] {
  return isLeftBehind(messageTo, none) ? [...aside, { to: messageTo, text: message }] : aside;
}

test("a message set aside leaves the review without one, until another's written, and stays beside that", () => {
  const aside = [{ to: 12, text: "Hm" }];
  const now = changedBy(started, [{ kind: "setAside", to: 12 }]);

  expect(now).toStrictEqual({ ...noReview, aside });
  expect(changedBy(now, [{ kind: "message", text: "Fix.", messageTo: "agent" }])).toStrictEqual({
    ...noReview,
    message: "Fix.",
    messageTo: "agent",
    aside,
  });
});

test("only the message for the pull request given is set aside", () => {
  const { messageTo: _nobody, ...unknown } = started;
  const agents: Review = { ...started, messageTo: "agent" };

  expect(changedBy(started, [{ kind: "setAside", to: 13 }])).toStrictEqual(started);
  expect(changedBy(agents, [{ kind: "setAside", to: 12 }])).toStrictEqual(agents);
  expect(changedBy(unknown, [{ kind: "setAside", to: 12 }])).toStrictEqual(unknown);
});

test("setting messages aside, and taking them back, loses none, whatever's written after each", () => {
  fc.assert(
    fc.property(
      fc.array(
        asideMessage.filter(({ text }) => text.trim() !== ""),
        { maxLength: 6 },
      ),
      (written) => {
        const now = changedBy(
          noReview,
          written.flatMap(({ to, text }) => [
            { kind: "setAside" as const, to: 12 },
            { kind: "setAside" as const, to: 13 },
            { kind: "takeBack" as const, to },
            { kind: "setAside" as const, to },
            { kind: "message" as const, text, messageTo: to },
            { kind: "takeBack" as const, to: 12 },
          ]),
        );

        expect(messagesOf(now)).toStrictEqual(expect.arrayContaining(written));
      },
    ),
  );
});

const takesBack = { kind: "takeBack", to: 12 } as const;

test("a review without a message has the one last set aside for a pull request again", () => {
  const other = { to: 13, text: "Hm" };
  const aside = [{ to: 12, text: "Hm" }, { to: 12, text: "Fix." }, other];

  expect(changedBy({ ...noReview, aside }, [takesBack])).toStrictEqual({
    ...noReview,
    message: "Fix.",
    messageTo: 12,
    aside: [{ to: 12, text: "Hm" }, other],
  });
  expect(changedBy({ ...noReview, message: " \n", aside: [other] }, [takesBack])).toStrictEqual({
    ...noReview,
    message: " \n",
    aside: [other],
  });
});

test("a message for another pull request is set aside as one set aside is the review's again, and stays where none is", () => {
  const forOther: Review = { ...started, messageTo: 13 };
  const aside = [{ to: 12, text: "Fix." }];

  expect(changedBy({ ...forOther, aside }, [takesBack])).toStrictEqual({
    ...started,
    message: "Fix.",
    aside: [{ to: 13, text: "Hm" }],
  });
  expect(changedBy(forOther, [takesBack])).toStrictEqual(forOther);
});

test("a message set aside stays so while the review has one for the same pull request, for an agent, or for whom it isn't known", () => {
  const { messageTo: _nobody, ...unknown } = started;
  const aside = [{ to: 12, text: "Fix." }];

  for (const now of [started, { ...started, messageTo: "agent" as const }, unknown]) {
    expect(changedBy({ ...now, aside }, [takesBack])).toStrictEqual({ ...now, aside });
  }
});

test("a message for a pull request is deleted wherever it is, and no other", () => {
  const other = { to: 13, text: "Hm" };
  const message = { to: 12, text: "Hm" };

  expect(changedBy(started, [{ kind: "forget", message }])).toStrictEqual(noReview);
  expect(
    changedBy({ ...started, aside: [message, other] }, [{ kind: "forget", message }]),
  ).toStrictEqual({ ...noReview, aside: [other] });
  expect(
    changedBy({ ...started, aside: [other] }, [{ kind: "forget", message: other }]),
  ).toStrictEqual(started);
  expect(changedBy(started, [{ kind: "forget", message: { to: 12, text: "Fix." } }])).toStrictEqual(
    started,
  );
});

test("what's set aside stays so whatever else changes", () => {
  const others = reviewChange.filter(
    ({ kind }) => !["setAside", "takeBack", "forget"].includes(kind),
  );

  // Longer than any that's typed over.
  const aside = [{ to: 12, text: "Three things before it goes in." }];

  fc.assert(
    fc.property(fc.array(others, { maxLength: 4 }), commentBody, (changes, message) => {
      expect(changedBy({ ...noReview, message, aside }, changes).aside).toStrictEqual(aside);
    }),
  );
});
