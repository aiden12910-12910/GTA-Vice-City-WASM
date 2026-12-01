// Read-only source backed by a user-selected File System Access API directory.
export async function directoryHandleSource(root, onProgress) {
  if (!root || root.kind !== "directory" || typeof root.entries !== "function") {
    throw new Error("The selected item is not a readable game folder.");
  }

  const files = new Map();
  const pending = [{ directory: root, prefix: "" }];
  let count = 0;

  while (pending.length) {
    const current = pending.pop();
    for await (const [name, handle] of current.directory.entries()) {
      if (name === ".DS_Store" || name.startsWith("._")) continue;
      const path = current.prefix ? `${current.prefix}/${name}` : name;

      if (handle.kind === "directory") {
        pending.push({ directory: handle, prefix: path });
        continue;
      }
      if (handle.kind !== "file") continue;

      const file = await handle.getFile();
      files.set(path.toLowerCase(), { path, handle, size: file.size });
      count++;
      if (count % 100 === 0) onProgress?.(count, path);
    }
  }

  // Windows/Chromium can omit a file from directory iteration even though
  // the file is visible in Explorer. Re-open handling.cfg by its directory
  // handle as a fallback instead of incorrectly reporting it as missing.
  const marker = [...files.values()].find(({ path }) =>
    /(^|[\\/])models[\\/]gta3\.img$/i.test(path)
  );
  if (marker) {
    const markerPath = marker.path.replace(/\\/g, "/");
    const gameRoot = markerPath.slice(0, markerPath.lastIndexOf("/models/") + 1);
    const handlingPath = gameRoot + "data/handling.cfg";

    if (!files.has(handlingPath.toLowerCase())) {
      const parts = (gameRoot + "data").split("/").filter(Boolean);
      let directory = root;
      for (const part of parts) {
        try {
          directory = await directory.getDirectoryHandle(part);
        } catch (directError) {
          let match = null;
          for await (const [name, handle] of directory.entries()) {
            if (handle.kind === "directory" && name.toLowerCase() === part.toLowerCase()) {
              match = handle;
              break;
            }
          }
          if (!match) throw directError;
          directory = match;
        }
      }

      let handlingHandle;
      try {
        handlingHandle = await directory.getFileHandle("handling.cfg");
      } catch (directError) {
        for await (const [name, handle] of directory.entries()) {
          if (handle.kind === "file" && name.toLowerCase() === "handling.cfg") {
            handlingHandle = handle;
            break;
          }
        }
        if (!handlingHandle) {
          throw new Error("Could not directly open data/handling.cfg: " + (directError?.message || String(directError)));
        }
      }

      const handlingFile = await handlingHandle.getFile();
      files.set(handlingPath.toLowerCase(), {
        path: handlingPath,
        handle: handlingHandle,
        size: handlingFile.size,
      });
      count++;
      onProgress?.(count, handlingPath);
    }
  }
  onProgress?.(count, "");
  const entryFor = (path) => {
    const entry = files.get(String(path).toLowerCase());
    if (!entry) throw new Error(`Missing game file: ${path}`);
    return entry;
  };

  return {
    paths: [...files.values()].map((entry) => entry.path),
    size(path) {
      return entryFor(path).size;
    },
    async read(path) {
      const file = await entryFor(path).handle.getFile();
      return new Uint8Array(await file.arrayBuffer());
    },
    async readRange(path, offset, size) {
      if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset < 0 || size < 0) {
        throw new Error(`Invalid byte range for ${path}`);
      }
      const file = await entryFor(path).handle.getFile();
      return new Uint8Array(await file.slice(offset, offset + size).arrayBuffer());
    },
  };
}
