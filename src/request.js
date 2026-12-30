import { INCH, LAYOUTS } from "./layout.js";

const MAX_IMAGE_BYTES = 40 * 1024 * 1024;

const SIGNATURES = [
  ["image/jpeg", [0xff, 0xd8, 0xff]],
  ["image/png", [0x89, 0x50, 0x4e, 0x47]],
];

export function parsePrintRequest(input) {
  const { image, printerName, layout = "10x15", copies = 1, printerPaper = false, page } = input ?? {};
  if (!(image instanceof ArrayBuffer) || image.byteLength === 0) throw new Error("IMAGE_REQUIRED");
  if (image.byteLength > MAX_IMAGE_BYTES) throw new Error("IMAGE_TOO_LARGE");
  // Without a name the sheet goes to the default printer of the computer.
  if (printerName !== undefined && (typeof printerName !== "string" || !printerName)) {
    throw new Error("BAD_PRINTER");
  }
  if (typeof layout !== "string" || !Object.hasOwn(LAYOUTS, layout)) throw new Error("UNKNOWN_LAYOUT");
  if (!Number.isInteger(copies) || copies < 1 || copies > 10) throw new Error("BAD_COPIES");

  if (typeof printerPaper !== "boolean") throw new Error("BAD_PAPER");

  // In millimeters. From a small label to the largest photo paper.
  const isSide = (side) => Number.isFinite(side) && side >= 40 && side <= 1000;
  if (page !== undefined && !(isSide(page?.width) && isSide(page?.height))) throw new Error("BAD_PAGE");

  const bytes = Buffer.from(image);
  const match = SIGNATURES.find(([, signature]) => signature.every((byte, i) => bytes[i] === byte));
  if (!match) throw new Error("NOT_A_JPEG_OR_PNG");
  return {
    dataUrl: `data:${match[0]};base64,${bytes.toString("base64")}`,
    printerName,
    layout,
    sheet: page ? { width: page.width / INCH, height: page.height / INCH, cells: 1 } : LAYOUTS[layout],
    copies,
    printerPaper,
  };
}
