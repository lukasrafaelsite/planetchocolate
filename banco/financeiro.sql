-- =====================================================================
-- PLANET CHOCOLATE: Financeiro, Pix pelo site (Asaas) e Relatórios
-- Rode DEPOIS do instalar.sql. Cole tudo no SQL Editor e clique em Run.
-- Depois dele, rode o banco/operadoras.sql (login das operadoras).
-- Pode rodar mais de uma vez: não apaga nada do que já foi salvo.
-- =====================================================================

-- As chamadas ao Asaas saem pelo servidor (a chave nunca vai para o site).
do $$ begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net indisponivel: o Pix pelo site nao funciona sem ele';
end $$;

-- ---------- cobranças Pix criadas para os pedidos ----------
create table if not exists public.pc_pix (
  pedido bigint primary key references public.pc_pedidos (id) on delete cascade,
  valor numeric not null,
  req_cria bigint,                 -- pedido de criação do QR Code (fila do pg_net)
  qr text, payload text, imagem text, expira timestamptz,
  erro text,
  req_conf bigint, conferido timestamptz,   -- última consulta de pagamento
  pago_em timestamptz, pagamento text,
  criado timestamptz not null default now());
create index if not exists pc_pix_abertos on public.pc_pix (criado) where pago_em is null;
alter table public.pc_pix enable row level security;
revoke all on public.pc_pix from anon, authenticated;

-- ---------- pedido do site: o cliente não consegue marcar o próprio pedido como pago ----------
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

-- ---------- conversa com o Asaas (só o servidor usa) ----------
-- Coloca a chamada na fila e devolve o número dela. Chave de teste ($aact_hmlg_) vai para o ambiente de teste.
create or replace function public.pc_asaas_pedir(metodo text, caminho text, corpo jsonb default null, consulta jsonb default '{}'::jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare tk text; base text; cab jsonb; req bigint;
begin
  select valor into tk from pc_segredos where chave = 'asaas_chave';
  if coalesce(tk, '') = '' then return null; end if;
  base := case when left(tk, 11) = '$aact_hmlg_' then 'https://api-sandbox.asaas.com/v3' else 'https://api.asaas.com/v3' end;
  cab := jsonb_build_object('access_token', tk, 'Content-Type', 'application/json', 'User-Agent', 'cardapio-delivery/1.0');
  if metodo = 'GET' then
    select net.http_get(url := base || caminho, params := coalesce(consulta, '{}'::jsonb), headers := cab, timeout_milliseconds := 15000) into req;
  else
    select net.http_post(url := base || caminho, body := coalesce(corpo, '{}'::jsonb), params := '{}'::jsonb, headers := cab, timeout_milliseconds := 15000) into req;
  end if;
  return req;
end $$;

-- Lê a resposta de uma chamada da fila (se já chegou).
create or replace function public.pc_net_resposta(req bigint, out chegou boolean, out situacao int, out corpo jsonb, out texto text)
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  chegou := false;
  if req is null then return; end if;
  select status_code, content, timed_out, error_msg into r from net._http_response where id = req;
  if not found then return; end if;
  chegou := true;
  situacao := coalesce(r.status_code, 0);
  texto := left(coalesce(nullif(r.content, ''), nullif(r.error_msg, ''), 'sem resposta'), 600);
  begin corpo := r.content::jsonb; exception when others then corpo := null; end;
end $$;

-- Situação da conta Asaas: saldo e chave Pix. "atualizar" pede os dois de novo ao Asaas.
create or replace function public.pc_asaas_estado(atualizar boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tk text; e jsonb; antes jsonb; r record; ativa jsonb; velho boolean;
begin
  select valor into tk from pc_segredos where chave = 'asaas_chave';
  if coalesce(tk, '') = '' then return jsonb_build_object('ligado', false); end if;
  e := coalesce((select valor from pc_config where chave = 'asaas'), '{}'::jsonb);
  antes := e;
  velho := coalesce((e->>'pedido_em')::timestamptz, now() - interval '1 hour') < now() - interval '40 seconds';

  if e ? 'req_saldo' then
    select * into r from pc_net_resposta((e->>'req_saldo')::bigint);
    if r.chegou then
      if r.situacao between 200 and 299 and r.corpo ? 'balance' then
        e := (e - 'req_saldo' - 'erro') || jsonb_build_object('ok', true, 'saldo', r.corpo->'balance', 'saldo_em', pc_iso(now()));
      else
        e := (e - 'req_saldo') || jsonb_build_object('ok', false, 'erro', left(coalesce(r.corpo->'errors'->0->>'description', r.texto, 'O Asaas não respondeu.'), 300));
      end if;
    elsif velho then
      e := (e - 'req_saldo') || jsonb_build_object('ok', false, 'erro', 'O Asaas não respondeu. Tente de novo.');
    end if;
  end if;

  if e ? 'req_chaves' then
    select * into r from pc_net_resposta((e->>'req_chaves')::bigint);
    if r.chegou then
      e := e - 'req_chaves';
      if r.situacao between 200 and 299 then
        select v into ativa from jsonb_array_elements(coalesce(r.corpo->'data', '[]'::jsonb)) v where v->>'status' = 'ACTIVE' limit 1;
        if ativa is not null then e := (e - 'chave_aviso') || jsonb_build_object('chave_pix', ativa->>'key', 'chave_pix_tipo', ativa->>'type');
        else e := e - 'chave_pix' - 'chave_pix_tipo'; end if;
      end if;
    elsif velho then
      e := e - 'req_chaves';
    end if;
  end if;

  if e ? 'req_nova' then
    select * into r from pc_net_resposta((e->>'req_nova')::bigint);
    if r.chegou then
      e := e - 'req_nova';
      if r.situacao between 200 and 299 and r.corpo->>'status' = 'ACTIVE' then
        e := (e - 'chave_aviso') || jsonb_build_object('chave_pix', r.corpo->>'key', 'chave_pix_tipo', r.corpo->>'type');
      elsif r.situacao between 200 and 299 then
        e := e || jsonb_build_object('chave_aviso', 'Chave pedida ao Asaas. Ela pode levar alguns minutos para ficar ativa: confira de novo daqui a pouco.');
      else
        e := e || jsonb_build_object('chave_aviso', left(coalesce(r.corpo->'errors'->0->>'description', r.texto, 'O Asaas não criou a chave.'), 300));
      end if;
    elsif velho then
      e := e - 'req_nova';
    end if;
  end if;

  if atualizar and not (e ? 'req_saldo') and not (e ? 'req_chaves') and not (e ? 'req_nova') then
    e := e || jsonb_build_object(
      'req_saldo', pc_asaas_pedir('GET', '/finance/balance'),
      'req_chaves', pc_asaas_pedir('GET', '/pix/addressKeys', null, '{"status": "ACTIVE", "limit": "20"}'::jsonb),
      'pedido_em', pc_iso(now()));
  end if;

  if e is distinct from antes then
    insert into pc_config (chave, valor) values ('asaas', e)
    on conflict (chave) do update set valor = excluded.valor, atualizado = now();
  end if;
  return jsonb_build_object(
    'ligado', true, 'final', right(tk, 4),
    'ambiente', case when left(tk, 11) = '$aact_hmlg_' then 'teste' else 'producao' end,
    'ok', e->'ok', 'erro', e->'erro', 'saldo', e->'saldo', 'saldo_em', e->'saldo_em',
    'chave_pix', coalesce(e->>'chave_pix', '') <> '', 'chave_pix_tipo', e->'chave_pix_tipo', 'chave_aviso', e->'chave_aviso',
    'pendente', (e ? 'req_saldo') or (e ? 'req_chaves') or (e ? 'req_nova'));
end $$;

-- ---------- PAINEL: Asaas ----------
-- Guarda (ou apaga, com '') a chave de API do Asaas. A chave nunca volta para o navegador.
create or replace function public.pc_asaas_chave(nova text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform pc_exigir_equipe();
  if nova is not null then
    delete from pc_config where chave = 'asaas';
    if trim(nova) = '' then
      delete from pc_segredos where chave = 'asaas_chave';
      update pc_config set valor = valor - 'pix_site', atualizado = now() where chave = 'loja';
      return jsonb_build_object('ligado', false);
    end if;
    insert into pc_segredos (chave, valor) values ('asaas_chave', trim(nova))
    on conflict (chave) do update set valor = excluded.valor, atualizado = now();
    return pc_asaas_estado(true);
  end if;
  return pc_asaas_estado(false);
end $$;

-- Pede ao Asaas uma chave Pix aleatória para a conta (só quando a conta ainda não tem nenhuma ativa).
create or replace function public.pc_asaas_criar_chave() returns jsonb
language plpgsql security definer set search_path = public as $$
declare e jsonb; req bigint;
begin
  perform pc_exigir_equipe();
  req := pc_asaas_pedir('POST', '/pix/addressKeys', '{"type": "EVP"}'::jsonb);
  if req is null then return jsonb_build_object('ligado', false); end if;
  e := coalesce((select valor from pc_config where chave = 'asaas'), '{}'::jsonb) - 'chave_aviso'
       || jsonb_build_object('req_nova', req, 'pedido_em', pc_iso(now()));
  insert into pc_config (chave, valor) values ('asaas', e)
  on conflict (chave) do update set valor = excluded.valor, atualizado = now();
  return pc_asaas_estado(false);
end $$;

-- O que as áreas Financeiro e Relatórios precisam além dos pedidos.
create or replace function public.pc_fin_painel(atualizar boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform pc_exigir_equipe();
  return jsonb_build_object(
    'asaas', pc_asaas_estado(coalesce(atualizar, false)),
    'relatorios', (select valor from pc_config where chave = 'relatorios'));
end $$;

create or replace function public.pc_relatorios_salvar(lista jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform pc_exigir_equipe();
  if lista is null or jsonb_typeof(lista) <> 'array' or length(lista::text) > 60000 then raise exception 'lista_invalida'; end if;
  insert into pc_config (chave, valor) values ('relatorios', lista)
  on conflict (chave) do update set valor = excluded.valor, atualizado = now();
end $$;

-- ---------- PIX DO PEDIDO ----------
-- Anda um passo com a cobrança do pedido: cria o QR Code, lê a resposta, pergunta ao Asaas se já foi pago.
-- "folga" = segundos mínimos entre duas perguntas ao Asaas sobre o mesmo pedido.
create or replace function public.pc_pix_avancar(p bigint, folga int default 5) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x pc_pix%rowtype; ped record; cfg jsonb; loja jsonb; r record; pg jsonb; req bigint; total numeric; espera numeric; f jsonb;
begin
  select id, numero, status, dados into ped from pc_pedidos where id = p for update;
  if not found then return jsonb_build_object('estado', 'nao_encontrado'); end if;
  select * into x from pc_pix where pedido = p;

  if not found then
    if ped.status = 'cancelado' then return jsonb_build_object('estado', 'cancelado'); end if;
    if ped.dados->'fin'->>'recebido' is not null then return jsonb_build_object('estado', 'pago', 'valor', ped.dados->'total'); end if;
    cfg := coalesce((select valor from pc_config where chave = 'asaas'), '{}'::jsonb);
    loja := coalesce((select valor from pc_config where chave = 'loja'), '{}'::jsonb);
    if coalesce(loja->>'pix_site', '') <> 'true' or coalesce(cfg->>'chave_pix', '') = '' then return jsonb_build_object('estado', 'indisponivel'); end if;
    begin total := round((ped.dados->>'total')::numeric, 2); exception when others then total := null; end;
    if total is null or total <= 0 or total > 20000 then return jsonb_build_object('estado', 'indisponivel'); end if;
    if (select count(*) from pc_pix where criado > now() - interval '10 minutes') > 80 then return jsonb_build_object('estado', 'indisponivel'); end if;
    req := pc_asaas_pedir('POST', '/pix/qrCodes/static', jsonb_build_object(
      'addressKey', cfg->>'chave_pix', 'description', 'Pedido ' || ped.numero, 'value', total, 'format', 'ALL',
      'expirationSeconds', 7200, 'allowsMultiplePayments', false, 'externalReference', 'pc-' || p));
    if req is null then return jsonb_build_object('estado', 'indisponivel'); end if;
    insert into pc_pix (pedido, valor, req_cria, expira) values (p, total, req, now() + interval '2 hours');
    update pc_pedidos set dados = dados || jsonb_build_object('fin', jsonb_build_object('espera', 'pix')), atualizado = now() where id = p;
    return jsonb_build_object('estado', 'criando', 'valor', total);
  end if;

  if x.pago_em is not null then return jsonb_build_object('estado', 'pago', 'valor', x.valor); end if;
  if x.erro is not null then return jsonb_build_object('estado', 'erro', 'msg', x.erro); end if;

  if x.payload is null then
    select * into r from pc_net_resposta(x.req_cria);
    if not r.chegou then
      if x.criado > now() - interval '45 seconds' then return jsonb_build_object('estado', 'criando', 'valor', x.valor); end if;
      update pc_pix set erro = 'O banco demorou para responder.' where pedido = p;
      return jsonb_build_object('estado', 'erro', 'msg', 'O banco demorou para responder.');
    end if;
    if r.situacao between 200 and 299 and coalesce(r.corpo->>'payload', '') <> '' then
      update pc_pix set qr = r.corpo->>'id', payload = r.corpo->>'payload', imagem = r.corpo->>'encodedImage' where pedido = p returning * into x;
    else
      update pc_pix set erro = left(coalesce(r.corpo->'errors'->0->>'description', r.texto, 'O banco não gerou o Pix.'), 300) where pedido = p returning * into x;
      return jsonb_build_object('estado', 'erro', 'msg', x.erro);
    end if;
  end if;

  -- cobrança pronta: já chegou a resposta da última pergunta?
  if x.req_conf is not null then
    select * into r from pc_net_resposta(x.req_conf);
    if r.chegou then
      if r.situacao between 200 and 299 then
        select v into pg from jsonb_array_elements(coalesce(r.corpo->'data', '[]'::jsonb)) v
         where v->>'status' in ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH') limit 1;
      end if;
      if pg is not null then
        update pc_pix set pago_em = now(), pagamento = pg->>'id', req_conf = null where pedido = p;
        f := coalesce(ped.dados->'fin', '{}'::jsonb);
        if f->>'recebido' is not null and coalesce(f->>'forma', '') <> 'pix_site' then
          -- a loja já tinha dado baixa de outro jeito: o Pix entrou em dobro
          f := f || jsonb_build_object('pix_dobrado', coalesce((pg->>'value')::numeric, x.valor));
        else
          f := jsonb_strip_nulls(jsonb_build_object('recebido', pc_iso(now()), 'forma', 'pix_site',
            'valor', coalesce((pg->>'value')::numeric, x.valor), 'liquido', (pg->>'netValue')::numeric, 'pagamento', pg->>'id'));
        end if;
        update pc_pedidos set dados = dados || jsonb_build_object('fin', f), atualizado = now() where id = p;
        return jsonb_build_object('estado', 'pago', 'valor', x.valor);
      end if;
      update pc_pix set req_conf = null where pedido = p;
      x.req_conf := null;
    elsif x.conferido < now() - interval '40 seconds' then
      update pc_pix set req_conf = null where pedido = p;
      x.req_conf := null;
    end if;
  end if;

  -- pergunta de novo, com mais calma quanto mais velha a cobrança
  espera := greatest(folga, least(60, extract(epoch from (now() - x.criado)) / 40));
  if x.req_conf is null and x.qr is not null and x.expira > now() - interval '30 minutes'
     and (x.conferido is null or x.conferido < now() - make_interval(secs => espera)) then
    req := pc_asaas_pedir('GET', '/payments', null, jsonb_build_object('pixQrCodeId', x.qr, 'limit', '10'));
    update pc_pix set req_conf = req, conferido = now() where pedido = p;
  end if;

  if ped.status = 'cancelado' then return jsonb_build_object('estado', 'cancelado'); end if;
  return jsonb_build_object('estado', case when x.expira < now() then 'vencido' else 'aguardando' end,
    'valor', x.valor, 'payload', x.payload, 'imagem', x.imagem, 'expira', pc_iso(x.expira));
end $$;

-- SITE: o cliente que acabou de pedir (só ele conhece a "ref" do pedido) pega o Pix e acompanha o pagamento.
create or replace function public.pc_pix(qual text, de_novo boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p bigint;
begin
  if length(coalesce(qual, '')) < 12 then return jsonb_build_object('estado', 'nao_encontrado'); end if;
  select id into p from pc_pedidos where ref = qual;
  if p is null then return jsonb_build_object('estado', 'nao_encontrado'); end if;
  if coalesce(de_novo, false) then delete from pc_pix where pedido = p and payload is null and erro is not null; end if;
  return pc_pix_avancar(p, 5);
end $$;

-- PAINEL e página das operadoras: confere os Pix que ainda não caíram (para quando o cliente fecha o site antes de confirmar).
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

-- ---------- PAINEL: Financeiro ----------
-- Dá baixa num pedido (como o dinheiro entrou) ou marca como ainda não recebido.
create or replace function public.pc_baixa(pedido bigint, mudanca jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare d jsonb; f jsonb; forma text; val numeric; q timestamptz; quem text;
begin
  perform pc_exigir_equipe();
  select dados into d from pc_pedidos where id = pedido for update;
  if d is null then raise exception 'pedido_nao_encontrado'; end if;
  if coalesce(mudanca->>'aberto', '') = 'true' then
    f := jsonb_build_object('aberto', true);
  else
    forma := coalesce(mudanca->>'forma', '');
    if forma not in ('dinheiro', 'pix_cnpj', 'pix_site', 'credito', 'debito', 'cartao', 'outro') then raise exception 'forma_invalida'; end if;
    begin val := round((mudanca->>'valor')::numeric, 2); exception when others then val := null; end;
    begin val := coalesce(val, round((d->>'total')::numeric, 2)); exception when others then val := coalesce(val, 0); end;
    if val < 0 or val > 1000000 then raise exception 'valor_invalido'; end if;
    begin q := (mudanca->>'quando')::timestamptz; exception when others then q := null; end;
    q := least(coalesce(q, now()), now());
    quem := coalesce((select email from pc_equipe where user_id = auth.uid()), '');
    f := jsonb_build_object('recebido', pc_iso(q), 'forma', forma, 'valor', val, 'por', quem);
    if forma = 'pix_site' then
      f := f || jsonb_strip_nulls(jsonb_build_object('pagamento', d->'fin'->'pagamento', 'liquido', d->'fin'->'liquido'));
    end if;
  end if;
  update pc_pedidos set dados = d || jsonb_build_object('fin', f), atualizado = now() where id = pedido;
end $$;

-- Venda feita fora do site (balcão, maquininha, Pix direto no CNPJ): entra como pedido já entregue e recebido.
create or replace function public.pc_venda_manual(v jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare agora timestamptz := now(); q timestamptz; tot numeric; itens jsonb; forma text; d jsonb; novo bigint; num text; quem text;
begin
  perform pc_exigir_equipe();
  if v is null or jsonb_typeof(v) <> 'object' or length(v::text) > 40000 then raise exception 'venda_invalida'; end if;
  forma := coalesce(v->>'forma', '');
  if forma not in ('dinheiro', 'pix_cnpj', 'credito', 'debito', 'cartao', 'outro') then raise exception 'forma_invalida'; end if;
  begin q := (v->>'quando')::timestamptz; exception when others then q := null; end;
  q := coalesce(q, agora);
  if q > agora + interval '10 minutes' or q < agora - interval '400 days' then raise exception 'data_invalida'; end if;
  if jsonb_typeof(v->'itens') = 'array' and jsonb_array_length(v->'itens') between 1 and 200 then itens := v->'itens'; end if;
  if itens is null then raise exception 'venda_invalida'; end if;
  begin tot := round((v->>'total')::numeric, 2); exception when others then tot := null; end;
  if tot is null or tot <= 0 or tot > 1000000 then raise exception 'valor_invalido'; end if;
  num := (floor(random() * 90000) + 10000)::int::text;
  quem := coalesce((select email from pc_equipe where user_id = auth.uid()), '');
  d := jsonb_build_object(
    'manual', true, 'tipo', 'balcao',
    'nome', coalesce(nullif(left(trim(coalesce(v->>'nome', '')), 80), ''), 'Venda no balcão'),
    'tel', left(coalesce(v->>'tel', ''), 30), 'pag', left(coalesce(v->>'pag', ''), 40), 'obs', left(coalesce(v->>'obs', ''), 300),
    'itens', itens, 'subtotal', tot, 'taxa', 0, 'total', tot, 'an', '',
    'horas', jsonb_build_object('recebido', pc_iso(q), 'entregue', pc_iso(q)),
    'fin', jsonb_build_object('recebido', pc_iso(q), 'forma', forma, 'valor', tot, 'por', quem));
  insert into pc_pedidos (numero, quando, tel_d, status, dados) values (num, q, pc_dig(v->>'tel'), 'entregue', d) returning id into novo;
  return jsonb_build_object('id', novo::text, 'numero', num);
end $$;

-- ---------- quem pode chamar o quê ----------
revoke execute on function public.pc_asaas_pedir(text, text, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.pc_net_resposta(bigint) from public, anon, authenticated;
revoke execute on function public.pc_asaas_estado(boolean) from public, anon, authenticated;
revoke execute on function public.pc_pix_avancar(bigint, int) from public, anon, authenticated;
grant execute on function public.pc_pedido_novo(jsonb), public.pc_pix(text, boolean) to anon, authenticated;
revoke execute on function public.pc_asaas_chave(text), public.pc_asaas_criar_chave(), public.pc_fin_painel(boolean), public.pc_relatorios_salvar(jsonb),
  public.pc_pix_conferir(), public.pc_baixa(bigint, jsonb), public.pc_venda_manual(jsonb) from public, anon;
grant execute on function public.pc_asaas_chave(text), public.pc_asaas_criar_chave(), public.pc_fin_painel(boolean), public.pc_relatorios_salvar(jsonb),
  public.pc_pix_conferir(), public.pc_baixa(bigint, jsonb), public.pc_venda_manual(jsonb) to authenticated;

notify pgrst, 'reload schema';

select 'Financeiro instalado' as "resultado",
       (select count(*) from public.pc_pedidos) as "pedidos guardados",
       exists (select 1 from pg_extension where extname = 'pg_net') as "servidor consegue falar com o Asaas";
