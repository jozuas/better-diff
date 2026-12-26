import type { z } from "zod";

import { ask } from "../server/gh";
import { branchAt, commit, startOn } from "./commits";
import { host, viewer, withGitHub } from "./github";
import type { TestGitHub } from "./github";
import { documents } from "./github-documents";
import type { ReadThread } from "./github-documents";
import { inRepository, writeFile } from "./repository";

type Variables = Readonly<Record<string, z.core.util.JSONType>>;

interface Question<T> {
  document: string;
  schema: z.ZodType<T>;
}

// What the tests' GitHub answers, which it has to.
export async function answered<T>(question: Question<T>, variables: Variables): Promise<T> {
  const came = await ask({ host, variables, ...question });

  if (came.kind !== "answered") {
    throw new Error(`Expected an answer, but got ${JSON.stringify(came)}`);
  }

  return came.data;
}

// Why the tests' GitHub refuses, which it has to: each error's type and message.
export async function refused<T>(question: Question<T>, variables: Variables): Promise<string> {
  const came = await ask({ host, variables, ...question });

  if (came.kind !== "refused") {
    throw new Error(`Expected a refusal, but got ${JSON.stringify(came)}`);
  }

  return came.errors.map(({ type, message }) => `${type ?? "No type"}: ${message}`).join("\n");
}

// Forty lines, each with its number, some of them changed.
export function lines(changed: readonly number[] = []): string {
  return Array.from(
    { length: 40 },
    (_, index) => `${changed.includes(index + 1) ? "changed" : "line"} ${index + 1}\n`,
  ).join("");
}

type NewThreads = NonNullable<Parameters<TestGitHub["review"]>[1]["threads"]>;

export interface Opened {
  github: TestGitHub;
  repository: string;
  url: string;
  // The pull request's ID.
  id: string;
  // Starts a review with the threads by GitHub's API, and gives its ID.
  start: (threads: Variables[], body?: string) => Promise<string>;
  // Has the viewer have one pending already, which asks GitHub nothing.
  pend: (threads: NewThreads, body?: string) => string;
}

export async function readPull(): Promise<z.output<typeof documents.read.schema>> {
  const pull = await answered(documents.read, { owner: "ada", name: "app", number: 1 });

  return pull;
}

// Reads a page of the pull request's threads.
export async function readPage(page: Variables): Promise<z.output<typeof documents.page.schema>> {
  const read = await answered(documents.page, { owner: "ada", name: "app", number: 1, ...page });

  return read;
}

// The pull request's first thread, which it has to have.
export async function readThread(): Promise<ReadThread> {
  const { threads } = await readPull();
  const [thread] = threads;

  if (thread === undefined) {
    throw new Error("No threads");
  }

  return thread;
}

// Runs the test with a pull request on the tests' GitHub, of `fix-login` into `main`, which changes
// the fifth and thirtieth of forty lines of `a.txt`.
export async function withPull(
  run: (opened: Opened) => Promise<void>,
  author = "ada",
): Promise<void> {
  await inRepository(async (repository) => {
    startOn(repository, "main");
    writeFile(repository, "a.txt", lines());
    writeFile(repository, "b.txt", "b\n");
    commit(repository);
    branchAt(repository, "fix-login");
    writeFile(repository, "a.txt", lines([5, 30]));
    commit(repository);

    await withGitHub(async (github) => {
      const url = github.open({ directory: repository, head: "fix-login", author });
      const id = github.idOf(url);

      await run({
        github,
        repository,
        url,
        id,
        start: async (threads, body = "") => {
          const review = await answered(documents.start, {
            input: { pullRequestId: id, body, threads },
          });

          return review.id;
        },
        pend: (threads, body = "") =>
          github.review(url, { author: viewer, state: "PENDING", threads, body }).review,
      });
    });
  });
}
