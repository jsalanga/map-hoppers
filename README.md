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

## Deployment (Netlify)

The repo includes `netlify.toml` with the build command, cache headers that keep the service worker
fresh, and a strict same-origin Content-Security-Policy.

1. Push the repo to GitHub, GitLab or Bitbucket.
2. In Netlify, choose **Add new site → Import an existing project** and pick the repo. The settings come from `netlify.toml`.
3. Deploy. Netlify serves over HTTPS, so the PWA can be installed right away.

Or deploy from your machine with the CLI:

```bash
npx netlify-cli deploy --build --prod
```

The build uses relative paths (`base: './'`), so the `dist/` folder also works on any other static host
or in a sub-folder (for example GitHub Pages).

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
