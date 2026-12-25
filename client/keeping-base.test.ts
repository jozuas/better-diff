import * as fc from "fast-check";
import { expect, test } from "vitest";

import { isTold, onceTold } from "./keeping-base";

const branch = fc.constantFrom("refs/heads/fix-login", "refs/heads/feature", "refs/heads/数");
const base = fc.constantFrom("refs/heads/main", "refs/heads/feature", "refs/remotes/origin/main");
const bases = fc.dictionary(branch, base);

const picked = fc.record({
  base: fc.constantFrom("default", "worktree", "refs/heads/feature", "1234abcd"),
  head: fc.constantFrom("default", "worktree", "refs/heads/feature", "1234abcd"),
});

// When the host answers, and how long after it the tab is told of the bases, in milliseconds.
const answers = fc.integer({ min: 0, max: 2 ** 40 });
const soon = fc.integer({ min: 0, max: 10_000 });

test("a tab is told of the base kept once the bases it's told of have it for its branch, whatever they have for others", () => {
  fc.assert(
    fc.property(branch, base, bases, answers, soon, (of, kept, before, answered, after) => {
      const told = { ...before, [of]: kept };

      expect(isTold({ branch: of, base: kept }, answered, told, answered + after)).toBe(true);
    }),
  );
});

test("until the bases a tab is told of have the one kept, it isn't told of it, however long that takes", () => {
  fc.assert(
    fc.property(branch, base, bases, answers, fc.nat(), (of, kept, before, answered, after) => {
      fc.pre(before[of] !== kept);

      expect(isTold({ branch: of, base: kept }, answered, before, answered + after)).toBe(false);
    }),
  );
});

test("bases told of more than 10 seconds after the host answered aren't its telling of the one kept, as another client can have kept it since", () => {
  fc.assert(
    fc.property(branch, base, answers, fc.nat(), (of, kept, answered, more) => {
      const now = answered + 10_001 + more;

      expect(isTold({ branch: of, base: kept }, answered, { [of]: kept }, now)).toBe(false);
    }),
  );
});

test("a base forgotten is none a tab waits to be told of, as it goes on with what it picked", () => {
  fc.assert(
    fc.property(branch, bases, answers, soon, (of, told, answered, after) => {
      expect(isTold({ branch: of, base: null }, answered, told, answered + after)).toBe(false);
    }),
  );
});

test("once told of the base kept, a tab compares with the default base, which it is then, and with the same head", () => {
  fc.assert(
    fc.property(picked, picked, ({ base: from, head }, { head: since }) => {
      const kept = { branch: "refs/heads/fix-login", base: "refs/heads/main" };
      const now = { base: from, head: since };

      expect(onceTold(now, { kept, picked: { base: from, head } })).toStrictEqual({
        base: "default",
        head: since,
      });
    }),
  );
});

test("a base picked while a tab waits to be told of the one kept stays picked", () => {
  fc.assert(
    fc.property(picked, picked, (before, now) => {
      fc.pre(before.base !== now.base);

      const kept = { branch: "refs/heads/fix-login", base: "refs/heads/main" };

      expect(onceTold(now, { kept, picked: before })).toStrictEqual(now);
    }),
  );
});
