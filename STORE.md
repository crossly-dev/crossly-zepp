# Zepp App Store: listing copy and submission checklist

Nothing has been submitted. No Zepp developer account exists for Crossly yet. This file is what the account
owner needs to publish the app.

Official guide: <https://docs.zepp.com/docs/distribute/>. Console: <https://console.zepp.com/>.

## What the account owner has to do

1. **Register as a Zepp developer** at <https://console.zepp.com/> with a Zepp account that belongs to Crossly
   (not a personal one: the store shows the account's nickname as the developer). Set the nickname to
   **Crossly** under Account Center, Account Information, Nickname.
2. **Create the app** in the console: Create App, name **Crossly**, Submit. The console assigns an **appId**.
3. **Put that appId into `app.json`** (`app.appId`). Done 2026-12-30: the console assigned `1145493`. The package
   is rejected if its appId differs from the one in the console. Commit, tag a release (`v0.1.0` or newer) and take the
   `.zab` from the GitHub release.
4. **Test on a real watch first** (TESTING.md, step 4). The app has not run on hardware yet. Do not submit before
   the checklist there passes on one round and one square watch.
5. **Take the screenshots** (see Assets) from the watch through the Zepp app's developer mode, or from the
   simulator's screenshot button.
6. **Publish the privacy policy text** (below) and paste it into the form.
7. **Fill in the release form** with the copy below, upload the `.zab`, and submit for review. Review usually
   takes 1 to 5 working days. If it is rejected, the console shows the reason and lets you edit and resubmit.

Later versions: raise `app.version.code` (must grow with every upload) and `app.version.name` in `app.json`, the
version in `package.json` and `lib/constants.js`, add a CHANGELOG entry, tag, then use **Version Upgrade** in the
console.

## Release form, field by field

| Field | Value |
| --- | --- |
| AppId | Assigned by the console. Must equal `app.appId` in the package. |
| Country and region | All regions offered, or at least the ones where Crossly has sellers (United States, Canada, United Kingdom, European Union, Australia). The docs give no fixed list: the form shows the choices. |
| App classification | Tools or Productivity, whichever the form offers (the docs show the list only as an image). |
| Developer | The account nickname: Crossly |
| Application package | `crossly-zepp-v<version>.zab` from the GitHub release |
| Support devices | Filled in by the console from the package. Check that both round and square watches appear. |
| Version | Filled in from the package |
| Language | English |
| Calling permissions | Device information (`data:os.device.info`), Local storage (`device:os.local_storage`) |
| Does the package include an SDK | No third party SDK. If the form asks about libraries: ZML (`@zeppos/zml`), Zepp's own open source messaging helper. |
| Paid | Free. No in-app purchases. |

## Listing copy (English)

**App name**

Crossly

**App profile (short description)**

Your reselling numbers on your wrist: revenue, orders to ship and unread messages.

**App details (long description)**

Crossly for Amazfit shows what a reseller checks all day, without taking out the phone.

Today: your revenue for the last 30 days, how many orders are waiting to ship, and how many messages are unread.

To ship: your most recent orders that still need shipping, with the item, the price, the marketplace and the
buyer. Tap an order for its details: ship to, ship by, quantity and order number.

The app only reads. It cannot change anything in your Crossly account. If your phone is out of reach, the watch
keeps the last numbers and tells you how old they are.

To connect, create a Personal Access Token in Crossly (Settings, API & developers, Personal Access Tokens) with
the read scopes analytics, orders, inbox and listings. Then open this app's settings in the Zepp app and paste
it. You need a Crossly account. Create one for free at crossly.net.

Crossly is a crosslisting platform for resellers: list once, sell on eBay, Poshmark, Mercari, Depop, Etsy and
more, and manage inventory, orders and messages in one place.

**Keywords (if the form has a field)**

reselling, reseller, crosslisting, orders, shipping, sales, revenue, ecommerce, eBay, Poshmark, Mercari

**What is new (version 0.1.0)**

First release.

**Support contact**

support@crossly.net and https://crossly.net (confirm the address the team wants public before submitting).

## Privacy statement (paste into the form)

Crossly for Amazfit shows data from your own Crossly account on your watch.

What the app uses: a Crossly Personal Access Token that you create and paste into the app's settings page in the
Zepp app. With it, the app reads from the Crossly API: your revenue summary, order counts, unread message
counts, your orders that are waiting to ship (item title or SKU, price, marketplace, buyer name, destination
city and state, quantity, order number, status, dates) and the titles of the listings those orders belong to.

Where it is stored: the token is stored in the Zepp app's settings storage on your phone. It is never sent to
the watch. The watch stores the last numbers and the last order list it showed, so it can display them when the
phone is out of reach. Removing the token, or a token that Crossly rejects, deletes that copy. Uninstalling the
app deletes everything it stored.

Where it is sent: the token is sent only to crossly.net, over HTTPS, to request your data. The data is sent from
your phone to your watch over Bluetooth. Nothing is sent to anyone else. The app contains no analytics, no
advertising and no third party SDK, and it does not collect health, location, contact or sensor data.

The app only reads data. It cannot create, change or delete anything in your Crossly account.

To stop the app's access at any time, tap Disconnect in the app's settings page, or delete the token in Crossly
under Settings, API & developers, Personal Access Tokens.

Your Crossly account data is handled under the Crossly privacy policy at https://crossly.net/privacy.

## Assets

| Asset | Size and format | Status |
| --- | --- | --- |
| App icon for the store | 240 x 240 px PNG. A circle on a transparent background, no margin around it. | Done: `store/icon-240.png` |
| App icon inside the package, round screens | 248 x 248 px PNG. A 240 px circle with a 4 px transparent safe zone on every side. | Done: `assets/common.r/icon.png` |
| App icon inside the package, square screens | Same, 248 x 248 px PNG | Done: `assets/common.s/icon.png` |
| App introduction screenshots, round | 360 x 360 px PNG, transparent background, the round screenshot placed in the middle with no margin. At least 3 recommended. | **To do** on a watch or the simulator |
| App introduction screenshots, square | 360 x 360 px PNG, transparent background, the screenshot centered with equal margins left and right and none at the top or bottom. At least 3 recommended. | **To do** |
| Application package | `.zab` from `zeus build` | Done by CI and by the release workflow |
| Privacy statement | Text | Done above |

Suggested screenshots: Today with real looking numbers, the To ship list, one order's details. Use a demo
account so no real buyer name appears.

Icon rules the generated icons follow (<https://docs.zepp.com/docs/guides/faq/icon-faq/>): a perfect circle, no
transparent area inside the circle, no black or near black background plate, the main graphic inside the plate.
The Crossly mark is a dark rounded square, so `scripts/make-icons.mjs` places it on a white circle. If the brand
team wants another plate color, change `PLATE` in that script and run `npm run icons`.

## Before submitting

- [ ] The checklist in TESTING.md passed on a round and a square watch.
- [ ] `app.json` has the console's appId and `debug` is `false`.
- [ ] `app.version.code` is higher than any version uploaded before.
- [ ] The `.zab` comes from the release workflow of the tagged commit, and CI is green on it.
- [ ] Three or more screenshots per screen shape, 360 x 360 px PNG.
- [ ] The privacy statement above is pasted, and https://crossly.net/privacy is live.
- [ ] The support contact is one the team monitors.
- [ ] The description names no marketplace in a way that suggests their endorsement (the list above states where
      Crossly sells, which is fine).

## Not known from the public docs

- Whether registration asks for identity or company verification for a free app. The docs only state that paid
  apps need a certified corporate developer in Mainland China (<https://docs.zepp.com/docs/guides/faq/paid-app/>).
  This app is free.
- The exact category names and the country list: the docs show them only as screenshots of the form.
- Review criteria beyond the icon and screenshot rules.
- Any package size limit. The built `.zab` is about 1.3 MB for all 12 device packages together (about 90 KB per
  device).
- Memory limits per device are not published in the docs read for this project. The app keeps at most 20 orders
  and draws plain text and buttons only.
