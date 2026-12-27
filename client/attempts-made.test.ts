import { expect, test } from "vitest";

import { attemptsMade } from "./attempts-made";

interface End {
  told: { said: string } | undefined;
}

test("what came of an attempt is for the panel that made it to say, from when it starts, unless it ends with nothing told, and what's been said of another isn't for any", async () => {
  const { make, isOthers, said } = attemptsMade();
  const during: boolean[] = [];

  async function endWith(id: string, end: End): Promise<End> {
    const ended = await make(id, async () => {
      during.push(isOthers(id));
      await Promise.resolve();

      return end;
    });

    return ended;
  }

  const posted: End = { told: { said: "Posted 1 comment." } };

  await expect(endWith("told", posted)).resolves.toBe(posted);
  await endWith("unsettled", { told: undefined });
  said("heard");

  expect(during).toStrictEqual([false, false]);
  expect(["told", "heard", "unsettled", "another", null].map(isOthers)).toStrictEqual([
    false,
    false,
    true,
    true,
    true,
  ]);
});
