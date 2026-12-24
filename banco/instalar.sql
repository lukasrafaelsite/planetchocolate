-- =====================================================================
-- PLANET CHOCOLATE: banco de dados do cardápio e do painel (Supabase)
-- Cole tudo no SQL Editor e clique em Run. Pode rodar mais de uma vez:
-- não apaga nada do que já foi salvo.
-- Depois deste, rode também o banco/financeiro.sql (Financeiro, Pix pelo site e Relatórios)
-- e o banco/operadoras.sql (login das operadoras, página /operadora).
-- =====================================================================

-- Envio dos eventos do pixel pelo servidor (API de Conversões da Meta)
do $$ begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net indisponivel: os eventos saem so pelo navegador';
end $$;

-- ---------- tabelas ----------
create table if not exists public.pc_config (
  chave text primary key, valor jsonb not null, atualizado timestamptz not null default now());
create table if not exists public.pc_segredos (
  chave text primary key, valor text not null, atualizado timestamptz not null default now());
create table if not exists public.pc_equipe (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text, desde timestamptz not null default now());
-- papel: "dono" entra no painel do administrador; "operadora" só na página /operadora (pedidos)
alter table public.pc_equipe add column if not exists papel text not null default 'dono';
alter table public.pc_equipe add column if not exists nome text;
do $$ begin
  alter table public.pc_equipe add constraint pc_equipe_papel check (papel in ('dono', 'operadora'));
exception when duplicate_object then null;
end $$;
create table if not exists public.pc_pedidos (
  id bigint generated always as identity primary key,
  ref text unique,
  numero text not null,
  quando timestamptz not null default now(),
  tel_d text not null default '',
  status text not null default 'recebido',
  dados jsonb not null,
  atualizado timestamptz not null default now());
create index if not exists pc_pedidos_quando on public.pc_pedidos (quando desc);
create index if not exists pc_pedidos_tel on public.pc_pedidos (tel_d, quando desc);
create index if not exists pc_pedidos_atualizado on public.pc_pedidos (atualizado);
create table if not exists public.pc_checkouts (
  id text primary key,
  quando timestamptz not null default now(),
  tel_d text not null default '',
  dados jsonb not null default '{}'::jsonb,
  atualizado timestamptz not null default now());
create index if not exists pc_checkouts_atualizado on public.pc_checkouts (atualizado);
create table if not exists public.pc_eventos (
  id bigint generated always as identity primary key,
  t timestamptz not null default now(),
  ev text not null,
  v numeric not null default 0,
  an text not null default '',
  meta_req bigint, meta_status int, meta_resp text);
create index if not exists pc_eventos_t on public.pc_eventos (t);
create index if not exists pc_eventos_pendente on public.pc_eventos (meta_req) where meta_req is not null and meta_status is null;
-- ID do evento (o mesmo do navegador): o mesmo evento só conta e só vai para a Meta uma vez
alter table public.pc_eventos add column if not exists eid text;
create unique index if not exists pc_eventos_eid on public.pc_eventos (eid) where eid is not null;

-- Ninguém lê nem grava direto nas tabelas: só pelas funções abaixo.
alter table public.pc_config enable row level security;
alter table public.pc_segredos enable row level security;
alter table public.pc_equipe enable row level security;
alter table public.pc_pedidos enable row level security;
alter table public.pc_checkouts enable row level security;
alter table public.pc_eventos enable row level security;
revoke all on public.pc_config, public.pc_segredos, public.pc_equipe, public.pc_pedidos, public.pc_checkouts, public.pc_eventos from anon, authenticated;

-- ---------- ajudantes ----------
create or replace function public.pc_dig(t text) returns text
language sql immutable as $$
  select case when length(d) >= 12 and left(d, 2) = '55' then substr(d, 3) else d end
  from (select regexp_replace(coalesce(t, ''), '\D', '', 'g') as d) x;
$$;

create or replace function public.pc_iso(m timestamptz) returns text
language sql immutable as $$
  select to_char(m at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
$$;

create or replace function public.pc_sha(t text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(t, 'UTF8')), 'hex');
$$;

-- painel do administrador: só o dono
create or replace function public.pc_eh_equipe() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from pc_equipe where user_id = auth.uid() and papel = 'dono');
$$;

-- operação (pedidos): dono e operadora
create or replace function public.pc_eh_operacao() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from pc_equipe where user_id = auth.uid());
$$;

create or replace function public.pc_exigir_operacao() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not pc_eh_operacao() then
    raise exception 'sem_acesso' using errcode = '42501';
  end if;
end $$;

create or replace function public.pc_exigir_equipe() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not pc_eh_equipe() then
    raise exception 'sem_acesso' using errcode = '42501';
  end if;
end $$;

-- ---------- SITE (qualquer visitante) ----------
-- O que foi editado no painel: dados da loja e cardápio.
-- O banco/produtos-travados.sql refaz esta função com os produtos travados: rode ele depois deste.
create or replace function public.pc_site() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'loja', (select valor from pc_config where chave = 'loja'),
    'cardapio', (select valor from pc_config where chave = 'cardapio'));
$$;

-- Pedido confirmado no site.
create or replace function public.pc_pedido_novo(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb; agora timestamptz := now(); novo bigint;
begin
  if p is null or jsonb_typeof(p) <> 'object' or length(p::text) > 60000 then raise exception 'pedido_invalido'; end if;
  if coalesce(p->>'numero', '') = '' or jsonb_typeof(p->'itens') <> 'array' or jsonb_array_length(p->'itens') = 0 then raise exception 'pedido_invalido'; end if;
  if (select count(*) from pc_pedidos where quando > agora - interval '10 minutes') > 300 then raise exception 'muitos_pedidos'; end if;
  d := (p - 'ref' - 'id' - 'status' - 'horas' - 'quando' - 'tel_d' - 'fin' - 'manual')
       || jsonb_build_object('horas', jsonb_build_object('recebido', pc_iso(agora)), 'an', left(coalesce(p->>'an', ''), 60));
  insert into pc_pedidos (ref, numero, quando, tel_d, status, dados)
  values (nullif(left(p->>'ref', 60), ''), left(p->>'numero', 12), agora, pc_dig(p->>'tel'), 'recebido', d)
  on conflict (ref) do nothing
  returning id into novo;
  return jsonb_build_object('ok', true, 'id', novo);
end $$;

-- "Acompanhar pedido": em aberto nas últimas 24 h e finalizados nas últimas 2 h. Não devolve endereço.
create or replace function public.pc_pedidos_do_telefone(tel text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'numero', numero, 'tipo', dados->>'tipo', 'status', status, 'horas', dados->'horas', 'total', dados->'total',
      -- motoboy da Charlun: só o passo e a hora em que pegou o pedido (sem nome nem telefone dele)
      'moto', case when jsonb_typeof(dados->'entrega') = 'object' then jsonb_strip_nulls(jsonb_build_object(
        'status', dados->'entrega'->>'status',
        'pegou', (select min(e->>'em') from jsonb_array_elements(coalesce(dados->'entrega'->'eventos', '[]'::jsonb)) e
                  where e->>'tipo' in ('ORDER_PICKED', 'DELIVERY_ONGOING', 'ARRIVED_AT_CUSTOMER', 'ORDER_DELIVERED', 'DELIVERY_FINISHED')))) end,
      'itens', (select coalesce(jsonb_agg(jsonb_build_object('qtd', i->'qtd', 'nome', i->'nome')), '[]'::jsonb) from jsonb_array_elements(dados->'itens') i))
    order by quando desc), '[]'::jsonb)
  from pc_pedidos
  where length(pc_dig(tel)) >= 10 and tel_d = pc_dig(tel)
    and case when coalesce(dados->'horas'->>'cancelado', dados->'horas'->>'entregue') is not null
          then coalesce(dados->'horas'->>'cancelado', dados->'horas'->>'entregue')::timestamptz > now() - interval '2 hours'
          else quando > now() - interval '24 hours' end;
$$;

-- Finalização iniciada (vira carrinho abandonado se a pessoa não confirmar).
create or replace function public.pc_checkout(c jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare k text := left(coalesce(c->>'id', ''), 40); d jsonb;
begin
  if k = '' or length(c::text) > 20000 then return; end if;
  d := jsonb_strip_nulls(jsonb_build_object(
    'nome', left(c->>'nome', 80), 'tel', left(c->>'tel', 30), 'valor', c->'valor', 'itens', c->'itens', 'an', left(c->>'an', 60)));
  insert into pc_checkouts (id, tel_d, dados) values (k, pc_dig(c->>'tel'), d)
  on conflict (id) do update
    set tel_d = excluded.tel_d, dados = pc_checkouts.dados || (excluded.dados - 'an'), atualizado = now();
end $$;

-- O site marca "saiu" e "pedido"; a equipe também marca "já falei" e "tirar da lista".
create or replace function public.pc_checkout_marcar(k text, mudanca jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare permitidas text[] := array['saiu', 'pedido']; m jsonb;
begin
  if pc_eh_equipe() then permitidas := permitidas || array['contatado', 'tirado']; end if;
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into m from jsonb_each(coalesce(mudanca, '{}'::jsonb)) where key = any (permitidas);
  if m = '{}'::jsonb or length(m::text) > 600 then return; end if;
  update pc_checkouts set dados = dados || m, atualizado = now() where id = k;
end $$;

-- Manda o evento para a Meta pelo servidor, quando existe token salvo. O token nunca sai do banco.
create or replace function public.pc_meta_enviar(evento bigint, nome text, extra jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare token text; teste text; pixel text; cab jsonb; ip text; usuario jsonb; corpo jsonb; req bigint; fone text; nomes text[]; am jsonb; k text; ids jsonb := '[]'::jsonb;
begin
  select valor into token from pc_segredos where chave = 'meta_token';
  if coalesce(token, '') = '' then return; end if;
  select case jsonb_typeof(valor->'pixel_meta') when 'array' then valor->'pixel_meta'->>0 else valor->>'pixel_meta' end
    into pixel from pc_config where chave = 'loja';
  pixel := regexp_replace(coalesce(pixel, ''), '\D', '', 'g');
  if pixel = '' then return; end if;
  select valor into teste from pc_segredos where chave = 'meta_teste';
  cab := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  ip := trim(coalesce(cab->>'cf-connecting-ip', split_part(coalesce(cab->>'x-forwarded-for', ''), ',', 1)));
  -- IP e navegador do cliente (o pedido vem direto do celular dele), fbp e fbc (clique do anúncio)
  usuario := jsonb_strip_nulls(jsonb_build_object(
    'client_ip_address', nullif(ip, ''), 'client_user_agent', nullif(cab->>'user-agent', ''),
    'fbp', nullif(left(extra->>'fbp', 200), ''), 'fbc', nullif(left(extra->>'fbc', 300), '')));
  -- dados do cliente que o navegador já mandou em SHA-256 (os mesmos que foram no pixel): telefone, nome, cidade...
  am := case when jsonb_typeof(extra->'am') = 'object' then extra->'am' else '{}'::jsonb end;
  foreach k in array array['ph', 'fn', 'ln', 'ct', 'st', 'zp', 'country'] loop
    if coalesce(am->>k, '') ~ '^[0-9a-f]{64}$' then usuario := usuario || jsonb_build_object(k, jsonb_build_array(am->>k)); end if;
  end loop;
  if not usuario ? 'country' then usuario := usuario || jsonb_build_object('country', jsonb_build_array(pc_sha('br'))); end if;
  -- external_id: o telefone do cliente (quando já se sabe) e o código da visita
  if coalesce(am->>'external_id', '') ~ '^[0-9a-f]{64}$' then ids := ids || jsonb_build_array(am->>'external_id'); end if;
  if coalesce(extra->>'vid', '') <> '' then ids := ids || jsonb_build_array(pc_sha(left(extra->>'vid', 80))); end if;
  if jsonb_array_length(ids) > 0 then usuario := usuario || jsonb_build_object('external_id', ids); end if;
  -- navegador sem SHA-256: telefone e nome calculados aqui
  fone := pc_dig(extra->>'tel');
  if not usuario ? 'ph' and length(fone) between 10 and 11 then
    usuario := usuario || jsonb_build_object('ph', jsonb_build_array(pc_sha('55' || fone)));
  end if;
  nomes := regexp_split_to_array(lower(trim(coalesce(extra->>'nome', ''))), '\s+');
  if not usuario ? 'fn' and coalesce(nomes[1], '') <> '' then
    usuario := usuario || jsonb_build_object('fn', jsonb_build_array(pc_sha(nomes[1])));
    if array_length(nomes, 1) > 1 then
      usuario := usuario || jsonb_build_object('ln', jsonb_build_array(pc_sha(nomes[array_length(nomes, 1)])));
    end if;
  end if;
  corpo := jsonb_build_object('data', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
    'event_name', nome, 'event_time', extract(epoch from now())::bigint,
    'event_id', nullif(left(extra->>'id', 100), ''), 'action_source', 'website',
    'event_source_url', nullif(left(extra->>'url', 500), ''), 'user_data', usuario,
    'custom_data', case when jsonb_typeof(extra->'dados') = 'object' and length((extra->'dados')::text) < 8000 then extra->'dados' end))));
  if coalesce(teste, '') <> '' then corpo := corpo || jsonb_build_object('test_event_code', teste); end if;
  select net.http_post(
    url := 'https://graph.facebook.com/v24.0/' || pixel || '/events',
    body := corpo, params := jsonb_build_object('access_token', token),
    headers := '{"Content-Type": "application/json"}'::jsonb) into req;
  update pc_eventos set meta_req = req where id = evento;
end $$;

-- Anota o que a Meta respondeu para cada envio (aceito ou erro).
create or replace function public.pc_meta_sincronizar() returns void
language plpgsql security definer set search_path = public as $$
begin
  update pc_eventos e
     set meta_status = coalesce(r.status_code, 0),
         meta_resp = case when coalesce(r.status_code, 0) between 200 and 299 then null
                          else left(coalesce(nullif(r.content, ''), r.error_msg, 'sem resposta'), 400) end
    from net._http_response r
   where e.meta_req is not null and e.meta_status is null and r.id = e.meta_req;
exception when others then null;
end $$;

-- Os sete eventos do site: contam no painel e, com token, vão também para a Meta.
-- O mesmo ID de evento (o do navegador) só conta e só vai para a Meta uma vez: a compra de um pedido nunca sai duas vezes.
create or replace function public.pc_evento(nome text, quanto numeric default 0, origem text default '', extra jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare novo bigint; recentes int; id_ev text := nullif(left(coalesce(extra->>'id', ''), 100), '');
begin
  if nome not in ('PageView', 'ViewContent', 'AddToCart', 'InitiateCheckout', 'AddPaymentInfo', 'CarrinhoAbandonado', 'Purchase') then return; end if;
  select count(*) into recentes from pc_eventos where t > now() - interval '1 minute';
  if recentes > 3000 then return; end if;
  insert into pc_eventos (ev, v, an, eid) values (nome, coalesce(quanto, 0), left(coalesce(origem, ''), 60), id_ev)
  on conflict (eid) where eid is not null do nothing
  returning id into novo;
  if novo is null then return; end if;   -- esse evento já tinha chegado
  if recentes < 600 then
    begin
      perform pc_meta_sincronizar();
      perform pc_meta_enviar(novo, nome, coalesce(extra, '{}'::jsonb));
    exception when others then null;
    end;
  end if;
end $$;

-- ---------- PAINEL (só quem está em pc_equipe) ----------
create or replace function public.pc_painel() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare tk text;
begin
  perform pc_exigir_equipe();
  select valor into tk from pc_segredos where chave = 'meta_token';
  return jsonb_build_object(
    'loja', (select valor from pc_config where chave = 'loja'),
    'cardapio', (select valor from pc_config where chave = 'cardapio'),
    'anuncios', coalesce((select valor from pc_config where chave = 'anuncios'), '[]'::jsonb),
    'meta', jsonb_build_object(
      'token', coalesce(tk, '') <> '', 'final', right(coalesce(tk, ''), 4),
      'teste', coalesce((select valor from pc_segredos where chave = 'meta_teste'), '')));
end $$;

create or replace function public.pc_salvar(qual text, conteudo jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform pc_exigir_equipe();
  if qual not in ('loja', 'cardapio', 'anuncios') or conteudo is null then raise exception 'chave_invalida'; end if;
  insert into pc_config (chave, valor) values (qual, conteudo)
  on conflict (chave) do update set valor = excluded.valor, atualizado = now();
end $$;

-- Muda a etapa do pedido (ou cancela): dono e operadora. Voltar uma etapa apaga os horários das seguintes; "por" guarda quem mudou.
create or replace function public.pc_status(pedido bigint, novo text) returns void
language plpgsql security definer set search_path = public as $$
declare etapas text[] := array['recebido', 'producao', 'motoboy', 'entregue']; d jsonb; antigas jsonb; h jsonb; ate int; i int; agora text := pc_iso(now()); quem text;
begin
  perform pc_exigir_operacao();
  select dados into d from pc_pedidos where id = pedido for update;
  if d is null then raise exception 'pedido_nao_encontrado'; end if;
  antigas := coalesce(d->'horas', '{}'::jsonb);
  if novo = 'cancelado' then
    h := antigas || jsonb_build_object('cancelado', agora);
  else
    ate := array_position(etapas, novo);
    if ate is null then raise exception 'status_invalido'; end if;
    h := '{}'::jsonb;
    for i in 1..ate loop
      h := h || jsonb_build_object(etapas[i], coalesce(antigas->>etapas[i], agora));
    end loop;
  end if;
  select coalesce(nullif(trim(nome), ''), email) into quem from pc_equipe where user_id = auth.uid();
  update pc_pedidos
     set status = novo,
         dados = d || jsonb_build_object('horas', h, 'por', (case when jsonb_typeof(d->'por') = 'object' then d->'por' else '{}'::jsonb end) || jsonb_build_object(novo, left(coalesce(quem, ''), 80))),
         atualizado = now()
   where id = pedido;
end $$;

-- Token da API de Conversões e código de teste. null = não mexe; '' = apaga.
create or replace function public.pc_meta_token(token text default null, teste text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform pc_exigir_equipe();
  if token is not null then
    if trim(token) = '' then delete from pc_segredos where chave = 'meta_token';
    else insert into pc_segredos (chave, valor) values ('meta_token', trim(token))
         on conflict (chave) do update set valor = excluded.valor, atualizado = now();
    end if;
  end if;
  if teste is not null then
    if trim(teste) = '' then delete from pc_segredos where chave = 'meta_teste';
    else insert into pc_segredos (chave, valor) values ('meta_teste', left(trim(teste), 40))
         on conflict (chave) do update set valor = excluded.valor, atualizado = now();
    end if;
  end if;
  return (pc_painel())->'meta';
end $$;

-- Pedidos, finalizações e eventos. Sem data = carga inicial; com data = só o que mudou desde então.
create or replace function public.pc_movimento(a_partir timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare agora timestamptz := now();
begin
  perform pc_exigir_equipe();
  perform pc_meta_sincronizar();
  return jsonb_build_object(
    'agora', pc_iso(agora),
    'pedidos', coalesce((select jsonb_agg(x.j) from (
        select dados || jsonb_build_object('id', id::text, 'numero', numero, 'status', status, 'tel_d', tel_d, 'quando', pc_iso(quando)) as j
        from pc_pedidos
        where case when a_partir is null then quando > agora - interval '200 days' else atualizado > a_partir end
        order by quando desc limit 6000) x), '[]'::jsonb),
    'checkouts', coalesce((select jsonb_agg(x.j) from (
        select dados || jsonb_build_object('id', id, 'tel_d', tel_d, 'quando', pc_iso(quando)) as j
        from pc_checkouts
        where case when a_partir is null then quando > agora - interval '45 days' else atualizado > a_partir end
        order by quando desc limit 3000) x), '[]'::jsonb),
    'eventos', coalesce((select jsonb_agg(jsonb_build_object('h', pc_iso(g.hora), 't', pc_iso(g.ultimo), 'ev', g.ev, 'an', g.an, 'n', g.n, 'v', g.soma)) from (
        select date_trunc('hour', t) as hora, ev, an, count(*) as n, sum(v) as soma, max(t) as ultimo
        from pc_eventos
        where t >= case when a_partir is null then agora - interval '35 days' else date_trunc('hour', a_partir) end
        group by 1, 2, 3) g), '[]'::jsonb),
    'meta', (select jsonb_build_object(
        'ok', count(*) filter (where meta_status between 200 and 299),
        'erro', count(*) filter (where meta_status is not null and meta_status not between 200 and 299),
        'fila', count(*) filter (where meta_status is null),
        'ultimo_erro', (select meta_resp from pc_eventos where meta_resp is not null and t > agora - interval '24 hours' order by t desc limit 1))
      from pc_eventos where meta_req is not null and t > agora - interval '24 hours'));
end $$;

-- ---------- quem pode chamar o quê ----------
grant usage on schema public to anon, authenticated;
revoke execute on function public.pc_meta_enviar(bigint, text, jsonb) from public, anon, authenticated;
revoke execute on function public.pc_meta_sincronizar() from public, anon, authenticated;
grant execute on function public.pc_site(), public.pc_pedido_novo(jsonb), public.pc_pedidos_do_telefone(text), public.pc_checkout(jsonb),
  public.pc_checkout_marcar(text, jsonb), public.pc_evento(text, numeric, text, jsonb) to anon, authenticated;
grant execute on function public.pc_painel(), public.pc_salvar(text, jsonb), public.pc_status(bigint, text),
  public.pc_meta_token(text, text), public.pc_movimento(timestamptz), public.pc_eh_equipe(), public.pc_eh_operacao() to authenticated;

-- ---------- fotos enviadas pelo painel ----------
do $$ begin
  insert into storage.buckets (id, name, public) values ('pc-fotos', 'pc-fotos', true) on conflict (id) do nothing;
  drop policy if exists "pc_fotos_equipe_envia" on storage.objects;
  create policy "pc_fotos_equipe_envia" on storage.objects for insert to authenticated
    with check (bucket_id = 'pc-fotos' and public.pc_eh_equipe());
exception when others then
  raise notice 'armazenamento de fotos nao configurado: %', sqlerrm;
end $$;

-- ---------- quem entra no painel ----------
-- Na primeira vez, libera os usuários que já existem em Authentication > Users.
do $$ begin
  if not exists (select 1 from public.pc_equipe) then
    insert into public.pc_equipe (user_id, email) select id, email from auth.users;
  end if;
end $$;

notify pgrst, 'reload schema';

select coalesce(string_agg(email || ' (' || papel || ')', ', '), 'NINGUEM AINDA: crie o usuario em Authentication > Users e rode este SQL de novo') as "quem entra no painel"
from public.pc_equipe;
