import { access, constants, copyFile, mkdir, readdir, readFile, rename, rm, stat, statfs, utimes, writeFile } from "node:fs/promises";
import { basename, join, sep } from "node:path";

/**
 * Memory cards of cameras, and the folders on the computer that their photos
 * are copied to: <Pictures>/Altazuz/<event>/1, 2, 3 and so on. Each copy takes
 * only what was taken since the one before it. A card is only read, never
 * changed.
 */

const PICTURE = /\.jpe?g$/i;
const RAW = /\.(cr2|cr3|crw|nef|nrw|arw|srf|sr2|raf|rw2|orf|dng|pef|heic|heif|hif)$/i;
const NOTES = ".altazuz.json";
/** A longer break than this means that the photos before it are of another day. */
const BREAK_MS = 6 * 60 * 60 * 1000;
/** Photos this long after an event's last ones may be of the next event. */
const NEXT_EVENT_MS = 12 * 60 * 60 * 1000;
/** Room that stays free on the computer. */
const SPARE_BYTES = 500 * 1024 * 1024;

const stem = (name) => name.replace(/\.[^.]+$/, "").toLowerCase();
const byTime = (a, b) => a.at - b.at || a.name.localeCompare(b.name, "en", { numeric: true });
/** The same photo, also when its card is read by another computer's clock. */
const keyOf = ({ name, size }) => `${name.toLowerCase()} ${size}`;

/** The cards in the computer now. Every camera keeps its photos under DCIM. */
export async function findCards(roots) {
  const found = await Promise.all(
    roots.map(async (root) => ((await isFolder(join(root, "DCIM"))) ? root : null)),
  );
  return found.filter(Boolean);
}

const isFolder = (path) => stat(path).then((is) => is.isDirectory(), () => false);

/** All files below a folder. What can't be opened is left out. */
async function filesIn(folder, depth) {
  const entries = await readdir(folder, { withFileTypes: true });
  const lists = await Promise.all(
    entries
      // Macs leave ._ files, which hold no picture.
      .filter(({ name }) => !name.startsWith("."))
      .map(async (entry) => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) return depth ? filesIn(path, depth - 1).catch(() => []) : [];
        return entry.isFile() ? [path] : [];
      }),
  );
  return lists.flat();
}

async function picturesIn(folder, depth) {
  const files = await filesIn(folder, depth);
  const pictures = [];
  for (const path of files.filter((file) => PICTURE.test(file))) {
    const { size, mtimeMs } = await stat(path);
    if (size) pictures.push({ path, name: basename(path), size, at: Math.round(mtimeMs) });
  }
  const names = new Set(pictures.map(({ name }) => stem(name)));
  return {
    pictures: pictures.sort(byTime),
    unread: files.map((file) => basename(file)).filter((name) => RAW.test(name) && !names.has(stem(name))).length,
  };
}

/** When the last shoot on a card began. */
export function lastShoot(pictures) {
  let start = pictures.at(-1)?.at ?? 0;
  for (let i = pictures.length - 1; i > 0 && start - pictures[i - 1].at < BREAK_MS; i--) start = pictures[i - 1].at;
  return start;
}

const folderName = (title) =>
  // What Windows allows in a name, which also must not end in a dot or a space.
   
  title.replace(/[<>:"/\\|?*\u0000-\u001f\u200e\u200f\u202a-\u202e]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).replace(/[. ]+$/, "") || "Altazuz";

export function createFolders(base) {
  /** The event's folder and what is known of it, or null. */
  async function find(eventId) {
    const names = await readdir(base).catch(() => []);
    for (const name of names) {
      const folder = join(base, name);
      const notes = await readNotes(folder);
      if (notes?.event === eventId) return { folder, notes };
    }
    return null;
  }

  async function findOrMake(eventId, title) {
    const known = await find(eventId);
    if (known) return known;
    await mkdir(base, { recursive: true });
    const name = folderName(title);
    for (let i = 1; ; i++) {
      const folder = join(base, i === 1 ? name : `${name} ${i}`);
      try {
        await mkdir(folder);
      } catch (error) {
        if (error.code === "EEXIST") continue;
        throw error;
      }
      const notes = { event: eventId, since: null, copied: [], last: 0, open: false, until: null };
      await writeNotes(folder, notes);
      return { folder, notes };
    }
  }

  /** What a card has for the event: photos to copy, and older ones. */
  async function sort(eventId, card) {
    const { pictures, unread } = await picturesIn(join(card, "DCIM"), 2);
    const notes = (await find(eventId))?.notes;
    const copied = new Set(notes?.copied);
    const since = notes?.since ?? lastShoot(pictures);
    const left = pictures.filter((picture) => !copied.has(keyOf(picture)));
    return {
      since,
      unread,
      fresh: left.filter(({ at }) => at >= since),
      older: left.filter(({ at }) => at < since),
    };
  }

  /** What was copied to other events. */
  async function copiedElsewhere(eventId) {
    const copied = new Set();
    for (const name of await readdir(base).catch(() => [])) {
      const notes = await readNotes(join(base, name));
      if (notes && notes.event !== eventId) for (const key of notes.copied) copied.add(key);
    }
    return copied;
  }

  /** Copies photos into the event's next numbered folder, and writes down which. */
  async function fill(eventId, title, chosen, since, onProgress) {
    const { folder, notes } = await findOrMake(eventId, title);
    const { bavail, bsize } = await statfs(folder);
    if (bavail * bsize < chosen.reduce((sum, { size }) => sum + size, SPARE_BYTES)) throw new Error("DISK_FULL");

    notes.since ??= since;
    if (!notes.open) notes.last++;
    notes.open = true;
    const into = join(folder, String(notes.last));
    await mkdir(into, { recursive: true });
    await writeNotes(folder, notes);
    try {
      for (const [i, picture] of chosen.entries()) {
        await copyOne(picture, into);
        notes.copied.push(keyOf(picture));
        notes.until = Math.max(notes.until ?? 0, picture.at);
        // Not after each one: on a slow disk the notes would take longer.
        if (i % 20 === 19) await writeNotes(folder, notes);
        onProgress({ folder: notes.last, done: i + 1, of: chosen.length });
      }
      notes.open = false;
    } catch (error) {
      throw new Error(error.code === "ENOSPC" ? "DISK_FULL" : "CARD_STOPPED", { cause: error });
    } finally {
      await writeNotes(folder, notes);
    }
    return notes.last;
  }

  return {
    /** The event gets its folder as soon as it is opened. */
    open: async (eventId, title) => (await findOrMake(eventId, title)).folder,

    /**
     * What a card has for the event. `sure` is false when the photos seem to be
     * of another one: then nothing is copied before somebody says so.
     */
    async look(eventId, card) {
      const { fresh, older, unread } = await sort(eventId, card);
      const { until } = (await find(eventId))?.notes ?? {};
      const others = await copiedElsewhere(eventId);
      const sure =
        !fresh.some((picture) => others.has(keyOf(picture))) &&
        (!until || !fresh.length || fresh[0].at - until < NEXT_EVENT_MS);
      return { fresh: fresh.length, older: older.length, unread, sure };
    },

    /**
     * Copies the new photos of a card into the next numbered folder, and with
     * `older` those from before the event too. When the card is pulled out in
     * the middle, the next copy goes on in the same folder.
     */
    async copy(eventId, title, card, older, onProgress) {
      const found = await sort(eventId, card);
      const chosen = older ? [...found.older, ...found.fresh].sort(byTime) : found.fresh;
      const rest = older ? 0 : found.older.length;
      if (!chosen.length) return { folder: null, copied: 0, older: rest, unread: found.unread };
      const folder = await fill(eventId, title, chosen, found.since, onProgress);
      return { folder, copied: chosen.length, older: rest, unread: found.unread };
    },

    /**
     * Photos that somebody chose on this computer come to the event's folder
     * too, so that everything is worked on from one place. Returns how many
     * were new.
     */
    async add(eventId, title, paths, onProgress) {
      const { folder, notes } = await findOrMake(eventId, title);
      const copied = new Set(notes.copied);
      const chosen = [];
      for (const path of paths) {
        const name = basename(path);
        if (!PICTURE.test(name) || name.startsWith(".") || path.startsWith(folder + sep)) continue;
        const { size, mtimeMs } = await stat(path);
        const picture = { path, name, size, at: Math.round(mtimeMs) };
        if (size && !copied.has(keyOf(picture))) chosen.push(picture);
      }
      // What was chosen by hand says nothing of when the event began.
      if (chosen.length) await fill(eventId, title, chosen.sort(byTime), null, onProgress);
      return chosen.length;
    },

    /** The photos in the event's folders, also those that somebody put there. */
    async list(eventId) {
      const known = await find(eventId);
      if (!known) return [];
      const { pictures } = await picturesIn(known.folder, 2);
      return pictures.map(({ path, name, size, at }) => ({
        path: path.slice(known.folder.length + 1).split(sep).join("/"),
        name,
        size,
        at,
      }));
    },

    /** Only a photo of the event's own folders. */
    async read(eventId, path) {
      const known = await find(eventId);
      const parts = String(path).split("/");
      if (!known || !PICTURE.test(path) || parts.some((part) => !part || part.startsWith(".") || /[\\:]/.test(part))) {
        throw new Error("PHOTO_NOT_FOUND");
      }
      return readFile(join(known.folder, ...parts)).catch(() => {
        throw new Error("PHOTO_NOT_FOUND");
      });
    },

    folderOf: async (eventId) => (await find(eventId))?.folder ?? null,
  };
}

async function copyOne({ path, name, size, at }, into) {
  let to = join(into, name);
  // Cameras begin a new folder on the card after 9999, with the same names.
  for (let i = 2; await exists(to); i++) to = join(into, name.replace(/(\.[^.]+)$/, ` (${i})$1`));
  const part = join(into, `.${name}.part`);
  try {
    await copyFile(path, part);
    if ((await stat(part)).size !== size) throw new Error("the copy is not whole");
    await utimes(part, at / 1000, at / 1000);
    await rename(part, to);
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
}

const exists = (path) => access(path, constants.F_OK).then(() => true, () => false);

async function readNotes(folder) {
  try {
    const { event, since, copied, last, open, until } = JSON.parse(await readFile(join(folder, NOTES), "utf8"));
    if (typeof event !== "string") return null;
    return {
      event,
      since: Number.isFinite(since) ? since : null,
      copied: Array.isArray(copied) ? copied : [],
      last: Number.isInteger(last) ? last : 0,
      open: open === true,
      until: Number.isFinite(until) ? until : null,
    };
  } catch {
    return null;
  }
}

/** Written beside the old notes first, so that a power cut leaves one of them whole. */
async function writeNotes(folder, notes) {
  const next = join(folder, `${NOTES}.new`);
  await writeFile(next, JSON.stringify(notes));
  await rename(next, join(folder, NOTES));
}
