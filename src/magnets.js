import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { app, shell } from "electron";
import { createFolders, findCards } from "./cards.js";
import { handle } from "./printing.js";

const LOOK_MS = 2_000;
/** Cards are looked for only while these pages are open. */
const PAGES = /^\/dashboard\/magnets(\/|$)/;
/** A drive of the network that is away can take half a minute to say so. */
const SLOW_MS = 1_500;
const SLOW_REST_MS = 5 * 60 * 1000;

/** Where cards appear. In tests it is a folder that stands for them. */
async function drives() {
  const test = !app.isPackaged && process.env.ALTAZUZ_CARDS;
  if (process.platform === "win32" && !test) {
    return [..."DEFGHIJKLMNOPQRSTUVWXYZ"].map((letter) => `${letter}:\\`);
  }
  const under = test || (process.platform === "darwin" ? "/Volumes" : `/media/${process.env.USER}`);
  return (await readdir(under).catch(() => [])).map((name) => join(under, name));
}

/** Gives the site's magnets screen the memory cards and the photos' folders. */
export function registerMagnets(appOrigin, contents, { base = join(app.getPath("pictures"), "Altazuz") } = {}) {
  const folders = createFolders(base);
  const fromSite = (url) => new URL(url).origin === appOrigin;
  let cards = [];
  let copying = Promise.resolve();
  const resting = new Map();

  async function look() {
    // Going over every drive all day is what antivirus programs suspect.
    if (contents.isDestroyed() || !PAGES.test(new URL(contents.getURL() || "about:blank").pathname)) {
      cards = [];
      return;
    }
    const now = Date.now();
    const awake = (await drives()).filter((drive) => (resting.get(drive) ?? 0) < now);
    const found = await Promise.all(
      awake.map(async (drive) => {
        const began = Date.now();
        // Asked again only when it has answered.
        resting.set(drive, Infinity);
        const answer = findCards([drive]).then((list) => {
          resting.set(drive, Date.now() - began > SLOW_MS ? Date.now() + SLOW_REST_MS : 0);
          return list;
        });
        return Promise.race([answer, new Promise((done) => setTimeout(done, SLOW_MS, []))]);
      }),
    );
    const next = found.flat();
    if (next.join() === cards.join()) return;
    cards = next;
    if (!contents.isDestroyed()) contents.send("magnets:cards", cards);
  }
  const timer = setInterval(() => void look().catch((error) => console.error("cards", error)), LOOK_MS);
  timer.unref?.();
  contents.on("destroyed", () => clearInterval(timer));

  const event = (id) => {
    if (typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) throw new Error("BAD_EVENT");
    return id;
  };
  const card = (path) => {
    if (!cards.includes(path)) throw new Error("CARD_GONE");
    return path;
  };
  handle("magnets:cards", fromSite, () => cards);
  handle("magnets:look", fromSite, (_event, input) => folders.look(event(input?.eventId), card(input?.card)));
  handle("magnets:folder", fromSite, (_event, input) => folders.open(event(input?.eventId), String(input?.title ?? "")));
  /** One after another, and the page is told how far it is. */
  const inTurn = (sender, run) => {
    const job = copying.then(() =>
      run((progress) => {
        if (!sender.isDestroyed()) sender.send("magnets:progress", progress);
      }),
    );
    copying = job.catch(() => {});
    return job;
  };
  handle("magnets:copy", fromSite, ({ sender }, input) =>
    inTurn(sender, (tell) =>
      folders.copy(event(input?.eventId), String(input?.title ?? ""), card(input?.card), input?.older === true, tell),
    ),
  );
  // The paths come from files that somebody chose: preload.cjs reads them, not the page.
  handle("magnets:add", fromSite, ({ sender }, input) =>
    inTurn(sender, (tell) =>
      folders.add(event(input?.eventId), String(input?.title ?? ""), (input?.paths ?? []).filter((path) => typeof path === "string" && path), tell),
    ),
  );
  handle("magnets:list", fromSite, (_event, input) => folders.list(event(input?.eventId)));
  handle("magnets:read", fromSite, (_event, input) => folders.read(event(input?.eventId), input?.path));
  handle("magnets:open", fromSite, async (_event, input) => {
    const folder = await folders.folderOf(event(input?.eventId));
    if (folder) await shell.openPath(folder);
  });
  // To the bin of the computer, where it can be taken back from.
  handle("magnets:trash", fromSite, async (_event, input) => {
    const folder = await folders.folderOf(event(input?.eventId));
    if (folder) await shell.trashItem(folder);
  });
}
