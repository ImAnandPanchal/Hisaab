(function (global) {
  "use strict";

  // Hisaab sync helpers: row mapping, local/cloud merge, and the
  // dirty/tombstone queues that make offline edits safe.
  // Pure functions (storage passed in) so they are unit-testable in Node.

  var DIRTY_KEY = "hisaab:dirty:v1";
  var TOMBSTONE_KEY = "hisaab:deleted:v1";

  // Only "cash"/"online" on a paid order survive the trip; anything else
  // (unpaid, legacy null, unexpected value) becomes null rather than
  // failing the whole upsert against the column check constraint.
  function storedPaymentMethod(paid, value) {
    if (!paid || value == null) return null;
    var v = String(value).trim().toLowerCase();
    return v === "cash" || v === "online" ? v : null;
  }

  function toRow(order, ownerId) {
    return {
      id: order.id,
      customer_name: order.customerName,
      customer_phone: order.customerPhone || null,
      items: order.items || [],
      paid: Boolean(order.paid),
      payment_method: storedPaymentMethod(order.paid, order.paymentMethod),
      created_at: order.createdAt,
      updated_at: order.updatedAt,
      owner_id: ownerId
    };
  }

  function fromRow(row) {
    return {
      id: row.id,
      customerName: row.customer_name,
      customerPhone: row.customer_phone || null,
      items: Array.isArray(row.items) ? row.items : [],
      paid: Boolean(row.paid),
      paymentMethod: storedPaymentMethod(row.paid, row.payment_method),
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  // orders.id is a uuid column in Postgres. Ids minted by the old
  // non-randomUUID fallback ("<ts>-<rand>") can never be inserted, and one
  // such order would fail every sync forever (the push queue stops at the
  // first failure). Detect/remap them before pushing.
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function isUuid(id) {
    return typeof id === "string" && UUID_RE.test(id);
  }

  // Returns orders with any non-UUID id replaced by makeId(); uuid orders
  // pass through untouched (same object). Input array/objects not mutated.
  function remapNonUuidIds(list, makeId) {
    var remapped = [];
    var orders = (list || []).map(function (o) {
      if (!o || isUuid(o.id)) return o;
      var to = makeId();
      remapped.push({ from: o.id, to: to });
      return Object.assign({}, o, { id: to });
    });
    return { orders: orders, remapped: remapped };
  }

  // Short parenthetical describing why a sync attempt failed, for display
  // in the account card. Server rejections carry .status + .message (see
  // toError in supabase-client.js); network failures are TypeErrors from
  // fetch with no status. Never hide either behind a generic message:
  // "couldn't reach the cloud" is wrong (and undebuggable) when the cloud
  // actually answered with e.g. 401 permission denied.
  function syncErrorDetail(err) {
    if (!err) return "";
    if (err.status) return " (" + err.status + (err.message ? " " + err.message : "") + ")";
    if (err.message) return " (" + err.message + ")";
    return "";
  }

  function sameOrder(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  // Merge local and cloud orders by id. Newer updatedAt wins; tombstoned
  // ids are excluded entirely. Returns orders that exist (or changed)
  // only locally as toPushIds, so the caller can upload them.
  function mergeOrders(localOrders, cloudOrders, tombstoneIds) {
    var tomb = {};
    (tombstoneIds || []).forEach(function (id) { tomb[id] = true; });

    var byId = {};
    (cloudOrders || []).forEach(function (o) {
      if (o && o.id && !tomb[o.id]) byId[o.id] = o;
    });

    var toPushIds = [];
    (localOrders || []).forEach(function (o) {
      if (!o || !o.id || tomb[o.id]) return;
      var cloud = byId[o.id];
      if (!cloud) {
        byId[o.id] = o;
        toPushIds.push(o.id);
      } else if (String(o.updatedAt) >= String(cloud.updatedAt)) {
        byId[o.id] = o;
        if (!sameOrder(o, cloud)) toPushIds.push(o.id);
      }
      // else: cloud copy is newer — keep it, nothing to push.
    });

    return {
      orders: Object.keys(byId).map(function (k) { return byId[k]; }),
      toPushIds: toPushIds
    };
  }

  function loadList(storage, key) {
    try {
      var v = JSON.parse(storage.getItem(key) || "[]");
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  }

  function saveList(storage, key, list) {
    try { storage.setItem(key, JSON.stringify(list)); } catch (e) { /* storage full/blocked: sync retries next time */ }
  }

  function without(list, id) {
    return list.filter(function (x) { return x !== id; });
  }

  function createQueue(storage) {
    return {
      dirty: function () { return loadList(storage, DIRTY_KEY); },
      tombstones: function () { return loadList(storage, TOMBSTONE_KEY); },
      markDirty: function (id) {
        var d = loadList(storage, DIRTY_KEY);
        if (d.indexOf(id) === -1) {
          d.push(id);
          saveList(storage, DIRTY_KEY, d);
        }
      },
      markTombstone: function (id) {
        var t = loadList(storage, TOMBSTONE_KEY);
        if (t.indexOf(id) === -1) {
          t.push(id);
          saveList(storage, TOMBSTONE_KEY, t);
        }
        saveList(storage, DIRTY_KEY, without(loadList(storage, DIRTY_KEY), id));
      },
      clearDirty: function (id) {
        saveList(storage, DIRTY_KEY, without(loadList(storage, DIRTY_KEY), id));
      },
      clearTombstone: function (id) {
        saveList(storage, TOMBSTONE_KEY, without(loadList(storage, TOMBSTONE_KEY), id));
      }
    };
  }

  var HisaabSync = {
    toRow: toRow,
    fromRow: fromRow,
    isUuid: isUuid,
    remapNonUuidIds: remapNonUuidIds,
    syncErrorDetail: syncErrorDetail,
    mergeOrders: mergeOrders,
    createQueue: createQueue,
    DIRTY_KEY: DIRTY_KEY,
    TOMBSTONE_KEY: TOMBSTONE_KEY
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = HisaabSync;
  }
  global.HisaabSync = HisaabSync;
})(typeof window !== "undefined" ? window : globalThis);
