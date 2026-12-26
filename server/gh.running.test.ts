import { readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";

import { expect, test } from "vitest";

import { viewerQuestion, withGitHub } from "../test/github";
import { inDirectory, makeExecutable } from "../test/repository";
import { ask } from "./gh";

async function withVariable(
  name: string,
  value: string,
  action: () => Promise<void>,
): Promise<void> {
  const environment = process.env;

  process.env = { ...environment, [name]: value };

  try {
    await action();
  } finally {
    process.env = environment;
  }
}

test("asks each host its own API, as who's signed in there", async () => {
  await withGitHub(
    async (github) => {
      await expect(ask({ ...viewerQuestion, host: "github.com" })).resolves.toStrictEqual({
        kind: "answered",
        data: { viewer: { login: "ada" } },
      });

      await expect(ask({ ...viewerQuestion, host: "github.example.com" })).resolves.toStrictEqual({
        kind: "answered",
        data: { viewer: { login: "grace" } },
      });

      expect(github.asked().map(({ host, path }) => [host, path])).toStrictEqual([
        ["api.github.com", "/graphql"],
        ["github.example.com", "/api/graphql"],
      ]);
    },
    { "github.com": "ada", "github.example.com": "grace" },
  );
});

test.each([
  ["any host", {}],
  ["the host, though it is to another", { "github.com": "ada" }],
])("sends nothing where gh isn't signed in to %s", async (_, accounts) => {
  await withGitHub(async (github) => {
    await expect(ask(viewerQuestion)).resolves.toStrictEqual({ kind: "signedOut" });
    expect(github.asked()).toStrictEqual([]);
  }, accounts);
});

// Has a gh come first on the PATH that notes where what it prints goes, each time it's run, and then
// runs the real one, and gives what it noted.
async function outputsOf(action: () => Promise<void>): Promise<string> {
  const outputs = await inDirectory(async (directory) => {
    const noted = join(directory, "noted");
    const path = String(process.env["PATH"]);

    writeFileSync(
      join(directory, "gh"),
      `#!/bin/sh
if [ /dev/fd/1 -ef /dev/null ]; then to=nowhere; else to=here; fi
echo "$1 $to" >> '${noted}'
PATH='${path}' exec gh "$@"
`,
    );
    makeExecutable(directory, "gh");
    await withVariable("PATH", `${directory}${delimiter}${path}`, action);

    return readFileSync(noted, "utf8");
  });

  return outputs;
}

test("never has the token, which gh prints nowhere", async () => {
  await withGitHub(async () => {
    const outputs = await outputsOf(async () => {
      await expect(ask(viewerQuestion)).resolves.toMatchObject({ kind: "answered" });
    });

    expect(outputs).toBe("auth nowhere\napi here\n");
  });
});

test("says so where nothing answers, though gh leaves most of a long question unread", async () => {
  await withGitHub(async (github) => {
    github.stop();

    await expect(
      ask({ ...viewerQuestion, variables: { long: "a".repeat(2_000_000) } }),
    ).resolves.toMatchObject({ kind: "unanswered" });
  });
});

test("stops waiting for an answer, and gh, at the limit", async () => {
  await withGitHub(async (github) => {
    github.fail({ answer: "hang" });

    await expect(ask({ ...viewerQuestion, limit: 500 })).resolves.toStrictEqual({
      kind: "unanswered",
      reason: "gh took more than 0.5 seconds",
    });
    expect(github.asked()).toHaveLength(1);
    await expect.poll(github.connections).toBe(0);
  });
});

test("stops when it's told to", async () => {
  await withGitHub(async (github) => {
    const controller = new AbortController();

    github.fail({ answer: "hang" });

    const asking = ask({ ...viewerQuestion, signal: controller.signal });

    await expect.poll(github.connections).toBe(1);
    controller.abort(new Error("Left"));
    await expect(asking).rejects.toThrow("Left");
    await expect.poll(github.connections).toBe(0);
  });
});

test("says it's missing where gh isn't on the PATH", async () => {
  await withVariable("PATH", "/nowhere", async () => {
    await expect(ask(viewerQuestion)).resolves.toStrictEqual({ kind: "missing" });
  });
});

test("fails where there's a gh that can't be run", async () => {
  await inDirectory(async (directory) => {
    writeFileSync(join(directory, "gh"), "#!/bin/sh\n");

    await withVariable("PATH", directory, async () => {
      await expect(ask(viewerQuestion)).rejects.toThrow("EACCES");
    });
  });
});

test.each(["GH_FORCE_TTY", "CLICOLOR_FORCE", "GH_DEBUG", "DEBUG"])(
  "reads what gh prints though the environment has %s",
  async (name) => {
    await withGitHub(async (github) => {
      github.fail({ answer: { status: 502, headers: {} } });

      await withVariable(name, "1", async () => {
        await expect(ask(viewerQuestion)).resolves.toStrictEqual({
          kind: "unanswered",
          reason: "gh: HTTP 502",
        });
      });
    });
  },
);
