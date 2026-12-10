(function () {
  "use strict";

  var form = document.getElementById("order-form");
  var detailsInput = document.getElementById("details");
  var amountInput = document.getElementById("amount");
  var paidCheckbox = document.getElementById("already-paid");
  var errorLine = document.getElementById("form-error");
  var totalLine = document.getElementById("unpaid-total");
  var list = document.getElementById("order-list");
  var emptyState = document.getElementById("empty-state");
  var exportButton = document.getElementById("export-btn");

  var orders = OrderBook.loadOrders(window.localStorage);

  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      try {
        return window.crypto.randomUUID();
      } catch (e) {
        // fall through to the fallback id below
      }
    }
    return String(Date.now()) + "-" + Math.random().toString(36).slice(2);
  }

  function saveAndRender() {
    OrderBook.saveOrders(window.localStorage, orders);
    render();
  }

  function render() {
    list.textContent = "";
    OrderBook.sortNewestFirst(orders).forEach(function (order) {
      var li = document.createElement("li");
      if (order.paid) li.className = "paid";

      var details = document.createElement("p");
      details.className = "order-details";
      details.textContent = order.details;
      li.appendChild(details);

      var meta = document.createElement("p");
      meta.className = "order-meta";
      var metaText = (order.amount == null ? "" : String(order.amount) + " · ") +
        String(order.createdAt).slice(0, 10) + " · ";
      meta.appendChild(document.createTextNode(metaText));

      var status = document.createElement("span");
      status.className = "status " + (order.paid ? "paid" : "unpaid");
      status.textContent = order.paid ? "Paid" : "Unpaid";
      meta.appendChild(status);
      li.appendChild(meta);

      var toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "order-toggle";
      toggle.textContent = order.paid ? "Mark Unpaid" : "Mark Paid";
      toggle.addEventListener("click", function () {
        for (var i = 0; i < orders.length; i++) {
          if (orders[i].id === order.id) {
            orders[i] = OrderBook.togglePaid(orders[i]);
            break;
          }
        }
        saveAndRender();
      });
      li.appendChild(toggle);

      list.appendChild(li);
    });

    emptyState.hidden = orders.length > 0;
    // toFixed(10) trims binary floating-point artefacts (e.g. 0.30000000000000004)
    // while preserving any precision a person could type into the amount box.
    totalLine.textContent = "Unpaid total: " + String(Number(OrderBook.unpaidTotal(orders).toFixed(10)));
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var rawAmount = amountInput.value.trim();
    var amount = rawAmount === "" ? null : Number(rawAmount);
    var order;
    try {
      order = OrderBook.createOrder(
        detailsInput.value,
        amount,
        paidCheckbox.checked,
        new Date().toISOString(),
        generateId()
      );
    } catch (e) {
      errorLine.textContent = e.message;
      return;
    }
    errorLine.textContent = "";
    orders = OrderBook.sortNewestFirst([order].concat(orders));
    saveAndRender();
    form.reset();
  });

  exportButton.addEventListener("click", function () {
    var csv = "\uFEFF" + OrderBook.toCsv(orders);
    var blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = "orders-backup.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // Not revoked immediately: some WebKit builds cancel a download whose
    // blob URL is revoked synchronously after click().
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  });

  render();
})();
