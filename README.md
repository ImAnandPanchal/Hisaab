# My Orders

A tiny, free web page for recording orders on one phone — who ordered,
what they ordered, and whether they have paid. It has four screens:

- **List** — every order as a card, newest first, with **Paid** and
  **Unpaid** amount summary cards at the top. Filter chips (**All / Paid /
  Unpaid**) and a search box (customer or item name) narrow the list.
  Tapping a card opens its detail page. The list shows the first 50
  matching orders and a **Show More** button loads the next 50, so it
  stays smooth even with a thousand orders.
- **Detail** — the customer, phone number (tap to call), items with
  amounts, order total, and paid status. From here you can mark it paid,
  edit it, or delete it (after confirming).
- **New Order / Edit form** — customer name and phone, line items
  (name × quantity × price, with the total worked out automatically), and
  a paid toggle.

There are no accounts, passwords, or online payments. "Paid" is just a
label you flip when the money arrives.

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

## Putting it on the home screen

1. Open the hosted link in the phone's browser.
2. **Android (Chrome):** tap the ⋮ menu → *Add to Home screen*.
3. **iPhone (Safari):** tap the Share button → *Add to Home Screen*.

After that it opens like a normal app, straight to the order list.

## Backups — please read

Orders are stored **only on that phone** (in the browser's local storage).
They are not uploaded anywhere. That means:

- Losing the phone, or clearing the browser's site data, loses any orders
  that haven't been backed up.
- To back up, tap **Export Backup** now and then. It downloads
  `orders-backup.csv` with columns
  `date,customer,phone,items,total,paid`, which opens in any spreadsheet
  app. Save it somewhere safe (e.g. in a messages/cloud folder you trust).

## Known limits

- Orders live on the one phone it was set up on — they don't sync to other
  devices.
- Typing a customer's name with a different spelling than before (e.g.
  "Asha" vs "Asha R") creates a separate suggestion entry next time.
- Amounts are shown with the ₹ (Indian rupee) sign in the app. The CSV
  export deliberately keeps plain numbers without the sign, so spreadsheet
  formulas can still sum them.
- The `frontend-design` and `ui-ux-pro-max` skills were unavailable in
  the environment where these redesigns were built; the visual designs
  follow the design principles spelled out in the specs instead.

## Upgrading from the earlier version

Orders saved by the first version migrate automatically the first time
this version loads: the old free text becomes the customer name and a
single line item at the old amount. Nothing needs to be done.

## Deploying it (free, no build step)

The app is plain static files — `index.html`, `styles.css`, `app.js`,
`orders.js` — with no dependencies and no build step. Pick whichever free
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
in every browser.)

Logic tests (customers, line items, totals, filters, migration, CSV
export) use Node's built-in test runner — no installs needed:

```
node --test tests/orders.test.js
```
