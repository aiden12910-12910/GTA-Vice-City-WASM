// Hybrid USB reader:
// - The current prebuilt engine requires the core package in memory at startup.
// - Other IMG/audio resources are served from the selected folder only when requested.

import manifest from "./manifest.json" with { type: "json" };
import { convertInstall, indexInstall, validateInstall } from "./plan.js";
import { parseImgDir, parseSdt, pcm16, encodeMp3, decodeAdf, decodeWav } from "./formats.js";
import { createPackageIndex } from "./layout.js";
import { directoryHandleSource } from "./handle-source.js";

const BASE = import.meta.env.BASE_URL;
const IMGS = [
  { prefix: "models/gta3.img/", img: "models/gta3.img", dir: "models/gta3.dir" },
  { prefix: "anim/cuts.img/", img: "anim/cuts.img", dir: "anim/cuts.dir" },
];

let state = null;

function postProgress(phase, done, total = 0, detail = "") {
  self.postMessage({ type: "progress", phase, done, total, detail });
}

async function fetchRevcFiles() {
  const output = new Map();
  for (const path of manifest.revcFiles) {
    const response = await fetch(`${BASE}revc/${path}`);
    if (!response.ok) throw new Error(`Could not load built-in reVC file ${path}: HTTP ${response.status}`);
    output.set(path, new Uint8Array(await response.arrayBuffer()));
  }
  return output;
}

async function prepare(handle) {
  postProgress("indexing", 0, 0, "Scanning the selected USB folder");
  const source = await directoryHandleSource(handle, (done, path) => {
    postProgress("indexing", done, 0, path);
  });

  const install = indexInstall(source.paths);
  if (!install) {
    throw new Error("Game folder not recognized. Select the folder that contains the models, data, audio and text folders.");
  }

  const { missing } = await validateInstall(install, null);
  if (missing.length) {
    const related = source.paths
      .filter((path) => /handling\\.cfg$/i.test(path) || /(^|[\\\\/])data([\\\\/]|$)/i.test(path))
      .slice(0, 30);
    const detectedRoot = [...install.keys()].slice(0, 12);
    throw new Error(
      "Required files were not matched: " + missing.join(", ") +
      "\\nDetected folder: " + (handle.name || "(unknown)") +
      "\\nData/handling paths seen: " + (related.join(" | ") || "(none)") +
      "\\nIndexed paths: " + (detectedRoot.join(" | ") || "(none)") +
      "\\nPlease send this full diagnostic message."
    );
  }

  const real = (path) => {
    const value = install.get(path.toLowerCase());
    if (!value) throw new Error(`Missing game file: ${path}`);
    return value;
  };

  const imgEntries = new Map();
  for (const archive of IMGS) {
    const entries = parseImgDir(await source.read(real(archive.dir)));
    for (const entry of entries) {
      imgEntries.set(archive.prefix + entry.name, { archive: archive.img, ...entry });
    }
  }

  postProgress("checking", 0, manifest.dataFiles.length, "Loading built-in browser files");
  const revcFiles = await fetchRevcFiles();
  const revcSet = new Set(manifest.revcFiles);

  let packageSize = 0;
  for (const path of manifest.dataFiles) {
    let size;
    if (revcSet.has(path)) {
      size = revcFiles.get(path)?.byteLength;
    } else if (imgEntries.has(path)) {
      size = imgEntries.get(path).size;
    } else {
      size = source.size(real(path));
    }
    if (!Number.isSafeInteger(size) || size < 0) {
      throw new Error(`Could not determine the size of required game file: ${path}`);
    }
    packageSize += size;
    if (!Number.isSafeInteger(packageSize)) throw new Error("Game package is too large for this browser.");
  }

  // Allocate the exact output size once. The package is transient RAM, not OPFS storage.
  let output;
  try {
    output = new Uint8Array(packageSize);
  } catch {
    throw new Error("Not enough browser memory to prepare the core game files. Use Original Mode or a device with more RAM.");
  }

  const packageIndex = createPackageIndex();
  await convertInstall({
    source,
    index: install,
    readRevcFile: async (path) => {
      const bytes = revcFiles.get(path);
      if (!bytes) throw new Error(`Missing built-in browser file: ${path}`);
      return bytes;
    },
    includeFetched: false,
    async emit(kind, path, bytes) {
      if (kind !== "data") return;
      const start = packageIndex.add(path, bytes.byteLength);
      if (start + bytes.byteLength > output.byteLength) {
        throw new Error("Prepared data exceeded its measured package size.");
      }
      output.set(bytes, start);
    },
    onProgress(done, total) {
      postProgress("converting", done, total);
    },
  });

  const index = packageIndex.toJSON();
  if (index.remote_package_size !== output.byteLength || index.files.length !== manifest.dataFiles.length) {
    throw new Error("Core game package verification failed. No game files were saved to browser storage.");
  }

  const sfxEntries = parseSdt(await source.read(real("audio/sfx.sdt")));
  state = { source, install, imgEntries, sfxEntries, real };

  self.postMessage({
    type: "ready",
    folderName: handle.name,
    bytes: output.byteLength,
    index,
    data: output.buffer,
  }, [output.buffer]);
}

async function readAsset(rawPath) {
  if (!state) throw new Error("USB folder is not ready.");
  const path = decodeURIComponent(String(rawPath)).replace(/^\/+/, "").toLowerCase();
  const parts = path.split("/");
  if (!path || parts.some((part) => !part || part === "." || part === "..")) {
    throw new Error("Invalid USB asset path.");
  }

  const archiveEntry = state.imgEntries.get(path);
  if (archiveEntry) {
    return state.source.readRange(
      state.real(archiveEntry.archive),
      archiveEntry.offset,
      archiveEntry.size,
    );
  }

  const sfxMatch = /^audio\/sfx\.raw\/(\d+)\.mp3$/.exec(path);
  if (sfxMatch) {
    const entry = state.sfxEntries[Number(sfxMatch[1])];
    if (!entry) throw new Error("Sound effect index is out of range.");
    const raw = await state.source.readRange(
      state.real("audio/sfx.raw"),
      entry.offset,
      entry.size,
    );
    return encodeMp3(pcm16(raw), entry.rate).bytes;
  }

  const original = state.install.get(path);
  if (!original) throw new Error(`USB game resource not found: ${path}`);
  const bytes = await state.source.read(original);
  if (path.endsWith(".adf")) return decodeAdf(bytes);
  if (path.endsWith(".wav")) {
    const decoded = decodeWav(bytes);
    return encodeMp3(decoded.samples, decoded.rate).bytes;
  }
  return bytes;
}

self.onmessage = async (event) => {
  const message = event.data || {};
  const port = event.ports?.[0];

  if (message.type === "prepare") {
    try {
      await prepare(message.handle);
    } catch (error) {
      console.error("[on-demand] prepare failed:", error);
      self.postMessage({ type: "error", message: error?.message || String(error) });
    }
    return;
  }

  if (message.type === "asset") {
    if (!port) return;
    try {
      const bytes = await readAsset(message.path);
      const transferable = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      port.postMessage({ bytes: transferable }, [transferable]);
    } catch (error) {
      port.postMessage({
        error: error?.message || String(error),
        status: error?.name === "NotAllowedError" ? 403 : 404,
      });
    } finally {
      port.close();
    }
  }
};
