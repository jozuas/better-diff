import { expect, test } from "vitest";

import type { BarAt } from "./focus";
import type { CommandIn } from "./keymap";
import { overviewCommand } from "./overview-keys";
import type { OverviewKeys } from "./overview-keys";

function recorder(part: number) {
  const done: string[] = [];

  function record(name: string): () => void {
    return () => {
      done.push(name);
    };
  }

  const keys: OverviewKeys = {
    part,
    focus: {
      toBarBy: (from: BarAt, step) => {
        done.push(`bar ${from.join(",")} ${step}`);
      },
      toFileBy: (from: BarAt, step) => {
        done.push(`file ${from.join(",")} ${step}`);
      },
      toSidebarFrom: (file) => {
        done.push(`sidebar from ${file?.path}`);
      },
    },
    onMore: record("more"),
    onSince: record("since"),
    onGitHub: record("GitHub"),
  };

  return { done, keys };
}

test.each<[CommandIn<"overview">, string]>([
  ["down", "bar -1,2 1"],
  ["up", "bar -1,2 -1"],
  ["fileDown", "file -1,2 1"],
  ["fileUp", "file -1,2 -1"],
  ["out", "sidebar from undefined"],
  ["into", "since"],
  ["more", "more"],
  ["onGitHub", "GitHub"],
])("in a part of a pull request's overview, %s does %s", (command, did) => {
  const { done, keys } = recorder(2);

  expect(overviewCommand(command, keys)).toBe(true);
  expect(done).toStrictEqual([did]);
});

test("in a part whose text all shows, E does nothing, nor does → while nothing's changed since the viewer's review", () => {
  const { done, keys } = recorder(0);
  const without = { ...keys, onMore: undefined, onSince: undefined };

  expect(overviewCommand("more", without)).toBe(true);
  expect(overviewCommand("into", without)).toBe(true);
  expect(done).toStrictEqual([]);
});
