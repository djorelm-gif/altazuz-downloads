/** Reads which page sizes Windows and CUPS (Mac, Linux) say a printer has. */

/** The printer's name comes in the environment, so it is never read as a command. */
export const PAPERS_SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
$printer = New-Object System.Drawing.Printing.PrinterSettings
if ($env:ALTAZUZ_PRINTER) { $printer.PrinterName = $env:ALTAZUZ_PRINTER }
function Page($p) { [pscustomobject]@{ name = $p.PaperName; width = $p.Width; height = $p.Height } }
$all = @($printer.PaperSizes | ForEach-Object { Page $_ })
ConvertTo-Json -Compress -Depth 4 -InputObject ([pscustomobject]@{ current = (Page $printer.DefaultPageSettings.PaperSize); all = $all })
`;

const MM = 25.4;
const page = (name, width, height) => ({
  name,
  width: Math.round(width * 10) / 10,
  height: Math.round(height * 10) / 10,
});
const isReal = ({ width, height }) => width > 20 && height > 20;

/** Windows measures pages in hundredths of an inch. */
export function windowsPapers(json) {
  const read = ({ name, width, height }) => page(name, (width / 100) * MM, (height / 100) * MM);
  const { current, all } = JSON.parse(json);
  const set = current && read(current);
  return { current: set && isReal(set) ? set : null, all: all.map(read).filter(isReal) };
}

const NAMED = { A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148], Letter: [215.9, 279.4], Legal: [215.9, 355.6] };

/** The size that a name of CUPS stands for, such as w288h432, 4x6 or 100x150mm. */
function cupsPaper(name) {
  const base = name.split(".")[0];
  if (Object.hasOwn(NAMED, base)) return page(name, ...NAMED[base]);
  const points = /^w(\d+)h(\d+)/.exec(base);
  if (points) return page(name, (points[1] / 72) * MM, (points[2] / 72) * MM);
  const sides = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)(mm|cm|in)?/i.exec(name);
  if (!sides) return null;
  const unit = { mm: 1, cm: 10, in: MM }[(sides[3] ?? (Number(sides[1]) > 20 ? "mm" : "in")).toLowerCase()];
  return page(name, sides[1] * unit, sides[2] * unit);
}

/** What `lpoptions -l` printed. The chosen one has a star. */
export function cupsPapers(text) {
  const line = text.split("\n").find((one) => /^(PageSize|media)\//i.test(one)) ?? "";
  const names = line.slice(line.indexOf(":") + 1).trim().split(/\s+/);
  const all = [];
  let current = null;
  for (const name of names) {
    const paper = cupsPaper(name.replace(/^\*/, ""));
    if (!paper || !isReal(paper)) continue;
    all.push(paper);
    if (name.startsWith("*")) current = paper;
  }
  return { current, all };
}
