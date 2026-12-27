import { expect, test, vi } from "vitest";

import { reading } from "../test/pull-request-read";
import type { IsOwn, Keep } from "../test/pull-request-read";

const gitRuntime = { currentBranch: "fix-login" };

const open = {
  number: 12,
  url: "https://GitHub.com/Ada/App/pull/12",
  state: "open",
  baseRefName: "next",
  repoOwner: "Ada",
  repoName: "App",
};

// Another pull request, in another repository, so that GitHub isn't asked whether they're of one branch.
const elsewhere = { ...open, url: "https://github.com/ada/other/pull/12", repoName: "other" };

const found = { gitRuntime, githubRuntime: { pullRequest: open } };
const signedOut = { featuresEnabled: false, pullRequest: null, error: null };
const hasNone = { featuresEnabled: true, pullRequest: null, error: null };
const key = "better-diff.own-pull";

// What's been kept of whose the pull request is, one after another.
function keptOf(keep: ReturnType<typeof vi.fn<Keep>>) {
  return keep.mock.calls.flatMap(([patch]) => (key in patch ? [patch[key]] : []));
}

test("whose the pull request is is said once it's been read, and kept on the workspace, once each time that changes", async () => {
  const isOwn = vi.fn<IsOwn>();
  const keep = vi.fn<Keep>().mockResolvedValue();
  const { read } = reading(isOwn, keep);

  await expect(read(found)).resolves.not.toHaveProperty("isOwn");
  expect(keptOf(keep)).toStrictEqual([]);

  isOwn.mockReturnValue(true);

  await expect(Promise.all([read(found), read(found)])).resolves.toMatchObject([
    { isOwn: true },
    { isOwn: true },
  ]);

  isOwn.mockReturnValue(false);

  await expect(read(found)).resolves.toMatchObject({ isOwn: false });
  expect(keptOf(keep)).toStrictEqual([
    { pull: "github.com/Ada/App#12", isOwn: true },
    { pull: "github.com/Ada/App#12", isOwn: false },
  ]);
});

test.each([true, false])(
  "whether the pull request is the viewer's is known of what the workspace keeps, once the plugin's server starts anew, as %s",
  async (isIt) => {
    const isOwn = vi.fn<IsOwn>().mockReturnValue(isIt);
    const { read, restart } = reading(isOwn);

    await read(found);
    restart();
    isOwn.mockReset();

    await expect(read(found)).resolves.toMatchObject({ isOwn: isIt });
    await expect(
      read({ gitRuntime, githubRuntime: { pullRequest: elsewhere } }),
    ).resolves.not.toHaveProperty("isOwn");
  },
);

test("a pull request is read, with whose it is, though the workspace can't keep that", async () => {
  const keep = vi.fn<Keep>().mockResolvedValueOnce().mockRejectedValue(new Error("Gone"));

  await expect(reading(() => true, keep).read(found)).resolves.toMatchObject({
    pullRequest: { number: 12 },
    isOwn: true,
  });
});

test("whose the pull request is is known while Paseo can't ask for it, and of none while there's none", async () => {
  const { read } = reading(() => true);
  const { pullRequest } = await read(found);

  await expect(read({ gitRuntime, githubRuntime: signedOut })).resolves.toStrictEqual({
    read: true,
    pullRequest,
    isKept: true,
    before: [],
    isOwn: true,
  });
  await expect(read({ gitRuntime, githubRuntime: hasNone })).resolves.toStrictEqual({
    read: true,
    pullRequest: null,
    isKept: false,
    before: [],
  });
});
