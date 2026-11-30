# Map Hoppers 🗺️✈️

A toon-shaded 3D arcade game that teaches kids (5–13) the 50 US states. It's an installable,
offline-capable PWA built for iPad and iPhone first.

Kids travel coast-first through 9 worlds plus a Grand Tour. Each world has six levels: Meet, Blaster,
Drop, Courier, Name It and Boss. Under the hood, a Leitner spaced-repetition scheduler mixes earlier
states back in for review and marks overdue ones as "dusty".

* No accounts, servers, ads, purchases, external links or analytics. All progress stays on the device in IndexedDB.
* Up to 6 local profiles, each with a Junior, Explorer or Ace difficulty tier.
* Sound effects and music are synthesized in code (Web Audio), and voice uses `speechSynthesis` with captions.

See [DESIGN.md](DESIGN.md) for the game loop, modes, data model, architecture and the list of decisions.

---

## Setup

Requirements: Node 20+ (tested on Node 24) and npm.

```bash
npm install
```

## Development

```bash
npm run dev
```

Open http://localhost:5173. Add `?test` to the URL to expose `window.__mh`, a small debug and test helper.

### Testing on a real iPad or iPhone (HTTPS over your local network)

Service workers, install-to-home-screen and reliable audio need HTTPS, so there's a `device` mode that
serves the app with a self-signed certificate on your LAN:

```bash
npm run dev:device
```

1. Vite prints a **Network** URL such as `https://192.168.1.23:5173/`. The computer and the iPad/iPhone must be on the same Wi-Fi.
2. Open that URL in **Safari** on the device. Safari warns that the certificate isn't trusted: tap **Show Details → visit this website → Visit Website**.
3. Tap **Tap to Play**. The first tap unlocks audio, and you should hear a chime.
4. To test the installed PWA and offline mode, serve the production build the same way:

   ```bash
   npm run build
   npm run preview:device
   ```

   Then in Safari tap **Share → Add to Home Screen**, open the app from the Home Screen, turn on
   Airplane Mode and reopen it. It should still work.

> If the self-signed certificate gives you trouble, `npx localtunnel --port 5173` or a free
> Cloudflare/ngrok tunnel to `npm run preview` also gives you HTTPS.

## Tests

```bash
npm test            # unit tests (Vitest): SRS, review mixing, scoring, pack loader/validator, region coverage, profiles
npm run e2e         # smoke tests (Playwright): iPhone + iPad viewports, Chromium and WebKit
npm run typecheck
```

The first e2e run needs the browsers: `npx playwright install chromium webkit`.
The smoke test builds the app, creates a profile, finishes World 1's first level, reloads, and checks
that progress was saved. It also checks offline reload through the service worker and the manifest/iOS meta tags.

## Content and data

| File | What it is |
|---|---|
| `packs/us-states.json` | The **GeoPack**: states (FIPS id, postal code, name, capital, nickname, fun facts, landmark prop), worlds and their order |
| `packs/us-states.geo.json` | Generated geometry (simplified Albers polygons with AK/HI insets) and neighbour lists |
| `scripts/build-geo.ts` | Regenerates the geometry from `us-atlas` (`npm run geo`) |
| `scripts/build-icons.ts` | Regenerates the PWA icon set from `public/icons/icon.svg` (`npm run icons`) |

Game modes only read from the pack, so a new pack (for example `world-countries`) only needs new JSON
plus a geometry file. `src/geo/pack.ts` validates the pack on load. The checks are: unique ids, every
entity in exactly one world, symmetric neighbours, known prop keys, and at least one fact per entity.

## Deployment (GitHub Pages)

`.github/workflows/deploy.yml` typechecks, runs the unit tests, builds, and publishes `dist/` to
GitHub Pages on every push to `main`. It can also be run by hand from the **Actions** tab.

One-time setup:

1. Create a GitHub repo and push this project to its `main` branch:

   ```bash
   git remote add origin https://github.com/<you>/map-hoppers.git
   git push -u origin main
   ```

2. In the repo, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
3. Push again, or re-run the workflow. The game goes live at `https://<you>.github.io/map-hoppers/`.
   GitHub Pages serves over HTTPS, so it can be installed to the Home Screen right away.

Notes:

* The build uses relative paths (`base: './'`) and the PWA manifest uses `start_url`/`scope` of `./`,
  so it works from the `/map-hoppers/` sub-path (or any repo name, or a custom domain) without changes.
* GitHub Pages can't send custom response headers, so the production build puts the same-origin
  Content-Security-Policy and `no-referrer` policy into `index.html` as `<meta>` tags (see
  `vite.config.ts`). The dev server skips them because it needs its live-reload websocket.
* Pages caches files for 10 minutes. Browsers always re-check `sw.js` itself, so the in-game
  "new version" toast still appears, at most about 10 minutes after a deploy.
* **Versions:** each deploy is numbered `v1.0.<workflow run number>` (local builds say `-dev`). The
  build writes `version.json` (never cached offline). When a new deploy has downloaded, the game shows
  "vX is ready! You have vY" with an **Update now** button. It checks every 30 minutes and whenever the
  app comes back to the foreground. Settings shows the current version and has **Check for updates**.

## Project layout

```
src/app       App shell, level/world progression rules
src/core      Renderer/stage (DPR cap, pause when hidden, camera rig), tweens
src/geo       Pack schema + validator, map builder (extrude, outlines, hit areas), graph colouring
src/gfx       Toon materials, environment, particles, props, Pip + plane, avatars, silhouettes
src/learning  SRS, review mixing, scoring (pure, unit-tested)
src/audio     AudioContext unlock, jsfxr-style sfx, procedural music, Narrator (TTS + captions)
src/storage   IndexedDB wrapper with migrations, profiles, export/import
src/games     Meet, Blaster (+ Shape Shot), Drop, Courier, Name It (+ Dust Off), Boss, Explore — lazy-loaded
src/scenes    Overworld hub
src/ui        DOM screens: title, profiles, results, passport, hangar, settings, grown-up gate, install guide
```

## Grown-up features

Settings → **🔐 Grown-ups** (press and hold for 3 seconds) has backup/export, restore/import, reset
progress and delete player.
