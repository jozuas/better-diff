import * as fc from "fast-check";
import { expect, test } from "vitest";

import { repositoryAt } from "./remote-urls";

// Names as hosts take them, though none ends as a repository's directory does.
const name = fc
  .stringMatching(/^[A-Za-z0-9_][A-Za-z0-9._-]{0,12}$/u)
  .filter((each) => !each.toLowerCase().endsWith(".git"));

const host = fc.constantFrom("github.com", "GitLab.example.com", "192.0.2.7", "github.com-work");

const written = fc.constantFrom(
  (at: string, path: string) => `https://${at}/${path}`,
  (at: string, path: string) => `https://ada:token@${at}:8443/${path}`,
  (at: string, path: string) => `HTTPS://${at}/${path}`,
  (at: string, path: string) => `git://${at}/${path}`,
  (at: string, path: string) => `ssh://git@${at}/${path}`,
  (at: string, path: string) => `ssh://git@${at}:22/${path}`,
  (at: string, path: string) => `git+ssh://git@${at}//${path}`,
  (at: string, path: string) => `git@${at}:${path}`,
  (at: string, path: string) => `${at}:${path}`,
  (at: string, path: string) => `git@${at}:/${path}`,
);

const ending = fc.constantFrom("", ".git", "/", ".git/", ".GIT", "//");

test("a remote's URL names its host, and its owner and its repository there, in lower case, in whichever form it's written", () => {
  fc.assert(
    fc.property(
      written,
      host,
      fc.array(name, { minLength: 2, maxLength: 3 }),
      ending,
      (write, at, names, end) => {
        const path = names.join("/");

        expect(repositoryAt(`${write(at, path)}${end}`)).toStrictEqual({
          host: at.toLowerCase(),
          name: path.toLowerCase(),
        });
      },
    ),
  );
});

test("a remote's URL names a host by its IPv6 address, without the port after it", () => {
  const at = { host: "[2001:db8::1]", name: "ada/app" };

  expect(repositoryAt("ssh://git@[2001:db8::1]/ada/app.git")).toStrictEqual(at);
  expect(repositoryAt("ssh://git@[2001:db8::1]:2222/ada/app.git")).toStrictEqual(at);
});

test("the host GitHub has for ssh by the port of HTTPS is the one its repositories are on", () => {
  expect(repositoryAt("ssh://git@SSH.github.com:443/ada/app.git")).toStrictEqual({
    host: "github.com",
    name: "ada/app",
  });
});

test.each([
  "",
  "/srv/git/app.git",
  "/srv/git/ada:app",
  "../ada:app/app",
  "../app",
  "app.git",
  "file:///srv/git/app.git",
  "https://github.com",
  "https://github.com/",
  "git@github.com:",
  "git@github.com:.git",
])("a remote at %j names no repository of a host", (url) => {
  expect(repositoryAt(url)).toBeUndefined();
});
