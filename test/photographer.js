// A photographer at an event, in the real app: from the card to the pages.
// tests/e2e/magnets-desktop.spec.ts starts it twice, the second time without
// internet, and says in the environment what there is.
import assert from "node:assert/strict";
import { readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { app } from "electron";
import { openApp } from "../src/app.js";
import { pageSizeMicrons } from "../src/layout.js";

const { HOME, SITE, EMAIL, PASSWORD, TITLE, SCREEN_SHOTS } = process.env;
const offline = process.argv.includes("offline");
const [count, more] = ["1", "2"].map((round) => readdirSync(join(HOME, "camera", round)).length);
app.setPath("userData", join(HOME, "user"));
app.on("web-contents-created", (_event, contents) => {
  contents.getPrintersAsync = async () => [{ name: "DNP_DS620", displayName: "DNP DS620" }];
});

let pages = 0;
const print = async (contents, { sheet }) => {
  const { width, height } = pageSizeMicrons(sheet);
  const pdf = await contents.printToPDF({
    printBackground: true,
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    pageSize: { width: width / 25400, height: height / 25400 },
  });
  writeFileSync(join(HOME, "printed", `${String(++pages).padStart(3, "0")}.pdf`), pdf);
};

async function run() {
  const { window, views } = openApp(SITE, { photos: join(HOME, "Pictures", "Altazuz"), print });
  window.setContentSize(1440, 948);
  const page = views.manage.webContents;
  page.on("console-message", ({ level, message }) => {
    if (level === "error" || level === "warning") console.log("page:", message.slice(0, 300));
  });
  const evaluate = (code) => page.executeJavaScript(code, true);
  async function until(what, code, limit = 20_000) {
    const end = Date.now() + limit;
    for (;;) {
      const is = await evaluate(code).catch(() => null);
      if (is) return is;
      if (Date.now() > end) {
        await shot("stuck");
        throw new Error(`${what} never came. On the screen: ${await evaluate("document.body.innerText.slice(0, 1500)")}`);
      }
      await new Promise((done) => setTimeout(done, 100));
    }
  }
  const text = (words, limit) => until(words, `document.body.innerText.includes(${JSON.stringify(words)})`, limit);
  const noText = (words) => until(`no ${words}`, `!document.body.innerText.includes(${JSON.stringify(words)})`);
  const click = (name) =>
    until(name, `(() => {
      const named = (one) => (one.ariaLabel ?? one.innerText).trim();
      const found = [...(document.querySelector("dialog[open]") ?? document).querySelectorAll("button, a, [role=tab]")].find((one) => named(one).startsWith(${JSON.stringify(name)}) && !one.disabled && one.checkVisibility());
      found?.click();
      return Boolean(found);
    })()`);
  /** All are there, and those on the screen are in their frames. */
  const drawn = (many) =>
    until(`${many} framed photos`, `(() => {
      const tiles = [...document.querySelectorAll("[data-tile]")];
      return tiles.length === ${many} && tiles.every((tile) => tile.querySelector("img") || tile.getBoundingClientRect().top > innerHeight);
    })()`);
  async function shot(name) {
    if (!SCREEN_SHOTS) return;
    await new Promise((done) => setTimeout(done, 500));
    writeFileSync(join(SCREEN_SHOTS, `${name}.png`), (await page.capturePage()).toPNG());
  }
  const insertCard = (round) => renameSync(join(HOME, `card-${round}`), join(HOME, "cards", "EOS"));
  const took = (what, since) => console.log(`${what}: ${Date.now() - since} ms`);

  if (!offline) {
    await until("the sign-in", 'Boolean(document.querySelector("input[type=password]"))');
    // React has to be there before anybody types.
    await new Promise((done) => setTimeout(done, 1_000));
    for (const [type, value] of [["email", EMAIL], ["password", PASSWORD]]) {
      await evaluate(`(() => {
        const input = document.querySelector("input[type=${type}]");
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(value)});
        input.dispatchEvent(new Event("input", { bubbles: true }));
      })()`);
    }
    await evaluate('document.querySelector("button[type=submit]").click()');
    await until("the dashboard", 'location.pathname.startsWith("/dashboard")');
    await views.tabs.webContents.executeJavaScript('document.querySelector("[data-tab=magnets]").click()');
    await until("the list of events", 'location.pathname === "/dashboard/magnets"');
    if (SCREEN_SHOTS) writeFileSync(join(SCREEN_SHOTS, "0-tabs.png"), (await views.tabs.webContents.capturePage()).toPNG());
    await shot("0-events");
    await click(TITLE);
    await text("טענו תמונות, והן ייכנסו למסגרת");
    assert.deepEqual(readdirSync(join(HOME, "Pictures", "Altazuz")), [TITLE], "the event's folder is made");
    const opened = Date.now();
    await text("יעבוד גם בלי אינטרנט");
    took("kept for work without internet", opened);
    await shot("1-empty");
    const began = Date.now();
    insertCard(1);
    await text(`${count} תמונות הועתקו לתיקייה 1`);
    await drawn(count);
    took(`${count} photos from the card to their frames`, began);
    await noText("סופרים כמה אנשים");
    took("and their people counted", began);
    await shot("2-round-1");
    // The list is kept too.
    await click("אירועים");
    await text("עובד גם בלי אינטרנט");
    return;
  }

  await click("מגנטים, בלי אינטרנט");
  await click(TITLE);
  await drawn(count);
  await shot("3-offline");
  const began = Date.now();
  insertCard(2);
  await text(`${more} תמונות הועתקו לתיקייה 2`);
  await drawn(count + more);
  await noText("סופרים כמה אנשים");
  took(`${more} more without internet`, began);
  await shot("4-round-2");

  await click("הסרת IMG_4107.JPG");
  await until("one less", `document.querySelectorAll("[data-tile]").length === ${count + more - 1}`);
  await click("פתיחת IMG_4103.JPG");
  await shot("5-photo");
  await click("סגירה");
  await until("the photos again", '!document.querySelector("dialog[open]")');
  if (await evaluate('document.body.innerText.includes("למלא בעותקים")')) await click("למלא בעותקים");
  await shot("6-ready");
  await evaluate('document.querySelector("aside svg")?.closest("[role=img]")?.scrollIntoView({ block: "center" }); [...document.querySelectorAll("aside [role=img]")].at(-1)?.scrollIntoView({ block: "center" })');
  await shot("6-pages");
  const of = Number(await until("the pages", '/ב-(\\d+) דפים/.exec(document.body.innerText)?.[1]'));
  const pressed = Date.now();
  await click("הדפסת");
  await text("תמונות נשלחו למדפסת", 60_000);
  took(`${of} pages`, pressed);
  assert.equal(pages, of);
  await click("הודפסו");
  await drawn(count + more - 1);
  await shot("7-printed");
}

app.whenReady().then(run).then(
  () => app.exit(0),
  (error) => {
    console.log(error);
    app.exit(1);
  },
);
