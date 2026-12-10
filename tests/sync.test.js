const { test } = require("node:test");
const assert = require("node:assert/strict");
const Sync = require("../supabase-sync.js");
const OrderBook = require("../orders.js");

const mk = (id, updatedAt, paid = false) => ({
  id, customerName: "Cust " + id, customerPhone: null,
  items: [{ name: "Item", qty: 1, price: 10 }], paid,
  createdAt: "2026-12-10T09:00:00.000Z", updatedAt
});

test("toRow/fromRow round-trip maps camelCase <-> snake_case", () => {
  const o = OrderBook.createOrder({ customerName: "Asha", customerPhone: "123", items: [{ name: "Candle", qty: 2, price: 5 }], paid: true }, "2026-12-10T09:00:00.000Z", "r1");
  const row = Sync.toRow(o, "owner-1");
  assert.deepEqual(row, {
    id: "r1", customer_name: "Asha", customer_phone: "123",
    items: [{ name: "Candle", qty: 2, price: 5 }], paid: true,
    created_at: "2026-12-10T09:00:00.000Z", updated_at: "2026-12-10T09:00:00.000Z",
    owner_id: "owner-1"
  });
  assert.deepEqual(Sync.fromRow(row), o);
  assert.equal(Sync.fromRow({ ...row, customer_phone: null }).customerPhone, null);
  assert.deepEqual(Sync.fromRow({ ...row, items: null }).items, []);
});

test("mergeOrders: local-only orders are kept and pushed (first-login migration)", () => {
  const local = [mk("a", "2026-12-10T09:00:00.000Z")];
  const res = Sync.mergeOrders(local, [], []);
  assert.deepEqual(res.orders.map(o => o.id), ["a"]);
  assert.deepEqual(res.toPushIds, ["a"]);
});

test("mergeOrders: cloud-only orders are kept, nothing to push", () => {
  const cloud = [mk("a", "2026-12-10T09:00:00.000Z")];
  const res = Sync.mergeOrders([], cloud, []);
  assert.deepEqual(res.orders.map(o => o.id), ["a"]);
  assert.deepEqual(res.toPushIds, []);
});

test("mergeOrders: newer updatedAt wins in both directions", () => {
  const localNewer = mk("a", "2026-12-12T09:00:00.000Z", true);
  const cloudOlder = mk("a", "2026-12-10T09:00:00.000Z", false);
  let res = Sync.mergeOrders([localNewer], [cloudOlder], []);
  assert.equal(res.orders[0].paid, true);
  assert.deepEqual(res.toPushIds, ["a"]);

  const localOlder = mk("a", "2026-12-10T09:00:00.000Z", false);
  const cloudNewer = mk("a", "2026-12-12T09:00:00.000Z", true);
  res = Sync.mergeOrders([localOlder], [cloudNewer], []);
  assert.equal(res.orders[0].paid, true);
  assert.deepEqual(res.toPushIds, []);
});

test("mergeOrders: identical copies push nothing; tombstones exclude both sides", () => {
  const same = mk("a", "2026-12-10T09:00:00.000Z");
  const res = Sync.mergeOrders([same], [{ ...same }], []);
  assert.deepEqual(res.toPushIds, []);

  const gone = Sync.mergeOrders([mk("a", "2026-12-10T09:00:00.000Z")], [mk("a", "2026-12-11T09:00:00.000Z"), mk("b", "2026-12-11T09:00:00.000Z")], ["a"]);
  assert.deepEqual(gone.orders.map(o => o.id), ["b"]);
  assert.deepEqual(gone.toPushIds, []);
});

test("queue: dirty/tombstone marks and clears persist in storage", () => {
  const s = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  const q = Sync.createQueue(s);
  q.markDirty("a"); q.markDirty("a"); q.markDirty("b");
  assert.deepEqual(q.dirty(), ["a", "b"]);
  q.clearDirty("a");
  assert.deepEqual(q.dirty(), ["b"]);
  q.markTombstone("b");
  assert.deepEqual(q.tombstones(), ["b"]);
  assert.deepEqual(q.dirty(), []); // tombstoning also undirties
  q.clearTombstone("b");
  assert.deepEqual(q.tombstones(), []);
  // A fresh queue over the same storage sees the same state.
  q.markDirty("z");
  assert.deepEqual(Sync.createQueue(s).dirty(), ["z"]);
});
