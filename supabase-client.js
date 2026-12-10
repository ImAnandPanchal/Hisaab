(function (global) {
  "use strict";

  // Minimal Supabase client (Auth + PostgREST) built on fetch, so the app
  // stays dependency-free and zero-build like before. Session handling
  // (persist + refresh) lives here; sync/merge logic lives in supabase-sync.js.

  var SESSION_KEY = "hisaab:session:v1";

  function create(config, storage) {
    var base = String((config && config.url) || "").replace(/\/+$/, "");
    var anonKey = String((config && config.anonKey) || "");

    function getSession() {
      try {
        var s = JSON.parse(storage.getItem(SESSION_KEY) || "null");
        return s && s.access_token ? s : null;
      } catch (e) {
        return null;
      }
    }

    function saveSession(s) {
      try { storage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) { /* private mode: keep in-memory only via caller */ }
    }

    function clearSession() {
      try { storage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    }

    function headers(token, extra) {
      var h = { apikey: anonKey, "Content-Type": "application/json" };
      if (token) h.Authorization = "Bearer " + token;
      if (extra) {
        Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
      }
      return h;
    }

    function toError(res, data) {
      var msg = data && (data.error_description || data.message || data.error || data.msg);
      var e = new Error(msg || ("Request failed (" + res.status + ")"));
      e.status = res.status;
      return e;
    }

    function parseBody(res) {
      return res.text().then(function (text) {
        var data = null;
        if (text) {
          try { data = JSON.parse(text); } catch (e) { data = null; }
        }
        if (!res.ok) throw toError(res, data);
        return data;
      });
    }

    // --- Auth ---

    function tokenRequest(body) {
      return fetch(base + "/auth/v1/token?grant_type=password", {
        method: "POST",
        headers: headers(null),
        body: JSON.stringify(body)
      }).then(parseBody);
    }

    function signIn(email, password) {
      return tokenRequest({ email: email, password: password }).then(function (data) {
        var session = {
          access_token: data.access_token,
          refresh_token: data.refresh_token,
          expires_at: data.expires_at || null,
          user: data.user || null
        };
        saveSession(session);
        return session;
      });
    }

    function refresh(session) {
      return fetch(base + "/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        headers: headers(null),
        body: JSON.stringify({ refresh_token: session.refresh_token })
      }).then(parseBody).then(function (data) {
        var next = {
          access_token: data.access_token,
          refresh_token: data.refresh_token || session.refresh_token,
          expires_at: data.expires_at || null,
          user: data.user || session.user || null
        };
        saveSession(next);
        return next;
      });
    }

    function ensureFresh(force) {
      var session = getSession();
      if (!session) return Promise.reject(new Error("Not signed in"));
      var expiresMs = session.expires_at ? session.expires_at * 1000 : 0;
      if (!force && expiresMs - Date.now() > 60000) return Promise.resolve(session);
      return refresh(session).catch(function (e) {
        // Only a definitive server rejection ends the session. A network
        // failure (offline phone) keeps it, so local orders stay usable
        // and the refresh retries when she's back online.
        if (e && e.status) clearSession();
        throw e;
      });
    }

    function signOut() {
      var session = getSession();
      clearSession();
      if (!session) return Promise.resolve();
      return fetch(base + "/auth/v1/logout", {
        method: "POST",
        headers: headers(session.access_token)
      }).then(function () { return undefined; }, function () { return undefined; });
    }

    // --- Database (PostgREST) ---

    function authedFetch(path, options, retried) {
      options = options || {};
      return ensureFresh(false).then(function (session) {
        var opts = { method: options.method || "GET", headers: headers(session.access_token, options.headers) };
        if (options.body != null) opts.body = options.body;
        return fetch(base + path, opts).then(function (res) {
          if (res.status === 401 && !retried) {
            return ensureFresh(true).then(function () { return authedFetch(path, options, true); });
          }
          return parseBody(res);
        });
      });
    }

    function fetchOrders() {
      var pageSize = 1000;
      var all = [];
      function page(start) {
        return authedFetch("/rest/v1/orders?select=*&order=updated_at.asc", {
          headers: { Range: start + "-" + (start + pageSize - 1) }
        }).then(function (rows) {
          var list = Array.isArray(rows) ? rows : [];
          all = all.concat(list);
          if (list.length === pageSize) return page(start + pageSize);
          return all;
        });
      }
      return page(0);
    }

    function upsertOrder(row) {
      return authedFetch("/rest/v1/orders?on_conflict=id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify([row])
      });
    }

    function deleteOrder(id) {
      return authedFetch("/rest/v1/orders?id=eq." + encodeURIComponent(id), { method: "DELETE" });
    }

    return {
      getSession: getSession,
      signIn: signIn,
      signOut: signOut,
      ensureFresh: ensureFresh,
      fetchOrders: fetchOrders,
      upsertOrder: upsertOrder,
      deleteOrder: deleteOrder
    };
  }

  var Backend = { create: create, SESSION_KEY: SESSION_KEY };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = Backend;
  }
  global.HisaabBackend = Backend;
})(typeof window !== "undefined" ? window : globalThis);
