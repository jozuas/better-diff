import { chmodSync, existsSync, readFileSync } from "node:fs";
import { delimiter, join } from "node:path";

import * as fc from "fast-check";
import { afterEach, expect, test } from "vitest";

import { commit, hashOf } from "../test/commits";
import {
  besidePacks,
  commitIn,
  insteadOfHost,
  processGroup,
  pullRequest,
  pullUrl,
  withPullRemote,
  withServer,
} from "../test/pull-remote";
import { inDirectory, inRepository, runGit, timeout, writeFile } from "../test/repository";
import { withSubmodule } from "../test/submodules";
import { fetchCommits, pullBaseOf } from "./pull-commits";

const environment = { ...process.env };

afterEach(() => {
  process.env = { ...environment };
});

// Config of the user's that has a fetch do more than bring what it's asked for: move remote branches,
// bring tags, or prune either, write where the branches are, or look after the repository once it's
// done.
const meddling = [
  [`remote.${pullUrl}.fetch`, "+refs/heads/*:refs/remotes/theirs/*"],
  [`remote.${pullUrl}.tagOpt`, "--tags"],
  ["fetch.prune", "true"],
  ["fetch.pruneTags", "true"],
  ["fetch.writeCommitGraph", "true"],
  ["fetch.unpackLimit", "1000"],
  ["core.logAllRefUpdates", "always"],
  ["protocol.version", "0"],
  ["maintenance.commit-graph.enabled", "true"],
  ["maintenance.commit-graph.auto", "-1"],
  ["maintenance.autoDetach", "false"],
] as const;

// A hook that leaves a file in the git directory once it's run.
function leaveHook(repository: string, name: string): void {
  writeFile(repository, `.git/hooks/${name}`, '#!/bin/sh\ntouch "$GIT_DIR/hook-ran"\n');
  chmodSync(join(repository, ".git", "hooks", name), 0o755);
}

test(
  "fetching a pull request's commits brings them, though no ref of its repository has them, and changes nothing else of the repository's, no ref, tag, reflog or FETCH_HEAD, whatever the user's config says and hooks do",
  async () => {
    // Has git look after the repository where its config says to, which tests otherwise turn off.
    process.env["GIT_CONFIG_COUNT"] = "0";

    await fc.assert(
      fc.asyncProperty(
        fc.subarray([...meddling]),
        fc.subarray(["reference-transaction"]),
        async (config, hooks) => {
          await withPullRemote(async (remote, repository) => {
            const base = commitIn(remote, "base\n");
            const head = commitIn(remote, "head\n", [base]);
            const replaced = commitIn(remote, "replaced\n", [base]);

            runGit(remote, ["update-ref", "refs/heads/main", base]);
            runGit(remote, ["tag", "v1", base]);
            writeFile(repository, "b.txt", "mine\n");
            commit(repository);
            runGit(repository, ["update-ref", "refs/remotes/theirs/main", "HEAD"]);
            runGit(repository, ["tag", "mine"]);
            writeFile(repository, ".git/FETCH_HEAD", "as last fetched\n");

            for (const [key, value] of config) {
              runGit(repository, ["config", key, value]);
            }

            for (const name of hooks) {
              leaveHook(repository, name);
            }

            const before = besidePacks(repository);

            await expect(
              fetchCommits(repository, pullRequest, [head, base, replaced]),
            ).resolves.toBeNull();

            expect(besidePacks(repository)).toStrictEqual(before);
            expect(
              [head, base, replaced].map((hash) =>
                runGit(repository, ["show", "--format=%s", "--no-patch", hash]),
              ),
            ).toStrictEqual(["head\n", "base\n", "replaced\n"]);
          });
        },
      ),
      { numRuns: 30, examples: [[[...meddling], ["reference-transaction"]]] },
    );
  },
  timeout,
);

test("commits that are all here are never asked for", async () => {
  await inRepository(async (repository) => {
    insteadOfHost(repository, "file:///nowhere/");
    writeFile(repository, "a.txt", "a\n");

    const head = commit(repository);

    await expect(fetchCommits(repository, pullRequest, [head, head])).resolves.toBeNull();
    await expect(fetchCommits(repository, pullRequest, [])).resolves.toBeNull();
  });
});

test("a commit the host hasn't any more is why, and leaves the others to be fetched", async () => {
  await withPullRemote(async (remote, repository) => {
    const head = commitIn(remote, "head\n");
    const gone = "1".repeat(40);
    const lost = "2".repeat(40);

    const reason = await fetchCommits(repository, pullRequest, [gone, head, lost]);

    expect(reason).toContain(`not our ref ${gone}`);
    expect(hashOf(repository, head)).toBe(head);
  });
});

test("a host that can't be reached is why nothing's fetched", async () => {
  await inRepository(async (repository) => {
    insteadOfHost(repository, "file:///nowhere/");

    await expect(fetchCommits(repository, pullRequest, ["1".repeat(40)])).resolves.toMatch(
      /nowhere\/owner\/name\.git/u,
    );
  });
});

test("a host that never answers is given up on, and is why nothing's fetched", async () => {
  await withServer(
    () => {},
    async (address) => {
      await inRepository(async (repository) => {
        insteadOfHost(repository, address);

        const started = performance.now();
        const reason = await fetchCommits(repository, pullRequest, ["1".repeat(40)], 300);

        expect(reason).toBe("github.com didn't answer in time");
        expect(performance.now() - started).toBeLessThan(4000);
      });
    },
  );
});

test("a repository cloned without its files' versions has a pull request's commits fetched with theirs", async () => {
  await withPullRemote(async (remote, _, address) => {
    // Long enough that the host sends the one as what it changes of the other.
    const lines = Array.from({ length: 200 }, (__, at) => `line ${String(at)}\n`).join("");
    const base = commitIn(remote, lines);
    const head = commitIn(remote, `${lines}head\n`, [base]);

    runGit(remote, ["update-ref", "refs/heads/main", base]);
    runGit(remote, ["config", "uploadpack.allowFilter", "true"]);

    await inDirectory(async (directory) => {
      const cloning = ["--quiet", "--no-checkout", "--filter=blob:none", `file://${remote}`];
      const clone = join(directory, "clone");

      runGit(directory, ["clone", ...cloning, clone]);
      insteadOfHost(clone, address);

      await expect(fetchCommits(clone, pullRequest, [head])).resolves.toBeNull();
      expect(runGit(clone, ["show", `${head}:a.txt`])).toBe(`${lines}head\n`);
    });
  });
});

test("a submodule's commits aren't fetched with those of a pull request that moves it, though the user's config says to", async () => {
  await withSubmodule(async (repository) => {
    const sub = join(repository, "sub");
    const source = runGit(sub, ["config", "remote.origin.url"]).trim();

    await inDirectory(async (directory) => {
      const remote = join(directory, "owner", "name.git");

      writeFile(source, "new", "new\n");

      const moved = commit(source);

      runGit(directory, ["clone", "--quiet", "--bare", repository, remote]);

      const entry = `160000 commit ${moved}\tsub\n`;
      const modules = runGit(remote, ["ls-tree", "HEAD", ".gitmodules"]);
      const tree = runGit(remote, ["mktree", "--missing"], `${modules}${entry}`).trim();
      const head = runGit(remote, ["commit-tree", tree, "-p", "HEAD", "-m", "Move"]).trim();

      insteadOfHost(repository, `file://${directory}/`);
      runGit(repository, ["config", "fetch.recurseSubmodules", "true"]);
      runGit(repository, ["config", "protocol.file.allow", "always"]);
      runGit(sub, ["config", "protocol.file.allow", "always"]);

      const before = runGit(sub, ["count-objects", "-v"]);

      await expect(fetchCommits(repository, pullRequest, [head])).resolves.toBeNull();
      expect(hashOf(repository, head)).toBe(head);
      expect(runGit(sub, ["count-objects", "-v"])).toBe(before);
    });
  });
});

// Has `gh` be a program that answers git's asking for a username and password with what's printed.
function signedIn(directory: string, printed: string): void {
  writeFile(
    directory,
    "gh",
    `#!/bin/sh\n[ "$*" = "auth git-credential get" ] && printf '${printed}'\n`,
  );
  chmodSync(join(directory, "gh"), 0o755);
  process.env["PATH"] = [directory, process.env["PATH"]].join(delimiter);
}

// Fetches from a host that refuses who asks, whoever it is, and gives who asked it, as it's told.
async function whoAsks(repository: string): Promise<{ who: string[]; reason: string | null }> {
  const who: string[] = [];
  let reason: string | null = null;

  await withServer(
    ({ headers: { authorization } }, response) => {
      who.push(Buffer.from(authorization?.replace("Basic ", "") ?? "", "base64").toString());
      response.writeHead(401, { "WWW-Authenticate": 'Basic realm="host"' }).end();
    },
    async (address) => {
      insteadOfHost(repository, address);
      reason = await fetchCommits(repository, pullRequest, ["1".repeat(40)]);
    },
  );

  return { who, reason };
}

test("a pull request's commits are fetched as whoever gh is signed in as, rather than as the user's own git is", async () => {
  await inDirectory(async (programs) => {
    signedIn(programs, "username=ada\\npassword=token\\n");

    await inRepository(async (repository) => {
      runGit(repository, [
        "config",
        "credential.helper",
        "!printf 'username=grace\npassword=other\n' #",
      ]);

      const { who } = await whoAsks(repository);

      expect(who).toStrictEqual(["", "ada:token"]);
    });
  });
});

test("nobody's asked for a username or password where gh isn't signed in to the host", async () => {
  await inDirectory(async (programs) => {
    const asked = join(programs, "asked");

    signedIn(programs, "");
    writeFile(programs, "ask", `#!/bin/sh\necho "$1" >> '${asked}'\necho grace\n`);
    chmodSync(join(programs, "ask"), 0o755);

    for (const name of ["GIT_ASKPASS", "SSH_ASKPASS"]) {
      process.env[name] = join(programs, "ask");
    }

    await inRepository(async (repository) => {
      runGit(repository, ["config", "core.askPass", join(programs, "ask")]);

      const { who, reason } = await whoAsks(repository);

      expect(who).toStrictEqual([""]);
      expect(reason).toContain("terminal prompts disabled");
      expect(reason).not.toContain("cannot run");
      expect(existsSync(asked)).toBe(false);
    });
  });
});

test("ssh, where the user's config fetches from the host with it, is given no way to ask for a passphrase", async () => {
  await inDirectory(async (programs) => {
    const ran = join(programs, "ran");

    process.env["SSH_ASKPASS"] = "ask";
    process.env["SSH_ASKPASS_REQUIRE"] = "force";
    // What it could ask with, and the process group it's in: of a terminal's session, the test's own.
    writeFile(
      programs,
      "ssh",
      `#!/bin/sh\necho "$SSH_ASKPASS,$SSH_ASKPASS_REQUIRE,$(ps -o pgid= -p $$ | tr -d ' ')" > '${ran}'\n`,
    );
    chmodSync(join(programs, "ssh"), 0o755);

    await inRepository(async (repository) => {
      insteadOfHost(repository, "ssh://git@github.com/");
      runGit(repository, ["config", "core.sshCommand", join(programs, "ssh")]);
      await fetchCommits(repository, pullRequest, ["1".repeat(40)]);

      const [askpass, require, group] = readFileSync(ran, "utf8").trim().split(",");

      expect([askpass, require]).toStrictEqual(["", "never"]);
      expect(group).not.toBe(processGroup());
    });
  });
});

test("a pull request's diff on GitHub goes from the merge base of its head and its base, once both are here", async () => {
  await withPullRemote(async (remote, repository) => {
    const start = commitIn(remote, "start\n");
    const base = commitIn(remote, "base\n", [start]);
    const head = commitIn(remote, "head\n", [start]);

    await fetchCommits(repository, pullRequest, [base]);
    await expect(pullBaseOf(repository, { head, base })).resolves.toBeNull();

    await fetchCommits(repository, pullRequest, [head]);
    await expect(pullBaseOf(repository, { head, base })).resolves.toBe(start);
  });
});

test("a pull request whose base has no commit in common with its head has none there", async () => {
  await withPullRemote(async (remote, repository) => {
    const base = commitIn(remote, "base\n");
    const head = commitIn(remote, "head\n");

    await fetchCommits(repository, pullRequest, [head, base]);
    await expect(pullBaseOf(repository, { head, base })).resolves.toBeNull();
  });
});
