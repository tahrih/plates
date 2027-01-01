# Plates

Log what you eat through the day, one plate at a time. It runs on GitHub Pages, installs on a phone like an app and works offline.

## Put it online

1. Create a public repository and upload everything in this folder to its `main` branch, including the `icons` and `fonts` folders.
2. Open **Settings**, then **Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. After a minute or two the app is at `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`.

There is nothing to build or install.

## Your data

This public repository holds only the app. Your meals are saved as JSON in a second repository that is **private**:

- `data/2027-01.json`, one file for each month
- `data/settings.json`
- `photos/`

Signing in takes a fine-grained GitHub access token limited to that private repository, with **Contents: Read and write**. The app refuses to save to a public repository.

On each device, the token and meals are encrypted with your password (AES-GCM, with a key derived by PBKDF2). The app works offline and syncs when the connection returns. If two devices change the same plate, the newest change wins.

Never put a token in this repository. If one leaks, revoke it at https://github.com/settings/personal-access-tokens.

## Files

| File | What it does |
|---|---|
| `index.html`, `app.css` | Page shell, form, look and layout |
| `app.js` | Sign-in, screens and actions |
| `vault.js` | Encrypted storage on the device |
| `sync.js` | Saving to and reading from the private repository |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline use and Home Screen install |

To try it on your computer, run `python3 -m http.server` in this folder and open `http://localhost:8000`.

The typeface is Gabarito (SIL Open Font License, see `fonts/LICENSE`).
