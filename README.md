# Budżet

Domowy budżet w złotówkach – aplikacja internetowa (PWA) na iPhone, Mac i Windows.

- The app is served by GitHub Pages from the files in this folder (`index.html`, `app.js`, …).
- Login and data: Firebase project `budzetownik-6f9d2` (rules in `source/firestore.rules`).
- Source code and tests: `source/`. Rebuild `app.js` with
  `npx esbuild source/src/app.js --bundle --format=esm --minify --target=es2020,safari15 --outfile=app.js`.
