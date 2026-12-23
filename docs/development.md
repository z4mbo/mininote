# Working on Mininote

Start with Node.js 24 and `npm ci`. Run `npm run dev` and visit [the editor](http://localhost:1420/app) or [the public site](http://localhost:1420). A local notebook works without any environment file. Keep personal notes, sync keys, signing keys and provider credentials outside the checkout.

## Project map

| Area                                                         | Source                                                                          |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Local files, IndexedDB, backups, history and link resolution | [src/core](../src/core)                                                         |
| Block and source editing                                     | [src/editor](../src/editor)                                                     |
| App, graph, calendar and search                              | [src/workspace](../src/workspace)                                               |
| Provider requests, evidence and draft review                 | [src/ai](../src/ai)                                                             |
| Review schedules, quizzes and flashcards                     | [src/study](../src/study)                                                       |
| Optional typesetter and PDF preview                          | [src/latex](../src/latex)                                                       |
| Personal sync                                                | [src/sync](../src/sync), [server](../server), [api](../api)                     |
| Web publishing, passkeys and live editing                    | [src/share](../src/share), [convex](../convex)                                  |
| Public site, guides and product tour                         | [src/landing](../src/landing), [static page builder](../scripts/build-site.mjs) |
| Desktop file operations and provider adapters                | [src-tauri/src](../src-tauri/src)                                               |

## Checks

```sh
npm run check
npm test
npm run test:server
npm run build
npx playwright install chromium firefox webkit
npx playwright test
npm run test:access
npm run test:sync
npm run test:site
```

Run browser tests after a fresh build. They start temporary local servers. The ordinary sync check uses synthetic files and a disposable key. With Rust and [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) installed, run `cargo test --locked --manifest-path src-tauri/Cargo.toml`.

- `cargo test --locked --manifest-path src-tauri/Cargo.toml handshake_without_prompt -- --ignored` checks the installed Codex app server against a local ChatGPT sign-in. Mininote requests a one-use [permission profile](https://developers.openai.com/codex/permissions/) with no filesystem grants or command network access, and disables environments and tools for the temporary session. This command makes no model request.
- To test one metered correction using a synthetic sentence, set `MININOTE_TEST_CODEX_PROMPT=1` for that invocation only and run `cargo test --locked --manifest-path src-tauri/Cargo.toml synthetic_grammar_request -- --ignored`. The normal suite skips both integration tests.
- `npm run test:learning` and `npm run test:scale` use generated notes. The latter exercises 4,000 files in nested folders and again in a flat vault.
- `npm run test:latex` downloads the pinned typesetting runtime, checks the output, tests error navigation and recompiles offline.
- `node scripts/tour-check.mjs` checks the page at rest, the slider, reduced motion, pause and resume, menu placement, and every scene of one full playback at four widths. `node scripts/screens.mjs app graphTrail studyMotion calendarEntry` captures synthetic examples in `artifacts/screens`. Never commit captures of personal notes.
- `npx playwright test offline.spec.ts` checks the offline cache, reloads the editor twice without a network connection, and verifies the Markdown bytes in a ZIP. Set `MININOTE_TEST_OFFLINE_LIVE=1` for that command to check the public deployment in fresh browser profiles. Notes stay in those profiles. Development builds skip the service worker. `offline-repair.spec.ts` drops cached files and repairs them from Settings.

## Optional web collaboration

The sync server stores personal files. [Convex](https://docs.convex.dev/cli) is a separate, optional deployment for passkey accounts, published snapshots and live workspaces. Use a project you control. The local editor works without one.

1. Run `npx convex dev` in the checkout to configure your development project and push the functions under `convex/`. The checked-in auth setup uses username and passkey components.
2. Ensure `.env.local` has the deployment’s public HTTPS URL in `VITE_CONVEX_URL`. Restart Vite. Open `http://localhost:1420` using the hostname **localhost**. The default development passkey origin and relying-party ID are bound to that host.
3. For production, set `SITE_URL` in the Convex deployment to the exact HTTPS origin of the editor. Set `RP_ID` to its hostname without scheme, path or port. For example, `https://notes.example.org:8443` pairs with `notes.example.org`. See [Convex environment variables](https://docs.convex.dev/production/environment-variables).
4. Confirm the deployment target, run `npx convex deploy`, and build the web client with the production `VITE_CONVEX_URL`. Use the actual deployment URL ending in `.convex.cloud`. Serve `/app`, `/app/*` and `/s/*` from `dist/editor.html`. The supplied host configurations already do this.
5. Register a passkey on the editor origin. Test with sample text, a second account and a signed-out window. Revoke the link and remove the test workspace afterwards. Keep a second passkey on a separate device before relying on an account.

The [Linux installer](../server/README.md) builds a local editor without copying `.env` files. The [Vercel settings](../vercel.json) configure the public domain’s routes and security headers.

## Optional hosted preview

The Vercel functions expect a **private** Blob store. The hosting platform supplies `BLOB_READ_WRITE_TOKEN` to server functions. `MININOTE_INVITES` holds a comma-separated list of lowercase SHA-256 digests of independent, high-entropy preview keys. A key grants read and write access to one vault. Treat it as a password. Never put a raw key, a deployment token or the Blob token in a variable starting with `VITE_`.

The early-access endpoint writes a private record when a visitor submits their email and consent. The local development server does not collect email addresses. No payment integration is active. When publishing a fork, review the canonical URLs, external links, Cloud endpoint and download manifest for your own host.

## Before opening a pull request

Include a short reproduction, test coverage for changed behavior and screenshots of visual changes in both themes. For file operations, test with a temporary folder. Confirm the original can still be recovered after an interrupted save or a concurrent edit. Use [private reporting](../SECURITY.md) for sensitive findings.
