(function () {
  "use strict";

  function el(id) { return document.getElementById(id); }

  var viewList = el("view-list"), viewDetail = el("view-detail"), viewForm = el("view-form"), viewLogin = el("view-login");
  var loginForm = el("login-form"), loginEmail = el("login-email"), loginPassword = el("login-password"), loginError = el("login-error"), loginSubmit = el("login-submit");
  var accountEmail = el("account-email"), accountStatus = el("account-status"), syncBtn = el("sync-btn"), signoutBtn = el("signout-btn");
  var newOrderBtn = el("new-order-btn");
  var paidTotalEl = el("paid-total"), unpaidTotalEl = el("unpaid-total");
  var paidCountEl = el("paid-count"), unpaidCountEl = el("unpaid-count"), paidBreakdownEl = el("paid-breakdown");
  var chipAllCount = el("chip-all-count"), chipPaidCount = el("chip-paid-count"), chipUnpaidCount = el("chip-unpaid-count");
  var listSearch = el("list-search"), orderList = el("order-list"), listEmpty = el("list-empty"), listEmptyText = el("list-empty-text"), showMoreBtn = el("show-more-btn");
  var searchClear = el("search-clear"), todayLine = el("today-line");
  var collectBar = el("collect-bar"), collectText = el("collect-text"), resultCount = el("result-count");
  var exportBtn = el("export-btn");

  var detailBack = el("detail-back"), detailCustomer = el("detail-customer"), detailPhone = el("detail-phone"), detailAvatar = el("detail-avatar");
  var detailStatus = el("detail-status"), detailToggleBtn = el("detail-toggle-btn"), detailMeta = el("detail-meta");
  var detailPaymentRow = el("detail-payment-row"), detailPaymentCash = el("detail-payment-cash"), detailPaymentOnline = el("detail-payment-online"), detailPaymentCancel = el("detail-payment-cancel"), detailPaymentMethod = el("detail-payment-method");
  var detailItems = el("detail-items"), detailTotal = el("detail-total");
  var detailEditBtn = el("detail-edit-btn"), detailDeleteBtn = el("detail-delete-btn");
  var deleteConfirmRow = el("delete-confirm-row"), deleteConfirmBtn = el("delete-confirm-btn"), deleteCancelBtn = el("delete-cancel-btn");

  var formBack = el("form-back"), formTitle = el("form-title"), form = el("order-form");
  var nameInput = el("customer-name"), suggestionsEl = el("customer-suggestions"), phoneInput = el("customer-phone");
  var itemsList = el("items-list"), addItemBtn = el("add-item-btn");
  var paidCheckbox = el("already-paid"), errorLine = el("form-error"), orderTotalEl = el("order-total"), submitBtn = el("form-submit");
  var paymentMethodRow = el("payment-method-row"), paymentMethodCash = el("payment-method-cash"), paymentMethodOnline = el("payment-method-online");

  var orders = OrderBook.loadOrders(window.localStorage);

  // Cloud backend (Supabase). Null in local-only mode (no config yet):
  // the app then behaves exactly as before, storing orders on this phone.
  var backend = null;
  if (window.HisaabBackend) {
    var cfg = window.HISAAB_CONFIG || {};
    try {
      var override = JSON.parse(window.localStorage.getItem("hisaab:config:v1") || "null");
      if (override && override.url && override.anonKey) cfg = override;
    } catch (e) { /* fall back to file config */ }
    if (cfg.url && cfg.anonKey) {
      try { backend = window.HisaabBackend.create(cfg, window.localStorage); } catch (e) { backend = null; }
    }
  }
  var syncQueue = window.HisaabSync ? window.HisaabSync.createQueue(window.localStorage) : null;

  // One-time repair for orders minted by the old fallback id generator
  // (non-UUID ids can never enter the cloud table). Remapped orders are
  // re-queued under their new id; non-UUID tombstones are dropped because
  // such an order can never exist in the cloud, and a delete for it would
  // otherwise 400 and block the whole push queue forever.
  if (backend && syncQueue && window.HisaabSync) {
    var remappedIds = window.HisaabSync.remapNonUuidIds(orders, generateId);
    if (remappedIds.remapped.length) {
      orders = remappedIds.orders;
      remappedIds.remapped.forEach(function (r) {
        syncQueue.clearDirty(r.from);
        syncQueue.markDirty(r.to);
      });
      OrderBook.saveOrders(window.localStorage, orders);
    }
    syncQueue.tombstones().forEach(function (id) {
      if (!window.HisaabSync.isUuid(id)) syncQueue.clearTombstone(id);
    });
  }
  var lastSyncedText = "";
  var selectedId = null;
  var editingId = null;
  var currentFilter = "all";
  var listQuery = "";
  // Render cap: showing every order at once makes a 1,000-order page
  // scroll at a few fps. Show the first page, load more on demand.
  var LIST_PAGE_SIZE = 50;
  var listLimit = LIST_PAGE_SIZE;
  var suggestionsOpen = false;
  // Id of the list card whose Cash/Online chooser is open, and the payment
  // method picked in the create/edit form (null = none picked yet).
  var payChoiceId = null;
  var formPaymentMethod = null;

  function displayNumber(n) {
    return String(Number(n.toFixed(10)));
  }

  function rupee(n) {
    return "₹" + displayNumber(n);
  }

  function countText(n) {
    return n === 1 ? "1 order" : n + " orders";
  }

  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 10);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }

  function initialOf(name) {
    var t = String(name || "").trim();
    return t ? t.charAt(0).toUpperCase() : "?";
  }

  // "Cash" / "Online" for a paid order with a recorded method, else "".
  function paymentLabel(order) {
    return order.paid ? OrderBook.paymentMethodLabel(order.paymentMethod) : "";
  }

  function statusText(order) {
    if (!order.paid) return "Unpaid";
    var label = paymentLabel(order);
    return label ? "Paid · " + label : "Paid";
  }

  // Mark (or re-mark) an order paid with the chosen method. Works both
  // for unpaid -> paid and for recording a method on an older paid order.
  function markPaidWithMethod(order, method) {
    var updated = Object.assign({}, order, {
      paid: true,
      paymentMethod: OrderBook.normalizePaymentMethod(method)
    });
    updated.updatedAt = new Date().toISOString();
    orders = orders.map(function (current) {
      return current.id === order.id ? updated : current;
    });
    persist();
    queueOrder(updated);
    return updated;
  }

  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      try {
        return window.crypto.randomUUID();
      } catch (e) {
        // fall through to the getRandomValues fallback below
      }
    }
    // randomUUID is missing in some webviews / non-secure contexts. Mint a
    // v4 UUID by hand anyway: orders.id is a uuid column, so the previous
    // "<ts>-<rand>" fallback ids could never sync (permanent 400).
    if (window.crypto && typeof window.crypto.getRandomValues === "function") {
      var b = new Uint8Array(16);
      window.crypto.getRandomValues(b);
      b[6] = (b[6] & 0x0f) | 0x40; // version 4
      b[8] = (b[8] & 0x3f) | 0x80; // variant 10xxxxxx
      var hex = "";
      for (var i = 0; i < b.length; i++) {
        hex += ("0" + b[i].toString(16)).slice(-2);
        if (i === 3 || i === 5 || i === 7 || i === 9) hex += "-";
      }
      return hex;
    }
    return String(Date.now()) + "-" + Math.random().toString(36).slice(2);
  }

  function findOrder(id) {
    for (var i = 0; i < orders.length; i++) {
      if (orders[i].id === id) return orders[i];
    }
    return null;
  }

  function persist() {
    OrderBook.saveOrders(window.localStorage, orders);
  }

  function showView(name) {
    viewList.hidden = name !== "list";
    viewDetail.hidden = name !== "detail";
    viewForm.hidden = name !== "form";
    if (viewLogin) viewLogin.hidden = name !== "login";
    window.scrollTo(0, 0);
  }

  /* ---------- Cloud sync ---------- */
  // Local storage stays the instant/offline source of truth. Every change is
  // also queued and pushed to Supabase when signed in; on sign-in/load the
  // cloud copy is merged in by updatedAt (see supabase-sync.js).

  function renderAccount(message) {
    if (!accountEmail) return;
    if (!backend) {
      accountEmail.textContent = "Local mode — orders saved only on this phone.";
      if (syncBtn) syncBtn.hidden = true;
      if (signoutBtn) signoutBtn.hidden = true;
      if (accountStatus) accountStatus.textContent = message || "";
      return;
    }
    var session = backend.getSession();
    if (session && session.user) {
      accountEmail.textContent = "Signed in as " + session.user.email;
      if (syncBtn) syncBtn.hidden = false;
      if (signoutBtn) signoutBtn.hidden = false;
      if (accountStatus) {
        accountStatus.textContent = message ||
          (lastSyncedText ? "Last synced " + lastSyncedText : "Synced with the cloud");
      }
    } else {
      accountEmail.textContent = "Not signed in.";
      if (syncBtn) syncBtn.hidden = true;
      if (signoutBtn) signoutBtn.hidden = true;
      if (accountStatus) accountStatus.textContent = message || "";
    }
  }

  // Show the real reason a sync failed (HTTP status + server message, or
  // the network error). Hiding it behind "couldn't reach the cloud" made
  // server-side rejections (e.g. 401 permission denied) look like a phone
  // network problem and impossible to diagnose from the phone.
  function syncFailed(e, context) {
    if (window.console && console.error) console.error("[hisaab sync]", e);
    var detail = window.HisaabSync ? window.HisaabSync.syncErrorDetail(e) : "";
    renderAccount(context + detail);
  }

  function pushPending() {
    if (!backend || !syncQueue || !backend.getSession()) return Promise.resolve(false);
    var session = backend.getSession();
    var ownerId = session.user && session.user.id;

    function stepTombstones(tombs) {
      if (!tombs.length) return stepDirty(syncQueue.dirty());
      var id = tombs[0];
      return backend.deleteOrder(id).then(function () {
        syncQueue.clearTombstone(id);
        return stepTombstones(tombs.slice(1));
      });
    }

    function stepDirty(dirty) {
      if (!dirty.length) {
        lastSyncedText = new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
        renderAccount();
        return Promise.resolve(true);
      }
      var id = dirty[0];
      var order = findOrder(id);
      if (!order) {
        syncQueue.clearDirty(id);
        return stepDirty(dirty.slice(1));
      }
      return backend.upsertOrder(window.HisaabSync.toRow(order, ownerId)).then(function () {
        syncQueue.clearDirty(id);
        return stepDirty(dirty.slice(1));
      });
    }

    return stepTombstones(syncQueue.tombstones()).then(function () { return true; }, function (e) {
      syncFailed(e, "Sync failed — changes are saved on this phone and will retry.");
      return false;
    });
  }

  function pullAndMerge() {
    if (!backend || !backend.getSession() || !window.HisaabSync) return Promise.resolve(false);
    return pushPending().then(function () {
      return backend.fetchOrders();
    }).then(function (rows) {
      var cloud = rows.map(window.HisaabSync.fromRow);
      var merged = window.HisaabSync.mergeOrders(orders, cloud, syncQueue.tombstones());
      orders = OrderBook.sortNewestFirst(merged.orders);
      merged.toPushIds.forEach(function (id) { syncQueue.markDirty(id); });
      persist();
      renderList();
      renderAccount();
      return pushPending();
    }).then(function () { return true; }, function (e) {
      syncFailed(e, "Sync failed — showing orders on this phone.");
      return false;
    });
  }

  function queueOrder(order) {
    if (syncQueue && order) syncQueue.markDirty(order.id);
    pushPending();
  }

  function queueDelete(id) {
    if (syncQueue && id) syncQueue.markTombstone(id);
    pushPending();
  }

  /* ---------- List view ---------- */

  var chips = [
    { element: el("filter-all"), filter: "all" },
    { element: el("filter-paid"), filter: "paid" },
    { element: el("filter-unpaid"), filter: "unpaid" }
  ];

  function renderList() {
    var paidCount = 0, unpaidCount = 0;
    orders.forEach(function (o) { if (o.paid) paidCount++; else unpaidCount++; });
    var paidSum = OrderBook.paidTotal(orders);
    var unpaidSum = OrderBook.unpaidTotal(orders);
    paidTotalEl.textContent = rupee(paidSum);
    unpaidTotalEl.textContent = rupee(unpaidSum);
    var grandTotal = paidSum + unpaidSum;
    var collectedPct = grandTotal > 0 ? Math.round((paidSum / grandTotal) * 100) : 0;
    if (collectBar) collectBar.style.width = collectedPct + "%";
    if (collectText) {
      collectText.textContent = orders.length === 0
        ? "No orders yet"
        : collectedPct + "% collected · " + rupee(grandTotal) + " total";
    }
    paidCountEl.textContent = countText(paidCount);
    unpaidCountEl.textContent = countText(unpaidCount);
    if (paidBreakdownEl) {
      var byMethod = OrderBook.totalsByPaymentMethod(orders);
      var breakdownParts = [];
      if (byMethod.cash > 0) breakdownParts.push("Cash " + rupee(byMethod.cash));
      if (byMethod.online > 0) breakdownParts.push("Online " + rupee(byMethod.online));
      if (byMethod.unknown > 0) breakdownParts.push("Method not recorded " + rupee(byMethod.unknown));
      paidBreakdownEl.textContent = breakdownParts.join(" · ");
      paidBreakdownEl.hidden = breakdownParts.length === 0;
    }
    chipAllCount.textContent = "(" + orders.length + ")";
    chipPaidCount.textContent = "(" + paidCount + ")";
    chipUnpaidCount.textContent = "(" + unpaidCount + ")";

    chips.forEach(function (chip) {
      var selected = chip.filter === currentFilter;
      chip.element.className = "chip" + (selected ? " selected" : "");
      chip.element.setAttribute("aria-pressed", String(selected));
    });

    listSearch.value = listQuery;
    if (searchClear) searchClear.hidden = !listQuery;
    clearOrderList();
    var matching = OrderBook.filterOrders(orders, currentFilter, listQuery);
    var visible = matching.slice(0, listLimit);
    if (resultCount) {
      resultCount.textContent = matching.length === 0
        ? ""
        : "Showing " + visible.length + " of " + matching.length;
    }
    var remaining = matching.length - visible.length;
    showMoreBtn.hidden = remaining <= 0;
    if (remaining > 0) {
      showMoreBtn.textContent = "Show More (" + remaining + " remaining)";
    }
    visible.forEach(function (o) {
      var li = document.createElement("li");
      var card = document.createElement("div");
      card.className = "order-card " + (o.paid ? "paid-card" : "unpaid-card");
      var main = document.createElement("button");
      main.type = "button";
      main.className = "card-main";

      var top = document.createElement("span");
      top.className = "card-top";
      var idBlock = document.createElement("span");
      idBlock.className = "card-id-block";
      var avatar = document.createElement("span");
      avatar.className = "avatar";
      avatar.setAttribute("aria-hidden", "true");
      avatar.textContent = initialOf(o.customerName);
      var texts = document.createElement("span");
      texts.className = "card-texts";
      var customer = document.createElement("span");
      customer.className = "card-customer";
      customer.textContent = o.customerName;
      texts.appendChild(customer);
      idBlock.appendChild(avatar);
      idBlock.appendChild(texts);
      var total = document.createElement("span");
      total.className = "card-total";
      total.textContent = rupee(OrderBook.orderTotal(o));
      top.appendChild(idBlock);
      top.appendChild(total);
      main.appendChild(top);

      var meta = document.createElement("span");
      meta.className = "card-meta";
      meta.appendChild(document.createTextNode(
        (o.customerPhone ? o.customerPhone + " · " : "") + fmtDate(o.createdAt) + " · "
      ));
      var pill = document.createElement("span");
      pill.className = "status " + (o.paid ? "paid" : "unpaid");
      pill.textContent = statusText(o);
      meta.appendChild(pill);
      main.appendChild(meta);

      var items = document.createElement("span");
      items.className = "card-items";
      var first = o.items[0];
      items.textContent = first.name + " x" + String(first.qty) +
        (o.items.length > 1 ? " +" + (o.items.length - 1) + " more" : "");
      main.appendChild(items);

      main.addEventListener("click", function () { openDetail(o.id); });

      card.appendChild(main);

      if (!o.paid && payChoiceId === o.id) {
        // Marking paid needs the method: Cash or Online, picked here.
        var choice = document.createElement("div");
        choice.className = "card-payment-choice";
        var choiceLabel = document.createElement("span");
        choiceLabel.className = "card-payment-label";
        choiceLabel.textContent = "How was payment received?";
        choice.appendChild(choiceLabel);
        var choiceActions = document.createElement("div");
        choiceActions.className = "card-payment-actions";
        ["cash", "online"].forEach(function (method) {
          var choiceBtn = document.createElement("button");
          choiceBtn.type = "button";
          choiceBtn.className = "payment-choice-btn card-payment-btn";
          choiceBtn.textContent = OrderBook.paymentMethodLabel(method);
          choiceBtn.setAttribute("data-payment-choice", o.id);
          choiceBtn.addEventListener("click", function () {
            payChoiceId = null;
            markPaidWithMethod(o, method);
            renderList();
          });
          choiceActions.appendChild(choiceBtn);
        });
        var choiceCancel = document.createElement("button");
        choiceCancel.type = "button";
        choiceCancel.className = "secondary-btn card-payment-cancel";
        choiceCancel.textContent = "Cancel";
        choiceCancel.addEventListener("click", function () {
          payChoiceId = null;
          renderList();
        });
        choiceActions.appendChild(choiceCancel);
        choice.appendChild(choiceActions);
        card.appendChild(choice);
      } else {
        var markBtn = document.createElement("button");
        markBtn.type = "button";
        markBtn.className = o.paid ? "mark-btn mark-unpaid-btn" : "mark-btn mark-paid-btn";
        markBtn.textContent = o.paid ? "Mark Unpaid" : "Mark as Paid";
        markBtn.setAttribute("data-payment-choice-target", o.id);
        markBtn.addEventListener("click", function () {
          if (!o.paid) {
            payChoiceId = o.id;
            renderList();
            focusPaymentChoice(o.id);
            return;
          }
          var toggled = OrderBook.togglePaid(o);
          toggled.updatedAt = new Date().toISOString();
          orders = orders.map(function (current) {
            return current.id === o.id ? toggled : current;
          });
          persist();
          queueOrder(toggled);
          renderList();
        });
        card.appendChild(markBtn);
      }
      li.appendChild(card);
      orderList.appendChild(li);
    });

    if (visible.length === 0) {
      listEmpty.hidden = false;
      listEmptyText.textContent = orders.length === 0
        ? "No orders yet. Tap New Order to create one."
        : "No orders match this filter.";
    } else {
      listEmpty.hidden = true;
    }
  }

  function clearOrderList() {
    orderList.textContent = "";
  }

  // Move keyboard/screen-reader focus to the first Cash/Online button of
  // the card whose chooser just opened.
  function focusPaymentChoice(orderId) {
    var buttons = orderList.querySelectorAll("[data-payment-choice]");
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i].getAttribute("data-payment-choice") === orderId) {
        buttons[i].focus();
        return;
      }
    }
  }

  /* ---------- Detail view ---------- */

  function openDetail(id) {
    selectedId = id;
    deleteConfirmRow.hidden = true;
    var order = findOrder(id);
    if (!order) {
      renderList();
      showView("list");
      return;
    }
    renderDetail(order);
    showView("detail");
  }

  function renderDetail(order) {
    detailCustomer.textContent = order.customerName;
    if (detailAvatar) detailAvatar.textContent = initialOf(order.customerName);

    detailPhone.textContent = "";
    if (order.customerPhone) {
      var dialable = order.customerPhone.replace(/[^0-9+]/g, "");
      if (dialable) {
        var link = document.createElement("a");
        link.href = "tel:" + dialable;
        link.textContent = order.customerPhone;
        detailPhone.appendChild(link);
      } else {
        detailPhone.textContent = order.customerPhone;
      }
    }

    detailStatus.textContent = statusText(order);
    detailStatus.className = "status " + (order.paid ? "paid" : "unpaid");
    detailToggleBtn.textContent = order.paid ? "Mark Unpaid" : "Mark Paid";
    // Older paid orders may have no recorded method — offer Cash/Online
    // right here so it can be filled in without a full edit.
    var label = paymentLabel(order);
    detailPaymentMethod.hidden = !order.paid;
    detailPaymentMethod.textContent = order.paid
      ? (label ? "Payment received in " + label : "Paid — payment method not recorded. Choose Cash or Online below.")
      : "";
    detailPaymentRow.hidden = !(order.paid && !label);
    detailMeta.textContent = "Created " + fmtDate(order.createdAt) +
      (order.updatedAt !== order.createdAt ? " · Edited " + fmtDate(order.updatedAt) : "");

    detailItems.textContent = "";
    order.items.forEach(function (item) {
      var li = document.createElement("li");
      li.className = "detail-item";
      var name = document.createElement("span");
      name.className = "detail-item-name";
      name.textContent = item.name;
      var qtyPrice = document.createElement("span");
      qtyPrice.className = "detail-item-qtyprice";
      qtyPrice.textContent = "x" + String(item.qty) + " @ " + rupee(item.price);
      var amount = document.createElement("span");
      amount.className = "detail-item-amount";
      amount.textContent = rupee(OrderBook.lineAmount(item));
      li.appendChild(name);
      li.appendChild(qtyPrice);
      li.appendChild(amount);
      detailItems.appendChild(li);
    });

    detailTotal.textContent = rupee(OrderBook.orderTotal(order));
  }

  detailBack.addEventListener("click", function () {
    renderList();
    showView("list");
  });

  detailToggleBtn.addEventListener("click", function () {
    var order = findOrder(selectedId);
    if (!order) return;
    if (!order.paid) {
      // Ask Cash or Online first; nothing changes until one is picked.
      detailPaymentRow.hidden = false;
      detailPaymentCash.focus();
      return;
    }
    var toggled = OrderBook.togglePaid(order);
    toggled.updatedAt = new Date().toISOString();
    orders = orders.map(function (o) { return o.id === selectedId ? toggled : o; });
    persist();
    queueOrder(toggled);
    renderList();
    renderDetail(toggled);
  });

  [detailPaymentCash, detailPaymentOnline].forEach(function (btn) {
    btn.addEventListener("click", function () {
      var order = findOrder(selectedId);
      if (!order) return;
      var updated = markPaidWithMethod(order, btn.getAttribute("data-payment-method"));
      renderList();
      renderDetail(updated);
    });
  });

  detailPaymentCancel.addEventListener("click", function () {
    detailPaymentRow.hidden = true;
    detailToggleBtn.focus();
  });

  detailEditBtn.addEventListener("click", function () {
    var order = findOrder(selectedId);
    if (order) openEdit(order);
  });

  detailDeleteBtn.addEventListener("click", function () {
    deleteConfirmRow.hidden = false;
  });

  deleteCancelBtn.addEventListener("click", function () {
    deleteConfirmRow.hidden = true;
  });

  deleteConfirmBtn.addEventListener("click", function () {
    var deletedId = selectedId;
    orders = OrderBook.deleteOrder(orders, selectedId);
    persist();
    queueDelete(deletedId);
    selectedId = null;
    renderList();
    showView("list");
  });

  /* ---------- Create / edit form ---------- */

  function formRows() {
    var rows = [];
    for (var i = 0; i < itemsList.children.length; i++) {
      rows.push(itemsList.children[i]);
    }
    return rows;
  }

  function buildItemRow(item) {
    var row = document.createElement("div");
    row.className = "item-row";

    var nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.className = "item-name-input";
    nameInput.placeholder = "Item name";
    nameInput.setAttribute("autocomplete", "off");
    nameInput.setAttribute("aria-label", "Item name");
    nameInput.value = item ? item.name : "";

    var qtyInput = document.createElement("input");
    qtyInput.type = "text";
    qtyInput.className = "item-qty-input";
    qtyInput.placeholder = "Qty";
    qtyInput.setAttribute("inputmode", "decimal");
    qtyInput.setAttribute("aria-label", "Quantity");
    qtyInput.value = item ? String(item.qty) : "1";

    var priceInput = document.createElement("input");
    priceInput.type = "text";
    priceInput.className = "item-price-input";
    priceInput.placeholder = "Price";
    priceInput.setAttribute("inputmode", "decimal");
    priceInput.setAttribute("aria-label", "Price");
    priceInput.value = item ? String(item.price) : "";

    var lineTotal = document.createElement("span");
    lineTotal.className = "item-line-total";
    lineTotal.textContent = "0";

    var removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "item-remove-btn";
    removeBtn.textContent = "×";
    removeBtn.setAttribute("aria-label", "Remove item");
    removeBtn.addEventListener("click", function () {
      if (itemsList.children.length <= 1) {
        nameInput.value = "";
        qtyInput.value = "1";
        priceInput.value = "";
      } else {
        itemsList.removeChild(row);
      }
      refreshFormTotal();
    });

    [nameInput, qtyInput, priceInput].forEach(function (input) {
      input.addEventListener("input", refreshFormTotal);
    });

    row.nameInput = nameInput;
    row.qtyInput = qtyInput;
    row.priceInput = priceInput;
    row.lineTotalEl = lineTotal;
    row.removeBtn = removeBtn;

    row.appendChild(nameInput);
    row.appendChild(qtyInput);
    row.appendChild(priceInput);
    row.appendChild(lineTotal);
    row.appendChild(removeBtn);
    return row;
  }

  function refreshFormTotal() {
    var sum = 0;
    formRows().forEach(function (row) {
      var line = (Number(row.qtyInput.value) || 0) * (Number(row.priceInput.value) || 0);
      row.lineTotalEl.textContent = rupee(line);
      sum += line;
    });
    orderTotalEl.textContent = rupee(sum);
  }

  function setFormPaymentMethod(method) {
    formPaymentMethod = method ? OrderBook.normalizePaymentMethod(method) : null;
    [[paymentMethodCash, "cash"], [paymentMethodOnline, "online"]].forEach(function (pair) {
      var selected = formPaymentMethod === pair[1];
      pair[0].className = "chip payment-method-option" + (selected ? " selected" : "");
      pair[0].setAttribute("aria-pressed", String(selected));
    });
  }

  function syncPaymentMethodRow() {
    paymentMethodRow.hidden = !paidCheckbox.checked;
  }

  paidCheckbox.addEventListener("change", function () {
    if (!paidCheckbox.checked) setFormPaymentMethod(null);
    syncPaymentMethodRow();
  });

  [paymentMethodCash, paymentMethodOnline].forEach(function (btn) {
    btn.addEventListener("click", function () {
      setFormPaymentMethod(btn.getAttribute("data-payment-method"));
    });
  });

  function closeSuggestions() {
    suggestionsOpen = false;
    suggestionsEl.hidden = true;
  }

  function renderSuggestions() {
    if (!suggestionsOpen) {
      suggestionsEl.hidden = true;
      return;
    }
    var matches = OrderBook.searchCustomers(orders, nameInput.value).slice(0, 8);
    suggestionsEl.textContent = "";
    matches.forEach(function (customer) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "suggestion-btn";
      btn.textContent = customer.name + (customer.phone ? " · " + customer.phone : "");
      btn.addEventListener("pointerdown", function (event) {
        if (event && event.preventDefault) event.preventDefault();
        nameInput.value = customer.name;
        phoneInput.value = customer.phone || "";
        closeSuggestions();
      });
      suggestionsEl.appendChild(btn);
    });
    suggestionsEl.hidden = matches.length === 0;
  }

  nameInput.addEventListener("focus", function () {
    suggestionsOpen = true;
    renderSuggestions();
  });
  nameInput.addEventListener("input", function () {
    suggestionsOpen = true;
    renderSuggestions();
  });
  nameInput.addEventListener("blur", closeSuggestions);

  function openCreate() {
    editingId = null;
    formTitle.textContent = "New Order";
    submitBtn.textContent = "Create Order";
    nameInput.value = "";
    phoneInput.value = "";
    errorLine.textContent = "";
    paidCheckbox.checked = false;
    setFormPaymentMethod(null);
    syncPaymentMethodRow();
    closeSuggestions();
    itemsList.textContent = "";
    itemsList.appendChild(buildItemRow());
    refreshFormTotal();
    showView("form");
  }

  function openEdit(order) {
    editingId = order.id;
    selectedId = order.id;
    formTitle.textContent = "Edit Order";
    submitBtn.textContent = "Save Changes";
    nameInput.value = order.customerName;
    phoneInput.value = order.customerPhone || "";
    errorLine.textContent = "";
    paidCheckbox.checked = order.paid;
    setFormPaymentMethod(order.paid ? order.paymentMethod : null);
    syncPaymentMethodRow();
    closeSuggestions();
    itemsList.textContent = "";
    order.items.forEach(function (item) {
      itemsList.appendChild(buildItemRow(item));
    });
    refreshFormTotal();
    showView("form");
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (paidCheckbox.checked && !formPaymentMethod) {
      errorLine.textContent = "Paid orders need a payment method — choose Cash or Online.";
      paymentMethodCash.focus();
      return;
    }
    var fields = {
      customerName: nameInput.value,
      customerPhone: phoneInput.value,
      items: formRows().map(function (row) {
        return {
          name: row.nameInput.value,
          qty: Number(row.qtyInput.value),
          price: Number(row.priceInput.value)
        };
      }),
      paid: paidCheckbox.checked,
      paymentMethod: paidCheckbox.checked ? formPaymentMethod : null
    };
    var now = new Date().toISOString();
    var saved;
    try {
      if (editingId) {
        orders = OrderBook.updateOrder(orders, editingId, fields, now);
        saved = findOrder(editingId);
      } else {
        saved = OrderBook.createOrder(fields, now, generateId());
        orders = OrderBook.sortNewestFirst([saved].concat(orders));
      }
    } catch (e) {
      errorLine.textContent = e.message;
      errorLine.focus();
      return;
    }
    errorLine.textContent = "";
    closeSuggestions();
    persist();
    queueOrder(saved);
    renderList();
    openDetail(saved.id);
  });

  formBack.addEventListener("click", function () {
    closeSuggestions();
    if (editingId) {
      openDetail(selectedId);
    } else {
      renderList();
      showView("list");
    }
  });

  addItemBtn.addEventListener("click", function () {
    itemsList.appendChild(buildItemRow());
    refreshFormTotal();
  });

  /* ---------- List page events ---------- */

  newOrderBtn.addEventListener("click", openCreate);

  chips.forEach(function (chip) {
    chip.element.addEventListener("click", function () {
      currentFilter = chip.filter;
      listLimit = LIST_PAGE_SIZE;
      renderList();
    });
  });

  listSearch.addEventListener("input", function () {
    listQuery = listSearch.value;
    listLimit = LIST_PAGE_SIZE;
    renderList();
  });

  if (searchClear) {
    searchClear.addEventListener("click", function () {
      listQuery = "";
      listLimit = LIST_PAGE_SIZE;
      renderList();
      listSearch.focus();
    });
  }

  showMoreBtn.addEventListener("click", function () {
    listLimit += LIST_PAGE_SIZE;
    renderList();
  });

  exportBtn.addEventListener("click", function () {
    var csv = "\uFEFF" + OrderBook.toCsv(OrderBook.sortNewestFirst(orders));
    var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = "hisaab-backup.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // Not revoked immediately: some WebKit builds cancel a download whose
    // blob URL is revoked synchronously after click().
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  });

  /* ---------- Sign-in / account events ---------- */

  if (loginForm) {
    loginForm.addEventListener("submit", function (event) {
      event.preventDefault();
      if (!backend) return;
      loginError.textContent = "";
      loginSubmit.textContent = "Signing in…";
      backend.signIn(loginEmail.value.trim(), loginPassword.value).then(function () {
        loginPassword.value = "";
        loginSubmit.textContent = "Sign In";
        renderAccount();
        renderList();
        showView("list");
        pullAndMerge();
      }, function (e) {
        loginSubmit.textContent = "Sign In";
        loginError.textContent = (e.status === 400 || e.status === 401)
          ? "Couldn't sign in. Check your email and password."
          : "Couldn't reach the server. Check your connection and try again.";
        loginError.focus();
      });
    });
  }

  if (signoutBtn) {
    signoutBtn.addEventListener("click", function () {
      if (!backend) return;
      backend.signOut().then(function () {
        renderAccount();
        showView("login");
      });
    });
  }

  if (syncBtn) {
    syncBtn.addEventListener("click", function () {
      renderAccount("Syncing…");
      pullAndMerge();
    });
  }

  window.addEventListener("online", function () {
    if (backend && backend.getSession()) pullAndMerge();
  });

  if (todayLine) {
    todayLine.textContent = new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  }
  renderAccount();
  if (backend && !backend.getSession()) {
    showView("login");
  } else {
    renderList();
    showView("list");
    if (backend) pullAndMerge();
  }
})();
