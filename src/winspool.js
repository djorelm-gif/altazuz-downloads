/**
 * Asks Windows about its printers inside this process. Starting PowerShell for
 * it, every few seconds, is what antivirus programs close an app for.
 */

const LOCAL_AND_CONNECTED = 0x2 | 0x4;
const WORK_OFFLINE = 0x400;
const DC_PAPERS = 2;
const DC_PAPERSIZE = 3;
const DC_PAPERNAMES = 16;
const PAPER_NAME_CHARS = 64;
const DM_OUT_BUFFER = 2;
// Where DEVMODEW keeps the page, and the bits that say it is set.
const DM_FIELDS = 72;
const DM_PAPERSIZE = 78;
const DM_PAPERLENGTH = 80;
const DM_PAPERWIDTH = 82;

let loading;

/** Loaded on first use: only the Windows app has koffi in it. */
const spooler = () => (loading ??= load());

async function load() {
  const { default: koffi } = await import("koffi");
  const lib = koffi.load("winspool.drv");
  const PrinterInfo = koffi.struct({
    server: "str16",
    name: "str16",
    share: "str16",
    port: "str16",
    driver: "str16",
    comment: "str16",
    location: "str16",
    devMode: "void *",
    separator: "str16",
    processor: "str16",
    dataType: "str16",
    parameters: "str16",
    security: "void *",
    attributes: "uint32",
    priority: "uint32",
    defaultPriority: "uint32",
    startTime: "uint32",
    untilTime: "uint32",
    status: "uint32",
    jobs: "uint32",
    averagePpm: "uint32",
  });
  // A printer on a network can answer slowly, so nothing waits on the main thread.
  const later = (signature) => {
    const call = lib.func(signature);
    return (...args) =>
      new Promise((resolve, reject) =>
        call.async(...args, (error, result) => (error ? reject(error) : resolve(result))),
      );
  };
  return {
    koffi,
    PrinterInfo,
    enumPrinters: later(
      "int __stdcall EnumPrintersW(uint32 flags, str16 name, uint32 level, void *out, uint32 size, _Out_ uint32 *needed, _Out_ uint32 *count)",
    ),
    defaultPrinter: later("int __stdcall GetDefaultPrinterW(void *out, _Inout_ uint32 *chars)"),
    openPrinter: later("int __stdcall OpenPrinterW(str16 name, _Out_ void **printer, void *defaults)"),
    closePrinter: later("int __stdcall ClosePrinter(void *printer)"),
    capabilities: later(
      "int __stdcall DeviceCapabilitiesW(str16 name, str16 port, uint16 which, void *out, void *devMode)",
    ),
    documentProperties: later(
      "int32 __stdcall DocumentPropertiesW(void *window, void *printer, str16 name, void *out, void *from, uint32 mode)",
    ),
  };
}

async function printers() {
  const { koffi, PrinterInfo, enumPrinters } = await spooler();
  // One that is added between the two calls needs more room, so try again.
  let size = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    const out = Buffer.alloc(size);
    const needed = [0];
    const count = [0];
    const done = await enumPrinters(LOCAL_AND_CONNECTED, null, 2, size ? out : null, size, needed, count);
    if (done) return count[0] ? koffi.decode(out, koffi.array(PrinterInfo, count[0])) : [];
    if (needed[0] <= size) break;
    size = needed[0];
  }
  throw new Error("Windows did not list its printers");
}

/** [{ name, status, jobs, offline }] */
export async function readWindowsPrinters() {
  return (await printers()).map(({ name, status, jobs, attributes }) => ({
    name,
    status,
    jobs,
    offline: Boolean(attributes & WORK_OFFLINE),
  }));
}

async function defaultName() {
  const { defaultPrinter } = await spooler();
  const chars = [1024];
  const out = Buffer.alloc(chars[0] * 2);
  if (!(await defaultPrinter(out, chars))) throw new Error("No default printer");
  return text(out);
}

const text = (buffer) => buffer.toString("utf16le").split("\0")[0];

/** The person's own settings of the printer, which printing starts from. */
async function devMode(name) {
  const { openPrinter, closePrinter, documentProperties } = await spooler();
  const handle = [null];
  if (!(await openPrinter(name, handle, null))) throw new Error("The printer did not open");
  try {
    const size = await documentProperties(null, handle[0], name, null, null, 0);
    if (size <= 0) throw new Error("The printer has no settings");
    const out = Buffer.alloc(size);
    if ((await documentProperties(null, handle[0], name, out, null, DM_OUT_BUFFER)) < 0) {
      throw new Error("The printer's settings were not read");
    }
    return out;
  } finally {
    await closePrinter(handle[0]);
  }
}

/**
 * The page that is set, in tenths of a millimeter. `papers` are the printer's
 * own, [{ id, name, width, height }]; a page typed by hand is in none of them.
 */
export function pageSet(mode, papers) {
  const fields = mode.readUInt32LE(DM_FIELDS);
  const id = fields & 0x2 ? mode.readInt16LE(DM_PAPERSIZE) : null;
  const listed = papers.find((paper) => paper.id === id);
  if (listed) return listed;
  if ((fields & 0xc) !== 0xc) return null;
  return { id, name: "", width: mode.readInt16LE(DM_PAPERWIDTH), height: mode.readInt16LE(DM_PAPERLENGTH) };
}

/** { current, all } of a printer, or of the default one, in tenths of a millimeter. */
export async function readWindowsPapers(printerName) {
  const { capabilities } = await spooler();
  const name = printerName || (await defaultName());
  const port = (await printers()).find((printer) => printer.name === name)?.port ?? null;
  const ask = (which, out) => capabilities(name, port, which, out, null);

  const count = await ask(DC_PAPERS, null);
  if (count < 0) throw new Error("The printer did not tell its pages");
  // Some drivers count differently from one question to the next.
  const room = count + 64;
  const ids = Buffer.alloc(room * 2);
  const sizes = Buffer.alloc(room * 8);
  const names = Buffer.alloc(room * PAPER_NAME_CHARS * 2);
  const counts = [await ask(DC_PAPERS, ids), await ask(DC_PAPERSIZE, sizes), await ask(DC_PAPERNAMES, names)];
  const all = Array.from({ length: Math.max(0, Math.min(...counts)) }, (_, i) => ({
    id: ids.readUInt16LE(i * 2),
    name: text(names.subarray(i * PAPER_NAME_CHARS * 2, (i + 1) * PAPER_NAME_CHARS * 2)),
    width: sizes.readInt32LE(i * 8),
    height: sizes.readInt32LE(i * 8 + 4),
  }));
  return { current: pageSet(await devMode(name), all), all };
}
