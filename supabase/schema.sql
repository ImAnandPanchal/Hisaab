-- Hisaab — Supabase schema
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query → paste → Run.
-- Full steps: docs/supabase-setup.md

create extension if not exists "pgcrypto";

create table if not exists public.orders (
  id            uuid primary key,
  customer_name text not null,
  customer_phone text,
  items         jsonb not null default '[]'::jsonb,
  paid          boolean not null default false,
  payment_method text,
  created_at    timestamptz not null,
  updated_at    timestamptz not null,
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade
);

-- How a paid order was settled ('cash' / 'online'); null for unpaid
-- orders and for paid orders recorded before this column existed.
-- The ALTER makes this file safe to re-run against an existing table.
alter table public.orders add column if not exists payment_method text;

alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method is null or payment_method in ('cash', 'online'));

create index if not exists orders_owner_created_idx
  on public.orders (owner_id, created_at desc);

alter table public.orders enable row level security;

-- Table privileges. RLS policies alone are NOT enough: without these
-- grants PostgREST rejects every request from the role with
-- "401 / 42501 permission denied for table orders" (the app then misleadingly
-- reports it as a network problem). Safe to re-run.
-- No grant to anon: the app only talks to this table with a signed-in
-- user's token, and RLS below restricts rows to their own.
grant select, insert, update, delete on table public.orders to authenticated;
grant select, insert, update, delete on table public.orders to service_role;

-- Each signed-in user can only touch their own orders.
drop policy if exists "own orders select" on public.orders;
create policy "own orders select" on public.orders
  for select to authenticated
  using (owner_id = auth.uid());

drop policy if exists "own orders insert" on public.orders;
create policy "own orders insert" on public.orders
  for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "own orders update" on public.orders;
create policy "own orders update" on public.orders
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "own orders delete" on public.orders;
create policy "own orders delete" on public.orders
  for delete to authenticated
  using (owner_id = auth.uid());
