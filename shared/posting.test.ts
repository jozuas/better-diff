import { expect, test } from "vitest";

import { settlePostingRpc } from "./posting";

const asked = {
  workspace: "w",
  pullRequest: {
    host: "github.com",
    repository: "ada/app",
    number: 1,
    branch: "a",
    base: "b",
    isGitHub: true,
  },
};

test.each(["0f-a", "a.b", ".a", "a.", "a\n", ""])(
  "an attempt is told apart by hexadecimal digits and hyphens alone: %j",
  (attempt) => {
    expect(settlePostingRpc.input.safeParse({ ...asked, attempt }).success).toBe(
      attempt === "0f-a",
    );
  },
);
