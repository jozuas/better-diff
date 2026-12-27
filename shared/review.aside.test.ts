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

test("setting messages aside loses none, whatever's written after each", () => {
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
            { kind: "message" as const, text, messageTo: to },
          ]),
        );

        expect(messagesOf(now)).toStrictEqual(expect.arrayContaining(written));
      },
    ),
  );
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
  const others = reviewChange.filter(({ kind }) => !["setAside", "forget"].includes(kind));
  const aside = [{ to: 12, text: "Hm" }];

  fc.assert(
    fc.property(fc.array(others, { maxLength: 4 }), commentBody, (changes, message) => {
      expect(changedBy({ ...noReview, message, aside }, changes).aside).toStrictEqual(aside);
    }),
  );
});
