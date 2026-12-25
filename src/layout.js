const INCH = 25.4;

// Dye-sublimation "10x15" media is really 4x6 inches, so sizes are in inches.
export const LAYOUTS = {
  "10x15": { width: 4, height: 6, cells: 1 },
  // Two 7.5x10 magnets on one 10x15 sheet, cut across the middle.
  "7.5x10-pair": { width: 4, height: 6, cells: 2 },
  // One 7.5x10 sheet, for printers that offer a 4x3 inch paper size.
  "7.5x10": { width: 4, height: 3, cells: 1 },
  "13x18": { width: 5, height: 7, cells: 1 },
  "15x20": { width: 6, height: 8, cells: 1 },
};

export function pageSizeMicrons({ width, height }) {
  return { width: Math.round(width * INCH * 1000), height: Math.round(height * INCH * 1000) };
}

// On the printer's own paper size the sheet fills whatever page the driver has.
// The photo is turned to match its cell, then fills it; overflow is cropped evenly.
export function sheetHtml(layoutName, dataUrl, image, printerPaper = false) {
  const { width, height, cells } = LAYOUTS[layoutName];
  const cellHeight = height / cells;
  const turn = image.width !== image.height && image.width > image.height !== width > cellHeight;
  const [w, h] = turn ? [cellHeight, width] : [width, cellHeight];
  const x = (inches) => (printerPaper ? `${(100 * inches) / width}vw` : `${inches}in`);
  const y = (inches) => (printerPaper ? `${(100 * inches) / height}vh` : `${inches}in`);
  // A turned photo swaps its sides, so its width follows the page's height.
  const size = turn ? `width: ${y(w)}; height: ${x(h)}` : `width: ${x(w)}; height: ${y(h)}`;
  const cell = `<div class="cell"><img src="${dataUrl}"></div>`;
  return `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<style>
@page { ${printerPaper ? "" : `size: ${width}in ${height}in; `}margin: 0 }
html, body { margin: 0; width: ${x(width)}; height: ${y(height)}; overflow: hidden }
.cell { position: relative; width: ${x(width)}; height: ${y(cellHeight)}; overflow: hidden }
img { position: absolute; left: 50%; top: 50%; ${size};
  object-fit: cover; transform: translate(-50%, -50%)${turn ? " rotate(90deg)" : ""} }
</style>${cell.repeat(cells)}`;
}
