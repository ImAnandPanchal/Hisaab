# Wife's Order Book V2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the order book as a proper multi-screen phone app — list with Paid/Unpaid filters and totals, create/edit form with customer autocomplete and quantity × price line items, and a detail page with edit/delete.

**Architecture:** Same £0 static single page, now an SPA with three switchable views (list, detail, reused create/edit form) in `index.html`; `orders.js` remains the pure tested logic layer extended to V2 data with V1 migration; `app.js` wires views/forms; `styles.css` is a full mobile-first redesign. No server, no routing, no dependencies.

**Tech Stack:** Plain HTML/CSS/vanilla JavaScript, `localStorage` (`wife-orders:v2`, legacy `wife-orders:v1` read-only fallback), Node built-in test runner, throwaway DOM harness + real-Chromium checks for UI verification.

**Spec:** `docs/superpowers/specs/2026-12-10-wife-orders-v2-design.md`

## Global Constraints

- Running cost £0; no external network calls from app files; no accounts/server.
- One phone only; orders stored locally; CSV export remains the backup.
- Customer name required, phone optional; line items are qty × price with auto-calculated amounts; amounts displayed as plain numbers via `String(...)`.
- Validation messages exactly: "Customer name is required", "At least one item is required", "Item name is required", "Quantity must be more than 0", "Price must be 0 or more".
- Customer matching for autocomplete: trim + case-insensitive grouping; suggestion phone is the most recent non-empty phone for that customer; at most 8 suggestions shown.
- Delete only from the detail page, only after inline confirmation.
- All user-entered text rendered via `textContent`/text nodes, never `innerHTML` with order data.

## Review Focus

- Returning customer typed with different case/whitespace → grouped as the same customer in suggestions, with the newest casing and most recent non-empty phone. (Task 1 tests.)
- Editing an order's items/status → list totals, filters, and detail page reflect the edit; `createdAt` preserved, `updatedAt` advances. (Task 1 tests, Task 3 harness.)
- Removing item rows down to one, and saving with blank/invalid rows → one row always remains; invalid rows produce the exact prompt and save nothing. (Task 3 harness.)
- Legacy V1 orders present at upgrade → migrate to V2 with totals preserved and appear in list/detail/CSV correctly. (Task 1 tests, Task 4 browser check with seeded legacy storage.)
- Delete cancel leaves the order untouched; delete confirm removes only that order and returns to the list. (Task 1 test, Task 3 harness.)

## File Structure

- Modify: `orders.js` — V2 logic: normalized create/update validation, totals, filtering, customer derivation/search, sanitize + V1 migration, V2 CSV. Browser global `OrderBook` / Node exports as before.
- Modify: `tests/orders.test.js` — V2 test suite replacing V1 tests.
- Modify: `index.html` — three SPA views (list, detail, form) with the ids pinned in Task 2.
- Modify: `styles.css` — full mobile-first redesign (cards, summary cards, chips, pills, item rows, autocomplete dropdown, sticky form footer).
- Modify: `app.js` — view routing/state, list rendering with filters/search/summaries, detail rendering, create/edit form with dynamic item rows and customer autocomplete, delete confirmation, export.
- Modify: `README.md` — V2 features, edit/delete now available, V2 CSV columns, unchanged deployment/home-screen/backup guidance.

---

### Task 1: V2 order logic (`orders.js` + tests)

**Files:**
- Modify: `orders.js` (rewrite)
- Modify: `tests/orders.test.js` (rewrite)

**Interfaces:**
- Consumes: nothing (replaces the V1 API; no V1 callers remain after Task 3).
- Produces (browser global `OrderBook` / Node exports):
  - `STORAGE_KEY` = `"wife-orders:v2"`, `LEGACY_KEY` = `"wife-orders:v1"`
  - `createOrder(fields, createdAt, id)` where `fields = {customerName, customerPhone, items, paid}` → `{id, customerName, customerPhone, items, paid, createdAt, updatedAt}`; `customerName`/`items[].name` trimmed copies; `customerPhone` trimmed string or `null` when empty/null/undefined; `items` copied as `{name, qty, price}`; `updatedAt = createdAt`. Throws the Global Constraints messages: customer name not a non-empty string → "Customer name is required"; items not a non-empty array → "At least one item is required"; any item name empty → "Item name is required"; qty not finite or ≤ 0 → "Quantity must be more than 0"; price not finite or < 0 → "Price must be 0 or more".
  - `updateOrder(orders, id, fields, updatedAt)` → new array; matching order replaced with normalized fields + given `updatedAt`, `createdAt` preserved; validates exactly like `createOrder`; no match → new array with unchanged contents.
  - `deleteOrder(orders, id)` → new array without that id.
  - `togglePaid(order)` → copy with `paid` flipped; `updatedAt` unchanged.
  - `lineAmount(item)` → `item.qty * item.price`; `orderTotal(order)` → sum of line amounts.
  - `paidTotal(orders)`, `unpaidTotal(orders)` → sums of `orderTotal` by status.
  - `sortNewestFirst(orders)` → stable copy sorted by `createdAt` descending (as V1).
  - `filterOrders(orders, statusFilter, query)` → newest-first filtered copy; `statusFilter` other than `"paid"`/`"unpaid"` means all; `query` trimmed lower-case substring matched against `customerName` and each item `name` (empty query matches all).
  - `listCustomers(orders)` → `[{name, phone}]` grouped by trimmed lower-cased name over newest-first orders: display name from the newest order for that customer, `phone` = first non-empty phone encountered newest-first or `null`; result sorted alphabetically by lower-cased name.
  - `searchCustomers(orders, query)` → `listCustomers` filtered by case-insensitive substring of trimmed query (empty query returns all).
  - `loadOrders(storage)` → reads `STORAGE_KEY`, falling back to `LEGACY_KEY` only when the V2 value is `null`; `[]` for missing/invalid/non-array JSON. Each entry sanitized: V2 entries (valid `items` array) require non-empty string `id`, non-empty string `customerName` (stored trimmed), phone string/null (trimmed, empty→`null`; other types drop the entry), ≥1 items each `{name non-empty string, qty finite >0, price finite ≥0}` (any bad item drops the entry), non-empty string `createdAt`, `updatedAt` = entry's non-empty string `updatedAt` else `createdAt`, `paid` Boolean. Legacy entries (no valid items array) require non-empty string `id`, `details`, `createdAt` and migrate to `{customerName: details.trim(), customerPhone: null, items: [{name: details.trim(), qty: 1, price: <amount if finite ≥0 else 0>}], paid: Boolean, updatedAt: createdAt}`. Other entries dropped.
  - `saveOrders(storage, orders)` → writes V2 key only.
  - `toCsv(orders)` → header `date,customer,phone,items,total,paid\n`; rows in given order: date = first 10 chars of `createdAt`, customer, phone or empty, items joined `"; "` as `name + " x" + qty + " @" + price` (numbers via `String`), `String(orderTotal)`, `Paid`/`Unpaid`; same field-quoting as V1; header-only when empty.

- [ ] **Step 1: Write the failing V2 tests**

Replace `tests/orders.test.js` contents with `node:test` + `node:assert/strict` tests (fake storage as in V1, fixed timestamps/ids) covering, with these exact expectations:

```js
test("createOrder normalizes customer, phone and items", () => {
  const o = OrderBook.createOrder({customerName:"  Asha ", customerPhone:"  ", items:[{name:" Candle ", qty:2, price:10}], paid:true}, "2026-12-10T09:00:00.000Z", "a1");
  assert.deepEqual(o, {id:"a1", customerName:"Asha", customerPhone:null, items:[{name:"Candle", qty:2, price:10}], paid:true, createdAt:"2026-12-10T09:00:00.000Z", updatedAt:"2026-12-10T09:00:00.000Z"});
});
test("createOrder rejects bad customer/items with exact messages", () => {
  const t = "2026-12-10T09:00:00.000Z";
  assert.throws(() => OrderBook.createOrder({customerName:" ", customerPhone:null, items:[{name:"x",qty:1,price:1}], paid:false}, t, "e1"), /Customer name is required/);
  assert.throws(() => OrderBook.createOrder({customerName:"A", customerPhone:null, items:[], paid:false}, t, "e2"), /At least one item is required/);
  assert.throws(() => OrderBook.createOrder({customerName:"A", customerPhone:null, items:[{name:" ",qty:1,price:1}], paid:false}, t, "e3"), /Item name is required/);
  assert.throws(() => OrderBook.createOrder({customerName:"A", customerPhone:null, items:[{name:"x",qty:0,price:1}], paid:false}, t, "e4"), /Quantity must be more than 0/);
  assert.throws(() => OrderBook.createOrder({customerName:"A", customerPhone:null, items:[{name:"x",qty:1,price:-1}], paid:false}, t, "e5"), /Price must be 0 or more/);
  assert.throws(() => OrderBook.createOrder({customerName:"A", customerPhone:null, items:[{name:"x",qty:NaN,price:1}], paid:false}, t, "e6"), /Quantity must be more than 0/);
});
test("line/order totals and paid/unpaid totals", () => {
  assert.equal(OrderBook.lineAmount({name:"x",qty:2,price:10}), 20);
  const mk = (id, paid, items) => OrderBook.createOrder({customerName:"C", customerPhone:null, items, paid}, "2026-12-10T09:00:00.000Z", id);
  const a = mk("t1", false, [{name:"x",qty:2,price:10},{name:"y",qty:1.5,price:0}]); // 20
  const b = mk("t2", true, [{name:"z",qty:1,price:5}]); // 5
  assert.equal(OrderBook.orderTotal(a), 20);
  assert.equal(OrderBook.unpaidTotal([a,b]), 20);
  assert.equal(OrderBook.paidTotal([a,b]), 5);
});
test("updateOrder preserves createdAt, sets updatedAt; deleteOrder removes one", () => {
  const o = OrderBook.createOrder({customerName:"A", customerPhone:null, items:[{name:"x",qty:1,price:1}], paid:false}, "2026-12-10T09:00:00.000Z", "u1");
  const updated = OrderBook.updateOrder([o], "u1", {customerName:"B", customerPhone:"123", items:[{name:"y",qty:3,price:2}], paid:true}, "2026-12-11T09:00:00.000Z");
  assert.deepEqual(updated[0], {id:"u1", customerName:"B", customerPhone:"123", items:[{name:"y",qty:3,price:2}], paid:true, createdAt:"2026-12-10T09:00:00.000Z", updatedAt:"2026-12-11T09:00:00.000Z"});
  assert.equal(OrderBook.updateOrder([o], "missing", {customerName:"B", customerPhone:null, items:[{name:"y",qty:1,price:1}], paid:false}, "2026-12-11T09:00:00.000Z").length, 1);
  assert.deepEqual(OrderBook.deleteOrder([o], "u1"), []);
  assert.equal(OrderBook.togglePaid(o).paid, true);
  assert.equal(OrderBook.togglePaid(o).updatedAt, o.updatedAt);
});
test("filterOrders combines status and customer/item search, newest first", () => {
  const t0 = "2026-12-10T09:00:00.000Z", t1 = "2026-12-11T09:00:00.000Z", t2 = "2026-12-12T09:00:00.000Z";
  const a = OrderBook.createOrder({customerName:"Asha", customerPhone:null, items:[{name:"Candle",qty:1,price:10}], paid:false}, t0, "f1");
  const b = OrderBook.createOrder({customerName:"Ravi", customerPhone:null, items:[{name:"Soap",qty:1,price:5}], paid:true}, t1, "f2");
  const c = OrderBook.createOrder({customerName:"asha", customerPhone:null, items:[{name:"Mug",qty:1,price:7}], paid:false}, t2, "f3");
  const ids = (list) => list.map(o => o.id);
  assert.deepEqual(ids(OrderBook.filterOrders([a,b,c], "all", "")), ["f3","f2","f1"]);
  assert.deepEqual(ids(OrderBook.filterOrders([a,b,c], "unpaid", "")), ["f3","f1"]);
  assert.deepEqual(ids(OrderBook.filterOrders([a,b,c], "all", "ASH")), ["f3","f1"]);
  assert.deepEqual(ids(OrderBook.filterOrders([a,b,c], "all", "soap")), ["f2"]);
  assert.deepEqual(ids(OrderBook.filterOrders([a,b,c], "paid", "asha")), []);
});
test("listCustomers groups case-insensitively, newest casing + most recent phone; search filters", () => {
  const old = OrderBook.createOrder({customerName:"asha", customerPhone:"111", items:[{name:"x",qty:1,price:1}], paid:false}, "2026-12-10T09:00:00.000Z", "c1");
  const mid = OrderBook.createOrder({customerName:"Ravi", customerPhone:null, items:[{name:"x",qty:1,price:1}], paid:false}, "2026-12-11T09:00:00.000Z", "c2");
  const newer = OrderBook.createOrder({customerName:"Asha", customerPhone:null, items:[{name:"x",qty:1,price:1}], paid:false}, "2026-12-12T09:00:00.000Z", "c3");
  assert.deepEqual(OrderBook.listCustomers([old,mid,newer]), [{name:"Asha", phone:"111"}, {name:"Ravi", phone:null}]);
  assert.deepEqual(OrderBook.searchCustomers([old,mid,newer], "as"), [{name:"Asha", phone:"111"}]);
  assert.deepEqual(OrderBook.searchCustomers([old,mid,newer], ""), OrderBook.listCustomers([old,mid,newer]));
});
test("loadOrders sanitizes V2 entries, migrates V1 entries, V2 key wins over legacy", () => {
  const s = {data:{}, getItem(k){return this.data[k] ?? null}, setItem(k,v){this.data[k]=v}};
  s.setItem(OrderBook.LEGACY_KEY, JSON.stringify([
    {id:"v1a", details:"  old order ", amount:25, paid:true, createdAt:"2026-12-01T09:00:00.000Z"},
    {id:"v1b", details:"no amount order", amount:null, paid:false, createdAt:"2026-12-02T09:00:00.000Z"},
    null, {id:"", details:"x", amount:1, paid:false, createdAt:"2026-12-01T09:00:00.000Z"}
  ]));
  assert.deepEqual(OrderBook.loadOrders(s), [
    {id:"v1a", customerName:"old order", customerPhone:null, items:[{name:"old order", qty:1, price:25}], paid:true, createdAt:"2026-12-01T09:00:00.000Z", updatedAt:"2026-12-01T09:00:00.000Z"},
    {id:"v1b", customerName:"no amount order", customerPhone:null, items:[{name:"no amount order", qty:1, price:0}], paid:false, createdAt:"2026-12-02T09:00:00.000Z", updatedAt:"2026-12-02T09:00:00.000Z"}
  ]);
  s.setItem(OrderBook.STORAGE_KEY, JSON.stringify([
    {id:"v2a", customerName:" New ", customerPhone:" 999 ", items:[{name:" Mug ",qty:2,price:3}], paid:false, createdAt:"2026-12-05T09:00:00.000Z"},
    {id:"bad", customerName:"X", customerPhone:null, items:[{name:"y",qty:0,price:1}], paid:false, createdAt:"2026-12-05T09:00:00.000Z"}
  ]));
  assert.deepEqual(OrderBook.loadOrders(s), [
    {id:"v2a", customerName:"New", customerPhone:"999", items:[{name:"Mug",qty:2,price:3}], paid:false, createdAt:"2026-12-05T09:00:00.000Z", updatedAt:"2026-12-05T09:00:00.000Z"}
  ]);
  OrderBook.saveOrders(s, []);
  assert.equal(s.data[OrderBook.STORAGE_KEY], "[]");
});
test("toCsv V2 format, quoting, and header-only empty case", () => {
  assert.equal(OrderBook.toCsv([]), "date,customer,phone,items,total,paid\n");
  const o = OrderBook.createOrder({customerName:'Asha, "A"', customerPhone:null, items:[{name:"Candle",qty:2,price:10},{name:"Soap",qty:1,price:5.5}], paid:false}, "2026-12-10T09:00:00.000Z", "csv1");
  assert.equal(OrderBook.toCsv([o]), 'date,customer,phone,items,total,paid\n2026-12-10,"Asha, ""A""",,"Candle x2 @10; Soap x1 @5.5",25.5,Unpaid\n');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/orders.test.js`
Expected: FAIL (V1 API has no `createOrder(fields,...)` V2 shape / missing functions).

- [ ] **Step 3: Implement V2 `orders.js`**

Rewrite `orders.js` as an IIFE exposing exactly the Interfaces above (browser global + Node exports), reusing V1's storage try/catch, stable sort, and CSV quoting. Internal helpers: `normalizeFields(fields)` shared by create/update (does all validation/normalization and throws the exact messages), `sanitizeEntry(entry)` with the V2/legacy branches above. Keep comments concise.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/orders.test.js`
Expected: PASS (all tests).

- [ ] **Step 5: Commit**

```bash
git add orders.js tests/orders.test.js
git commit -m "feat: v2 order logic with customers, line items and migration"
```

---

### Task 2: Page structure and visual redesign (`index.html`, `styles.css`)

**Files:**
- Modify: `index.html` (rewrite)
- Modify: `styles.css` (rewrite)

**Interfaces:**
- Consumes: nothing (static markup/styles only; `app.js` arrives in Task 3).
- Produces three view sections with exactly these ids — list: `view-list`, `new-order-btn`, `paid-total`, `unpaid-total`, `paid-count`, `unpaid-count`, `filter-all`, `filter-paid`, `filter-unpaid`, `list-search`, `order-list`, `list-empty`, `export-btn`; detail: `view-detail`, `detail-back`, `detail-customer`, `detail-phone`, `detail-status`, `detail-toggle-btn`, `detail-meta`, `detail-items`, `detail-total`, `detail-edit-btn`, `detail-delete-btn`, `delete-confirm-row`, `delete-confirm-btn`, `delete-cancel-btn`; form: `view-form`, `form-back`, `form-title`, `order-form`, `customer-name`, `customer-suggestions`, `customer-phone`, `items-list`, `add-item-btn`, `order-total`, `already-paid`, `form-error`, `form-submit`. Loads `styles.css`, then `orders.js`, then `app.js` at end of body.

- [ ] **Step 1: Rewrite `index.html`**

Mobile viewport meta; `<main class="container">` containing the three `<section>` views (detail/form initially `hidden`). List view: header row "Orders" + `#new-order-btn` ("New Order"); summary cards containing `#paid-total`/`#paid-count` and `#unpaid-total`/`#unpaid-count`; filter chip row buttons `#filter-all` ("All"), `#filter-paid` ("Paid"), `#filter-unpaid` ("Unpaid") each with `data-filter="all|paid|unpaid"`; `#list-search` text input labelled "Search orders"; `#order-list` `<ul>`; `#list-empty` paragraph; `#export-btn` "Export Backup". Detail view: `#detail-back` "← Orders"; `#detail-customer` heading; `#detail-phone` container; `#detail-status` pill span; `#detail-meta` paragraph; `#detail-items` list; `#detail-total`; `#detail-toggle-btn`; `#detail-edit-btn` "Edit"; `#detail-delete-btn` "Delete"; `#delete-confirm-row` (hidden) containing text "Delete this order?" plus `#delete-confirm-btn` "Delete" and `#delete-cancel-btn` "Cancel". Form view: `#form-back` "← Back"; `#form-title`; `<form id="order-form" novalidate>` containing labelled `#customer-name` (text, `autocomplete="off"`), `#customer-suggestions` container, labelled `#customer-phone` (`type="tel" inputmode="tel"`), `#items-list` container, `#add-item-btn` "Add item", labelled `#already-paid` checkbox "Already paid?", `#form-error` (`role="alert" aria-live="polite"`), `#order-total`, `#form-submit`. No external URLs.

- [ ] **Step 2: Rewrite `styles.css` as the V2 design system**

Mobile-first single column, `.container` max-width 480px centred, warm off-white page background, white cards (16px radius, subtle shadow/border), deep-green primary (`#166b45`-range), amber unpaid / green paid accents, danger red for delete. Inputs/buttons min-height 52px, 17px input font, `box-sizing: border-box`. Classes for: header row, summary cards grid (2 columns), filter chips (selected state filled), search input, order cards (full-width tap targets), status pills (`.status.paid`/`.status.unpaid`), detail item rows, item form rows (name input flex-grow; qty/price narrow fixed widths; line-total right-aligned; remove button), autocomplete dropdown (absolute under the name field wrapper, card shadow, suggestion buttons left-aligned), sticky form footer (total + submit bar, `position: sticky; bottom: 0` with surface background), delete-confirm row. No horizontal scrolling at 360px; visible `:focus-visible` outlines.

- [ ] **Step 3: Static verification**

Run: `node --check orders.js` (unchanged logic still parses); spot-check ids per view in `index.html` (PowerShell: `Select-String -Path index.html -Pattern 'id="(view-list|new-order-btn|paid-total|filter-all|list-search|export-btn|view-detail|detail-items|detail-delete-btn|view-form|order-form|customer-name|customer-suggestions|items-list|add-item-btn|form-submit)"'`); the Task 3 harness asserts the complete Task 2 id list. Also confirm no `http://`/`https://` in `index.html`/`styles.css`.
Expected: all spot-checked ids present (full list asserted in Task 3); no external URLs.

- [ ] **Step 4: Commit**

```bash
git add index.html styles.css
git commit -m "feat: v2 page structure and mobile redesign styles"
```

---

### Task 3: SPA wiring (`app.js`)

**Files:**
- Modify: `app.js` (rewrite)

**Interfaces:**
- Consumes: all `OrderBook` functions from Task 1; all DOM ids from Task 2.
- Produces: behavior — state `orders`, `selectedId`, `editingId` (null = create), `currentFilter` (`"all"` initially), `listQuery`; functions `showView(name)`, `renderList()`, `renderDetail(order)`, `openCreate()`, `openEdit(order)`, `buildItemRow(item)`, `refreshFormTotal()`, `renderSuggestions()`, `saveOrders()` helper (persist + re-render current view), `displayNumber(n)` = `String(Number(n.toFixed(10)))`.
- Item rows are DOM built in `buildItemRow`: a `div.item-row` with properties `nameInput`, `qtyInput`, `priceInput`, `lineTotalEl`, `removeBtn` assigned directly on the element; name input `type="text" placeholder="Item name"`, qty/price `type="text" inputmode="decimal"` placeholders "Qty"/"Price"; every input fires `refreshFormTotal` on `input`. Remove button click: if it is the only row, clear its three inputs; otherwise remove the row; then `refreshFormTotal()`.

- [ ] **Step 1: Write the wiring**

Implement `app.js` (IIFE, `"use strict"`, cached `getElementById` refs, `textContent`-only rendering) exactly to these behaviors:

- **Init:** `orders = OrderBook.loadOrders(window.localStorage)`; `renderList()`; `showView("list")`.
- **`showView`:** set `hidden` on the three sections so only the named one shows; scroll to top.
- **`renderList`:** `#paid-total`/`#unpaid-total` = `displayNumber(OrderBook.paidTotal(orders))` / `unpaidTotal(...)`; counts = orders with `paid` true/false; chips get `selected` class + `aria-pressed` from `currentFilter`; cards from `OrderBook.filterOrders(orders, currentFilter, listQuery)`: each card is a `<button type="button" class="order-card">` (textContent-built spans: customer name, status pill text/class, meta line = `[phone + " · "] + date10`, items summary = first item `` `${name} x${qty}` `` plus `` ` +${n-1} more` `` when >1, total `displayNumber(OrderBook.orderTotal(o))`), click → `openDetail(o.id)`. `#list-empty`: hidden when cards exist; text "No orders yet. Tap New Order to create one." when `orders.length===0`, else "No orders match this filter."
- **Detail:** `openDetail(id)` sets `selectedId`, hides the delete-confirm row, renders: customer name; phone — if `phone.replace(/[^0-9+]/g,"")` is non-empty, an `<a>` with that `tel:` href and the original phone as text, else plain text (empty container when no phone); status pill text/class; toggle button text "Mark Paid"/"Mark Unpaid"; `#detail-meta` = `Created <date10>` plus ` · Edited <date10>` when `updatedAt` differs; item rows (name, `xQTY @ PRICE` meta, line amount); `#detail-total`. Toggle button → `orders` updated via `OrderBook.togglePaid` replacement by id, save, re-render detail. Edit → `openEdit(order)`. Delete → show confirm row; Cancel → hide it; Confirm → `orders = OrderBook.deleteOrder(orders, id)`, save, `renderList()`, `showView("list")`.
- **Form open:** `openCreate()` — `editingId=null`, title "New Order", submit "Create Order", clear name/phone/error/suggestions, uncheck paid, `items-list` gets one blank `buildItemRow()`; `openEdit(order)` — `editingId=order.id`, title "Edit Order", submit "Save Changes", prefill name/phone/paid and one `buildItemRow(item)` per item. Both `refreshFormTotal()` and `showView("form")`.
- **Autocomplete:** `suggestionsOpen` flag; name input `focus` → open + `renderSuggestions()`; `input` → open + render; `blur` → close. `renderSuggestions()` fills `#customer-suggestions` with at most 8 buttons from `OrderBook.searchCustomers(orders, nameInput.value)`, button text = name plus ` · phone` when present; each button `pointerdown` → `preventDefault()`, set name input to the suggestion name, phone input to `suggestion.phone || ""`, close suggestions. Container `hidden` when closed or no matches.
- **`refreshFormTotal()`:** per row, line = `(Number(qty)||0) * (Number(price)||0)` shown via `displayNumber` in `lineTotalEl` (blank qty/price parse as 0); `#order-total` = "Total: " + `displayNumber(sum)`.
- **Submit:** gather `{customerName: nameInput.value, customerPhone: phoneInput.value, items: rows.map(r => ({name: r.nameInput.value, qty: Number(r.qtyInput.value), price: Number(r.priceInput.value)})), paid: paidCheckbox.checked}` (blank qty → `Number("")` = 0 → validation prompt; blank price → 0). Try: create mode → `const saved = OrderBook.createOrder(fields, nowISO, generateId()); orders = OrderBook.sortNewestFirst([saved].concat(orders));` edit mode → `orders = OrderBook.updateOrder(orders, editingId, fields, nowISO); const saved = find by id;` Catch → `#form-error` = error message, return. Success → clear error, save, `renderList()`, `openDetail(saved.id)`. Generate ids as in V1 (`crypto.randomUUID` fallback).
- **Events:** new-order → `openCreate()`; form-back → if editing, `openDetail(selectedId)` else `showView("list")` (clear suggestions); detail-back → `renderList()` + `showView("list")`; add-item → append blank row + refresh; chips → set `currentFilter` from `data-filter`, `renderList()`; list-search `input` → `listQuery = value`, `renderList()`; export → Blob of `"\uFEFF" + OrderBook.toCsv(OrderBook.sortNewestFirst(orders))` downloaded as `orders-backup.csv`, revoke deferred 60s via `setTimeout` (V1 fix retained).

- [ ] **Step 2: Adapt the throwaway DOM harness and run it**

Update `.superpowers/sdd/2026-12-10-wife-orders/verify-ui.js` (workspace scratch, not committed) for the V2 ids/flows: register all Task 2 ids as fake elements (item rows read via `itemsList.children` and their assigned `nameInput`/`qtyInput`/`priceInput` properties; suggestion buttons via `pointerdown` dispatch), then assert: initial empty list + zero totals; create flow with two items (qty×price live total), autocomplete picking a previous customer fills phone; validation prompts save nothing (blank customer, bad qty via text "abc"); filter chips Paid/Unpaid and list search results; detail rendering incl. literal HTML in customer/item text and `tel:` href digits-only; toggle paid from detail; edit pre-fill, change qty, save → totals updated; delete cancel keeps order, delete confirm removes it; persistence across a fresh page over same storage; export Blob text starts with BOM/header and contains the V2 row.
Expected: all harness checks PASS.

- [ ] **Step 3: Run logic suite**

Run: `node --test tests/orders.test.js`
Expected: PASS (Task 1 suite still green).

- [ ] **Step 4: Commit**

```bash
git add app.js
git commit -m "feat: spa views with customer autocomplete, line items, filters and detail/edit"
```

---

### Task 4: README update and real-browser verification

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: Tasks 1–3 complete.
- Produces: accurate V2 docs; verification evidence. No app code changes.

- [ ] **Step 1: Rewrite `README.md` sections**

Describe the four screens (list with Paid/Unpaid summary cards + filters + search, detail, create/edit form), customer autocomplete (name typed once, suggested later with phone fill; phone optional), line items qty × price with automatic totals, edit and delete-with-confirmation now available, backup/export with V2 CSV columns (`date,customer,phone,items,total,paid`), V1 orders migrate automatically, and retain V1's home-screen steps, backup habit, known limits (local-only storage, clearing site data loses unexported orders, `file://` may not save — serve over http or the free host, and a differently-spelled customer name creates a separate suggestion entry), deployment (GitHub Pages from `main` root / Cloudflare Pages direct upload, £0, no build step), and `node --test tests/orders.test.js` for tests. Note in the limits that the `frontend-design` skill was unavailable in this environment and the redesign follows the spec's stated design principles.

- [ ] **Step 2: Verify zero-cost claim and full suite**

Run: `Select-String -Path index.html,orders.js,app.js,styles.css -Pattern 'https?://'` → Expected: no matches.
Run: `node --test tests/orders.test.js` → Expected: PASS (all tests).

- [ ] **Step 3: Real-browser verification**

Serve the folder over http (throwaway `serve.mjs` in the workspace on a spare port). In Chromium: seed a second known customer by creating a first order; reload and create again typing part of that customer's name, pick the suggestion and confirm phone auto-fills; add two item rows (check line totals + order total), remove one row, save; open the order from the list (detail: tel link present, items/total correct); mark paid (list Paid/Unpaid amounts update); filter Paid/Unpaid and search by customer and by item name; edit quantity and save (detail + totals updated); delete-cancel (order remains), delete-confirm (order gone); seed legacy V1 storage (`wife-orders:v1` with one old-shape order, clear V2 key), reload, confirm it appears migrated with its amount as total; Export Backup and read the downloaded CSV (V2 header, quoted fields); persistence across reload over http; zero console errors; 360px iframe measurement (scrollWidth ≤ clientWidth, controls ≥48px) and desktop + 360px screenshots.
Expected: every flow behaves as specified; screenshots show the intended design with no overflow.

- [ ] **Step 4: Commit**

```bash
git add README.md
git commit -m "docs: update README for v2 customers, line items and pages"
```
