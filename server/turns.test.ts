import { expect, test } from "vitest";

import { turns } from "./turns";

interface Asked {
  directory: string;
  name: string;
}

// Requests answered as the test says, first and after them, and what's been asked, in order.
function answering() {
  const { first, after } = turns();
  const asked: string[] = [];
  const answers = new Map<string, { resolve: () => void; reject: (error: Error) => void }>();

  async function answer({ name }: Asked): Promise<string> {
    asked.push(name);

    await new Promise<void>((resolve, reject) => {
      answers.set(name, { resolve, reject });
    });

    return `${name} answered`;
  }

  return {
    asked,
    first: first(answer),
    after: after(answer),
    resolve: (name: string) => {
      answers.get(name)?.resolve();
    },
    reject: (name: string) => {
      answers.get(name)?.reject(new Error(name));
    },
  };
}

// Waits until everything that can go on has.
async function settled(): Promise<void> {
  await new Promise((resolve) => {
    setImmediate(resolve);
  });
}

test("a request waits for each of the first that reached the server before it, whether or not they can be answered", async () => {
  const { asked, first, after, resolve, reject } = answering();
  const one = first({ directory: "repo", name: "one" });
  const two = first({ directory: "repo", name: "two" });
  const last = after({ directory: "repo", name: "last" });

  await settled();
  resolve("one");
  await settled();

  expect(asked).toStrictEqual(["one", "two"]);

  reject("two");

  await expect(one).resolves.toBe("one answered");
  await expect(two).rejects.toThrow("two");

  await settled();

  expect(asked).toStrictEqual(["one", "two", "last"]);

  resolve("last");

  await expect(last).resolves.toBe("last answered");
});

test("a request waits for none about another directory, nor any that's answered already, or reaches the server after it", async () => {
  const { asked, first, after, resolve } = answering();
  const answered = first({ directory: "repo", name: "answered" });

  resolve("answered");
  await answered;
  void first({ directory: "other", name: "other" });
  void after({ directory: "repo", name: "last" });
  void first({ directory: "repo", name: "later" });
  await settled();

  expect(asked.toSorted()).toStrictEqual(["answered", "last", "later", "other"]);
});
