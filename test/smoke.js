// Runs the real app against a stand-in website and saves each sheet as a PDF
// instead of printing it. Usage: npm run smoke [-- output-folder]
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app } from "electron";
import { openStation } from "../src/app.js";
import { LAYOUTS, pageSizeMicrons } from "../src/layout.js";

const output = process.argv.slice(2).find((arg) => !arg.startsWith("-") && !arg.endsWith(".js")) ??
  mkdtempSync(join(tmpdir(), "omypic-smoke-"));
mkdirSync(output, { recursive: true });
app.setPath("userData", mkdtempSync(join(tmpdir(), "omypic-user-")));
setTimeout(() => finish(new Error("Timed out")), 20_000).unref();

const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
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
  const window = openStation(origin, {
    print: async (contents, request) => {
      const pageSize = pageSizeMicrons(LAYOUTS[request.layout]);
      const pdf = await contents.printToPDF({
        printBackground: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        pageSize: { width: pageSize.width / 25400, height: pageSize.height / 25400 },
      });
      writeFileSync(join(output, `${jobs.length}-${request.layout}.pdf`), pdf);
      jobs.push(request.layout);
    },
  });
  const page = window.webContents;
  page.getPrintersAsync = async () => [{ name: "DNP", displayName: "DNP" }];
  const evaluate = (code) => page.executeJavaScript(code);
  const title = (text) => until(() => page.getTitle() === text && !page.isLoading());

  await until(() => page.getURL().endsWith("setup.html") && !page.isLoading());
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

  window.loadFile(join(import.meta.dirname, "../src/offline.html"));
  await until(() => page.getURL().endsWith("offline.html") && !page.isLoading());
  await evaluate("omypicSetup.retry()");
  await title("station"); // reopened from memory, with the cookie

  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  page.reload();
  await until(() => page.getURL().endsWith("offline.html"));
}

app.whenReady().then(run).then(() => finish(), finish);
