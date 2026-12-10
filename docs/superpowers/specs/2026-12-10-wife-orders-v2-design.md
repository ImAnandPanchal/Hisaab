# Wife's Order Book — V2 Redesign Spec

Date: 2026-12-10
Status: V2 design approved in chat, awaiting written-spec review
Supersedes: `2026-12-10-wife-orders-design.md` where they conflict (edit and
delete are now allowed; orders now have customers and line items)

## Purpose

Turn the V1 single-screen order list into a properly designed phone app
with four screens — order list, create, detail, and edit — that records
who ordered, what they ordered (line items with quantities and prices),
and whether they have paid.

The `frontend-design` skill requested by the user is not installed in this
environment, so this spec applies its intent directly: a polished,
mobile-first visual design with clear hierarchy, consistent spacing and
colour, and large touch targets.

## Confirmed requirements (from user, this revision)

- Collect **customer name** on every order and **phone number (optional)**.
- Orders contain **line items**, each with **quantity × price**; the line
  amount and order total calculate automatically.
- Proper **list page**, **detail page**, and **edit page** (the create form
  is reused for editing, pre-filled).
- On the list page, **filters by paid status** with **paid amount** and
  **unpaid amount** totals shown.
- The customer name field on the create form is **searchable**: a name
  entered once is suggested on later orders, and picking a suggestion
  fills the saved **name + phone** (both still editable).
- **Delete is allowed** from the detail page, behind a confirmation.
- Still: one phone only, her records only, £0 to run, no accounts/server.

## Non-goals

- No separate customer-management page or address book; the customer list
  is derived from past orders.
- No delete from the list page (detail page only, with confirmation).
- No product catalogue or fixed price list; items are typed fresh.
- No payment gateway, sync, notifications, or sharing.
- No multi-currency handling; amounts remain plain numbers as entered.

## Screens

The app is a single static page with switchable full-screen views (SPA):
list, detail, and one form view used for both create and edit. Navigation
is by on-screen buttons (back links, tapping an order card, Edit/New
buttons); no web-server routing is required.

### 1. List page (home)

- Header: "Orders" title and a **New Order** button.
- Summary cards: **Paid** (sum of totals of paid orders, green accent) and
  **Unpaid** (sum of totals of unpaid orders, amber accent), each also
  showing how many orders it counts.
- Filter chips: **All / Paid / Unpaid** (single-select, selected state
  visible).
- Search box filtering displayed orders by customer name or item name
  (case-insensitive substring; status filter and search combine).
- Order cards, newest first: customer name, phone if present, date,
  items summary (first item, then "+N more" if applicable), order total,
  and a Paid/Unpaid status pill. Tapping a card opens the detail page.
- Empty states: no orders at all; no orders matching the current
  filter/search.
- **Export Backup** button (CSV, as in V1 but with V2 columns).

### 2. Create / Edit form page

- Heading "New Order" (create) or "Edit Order" (edit, pre-filled).
- **Customer name** field with autocomplete: while typing (or on focus),
  previous customers whose name contains the typed text (case-insensitive)
  are listed below the field, sorted alphabetically, at most 8 shown.
  Tapping a suggestion fills name and that customer's saved phone number;
  both remain editable. A name not in the list is simply a new customer,
  saved implicitly with the order. No dropdown shows when nothing matches.
- **Phone** field (telephone keypad on phones), optional.
- **Line items:** repeating rows of item name, quantity, and price, each
  row showing its calculated line amount (qty × price) and a remove
  button. **Add item** appends a blank row. At least one row always
  remains; rows can be added/removed freely before saving.
- **Order total** shown live as rows change.
- **Already paid?** toggle.
- Save button ("Create Order" / "Save Changes") and a way back without
  saving. Validation problems are shown in a plain-English line on the
  form and nothing is saved.

### 3. Detail page

- Back button to the list.
- Customer name as the heading; phone number shown when present as a
  tap-to-call link (digits and `+` only in the link target; plain text if
  nothing dialable remains).
- Status pill and a **Mark Paid / Mark Unpaid** button.
- Created date, and last-edited date when different from created.
- Full line-item list: name, qty × price per line, line amounts, and the
  order total.
- **Edit** button (opens the form pre-filled).
- **Delete** button: first tap turns the area into an inline confirmation
  ("Delete this order?" with confirm/cancel); only confirming removes the
  order and returns to the list.

## Data model (V2)

Stored in `localStorage` under key `wife-orders:v2`. Each order:

| Field | Type | Notes |
|---|---|---|
| `id` | string | Unique, generated at creation |
| `customerName` | string | Required, trimmed |
| `customerPhone` | string or null | Optional; trimmed, `null` when empty |
| `items` | array | At least one `{name, qty, price}`; name trimmed non-empty, `qty` finite > 0, `price` finite ≥ 0 |
| `paid` | boolean | |
| `createdAt` | ISO timestamp | Set at creation, never changes |
| `updatedAt` | ISO timestamp | Equals `createdAt` until an edit saves |

Derived values (never stored): line amount = `qty × price`; order total =
sum of line amounts; paid/unpaid amounts = sums of order totals by status.

### Customers (derived, not stored separately)

Built from all orders: group by trimmed, lower-cased customer name. The
display name is the casing from the newest order for that customer; the
phone offered by autocomplete is the most recent non-empty phone saved
for that customer (searching newest first). Suggestions sort
alphabetically by lower-cased name.

### Migration from V1

On load, if no V2 data exists but V1 data (`wife-orders:v1`) does, V1
orders are upgraded: old free-text `details` becomes both the customer
name and a single line item (`qty 1`, price = the old amount if it was a
valid finite number ≥ 0, else 0), phone `null`, `updatedAt = createdAt`.
Saves thereafter write only the V2 key. Malformed entries — in either
shape — are dropped on load instead of crashing the app (entries must
have a non-empty string id, non-empty name/details, a non-empty string
`createdAt`, and — for V2 entries — at least one valid item; a legacy
entry's missing/invalid amount simply migrates to a price of 0).

### Validation (create/edit form and logic layer)

- Customer name empty → "Customer name is required"
- Item name empty → "Item name is required"
- Quantity not finite or ≤ 0 → "Quantity must be more than 0"
- Price not finite or < 0 → "Price must be 0 or more"
- Phone: no format validation (formats vary); stored trimmed or `null`.
- Amounts/quantities display as plain numbers (`String(...)`), no
  currency symbol or padding.

### CSV export (V2)

Header `date,customer,phone,items,total,paid`; one row per order in
stored order. `items`cell lists each line as `name xQTY @PRICE` joined by
`; `. Same quoting rules as V1 (fields containing comma, quote, CR, or LF
are quoted with inner quotes doubled); header-only file when empty.

## Visual design

Mobile-first, designed at 360px wide, single centred column (max ~480px):

- Warm off-white background, white cards with 16px radius and subtle
  shadow, deep-green primary actions (continuity with V1), ink text with
  muted secondary text.
- Status pills: green for Paid, amber for Unpaid. Summary cards use the
  same accents for the Paid/Unpaid amounts.
- Inputs and buttons at least ~48–52px tall, 17px input text (prevents
  iOS focus zoom), visible focus outlines, labelled controls.
- No horizontal scrolling at 360px; long customer/item text wraps.
- All user-entered text rendered as text content, never HTML (V1 rule
  retained), including the autocomplete suggestions and item rows.

## Known limits (unchanged from V1 unless noted)

- Orders live only on that phone's browser storage; clearing site data or
  losing the phone loses unexported orders. CSV export remains the
  mitigation.
- Typing a new spelling of an existing customer's name creates a separate
  suggestion entry (matching is exact after trim/case-folding).
- The `frontend-design` skill could not be loaded in this environment; if
  it is installed later, its visual guidance should be reconciled with
  this spec before any further redesign.

## Testing

- **Logic tests** (`node --test`): validation errors (above), line/order
  totals, paid/unpaid totals, status filtering + search, customer
  derivation and search (fill phone from most recent non-empty), update
  (preserves createdAt, sets updatedAt), delete, mark-paid toggle,
  malformed-entry dropping, V1 migration, and V2 CSV output.
- **UI verification:** the adapted DOM harness (create with autocomplete
  selection, add/remove item rows with live totals, validation prompts,
  edit pre-fill/save, delete confirm/cancel, filter/search combinations),
  then real-browser checks: the same flows end-to-end, persistence across
  reload over http, real CSV download contents, phone tap-to-call link,
  and 360px layout (no horizontal overflow, ≥48px targets) with
  screenshots — as done for V1.
- Console must be error-free in the real-browser pass.

## Success criteria

- She can create an order for a returning customer by typing part of the
  name, tapping the suggestion, adding items, and saving — without typing
  the phone number again.
- She can tap any order on the list to see its detail, correct it on the
  edit page, mark it paid, or delete it after confirming.
- The list page's Paid/Unpaid amounts always equal the sums of the order
  totals in those states, and the filters/search show exactly the
  matching orders.
- Running cost remains £0; no accounts, server, or external requests.
