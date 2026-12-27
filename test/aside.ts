import * as fc from "fast-check";

import type { AsideMessage } from "../shared/aside";

// The number of a pull request: few, so that messages are often for the same one.
export const pullNumber = fc.constantFrom(12, 13);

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
