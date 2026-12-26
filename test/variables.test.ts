import { once } from "node:events";

import { expect, test } from "vitest";

import { withVariable } from "./variables";

const name = "BETTER_DIFF_TESTED";

// Sets the variable, until it's told to end.
function setTo(value: string): () => Promise<void> {
  const ending = new AbortController();

  const setting = withVariable(name, value, async () => {
    await once(ending.signal, "abort");
  });

  return async () => {
    ending.abort();
    await setting;
  };
}

test("a variable is as whoever last set it has it, whoever else is done with it first", async () => {
  const endFirst = setTo("first");
  const endSecond = setTo("second");

  await endFirst();
  expect(process.env[name]).toBe("second");

  const endThird = setTo("third");

  await endThird();
  expect(process.env[name]).toBe("second");
  await endSecond();
  expect(process.env[name]).toBeUndefined();
});
