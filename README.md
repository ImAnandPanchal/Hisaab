# Hisaab — Orders & Payments

A tiny, free web page for recording orders on one phone — who ordered,
what they ordered, and whether they have paid. (Renamed from "My Orders";
your saved orders are untouched — see *Upgrading* below.) It has three
screens:

- **List** — every order as a card, newest first, with **Paid** and
  **Unpaid** amount summary cards at the top and a *Collected so far*
  progress bar. The Paid card also splits the amount into **Cash** and
  **Online** totals (plus any older paid orders whose method was never
  recorded). Filter chips (**All / Paid / Unpaid**) and a search box
  (customer or item name) narrow the list.
  Tapping a card opens its detail page. The list shows the first 50
  matching orders and a **Show More** button loads the next 50, so it
  stays smooth even with a thousand orders.
- **Detail** — the customer, phone number (tap to call), items with
  amounts, order total, and paid status. From here you can mark it paid
  (choosing **Cash** or **Online**), edit it, or delete it (after
  confirming).
- **New Order / Edit form** — customer name and phone, line items
  (name × quantity × price, with the total worked out automatically), and
  a paid toggle. Ticking **Already paid** asks how the payment was
  received — Cash or Online — and that choice is required to save.

There are no accounts, passwords, or online payments. "Paid" is just a
label you flip when the money arrives, together with whether it arrived
in cash or online.

## Customers: type a name once

On the create/edit form, start typing a customer's name and people you've
ordered from before pop up below the box. Tap one and their **name and
phone number fill in** automatically (you can still change either). A
brand-new name simply saves with the order and will be suggested next
time. The phone number is optional.

## Line items

Each item row is a name, a quantity, and a price; the line amount
(qty × price) and the order total calculate as you type. Use
**+ Add item** for more rows and the × button on a row to remove it.

## Putting it on the home screen (it's an installable PWA)

Hisaab is a progressive web app: after the first online visit it is
cached on the phone, so it opens instantly and works fully offline —
orders were already stored locally, and any cloud-sync changes queue
until the connection returns.

- **Android (Chrome) / desktop:** when the browser offers installation,
  an **Install the app** card appears at the bottom of the order
  list — tap **Install**. (Or use the browser menu's *Install app* /
  *Add to Home screen*.)
- **iPhone (Safari):** tap the Share button → *Add to Home Screen*.
  The install card shows these steps, since Safari has no install
  prompt for us to trigger.

After that it opens like a normal app, full-screen with no browser
bars, straight to the order list. New versions update automatically
in the background — you never need to reinstall. Note the first
visit does need to be online once, so the app shell can be cached.

## Cloud sync & backups — please read

With the Supabase backend configured (see
[docs/supabase-setup.md](docs/supabase-setup.md)), orders sync to the
cloud after sign-in: they survive a lost phone or cleared browser data
and appear on any device she signs in on. The phone still keeps a local
copy, so the app works offline and queues changes until she's back
online. Without that setup (empty `supabase-config.js`), orders live
only on that phone, as before.

Either way, keep backing up: tap **Export Backup** now and then. It downloads
  `hisaab-backup.csv` with columns
  `date,customer,phone,items,total,paid,payment_method`, which opens in any spreadsheet
  app. Save it somewhere safe (e.g. in a messages/cloud folder you trust).

## Known limits

- Without cloud sync configured, orders live on the one phone it was set
  up on — they don't sync to other devices. With Supabase set up, they
  sync after sign-in, but a free Supabase project pauses after ~7 inactive
  days (one dashboard click restores it, data intact) and has no automatic
  backups — keep using Export Backup.
- The installed app needs one online visit (on the new phone/browser)
  before it works offline, and updating the service worker's cache
  version (`CACHE_VERSION` in `sw.js`) is only needed if the precache
  list itself changes incompatibly — normal code deploys roll out on
  their own.
- Typing a customer's name with a different spelling than before (e.g.
  "Asha" vs "Asha R") creates a separate suggestion entry next time.
- Amounts are shown with the ₹ (Indian rupee) sign in the app. The CSV
  export deliberately keeps plain numbers without the sign, so spreadsheet
  formulas can still sum them.
- Design: the UI follows the `ui-ux-pro-max` skill's generated design
  system, persisted at `design-system/hisaab/MASTER.md` — warm
  terracotta + emerald palette, Calistoga display type with Inter for
  UI, light/dark themes, and reduced-motion support. Fonts load from
  Google Fonts when online and fall back to system fonts offline.
- Renaming the app does **not** move your data: orders keep their
  existing on-phone storage key, so an upgrade keeps every order.

## Upgrading from the earlier version

Orders saved by the first version migrate automatically the first time
this version loads: the old free text becomes the customer name and a
single line item at the old amount. Nothing needs to be done.

Paid orders saved before payment methods existed simply show as **Paid**
with no Cash/Online label ("Method not recorded" in the summary) — open
the order and pick Cash or Online to fill it in; nothing is guessed.

If cloud sync (Supabase) is configured, re-run
[`supabase/schema.sql`](supabase/schema.sql) once in the Supabase SQL
Editor when deploying this change: it adds the `payment_method` column.
Until then cloud sync reports an error (orders stay safe on the phone and
retry), because uploads now include that column. Local-only installs
need nothing.

## Deploying it (free, no build step)

The app is plain static files — `index.html`, `styles.css`, `app.js`,
`orders.js`, plus `supabase-config.js`, `supabase-client.js`, and
`supabase-sync.js` for the optional cloud backend, and `pwa.js`,
`sw.js`, `manifest.webmanifest`, and `icons/` for the installable
offline (PWA) support — with no build step. Pick whichever free
host account already exists:

- **GitHub Pages:** push this repo to GitHub, then in the repo's
  *Settings → Pages* choose to deploy from the `main` branch, root folder.
  The site appears at `https://<username>.github.io/<repo>/`.
- **Cloudflare Pages:** create a Pages project by uploading this folder
  (direct upload) with no build command and no output directory setting —
  the folder itself is the site. It appears at a `*.pages.dev` address.

Either way the running cost is £0.

## Running it locally / tests

Serve the folder with any static server, e.g. `npx serve .`, then open the
shown address. (Opening `index.html` directly as a file may not save orders
in every browser, and the offline/install features need the page served
from `http://localhost` or HTTPS — service workers don't run from
`file://` URLs. The app itself still works there, just not installable.)

Logic tests (customers, line items, totals, filters, migration, CSV
export) use Node's built-in test runner — no installs needed:

```
node --test tests/
```
