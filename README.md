# Mininote

A local-first Markdown notebook for the web, Windows, macOS and Linux. Write in blocks, connect pages, or edit the source. Your notes stay ordinary Markdown files.

> This is a development preview. Back up your vault before trying it on existing notes.

![Ink on paper](public/hero.webp)

## Start locally

Use Node.js 24 and npm. Run `npm ci`, then `npm run dev`. Open the URL printed by Vite. The landing page includes a disposable demo. Your own notebook lives at `/app`.

For the desktop app, install [Tauri's system prerequisites](https://v2.tauri.app/start/prerequisites/) and Rust. Run `npm run desktop` for development or `npm run desktop:build` for installers.

## Storage

- The web app starts in IndexedDB. Export your vault before clearing site data. Chrome and Edge support a folder picker for direct file access.
- The desktop app uses a dedicated Mininote folder under Documents by default. Choose a different vault in the top-left menu.
- Mininote stores working copies and up to 20 local revisions per note in the app profile. Recoverable disk copies are placed under `.mininote/trash/`. This is not a substitute for backups.
- Individual UTF-8 notes are limited to 2 MiB. Folder scanning supports up to 4,000 Markdown files and 64 MiB total. Hidden folders and unsupported files are skipped.
- Rich editing serializes Markdown and can normalize formatting. Source mode preserves syntax outside the supported block set.

## Development

Run `npm run build` for the type-checked production build and `cargo test --manifest-path src-tauri/Cargo.toml` for file-system tests. Please keep contributions focused, include tests where applicable, and leave all credentials, personal vaults and local caches outside Git.

## License

[MIT](LICENSE). Third-party libraries and fonts retain their respective licenses. The landscape illustrations were generated for this project.
