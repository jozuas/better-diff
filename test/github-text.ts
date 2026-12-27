import * as fc from "fast-check";

// What someone writes on GitHub, all of which gh gives as GitHub does, but for control characters.
export const gitHubText = fc.string({
  unit: fc.oneof(
    fc.constantFrom("\r", "\n", "\t", " ", "<", '"', "\\", "\u{2028}"),
    fc.string({ unit: "grapheme", minLength: 1, maxLength: 1 }),
  ),
  minLength: 1,
});
