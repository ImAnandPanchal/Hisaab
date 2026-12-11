(function () {
  "use strict";

  // PWA registration + install card.
  //
  // Service worker: registered on window load, same folder as the page
  // ("sw.js" relative, so sub-path hosts like GitHub Pages work).
  // Registration only succeeds in a secure context (HTTPS or
  // localhost); anywhere else (file://, plain HTTP) it rejects and we
  // swallow the error — the app runs exactly as before, just without
  // the offline app shell / installability.
  //
  // Install card (#install-card in the list view):
  //  - Chrome/Android/desktop: hidden until `beforeinstallprompt`
  //    fires, then shown with a working Install button.
  //  - iOS Safari (no such prompt exists): shown with Share → Add to
  //    Home Screen instructions and no button.
  //  - Already installed/standalone, or after `appinstalled`: hidden.

  var installCard = document.getElementById("install-card");
  var installBtn = document.getElementById("install-btn");
  var installHint = document.getElementById("install-hint");
  var deferredPrompt = null;

  function isStandalone() {
    return (
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true
    );
  }

  function isIOS() {
    var ua = window.navigator.userAgent || "";
    // iPadOS 13+ reports a desktop Mac UA; touch support separates it.
    return /iPad|iPhone|iPod/.test(ua) ||
      (/Macintosh/.test(ua) && "ontouchend" in document);
  }

  function showPromptCard() {
    if (!installCard || isStandalone()) return;
    installCard.hidden = false;
    if (installBtn) installBtn.hidden = false;
  }

  function showIOSCard() {
    if (!installCard || isStandalone()) return;
    installCard.hidden = false;
    if (installBtn) installBtn.hidden = true;
    if (installHint) {
      installHint.textContent = "On iPhone or iPad: tap Share, then Add to Home Screen.";
    }
  }

  if (!isStandalone() && isIOS()) {
    showIOSCard();
  }

  window.addEventListener("beforeinstallprompt", function (event) {
    // Hold the prompt so our own Install button triggers it (once).
    event.preventDefault();
    deferredPrompt = event;
    showPromptCard();
  });

  if (installBtn) {
    installBtn.addEventListener("click", function () {
      if (!deferredPrompt) return;
      var promptEvent = deferredPrompt;
      deferredPrompt = null;
      installBtn.hidden = true;
      try {
        promptEvent.prompt();
      } catch (e) { /* prompt already used or unavailable */ }
      if (promptEvent.userChoice) {
        promptEvent.userChoice.then(function () {
          if (installCard) installCard.hidden = true;
        }, function () {
          if (installCard) installCard.hidden = true;
        });
      }
    });
  }

  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    if (installCard) installCard.hidden = true;
  });

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("sw.js").then(function () {
      // Updates are automatic (sw.js skipWaiting + clients.claim);
      // no reload prompt, and none is forced here so an in-progress
      // order form is never lost.
      return undefined;
    }, function () {
      // Not a secure context / private mode / old browser: the app
      // still works without a service worker.
    });
  }

  if (document.readyState === "complete") {
    registerServiceWorker();
  } else {
    window.addEventListener("load", registerServiceWorker);
  }
})();
