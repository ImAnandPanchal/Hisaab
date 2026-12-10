# My Orders

A tiny, free web page for recording orders on one phone. It does only two
things:

- **Create an order** — type what/who, optionally an amount, tap
  *Create Order*.
- **Mark it paid** — tap *Mark Paid* on any order in the list (tap
  *Mark Unpaid* to undo a mistake).

There are no accounts, passwords, or online payments. "Paid" is just a
label.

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
  `orders-backup.csv`, which opens in any spreadsheet app. Save it somewhere
  safe (e.g. in a messages/cloud folder you trust).

## Known limits

- Orders live on the one phone it was set up on — they don't sync to other
  devices.
- A mistyped order can't be edited or deleted (by design — the page only
  creates orders and marks them paid). If that becomes a problem, ask for
  an edit/delete feature to be added.
- Amounts are plain numbers exactly as typed; there is no currency symbol.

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

Logic tests (order creation, paid toggling, totals, CSV export) use Node's
built-in test runner — no installs needed:

```
node --test tests/orders.test.js
```
