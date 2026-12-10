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

  // Rebuilds one stored entry, or returns null if it is malformed.
  // Storage is only ever written by this app, so anything that does not
  // match the shape createOrder produces is corruption, not user data.
  function sanitizeEntry(entry) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    if (typeof entry.id !== "string" || entry.id === "") return null;
    if (typeof entry.details !== "string") return null;
    var details = entry.details.trim();
    if (!details) return null;
    if (typeof entry.createdAt !== "string" || entry.createdAt === "") return null;
    var amount;
    if (entry.amount == null) {
      amount = null;
    } else if (Number.isFinite(entry.amount) && entry.amount >= 0) {
      amount = entry.amount;
    } else {
      return null;
    }
    return { id: entry.id, details: details, amount: amount, paid: Boolean(entry.paid), createdAt: entry.createdAt };
  }

  function loadOrders(storage) {
    try {
      var raw = storage.getItem(STORAGE_KEY);
      if (raw == null) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map(sanitizeEntry).filter(function (e) { return e !== null; });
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
