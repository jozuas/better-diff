import * as fc from "fast-check";

import type { Addressee, AsideMessage, LateMessage } from "../shared/aside";
import type { ReviewChange } from "../shared/review";

// The number of a pull request: few, so that messages are often for the same one.
const pullNumber = fc.constantFrom(12, 13);

// Whom a review's message is for.
export const addressee = fc.constantFrom<Addressee[]>("agent", 12, 13);

// What one says: often the same as another.
const text = fc.oneof(
  fc.constantFrom("Hm", "Fix."),
  fc.string({ unit: "binary", minLength: 1, maxLength: 10 }),
);

// A message for a pull request, as one's set aside.
export const asideMessage: fc.Arbitrary<AsideMessage> = fc.record(
  { to: pullNumber, text },
  { noNullPrototype: true },
);

// A message that came late.
export const lateMessage: fc.Arbitrary<LateMessage> = fc.record(
  { text, to: addressee },
  { requiredKeys: ["text"], noNullPrototype: true },
);

// A change of the messages beside the review's own, or of that by them.
export const asideChange: fc.Arbitrary<ReviewChange> = fc.oneof(
  fc.record(
    { kind: fc.constantFrom("setAside" as const, "takeBack" as const), to: pullNumber },
    { noNullPrototype: true },
  ),
  fc.record(
    { kind: fc.constant("forget" as const), message: asideMessage },
    { noNullPrototype: true },
  ),
  fc.record(
    { kind: fc.constantFrom("useLate" as const, "deleteLate" as const), message: lateMessage },
    { noNullPrototype: true },
  ),
);
