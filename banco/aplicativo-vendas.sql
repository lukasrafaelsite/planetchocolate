-- =====================================================================
-- PLANET CHOCOLATE: aplicativo de vendas no celular do dono (planetchocolate.vercel.app/painel-vendas)
-- Rode depois do entregas.sql. Pode rodar mais de uma vez.
--
--   - Números do aplicativo: vendido hoje, nos últimos 7 dias, no mês e desde o começo; quantidade de
--     pedidos, média por pedido e itens mais saídos. Conta os pedidos CONCLUÍDOS (entregues ou retirados),
--     que é quando o dinheiro entra (o pagamento é sempre na entrega), no dia em que foram concluídos.
--   - Aviso no celular quando chega um pedido do site: "Novo Pedido! #nº · produtos · Valor".
--   - Aviso no celular quando um pedido do site é concluído: "Novo Pedido Concluído · Valor · Total do dia".
--     Quem manda o aviso é o servidor do site (/api/aviso). O banco chama o servidor sozinho (pg_net) e as
--     páginas da loja também chamam: cada aviso de cada pedido sai uma vez só (pc_avisos_novos e pc_avisos).
--   - As chaves de cada celular (pc_push) só o servidor do site lê, com o segredo dele.
-- =====================================================================

create table if not exists public.pc_push (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  user_id uuid references auth.users (id) on delete cascade,
  aparelho text not null default '',
  criado timestamptz not null default now(),
  usado timestamptz);
create table if not exists public.pc_avisos (
  pedido bigint primary key,
  em timestamptz not null default now(),
  enviados int not null default 0);
create table if not exists public.pc_avisos_novos (
  pedido bigint primary key,
  em timestamptz not null default now());
alter table public.pc_push enable row level security;
alter table public.pc_avisos enable row level security;
alter table public.pc_avisos_novos enable row level security;
revoke all on public.pc_push, public.pc_avisos, public.pc_avisos_novos from anon, authenticated;

-- ---------- ajudantes ----------
-- dia da loja: Rondônia, UTC-4 o ano todo (sem horário de verão)
create or replace function public.pc_dia_loja(t timestamptz) returns date
language sql immutable as $$
  select ((t at time zone 'UTC') - interval '4 hours')::date;
$$;

create or replace function public.pc_num_seguro(t text) returns numeric
language plpgsql immutable as $$
begin
  return coalesce(t::numeric, 0);
exception when others then return 0;
end $$;

-- quando o pedido foi concluído (horário de "entregue"; sem ele, a hora do pedido)
create or replace function public.pc_fim_pedido(d jsonb, q timestamptz) returns timestamptz
language plpgsql stable as $$
begin
  return coalesce((d->'horas'->>'entregue')::timestamptz, q);
exception when others then return q;
end $$;

-- números de um período (dias da loja, de "desde" até "ate"; sem "desde" = desde o começo).
-- Sem "security definer": só funciona chamada de dentro do pc_vendas_app.
create or replace function public.pc_vendas_periodo(desde date, ate date) returns jsonb
language sql stable set search_path = public as $$
  with c as (
    select dados, pc_num_seguro(dados->>'total') as total
    from pc_pedidos
    where status = 'entregue'
      and (desde is null or pc_dia_loja(pc_fim_pedido(dados, quando)) >= desde)
      and pc_dia_loja(pc_fim_pedido(dados, quando)) <= ate),
  it as (
    select trim(i->>'nome') as nome, sum(pc_num_seguro(i->>'qtd')) as qtd, sum(pc_num_seguro(i->>'qtd') * pc_num_seguro(i->>'unit')) as valor
    from c, jsonb_array_elements(case when jsonb_typeof(c.dados->'itens') = 'array' then c.dados->'itens' else '[]'::jsonb end) i
    where coalesce(trim(i->>'nome'), '') <> ''
    group by 1)
  select jsonb_build_object(
    'valor', coalesce((select sum(total) from c), 0),
    'pedidos', (select count(*) from c),
    'media', coalesce((select round(avg(total), 2) from c), 0),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('nome', x.nome, 'qtd', x.qtd, 'valor', round(x.valor, 2)) order by x.qtd desc, x.valor desc)
                       from (select * from it order by qtd desc, valor desc limit 10) x), '[]'::jsonb));
$$;

-- ---------- o aplicativo (só o dono) ----------
create or replace function public.pc_vendas_app() returns jsonb
language plpgsql security definer set search_path = public as $$
declare hoje date := pc_dia_loja(now());
begin
  perform pc_exigir_equipe();
  return jsonb_build_object(
    'agora', pc_iso(now()),
    'hoje', hoje,
    'periodos', jsonb_build_object(
      'hoje', pc_vendas_periodo(hoje, hoje),
      'semana', pc_vendas_periodo(hoje - 6, hoje),
      'mes', pc_vendas_periodo(date_trunc('month', hoje)::date, hoje),
      'tudo', pc_vendas_periodo(null, hoje)),
    -- pedidos ainda não concluídos (em análise, em produção, na rua)
    'andamento', (select jsonb_build_object('pedidos', count(*), 'valor', coalesce(sum(pc_num_seguro(dados->>'total')), 0))
                  from pc_pedidos where status in ('recebido', 'producao', 'motoboy') and quando > now() - interval '2 days'),
    'ultimos', coalesce((select jsonb_agg(x.j order by x.fim desc) from (
        select pc_fim_pedido(dados, quando) as fim,
               jsonb_build_object('numero', numero, 'nome', coalesce(dados->>'nome', ''), 'total', pc_num_seguro(dados->>'total'),
                                  'quando', pc_iso(pc_fim_pedido(dados, quando)), 'balcao', coalesce(dados->>'manual', '') = 'true') as j
        from pc_pedidos
        where status = 'entregue' and pc_dia_loja(pc_fim_pedido(dados, quando)) = hoje
        order by 1 desc limit 8) x), '[]'::jsonb),
    'avisos', (select count(*) from pc_push));
end $$;

-- ---------- celulares que recebem o aviso (o dono liga no aplicativo) ----------
create or replace function public.pc_push_salvar(sub jsonb, aparelho text default '') returns int
language plpgsql security definer set search_path = public as $$
declare ep text := sub->>'endpoint'; k1 text := sub->'keys'->>'p256dh'; k2 text := sub->'keys'->>'auth';
begin
  perform pc_exigir_equipe();
  if ep is null or ep !~ '^https://' or length(ep) > 1200
     or coalesce(length(k1), 0) not between 40 and 200 or coalesce(length(k2), 0) not between 10 and 64 then
    raise exception 'inscricao_invalida';
  end if;
  insert into pc_push (endpoint, p256dh, auth, user_id, aparelho)
  values (ep, k1, k2, auth.uid(), left(coalesce(aparelho, ''), 80))
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id, aparelho = excluded.aparelho;
  return (select count(*) from pc_push);
end $$;

create or replace function public.pc_push_apagar(qual text) returns int
language plpgsql security definer set search_path = public as $$
begin
  perform pc_exigir_equipe();
  delete from pc_push where endpoint = qual;
  return (select count(*) from pc_push);
end $$;

create or replace function public.pc_push_lista() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform pc_exigir_equipe();
  return coalesce((select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'aparelho', aparelho, 'criado', pc_iso(criado),
                                                       'usado', case when usado is null then null else pc_iso(usado) end,
                                                       'meu', user_id is not distinct from auth.uid()) order by criado desc)
                   from pc_push), '[]'::jsonb);
end $$;

-- ---------- servidor do site (com o segredo dele) ----------
-- total concluído no dia e os celulares para avisar
create or replace function public.pc_aviso_dados(segredo text, dia date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d date := coalesce(dia, pc_dia_loja(now()));
begin
  perform pc_exigir_servidor(segredo);
  return (select jsonb_build_object('dia_total', coalesce(sum(pc_num_seguro(dados->>'total')), 0), 'dia_qtd', count(*))
          from pc_pedidos where status = 'entregue' and pc_dia_loja(pc_fim_pedido(dados, quando)) = d)
    || jsonb_build_object('subs', coalesce((select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)) from pc_push), '[]'::jsonb));
end $$;

-- pedido concluído: diz se o aviso deve sair (uma vez só por pedido; venda de balcão não avisa)
create or replace function public.pc_aviso_preparar(segredo text, pedido bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x record; fim timestamptz; n int;
begin
  perform pc_exigir_servidor(segredo);
  select id, numero, status, dados, quando into x from pc_pedidos where id = pedido;
  if not found or x.status <> 'entregue' then return jsonb_build_object('enviar', false, 'motivo', 'nao_concluido'); end if;
  if coalesce(x.dados->>'manual', '') = 'true' then return jsonb_build_object('enviar', false, 'motivo', 'balcao'); end if;
  fim := pc_fim_pedido(x.dados, x.quando);
  if fim < now() - interval '12 hours' then return jsonb_build_object('enviar', false, 'motivo', 'antigo'); end if;
  insert into pc_avisos (pedido) values (x.id) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('enviar', false, 'motivo', 'ja_avisado'); end if;
  return jsonb_build_object('enviar', true, 'numero', x.numero, 'valor', pc_num_seguro(x.dados->>'total'))
    || pc_aviso_dados(segredo, pc_dia_loja(fim));
end $$;

-- pedido novo do site: diz se o aviso "Novo Pedido!" deve sair (uma vez só, nos primeiros 30 min; balcão não avisa)
create or replace function public.pc_aviso_novo_preparar(segredo text, pedido bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x record; n int;
begin
  perform pc_exigir_servidor(segredo);
  select id, numero, status, dados, quando into x from pc_pedidos where id = pedido;
  if not found or x.status = 'cancelado' then return jsonb_build_object('enviar', false, 'motivo', 'nao_encontrado'); end if;
  if coalesce(x.dados->>'manual', '') = 'true' then return jsonb_build_object('enviar', false, 'motivo', 'balcao'); end if;
  if x.quando < now() - interval '30 minutes' then return jsonb_build_object('enviar', false, 'motivo', 'antigo'); end if;
  insert into pc_avisos_novos (pedido) values (x.id) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('enviar', false, 'motivo', 'ja_avisado'); end if;
  return jsonb_build_object('enviar', true, 'numero', x.numero, 'valor', pc_num_seguro(x.dados->>'total'),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('qtd', pc_num_seguro(e.i->>'qtd'), 'nome', trim(coalesce(e.i->>'nome', ''))) order by e.o)
                       from jsonb_array_elements(case when jsonb_typeof(x.dados->'itens') = 'array' then x.dados->'itens' else '[]'::jsonb end) with ordinality as e(i, o)), '[]'::jsonb),
    'subs', pc_aviso_dados(segredo)->'subs');
end $$;

-- depois de mandar: marca os celulares que receberam e tira os que não existem mais
drop function if exists public.pc_aviso_resultado(text, text[], text[], bigint);
create or replace function public.pc_aviso_resultado(segredo text, entregues jsonb, mortos jsonb, pedido bigint default null) returns void
language plpgsql security definer set search_path = public as $$
declare ok text[] := array(select jsonb_array_elements_text(case when jsonb_typeof(entregues) = 'array' then entregues else '[]'::jsonb end));
        fora text[] := array(select jsonb_array_elements_text(case when jsonb_typeof(mortos) = 'array' then mortos else '[]'::jsonb end));
begin
  perform pc_exigir_servidor(segredo);
  update pc_push set usado = now() where endpoint = any(ok);
  delete from pc_push where endpoint = any(fora);
  if pc_aviso_resultado.pedido is not null then
    update pc_avisos set enviados = coalesce(array_length(ok, 1), 0) where pc_avisos.pedido = pc_aviso_resultado.pedido;
  end if;
end $$;

-- ---------- o banco avisa o servidor quando um pedido é concluído (pg_net) ----------
do $$ begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net indisponível (%): o aviso sai pelas páginas da loja e pelo aviso da Charlun.', sqlerrm;
end $$;

insert into pc_config (chave, valor) values ('aviso', jsonb_build_object('url', 'https://planetchocolate.vercel.app/api/aviso'))
on conflict (chave) do nothing;

create or replace function public.pc_pedido_concluido() returns trigger
language plpgsql security definer set search_path = public as $$
declare u text;
begin
  if new.status = 'entregue' and old.status is distinct from 'entregue' and coalesce(new.dados->>'manual', '') <> 'true' then
    begin
      select valor->>'url' into u from pc_config where chave = 'aviso';
      perform net.http_post(url := coalesce(u, 'https://planetchocolate.vercel.app/api/aviso'),
                            body := jsonb_build_object('acao', 'concluido', 'pedido', new.id),
                            headers := '{"Content-Type": "application/json"}'::jsonb,
                            timeout_milliseconds := 8000);
    exception when others then null;   -- sem pg_net: o aviso sai pelas páginas da loja
    end;
  end if;
  return new;
end $$;
drop trigger if exists pc_pedido_concluido on public.pc_pedidos;
create trigger pc_pedido_concluido after update of status on public.pc_pedidos
  for each row execute function public.pc_pedido_concluido();

-- pedido novo do site (venda de balcão não avisa)
create or replace function public.pc_pedido_chegou() returns trigger
language plpgsql security definer set search_path = public as $$
declare u text;
begin
  if coalesce(new.dados->>'manual', '') <> 'true' and new.status <> 'cancelado' then
    begin
      select valor->>'url' into u from pc_config where chave = 'aviso';
      perform net.http_post(url := coalesce(u, 'https://planetchocolate.vercel.app/api/aviso'),
                            body := jsonb_build_object('acao', 'novo', 'pedido', new.id),
                            headers := '{"Content-Type": "application/json"}'::jsonb,
                            timeout_milliseconds := 8000);
    exception when others then null;   -- sem pg_net: o aviso sai pelo site do cliente
    end;
  end if;
  return new;
end $$;
drop trigger if exists pc_pedido_chegou on public.pc_pedidos;
create trigger pc_pedido_chegou after insert on public.pc_pedidos
  for each row execute function public.pc_pedido_chegou();

-- ---------- quem pode chamar o quê ----------
revoke execute on function public.pc_vendas_periodo(date, date) from public, anon, authenticated;
revoke execute on function public.pc_pedido_concluido(), public.pc_pedido_chegou() from public, anon, authenticated;
revoke execute on function public.pc_vendas_app(), public.pc_push_salvar(jsonb, text), public.pc_push_apagar(text), public.pc_push_lista() from public, anon;
grant execute on function public.pc_vendas_app(), public.pc_push_salvar(jsonb, text), public.pc_push_apagar(text), public.pc_push_lista() to authenticated;
revoke execute on function public.pc_aviso_dados(text, date), public.pc_aviso_preparar(text, bigint), public.pc_aviso_novo_preparar(text, bigint), public.pc_aviso_resultado(text, jsonb, jsonb, bigint) from public;
grant execute on function public.pc_aviso_dados(text, date), public.pc_aviso_preparar(text, bigint), public.pc_aviso_novo_preparar(text, bigint), public.pc_aviso_resultado(text, jsonb, jsonb, bigint) to anon, authenticated;

select 'aplicativo de vendas pronto' as resultado,
       (select count(*) from public.pc_push) as celulares_com_aviso,
       exists (select 1 from pg_extension where extname = 'pg_net') as banco_avisa_sozinho;
