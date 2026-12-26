import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { openFile } from "./panel";
import { changeA } from "./review";
import { answerGitHub, onLine, threadBy, threadOf } from "./threads";

const images = "https://images.invalid";

// The test's own, which the page asks for last.
const last = `${images}/last.png`;

// A comment with an image written in each way that GitHub shows one, and in those that Paseo's Markdown
// comes to one by, as it writes HTML as Markdown first. Paseo draws no diagram that names one.
const body = `![written](${images}/written.png)

![by reference][chart]

[![linked](${images}/linked.png)](${images}/page)

<img alt="pasted" src="${images}/pasted.png">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="${images}/dark.png">
  <img alt="pictured" src="${images}/pictured.png">
</picture>

<img src=${images}/unquoted.png alt=unquoted>

<a href="${images}/around"><img src="${images}/within.png" alt="around"></a>

!<a href="${images}/tag.png">a tag</a>

!<!-- nothing -->[a comment](${images}/comment.png)

<code>some

&#33;[an entity](${images}/entity.png)

code</code>

![a video](${images}/video.mp4)

<video src="${images}/played.mp4" poster="${images}/poster.png"></video>

${images}/bare.mp4

\`\`\`mermaid
flowchart LR
  A@{ img: "${images}/diagram.png", label: "a diagram", w: 60, h: 60 } --> B["<img src='${images}/node.png'>"]
\`\`\`

[chart]: ${images}/referenced.png`;

// Has the page ask for the last image, once it's shown all that's in it now, and asked for what that
// has.
async function askLast(page: Page): Promise<void> {
  await page.route(last, async (route) => {
    await route.fulfill({ contentType: "image/png", body: "" });
  });

  const asking = page.waitForRequest(last);

  await page.evaluate(`requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      setTimeout(() => {
        new Image().src = "${last}";
      });
    });
  })`);
  await asking;
}

test("a comment's images are links to them, whichever way they're written, and none is loaded", async ({
  app,
  page,
  repository,
}) => {
  const asked: string[] = [];

  changeA(repository);
  page.on("request", (request) => {
    asked.push(request.url());
  });
  await answerGitHub(page, [{ thread: threadBy("grace", { body }), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const links = threadOf(page, "grace").getByRole("link");

  await expect(links.last()).toHaveText(`${images}/bare.mp4`);
  await askLast(page);

  expect(asked.filter((url) => url.startsWith(images))).toStrictEqual([last]);
  await expect(links).toHaveText([
    "GitHub",
    "written",
    "by reference",
    "linked",
    "pasted",
    "pictured",
    "unquoted",
    "around",
    "a tag",
    "a comment",
    "an entity",
    "a video",
    `${images}/bare.mp4`,
  ]);
});
