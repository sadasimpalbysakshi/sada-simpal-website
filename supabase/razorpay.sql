-- =====================================================================
-- Razorpay online payments — run ONCE in Supabase → SQL Editor.
-- Safe to run again. Adds: "online" payment method, payment tracking
-- columns, and lets place_order() accept payment = 'online'.
-- =====================================================================

-- 1) allow payment_method = 'online'
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.orders'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%payment_method%'
  loop
    execute format('alter table public.orders drop constraint %I', c);
  end loop;
end $$;
alter table public.orders
  add constraint orders_payment_method_check check (payment_method in ('cod','upi','online'));

-- 2) payment tracking (written only by the Edge Functions, never by the browser)
alter table public.orders add column if not exists payment_status text not null default 'unpaid';
alter table public.orders add column if not exists razorpay_order_id text;
alter table public.orders add column if not exists razorpay_payment_id text;
alter table public.orders add column if not exists paid_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_payment_status_check') then
    alter table public.orders add constraint orders_payment_status_check
      check (payment_status in ('unpaid','paid','failed'));
  end if;
end $$;
create unique index if not exists orders_razorpay_order_id_key
  on public.orders (razorpay_order_id) where razorpay_order_id is not null;

-- 3) place_order() now also accepts 'online'
create or replace function public.place_order(p_customer jsonb, p_items jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  -- KEEP THESE IN SYNC with SITE.shipping in src/lib/site.ts
  c_free_above constant numeric := 999;
  c_flat_fee   constant numeric := 60;
  c_max_qty    constant int     := 10;
  c_alphabet   constant text    := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  v_item     jsonb;
  v_var      record;
  v_qty      int;
  v_subtotal numeric := 0;
  v_shipping numeric;
  v_total    numeric;
  v_lines    jsonb := '[]'::jsonb;
  v_number   text;
  v_tries    int := 0;
  v_phone    text;
  v_payment  text;
  v_suffix   text;
begin
  if p_customer is null or jsonb_typeof(p_customer) <> 'object' then
    raise exception 'INVALID_CUSTOMER';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'INVALID_ITEMS';
  end if;

  v_payment := coalesce(p_customer->>'payment', '');
  if v_payment not in ('cod','upi','online') then raise exception 'INVALID_PAYMENT'; end if;
  v_phone := right(regexp_replace(coalesce(p_customer->>'phone',''), '\D', '', 'g'), 10);

  -- lock rows in a stable order so two simultaneous orders can't deadlock
  for v_item in
    select value from jsonb_array_elements(p_items) order by value->>'variant_id'
  loop
    if coalesce(v_item->>'variant_id','') !~ '^[0-9a-fA-F-]{36}$'
       or coalesce(v_item->>'quantity','') !~ '^[0-9]{1,3}$' then
      raise exception 'INVALID_ITEMS';
    end if;
    v_qty := (v_item->>'quantity')::int;
    if v_qty < 1 or v_qty > c_max_qty then raise exception 'INVALID_QUANTITY'; end if;

    select v.id, v.size, v.color, v.price, v.stock, v.made_to_order, v.is_active,
           p.name as product_name, p.slug, p.images, p.is_active as product_active
      into v_var
      from public.product_variants v
      join public.products p on p.id = v.product_id
     where v.id = (v_item->>'variant_id')::uuid
       for update of v;

    if not found or not v_var.is_active or not v_var.product_active then
      raise exception 'UNAVAILABLE:%', coalesce(v_var.product_name, 'an item');
    end if;
    if not v_var.made_to_order and v_var.stock < v_qty then
      raise exception 'OUT_OF_STOCK:%:%', v_var.product_name, v_var.stock;
    end if;
    if not v_var.made_to_order then
      update public.product_variants set stock = stock - v_qty where id = v_var.id;
    end if;

    v_subtotal := v_subtotal + v_var.price * v_qty;
    v_lines := v_lines || jsonb_build_object(
      'variant_id', v_var.id,
      'id',         v_var.slug,
      'name',       v_var.product_name,
      'size',       v_var.size,
      'color',      v_var.color,
      'price',      v_var.price,
      'quantity',   v_qty,
      'image',      coalesce(v_var.images[1], '')
    );
  end loop;

  v_shipping := case when v_subtotal >= c_free_above then 0 else c_flat_fee end;
  v_total := v_subtotal + v_shipping;

  loop
    v_tries := v_tries + 1;
    v_suffix := '';
    for i in 1..4 loop
      v_suffix := v_suffix || substr(c_alphabet, floor(random() * 32)::int + 1, 1);
    end loop;
    v_number := 'SS-' || to_char(timezone('Asia/Kolkata', now()), 'YYMMDD') || '-' || v_suffix;
    begin
      insert into public.orders (
        order_number, customer_name, phone, email, address_line1, address_line2,
        city, state, pincode, notes, payment_method, items, subtotal, shipping, total
      ) values (
        v_number,
        trim(coalesce(p_customer->>'name','')),
        v_phone,
        nullif(trim(coalesce(p_customer->>'email','')), ''),
        trim(coalesce(p_customer->>'address1','')),
        nullif(trim(coalesce(p_customer->>'address2','')), ''),
        trim(coalesce(p_customer->>'city','')),
        trim(coalesce(p_customer->>'state','')),
        trim(coalesce(p_customer->>'pincode','')),
        nullif(trim(coalesce(p_customer->>'notes','')), ''),
        v_payment, v_lines, v_subtotal, v_shipping, v_total
      );
      exit;
    exception when unique_violation then
      if v_tries >= 5 then raise; end if;
    end;
  end loop;

  return jsonb_build_object(
    'order_number', v_number,
    'subtotal', v_subtotal,
    'shipping', v_shipping,
    'total', v_total,
    'items', v_lines
  );
end $$;

revoke all on function public.place_order(jsonb, jsonb) from public;
grant execute on function public.place_order(jsonb, jsonb) to anon, authenticated;
