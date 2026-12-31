# Testing Crossly for Amazfit watches

Four ways to test this app, from fastest to most real. The first two run on every push in GitHub Actions.

| # | What | Needs | Proves |
| --- | --- | --- | --- |
| 1 | [Unit tests](#1-unit-tests) | Node 22 | All logic, and the real page, settings and side service files driven against fakes of Zepp OS |
| 2 | [`zeus build` in CI](#2-a-real-build-in-ci) | Node 22, Zeus CLI, no account | The project compiles into an installable `.zab` for every round and square watch, and the built phone bundles work against a fake Crossly API |
| 3 | [Official simulator](#3-the-official-simulator) | A desktop with a screen | The screens draw and navigate, on each simulated watch |
| 4 | [A real watch](#4-a-real-watch) | An Amazfit watch, the Zepp app, a Zepp account | Everything, including Bluetooth and the real settings page |

## What has been proven so far

- **Proven in CI:**
  - 148 unit tests pass, every file parses, and the icons match the brand mark.
  - `zeus build` (Zeus CLI 1.10.3) produces the `.zab` package without a Zepp login. It holds 12 device packages:
    round 360, 416, 454, 466 and 480 px, square 320 x 380, 390 x 450 and 432 x 514 px, across the three chip
    families Zepp builds for. Each one contains the watch app, the four pages, the side service and the
    settings page.
  - The built settings page and the built side service (with the real ZML library inside) run in a bare
    JavaScript context: pasting a token stores it and masks it, the pending connection test runs, a watch request
    is answered with the three numbers from `GET` calls to `crossly.net/api/v1` with the Bearer token, and
    Disconnect stops everything.
- **Not proven:** the app has **not** run in the official simulator or on a real watch. Drawing on a real
  screen, Bluetooth messaging, the settings page inside the Zepp app and the behavior of `fetch` on real phones
  are written from the official documentation and samples, not observed. Steps 3 and 4 below are the checklist
  that closes that gap, and [Known unknowns](#known-unknowns) lists what to look at first.

## 1. Unit tests

```bash
npm test          # node --import ./test/mocks/register.mjs --test "test/*.test.js"
npm run check     # node --check on every .js and .mjs file
npm run icons:check
```

No `npm install` is needed, and the Zepp OS SDK is never loaded.

- **Logic tests.** Everything in `lib/` is a plain ES module that takes what it needs as arguments (`fetch`, the
  settings storage, the clock), so the tests use small fakes from `test/helpers.js`.
- **Entry file tests.** The files that only run inside Zepp OS or the Zepp app (the four pages, the side service
  entry, the settings page, `app.js`) are imported for real, with `@zos/*`, ZML and the settings page's `i18n`
  replaced by the fakes in `test/mocks/`. `npm test` installs them with a Node resolve hook
  (`node --import ./test/mocks/register.mjs`). The fakes record every widget, navigation, stored value and
  request, and they throw on a string key that does not exist, so a typo in a page fails a test.

`page/ui/zos.js` is the only watch file that imports `@zos/*` modules, and a test enforces that.

| File | Covers |
| --- | --- |
| `test/parse-token.test.js` | Lenient JSON readers, token cleanup, shape check, masking, redaction |
| `test/errors-http.test.js` | 401, 403, 429, 5xx, network and timeout mapping, `Retry-After`, URL building, body as string or object |
| `test/orders.test.js` | Order rows, buyer and price rules, merge of the three statuses, sort, cap, compact wire form, concurrency pool |
| `test/service.test.js` | Today and Orders replies, partial data on a missing scope, listing lookups (at most 3 at once, reused), connection test |
| `test/side.test.js` | Side service routing, token read per request, settings changes, overlapping tests, token never in output or logs |
| `test/format.test.js` | Money, counts, `--`, marketplace names, statuses, ages, dates, order name, meta and detail rows |
| `test/view-cache.test.js` | Which screen state to show, the cache of last numbers, round and square geometry |
| `test/settings.test.js` | What the settings page shows for every state |
| `test/pages.test.js` | The real page files: every state of Today, To ship, Order and Not connected, navigation, the cache, and that no widget overlaps or leaves the screen on 480 and 360 px round and 390 and 320 px square screens |
| `test/entries.test.js` | The real settings page (paste, mask, test results, disconnect), the real side service entry, and `app.js` |
| `test/project.test.js` | `app.json` against the files, i18n keys against the code, icon sizes, copy rules, no logging, GET only to crossly.net |

Why Node's own test runner: the logic is plain JavaScript, so a test framework and a mock of the Zepp runtime
would only add weight. ZML, the official helper library, tests itself the same way
(`node --test` in [zepp-health/zml](https://github.com/zepp-health/zml/blob/main/package.json)).

What the unit tests cannot see: the real Zepp OS runtime. The fakes follow the documented behavior of each API
(for example `px()` and `getTextLayout`), which is not the same as a watch drawing the screen, Bluetooth carrying
the messages, or the Zepp app rendering the settings page. That is what steps 3 and 4 are for.

## 2. A real build in CI

`.github/workflows/ci.yml` runs on every push and pull request:

1. `npm run check`, `npm run icons:check`, `npm test`
2. `npm install`, then `npm install --global @zeppos/zeus-cli@1.10.3`
3. `zeus build`, which bundles the Device App, Side Service and Settings App, compiles the watch code to
   QuickJS bytecode and resizes the icon, once per screen size and chip family
4. `node scripts/inspect-zab.mjs`, which opens `dist/*.zab`, prints its manifest and contents, and fails unless
   there is a build for round and for square screens and every device package holds the watch app, the four
   pages, the watch strings, the icon, the side service and the settings page
5. `node scripts/smoke-bundles.mjs`, which takes `setting.js` and `app-side.js` out of the built package and runs
   them with stand-ins for the Zepp app's globals and a fake Crossly API (see the list above)
6. uploads `dist/*.zab` as the artifact `crossly-zepp-zab`

`zeus build` needs no Zepp account and no login. Only `zeus preview` and `zeus bridge` do. The build does
download the current device list from Zepp, so it needs network access.

Run the same thing locally:

```bash
npm install
npm install --global @zeppos/zeus-cli@1.10.3
zeus build
node scripts/inspect-zab.mjs
node scripts/smoke-bundles.mjs
```

What is inside the package: a `.zab` is a ZIP with `manifest.json` and one `.zpk` per screen size and chip
family. A `.zpk` is a ZIP with `device.zip` (the watch app: `app.bin`, `page/*/index.bin`, the icon, the
strings) and `app-side.zip` (`app-side.js` and `setting.js`, which run in the Zepp app on the phone).

Download the package of any CI run:

```bash
gh run download -R crossly-dev/crossly-zepp --name crossly-zepp-zab
```

`.github/workflows/release.yml` does the same on a `v*` tag, checks that the tag matches `package.json` and
`app.json`, attaches `crossly-zepp-<tag>.zab` with a SHA-256 file to a GitHub release, and records a build
provenance attestation.

## 3. The official simulator

The Zepp OS Simulator is a desktop app (Windows, macOS, Linux). Version 2.x needs no virtual network card.
Download: <https://docs.zepp.com/docs/guides/tools/simulator/download/>. Guide:
<https://docs.zepp.com/docs/guides/tools/simulator/>.

1. Install and start the simulator.
2. In its download manager, download one round and one square device, for example **Amazfit Balance** (round,
   480 x 480) and **Amazfit Active** (square, 390 x 450). Add **Bip 5 Unity** (square, 320 x 380) to check the
   smallest screen.
3. Pick a device in the model box and open the device simulator.
4. In this folder run:
   ```bash
   npm install
   npm install --global @zeppos/zeus-cli@1.10.3
   zeus dev
   ```
   `zeus dev` builds the app, installs it into the running simulator and rebuilds on every file change.
5. Open the **Settings App simulator** from the simulator's top bar. That is the page the Zepp app would show.
   Paste a token there.

Logs: the simulator's Console shows the Device App, a second window shows the Side Service, and the settings
simulator has its own console. This app logs nothing by design, so add temporary `console.log` lines while
debugging and remove them before committing (a unit test fails if one is left in).

Can the simulator run headless in CI? Not in a supported way. It is a windowed app, the device images are
downloaded from inside its interface, and there is no documented command line or headless mode. CI therefore
stops at the build. Unofficial emulators exist
([melianmiko/ZeppPlayer](https://github.com/melianmiko/ZeppPlayer)) but target Zepp OS 1.0 and were not used.

## 4. A real watch

You need an Amazfit watch from the supported list in the README, paired with the Zepp app, and a Zepp account
(the one you use in the Zepp app is enough for a preview; no developer registration is needed for this step).

1. Turn on developer mode in the Zepp app: **Profile**, **Settings**, **About**, then tap the Zepp icon seven
   times. See <https://docs.zepp.com/docs/guides/tools/zepp-app/>.
2. On your computer:
   ```bash
   npm install
   npm install --global @zeppos/zeus-cli@1.10.3
   zeus login        # opens a browser to sign in with the Zepp account
   zeus preview      # builds and prints a QR code
   ```
3. In the Zepp app, open the developer mode entry on your watch's page, tap **Scan**, and scan the QR code. The
   app installs on the watch.
4. In the Zepp app open the watch's app settings, pick **Crossly**, and paste a token.

`zeus bridge` is the alternative to scanning: it connects the CLI to the Zepp app (or the simulator) so you can
type `install` and `uninstall`. Both sides must be signed in to the same account. See
<https://docs.zepp.com/docs/guides/faq/developer-bridge-mode/>.

Real device logs are in the Zepp app's developer mode (the Device App and the Side Service; the Settings App's
logs are not available on a phone).

### Checklist for the simulator and the watch

Run it on one round and one square watch.

- [ ] First open with no token: the watch shows **Not connected** with the three steps.
- [ ] Paste a token in the settings page: the field empties, the page shows `crossly_pat_....` plus the last
      four characters, and the connection test reports that it works.
- [ ] The watch leaves Not connected by itself after the token is saved, or after **Check again**.
- [ ] Today shows three numbers. Compare them with the Crossly dashboard.
- [ ] **To ship** opens the list. Rows show a title, and the line below shows price, marketplace and buyer.
- [ ] Tapping a row opens the order with its facts. The back gesture returns to the list.
- [ ] **Refresh** reloads on both screens.
- [ ] A token with only `orders:read`: revenue and unread show `--`, a line says a scope is missing, the
      settings page names the missing scopes.
- [ ] Delete the token in Crossly, then tap Refresh: the watch returns to Not connected.
- [ ] Turn off the phone's Bluetooth: the watch keeps the saved numbers and says how old they are.
- [ ] Turn on airplane mode on the phone but keep Bluetooth on: "Your phone is offline".
- [ ] **Disconnect** in the settings page: the watch returns to Not connected and the saved numbers are gone.
- [ ] Long titles and long buyer names do not overlap other text. Nothing is cut off at the round edges.
- [ ] The crown or bezel scrolls each page.
- [ ] The app icon is a clean circle in the watch's app list.

## Known unknowns

Things written from documentation that a real run must confirm first:

1. **`fetch` response shape in the Side Service.** The code accepts a numeric `status`, a body that is an object
   or a JSON string, and a standard `json()` method, and falls back to the error envelope when there is no
   status. If a phone reports HTTP errors by rejecting, the code reads a `status` from the error. If it rejects
   with no status at all, a 401 would look like "offline" instead of returning to Not connected.
2. **Whether the Side Service is running while only the settings page is open.** If it is not, the connection
   test stays on "Checking" until the watch app is opened once. The page says so, and the test is picked up when
   the service starts.
3. **`Authorization` header pass-through** by the Zepp app's `fetch`.
4. **Layout numbers.** Margins and font sizes follow the 480 px round and 390 px square design baselines but
   were never seen on a screen.
5. **Text measuring.** Wrapped text height uses `getTextLayout`, with an estimate as the fallback.
6. **Request timing over Bluetooth.** The watch waits up to 30 s for Today and 50 s for the order list.
7. **The exact menu names in the Zepp app** for reaching an app's settings page differ between app versions.

## Why API level 3.0

- The official screen adaptation scheme (`configVersion: "v3"`, one build target, `st: "r"` and `st: "s"`,
  `px()` scaling) starts with Zepp OS 3, so one code base covers every round and square watch.
  <https://docs.zepp.com/docs/guides/framework/device/screen-adaption/>
- ZML's standard entries (`base-app`, `base-page`, `base-side`) require API level 3.0 or newer.
  <https://github.com/zepp-health/zml>
- Everything the app calls exists at 3.0: `createWidget` with TEXT, BUTTON and FILL_RECT, `getTextLayout`,
  `@zos/router`, `@zos/storage`, `@zos/i18n`, `getDeviceInfo`.
- Going lower would add only Bip 5, GTR Mini and T-Rex 2 (API 2.x) at the price of per-device targets and the
  older messaging code. Going higher (4.0) would drop Balance, Active, Active Edge, Bip 5 Unity, Cheetah, T-Rex
  Ultra, GTR 4, GTS 4 and Falcon for no feature this app needs.
- Band shaped screens (`st: "b"`) are left out: the only band device runs Zepp OS 1.0.

## Projects and tools looked at

| Project | Used for |
| --- | --- |
| [zepp-health/zeppos-samples](https://github.com/zepp-health/zeppos-samples) `application/4.0/fetch-api`, `application/3.0/todo-list` | Project layout, `app.json` v3, Side Service `fetch`, settings page with `TextInput`, `onSettingsChange` |
| [zepp-health/zml](https://github.com/zepp-health/zml) | Messaging between watch and phone (`request`, `call`, `onRequest`, `onCall`). The architecture guide recommends it over the raw BLE API. The older copy-pasted `message.js` (`messageBuilder`) from the 1.0 and 2.0 samples is what ZML replaced. |
| [AlexGeslani/8-Ball](https://github.com/AlexGeslani/8-Ball) | A Zepp app with `node --test` unit tests and a pinned `zeus build` in GitHub Actions. This repo follows the same CI shape. |
| [ga2mer/ha-zepp](https://github.com/ga2mer/ha-zepp), [XiaomaiTX/ZeppOS-App-WorkFlow-Demo](https://github.com/XiaomaiTX/ZeppOS-App-WorkFlow-Demo) | More proof that `zeus build` runs in GitHub Actions without a login |
| [iricigor/ZeppNightscout](https://github.com/iricigor/ZeppNightscout) | Pre-seeding `~/.zepp/.zeus_devices` so the build needs no network. Not needed here. |
| [melianmiko/ZeppPlayer](https://github.com/melianmiko/ZeppPlayer), [melianmiko/zmake](https://github.com/melianmiko/zmake) | Unofficial emulator and build tool for Zepp OS 1.0 bands. Not used: this app targets 3.0 and the official tools work. |
| `@zeppos/device-types` | Type definitions for `@zos/*`. Listed as a dev dependency for editor completion. |

## The watch's JavaScript level

The watch code is kept at ES2018. ZML's watch-side files are newer than that, so `scripts/prepare-zml.mjs` (run by
`npm install`, and checked before every CI and release build) writes lowered copies to `lib/vendor/`, and
`app.js` and the pages import those. `node scripts/check-device-syntax.mjs` parses every watch-side source with
an ES2018 parser and fails on anything newer, on an import it cannot follow, or on watch-side `.js` in the built
package (the package holds the watch code as bytecode, which cannot be parsed back).

## Demo build (sample data, for screenshots)

A demo build draws sample data instead of asking the phone: no token, no side service, no network. It exists so
the screens can be photographed in the Zepp OS Simulator. The data is in `lib/demo.on.js` (plain item names, no
customer data, no other company's product names).

```bash
node scripts/demo.mjs on      # then `zeus dev` with the simulator open
node scripts/demo.mjs off     # always, when done
node scripts/demo.mjs build   # on, zeus build, dist-demo/<name>-DEMO-not-for-the-store.zab, off
```

The switch is one file, `lib/demo.js`, and the repository holds it off: a unit test compares it with the shipping
text, the Release workflow refuses to build with it on, and `scripts/inspect-zab.mjs` searches every file of the
built package for the demo marker and fails when it finds it. CI also builds the demo package and requires the
marker there, so the search is known to work. Never upload a demo package to the store.
