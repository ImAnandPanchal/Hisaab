const { test } = require("node:test");
const assert = require("node:assert/strict");
const Sync = require("../supabase-sync.js");
const OrderBook = require("../orders.js");

const mk = (id, updatedAt, paid = false, paymentMethod = null) => ({
  id, customerName: "Cust " + id, customerPhone: null,
  items: [{ name: "Item", qty: 1, price: 10 }], paid, paymentMethod,
  createdAt: "2026-12-10T09:00:00.000Z", updatedAt
});

test("toRow/fromRow round-trip maps camelCase <-> snake_case", () => {
  const o = OrderBook.createOrder({ customerName: "Asha", customerPhone: "123", items: [{ name: "Candle", qty: 2, price: 5 }], paid: true }, "2026-12-10T09:00:00.000Z", "r1");
  const row = Sync.toRow(o, "owner-1");
  assert.deepEqual(row, {
    id: "r1", customer_name: "Asha", customer_phone: "123",
    items: [{ name: "Candle", qty: 2, price: 5 }], paid: true, payment_method: null,
    created_at: "2026-12-10T09:00:00.000Z", updated_at: "2026-12-10T09:00:00.000Z",
    owner_id: "owner-1"
  });
  assert.deepEqual(Sync.fromRow(row), o);
  assert.equal(Sync.fromRow({ ...row, customer_phone: null }).customerPhone, null);
  assert.deepEqual(Sync.fromRow({ ...row, items: null }).items, []);
  // A recorded method round-trips; it is only kept on paid orders.
  const online = OrderBook.createOrder({ customerName: "Asha", customerPhone: "123", items: [{ name: "Candle", qty: 2, price: 5 }], paid: true, paymentMethod: "online" }, "2026-12-10T09:00:00.000Z", "r2");
  assert.equal(Sync.toRow(online, "owner-1").payment_method, "online");
  assert.deepEqual(Sync.fromRow(Sync.toRow(online, "owner-1")), { ...online, id: "r2" });
  assert.equal(Sync.fromRow({ ...Sync.toRow(online, "owner-1"), paid: false }).paymentMethod, null);
  assert.equal(Sync.fromRow({ ...Sync.toRow(online, "owner-1"), payment_method: "card" }).paymentMethod, null);
  assert.equal(Sync.toRow({ ...online, paid: false }, "owner-1").payment_method, null);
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

test("isUuid accepts only UUID-shaped ids (orders.id is a uuid column)", () => {
  assert.equal(Sync.isUuid("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(Sync.isUuid("550E8400-E29B-41D4-A716-446655440000"), true);
  assert.equal(Sync.isUuid("1735689600000-abc123"), false); // old fallback id shape
  assert.equal(Sync.isUuid("a"), false);
  assert.equal(Sync.isUuid(""), false);
  assert.equal(Sync.isUuid(null), false);
  assert.equal(Sync.isUuid(undefined), false);
});

test("remapNonUuidIds rewrites only non-UUID ids and reports the swaps", () => {
  let n = 0;
  const makeId = () => "new-id-" + (++n);
  const good = mk("550e8400-e29b-41d4-a716-446655440000", "2026-12-10T09:00:00.000Z");
  const bad = mk("1735689600000-xyz", "2026-12-10T09:00:00.000Z");
  const res = Sync.remapNonUuidIds([good, bad], makeId);
  assert.equal(res.orders[0], good); // untouched, same object
  assert.equal(res.orders[1].id, "new-id-1");
  assert.equal(res.orders[1].customerName, bad.customerName);
  assert.equal(bad.id, "1735689600000-xyz"); // input not mutated
  assert.deepEqual(res.remapped, [{ from: "1735689600000-xyz", to: "new-id-1" }]);
  // UUID-only input is a no-op.
  const noop = Sync.remapNonUuidIds([good], makeId);
  assert.deepEqual(noop.remapped, []);
  assert.equal(noop.orders[0], good);
});

test("syncErrorDetail surfaces server status/message instead of hiding it", () => {
  assert.equal(
    Sync.syncErrorDetail({ status: 401, message: "permission denied for table orders" }),
    " (401 permission denied for table orders)"
  );
  assert.equal(Sync.syncErrorDetail(new TypeError("Failed to fetch")), " (Failed to fetch)");
  assert.equal(Sync.syncErrorDetail(null), "");
  assert.equal(Sync.syncErrorDetail({}), "");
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
