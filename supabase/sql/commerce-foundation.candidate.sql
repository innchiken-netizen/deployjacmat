-- Jacmat V3 foundation candidate. Apply only to a new isolated Jacmat database.
-- Not yet executed; generate a versioned migration after isolated validation.
begin;
create table public.jacmat_staff (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check(role in ('owner','admin','catalog_manager','inventory_manager','order_manager','customer_support','finance','marketing','viewer')),
 active boolean not null default true,
 created_at timestamptz not null default now()
);
create table public.jacmat_categories (
 id text primary key, slug text unique not null, name text not null, description text,
 active boolean not null default true
);
create table public.jacmat_products (
 id text primary key, slug text unique not null, name text not null,
 description text not null default '', category_id text references public.jacmat_categories(id),
 price_minor bigint not null check(price_minor >= 0),
 sale_minor bigint check(sale_minor >= 0 and sale_minor < price_minor),
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 status text not null default 'draft' check(status in ('draft','scheduled','published','archived')),
 publish_at timestamptz, images jsonb not null default '[]' check(jsonb_typeof(images)='array'),
 legacy_options jsonb not null default '{}' check(jsonb_typeof(legacy_options)='object'),
 legacy_sold_out boolean not null default false,
 legacy_preorder boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(status <> 'scheduled' or publish_at is not null)
);
create table public.jacmat_variants (
 id uuid primary key default gen_random_uuid(),
 product_id text not null references public.jacmat_products(id),
 sku text unique not null, options jsonb not null default '{}' check(jsonb_typeof(options)='object'),
 price_minor bigint check(price_minor >= 0), active boolean not null default true,
 unique(product_id,options)
);
create table public.jacmat_inventory (
 variant_id uuid primary key references public.jacmat_variants(id),
 on_hand integer check(on_hand >= 0), reserved integer not null default 0 check(reserved >= 0),
 check(on_hand is null and reserved=0 or on_hand is not null and reserved<=on_hand),
 updated_at timestamptz not null default now()
);
create table public.jacmat_orders (
 id uuid primary key default gen_random_uuid(),
 reference text unique not null default ('JCM-' || upper(replace(gen_random_uuid()::text,'-',''))),
 customer_id uuid references auth.users(id) on delete set null,
 request_id uuid unique not null, request_hash text not null,
 contact jsonb not null, delivery jsonb not null,
 currency text not null check(currency ~ '^[A-Z]{3}$'),
 subtotal_minor bigint not null check(subtotal_minor>=0),
 shipping_minor bigint not null check(shipping_minor>=0),
 total_minor bigint generated always as (subtotal_minor+shipping_minor) stored,
 status text not null default 'placed' check(status in ('placed','confirmed','cancelled','completed')),
 payment_status text not null default 'unpaid' check(payment_status in ('unpaid','pending','paid','failed','partially_paid','refunded','partially_refunded')),
 fulfillment_status text not null default 'unfulfilled' check(fulfillment_status in ('unfulfilled','processing','ready_for_pickup','shipped','out_for_delivery','delivered','failed_delivery','returned')),
 created_at timestamptz not null default now()
);
create table public.jacmat_order_items (
 order_id uuid not null references public.jacmat_orders(id), variant_id uuid not null references public.jacmat_variants(id),
 product_name text not null, sku text not null, options jsonb not null,
 quantity integer not null check(quantity>0), unit_minor bigint not null check(unit_minor>=0),
 primary key(order_id,variant_id)
);
create table public.jacmat_reservations (
 order_id uuid not null references public.jacmat_orders(id), variant_id uuid not null references public.jacmat_variants(id),
 quantity integer not null check(quantity>0), expires_at timestamptz not null,
 state text not null default 'active' check(state in ('active','released','committed')),
 primary key(order_id,variant_id)
);
create table public.jacmat_inventory_movements (
 id bigint generated always as identity primary key, variant_id uuid not null references public.jacmat_variants(id),
 order_id uuid references public.jacmat_orders(id), actor_id uuid references auth.users(id),
 kind text not null, delta integer not null, previous_reserved integer not null, new_reserved integer not null,
 created_at timestamptz not null default now()
);
create index on public.jacmat_products(status, category_id);
create index on public.jacmat_orders(customer_id,created_at desc);
create index on public.jacmat_reservations(expires_at) where state='active';
do $$
declare t text;
begin
 foreach t in array array['jacmat_staff','jacmat_categories','jacmat_products','jacmat_variants','jacmat_inventory','jacmat_orders','jacmat_order_items','jacmat_reservations','jacmat_inventory_movements'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select, insert, update, delete on public.%I to service_role',t);
 end loop;
end $$;
grant usage, select on sequence public.jacmat_inventory_movements_id_seq to service_role;
grant select on public.jacmat_categories,public.jacmat_products,public.jacmat_variants to anon,authenticated;
create policy public_categories on public.jacmat_categories for select to anon,authenticated using(active);
create policy public_products on public.jacmat_products for select to anon,authenticated
 using(status='published' and (publish_at is null or publish_at<=now()));
create policy public_variants on public.jacmat_variants for select to anon,authenticated
 using(active and exists(select 1 from public.jacmat_products p where p.id=product_id));
-- Orders deliberately remain server-only until a redacted customer view is designed.
-- No direct stock or order writes from browser clients.
-- Trusted server only: request_hash, customer identity and shipping must be calculated/verified by server.
create function public.jacmat_place_order(
 p_request_id uuid,p_request_hash text,p_customer uuid,p_contact jsonb,p_delivery jsonb,
 p_currency text,p_shipping bigint,p_lines jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
 o uuid; existing_hash text; l record; v record; subtotal bigint:=0; previous integer;
begin
 if p_request_id is null or p_request_hash is null or length(p_request_hash)<>64 or
 p_shipping is null or p_shipping<0 or jsonb_typeof(p_lines) is distinct from 'array' or
 jsonb_array_length(p_lines) not between 1 and 50 then raise exception 'invalid checkout'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text,0));
 select id,request_hash into o,existing_hash from public.jacmat_orders where request_id=p_request_id;
 if found then
  if existing_hash<>p_request_hash then raise exception 'idempotency conflict'; end if;
  return o;
 end if;
 insert into public.jacmat_orders(request_id,request_hash,customer_id,contact,delivery,currency,subtotal_minor,shipping_minor)
 values(p_request_id,p_request_hash,p_customer,p_contact,p_delivery,p_currency,0,p_shipping) returning id into o;
 -- Canonical lock order avoids deadlock between carts containing overlapping variants.
 for l in select variant_id,sum(quantity)::bigint as qty
 from jsonb_to_recordset(p_lines) as x(variant_id uuid,quantity integer)
 group by variant_id order by variant_id loop
  if l.variant_id is null or l.qty is null or l.qty not between 1 and 100 then raise exception 'invalid quantity'; end if;
  select va.sku,va.options,p.name,coalesce(va.price_minor,p.sale_minor,p.price_minor) as unit,
   i.on_hand,i.reserved into v
  from public.jacmat_variants va join public.jacmat_products p on p.id=va.product_id
  join public.jacmat_inventory i on i.variant_id=va.id
  where va.id=l.variant_id and va.active and p.status='published' and
   (p.publish_at is null or p.publish_at<=now()) and p.currency=p_currency
   and not p.legacy_sold_out and not p.legacy_preorder
  for update of i;
  if not found or v.on_hand is null or v.on_hand-v.reserved<l.qty then raise exception 'stock unavailable'; end if;
  previous:=v.reserved;
  update public.jacmat_inventory set reserved=reserved+l.qty::integer,updated_at=now() where variant_id=l.variant_id;
  insert into public.jacmat_order_items values(o,l.variant_id,v.name,v.sku,v.options,l.qty::integer,v.unit);
  insert into public.jacmat_reservations(order_id,variant_id,quantity,expires_at) values(o,l.variant_id,l.qty::integer,now()+interval '15 minutes');
  insert into public.jacmat_inventory_movements(variant_id,order_id,actor_id,kind,delta,previous_reserved,new_reserved)
   values(l.variant_id,o,p_customer,'reserve',l.qty::integer,previous,previous+l.qty::integer);
  subtotal:=subtotal+v.unit*l.qty;
 end loop;
 update public.jacmat_orders set subtotal_minor=subtotal where id=o;
 return o;
end $$;
revoke all on function public.jacmat_place_order(uuid,text,uuid,jsonb,jsonb,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.jacmat_place_order(uuid,text,uuid,jsonb,jsonb,text,bigint,jsonb) to service_role;
commit;
