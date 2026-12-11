# Hisaab backend setup (Supabase) — one-time, about 10 minutes

Hisaab keeps working offline on the phone, and syncs orders to a free
Supabase (Postgres) database so they survive a lost phone or cleared
browser data, and appear on any device after sign-in.

You (the developer/husband) do this setup once. Your wife only ever
sees a normal email + password sign-in screen.

## 1. Create the free Supabase project

1. Go to <https://supabase.com> and sign up (free, no credit card).
2. **New project**: name it `hisaab`, set a strong database password
   (save it in your password manager), pick the region closest to India.
3. Wait a minute for the project to spin up.

Free plan: 500 MB database, unlimited API requests — decades of orders
at this app's scale. One caveat: a free project **pauses after ~7 days
without activity**. Hisaab in regular use won't pause; if you take a
long break and the app can't sign in, open the Supabase dashboard and
click **Restore project** (data is untouched).

## 2. Create the orders table

1. In the project: **SQL Editor → New query**.
2. Paste the whole of [`supabase/schema.sql`](../supabase/schema.sql)
   and click **Run**.
3. Check **Table Editor → orders** — an empty table should appear.

The schema enables Row Level Security with policies so each signed-in
user can only read/write *their own* orders.

## 3. Create your wife's login

1. **Authentication → Users → Add user** (top right).
2. Email = your wife's email, password = one she'll recognise
   (she can change it later — see below). Tick **Auto Confirm User**.
3. Done. Only this account can see the data. (You can add your own
   account the same way if you want to check orders on your phone.)

## 4. Connect the app

1. **Project Settings → API**: copy the **Project URL** and the
   **anon (public) key**.
2. Edit [`supabase-config.js`](../supabase-config.js) in the repo root:

   ```js
   window.HISAAB_CONFIG = {
     url: "https://YOUR-PROJECT.supabase.co",
     anonKey: "THE-ANON-KEY"
   };
   ```

   The anon key is safe to commit and deploy — Row Level Security is
   what protects the data, not the key. **Never** put the
   `service_role` key in the app.
3. Commit and deploy as usual (GitHub Pages or Cloudflare Pages — see
   README). No build step: the extra files are plain scripts.

## 5. First sign-in (migration happens automatically)

1. Open Hisaab on your wife's phone and **Add to Home screen** as before.
2. She signs in with the email + password from step 3.
3. Whatever orders were already on that phone upload themselves on
   first sign-in. From then on every change syncs both ways; working
   offline is fine — changes queue and sync when she's back online.
4. Verify in **Table Editor → orders**: her rows should be there.

## Using it day to day

- **Staying signed in:** the session is remembered on the phone, so
  normally she never re-enters the password.
- **New phone / cleared browser:** open Hisaab anywhere, sign in, all
  orders reappear.
- **Sign out:** the *Account & sync* card at the bottom of the order
  list. Signing out keeps a local copy on that phone but locks the app
  behind the login screen — fine for a personal phone; sign out on a
  shared device if you prefer.
- **"Sync now"** button (same card) forces an upload/download and
  shows the last-synced time.
- **Backups:** Supabase's free plan has no automatic DB backups. Use
  **Export Backup** (CSV) every now and then, as before, and keep the
  file somewhere safe.
- **Forgot password:** Supabase dashboard → Authentication → Users →
  the user → reset/change password. (There is no self-service "forgot
  password" email flow wired into the app.)

## Troubleshooting sync errors

The account card shows the server's actual reply in brackets after a
failed sync. Some cases:

- **`(401 permission denied for table orders)`** — the table is missing
  its `GRANT`s (RLS policies alone are not enough). Run the whole of
  [`supabase/schema.sql`](../supabase/schema.sql) once more in
  **SQL Editor** and tap **Sync now**. The script is idempotent; it does
  not touch existing rows.
- **`(Failed to fetch)`** — the phone genuinely couldn't reach
  Supabase (offline, or a free project that has paused). Check the
  connection; if sign-in also fails after a long break, open the
  dashboard and click **Restore project**.
- **A sync error mentioning `payment_method`** — the app now uploads how
  each paid order was settled (Cash/Online), but this database was set up
  before that column existed. Run the whole of
  [`supabase/schema.sql`](../supabase/schema.sql) once more in
  **SQL Editor** (it is idempotent and does not touch existing rows) and
  tap **Sync now**.

## Local-only mode

If `supabase-config.js` has empty values, Hisaab runs exactly as it did
before — orders only on that phone, no login screen. Filling the values
in, and redeploying, switches that deployment to cloud sync.
