const { test } = require("node:test");
const assert = require("node:assert/strict");
const OrderBook = require("../orders.js");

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
test("loadOrders drops malformed entries and sanitizes valid ones", () => {
  const s = {data:{}, getItem(k){return this.data[k] ?? null}, setItem(k,v){this.data[k]=v}};
  s.setItem(OrderBook.STORAGE_KEY, JSON.stringify([
    null,
    {},
    [],
    "just a string",
    42,
    {id:"badamt", details:"string amount", amount:"05", paid:false, createdAt:"2026-12-10T09:00:00.000Z"},
    {id:"negamt", details:"negative", amount:-2, paid:false, createdAt:"2026-12-10T09:00:00.000Z"},
    {id:"", details:"no id", amount:1, paid:false, createdAt:"2026-12-10T09:00:00.000Z"},
    {id:"nodate", details:"bad date", amount:1, paid:false, createdAt:12345},
    {id:"blank", details:"   ", amount:1, paid:false, createdAt:"2026-12-10T09:00:00.000Z"},
    {id:"keep1", details:"  candles ", amount:0, paid:0, createdAt:"2026-12-10T09:00:00.000Z"},
    {id:"keep2", details:"no amount", paid:true, createdAt:"2026-12-10T10:00:00.000Z"}
  ]));
  assert.deepEqual(OrderBook.loadOrders(s), [
    {id:"keep1", details:"candles", amount:0, paid:false, createdAt:"2026-12-10T09:00:00.000Z"},
    {id:"keep2", details:"no amount", amount:null, paid:true, createdAt:"2026-12-10T10:00:00.000Z"}
  ]);
});
test("toCsv quotes commas/quotes and handles the empty case", () => {
  assert.equal(OrderBook.toCsv([]), "date,details,amount,paid\n");
  const o = OrderBook.createOrder('candles, "large"', null, false, "2026-12-10T09:00:00.000Z", "c1");
  assert.equal(OrderBook.toCsv([o]), 'date,details,amount,paid\n2026-12-10,"candles, ""large""",,Unpaid\n');
});
