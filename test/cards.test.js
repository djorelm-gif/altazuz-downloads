import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { createFolders, findCards } from "../src/cards.js";

const HOUR = 60 * 60 * 1000;
const NOON = Date.UTC(2026, 11, 30, 12);
const quiet = () => {};
let card, base, folders;

async function shoot(name, at, text = name) {
  const path = join(card, "DCIM", name);
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, text);
  await utimes(path, at / 1000, at / 1000);
}
const copied = (batch, event = "Yael") => readdir(join(base, event, String(batch)));

beforeEach(async () => {
  card = await mkdtemp(join(tmpdir(), "card-"));
  base = join(await mkdtemp(join(tmpdir(), "photos-")), "Altazuz");
  folders = createFolders(base);
});

test("each time only what was taken since goes to the next folder", async () => {
  await shoot("100CANON/IMG_0001.JPG", NOON);
  await shoot("100CANON/IMG_0002.JPG", NOON + HOUR);
  assert.deepEqual(await findCards([card, base]), [card]);
  const first = await folders.copy("e1", "Yael", card, false, quiet);
  assert.deepEqual(first, { folder: 1, copied: 2, older: 0, unread: 0 });
  assert.equal((await folders.copy("e1", "Yael", card, false, quiet)).copied, 0);

  await shoot("100CANON/IMG_0003.JPG", NOON + 2 * HOUR);
  assert.equal((await folders.look("e1", card)).fresh, 1);
  assert.equal((await folders.copy("e1", "Yael", card, false, quiet)).folder, 2);
  assert.deepEqual(await copied(1), ["IMG_0001.JPG", "IMG_0002.JPG"]);
  assert.deepEqual(await copied(2), ["IMG_0003.JPG"]);
  // The time it was taken stays with the copy.
  const { mtimeMs } = await stat(join(base, "Yael", "2", "IMG_0003.JPG"));
  assert.equal(Math.round(mtimeMs), NOON + 2 * HOUR);
  assert.deepEqual((await folders.list("e1")).map(({ path }) => path), ["1/IMG_0001.JPG", "1/IMG_0002.JPG", "2/IMG_0003.JPG"]);
});

test("a card that was emptied, and a second camera, go on with the next folder", async () => {
  await shoot("100CANON/IMG_0001.JPG", NOON);
  await folders.copy("e1", "Yael", card, false, quiet);
  await rm(join(card, "DCIM"), { recursive: true });
  await shoot("100CANON/IMG_0001.JPG", NOON + HOUR, "another photo");
  assert.equal((await folders.copy("e1", "Yael", card, false, quiet)).folder, 2);
  await shoot("101_FUJI/DSCF0001.JPG", NOON + HOUR / 2);
  assert.equal((await folders.copy("e1", "Yael", card, false, quiet)).folder, 3);
});

test("photos of another day are only told of, until they are asked for", async () => {
  await shoot("100CANON/OLD.JPG", NOON - 48 * HOUR);
  await shoot("100CANON/NEW.JPG", NOON);
  const first = await folders.copy("e1", "Yael", card, false, quiet);
  assert.deepEqual([first.copied, first.older], [1, 1]);
  assert.equal((await folders.copy("e1", "Yael", card, false, quiet)).copied, 0);
  assert.equal((await folders.copy("e1", "Yael", card, true, quiet)).copied, 1);
  assert.deepEqual(await copied(2), ["OLD.JPG"]);
});

test("a card pulled out in the middle loses nothing", async () => {
  for (const i of [1, 2, 3]) await shoot(`100CANON/IMG_${i}.JPG`, NOON + i);
  const pull = ({ done }) => {
    if (done === 1) throw new Error("gone");
  };
  await assert.rejects(folders.copy("e1", "Yael", card, false, pull), /CARD_STOPPED/);
  const again = await folders.copy("e1", "Yael", card, false, quiet);
  assert.deepEqual([again.folder, again.copied], [1, 2]);
  assert.deepEqual(await copied(1), ["IMG_1.JPG", "IMG_2.JPG", "IMG_3.JPG"]);
});

test("the same name twice, RAW files and a Mac's leftovers", async () => {
  await shoot("100CANON/IMG_1.JPG", NOON, "one");
  await shoot("101CANON/IMG_1.JPG", NOON + 1, "and two");
  await shoot("101CANON/IMG_1.CR3", NOON + 1);
  await shoot("101CANON/IMG_2.CR3", NOON + 2);
  await shoot("101CANON/._IMG_1.JPG", NOON + 2);
  const { copied: count, unread } = await folders.copy("e1", "Yael", card, false, quiet);
  assert.deepEqual([count, unread], [2, 1]);
  assert.deepEqual(await copied(1), ["IMG_1 (2).JPG", "IMG_1.JPG"]);
});

test("two events of one name have folders of their own", async () => {
  await shoot("100CANON/IMG_1.JPG", NOON);
  await folders.copy("e1", 'בת מצווה: "נועה" ', card, false, quiet);
  await folders.copy("e2", 'בת מצווה: "נועה" ', card, false, quiet);
  assert.deepEqual((await readdir(base)).sort(), ["בת מצווה נועה", "בת מצווה נועה 2"]);
  assert.equal((await folders.list("e2")).length, 1);
  assert.equal(await folders.folderOf("e3"), null);
});

test("only the event's own photos can be read", async () => {
  await shoot("100CANON/IMG_1.JPG", NOON);
  await folders.copy("e1", "Yael", card, false, quiet);
  await writeFile(join(base, "secret.jpg"), "no");
  assert.equal(String(await folders.read("e1", "1/IMG_1.JPG")), "100CANON/IMG_1.JPG");
  for (const path of ["../secret.jpg", "1/../../secret.jpg", "/etc/passwd", ".altazuz.json", "1\\..\\..\\secret.jpg", "C:/a.jpg", undefined]) {
    await assert.rejects(folders.read("e1", path), /PHOTO_NOT_FOUND/, String(path));
  }
  assert.ok(JSON.parse(await readFile(join(base, "Yael", ".altazuz.json"), "utf8")).copied.length);
});

test("photos that seem to be of another event wait for a word", async () => {
  await shoot("100CANON/IMG_1.JPG", NOON);
  assert.equal((await folders.look("e1", card)).sure, true);
  await folders.copy("e1", "Yael", card, false, quiet);
  assert.equal((await folders.look("e2", card)).sure, false, "they are in the first event's folder");
  await rm(join(card, "DCIM"), { recursive: true });
  await shoot("100CANON/IMG_2.JPG", NOON + 3 * HOUR);
  assert.equal((await folders.look("e1", card)).sure, true);
  await shoot("100CANON/IMG_2.JPG", NOON + 24 * HOUR);
  assert.equal((await folders.look("e1", card)).sure, false, "a day after the event");
});

test("photos chosen on the computer come to the event's folder once", async () => {
  const folder = await folders.open("e1", "Yael");
  assert.equal(folder, join(base, "Yael"));
  await shoot("a/IMG_1.JPG", NOON);
  const paths = [join(card, "DCIM/a/IMG_1.JPG")];
  assert.equal(await folders.add("e1", "Yael", paths, quiet), 1);
  assert.equal(await folders.add("e1", "Yael", paths, quiet), 0);
  assert.equal(await folders.add("e1", "Yael", [join(folder, "1/IMG_1.JPG")], quiet), 0);
  assert.deepEqual(await copied(1), ["IMG_1.JPG"]);
  assert.equal((await folders.look("e1", card)).fresh, 0, "a card with it has nothing new");
});
