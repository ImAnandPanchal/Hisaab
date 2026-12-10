const { test } = require("node:test");
const assert = require("node:assert/strict");
const OrderBook = require("../orders.js");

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
test("toCsv totals avoid float artefacts matching on-screen totals", () => {
  const a = OrderBook.createOrder({customerName:"A", customerPhone:null, items:[{name:"x",qty:3,price:2.3}], paid:false}, "2026-12-10T09:00:00.000Z", "csvf1");
  const b = OrderBook.createOrder({customerName:"B", customerPhone:null, items:[{name:"y",qty:3,price:0.1}], paid:true}, "2026-12-10T09:00:00.000Z", "csvf2");
  assert.equal(OrderBook.toCsv([a,b]), "date,customer,phone,items,total,paid\n2026-12-10,A,,x x3 @2.3,6.9,Unpaid\n2026-12-10,B,,y x3 @0.1,0.3,Paid\n");
});
test("listCustomers recency follows last save (updatedAt), not creation", () => {
  const older = OrderBook.createOrder({customerName:"asha", customerPhone:"111", items:[{name:"x",qty:1,price:1}], paid:false}, "2026-12-10T09:00:00.000Z", "r1");
  const newer = OrderBook.createOrder({customerName:"Asha", customerPhone:"222", items:[{name:"x",qty:1,price:1}], paid:false}, "2026-12-11T09:00:00.000Z", "r2");
  const editedOlder = OrderBook.updateOrder([older, newer], "r1", {customerName:"ASHA", customerPhone:"999", items:[{name:"x",qty:1,price:1}], paid:false}, "2026-12-12T09:00:00.000Z")[0];
  assert.deepEqual(OrderBook.listCustomers([editedOlder, newer]), [{name:"ASHA", phone:"999"}]);
});
test("toCsv V2 format, quoting, and header-only empty case", () => {
  assert.equal(OrderBook.toCsv([]), "date,customer,phone,items,total,paid\n");
  const o = OrderBook.createOrder({customerName:'Asha, "A"', customerPhone:null, items:[{name:"Candle",qty:2,price:10},{name:"Soap",qty:1,price:5.5}], paid:false}, "2026-12-10T09:00:00.000Z", "csv1");
  assert.equal(OrderBook.toCsv([o]), 'date,customer,phone,items,total,paid\n2026-12-10,"Asha, ""A""",,Candle x2 @10; Soap x1 @5.5,25.5,Unpaid\n');
});
