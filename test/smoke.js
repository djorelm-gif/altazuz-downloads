// Runs the real app against a stand-in website and saves each sheet as a PDF
// instead of printing it. Usage: npm run smoke [-- output-folder]
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app, BrowserWindow, Menu } from "electron";
import { openApp } from "../src/app.js";
import { pageSizeMicrons } from "../src/layout.js";

const output = process.argv.slice(2).find((arg) => !arg.startsWith("-") && !arg.endsWith(".js")) ??
  mkdtempSync(join(tmpdir(), "omypic-smoke-"));
mkdirSync(output, { recursive: true });
app.setPath("userData", mkdtempSync(join(tmpdir(), "omypic-user-")));
setTimeout(() => finish(new Error("Timed out")), 20_000).unref();

let exchanged;
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  if (pathname === "/api/device/manage") {
    let body = "";
    for await (const part of request) body += part;
    exchanged = JSON.parse(body);
    return response.end(JSON.stringify({ path: "/auth/app?token_hash=t&next=/print-station" }));
  }
  if (pathname === "/auth/app") {
    response.writeHead(302, { location: "/print-station", "set-cookie": "owner=ok; Path=/" });
    return response.end();
  }
  if (["/print-station", "/dashboard", "/dashboard/magnets"].includes(pathname)) {
    const signedIn = request.headers.cookie?.includes("owner=ok");
    response.writeHead(200, { "content-type": "text/html" });
    return response.end(signedIn
      ? `<!doctype html><title>${pathname === "/print-station" ? "pick" : pathname.split("/").at(-1)}</title>`
      : '<!doctype html><title>sign in</title><a href="/auth/start/google?next=/print-station">Google</a>');
  }
  if (pathname.startsWith("/pair/station/")) {
    response.writeHead(302, {
      location: "/print-station/event-1",
      "set-cookie": "station=ok; Path=/; Max-Age=3600; HttpOnly",
    });
    return response.end();
  }
  const paired = request.headers.cookie?.includes("station=ok");
  response.writeHead(paired ? 200 : 401, { "content-type": "text/html" });
  response.end(`<!doctype html><title>${paired ? "station" : "locked"}</title>`);
});

function finish(error) {
  if (error) console.error(error);
  else console.log(`Smoke test passed. Sheets: ${output}`);
  app.exit(error ? 1 : 0);
}

const until = async (check) => {
  while (!(await check())) await new Promise((resolve) => setTimeout(resolve, 50));
};

async function run() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const jobs = [];
  const outside = [];
  let install;
  const updates = {
    byItself: true,
    check: async () => null,
    install: (onProgress) => new Promise((_resolve, reject) => {
      onProgress(40);
      install = reject;
    }),
  };
  const settings = [];
  const { window, views, select, finishSignIn } = openApp(origin, {
    openSettings: async (name) => void settings.push(name),
    openExternal: async (url) => void outside.push(url),
    updates,
    print: async (contents, request) => {
      const pageSize = pageSizeMicrons(request.sheet);
      const pdf = await contents.printToPDF({
        printBackground: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        pageSize: { width: pageSize.width / 25400, height: pageSize.height / 25400 },
      });
      writeFileSync(join(output, `${jobs.length}-${request.layout}.pdf`), pdf);
      jobs.push(request.layout);
    },
  });
  const manage = views.manage.webContents;
  const page = views.print.webContents;
  page.getPrintersAsync = async () => [{ name: "DNP", displayName: "DNP" }];
  const evaluate = (code) => page.executeJavaScript(code);
  const title = (text) => until(() => page.getTitle() === text && !page.isLoading());

  // Google's button goes to the computer's browser, and the app signs in with
  // what comes back.
  await until(() => manage.getTitle() === "sign in" && !manage.isLoading());
  await manage.executeJavaScript('document.querySelector("a").click()');
  await until(() => outside.length === 1);
  const asked = new URL(outside[0]);
  assert.equal(asked.pathname, "/auth/start/google");
  assert.equal(await finishSignIn("com.altazuz.booth://signed-in?pass=good"), true);
  await until(() => manage.getTitle() === "dashboard" && !manage.isLoading());
  select("print");
  await title("pick");
  assert.equal(createHash("sha256").update(exchanged.secret).digest("hex"), asked.searchParams.get("app"));
  assert.equal(exchanged.next, "/print-station");
  assert.equal(await finishSignIn("com.altazuz.booth://signed-in?pass=good"), false, "works once");

  const { items } = Menu.getApplicationMenu().items[0].submenu;
  items[5].click();
  const onPage = (name) => until(() => page.getURL().includes(`/${name}?`) && !page.isLoading());
  await onPage("setup.html");
  assert.equal(await evaluate("getComputedStyle(document.body).display"), "grid", "page.css loads");
  const submit = (link) =>
    evaluate(`document.querySelector("input").value = ${JSON.stringify(link)};
      document.querySelector("form").requestSubmit()`);
  await submit("https://evil.example/pair/station/x?key=1");
  await until(() => evaluate('document.querySelector("[role=alert]").textContent !== ""'));
  await submit(`${origin}/pair/station/event-1?key=secret`);
  await title("station");

  assert.equal(await evaluate("typeof window.omypicSetup"), "undefined");
  assert.deepEqual(await evaluate("omypicDesktop.listPrinters()"), [
    { name: "DNP", displayName: "DNP" },
  ]);
  const send = (request) => `(async () => {
    const draw = document.createElement("canvas");
    [draw.width, draw.height] = ${JSON.stringify(request.size)};
    const pen = draw.getContext("2d");
    pen.fillStyle = "#e8b04a"; pen.fillRect(0, 0, draw.width, draw.height);
    pen.fillStyle = "#123"; pen.font = "bold 160px sans-serif"; pen.fillText("TOP", 60, 200);
    pen.lineWidth = 40; pen.strokeRect(20, 20, draw.width - 40, draw.height - 40);
    const blob = await new Promise((done) => draw.toBlob(done, "image/jpeg"));
    await omypicDesktop.print({ image: await blob.arrayBuffer(), printerName: "${request.printer ?? "DNP"}", layout: "${request.layout}" });
  })()`;
  await Promise.all([
    evaluate(send({ size: [1000, 750], layout: "7.5x10-pair" })),
    evaluate(send({ size: [750, 1000], layout: "7.5x10-pair" })),
    evaluate(send({ size: [1500, 1000], layout: "10x15" })),
    evaluate(send({ size: [1000, 750], layout: "7.5x10" })),
  ]);
  assert.equal(jobs.length, 4);
  await assert.rejects(evaluate(send({ size: [9, 9], layout: "10x15", printer: "Other" })), /PRINTER_NOT_FOUND/);
  await evaluate('omypicDesktop.openPrinterSettings("DNP")');
  await assert.rejects(evaluate('omypicDesktop.openPrinterSettings("Other")'), /PRINTER_NOT_FOUND/);
  assert.deepEqual(settings, ["DNP"]);

  page.loadFile(join(import.meta.dirname, "../src/offline.html"));
  await until(() => page.getURL().endsWith("offline.html") && !page.isLoading());
  await evaluate("omypicSetup.retry()");
  await title("station"); // reopened from memory, with the cookie

  // The magnets have a tab, and the dashboard's page says which tab is lit.
  const bar = views.tabs.webContents;
  const press = (tab) => bar.executeJavaScript(`document.querySelector("[data-tab=${tab}]").click()`);
  const lit = (tab) => until(() => bar.executeJavaScript(`document.querySelector("[aria-selected=true]")?.dataset.tab === "${tab}"`));
  const managing = (name) => until(() => manage.getTitle() === name && !manage.isLoading());
  await press("magnets");
  await managing("magnets");
  await lit("magnets");
  assert.equal(window.contentView.children.at(-1), views.manage, "the magnets are in front");
  await press("print");
  await lit("print");
  await press("manage");
  await managing("dashboard");
  await lit("manage");
  await manage.executeJavaScript('void history.pushState(null, "", "/dashboard/magnets/event-1")');
  await lit("magnets");
  await press("manage");
  await managing("dashboard");

  // The dashboard's links: the booth gets its own window without this app's
  // functions, and a station opens in the printing tab.
  select("manage");
  const open = (path) => manage.executeJavaScript(`void window.open("${path}")`, true);
  await open("/booth/event-1");
  await until(() => BrowserWindow.getAllWindows().some((w) => w.webContents.getURL().endsWith("/booth/event-1")));
  const booth = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith("/booth/event-1"));
  await until(() => !booth.webContents.isLoading());
  assert.equal(await booth.webContents.executeJavaScript("typeof window.omypicDesktop"), "undefined");
  booth.destroy();
  // A computer connected from the iPad does this by itself, without a click.
  await manage.executeJavaScript('void window.open("/print-station/event-2")', false);
  await until(() => page.getURL().endsWith("/print-station/event-2"));
  assert.equal(window.contentView.children.at(-1), views.print, "the printing tab is in front");
  const tabs = views.tabs.webContents;
  await until(() => tabs.executeJavaScript('document.querySelector("[data-tab=print]").ariaSelected === "true"'));

  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  page.reload();
  await onPage("offline.html");
  assert.ok((await evaluate("document.querySelector('h1').textContent")).length > 0);

  // The update page: what it shows while it downloads, and when that fails.
  await page.loadFile(join(import.meta.dirname, "../src/update.html"), {
    query: { lang: "en", "by-itself": "1", later: "1" },
  });
  const visible = () => evaluate("[...document.querySelectorAll('button, progress')].filter((e) => !e.hidden).map((e) => e.id || e.value)");
  assert.deepEqual(await visible(), ["now", "later"]);
  await evaluate('document.getElementById("now").click()');
  await until(async () => (await visible()).join() === "40");
  install(new Error("no internet"));
  await until(async () => (await visible()).join() === "now,download,later");
}

app.whenReady().then(run).then(() => finish(), finish);
