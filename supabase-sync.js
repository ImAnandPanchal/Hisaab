(function (global) {
  "use strict";

  // Hisaab sync helpers: row mapping, local/cloud merge, and the
  // dirty/tombstone queues that make offline edits safe.
  // Pure functions (storage passed in) so they are unit-testable in Node.

  var DIRTY_KEY = "hisaab:dirty:v1";
  var TOMBSTONE_KEY = "hisaab:deleted:v1";

  function toRow(order, ownerId) {
    return {
      id: order.id,
      customer_name: order.customerName,
      customer_phone: order.customerPhone || null,
      items: order.items || [],
      paid: Boolean(order.paid),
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
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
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
