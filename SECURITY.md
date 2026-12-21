# Privacy and security

[Report a vulnerability privately](https://github.com/z4mbo/mininote/security/advisories/new). Include a minimal reproduction with synthetic notes, the app version and platform. Leave personal notes, access tokens, invitation links and API keys out of public issues and screenshots.

## What stays on a device

- The desktop app uses a folder of plain files. The web app stores notes in the browser profile unless you grant access to a folder. Mininote keeps a local working copy and up to 20 recent revisions per note. The public web app also caches static resources for offline use.
- Anyone with access to your unlocked session, folder, browser profile or ZIP backup may be able to read your notes. Protect the device and keep an independent backup before connecting a folder. Only open folders you own and trust.
- Clearing site data can remove all browser-only notes. Disconnecting sync leaves files on the device and on the server. Trash, versions, imported copies and prior backups may retain deleted text.

## When data leaves a device

| Action                              | Who receives what                                                                                                                                                                                                                                                                 |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connect a personal vault            | The chosen server receives synced notes, metadata and managed pictures. The server operator can read them. There is no end-to-end encryption. The device remembers a bearer key for automatic sync until disconnected.                                                            |
| Publish a snapshot                  | Anyone with the URL can read the published copy. Check Edit copy for web addresses, tags, names, code and other sensitive content. The export filter covers common Markdown and TeX syntax. It cannot detect all private information. Revoking a link cannot recall saved copies. |
| Join a shared workspace             | The collaboration service and members can access workspace content. Other members can see your username, presence, page and cursor. Treat invitation links as sensitive.                                                                                                          |
| Use an external model               | The chosen provider receives your request and context. Template drafts include the selected field names and types. Check the request for sensitive details before sending. Local field edits after a reply are not sent back. Third-party terms and charges may apply. The app keeps personal API keys in session memory and does not add them to backups.                                                        |
| Search Wallhaven                    | The search service receives your query and requests for artwork. A chosen cover may travel with a synced vault.                                                                                                                                                                   |
| Download the optional LaTeX runtime | The download host receives requests for a fixed set of files. Mininote checks their digests and typesets the document on your device.                                                                                                                                             |
| Request early access                | The hosted service records the supplied email, time and area of interest. This does not start a subscription.                                                                                                                                                                     |

For a private server, follow the [installation and access guide](server/README.md). Use HTTPS, limit access to the intended devices, and keep the sync key outside the vault. If a key leaks, revoke access on the server before reconnecting clients. Never use a personal sync key to invite collaborators.
