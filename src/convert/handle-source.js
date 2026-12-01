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
