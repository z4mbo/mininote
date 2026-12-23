<div align="center">

# mininote

A quiet place to write, connect ideas and remember what you learn.<br>
A local-first second brain in Markdown and LaTeX.

[Open the web app](https://mininote.imbored.fun/app) · [Watch the tour](https://mininote.imbored.fun/#tour) · [Download for desktop](https://github.com/z4mbo/mininote/releases) · [Host your own vault](server/README.md)

</div>

![Mininote with a Kyoto travel note between the notes sidebar and the assistant](docs/images/app.png)

On a first visit, [Start writing](https://mininote.imbored.fun/app?new=1) opens a clean notebook with a new note ready for its title. [Open app](https://mininote.imbored.fun/app) starts with a few sample notes to explore.

You see the page and nothing else. The top left corner slides it aside to show your notes (`Ctrl [`). The top right corner does the same for the assistant (`Ctrl ]`). On a touch screen, swipe the page itself. Options for a page sit under its title.

Beside the page, the assistant's margin holds one or two remarks read from your own notes on your device, such as a phrase another page shares or a question you left open. No model is needed for them.

Type `/` for blocks, `[[` for a connection, or switch to Markdown source. You can use a folder of plain files, keep a notebook in your browser or sync through a server you control. No account is needed for personal notes.

The block picker shows a small example of every choice. Use the arrow keys to browse or type a command such as `/table`, `/equation` or `/tabella`. Inside a table, press **Alt ↓** for column alignment and row or column actions. With text selected, **Alt ↓** opens five AI actions for that passage. You can check the source and instructions before sending anything.

**Desktop preview** · Windows x64, universal macOS and Linux x86-64. The installers are unsigned and the Mac build is not notarized. Your OS may block them. Drop the current installer on the [download window](https://mininote.imbored.fun/?download) to compare it with the published SHA-256 checksum on your device. For an older build, use that release’s `SHA256SUMS.txt`. Try a copy of an existing vault first.

## Start with one page

- **[Build a second brain](https://mininote.imbored.fun/uses/second-brain)** · Select a phrase and link it to a new note. Graph → Paths shows the sentences connecting two notes. Graph → Related notes compares titles and shared phrases locally. Review an unlinked mention in context, choose the exact Markdown or ask AI about both notes.
- **[Learn something](https://mininote.imbored.fun/uses/study-notes)** · Make a quiz, review due cards and turn mistakes into flashcards. Save sets as Markdown. Open the source passage if an answer surprises you.
- **[Keep a journal](https://mininote.imbored.fun/uses/daily-journal)** · Choose a date in Calendar and give entries their own template. Link a day from anywhere with `[[2026-04-04]]`.
- **[Plan a day](https://mininote.imbored.fun/uses/daily-notes)** · Pick Today in Notes to open that date’s page. Search for `has:todo` to find unfinished lists.
- **[Collect recipes](https://mininote.imbored.fun/uses/recipe-book)** · Add ingredients and method steps, then choose **Note options → Cook this recipe**. The temporary checklist, visual timer and swipeable steps work on your device, including on a shared read-only recipe. Keep the page open for the timer. The screen can stay awake on supported devices.
- **[Keep a reading log](https://mininote.imbored.fun/uses/book-notes)** · Start with a built-in template or write your own in `Templates/`. Use `{{date}}`, `{{title}}`, `{{folder}}` and custom fields such as `{{Author}}`.
- **Write mathematics** · Use `$…$` and `$$…$$` in Markdown. Choose **LaTeX article** for a full `.tex` document. The optional [Siglum](https://github.com/SiglumProject/siglum) download is about 55 MB. Compile a single file locally with pdfLaTeX, click a word to find its source line and export a PDF. External files, shell commands and arbitrary packages are unsupported.

| Follow an idea                                                                                      | Choose what to link                                                                              |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| ![A path through three connected notes with an excerpt from the source](docs/images/graphTrail.png) | ![Mininote showing proposed keywords alongside the original text](docs/images/scan.png)          |
| **Review what you learned**                                                                         | **Find a day in your journal**                                                                   |
| ![A daily study queue with two illustrated review sets](docs/images/studyMotion.png)                | ![A selected date, a journal passage and a link back to its file](docs/images/calendarEntry.png) |

## Files and sync

The desktop app starts in **Documents → Mininote**. To use another folder, open **Notes → vault name → Local → Open folder**. On the web the default vault lives in IndexedDB. Chrome and Edge also support direct folder access. Allow the folder again if the browser asks. The hosted web editor can work offline once Settings shows it is ready.

| What you want                               | Where to go                                                                                                                                                                                                                                   |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Back up or restore                          | Notes → vault name → Import & backup. Restore creates a separate local vault.                                                                                                                                                                 |
| Use an existing folder on multiple machines | Connect the first copy to [your server](server/README.md) or an invited Cloud vault. On other devices use the same address and key. Pick **Keep files in a folder** to download into an empty folder, or keep the separate vault in Mininote. |
| Publish one note                            | In the web editor choose Share → Review public copy. Edit the title, text or cover before you publish. Anyone with the link can read it. Select individual updates or revoke the link.                                                        |
| Edit with other people                      | Open [Shared workspaces](https://mininote.imbored.fun/app/shared). Sign in with a passkey, add a page and invite collaborators. A copied page is independent of the original in your private vault.                                           |
| Use hosted sync                             | Mininote Cloud is an invitation-only preview. Early access collects requests. Payments are off.                                                                                                                                               |

### Sharing a single page

A shared copy is independent of the private file. Review the text and use **Edit copy** to see its Markdown or LaTeX. Mininote filters common metadata, comments, attachments and local link targets when preparing the copy. Link labels, web addresses, tags and details in the writing can still identify people or places. Remove anything sensitive before sharing.

Choose **Review update** to compare your note with the published page. Changes start unchecked, so you can share a new paragraph while keeping the public title and earlier edits. The same link shows the new version. **Unpublish** turns the link off. Readers may already have saved copies.

### Sync and privacy

Automatic sync runs while the vault is open and resumes on startup, focus and reconnection. Compare any conflict copies before removing one. A server operator can read synced content. **Sync is not end-to-end encrypted.** Local files, browser data and ZIP backups also need protection. Read the [privacy and security notes](SECURITY.md) before sharing.

Mininote supports up to 4,000 UTF-8 Markdown or TeX files, 2 MiB each and 64 MiB total text. Rich editing can normalize Markdown. Use source mode for syntax you need to preserve. Back up before opening an existing Obsidian vault. Mininote ignores hidden directories and does not run plugins from a vault.

## Keep a passage

Select text in a book, recipe or study note. Use the quotation marks in the selection toolbar or press `Ctrl Alt H`. Add a thought, edit the suggested title, and pick a folder or create one. **Save passage** leaves your reading position intact. Choose **Open** on the confirmation to see the new note.

The result is a Markdown blockquote, an ordinary `[[link]]` to the source, and your observation. The source needs no edits. Follow the link to highlight the quoted words when they still match uniquely, or to return to the section when available. This works without an AI provider.

Open **Notes → More → Saved passages** or search for it with `Ctrl P`. Filter by source or search a word you remember. Follow a citation to read in context. Choose **Select** to work with up to six excerpts at once. Make flashcards or a quiz locally, or prepare a question for AI. The review shows the titles and excerpts included. Your reflections are left out of this request.

## Optional AI

Type `/` in the assistant for its commands. It can propose a grammar edit, draft a note, extract linked topics or make study materials. **Ask your vault** first looks for matching passages on this device. Choose the sources to include, review the answer and follow its citations. Local keyword suggestions and practice generation work without a provider.

In **Create a note → Use a template**, choose a starter or one of your Markdown templates. Mininote finds custom fields such as `{{Author}}` and blank headings. Pick the fields to include and open **Review request** before sending. The provider receives those labels and their expected formats with your instructions and selected sources. Mininote fills in the title, date and folder locally. Use **Edit fields** to supply private answers by hand. Check the draft, pick its folder and decide whether to use the cover and link back to the source before saving.

In **Fix grammar**, check **Review attached text** to see what the provider will receive with your instructions. Mininote replaces recognized frontmatter, comments, links, code and math with numbered markers on your device. This is a formatting safeguard. Check the preview for anything sensitive before sending. If the reply drops, repeats or reorders a marker, the edit stops. Use the up and down arrows to move between edits, Space to keep or skip a change, and **Preview** to read the result. Applying a revision leaves the previous note in version history.

Open the assistant and choose **AI connection** to pick a way to work.

- **My chat** prepares a prompt you can inspect. Choose a favorite chat or decide each time. Copy the prompt, paste it into your chat and bring the reply back to review. Opening a chat sends no note text in its URL.
- **ChatGPT via Codex** is available under **My chat** on desktop. Install a recent [Codex CLI](https://developers.openai.com/codex/cli/) and use `codex login` with ChatGPT on that machine. Connecting checks the sign-in and an ephemeral writing session without a model request. Submitting a prompt counts toward your plan.
- **API keys** supports personal keys from OpenAI, Anthropic, Google Gemini, xAI, Kimi, DeepSeek, Mistral and OpenRouter. Keys stay in memory for the session. A provider can charge for requests. Some providers restrict browser requests, so try the desktop client if a request is blocked.
- **On device** connects to Ollama on this machine or checks for an installed browser language model. The check never downloads a model.

## At the keyboard

Use Command in place of Ctrl on macOS. Press `Ctrl P` for **Commands**, or type `>` in note search. Try `>fix grammar`, `>graph`, `>new recipe` or the name of a template you made. Press Backspace on an empty command line to return to your note search.

| Action                                         | Shortcut                                    |
| ---------------------------------------------- | ------------------------------------------- |
| New note · Find a note                         | `Ctrl Shift M` · `Ctrl K`                   |
| Notes · Assistant                              | `Ctrl [` · `Ctrl ]`                         |
| Commands · Focus mode                          | `Ctrl P` · `Ctrl Shift F`                   |
| Switch Markdown source · Insert equation       | `Ctrl Shift E` · `Ctrl /`                   |
| Link selected words · Preview a link · Open it | `Ctrl Shift K` · `Alt Enter` · `Ctrl Enter` |
| Save passage as note                           | `Ctrl Alt H`                                |
| Graph · Related notes                          | `Ctrl G` · `Ctrl Shift G`                   |
| Outline and backlinks                          | `Ctrl Alt O`                                |
| Study · Calendar                               | `Ctrl Shift L` · `Ctrl Alt D`               |
| Ask a question · Ask your vault                | `Ctrl J` · `Ctrl Shift J`                   |
| Share note · Settings                          | `Ctrl Alt S` · `Ctrl ,`                     |

## Run from source

Use Node.js 24 and npm. No credentials are needed to run the local editor.

```sh
npm ci
npm run dev
```

Open [the site](http://localhost:1420) or [the editor](http://localhost:1420/app). For desktop, install Rust and [Tauri’s system prerequisites](https://v2.tauri.app/start/prerequisites/). Run `npm run desktop` to develop or `npm run desktop:build` to package the app.

- [Development, testing and optional services](docs/development.md)
- [Self-hosting on Linux with Tailscale](server/README.md)
- [Report a security issue privately](https://github.com/z4mbo/mininote/security/advisories/new)

## License

[MIT](LICENSE). See [artwork credits](ARTWORK.md) for the public-domain collection and original illustrations. Third-party libraries, fonts and the optional TeX runtime retain their own licenses.
