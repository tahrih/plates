# Plates

Log what you eat through the day, one plate at a time. It runs on GitHub Pages, installs on a phone like an app and works offline.

## Put it online

1. Create a public repository and upload everything in this folder to its `main` branch, including the `icons` and `fonts` folders.
2. Open **Settings**, then **Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. After a minute or two the app is at `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`.

There is nothing to build or install.

## Your data

Meals and photos are stored in the browser on your device. They are never uploaded, and they are not in this repository. Each device has its own data, so use **Settings > Save a backup** to move between devices.

## Files

| File | What it does |
|---|---|
| `index.html` | Page shell and the add/edit form |
| `app.css` | Look and layout, light and dark |
| `app.js` | Storage, screens and actions |
| `sw.js` | Makes it work offline |
| `manifest.webmanifest`, `icons/` | Home screen install |

To try it on your computer, run `python3 -m http.server` in this folder and open `http://localhost:8000`.

The typeface is Gabarito (SIL Open Font License, see `fonts/LICENSE`).
