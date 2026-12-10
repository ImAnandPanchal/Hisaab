# Wife's Order Book — Design Spec

Date: 2026-12-10
Status: Approved design (in-chat), awaiting written-spec review

## Purpose

Give one person (the user's wife) a simple, phone-only way to record orders
and mark them paid. Nobody else needs to see or receive the orders.

## Requirements (confirmed with user)

- **Sole user, private records.** Orders are only for her own records; no
  supplier, customer, or second viewer is involved.
- **Only two order actions:** create a normal order, and mark it paid
  (toggling back to unpaid to undo a mistake is allowed as part of that).
- **Free-text orders.** Each order is typed fresh; there is no fixed product
  list or price catalogue.
- **One phone only.** She creates and updates orders on a single phone; no
  cross-device sync is required.
- **Completely free to run.** No hosting, database, or per-user fees.
- **Easy to use above all.** Large touch targets, minimal typing, no login.

## Non-goals

- No payment gateway or online payment — "paid" is a manual label she flips.
- No accounts, roles, or admin panel. With data stored only on her phone,
  there is nothing for anyone else to access.
- No edit or delete of existing orders (not requested; keeps the interface
  to exactly the two requested abilities). A mistyped order therefore
  cannot be corrected in this version; if that proves painful in real use
  it can be revisited as a separate change.
- No notifications, sharing, inventory, or customer fields beyond what she
  types into the order text.

## Approach chosen

A tiny single-page web app, added to her phone's home screen, hosted as a
static page on a free static host (GitHub Pages or Cloudflare Pages; the
exact host is chosen at deploy time based on account availability). The app
must have no required build step or paid dependency.

Alternatives considered and rejected:

- **Google Sheets template** — £0 and cloud-backed, but fiddly on a phone
  (tiny cells, pinch-zoom, easy to corrupt the layout).
- **Google Form → Sheet** — £0, but marking an order "paid" requires a
  second step in the Sheet, making the most common update awkward.
- **Cloud-backed custom app (e.g. Sheet/database backend)** — survives a
  lost phone, but adds one-time setup and a login/sync component the user
  did not ask for. The CSV export below is the accepted mitigation.

## User experience

One screen, two areas:

1. **New order form** (top)
   - "Order details" free-text field (what / who — she types it her way).
   - "Amount" numeric field, optional.
   - "Already paid?" tick-box.
   - Big **Create Order** button. Details are required; the app shows a
     plain-English prompt if she tries to submit with the box empty.
2. **Order list** (below the form)
   - Newest first, each row showing the details, amount (if given), date,
     and a Paid/Unpaid label.
   - Big **Mark Paid** button on unpaid orders; **Mark Unpaid** on paid
     orders (undo).
   - **Unpaid total** at the top of the list (sum of amounts on unpaid
     orders; orders without an amount contribute 0). Amounts are shown as
     plain numbers exactly as entered — no currency symbol or rounding
     beyond what she types.
   - A small **Export Backup** button downloads all orders as a CSV file
     (date, details, amount, paid) that she or her husband can save as a
     spreadsheet backup. This is a safety net, not an order action. With
     no orders, export still downloads a valid CSV containing only the
     header row.
   - Empty state text when there are no orders yet.

## Data model

Stored in the phone browser's `localStorage` under a single versioned key.
Each order:

| Field | Type | Notes |
|---|---|---|
| `id` | string | Unique id generated at creation |
| `details` | string | Free text, rendered as plain text (never HTML) |
| `amount` | number or null | Optional; must be ≥ 0 if entered |
| `paid` | boolean | Default false unless "Already paid?" ticked |
| `createdAt` | ISO timestamp | Set at creation |

## Privacy & access

- No login or password: orders exist only in her phone's browser storage.
  Anyone else opening the hosted link sees an empty list on their own
  device.
- Order text is inserted as text content, not HTML, so typed text cannot
  break the page or inject markup.

## Known limits (accepted in the approved design)

- **Local-only storage:** clearing the browser's site data, or losing/
  replacing the phone, loses orders not yet exported. Mitigation is the
  CSV export; using the app as an installed home-screen page (rather than
  a browser tab she might clear) reduces accidental clearing.
- Works on the one phone it was set up on; it does not sync.

## Testing

Manual checks on a phone-sized viewport before handover:

- Create an unpaid order; create an "already paid" order; try submitting
  with empty details.
- Mark an order paid, then back to unpaid; confirm the unpaid total updates.
- Reload the page and confirm orders persist.
- Export the backup and open the CSV to confirm columns/escaping are sane
  (including an order containing a comma).
- Confirm the page is usable one-handed with large tap targets and no
  horizontal scrolling.

## Success criteria

- She can create an order and later mark it paid, each in a few taps,
  without any help or instructions beyond a one-line explanation.
- Running cost is £0.
- No account, password, or payment integration anywhere in the solution.
