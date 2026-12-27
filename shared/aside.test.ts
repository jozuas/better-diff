import * as fc from "fast-check";
import { expect, test } from "vitest";

import { asideMessage, lateMessage } from "../test/aside";
import { asideWith, asideWithout, eachOnce, isLeftBehind } from "./aside";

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

test("messages listed once each are those there, in the order each came first", () => {
  const messages = fc.array(lateMessage, { maxLength: 6 });

  fc.assert(
    fc.property(messages, (all) => {
      const once = eachOnce(all);

      expect(new Set(once.map((each) => JSON.stringify(each)))).toStrictEqual(
        new Set(all.map((each) => JSON.stringify(each))),
      );
      expect(once).toHaveLength(
        new Set(all.map(({ text, to }) => JSON.stringify([text, to]))).size,
      );
      expect(all.filter((each) => once.includes(each))).toStrictEqual(once);
    }),
    { examples: [[[{ text: "Hm" }, { text: "Hm", to: 12 }, { text: "Hm" }]]] },
  );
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
