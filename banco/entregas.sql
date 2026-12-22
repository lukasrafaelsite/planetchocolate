-- =====================================================================
-- PLANET CHOCOLATE: motoboy pela Charlun (plataforma Machine), no padrão Open Delivery – Logística
-- Rode depois do programa.sql. Pode rodar mais de uma vez.
--
-- Como funciona:
--   1. O painel gera o "ID da plataforma (Merchant ID)" da loja. Ele vai, junto com a URL do Webhook,
--      para a Charlun (Configurações > Integrações > Open Delivery > Integrar nova loja).
--   2. A Charlun devolve o Client ID e o Client Secret: o dono cola no painel (área Motoboy).
--   3. O botão "Chamar motoboy" (ou o aceite do pedido, se ligado) pede a entrega à Charlun pelo
--      servidor do site (/api/entrega). A Charlun avisa cada passo em /api/opendelivery/... e o
--      pedido mostra o motoboy; quando ele pega, o pedido vai para "saiu"; quando entrega, "entregue".
-- O Client Secret fica só no banco (pc_segredos) e no servidor do site: nunca volta para o navegador.
-- =====================================================================

-- o servidor do site (Vercel) prova quem é com um segredo; aqui fica só o hash SHA-256 dele
insert into pc_segredos (chave, valor) values ('servidor_hash', 'f92287f51ea7a8d07af35b13044b01247a0c9fcc5484d68fec11a3f7121fdb02')
on conflict (chave) do update set valor = excluded.valor, atualizado = now();

-- ID da loja para a Charlun (Merchant ID): fixo, para já poder mandar antes de abrir o painel. Não muda se já existir.
insert into pc_config (chave, valor) values ('entrega', jsonb_build_object('merchant_id', 'c182a178-f4c9-4cae-a34f-37eef5376bed', 'auto', true,
  'base_url', 'https://api.taximachine.com.br/integra/delivery/opendelivery'))
on conflict (chave) do nothing;

create or replace function public.pc_servidor_ok(segredo text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(length(segredo) >= 32
    and encode(sha256(convert_to(segredo, 'UTF8')), 'hex') = (select valor from pc_segredos where chave = 'servidor_hash'), false);
$$;

create or replace function public.pc_exigir_servidor(segredo text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not pc_servidor_ok(segredo) then raise exception 'sem_acesso' using errcode = '42501'; end if;
end $$;

-- ---------- configuração (área Motoboy) ----------
-- ler: dono e operadora (a operadora só vê se está ligado); mudar: só o dono.
-- mudanca: { coleta: {rua, numero, bairro, cidade, uf, cep, complemento}, auto: bool, espera: minutos (0 = na hora), base_url,
--            client_id, client_secret }  (client_id vazio = desligar e apagar as credenciais)
create or replace function public.pc_entrega_config(mudanca jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; s jsonb;
begin
  perform pc_exigir_operacao();
  select valor into c from pc_config where chave = 'entrega';
  if c is null or coalesce(c->>'merchant_id', '') = '' then
    c := coalesce(c, '{}'::jsonb) || jsonb_build_object('merchant_id', gen_random_uuid()::text, 'auto', true,
      'base_url', 'https://api.taximachine.com.br/integra/delivery/opendelivery');
    insert into pc_config (chave, valor) values ('entrega', c)
    on conflict (chave) do update set valor = excluded.valor, atualizado = now();
  end if;
  if mudanca is not null then
    perform pc_exigir_equipe();
    if jsonb_typeof(mudanca->'coleta') = 'object' then
      c := c || jsonb_build_object('coleta', coalesce(c->'coleta', '{}'::jsonb) || (select jsonb_object_agg(k, left(trim(mudanca->'coleta'->>k), 120))
        from unnest(array['rua', 'numero', 'bairro', 'cidade', 'uf', 'cep', 'complemento']) k));
    end if;
    if mudanca ? 'auto' then c := c || jsonb_build_object('auto', coalesce((mudanca->>'auto')::boolean, false)); end if;
    if mudanca ? 'espera' then c := c || jsonb_build_object('espera', least(90, greatest(0, coalesce((mudanca->>'espera')::int, 0)))); end if;
    if mudanca ? 'aceite_min' then c := c || jsonb_build_object('aceite_min', least(60, greatest(1, coalesce((mudanca->>'aceite_min')::int, 5)))); end if;
    if coalesce(mudanca->>'base_url', '') like 'https://%' then c := c || jsonb_build_object('base_url', rtrim(left(mudanca->>'base_url', 200), '/')); end if;
    if mudanca ? 'client_id' then
      if trim(coalesce(mudanca->>'client_id', '')) = '' then
        delete from pc_segredos where chave = 'charlun';
      else
        if trim(coalesce(mudanca->>'client_secret', '')) = '' then raise exception 'falta_client_secret'; end if;
        insert into pc_segredos (chave, valor) values ('charlun', jsonb_build_object(
            'client_id', left(trim(mudanca->>'client_id'), 200), 'client_secret', left(trim(mudanca->>'client_secret'), 300))::text)
        on conflict (chave) do update set valor = excluded.valor, atualizado = now();
      end if;
    end if;
    update pc_config set valor = c, atualizado = now() where chave = 'entrega';
  end if;
  select valor::jsonb into s from pc_segredos where chave = 'charlun';
  return c || jsonb_build_object('ligado', s is not null,
    'client_id_fim', case when s is null then null else right(s->>'client_id', 4) end,
    'pode_mudar', pc_eh_equipe());
end $$;

-- ---------- só o servidor do site ----------
-- credenciais + configuração + loja + o pedido (pelo id do banco ou pelo orderId enviado à Charlun)
create or replace function public.pc_entrega_servidor(segredo text, pedido bigint default null, ordem text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; s jsonb; l jsonb; pj jsonb; alvo bigint := pedido;
begin
  perform pc_exigir_servidor(segredo);
  if alvo is null and ordem ~ '^[0-9]+(-[0-9]+)?$' then alvo := split_part(ordem, '-', 1)::bigint; end if;
  select valor into c from pc_config where chave = 'entrega';
  select valor::jsonb into s from pc_segredos where chave = 'charlun';
  select jsonb_build_object('nome', valor->>'nome', 'whatsapp', valor->>'whatsapp', 'endereco', valor->>'endereco', 'cidade', valor->>'cidade')
    into l from pc_config where chave = 'loja';
  if alvo is not null then
    select dados || jsonb_build_object('id', id::text, 'numero', numero, 'status', status, 'quando', pc_iso(quando)) into pj from pc_pedidos where id = alvo;
  end if;
  return jsonb_build_object('config', c, 'credenciais', s, 'loja', l, 'pedido', pj);
end $$;

-- guarda o andamento da entrega no pedido (dados.entrega) e, quando o motoboy pega ou entrega, avança a etapa
create or replace function public.pc_entrega_marcar(segredo text, pedido bigint, info jsonb, etapa text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d jsonb; st text; e jsonb; ev jsonb; etapas text[] := array['recebido', 'producao', 'motoboy', 'entregue'];
        h jsonb; antigas jsonb; ate int; i int; agora text := pc_iso(now());
begin
  perform pc_exigir_servidor(segredo);
  select dados, status into d, st from pc_pedidos where id = pedido for update;
  if d is null then raise exception 'pedido_nao_encontrado'; end if;
  e := case when jsonb_typeof(d->'entrega') = 'object' then d->'entrega' else '{}'::jsonb end;
  -- histórico curto: os 20 últimos passos
  ev := coalesce(e->'eventos', '[]'::jsonb);
  if info ? 'evento' then
    ev := ev || jsonb_build_array(info->'evento');
    if jsonb_array_length(ev) > 20 then ev := (select jsonb_agg(x order by n) from (select x, n from jsonb_array_elements(ev) with ordinality t(x, n) order by n desc limit 20) z); end if;
  end if;
  e := e || (info - 'evento') || jsonb_build_object('eventos', ev, 'atualizado', agora);
  d := d || jsonb_build_object('entrega', e);
  -- etapa: só para a frente, nunca em pedido cancelado ou já entregue
  if etapa in ('motoboy', 'entregue') and st not in ('cancelado', 'entregue')
     and array_position(etapas, etapa) > coalesce(array_position(etapas, st), 0) then
    antigas := coalesce(d->'horas', '{}'::jsonb);
    ate := array_position(etapas, etapa); h := '{}'::jsonb;
    for i in 1..ate loop h := h || jsonb_build_object(etapas[i], coalesce(antigas->>etapas[i], agora)); end loop;
    d := d || jsonb_build_object('horas', h, 'por', (case when jsonb_typeof(d->'por') = 'object' then d->'por' else '{}'::jsonb end) || jsonb_build_object(etapa, 'Charlun'));
    st := etapa;
  end if;
  update pc_pedidos set dados = d, status = st, atualizado = now() where id = pedido;
  return jsonb_build_object('status', st, 'entrega', e);
end $$;

-- quem está pedindo o motoboy (o servidor confere a entrada da operadora antes de falar com a Charlun)
create or replace function public.pc_entrega_quem() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare eu record;
begin
  perform pc_exigir_operacao();
  select email, papel, nome into eu from pc_equipe where user_id = auth.uid();
  return jsonb_build_object('email', eu.email, 'papel', eu.papel, 'nome', coalesce(nullif(trim(eu.nome), ''), eu.email));
end $$;

-- ---------- Em análise há X minutos sem ninguém aceitar (pc_config entrega.aceite_min, padrão 5): passa sozinho para Em produção ----------
-- Quem chama é a página das operadoras (ou o aplicativo da loja), a cada leitura; o tempo é conferido pelo relógio do banco.
-- Pedido esperando o Pix pelo site não passa (o cliente ainda pode desistir).
create or replace function public.pc_aceitar_sozinho(pedido bigint) returns boolean
language plpgsql security definer set search_path = public as $$
declare d jsonb; st text; q timestamptz; h jsonb;
        lim int := least(60, greatest(1, coalesce((select (valor->>'aceite_min')::int from pc_config where chave = 'entrega'), 5)));
begin
  perform pc_exigir_operacao();
  select dados, status, quando into d, st, q from pc_pedidos where id = pedido for update;
  if d is null or st <> 'recebido' or q > now() - make_interval(mins => lim) then return false; end if;
  if d->'fin'->>'espera' = 'pix' and coalesce(d->'fin'->>'recebido', '') = '' then return false; end if;
  h := coalesce(d->'horas', '{}'::jsonb);
  h := h || jsonb_build_object('recebido', coalesce(h->>'recebido', pc_iso(q)), 'producao', pc_iso(now()));
  update pc_pedidos
     set status = 'producao',
         dados = d || jsonb_build_object('horas', h, 'por', (case when jsonb_typeof(d->'por') = 'object' then d->'por' else '{}'::jsonb end) || jsonb_build_object('producao', 'Sozinho (' || lim || ' min)')),
         atualizado = now()
   where id = pedido;
  return true;
end $$;
revoke execute on function public.pc_aceitar_sozinho(bigint) from public, anon;
grant execute on function public.pc_aceitar_sozinho(bigint) to authenticated;

revoke execute on function public.pc_servidor_ok(text), public.pc_exigir_servidor(text) from public, anon, authenticated;
revoke execute on function public.pc_entrega_config(jsonb), public.pc_entrega_quem() from public, anon;
grant execute on function public.pc_entrega_config(jsonb), public.pc_entrega_quem() to authenticated;
-- o servidor do site entra como anônimo e prova quem é pelo segredo (conferido dentro de cada função)
grant execute on function public.pc_entrega_servidor(text, bigint, text), public.pc_entrega_marcar(text, bigint, jsonb, text) to anon, authenticated;

notify pgrst, 'reload schema';

select 'motoboy pela Charlun pronto' as resultado;
