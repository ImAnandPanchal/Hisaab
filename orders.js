(function (global) {
  "use strict";

  var STORAGE_KEY = "wife-orders:v1";

  function createOrder(details, amount, paid, createdAt, id) {
    var trimmed = String(details == null ? "" : details).trim();
    if (!trimmed) {
      throw new Error("Order details are required");
    }
    var amt = amount === undefined ? null : amount;
    if (amt !== null && (!Number.isFinite(amt) || amt < 0)) {
      throw new Error("Amount must be 0 or more");
    }
    return { id: id, details: trimmed, amount: amt, paid: Boolean(paid), createdAt: createdAt };
  }

  function togglePaid(order) {
    return Object.assign({}, order, { paid: !order.paid });
  }

  function loadOrders(storage) {
    try {
      var raw = storage.getItem(STORAGE_KEY);
      if (raw == null) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveOrders(storage, orders) {
    storage.setItem(STORAGE_KEY, JSON.stringify(orders));
  }

  function sortNewestFirst(orders) {
    return orders.slice().sort(function (a, b) {
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
  }

  function unpaidTotal(orders) {
    return orders.reduce(function (sum, o) {
      return sum + (!o.paid && o.amount != null ? o.amount : 0);
    }, 0);
  }

  function csvField(value) {
    var s = String(value);
    if (/[",\n\r]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function toCsv(orders) {
    var lines = ["date,details,amount,paid"];
    orders.forEach(function (o) {
      lines.push([
        csvField(String(o.createdAt).slice(0, 10)),
        csvField(o.details),
        csvField(o.amount == null ? "" : String(o.amount)),
        csvField(o.paid ? "Paid" : "Unpaid")
      ].join(","));
    });
    return lines.join("\n") + "\n";
  }

  var OrderBook = {
    STORAGE_KEY: STORAGE_KEY,
    createOrder: createOrder,
    togglePaid: togglePaid,
    loadOrders: loadOrders,
    saveOrders: saveOrders,
    sortNewestFirst: sortNewestFirst,
    unpaidTotal: unpaidTotal,
    toCsv: toCsv
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = OrderBook;
  }
  global.OrderBook = OrderBook;
})(typeof window !== "undefined" ? window : globalThis);
