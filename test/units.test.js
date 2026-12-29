import assert from "node:assert/strict";
import { test } from "node:test";
import { LAYOUTS, pageSizeMicrons, sheetHtml } from "../src/layout.js";
import { boothPath, parsePairLink, stationPath } from "../src/links.js";
import { parsePrintRequest } from "../src/request.js";
import { settingsOf } from "../src/settings-of.js";
import { createSignIn, providerOf } from "../src/sign-in.js";

const ORIGIN = "https://photobox.example";
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]).buffer;
const valid = { image: jpeg, printerName: "DNP", layout: "7.5x10-pair", copies: 2 };

test("only this site's pairing link is accepted", () => {
  const link = `${ORIGIN}/pair/station/abc-1?key=k`;
  assert.equal(parsePairLink(` ${link}\n`, ORIGIN), link);
  for (const bad of [
    "",
    "hello",
    `${ORIGIN}/pair/station/abc`,
    `${ORIGIN}/dashboard?key=k`,
    "https://evil.example/pair/station/abc?key=k",
    "https://photobox.example.evil.example/pair/station/abc?key=k",
  ]) {
    assert.equal(parsePairLink(bad, ORIGIN), null, bad);
  }
});

test("the remembered address holds no key", () => {
  assert.equal(stationPath(`${ORIGIN}/print-station/abc?key=k`, ORIGIN), "/print-station/abc");
  assert.equal(stationPath(`${ORIGIN}/pair/station/abc?key=k`, ORIGIN), null);
  assert.equal(stationPath("https://evil.example/print-station/abc", ORIGIN), null);
});

test("a valid print request is accepted", () => {
  const request = parsePrintRequest(valid);
  assert.match(request.dataUrl, /^data:image\/jpeg;base64,/);
  assert.equal(request.copies, 2);
  assert.equal(parsePrintRequest({ image: jpeg, printerName: "DNP" }).layout, "10x15");
  assert.equal(parsePrintRequest({ image: jpeg }).printerName, undefined);
});

test("bad print requests are refused", () => {
  for (const [change, code] of [
    [{ image: undefined }, "IMAGE_REQUIRED"],
    [{ image: new TextEncoder().encode("<svg/>").buffer }, "NOT_A_JPEG_OR_PNG"],
    [{ image: new ArrayBuffer(41 * 1024 * 1024) }, "IMAGE_TOO_LARGE"],
    [{ printerName: "" }, "BAD_PRINTER"],
    [{ layout: "toString" }, "UNKNOWN_LAYOUT"],
    [{ copies: 11 }, "BAD_COPIES"],
    [{ copies: 1.5 }, "BAD_COPIES"],
    [{ printerPaper: "yes" }, "BAD_PAPER"],
  ]) {
    assert.throws(() => parsePrintRequest({ ...valid, ...change }), { message: code });
  }
});

test("a magnet pair is two cells on one 4x6 inch sheet", () => {
  assert.deepEqual(pageSizeMicrons(LAYOUTS["7.5x10-pair"]), { width: 101600, height: 152400 });
  const html = sheetHtml("7.5x10-pair", "data:,", { width: 1000, height: 750 });
  assert.equal(html.match(/class="cell"/g).length, 2);
  assert.doesNotMatch(html, /rotate/);
});

test("a photo is turned only when its direction differs from the cell", () => {
  const turned = (layout, width, height) => sheetHtml(layout, "data:,", { width, height }).includes("rotate");
  assert.equal(turned("7.5x10-pair", 750, 1000), true);
  assert.equal(turned("10x15", 1500, 1000), true);
  assert.equal(turned("10x15", 1000, 1500), false);
  assert.equal(turned("10x15", 1000, 1000), false);
});

test("on the printer's own paper the sheet has no fixed size", () => {
  const html = sheetHtml("10x15", "data:,", { width: 1500, height: 1000 }, true);
  assert.doesNotMatch(html, /\din[;\s]/);
  assert.match(html, /width: 100vh; height: 100vw/);
});

test("only this site's Google and Apple buttons go to the browser", () => {
  assert.equal(providerOf(`${ORIGIN}/auth/start/google?next=/x`, ORIGIN), "google");
  assert.equal(providerOf(`${ORIGIN}/auth/start/other`, ORIGIN), null);
  assert.equal(providerOf("https://evil.example/auth/start/google", ORIGIN), null);
});

test("a sign-in that failed, or was not started here, opens no account", async () => {
  const loaded = [];
  const signIn = createSignIn({
    appOrigin: ORIGIN,
    openExternal: async () => {},
    load: (url) => loaded.push(url),
    fetch: async () => ({ json: async () => ({ path: "https://evil.example/" }) }),
  });
  assert.equal(await signIn.finish("com.altazuz.booth://signed-in?pass=p"), false);
  await signIn.start("apple");
  assert.equal(await signIn.finish("https://evil.example/?pass=p"), false);
  assert.equal(loaded.length, 0);
  assert.equal(await signIn.finish("com.altazuz.booth://signed-in?problem=1"), true);
  await signIn.start("apple");
  assert.equal(await signIn.finish("com.altazuz.booth://signed-in?pass=p"), true);
  for (const url of loaded) assert.ok(url.startsWith(`${ORIGIN}/login?error=social`), url);
  assert.equal(loaded.length, 2);
});

test("only a booth of this site gets the booth's window", () => {
  assert.equal(boothPath(`${ORIGIN}/booth/abc`, ORIGIN), "/booth/abc");
  assert.equal(boothPath(`${ORIGIN}/pair/booth/abc?key=k`, ORIGIN), "/pair/booth/abc");
  assert.equal(boothPath(`${ORIGIN}/booth-layout/abc`, ORIGIN), null);
  assert.equal(boothPath("https://evil.example/booth/abc", ORIGIN), null);
});

test("the printer's own settings open, and a name never becomes a command", () => {
  assert.deepEqual(settingsOf("win32", "DNP DS-RX1").args, ["printui.dll,PrintUIEntry", "/e", "/n", '"DNP DS-RX1"']);
  assert.deepEqual(settingsOf("win32", 'a" /dl /n "b'), { url: "ms-settings:printers" });
  assert.deepEqual(settingsOf("win32", null), { url: "ms-settings:printers" });
  assert.match(settingsOf("darwin", "DNP").url, /^x-apple\.systempreferences:/);
});
