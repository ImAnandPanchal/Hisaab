(function (global) {
  "use strict";

  // Hisaab service worker: offline app shell for the static site.
  //
  // Caching rules (see classifyRequest):
  //  - Navigations: network-first, cached index.html when offline.
  //  - Same-origin static files: stale-while-revalidate.
  //  - Google Fonts: CSS stale-while-revalidate, files cache-first.
  //  - Everything else is NETWORK-ONLY and never cached. In particular
  //    all Supabase traffic (auth tokens + REST with Authorization
  //    headers) bypasses the cache entirely: caching it could serve
  //    one user's orders to another, or a stale session after sign-out.
  //
  // Updates are automatic: a new worker skipWaiting()s on install and
  // purges old caches on activate. Bump CACHE_VERSION if the precache
  // list or strategies change incompatibly. All URLs are relative so
  // the same files work at a domain root and under a sub-path
  // (e.g. GitHub Pages /<repo>/).

  var CACHE_VERSION = "v2";
  var CACHE_NAME = "hisaab-" + CACHE_VERSION;
  var FONT_CACHE_NAME = "hisaab-fonts-" + CACHE_VERSION;
  var INDEX_URL = "index.html";

  var PRECACHE_URLS = [
    "./",
    "index.html",
    "styles.css",
    "app.js",
    "orders.js",
    "supabase-config.js",
    "supabase-client.js",
    "supabase-sync.js",
    "pwa.js",
    "manifest.webmanifest",
    "icons/icon-192.png",
    "icons/icon-512.png",
    "icons/icon-maskable-512.png",
    "icons/apple-touch-icon.png"
  ];

  // Pure routing decision, exported for tests (tests/pwa.test.js).
  // request: anything with { method, mode, url }; origin: page origin.
  function classifyRequest(request, origin) {
    var url;
    try {
      url = new URL(request.url);
    } catch (e) {
      return "network-only";
    }
    if (!request.method || String(request.method).toUpperCase() !== "GET") {
      return "network-only";
    }
    var sameOrigin = url.origin === origin;
    if (request.mode === "navigate") {
      return sameOrigin ? "navigation" : "network-only";
    }
    if (!sameOrigin) {
      if (url.hostname === "fonts.googleapis.com") return "font-css";
      if (url.hostname === "fonts.gstatic.com") return "font-file";
      return "network-only";
    }
    return "static";
  }

  function scopeOrigin() {
    if (global.location && global.location.origin) return global.location.origin;
    return new URL(global.registration.scope).origin;
  }

  function networkFirstNavigation(request) {
    return global.caches.open(CACHE_NAME).then(function (cache) {
      return global.fetch(request).then(function (response) {
        if (response && response.ok) {
          cache.put(INDEX_URL, response.clone());
        }
        return response;
      }, function () {
        // Offline (or network failure): serve the cached app shell.
        return cache.match(INDEX_URL, { ignoreSearch: true });
      });
    });
  }

  // Serve cache immediately; refresh it in the background for next time.
  function staleWhileRevalidate(request, cacheName, event, ignoreSearch) {
    return global.caches.open(cacheName).then(function (cache) {
      return cache.match(request, { ignoreSearch: !!ignoreSearch }).then(function (cached) {
        var network = global.fetch(request).then(function (response) {
          if (response && response.ok) {
            cache.put(request, response.clone());
          }
          return response;
        });
        if (cached) {
          if (event && event.waitUntil) {
            event.waitUntil(network.then(function () {}, function () {}));
          }
          return cached;
        }
        return network;
      });
    });
  }

  function cacheFirst(request, cacheName) {
    return global.caches.open(cacheName).then(function (cache) {
      return cache.match(request).then(function (cached) {
        if (cached) return cached;
        return global.fetch(request).then(function (response) {
          if (response && response.ok) {
            cache.put(request, response.clone());
          }
          return response;
        });
      });
    });
  }

  function onInstall(event) {
    event.waitUntil(
      global.caches.open(CACHE_NAME)
        .then(function (cache) { return cache.addAll(PRECACHE_URLS); })
        .then(function () { return global.skipWaiting(); })
    );
  }

  function onActivate(event) {
    event.waitUntil(
      global.caches.keys().then(function (keys) {
        return Promise.all(keys.filter(function (key) {
          return key !== CACHE_NAME && key !== FONT_CACHE_NAME;
        }).map(function (key) {
          return global.caches.delete(key);
        }));
      }).then(function () {
        return global.clients.claim();
      })
    );
  }

  function onFetch(event) {
    var request = event.request;
    var kind = classifyRequest(request, scopeOrigin());
    if (kind === "navigation") {
      event.respondWith(networkFirstNavigation(request));
    } else if (kind === "static") {
      event.respondWith(staleWhileRevalidate(request, CACHE_NAME, event, true));
    } else if (kind === "font-css") {
      event.respondWith(staleWhileRevalidate(request, FONT_CACHE_NAME, event, false));
    } else if (kind === "font-file") {
      event.respondWith(cacheFirst(request, FONT_CACHE_NAME));
    }
    // "network-only": leave the request untouched (normal network fetch).
  }

  var api = {
    CACHE_NAME: CACHE_NAME,
    FONT_CACHE_NAME: FONT_CACHE_NAME,
    PRECACHE_URLS: PRECACHE_URLS,
    classifyRequest: classifyRequest
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  global.HisaabServiceWorker = api;

  // Only attach listeners inside a real service-worker scope (not in
  // Node tests, which require() this file for classifyRequest).
  var inServiceWorkerScope =
    typeof global.addEventListener === "function" &&
    typeof global.caches !== "undefined" &&
    typeof global.registration !== "undefined";
  if (inServiceWorkerScope) {
    global.addEventListener("install", onInstall);
    global.addEventListener("activate", onActivate);
    global.addEventListener("fetch", onFetch);
  }
})(typeof self !== "undefined" ? self : globalThis);
