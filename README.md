# GTA Vice City in your Browser

Play GTA Vice City in your browser using game files you are authorized to use. The project runs locally in your browser and is still experimental.

[![Open in your browser](https://img.shields.io/badge/-open%20in%20your%20browser-0098d4?style=for-the-badge)](https://joncodeofficial.github.io/gta-vice-city-wasm/)

![GTA: Vice City running in the browser, with a custom Spider-Man skin](public/demo.webp)

Only use files you have permission to use. This project does not provide or distribute GTA VC game assets and is still experimental. If you do not have GTA VC game files, ask the developer about an authorized USB copy.

## What's included

- **Play in your browser.** Nothing to install, and your game files stay on your device.
- **Your own saved games.** Import, export and remove PC saves.
- **Custom skins.** Change how Tommy looks with your own images.
- **Experimental cheats.** Cheat controls are marked TEST and may not work yet.
- **Touch controls.** On-screen controls for phones and tablets.
- **Controller support.** Pair a controller and press any button to play.
- **USB On-Demand mode (experimental).** Read additional game assets from a selected USB folder without importing them into OPFS.
- **Install it as an app.** Add it to your desktop or home screen from the browser.

## How it works

1. Install GTA: Vice City for PC from your own copy (Steam, Rockstar Games Launcher or the original discs)
2. Open the [live page](https://joncodeofficial.github.io/gta-vice-city-wasm/) and drop the folder where the game is installed (or a `.zip` of it) onto **Game files (PC)**, or use its **Choose folder** / **Choose .zip** buttons. On a phone, use a `.zip`
3. The game loads into your browser's local storage (OPFS). It takes a few minutes and only happens once. Nothing is uploaded
4. Click **Start to play** and the game loads entirely from your device

Your imported data persists between sessions so you only need to import once unless you clear browser storage.

The setup panel shows the two sources separately:
- **Original Mode — Browser copy (OPFS):** a persistent game package saved by this browser.
- **USB On-Demand — RAM session:** a temporary session created from a selected folder; it is not an OPFS install.

Choose the source in **Play using** before pressing **Start**. **Manage game sources** separates deleting the browser copy from disconnecting the USB session. Disconnecting USB releases the temporary RAM package and does not delete anything from the USB drive.

### USB On-Demand mode (experimental)

Choose **On-Demand Mode** and select the PC game folder using the browser's folder picker. The page keeps references to the selected files and reads file contents only when preparing the core package or when the game requests an additional asset. Keep the USB drive connected while playing and select the folder again after a page reload.

This mode does not copy game assets into OPFS. There is one important engine limitation: the prebuilt WASM engine still requires the 1,940 core package entries to be prepared in RAM at launch. Other IMG and audio assets are read from the selected folder when the engine requests them. This is a hybrid USB mode, not full lazy loading of every file. If the core package does not fit in available memory, use Original Mode or a device with more RAM.

USB On-Demand requires a current desktop browser that supports folder selection with `webkitdirectory`. Original Mode remains available and unchanged.

The site only hosts the engine (`public/engine/`) and a few files from the reVC project (`public/revc/`), such as controller button icons and `revc.ini`. Everything from the game comes from your own install.

## Saves & skins

Before pressing Start, you can add your own saved games and character skins from the **Saves & skins** section.

### Saves

- Add a saved game downloaded for **GTA Vice City on PC**. Files named `GTAVCsf1.b` to `GTAVCsf8.b`, or a `.zip` containing one, both work.
- Importing into a slot that already has a save replaces it.
- You can download your saves to keep them safe.

### Skins

- Add a skin as a `.bmp`, `.png`, `.jpg` or `.zip` file. It is adjusted automatically.
- Once in game, open *Options → Player Skin Setup*, pick your skin and leave the menu to put it on.
- Skins only change Tommy's everyday outfit.

If your download is a `.rar` or `.7z`, unpack it first. *Reset game data* also deletes your saves and skins.

## Requirements

- A modern browser with WebAssembly + Service Worker support
- Original Mode: OPFS support and about 1.2 GB of free browser storage for the game
- USB On-Demand Mode: current desktop Chrome or Edge on HTTPS; keep the USB drive connected during play
- GTA: Vice City for PC installed (about 1.5 GB); On-Demand also needs enough RAM for the core package

## Running locally

```bash
pnpm install
pnpm dev
```

Then open `http://localhost:5173`.

To test the conversion outside the browser, run it on an install folder:

```bash
node scripts/convert-pc.mjs "<path to GTA Vice City>" out/
```

## Tech stack

- **Vite** — dev server and build tool
- **WebAssembly** — game engine compiled from C++ via Emscripten
- **OPFS** (Origin Private File System) — stores the converted game data locally in the browser
- **Service Worker** — serves imported files from OPFS and proxies On-Demand asset requests to the USB reader
- **Web Workers** — convert/import game files and read USB assets off the main thread (`src/convert/`, MP3 encoding with [lamejs](https://github.com/zhuker/lamejs))
- **File System Access API** — grants the page read-only access to the selected USB folder

## Credits

**Browser client port** (OPFS storage, Service Worker, import UI, GitHub Pages deploy):
[@joncodeofficial](https://github.com/joncodeofficial)

**Based on** [reVCDOS](https://github.com/Lolendor/reVCDOS) by [@Lolendor](https://github.com/Lolendor)

**WASM engine port** by the DOS Zone team:
- [@specialist003](https://github.com/okhmanyuk-ev)
- [@caiiiycuk](https://www.youtube.com/caiiiycuk)
- [@SerGen](https://t.me/ser_var)

The game engine is based on the open-source reverse engineering project [re3/reVC](https://github.com/SugaryHull/re3/tree/miami).

## License

This repository's source code is licensed under the [MIT License](LICENSE).

## Disclaimer

Only use files you have permission to use. This project does not provide or distribute GTA VC game assets and is still experimental. If you do not have GTA VC game files, ask the developer about an authorized USB copy.

This is an unofficial, non-commercial fan project. It is not affiliated with, endorsed by, or sponsored by Rockstar Games or Take-Two Interactive. All trademarks and copyrights belong to their respective owners. The source code is provided as-is under the MIT License; see [LICENSE](LICENSE) for details.
