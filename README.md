<p align="center">
  <a href="https://crossly.net"><img src="https://crossly.net/logo.png" alt="Crossly" height="64"></a>
</p>
<h1 align="center">Crossly for Amazfit watches</h1>
<p align="center">A Zepp OS watch app for resellers: revenue, orders to ship and unread messages from Crossly, at a glance on an Amazfit watch.</p>
<p align="center">
  <a href="https://crossly.net"><img src="https://raw.githubusercontent.com/crossly-dev/.github/main/badges/official-integration.svg" alt="Official Crossly integration" height="28"></a><br>
  <a href="https://github.com/crossly-dev/crossly-zepp/actions/workflows/ci.yml"><img src="https://github.com/crossly-dev/crossly-zepp/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/crossly-dev/crossly-zepp/releases"><img src="https://img.shields.io/github/v/release/crossly-dev/crossly-zepp" alt="Release"></a>
  <a href="https://docs.zepp.com/docs/intro/"><img src="https://img.shields.io/badge/Zepp%20OS-API%20level%203.0%2B-0E8A5F" alt="Zepp OS API level 3.0+"></a>
  <a href="https://github.com/crossly-dev/crossly-zepp/blob/main/LICENSE"><img src="https://img.shields.io/github/license/crossly-dev/crossly-zepp" alt="License"></a>
</p>
<p align="center">
  <a href="https://crossly.net/docs">Docs</a> ·
  <a href="https://crossly.net/docs/api-quickstart">API guide</a> ·
  <a href="https://crossly.net/register">Free account</a> ·
  <a href="https://github.com/crossly-dev">All Crossly repos</a>
</p>

> **Status: not in the Zepp App Store yet.** The code builds in CI into an installable `.zab` package and the logic
> is unit tested, but it has not run on a real watch or in the official simulator. See [TESTING.md](TESTING.md) for
> what is proven and what is not, and [STORE.md](STORE.md) for what is left before a store release.

## What it shows

A small read-only companion to Crossly. It changes nothing in your account.

| Screen | What you see |
| --- | --- |
| **Today** | Revenue for the last 30 days, orders to ship, unread messages |
| **To ship** | The most recent orders waiting to ship (up to 20): title or SKU, price, marketplace, buyer |
| **Order** | The facts of one order: price, marketplace, buyer, ship to, quantity, order number, status, ship by, sold |
| **Not connected** | How to connect the watch |

If your phone is out of reach, the watch keeps showing the last numbers it loaded and says how old they are.
A number the token is not allowed to read shows as `--`.

## Supported watches

Any Amazfit watch on **Zepp OS API level 3.0 or newer**, round or square screen. From the official
[device list](https://docs.zepp.com/docs/reference/related-resources/device-list/):

| Screen | Watches |
| --- | --- |
| Round | Balance, Balance 2, Balance 3, Balance Ultra, Active 2 (Round), Active 3 Premium, Active Max, Active Edge, T-Rex Ultra, T-Rex Ultra 2, T-Rex 3, T-Rex 3 Pro (44 mm and 48 mm), Cheetah (Round), Cheetah Pro, Cheetah 2 Pro, Cheetah 2 Ultra, GTR 4, Falcon |
| Square | Active, Active 2 (Square), Bip 5 Unity, Bip 6, Bip Max, Cheetah (Square), GTS 4 |

GTR 4, GTS 4 and Falcon need their latest firmware (they shipped with an older API level).

Not supported: Bip 5, GTR Mini and T-Rex 2 (API level 2.x), GTR 3, GTR 3 Pro, GTS 3, GTS 4 mini and Band 7
(Zepp OS 1.0). They lack the messaging library and screen adaptation this app is built on. Why API level 3.0 was
chosen is explained in [TESTING.md](TESTING.md#why-api-level-30).

## Connect your watch

You need a Crossly account, the Zepp app on your phone, and your watch paired with it.

1. **Create a token in Crossly.** Sign in at [crossly.net](https://crossly.net), open **Settings**, then
   **API & developers**, then **Personal Access Tokens**, and create a token with these four read scopes and
   nothing else:
   - `analytics:read` (revenue)
   - `orders:read` (orders to ship)
   - `inbox:read` (unread messages)
   - `listings:read` (item titles and currency)
2. **Copy the token.** It starts with `crossly_pat_`.
3. **Open the app's settings in the Zepp app.** On your phone, open the Zepp app, go to your watch's page, open
   its app settings and pick **Crossly**.
4. **Paste the token** into the Personal Access Token field and confirm. The field empties itself. From then on
   the page only shows the last four characters.
5. **Check it.** The page tests the connection by itself and tells you if it works and whether a scope is
   missing. You can run it again with **Test connection**.
6. **Open Crossly on the watch.** If it still says Not connected, tap **Check again**.

To disconnect, tap **Disconnect** on the same settings page. To stop the token working everywhere, delete it
in Crossly.

## Privacy

- The token is stored in the Zepp app's settings storage on your phone. It is sent only to `crossly.net`, over
  HTTPS, in the `Authorization` header.
- The token never goes to the watch. The watch only receives the numbers and orders it shows, and keeps the last
  copy of them in its own app storage so it can show them when the phone is out of reach. Removing the token or a
  rejected token clears that copy.
- The app has no analytics, no ads and no third party SDK. It never writes the token to a log.
- The app only reads. It makes `GET` requests and nothing else.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| **Not connected** | Paste a token in the Zepp app (steps above), then tap **Check again**. If you already did, the token was probably revoked or expired: create a new one. |
| **Can't reach your phone** | Keep the phone nearby with Bluetooth on. Open the Zepp app once so it runs in the background, and allow it to run in the background in your phone's battery settings. |
| **Your phone can't reach Crossly** | The phone has no internet connection. The watch has no internet of its own: every request goes through the phone. |
| A number shows `--` | The token is missing that read scope. Create a token with all four scopes and paste it again. **Test connection** names the missing ones. |
| Orders show a SKU or "Order 1234" where a title should be | The token is missing `listings:read`, or the order has no listing linked. |
| **Crossly is limiting requests** | Too many requests in a short time. Wait the time shown, then tap **Refresh**. |
| "Checking the connection" never changes | Open Crossly on the watch once, then return to the settings page. The check runs in the Zepp app's background service, which starts with the watch app. |
| Numbers look old | Tap **Refresh**. The line under the numbers says when they were loaded. |

## How it works

A Zepp OS mini program has three parts. Only one of them can use the network.

```
 Watch (Zepp OS)                    Phone (inside the Zepp app)                      Internet
+----------------------+  BLE   +---------------------------------+  HTTPS  +--------------------+
| Device App           | <----> | Side Service                    | <-----> | crossly.net/api/v1 |
| page/  Today, To ship|  ZML   | app-side/  fetch + Bearer token |   GET   +--------------------+
|        Order,        |        |   merges, trims, maps errors    |
|        Not connected |        +---------------------------------+
| cache of last reply  |                     ^  settings storage
+----------------------+                     v
                                +---------------------------------+
                                | Settings App                    |
                                | setting/  token field, how-to,  |
                                |           test, disconnect      |
                                +---------------------------------+
```

- **Device App** (`app.js`, `page/`): draws the screens and asks the side service for data with
  [ZML](https://github.com/zepp-health/zml) requests over Bluetooth. It keeps the last good reply in local
  storage.
- **Side Service** (`app-side/`): reads the token from settings storage, calls the Crossly API with `fetch`,
  merges the three to-ship statuses, looks up listing titles three at a time, and sends the watch a compact reply
  with only the fields a screen shows.
- **Settings App** (`setting/`): the page in the Zepp app where you paste the token.
- **`lib/`**: all the logic, as plain ES modules with no Zepp OS imports. This is what the unit tests cover.
  `page/ui/zos.js` is the only watch file that imports `@zos/*`.

API calls (the same ones the Crossly Wear OS app makes):

| Call | Scope | Used for |
| --- | --- | --- |
| `GET /v1/analytics/summary?days=30` | `analytics:read` | Revenue |
| `GET /v1/orders/counts` | `orders:read` | Orders to ship (sum of the three statuses) |
| `GET /v1/inbox/counts` | `inbox:read` | Unread messages |
| `GET /v1/orders?status=<s>&limit=15` | `orders:read` | The list, once each for `needs_fulfillment`, `label_purchased`, `late_shipment` |
| `GET /v1/listings/:id` | `listings:read` | Title and currency of each order's listing |
| `GET /v1/listings?limit=1` | `listings:read` | Only by **Test connection**, to check the scope |

What happens when a call fails:

| Answer | On the watch |
| --- | --- |
| `401` | Back to Not connected. The saved numbers are cleared. |
| `403` on one call | That number shows `--`, with a line saying a read scope is missing. |
| `429` | "Crossly is limiting requests. Try again in N min." Saved numbers stay visible. |
| No network, timeout | Saved numbers with their age, or an error with **Try again** if there are none. |

## Develop

Node 22 or newer.

```bash
npm test                 # unit tests: Node's built-in runner, no dependencies, no SDK
npm run check            # syntax check of every file
npm run icons            # rebuild the icons from brand/crossly-icon-512.png

npm install              # ZML and the type definitions
npm install -g @zeppos/zeus-cli
zeus build               # dist/*.zab, the installable package
zeus dev                 # run in the official simulator
zeus preview             # QR code to install on a real watch (needs a Zepp account)
```

[TESTING.md](TESTING.md) has every way to test this app, with exact commands. Every push runs the unit tests
and a real `zeus build` in GitHub Actions, runs the built phone bundles against a fake Crossly API, and uploads
the `.zab` as an artifact.

The `appId` in `app.json` (`1145493`) is the one the Zepp developer console assigned to Crossly on 2026-12-30.
It never changes. See [STORE.md](STORE.md).

## License

[MIT](LICENSE). Amazfit and Zepp are trademarks of their owners. This is a Crossly project and is not made or
endorsed by Zepp Health.
