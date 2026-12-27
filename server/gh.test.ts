import * as fc from "fast-check";
import { expect, test } from "vitest";
import { z } from "zod";

import { viewerQuestion, withGitHub } from "../test/github";
import type { TestGitHub } from "../test/github";
import { timeout } from "../test/repository";
import { ask } from "./gh";
import type { Answer } from "./gh";

type Failing = Parameters<TestGitHub["fail"]>[0]["answer"];

// What comes of a question where GitHub's answer is as given.
async function askedWith<T>(
  github: TestGitHub,
  answer: Failing,
  schema: z.ZodType<T>,
): Promise<Answer<T>> {
  github.fail({ answer });

  const came = await ask({ ...viewerQuestion, schema });

  return came;
}

// What JSON, the pipe or gh could change on the way.
const plain = ["a", "B", "0", " ", '"', "\\", "/", "<", "&", "$", "\n", "\r", "\t", "\f"];
const wide = ["é", "中", "😀", "\u{2028}", "\u{FEFF}"];
const control = ["\0", "\u{7}", "\b", "\u{1B}", "\u{7F}", "\u{85}", "\u{9B}"];
const halfPair = "\uD83D";

const sent = fc.constantFrom(...plain, ...wide, ...control, halfPair);

// gh has no control character from GitHub reach a terminal: it writes an escape as `^[`.
const received = fc.constantFrom(...plain, ...wide);

function jsonOf(stringUnit: fc.Arbitrary<string>): fc.Arbitrary<z.core.util.JSONType> {
  // As it's read, since JSON has no -0.
  return fc.json({ stringUnit }).map((written) => z.json().parse(JSON.parse(written)));
}

test(
  "asks what it's given, as it is, whatever the text",
  async () => {
    await withGitHub(async (github) => {
      await fc.assert(
        fc.asyncProperty(fc.string({ unit: sent }), jsonOf(sent), async (document, given) => {
          github.fail({ answer: { body: "{}" } });
          await ask({ ...viewerQuestion, document, variables: { given } });

          expect(z.json().parse(JSON.parse(String(github.asked().at(-1)?.body)))).toStrictEqual({
            query: document,
            variables: { given },
          });
        }),
        { numRuns: 10 },
      );
    });
  },
  timeout,
);

test(
  "gives all the data of an answer, whatever it is",
  async () => {
    await withGitHub(async (github) => {
      await fc.assert(
        fc.asyncProperty(jsonOf(received), async (data) => {
          await expect(
            askedWith(github, { body: JSON.stringify({ data }) }, z.json()),
          ).resolves.toStrictEqual({ kind: "answered", data });
        }),
        { numRuns: 10 },
      );
    });
  },
  timeout,
);

const error = fc.record(
  {
    type: fc.constantFrom("UNPROCESSABLE", "NOT_FOUND"),
    message: fc.string({ unit: received }),
  },
  { requiredKeys: ["message"], noNullPrototype: true },
);

test(
  "gives all the errors of a refusal, and all the data beside them, whatever its status",
  async () => {
    await withGitHub(async (github) => {
      await fc.assert(
        fc.asyncProperty(
          jsonOf(received),
          fc.array(error, { minLength: 1, maxLength: 3 }),
          fc.constantFrom(200, 403, 404, 422),
          async (data, errors, status) => {
            await expect(
              askedWith(github, { status, body: JSON.stringify({ data, errors }) }, z.json()),
            ).resolves.toStrictEqual({ kind: "refused", data, errors });
          },
        ),
        { numRuns: 10 },
      );
    });
  },
  timeout,
);

test(
  "makes something of any answer, and doesn't take it for what was asked for",
  async () => {
    await withGitHub(async (github) => {
      await fc.assert(
        fc.asyncProperty(
          fc.oneof(
            fc.string({ unit: received }),
            fc.json(),
            jsonOf(received).map((data) => JSON.stringify({ data })),
            jsonOf(received).map((errors) => JSON.stringify({ errors })),
          ),
          fc.constantFrom(200, 204, 401, 404, 502),
          fc.constantFrom("application/json", "text/html"),
          async (body, status, type) => {
            const came = await askedWith(
              github,
              { status, headers: { "content-type": type }, body },
              viewerQuestion.schema,
            );

            expect(["refused", "signedOut", "failed", "unanswered"]).toContain(came.kind);
          },
        ),
        { numRuns: 12 },
      );
    });
  },
  timeout,
);

test.each<[string, Failing, object]>([
  [
    "GitHub refuses it, though it can have done it",
    {
      body: '{"data":{"add":{"id":null}},"errors":[{"type":"RESOURCE_LIMITS_EXCEEDED","path":["add"],"message":"Too\\nmuch"}]}',
    },
    {
      kind: "refused",
      errors: [{ type: "RESOURCE_LIMITS_EXCEEDED", message: "Too\nmuch" }],
      data: { add: { id: null } },
    },
  ],
  [
    "GitHub fails as it does it",
    { status: 502, body: '{"errors":[{"message":"Something went wrong"}]}' },
    { kind: "failed", reason: "gh: Something went wrong" },
  ],
  [
    "the token can't be used for it",
    { status: 403, body: '{"message":"Not with this token"}' },
    { kind: "refused", errors: [{ message: "Not with this token" }], data: undefined },
  ],
  [
    "something before GitHub refuses it",
    { status: 400, headers: { "content-type": "text/html" }, body: "<html>" },
    { kind: "refused", errors: [{ message: "gh: HTTP 400" }], data: undefined },
  ],
  ["the token isn't good", { status: 401, body: '{"message":"Bad"}' }, { kind: "signedOut" }],
  [
    "the host fails",
    { status: 502, headers: { "content-type": "text/html" }, body: "<html>" },
    { kind: "failed", reason: "gh: HTTP 502" },
  ],
  [
    "the host fails, in JSON",
    { status: 500, body: '{"message":"Oops"}' },
    { kind: "failed", reason: "gh: Oops (HTTP 500)" },
  ],
  [
    "the connection drops",
    "drop",
    { kind: "unanswered", reason: 'Post "http://api.github.localhost/graphql": EOF' },
  ],
  ["the answer's cut short", "cut", { kind: "unanswered", reason: "unexpected EOF" }],
  [
    "the answer isn't GitHub's",
    { headers: { "content-type": "text/html" }, body: "<html>" },
    { kind: "unanswered", reason: "✖ Invalid input: expected object, received undefined" },
  ],
  [
    "the answer isn't what was asked for",
    { body: '{"data":{"viewer":{"login":1}}}' },
    {
      kind: "unanswered",
      reason: "✖ Invalid input: expected string, received number\n  → at viewer.login",
    },
  ],
])("says so when %s", async (_, answer, came) => {
  await withGitHub(async (github) => {
    await expect(askedWith(github, answer, viewerQuestion.schema)).resolves.toStrictEqual(came);
  });
});

const saml = "Resource protected by organization SAML enforcement.";
const forbidden = { errors: [{ type: "FORBIDDEN", message: saml }] };

// What GitHub answers for an organization's single sign-on, which the page has let in who's asking.
function signOn(page: string, answer: Exclude<Failing, string>): Failing {
  const header = `required; url=${page}; a=b`;

  return { ...answer, headers: { "content-type": "application/json", "x-github-sso": header } };
}

test.each([
  "https://github.com/orgs/acme/sso?authorization_request=A1",
  `https://${viewerQuestion.host}/orgs/acme/sso`,
])(
  "where an organization's single sign-on refuses who's signed in, gives the page on GitHub, or on the host, that has it let them in, as %s",
  async (page) => {
    const inGraphQL = signOn(page, { body: JSON.stringify(forbidden) });
    const inRest = signOn(page, { status: 403, body: JSON.stringify({ message: saml }) });
    const came = { kind: "unauthorized", url: page };

    await withGitHub(async (github) => {
      await expect(askedWith(github, inGraphQL, viewerQuestion.schema)).resolves.toStrictEqual(
        came,
      );
      await expect(askedWith(github, inRest, viewerQuestion.schema)).resolves.toStrictEqual(came);
    });
  },
);

test.each([
  "http://github.com/orgs/acme/sso",
  "https://github.com.example.com/orgs/acme/sso",
  "https://example.com/https://github.com/orgs/acme/sso",
])(
  "gives no page elsewhere, or without TLS, as %s, but that it's refused, and why",
  async (page) => {
    const answer = signOn(page, { body: JSON.stringify(forbidden) });

    await withGitHub(async (github) => {
      await expect(askedWith(github, answer, viewerQuestion.schema)).resolves.toStrictEqual({
        kind: "refused",
        errors: forbidden.errors,
        data: undefined,
      });
    });
  },
);
