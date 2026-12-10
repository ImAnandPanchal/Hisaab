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
  created_at    timestamptz not null,
  updated_at    timestamptz not null,
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade
);

create index if not exists orders_owner_created_idx
  on public.orders (owner_id, created_at desc);

alter table public.orders enable row level security;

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
