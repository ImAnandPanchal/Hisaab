const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function pngSize(rel) {
  const buf = fs.readFileSync(path.join(ROOT, rel));
  assert.ok(buf.length > 24, rel + " is too small to be a PNG");
  assert.deepEqual(
    Array.from(buf.subarray(0, 8)),
    [137, 80, 78, 71, 13, 10, 26, 10],
    rel + " is not a PNG"
  );
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test("manifest is installable and relative-path safe (root and subpath hosts)", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.match(manifest.name, /Hisaab/);
  assert.equal(manifest.short_name, "Hisaab");
  // "." (not "/...") so the same files work on a domain root and under
  // a GitHub Pages sub-path like /<repo>/.
  assert.equal(manifest.start_url, ".");
  assert.equal(manifest.scope, ".");
  assert.equal(manifest.id, ".");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.background_color.toLowerCase(), "#fbf7f0");
  assert.equal(manifest.theme_color.toLowerCase(), "#9a3412");
  assert.match(manifest.description, /order ledger/i);

  const bySizePurpose = (size, purpose) =>
    manifest.icons.find(
      (i) => i.sizes === size && String(i.purpose || "").split(/\s+/).includes(purpose)
    );
  assert.ok(bySizePurpose("192x192", "any"), "needs a 192x192 any-purpose icon");
  assert.ok(bySizePurpose("512x512", "any"), "needs a 512x512 any-purpose icon");
  assert.ok(bySizePurpose("512x512", "maskable"), "needs a 512x512 maskable icon");

  for (const icon of manifest.icons) {
    assert.ok(!String(icon.src).startsWith("/"), "icon src must be relative: " + icon.src);
    assert.equal(icon.type, "image/png");
    const [w, h] = icon.sizes.split("x").map(Number);
    assert.deepEqual(pngSize(icon.src), { width: w, height: h }, icon.src + " size mismatch");
  }
  assert.deepEqual(pngSize("icons/apple-touch-icon.png"), { width: 180, height: 180 });
});

test("index.html links the manifest, touch icon, install card and pwa.js", () => {
  const html = read("index.html");
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(html, /<link rel="apple-touch-icon" href="icons\/apple-touch-icon\.png">/);
  assert.match(html, /<script src="pwa\.js"><\/script>/);
  // Install card starts hidden; pwa.js reveals it only when usable.
  assert.match(html, /id="install-card"[^>]*\bhidden\b/);
  assert.match(html, /id="install-btn"/);
  assert.match(html, /id="install-hint"/);
  // Existing PWA-friendly metas must survive.
  assert.match(html, /name="theme-color"/);
  assert.match(html, /name="mobile-web-app-capable" content="yes"/);
});

test("pwa.js registers the worker and only drives install-card ids that exist in the page", () => {
  const pwa = read("pwa.js");
  assert.match(pwa, /serviceWorker.*register\(/s);
  assert.match(pwa, /"sw\.js"/);
  assert.match(pwa, /beforeinstallprompt/);
  assert.match(pwa, /appinstalled/);
  const html = read("index.html");
  const ids = new Set(Array.from(pwa.matchAll(/getElementById\("(install-[^"]+)"\)/g), (m) => m[1]));
  assert.ok(ids.has("install-card") && ids.has("install-btn"), "pwa.js should wire the install card");
  for (const id of ids) {
    assert.ok(html.includes('id="' + id + '"'), "index.html is missing #" + id + " used by pwa.js");
  }
});

test("service worker precaches only files that ship, and auto-updates", () => {
  const sw = require("../sw.js");
  assert.ok(Array.isArray(sw.PRECACHE_URLS) && sw.PRECACHE_URLS.length > 0);
  for (const url of sw.PRECACHE_URLS) {
    assert.ok(!String(url).startsWith("/"), "precache url must be relative: " + url);
    assert.ok(!String(url).startsWith("http"), "precache url must be same-origin: " + url);
    const rel = String(url).replace(/^\.\//, "");
    assert.ok(fs.existsSync(path.join(ROOT, rel === "" ? "." : rel)), "missing precache file: " + url);
  }
  // App shell must be in the precache so a repeat offline launch works.
  for (const required of ["./", "index.html", "styles.css", "app.js", "pwa.js"]) {
    assert.ok(sw.PRECACHE_URLS.includes(required), "precache is missing " + required);
  }
  const source = read("sw.js");
  assert.match(source, /skipWaiting\(\)/, "new worker should activate immediately (auto-update)");
  assert.match(source, /clients\.claim\(\)/);
  assert.match(source, /caches\.delete\(/, "old caches must be purged on activate");
});

test("classifyRequest never caches Supabase/auth traffic", () => {
  const sw = require("../sw.js");
  const origin = "https://hisaab.example.com";
  const cases = [
    // Auth + REST: network-only no matter the method, or tokens/data leak into cache.
    [{ method: "POST", mode: "cors", url: "https://abc.supabase.co/auth/v1/token?grant_type=password" }, "network-only"],
    [{ method: "POST", mode: "cors", url: "https://abc.supabase.co/rest/v1/orders?on_conflict=id" }, "network-only"],
    [{ method: "GET", mode: "cors", url: "https://abc.supabase.co/rest/v1/orders?select=*" }, "network-only"],
    [{ method: "DELETE", mode: "cors", url: "https://abc.supabase.co/rest/v1/orders?id=eq.1" }, "network-only"],
    // Same-origin app shell.
    [{ method: "GET", mode: "navigate", url: origin + "/wife-orders/" }, "navigation"],
    [{ method: "GET", mode: "same-origin", url: origin + "/wife-orders/styles.css" }, "static"],
    [{ method: "GET", mode: "same-origin", url: origin + "/wife-orders/app.js" }, "static"],
    [{ method: "POST", mode: "same-origin", url: origin + "/wife-orders/app.js" }, "network-only"],
    // Google Fonts (runtime caching only).
    [{ method: "GET", mode: "cors", url: "https://fonts.googleapis.com/css2?family=Inter:wght@400&display=swap" }, "font-css"],
    [{ method: "GET", mode: "cors", url: "https://fonts.gstatic.com/s/inter/v13/UcCO3FwrK3iLTeHuS_fvQtMwCp50KnMw2boKoduKmMEVuFuYMZgE.woff2" }, "font-file"],
    // Any other cross-origin GET.
    [{ method: "GET", mode: "cors", url: "https://cdn.example.com/lib.js" }, "network-only"]
  ];
  for (const [request, expected] of cases) {
    assert.equal(sw.classifyRequest(request, origin), expected, request.method + " " + request.url);
  }
});
