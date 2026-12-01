// Maps a PC install to engine files. source: { paths, read, readRange, size }.

import manifest from "./manifest.json" with { type: "json" };
import {
  decodeAdf,
  decodeWav,
  encodeMp3,
  nearestMp3Rate,
  parseImgDir,
  parseSdt,
  patchSdtRates,
  pcm16,
} from "./formats.js";

const IMGS = [
  { prefix: "models/gta3.img/", img: "models/gta3.img", dir: "models/gta3.dir" },
  { prefix: "anim/cuts.img/", img: "anim/cuts.img", dir: "anim/cuts.dir" },
];

const REQUIRED = [
  "models/gta3.img",
  "models/gta3.dir",
  "anim/cuts.img",
  "anim/cuts.dir",
  "audio/sfx.raw",
  "audio/sfx.sdt",
  "data/handling.cfg",
  "data/main.scm",
  "text/american.gxt",
];

// Canonicalize browser-provided relative paths before matching. Some file
// providers expose backslashes, leading "./", or repeated separators.
function normalizeInstallPath(path) {
  return String(path)
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\.\/+/, "")
    .replace(/^\/+|\/+$/g, "")
    .toLowerCase();
}

// Lower-case path -> original source path; locate the install root by the
// required models archive rather than assuming the selected folder's name.
export function indexInstall(paths) {
  const normalized = paths.map((original) => ({
    original,
    path: normalizeInstallPath(original),
  }));
  const marker = normalized.find(({ path }) => /(^|\/)models\/gta3\.img$/.test(path));
  if (!marker) return null;

  const root = marker.path.slice(0, -"models/gta3.img".length);
  const index = new Map();
  for (const entry of normalized) {
    if (entry.path.startsWith(root)) {
      index.set(entry.path.slice(root.length), entry.original);
    }
  }

  // Recover an unambiguous required path if a browser/provider unexpectedly
  // prefixes an individual entry differently from its sibling files.
  for (const required of REQUIRED) {
    if (index.has(required)) continue;
    const matches = normalized.filter(({ path }) => path === required || path.endsWith("/" + required));
    if (matches.length === 1) index.set(required, matches[0].original);
  }

  return index;
}

// hash(path) may return null to skip a file.
export async function validateInstall(index, hash) {
  const missing = REQUIRED.filter((p) => !index.has(p));
  const mismatched = [];
  if (hash && missing.length === 0) {
    const byName = new Map();
    for (const [lower, real] of index) byName.set(lower.split("/").pop(), real);
    for (const [name, expected] of Object.entries(manifest.sha256)) {
      const real = byName.get(name);
      if (!real) continue;
      const actual = await hash(real);
      if (actual !== null && actual !== expected) mismatched.push(name);
    }
  }
  return { missing, mismatched };
}

// emit(kind, path, bytes) with kind "data" (package) or "fetched".
// skipFetched: fetched files already written by an interrupted import.
export async function convertInstall({ source, index, readRevcFile, emit, onProgress, skipFetched = 0, includeFetched = true }) {
  const real = (p) => {
    const r = index.get(p);
    if (!r) throw new Error(`missing file in the game folder: ${p}`);
    return r;
  };
  const dataSet = new Set(manifest.dataFiles);
  const revcSet = new Set(manifest.revcFiles);

  const imgEntries = new Map();
  for (const img of IMGS) {
    const entries = parseImgDir(await source.read(real(img.dir)));
    for (const e of entries) imgEntries.set(img.prefix + e.name, { img: img.img, ...e });
  }
  const readImgEntry = (e) => source.readRange(real(e.img), e.offset, e.size);

  const audio = [...index.keys()].filter(
    (p) => p.startsWith("audio/") && /\.(wav|mp3|adf)$/.test(p) && !dataSet.has(p),
  );
  const sdtBytes = await source.read(real("audio/sfx.sdt"));
  const sfx = parseSdt(sdtBytes);

  const fetchedImg = [...imgEntries.keys()].filter((p) => !dataSet.has(p));
  const total = manifest.dataFiles.length + fetchedImg.length + audio.length + sfx.length;
  let done = 0;
  const tick = () => onProgress?.(++done, total);

  // Fetched files always come in the same order, so a resumed import skips
  // the first ones without doing their work.
  let fetchedCount = 0;
  const fetched = async (path, produce) => {
    const current = fetchedCount++;
    if (includeFetched && current >= skipFetched) {
      await emit("fetched", path, await produce());
    }
    tick();
  };

  // The rates encodeMp3 will use, for the patched sfx.sdt.
  const rates = sfx.map((e) => nearestMp3Rate(e.rate));
  const sfxRaw = real("audio/sfx.raw");
  for (let n = 0; n < sfx.length; n++) {
    const { offset, size, rate } = sfx[n];
    await fetched(`audio/sfx.raw/${n}.mp3`, async () =>
      encodeMp3(pcm16(await source.readRange(sfxRaw, offset, size)), rate).bytes,
    );
  }

  for (const p of manifest.dataFiles) {
    let bytes;
    if (revcSet.has(p)) bytes = await readRevcFile(p);
    else if (p === "audio/sfx.sdt") bytes = patchSdtRates(sdtBytes, rates);
    else if (imgEntries.has(p)) bytes = await readImgEntry(imgEntries.get(p));
    else if (p.endsWith(".adf")) bytes = decodeAdf(await source.read(real(p)));
    else bytes = await source.read(real(p));
    await emit("data", p, bytes);
    tick();
  }

  for (const p of fetchedImg) {
    await fetched(p, () => readImgEntry(imgEntries.get(p)));
  }

  for (const p of audio) {
    await fetched(p, async () => {
      const bytes = await source.read(real(p));
      if (p.endsWith(".adf")) return decodeAdf(bytes);
      if (!p.endsWith(".wav")) return bytes;
      // The engine only decodes MP3, but asks for the .wav name.
      const { rate, samples } = decodeWav(bytes);
      return encodeMp3(samples, rate).bytes;
    });
  }
}
