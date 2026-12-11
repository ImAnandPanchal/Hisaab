(function (global) {
  "use strict";

  var STORAGE_KEY = "wife-orders:v2";
  var LEGACY_KEY = "wife-orders:v1";

  // How a paid order was settled: "cash" or "online" (e.g. UPI/card).
  // null when unpaid, and also for paid orders recorded before this field
  // existed — their method is unknown, not invented.
  var PAYMENT_METHODS = ["cash", "online"];

  // Returns "cash"/"online" (lowercased) or null for empty input.
  // Throws for any other non-empty value. Callers that only need to
  // sanitize stored data use storedPaymentMethod() instead.
  function normalizePaymentMethod(value) {
    if (value == null) return null;
    var v = String(value).trim().toLowerCase();
    if (!v) return null;
    if (PAYMENT_METHODS.indexOf(v) === -1) {
      throw new Error("Payment method must be Cash or Online");
    }
    return v;
  }

  function storedPaymentMethod(value) {
    if (value == null) return null;
    var v = String(value).trim().toLowerCase();
    return PAYMENT_METHODS.indexOf(v) !== -1 ? v : null;
  }

  // A method only exists on a paid order; unpaid always clears it.
  function paymentMethodFor(paid, value) {
    return paid ? normalizePaymentMethod(value) : null;
  }

  function paymentMethodLabel(method) {
    if (method === "cash") return "Cash";
    if (method === "online") return "Online";
    return "";
  }

  function normalizeFields(fields) {
    fields = fields || {};
    var customerName = typeof fields.customerName === "string" ? fields.customerName.trim() : "";
    if (!customerName) {
      throw new Error("Customer name is required");
    }
    if (!Array.isArray(fields.items) || fields.items.length === 0) {
      throw new Error("At least one item is required");
    }
    var items = fields.items.map(function (item) {
      item = item || {};
      var name = typeof item.name === "string" ? item.name.trim() : "";
      if (!name) {
        throw new Error("Item name is required");
      }
      if (!Number.isFinite(item.qty) || item.qty <= 0) {
        throw new Error("Quantity must be more than 0");
      }
      if (!Number.isFinite(item.price) || item.price < 0) {
        throw new Error("Price must be 0 or more");
      }
      return { name: name, qty: item.qty, price: item.price };
    });
    var phone = fields.customerPhone == null ? null : String(fields.customerPhone).trim() || null;
    var paid = Boolean(fields.paid);
    return { customerName: customerName, customerPhone: phone, items: items, paid: paid, paymentMethod: paymentMethodFor(paid, fields.paymentMethod) };
  }

  function createOrder(fields, createdAt, id) {
    var n = normalizeFields(fields);
    return {
      id: id,
      customerName: n.customerName,
      customerPhone: n.customerPhone,
      items: n.items,
      paid: n.paid,
      paymentMethod: n.paymentMethod,
      createdAt: createdAt,
      updatedAt: createdAt
    };
  }

  function updateOrder(orders, id, fields, updatedAt) {
    var n = normalizeFields(fields);
    return orders.map(function (o) {
      if (o.id !== id) return o;
      return {
        id: o.id,
        customerName: n.customerName,
        customerPhone: n.customerPhone,
        items: n.items,
        paid: n.paid,
        paymentMethod: n.paymentMethod,
        createdAt: o.createdAt,
        updatedAt: updatedAt
      };
    });
  }

  function deleteOrder(orders, id) {
    return orders.filter(function (o) { return o.id !== id; });
  }

  // Marking paid records how the money arrived (pass "cash"/"online");
  // marking unpaid always clears it. The caller picks the method in the
  // UI — omitting it keeps the old one-click behaviour (method null).
  function togglePaid(order, paymentMethod) {
    if (order.paid) {
      return Object.assign({}, order, { paid: false, paymentMethod: null });
    }
    return Object.assign({}, order, { paid: true, paymentMethod: normalizePaymentMethod(paymentMethod) });
  }

  function lineAmount(item) {
    return item.qty * item.price;
  }

  function orderTotal(order) {
    return (order.items || []).reduce(function (sum, item) { return sum + lineAmount(item); }, 0);
  }

  function paidTotal(orders) {
    return orders.reduce(function (sum, o) { return sum + (o.paid ? orderTotal(o) : 0); }, 0);
  }

  function unpaidTotal(orders) {
    return orders.reduce(function (sum, o) { return sum + (!o.paid ? orderTotal(o) : 0); }, 0);
  }

  // Paid amounts split by how the money arrived, so cash in hand and
  // online receipts can be reconciled separately. Paid orders recorded
  // before paymentMethod existed land in "unknown".
  function totalsByPaymentMethod(orders) {
    var totals = { cash: 0, online: 0, unknown: 0 };
    (orders || []).forEach(function (o) {
      if (!o.paid) return;
      var m = storedPaymentMethod(o.paymentMethod);
      totals[m || "unknown"] += orderTotal(o);
    });
    return totals;
  }

  function sortNewestFirst(orders) {
    return orders.slice().sort(function (a, b) {
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
  }

  function filterOrders(orders, statusFilter, query) {
    var q = String(query == null ? "" : query).trim().toLowerCase();
    var filtered = orders.filter(function (o) {
      if (statusFilter === "paid" && !o.paid) return false;
      if (statusFilter === "unpaid" && o.paid) return false;
      if (!q) return true;
      if (String(o.customerName || "").toLowerCase().indexOf(q) !== -1) return true;
      return (o.items || []).some(function (item) {
        return String(item.name || "").toLowerCase().indexOf(q) !== -1;
      });
    });
    return sortNewestFirst(filtered);
  }

  // Newest-saved first: an edited older order's corrected name/phone
  // should win over a newer-created but untouched order.
  function sortByLastSaved(orders) {
    return orders.slice().sort(function (a, b) {
      return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""));
    });
  }

  function listCustomers(orders) {
    var byKey = {};
    sortByLastSaved(orders).forEach(function (o) {
      var name = String(o.customerName || "").trim();
      if (!name) return;
      var key = name.toLowerCase();
      var phone = o.customerPhone ? String(o.customerPhone).trim() || null : null;
      if (!byKey[key]) {
        byKey[key] = { name: name, phone: phone };
      } else if (byKey[key].phone == null && phone) {
        byKey[key].phone = phone;
      }
    });
    return Object.keys(byKey).map(function (k) { return byKey[k]; }).sort(function (a, b) {
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
  }

  function searchCustomers(orders, query) {
    var q = String(query == null ? "" : query).trim().toLowerCase();
    return listCustomers(orders).filter(function (c) {
      return !q || c.name.toLowerCase().indexOf(q) !== -1;
    });
  }

  // Rebuilds one stored entry, or returns null if it is malformed.
  // Handles both V2 entries and legacy V1 entries (migrated on load).
  function sanitizeEntry(entry) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    if (typeof entry.id !== "string" || entry.id === "") return null;
    if (typeof entry.createdAt !== "string" || entry.createdAt === "") return null;

    if (Array.isArray(entry.items)) {
      if (typeof entry.customerName !== "string" || !entry.customerName.trim()) return null;
      var phone;
      if (entry.customerPhone == null) {
        phone = null;
      } else if (typeof entry.customerPhone === "string") {
        phone = entry.customerPhone.trim() || null;
      } else {
        return null;
      }
      if (entry.items.length === 0) return null;
      var items = [];
      for (var i = 0; i < entry.items.length; i++) {
        var item = entry.items[i];
        if (!item || typeof item !== "object" || Array.isArray(item)) return null;
        if (typeof item.name !== "string" || !item.name.trim()) return null;
        if (!Number.isFinite(item.qty) || item.qty <= 0) return null;
        if (!Number.isFinite(item.price) || item.price < 0) return null;
        items.push({ name: item.name.trim(), qty: item.qty, price: item.price });
      }
      return {
        id: entry.id,
        customerName: entry.customerName.trim(),
        customerPhone: phone,
        items: items,
        paid: Boolean(entry.paid),
        paymentMethod: Boolean(entry.paid) ? storedPaymentMethod(entry.paymentMethod) : null,
        createdAt: entry.createdAt,
        updatedAt: typeof entry.updatedAt === "string" && entry.updatedAt ? entry.updatedAt : entry.createdAt
      };
    }

    // Legacy V1 shape: {id, details, amount, paid, createdAt}
    if (typeof entry.details !== "string" || !entry.details.trim()) return null;
    var legacyName = entry.details.trim();
    var legacyPrice = Number.isFinite(entry.amount) && entry.amount >= 0 ? entry.amount : 0;
    return {
      id: entry.id,
      customerName: legacyName,
      customerPhone: null,
      items: [{ name: legacyName, qty: 1, price: legacyPrice }],
      paid: Boolean(entry.paid),
      paymentMethod: null,
      createdAt: entry.createdAt,
      updatedAt: entry.createdAt
    };
  }

  function loadOrders(storage) {
    try {
      var raw = storage.getItem(STORAGE_KEY);
      if (raw == null) raw = storage.getItem(LEGACY_KEY);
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

  function csvField(value) {
    var s = String(value);
    if (/[",\n\r]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  // Same display normalization the screens use, so exported totals match.
  function plainNumber(n) {
    return String(Number(n.toFixed(10)));
  }

  function toCsv(orders) {
    var lines = ["date,customer,phone,items,total,paid,payment_method"];
    orders.forEach(function (o) {
      var itemsText = (o.items || []).map(function (item) {
        return item.name + " x" + String(item.qty) + " @" + String(item.price);
      }).join("; ");
      lines.push([
        csvField(String(o.createdAt).slice(0, 10)),
        csvField(o.customerName),
        csvField(o.customerPhone || ""),
        csvField(itemsText),
        csvField(plainNumber(orderTotal(o))),
        csvField(o.paid ? "Paid" : "Unpaid"),
        csvField(o.paid ? paymentMethodLabel(storedPaymentMethod(o.paymentMethod)) : "")
      ].join(","));
    });
    return lines.join("\n") + "\n";
  }

  var OrderBook = {
    STORAGE_KEY: STORAGE_KEY,
    LEGACY_KEY: LEGACY_KEY,
    PAYMENT_METHODS: PAYMENT_METHODS.slice(),
    normalizePaymentMethod: normalizePaymentMethod,
    paymentMethodLabel: paymentMethodLabel,
    createOrder: createOrder,
    updateOrder: updateOrder,
    deleteOrder: deleteOrder,
    togglePaid: togglePaid,
    lineAmount: lineAmount,
    orderTotal: orderTotal,
    paidTotal: paidTotal,
    unpaidTotal: unpaidTotal,
    totalsByPaymentMethod: totalsByPaymentMethod,
    sortNewestFirst: sortNewestFirst,
    filterOrders: filterOrders,
    listCustomers: listCustomers,
    searchCustomers: searchCustomers,
    loadOrders: loadOrders,
    saveOrders: saveOrders,
    toCsv: toCsv
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = OrderBook;
  }
  global.OrderBook = OrderBook;
})(typeof window !== "undefined" ? window : globalThis);
