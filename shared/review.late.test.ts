import * as fc from "fast-check";
import { expect, test } from "vitest";

import { lateMessage } from "../test/aside";
import { commentBody } from "../test/comments";
import type { LateMessage } from "./aside";
import { changedBy, noReview } from "./review";
import type { Review, ReviewChange } from "./review";

const since: Review = { ...noReview, message: "Three things.", messageTo: 12 };

function typed(text: string, said: string): ReviewChange {
  return { kind: "message", text, said, messageTo: 12 };
}

const late: LateMessage = { text: "Thanks.", to: 12 };

test("a message typed over one that isn't the review's any more is kept beside that, and leaves it as it is", () => {
  expect(changedBy(since, [typed("Thanks.", "")])).toStrictEqual({ ...since, late: [late] });
  expect(
    changedBy(since, [{ kind: "message", text: "Thanks.", said: "Hm" }, typed("Fix.", "Two.")]),
  ).toStrictEqual({ ...since, late: [{ text: "Thanks." }, { text: "Fix.", to: 12 }] });
});

test("a message is kept beside the review's whatever it says it was typed over, other than what that says", () => {
  fc.assert(
    fc.property(
      commentBody.filter((said) => said !== since.message),
      (said) => {
        expect(changedBy(since, [typed("Thanks.", said)])).toStrictEqual({
          ...since,
          late: [late],
        });
      },
    ),
    { examples: [["undefined"]] },
  );
});

test("a message typed over one that isn't the review's any more is its own where it has none by then", () => {
  expect(changedBy(noReview, [typed("Thanks.", "Hm")])).toStrictEqual({
    ...noReview,
    message: "Thanks.",
    messageTo: 12,
  });
  expect(changedBy({ ...noReview, message: " \n" }, [typed("Thanks.", "Hm")])).toStrictEqual({
    ...noReview,
    message: "Thanks.",
    messageTo: 12,
  });
});

test("a message emptied, or typed as the review's own says, once that's another than it was typed over, changes nothing", () => {
  for (const text of ["", " \n", since.message]) {
    expect(changedBy(since, [typed(text, "Hm")])).toStrictEqual(since);
  }
});

test("a message typed on once it came late goes on in the one beside the review's, until it says nothing, or as that does", () => {
  const both = { ...since, late: [late, { text: "Fix.", to: 12 }] };
  const one = { ...since, late: [{ text: "Fix.", to: 12 }] };

  expect(changedBy(both, [typed("Thanks. Two", "Thanks.")])).toStrictEqual({
    ...since,
    late: [
      { text: "Thanks. Two", to: 12 },
      { text: "Fix.", to: 12 },
    ],
  });
  expect(changedBy(both, [typed(" ", "Thanks.")])).toStrictEqual(one);
  expect(changedBy(both, [typed(since.message, "Thanks.")])).toStrictEqual(one);
  expect(changedBy({ ...since, late: [late] }, [typed("", "Thanks.")])).toStrictEqual(since);
});

test("a message that came late, for nobody that's known, is typed on by a client that says whom it's for", () => {
  expect(
    changedBy({ ...since, late: [{ text: "Thanks." }] }, [typed("Thanks. Two", "Thanks.")]),
  ).toStrictEqual({ ...since, late: [{ text: "Thanks. Two" }] });
});

test("a message typed on once it's been set aside, as another was started for another pull request, goes on there", () => {
  const aside = [{ to: 12, text: "Thanks." }];
  const elsewhere: Review = { ...noReview, message: "Hm", messageTo: 13, aside };

  expect(changedBy(elsewhere, [typed("Thanks. Two", "Thanks.")])).toStrictEqual({
    ...elsewhere,
    aside: [{ to: 12, text: "Thanks. Two" }],
  });
  expect(
    changedBy(elsewhere, [
      { kind: "message", text: "Thanks. Two", said: "Thanks.", messageTo: "agent" },
    ]),
  ).toStrictEqual({ ...elsewhere, late: [{ text: "Thanks. Two", to: "agent" }] });
  expect(
    changedBy(elsewhere, [{ kind: "message", text: "Thanks. Two", said: "Thanks." }]),
  ).toStrictEqual({ ...elsewhere, aside: [{ to: 12, text: "Thanks. Two" }] });
});

test("one that came late becomes the review's, for whom it was, and the review's takes its place, but where that says nothing", () => {
  const more = { text: "Fix.", to: 13 };
  const use: ReviewChange = { kind: "useLate", message: late };

  expect(changedBy({ ...since, late: [late, more] }, [use])).toStrictEqual({
    ...noReview,
    message: "Thanks.",
    messageTo: 12,
    late: [{ text: "Three things.", to: 12 }, more],
  });
  expect(changedBy({ ...noReview, message: "\n", late: [late, more] }, [use])).toStrictEqual({
    ...noReview,
    message: "Thanks.",
    messageTo: 12,
    late: [more],
  });

  const unknown = { text: "Thanks." };

  expect(
    changedBy({ ...since, late: [unknown] }, [{ kind: "useLate", message: unknown }]),
  ).toStrictEqual({ ...noReview, message: "Thanks.", late: [{ text: "Three things.", to: 12 }] });
  expect(changedBy({ ...noReview, message: "Hm", late: [late] }, [use])).toStrictEqual({
    ...noReview,
    message: "Thanks.",
    messageTo: 12,
    late: [{ text: "Hm" }],
  });
});

test("one that isn't there any more, as another client had it be the review's, or deleted it, doesn't become the review's again", () => {
  const other = { text: "Thanks.", to: 13 };

  for (const kind of ["useLate", "deleteLate"] as const) {
    expect(changedBy(since, [{ kind, message: late }])).toStrictEqual(since);
    expect(changedBy({ ...since, late: [other] }, [{ kind, message: late }])).toStrictEqual({
      ...since,
      late: [other],
    });
  }
});

// The review once each of those that came late, picked in turn, is its own.
function withEach(review: Review, picks: readonly number[]): Review {
  const [pick, ...rest] = picks;
  const message = pick === undefined ? undefined : review.late?.at(pick % review.late.length);

  return message === undefined
    ? review
    : withEach(changedBy(review, [{ kind: "useLate", message }]), rest);
}

function textsOf({ message, late: beside = [] }: Review): string[] {
  return [message, ...beside.map(({ text }) => text)].toSorted();
}

test("having each that came late be the review's in turn loses none of them, nor the review's own", () => {
  const saying = lateMessage.filter(({ text }) => text.trim() !== "");
  const all = fc.uniqueArray(saying, { selector: ({ text }) => text, maxLength: 5 });

  fc.assert(
    fc.property(all, fc.array(fc.nat()), (beside, picks) => {
      const before: Review = { ...since, late: beside };

      expect(textsOf(withEach(before, picks))).toStrictEqual(textsOf(before));
    }),
  );
});

test("one that came late is deleted alone, and leaves what's set aside as it is", () => {
  const aside = [{ to: 13, text: "Hm" }];
  const deleted: ReviewChange = { kind: "deleteLate", message: late };

  expect(changedBy({ ...since, aside, late: [late, { text: "Fix." }] }, [deleted])).toStrictEqual({
    ...since,
    aside,
    late: [{ text: "Fix." }],
  });
  expect(changedBy({ ...since, aside, late: [late] }, [deleted])).toStrictEqual({
    ...since,
    aside,
  });
});

// Each of the texts typed over the one before, from none.
function typing(texts: readonly string[]): ReviewChange[] {
  return texts.map((text, at) => typed(text, texts[at - 1] ?? ""));
}

test("a message for a pull request that came late is deleted with those set aside for it", () => {
  const all = { ...since, aside: [{ to: 12, text: "Thanks." }], late: [late, { text: "Thanks." }] };

  expect(changedBy(all, [{ kind: "forget", message: { to: 12, text: "Thanks." } }])).toStrictEqual({
    ...since,
    late: [{ text: "Thanks." }],
  });
});

test("of two messages typed over the same one, on two clients, neither is lost, though each is typed on after that", () => {
  const texts = fc.array(commentBody, { maxLength: 3 });

  fc.assert(
    fc.property(texts, texts, (one, other) => {
      const [here, there] = [
        [...one, "Here"],
        [...other.map((text) => `${text}!`), "There"],
      ];

      expect(changedBy(noReview, [...typing(here), ...typing(there)])).toStrictEqual({
        ...noReview,
        message: "Here",
        messageTo: 12,
        late: [{ text: "There", to: 12 }],
      });
    }),
  );
});
