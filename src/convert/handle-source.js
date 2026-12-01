// Read-only source backed by File objects returned by a user-selected
// <input type="file" webkitdirectory>. Keeping File references does not copy
// file contents; bytes are read only when read() or readRange() is called.
export async function fileListSource(entries, onProgress) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error("No files were provided by the selected game folder.");
  }

  const files = new Map();
  let count = 0;

  for (const entry of entries) {
    const file = entry?.file;
    const originalPath = entry?.path || file?.name;
    if (!(file instanceof File) || typeof originalPath !== "string") continue;

    const path = originalPath.replace(/\\/g, "/").replace(/^\.\//, "");
    if (!path || path.split("/").some((part) => !part || part === "." || part === "..")) continue;
    const name = path.split("/").pop();
    if (name === ".DS_Store" || name.startsWith("._")) continue;

    files.set(path.toLowerCase(), { path, file, size: file.size });
    count++;
    if (count % 100 === 0) onProgress?.(count, path);
  }

  onProgress?.(count, "");
  const entryFor = (path) => {
    const entry = files.get(String(path).replace(/\\/g, "/").toLowerCase());
    if (!entry) throw new Error(`Missing game file: ${path}`);
    return entry;
  };

  return {
    paths: [...files.values()].map((entry) => entry.path),
    size(path) {
      return entryFor(path).size;
    },
    async read(path) {
      return new Uint8Array(await entryFor(path).file.arrayBuffer());
    },
    async readRange(path, offset, size) {
      if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(size) || offset < 0 || size < 0) {
        throw new Error(`Invalid byte range for ${path}`);
      }
      return new Uint8Array(await entryFor(path).file.slice(offset, offset + size).arrayBuffer());
    },
  };
}
