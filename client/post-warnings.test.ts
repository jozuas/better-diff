import { expect, test } from "vitest";

import { postable } from "../test/posting";
import { postWarnings } from "./post-warnings";
import type { PostFacts } from "./post-warnings";

function warnings(state: PostFacts["read"]["state"], left: PostFacts["review"]["left"]): string[] {
  return postWarnings({ read: { state }, review: postable({ left }) });
}

test("the question asked before a review's posted warns of a pull request that isn't open any more", () => {
  expect(warnings("open", [])).toStrictEqual([]);
  expect(warnings("merged", [])).toStrictEqual(["It's merged already"]);
  expect(warnings("closed", [])).toStrictEqual(["It's closed"]);
});

test("the question asked before a review's posted says how many comments it leaves pending, where it does", () => {
  expect(warnings("open", ["gone"])).toStrictEqual(["1 comment can't be posted and stays pending"]);
  expect(warnings("merged", ["gone", "unpushed"])).toStrictEqual([
    "It's merged already",
    "2 comments can't be posted and stay pending",
  ]);
});
