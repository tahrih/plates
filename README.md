# Plates

Build plates from ingredients, see their calories and macros, and hit a daily goal. It runs on GitHub Pages, installs on a phone like an app and works offline.

## Put it online

1. Create a public repository and upload everything in this folder to its `main` branch, including the `icons` and `fonts` folders.
2. Open **Settings**, then **Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. After a minute or two the app is at `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`.

There is nothing to build or install.

## Your data

This public repository holds only the app. Your meals are saved as JSON in a second repository that is **private**:

- `data/2027-01.json`, one file for each month
- `data/ingredients.json`, ingredients you added or changed
- `data/plates.json`, plates you saved
- `data/settings.json`, your goal
- `photos/`

Signing in takes a fine-grained GitHub access token limited to that private repository, with **Contents: Read and write**. The app refuses to save to a public repository.

On each device, the token and meals are encrypted with your password (AES-GCM, with a key derived by PBKDF2). The app works offline and syncs when the connection returns. If two devices change the same plate, the newest change wins.

Never put a token in this repository. If one leaks, revoke it at https://github.com/settings/personal-access-tokens.

## The numbers

- Starter ingredients are typical values per 100 g, close to USDA FoodData Central. Edit them to match your packets.
- The goal calculator uses the Mifflin-St Jeor equation and an activity factor. Losing fat takes 15% off, gaining muscle adds 10%. Protein is 1.8 g per kg of body weight, within the 1.4 to 2.0 g range in the International Society of Sports Nutrition position stand (2017).
- "Work out the grams" divides what is left of the day by the meals left, then picks amounts that come closest.

## Files

| File | What it does |
|---|---|
| `index.html`, `app.css` | Page shell, form, look and layout |
| `app.js` | Sign-in, screens and actions |
| `foods.js` | Starter ingredients, goal calculator, gram calculator |
| `vault.js` | Encrypted storage on the device |
| `sync.js` | Saving to and reading from the private repository |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline use and Home Screen install |

To try it on your computer, run `python3 -m http.server` in this folder and open `http://localhost:8000`.

The typeface is Gabarito (SIL Open Font License, see `fonts/LICENSE`).
