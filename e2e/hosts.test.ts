import { expect, test } from "./fixtures";
import { askedElsewhere } from "./hosts";
import { addressOf } from "./paseo";

const elsewhere = "https://elsewhere.invalid";

test("what a test's pages ask any host but their daemon's goes nowhere, and is told of, but for what the test answers itself", async ({
  browser,
  daemon,
}) => {
  const baseURL = addressOf(daemon).url;
  const context = await browser.newContext({ baseURL });
  const asked = await askedElsewhere(context, baseURL);
  const page = await context.newPage();
  const socket = addressOf("settings").url.replace(/^http/u, "ws");

  await page.route(`${elsewhere}/answered`, async (route) => {
    await route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, body: "Yes" });
  });
  await page.goto("/");

  expect(
    await page.evaluate(`fetch("${elsewhere}/answered").then((answer) => answer.text())`),
  ).toBe("Yes");
  expect(
    await page.evaluate(`fetch("${elsewhere}/fetched").then(() => "sent", () => "kept")`),
  ).toBe("kept");

  await page.evaluate(`void window.open("${elsewhere}/opened")`);
  await page.evaluate(`void new WebSocket("${socket}")`);

  await expect
    .poll(() => new Set(asked))
    .toStrictEqual(new Set([`${elsewhere}/fetched`, `${elsewhere}/opened`, socket]));

  await context.close();
});
