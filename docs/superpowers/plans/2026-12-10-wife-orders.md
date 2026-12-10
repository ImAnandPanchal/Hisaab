# Wife's Order Book Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A free, phone-only web page where one person can create free-text orders and mark them paid, with data kept on her phone.

**Architecture:** Static page with no build step and no external dependencies. Pure order logic lives in `orders.js` (usable in browser and under Node's built-in test runner); `app.js` only wires the DOM to that logic; `index.html`/`styles.css` provide a mobile-first, big-tap-target layout. Orders persist in `localStorage`.

**Tech Stack:** Plain HTML/CSS/vanilla JavaScript, `localStorage`, Node built-in test runner (`node --test`) for logic tests. No packages to install.

**Spec:** `docs/superpowers/specs/2026-12-10-wife-orders-design.md`

## Global Constraints

- Running cost is £0: free static hosting only, no database, no paid dependency, no external network calls from the app files.
- One phone only; no cross-device sync, accounts, login, or admin panel.
- Only two order actions: create an order, and mark paid/unpaid. No edit, delete, payment gateway, notifications, or sharing.
- Free-text orders only; no product catalogue or fixed prices.
- Amounts are plain numbers as entered (no currency symbol/formatting); amount is optional and must be ≥ 0 if entered.
- Order details are required (non-empty after trimming) and rendered as plain text, never HTML.
- With no orders, CSV export still produces a header-only file.

## Review Focus

- Empty or whitespace-only details → no order is created and she sees a plain-English prompt. (Task 1 tests, Task 2 manual check.)
- Amount empty / 0 / negative / non-numeric → empty becomes `null`, 0 is allowed, negative or non-finite is rejected with a prompt. (Task 1 tests.)
- Corrupted or non-array JSON in `localStorage` → app starts with an empty list instead of crashing; next save overwrites it. (Task 1 test.)
- Details containing HTML, commas, quotes, or newlines → shown as literal text on screen; correctly quoted in CSV. (Task 1 CSV test, Task 2 manual check.)
- Toggling paid twice returns the order to its original state and total; orders with equal timestamps keep creation order under the newest-first sort. (Task 1 tests.)

## File Structure

- Create: `orders.js` — pure order/storage/CSV logic, exposed as browser global `OrderBook` and as Node `module.exports`.
- Create: `app.js` — DOM wiring and rendering only; consumes `OrderBook`.
- Create: `index.html` — page structure with fixed element ids (below).
- Create: `styles.css` — mobile-first layout, large tap targets, no horizontal scrolling.
- Create: `tests/orders.test.js` — `node --test` tests for `orders.js` using an in-memory fake storage.
- Create: `README.md` — home-screen install steps, backup habit, known limits, free deployment steps.

---

### Task 1: Order logic (`orders.js`)

**Files:**
- Create: `orders.js`
- Test: `tests/orders.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces (browser global `OrderBook` / Node exports, same object):
  - `STORAGE_KEY` = `"wife-orders:v1"`
  - `createOrder(details, amount, paid, createdAt, id)` → `{id, details, amount, paid, createdAt}` with `details` trimmed; throws `Error("Order details are required")` if trimmed details empty; throws `Error("Amount must be 0 or more")` if `amount` is non-null and (not finite or < 0); `amount` kept as given (`null` allowed).
  - `togglePaid(order)` → new object with `paid` flipped; input object not mutated.
  - `loadOrders(storage)` → array from `storage.getItem(STORAGE_KEY)`; returns `[]` for `null`, invalid JSON, or non-array JSON.
  - `saveOrders(storage, orders)` → writes `JSON.stringify(orders)` under `STORAGE_KEY`.
  - `sortNewestFirst(orders)` → new array sorted by `createdAt` descending, stable for equal timestamps.
  - `unpaidTotal(orders)` → sum of `amount` over orders where `paid` is false and `amount` is not `null`.
  - `toCsv(orders)` → string starting `date,details,amount,paid\n`; one row per order in the order given, `date` = first 10 chars of `createdAt`, `amount` empty when `null` else the number as-is, `paid` = `Paid` or `Unpaid`; any field containing `,`, `"`, `\n`, or `\r` is wrapped in double quotes with inner quotes doubled.

- [ ] **Step 1: Write the failing tests**

In `tests/orders.test.js`, using `node:test` + `node:assert/strict`, a fake storage object (`{data:{}, getItem(k){return this.data[k] ?? null}, setItem(k,v){this.data[k]=v}}`), and fixed timestamps/ids, cover:

```js
test("createOrder trims details and keeps a paid flag", () => {
  const o = OrderBook.createOrder("  2x candles ", 12.5, true, "2026-12-10T09:00:00.000Z", "a1");
  assert.deepEqual(o, {id:"a1", details:"2x candles", amount:12.5, paid:true, createdAt:"2026-12-10T09:00:00.000Z"});
});
test("createOrder rejects empty details and negative amounts", () => {
  assert.throws(() => OrderBook.createOrder("   ", null, false, "2026-12-10T09:00:00.000Z", "a2"), /Order details are required/);
  assert.throws(() => OrderBook.createOrder("x", -1, false, "2026-12-10T09:00:00.000Z", "a3"), /Amount must be 0 or more/);
});
test("togglePaid flips without mutating and twice restores", () => {
  const o = OrderBook.createOrder("x", 5, false, "2026-12-10T09:00:00.000Z", "a4");
  const p = OrderBook.togglePaid(o);
  assert.equal(o.paid, false); assert.equal(p.paid, true);
  assert.equal(OrderBook.togglePaid(p).paid, false);
});
test("loadOrders tolerates missing and corrupted storage", () => {
  const s = {data:{}, getItem(k){return this.data[k] ?? null}, setItem(k,v){this.data[k]=v}};
  assert.deepEqual(OrderBook.loadOrders(s), []);
  s.setItem(OrderBook.STORAGE_KEY, "{not json"); assert.deepEqual(OrderBook.loadOrders(s), []);
  s.setItem(OrderBook.STORAGE_KEY, "{}"); assert.deepEqual(OrderBook.loadOrders(s), []);
});
test("save/load round-trips; unpaidTotal and sortNewestFirst behave", () => {
  const s = {data:{}, getItem(k){return this.data[k] ?? null}, setItem(k,v){this.data[k]=v}};
  const a = OrderBook.createOrder("first", 10, false, "2026-12-10T09:00:00.000Z", "b1");
  const b = OrderBook.createOrder("second", null, false, "2026-12-10T09:00:00.000Z", "b2");
  const c = OrderBook.createOrder("third", 5, true, "2026-12-11T09:00:00.000Z", "b3");
  OrderBook.saveOrders(s, [a,b,c]);
  assert.deepEqual(OrderBook.loadOrders(s), [a,b,c]);
  assert.equal(OrderBook.unpaidTotal([a,b,c]), 10);
  assert.deepEqual(OrderBook.sortNewestFirst([a,b,c]).map(o=>o.id), ["b3","b1","b2"]);
});
test("toCsv quotes commas/quotes and handles the empty case", () => {
  assert.equal(OrderBook.toCsv([]), "date,details,amount,paid\n");
  const o = OrderBook.createOrder('candles, "large"', null, false, "2026-12-10T09:00:00.000Z", "c1");
  assert.equal(OrderBook.toCsv([o]), 'date,details,amount,paid\n2026-12-10,"candles, ""large""",,Unpaid\n');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/orders.test.js`
Expected: FAIL (cannot find `../orders.js`).

- [ ] **Step 3: Implement `orders.js`**

Implement exactly the Interfaces above: an IIFE assigning the API object to `window.OrderBook` in browsers and `module.exports` under Node. `loadOrders` catches JSON parse errors and returns `[]`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/orders.test.js`
Expected: PASS (all tests).

- [ ] **Step 5: Commit**

```bash
git add orders.js tests/orders.test.js
git commit -m "feat: add order logic with storage, totals and CSV export"
```

---

### Task 2: Page UI and wiring (`index.html`, `styles.css`, `app.js`)

**Files:**
- Create: `index.html`
- Create: `styles.css`
- Create: `app.js`

**Interfaces:**
- Consumes: all `OrderBook` functions from Task 1.
- Produces: page with element ids `order-form`, `details`, `amount`, `already-paid`, `unpaid-total`, `order-list`, `empty-state`, `export-btn`; loads `styles.css`, then `orders.js`, then `app.js` (deferred or end-of-body, in that order).

- [ ] **Step 1: Create `index.html`**

Mobile viewport meta; heading "My Orders"; form containing a labelled text input `#details`, a labelled `type="number" inputmode="decimal" min="0"` `#amount`, a checkbox `#already-paid` labelled "Already paid?", and a submit button "Create Order"; an `#unpaid-total` line; a `#order-list` `<ul>`; an `#empty-state` paragraph "No orders yet."; an `#export-btn` button "Export Backup". No external URLs anywhere.

- [ ] **Step 2: Create `styles.css`**

Mobile-first single column, max-width ~480px centred; form controls and buttons at least 48px tall with large font; list rows stack details/amount/date above a full-width paid-toggle button; paid orders visually muted with a "Paid" label, unpaid with "Unpaid"; no horizontal scrolling at 360px width.

- [ ] **Step 3: Create `app.js`**

On load: `orders = OrderBook.loadOrders(localStorage)`, then render. Rendering builds DOM with `textContent` only (never `innerHTML` with order data): each row shows details, amount (blank if `null`, else the plain number via `String(amount)` with no currency symbol or padding), date (first 10 chars of `createdAt`), status label, and a button "Mark Paid"/"Mark Unpaid" carrying the order id. On form submit: parse amount (empty → `null`, else `Number(...)`), call `createOrder(details, amount, checkbox.checked, new Date().toISOString(), <generated id>)`; on error show the error message in a plain-English line and add nothing; on success prepend via `sortNewestFirst`, `saveOrders`, re-render, clear the form. Id generation: `crypto.randomUUID()` if available, else `Date.now()` + random suffix. Toggle button: replace the order with `OrderBook.togglePaid(order)`, save, re-render. `#unpaid-total` text: `Unpaid total: <n>` using `unpaidTotal`. Export button: create a Blob from `OrderBook.toCsv(orders)`, download as `orders-backup.csv`.

- [ ] **Step 4: Manual verification**

Serve the folder (`npx serve .` or any static server) and check at a ~360px-wide viewport:
- Empty details submit → prompt shown, no order added.
- Create one unpaid order with amount and one paid order without amount; list is newest-first; unpaid total equals only the unpaid amount.
- Toggle paid → unpaid, and back; total updates each time; reload page → orders persist.
- Type `<b>not bold</b>` as details → shown literally, not bold.
- Export Backup → downloads a CSV with the expected rows; include one order whose details contain a comma and confirm it arrives as a single quoted field.
- No horizontal scrolling; all buttons easy to tap one-handed.

- [ ] **Step 5: Commit**

```bash
git add index.html styles.css app.js
git commit -m "feat: add phone order page with create and mark-paid"
```

---

### Task 3: README and free deployment

**Files:**
- Create: `README.md`

**Interfaces:**
- Consumes: the finished static folder from Tasks 1–2.
- Produces: setup instructions a non-technical user can follow; no app code changes.

- [ ] **Step 1: Write `README.md`**

Cover, briefly: what the app does (create order, mark paid — nothing else); how to put it on her home screen (open the hosted link in Chrome on Android / Safari on iPhone → "Add to Home screen"); the backup habit (tap Export Backup occasionally and save the file); known limits (orders live on that phone only, clearing browser data loses un-exported orders, mistyped orders cannot be edited); and deployment to a free static host with no build step — GitHub Pages (push this repo to GitHub, enable Pages from the root of `main`) or Cloudflare Pages (upload the folder) — picking whichever account she already has, expecting £0 cost.

- [ ] **Step 2: Verify zero-cost/no-dependency claim**

Run: `grep -rn "https\?://" index.html orders.js app.js styles.css` (PowerShell equivalent: `Select-String -Path *.html,*.js,*.css -Pattern 'https?://'`)
Expected: no matches — the app makes no external network calls.

Run: `node --test tests/orders.test.js`
Expected: PASS (logic tests still green after Tasks 2–3).

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: add home-screen, backup and free deployment instructions"
```
