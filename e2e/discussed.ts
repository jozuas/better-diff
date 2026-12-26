import { branchAt, commit, startOn } from "../test/commits";
import { viewer } from "../test/github";
import { lines } from "../test/lines";
import { runGit, writeFile } from "../test/repository";
import type { OpenPull, PullOnGitHub } from "./github";

// A pull request that people have discussed, and the IDs of its threads, all in `a.txt`.
interface Discussed {
  pull: PullOnGitHub;
  // On the fifth line, by Bob, with a reply by Ada, whose pull request it is, one that's hidden as
  // spam, by an account that's gone, and one by the viewer.
  open: string;
  // On the twentieth line, by Bob, which Ada has resolved.
  resolved: string;
  // On the thirtieth line, by Bob, as it was before Ada pushed another.
  outdated: string;
  // On the fifth line as `main` has it, by Grace.
  removed: string;
  // On the twelfth line, which the pull request's diff doesn't show, by Grace.
  unchanged: string;
  // On the file as a whole, by Grace.
  onFile: string;
}

// Has `fix-login`, checked out in the repository off its `main`, change the fifth, twentieth and
// thirtieth of the forty lines of `a.txt`, with a pull request on the tests' GitHub, which people
// have discussed, and pushes since. The repository has all that's on GitHub.
export async function discussPull(repository: string, open: OpenPull): Promise<Discussed> {
  startOn(repository, "main");
  writeFile(repository, "a.txt", lines());
  commit(repository, "Start");
  branchAt(repository, "fix-login");
  writeFile(repository, "a.txt", lines([5, 20, 30]));
  commit(repository, "Fix the login");

  const pull = await open();

  async function start(
    author: string,
    thread: Omit<NonNullable<Parameters<PullOnGitHub["review"]>[0]["threads"]>[number], "path">,
  ): Promise<string> {
    const { threads } = await pull.review({ author, threads: [{ path: "a.txt", ...thread }] });

    return String(threads[0]);
  }

  const threads = {
    open: await start("bob", { line: 5, body: "Why **this**?" }),
    resolved: await start("bob", { line: 20, body: "Typo", resolvedBy: "ada" }),
    outdated: await start("bob", { line: 30, body: "Not needed" }),
    removed: await start("grace", { line: 5, side: "LEFT", body: "Keep this one" }),
    unchanged: await start("grace", { line: 12, body: "Change this too" }),
    onFile: await start("grace", { subjectType: "FILE", body: "Rename this" }),
  };

  async function reply(author: string, body: string, hidden: string | null = null): Promise<void> {
    await pull.review({ author, replies: [{ thread: threads.open, body, hidden }] });
  }

  await reply("ada", "Because");
  await reply("mallory", "Buy now", "SPAM");
  await reply(viewer, "I see");
  await pull.change({ goneAccounts: ["mallory"] });

  writeFile(repository, "a.txt", lines([5, 20]));
  commit(repository, "Leave the thirtieth line");
  runGit(repository, ["push", "--quiet", "origin", "fix-login"]);

  return { pull, ...threads };
}
