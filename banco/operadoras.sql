-- =====================================================================
-- PLANET CHOCOLATE: login das operadoras (página /operadora)
-- Rode depois do instalar.sql e do financeiro.sql. Pode rodar mais de uma vez:
-- não apaga nada do que já foi salvo.
--
-- Quem já entra no painel continua como "dono" e vê tudo.
-- A "operadora" entra só na página /operadora: vê os pedidos dos últimos 3 dias,
-- muda a etapa, imprime e marca produto esgotado. O painel do administrador
-- (Financeiro, Loja, Cardápio, Meta, Relatórios, Clientes) recusa a entrada dela.
-- Para criar uma operadora, use o banco/criar-operadora.sql.
-- =====================================================================

-- ---------- papel de cada pessoa da equipe ----------
alter table public.pc_equipe add column if not exists papel text not null default 'dono';
alter table public.pc_equipe add column if not exists nome text;
do $$ begin
  alter table public.pc_equipe add constraint pc_equipe_papel check (papel in ('dono', 'operadora'));
exception when duplicate_object then null;
end $$;

-- Painel do administrador: só o dono.
create or replace function public.pc_eh_equipe() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from pc_equipe where user_id = auth.uid() and papel = 'dono');
$$;

-- Operação (pedidos): dono e operadora.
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

-- ---------- etapa do pedido: dono e operadora; guarda quem mudou ----------
-- Voltar uma etapa apaga os horários das seguintes.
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

-- ---------- Pix pelo site: a página das operadoras também confere se o Pix caiu ----------
create or replace function public.pc_pix_conferir() returns int
language plpgsql security definer set search_path = public as $$
declare x record; n int := 0;
begin
  perform pc_exigir_operacao();
  for x in select pedido from pc_pix where pago_em is null and erro is null and criado > now() - interval '3 hours' order by criado desc limit 20 loop
    perform pc_pix_avancar(x.pedido, 15);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- o que a página das operadoras lê ----------
-- Sem data = carga inicial; com data = só o que mudou desde então.
-- Pedidos dos últimos 3 dias (sem as vendas lançadas à mão no Financeiro) e, do dinheiro, só se está pago ou esperando o Pix.
-- O banco/produtos-travados.sql refaz esta função com os produtos travados: rode ele depois deste.
create or replace function public.pc_operacao(a_partir timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare agora timestamptz := now(); eu record; l record; c record;
begin
  perform pc_exigir_operacao();
  select email, papel, nome into eu from pc_equipe where user_id = auth.uid();
  select valor, atualizado into l from pc_config where chave = 'loja';
  select valor, atualizado into c from pc_config where chave = 'cardapio';
  return jsonb_build_object(
    'agora', pc_iso(agora),
    'quem', jsonb_build_object('email', eu.email, 'papel', eu.papel, 'nome', coalesce(eu.nome, '')),
    'loja', case when l.valor is not null and (a_partir is null or l.atualizado > a_partir) then jsonb_strip_nulls(jsonb_build_object(
        'nome', l.valor->'nome', 'logo', l.valor->'logo', 'logo_topo', l.valor->'logo_topo', 'whatsapp', l.valor->'whatsapp',
        'horarios', l.valor->'horarios', 'tempo_entrega', l.valor->'tempo_entrega', 'tempo_retirada', l.valor->'tempo_retirada',
        'endereco', l.valor->'endereco', 'bairros', l.valor->'bairros')) end,
    'cardapio', case when c.valor is not null and (a_partir is null or c.atualizado > a_partir) then c.valor end,
    'pedidos', coalesce((select jsonb_agg(x.j) from (
        select (dados - 'fin') || jsonb_build_object('id', id::text, 'numero', numero, 'status', status, 'tel_d', tel_d, 'quando', pc_iso(quando),
                 'fin', jsonb_strip_nulls(jsonb_build_object('espera', dados->'fin'->'espera', 'recebido', dados->'fin'->'recebido',
                   'forma', dados->'fin'->'forma', 'valor', dados->'fin'->'valor', 'aberto', dados->'fin'->'aberto'))) as j
        from pc_pedidos
        where quando > agora - interval '3 days' and coalesce(dados->>'manual', '') <> 'true'
          and (a_partir is null or atualizado > a_partir)
        order by quando desc limit 1500) x), '[]'::jsonb));
end $$;

-- ---------- produto esgotado (some do cardápio do site até voltar) ----------
-- "produto" é o código do produto; produto sem código é achado pelo nome.
create or replace function public.pc_pausar(produto text, pausar boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; novo jsonb; achou boolean;
begin
  perform pc_exigir_operacao();
  if coalesce(produto, '') = '' then raise exception 'produto_invalido'; end if;
  select valor into c from pc_config where chave = 'cardapio' for update;
  if c is null or jsonb_typeof(c) <> 'array' then raise exception 'cardapio_nao_salvo'; end if;
  select exists (
    select 1 from jsonb_array_elements(c) cat,
      jsonb_array_elements(case when jsonb_typeof(cat->'produtos') = 'array' then cat->'produtos' else '[]'::jsonb end) p
    where p->>'id' = produto or (coalesce(p->>'id', '') = '' and p->>'nome' = produto)) into achou;
  if not achou then raise exception 'produto_nao_encontrado'; end if;
  select jsonb_agg(case when jsonb_typeof(cat->'produtos') = 'array' then jsonb_set(cat, '{produtos}', (
      select coalesce(jsonb_agg(
        case when p->>'id' = produto or (coalesce(p->>'id', '') = '' and p->>'nome' = produto)
             then (case when pausar then p || '{"pausado": true}'::jsonb else p - 'pausado' end)
             else p end order by o), '[]'::jsonb)
      from jsonb_array_elements(cat->'produtos') with ordinality as x(p, o))) else cat end order by co)
    into novo
    from jsonb_array_elements(c) with ordinality as y(cat, co);
  update pc_config set valor = novo, atualizado = now() where chave = 'cardapio';
  return jsonb_build_object('produto', produto, 'pausado', pausar);
end $$;

-- ---------- quem pode chamar ----------
grant execute on function public.pc_operacao(timestamptz), public.pc_pausar(text, boolean), public.pc_eh_operacao(),
  public.pc_status(bigint, text), public.pc_pix_conferir() to authenticated;

notify pgrst, 'reload schema';

select email as "e-mail", papel, coalesce(nome, '') as nome from public.pc_equipe order by papel, email;
