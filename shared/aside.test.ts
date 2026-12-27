import * as fc from "fast-check";
import { expect, test } from "vitest";

import { asideMessage } from "../test/aside";
import { asideWith, asideWithout, isLeftBehind } from "./aside";

const several = fc.array(asideMessage, { maxLength: 5 });

test("a message set aside is there once, after the others, which stay in their order", () => {
  fc.assert(
    fc.property(several, asideMessage, (aside, message) => {
      const after = asideWith(aside, message);

      expect(after.at(-1)).toStrictEqual(message);
      expect(after.slice(0, -1)).toStrictEqual(asideWithout(aside, message));
      expect(new Set([...aside, message].map((each) => JSON.stringify(each)))).toStrictEqual(
        new Set(after.map((each) => JSON.stringify(each))),
      );
    }),
  );
});

test("a message set aside is deleted by whom it's for and what it says", () => {
  const same = { to: 12, text: "Hm" };

  const others = [
    { to: 13, text: "Hm" },
    { to: 12, text: "Fix." },
  ];

  expect(asideWithout([same, ...others, same], same)).toStrictEqual(others);
});

test("a message is left behind where it's for another pull request than the branch has, but not one for an agent, or for nobody that's known", () => {
  const { nobody } = { nobody: undefined };

  expect([
    isLeftBehind(12, 13),
    isLeftBehind(12, nobody),
    isLeftBehind(12, 12),
    isLeftBehind("agent", 12),
    isLeftBehind("agent", nobody),
    isLeftBehind(nobody, 12),
  ]).toStrictEqual([true, true, false, false, false, false]);
});
