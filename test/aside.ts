import * as fc from "fast-check";

import type { AsideMessage } from "../shared/aside";
import type { ReviewChange } from "../shared/review";

// The number of a pull request: few, so that messages are often for the same one.
const pullNumber = fc.constantFrom(12, 13);

// A message for a pull request, as one's set aside: often saying the same as another.
export const asideMessage: fc.Arbitrary<AsideMessage> = fc.record(
  {
    to: pullNumber,
    text: fc.oneof(
      fc.constantFrom("Hm", "Fix."),
      fc.string({ unit: "binary", minLength: 1, maxLength: 10 }),
    ),
  },
  { noNullPrototype: true },
);

// A change of the messages set aside, or of the review's own by them.
export const asideChange: fc.Arbitrary<ReviewChange> = fc.oneof(
  fc.record(
    { kind: fc.constantFrom("setAside" as const, "takeBack" as const), to: pullNumber },
    { noNullPrototype: true },
  ),
  fc.record(
    { kind: fc.constant("forget" as const), message: asideMessage },
    { noNullPrototype: true },
  ),
);
