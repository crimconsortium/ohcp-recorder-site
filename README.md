# OHCP Recorder

[OHCP Recorder](https://ohcprecorder.crimconsortium.com/) is where invited criminologists record short spoken answers to oral-history questions for the Oral History of Criminology Project (OHCP), a CrimConsortium project.

- **Without an invitation** the page is labelled **By invitation**: anyone can try the recorder, but the recording stays in the tab for playback only, is not sent and cannot be sent later. **Request an invitation** (in the page text, after the record step, in the help and on the code screen) shows OHCP's address, consortium@crimrxiv.com, with a prefilled email link and a Copy address button; the page itself sends nothing and makes no request to the inbox. **Enter your invitation code** opens the code screen (shown only when `config.js` names an inbox).
- **With an invitation link** (`/#invite=CODE`; the code leaves the address bar at once) the page checks the invitation with the OHCP inbox, shows the server's notice, and after recording and listening offers **Send privately**: two required permissions and one optional, keep this story separate or together with your others, and a private credit preference (no name, pseudonym or real name). A receipt with a story number appears only after the inbox confirms the complete recording. If sending fails, the recording stays in the tab and Retry uses the same story number. Optional email sign-in (a 6-digit code, no password) keeps stories from different visits together.
- When OHCP has paused submissions, invited visitors can only try the recorder and are told submissions are not open right now.

The page stores nothing on the device (no cookies or browser storage), uses no analytics or third-party code, and connects only to the inbox origin set in `config.js` (also the CSP `connect-src`). The full [contributor notice](notice.html) is generated from `live/notice/notice.md`.

## Files

- `index.html`, `brand.css`, `brand.js`, fonts and images: the page, with the OHCP look in `design/` loaded after `brand.css`.
- `prompts.js`: the question bank (`ohcp-ps-v1`); the inbox bundles the same file to check every submission.
- `voice.js`: microphone capture and playback (the earlier public file plus three small hooks).
- `invited.js`: invitation request block, invitation gate, send step, receipt, retry and sign-in.
- `config.js`: `window.OHCP_API`, the inbox origin; empty means nothing can be sent (only the email request is offered).
- `build.py`: sets `config.js` and the CSP from `--api`, fills the gate's link statement from `live/notice/notice.json` and renders `notice.html` from `live/notice/notice.md`.
- `check.cjs`: end-to-end check in Chromium with a fake microphone against the local inbox (`live/worker/dev.mjs`).

## Build and check

```
python3 live/site/build.py --api https://INBOX_HOST    # before publishing; --api "" for no inbox
python3 live/site/build.py                             # after notice edits, keeps the current API
node live/site/check.cjs [SCREENSHOT_DIR]              # from the repository root; needs live/worker installed
```

Serve over HTTPS or localhost. Never commit personal data, recordings, invitation codes or keys. See [credits](credits.txt).
