# Changelog

All notable changes to Crossly for Amazfit watches are listed here.

## [0.1.2] - 2026-12-31

- The empty screen is understood and gone. It was not about the screen shape: a page that is redrawn in the moment
  it is built shows nothing, and the demo build's instant answer did exactly that. The demo answer now arrives on a
  later task (`lib/later.js`), as a real answer from the phone always does. The store build's own path is
  unchanged.
- First version that has run in the Zepp OS Simulator: Balance (round) and Active (square).

## [0.1.1] - 2026-12-30

- The watch-side ZML base classes are lowered to ES2018 when the app is built (`scripts/prepare-zml.mjs`). ZML
  0.0.50 ships class fields, which the engine of the Zepp OS Simulator's Balance (Zepp OS 4.0) does not read: the
  app stopped with "SyntaxError: invalid property name" before drawing anything.
- `scripts/check-device-syntax.mjs` parses every watch-side source as ES2018 in CI and in the release build.
- A demo build for simulator screenshots (`scripts/demo.mjs`), which the store package cannot carry.
- Known at the time: in the simulator the pages loaded but stayed empty. Explained and fixed in 0.1.2.

## [0.1.0] - 2026-12-29

First version. Not released to the Zepp App Store.

- Today screen: revenue for the last 30 days, orders to ship, unread messages.
- To ship screen: the most recent orders waiting to ship, with title or SKU, price, marketplace and buyer.
- Order screen: the facts of one order, from the list already loaded.
- Not connected screen with the steps to connect.
- Settings page in the Zepp app: paste a Personal Access Token, test the connection, disconnect.
- The last numbers stay visible, with their age, when the phone is out of reach.
- A missing read scope shows `--` for that number. A rejected token returns to Not connected.
- Round and square screens on Zepp OS API level 3.0 and newer.
