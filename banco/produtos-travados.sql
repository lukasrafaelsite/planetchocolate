-- =====================================================================
-- PLANET CHOCOLATE: produtos travados (página /operadora > Produtos)
-- Rode depois do aplicativo-vendas.sql. Pode rodar mais de uma vez: não apaga nada.
-- Se rodar de novo o instalar.sql ou o operadoras.sql, rode este também depois
-- (ele refaz o pc_site e o pc_operacao com os produtos travados).
--
--   - Acabou um produto: a operadora (ou o dono) trava. Ele some do cardápio do site na hora
--     e só volta quando alguém destravar.
--   - A trava fica numa lista própria (pc_travados), com quem travou e quando. Vale com o
--     cardápio do dados.js e com o cardápio salvo no painel: o produto é achado pelo código
--     ou pelo nome.
--   - Ao travar, o celular do dono recebe o aviso "Item Pausado" (aplicativo de vendas).
--     Cada trava avisa uma vez só. O aviso "Item Despausado" (ao destravar) está no item-despausado.sql:
--     se rodar este arquivo de novo, rode o item-despausado.sql depois.
-- =====================================================================

create table if not exists public.pc_travados (
  produto text primary key,
  nome text not null default '',
  por text not null default '',
  em timestamptz not null default now(),
  avisado timestamptz);
alter table public.pc_travados enable row level security;
revoke all on public.pc_travados from anon, authenticated;

-- ---------- SITE (qualquer visitante): o que foi editado no painel e os produtos travados ----------
create or replace function public.pc_site() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'loja', (select valor from pc_config where chave = 'loja'),
    'cardapio', (select valor from pc_config where chave = 'cardapio'),
    'travados', coalesce((select jsonb_agg(produto order by produto) from pc_travados), '[]'::jsonb));
$$;

-- só a lista (leve): o site confere ao abrir um produto, o carrinho e a finalização
create or replace function public.pc_travados_site() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_agg(produto order by produto) from pc_travados), '[]'::jsonb);
$$;

-- ---------- lista para a página das operadoras ----------
create or replace function public.pc_travados_lista() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('produto', produto, 'nome', nome, 'por', por, 'em', pc_iso(em)) order by em desc), '[]'::jsonb)
  from pc_travados;
$$;

-- ---------- o que a página das operadoras lê (o mesmo do operadoras.sql, mais os travados) ----------
-- Sem data = carga inicial; com data = só o que mudou desde então. Os travados vêm sempre (a lista é curta).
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
    'travados', pc_travados_lista(),
    'pedidos', coalesce((select jsonb_agg(x.j) from (
        select (dados - 'fin') || jsonb_build_object('id', id::text, 'numero', numero, 'status', status, 'tel_d', tel_d, 'quando', pc_iso(quando),
                 'fin', jsonb_strip_nulls(jsonb_build_object('espera', dados->'fin'->'espera', 'recebido', dados->'fin'->'recebido',
                   'forma', dados->'fin'->'forma', 'valor', dados->'fin'->'valor', 'aberto', dados->'fin'->'aberto'))) as j
        from pc_pedidos
        where quando > agora - interval '3 days' and coalesce(dados->>'manual', '') <> 'true'
          and (a_partir is null or atualizado > a_partir)
        order by quando desc limit 1500) x), '[]'::jsonb));
end $$;

-- ---------- travar e destravar (dono e operadora) ----------
-- "qual" é o código do produto (ou o nome, se não tiver código); "titulo" é o nome que aparece no aviso.
-- Travar de novo um produto já travado não muda nada nem avisa de novo.
create or replace function public.pc_travar(qual text, titulo text, travar boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text := left(trim(coalesce(qual, '')), 120); t text := left(trim(coalesce(titulo, '')), 120); quem text; n int; u text;
begin
  perform pc_exigir_operacao();
  if k = '' then raise exception 'produto_invalido'; end if;
  if travar then
    select coalesce(nullif(trim(e.nome), ''), split_part(e.email, '@', 1)) into quem from pc_equipe e where e.user_id = auth.uid();
    insert into pc_travados (produto, nome, por) values (k, coalesce(nullif(t, ''), k), left(coalesce(quem, ''), 80))
    on conflict (produto) do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      begin   -- o banco chama o servidor do site, que manda o aviso para o celular do dono (sai depois de gravar)
        select valor->>'url' into u from pc_config where chave = 'aviso';
        perform net.http_post(url := coalesce(u, 'https://planetchocolate.vercel.app/api/aviso'),
                              body := jsonb_build_object('acao', 'travado', 'produto', k),
                              headers := '{"Content-Type": "application/json"}'::jsonb,
                              timeout_milliseconds := 8000);
      exception when others then null;   -- sem pg_net: o aviso sai pela própria página das operadoras
      end;
    end if;
  else
    delete from pc_travados where produto = k or (t <> '' and produto = t);
  end if;
  return pc_travados_lista();
end $$;

-- ---------- servidor do site (com o segredo dele): diz se o aviso "Item Pausado" deve sair ----------
-- Uma vez só por trava, nos primeiros 10 minutos. Destravou antes do aviso: não avisa.
create or replace function public.pc_aviso_travado_preparar(segredo text, qual text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  perform pc_exigir_servidor(segredo);
  update pc_travados t set avisado = now()
   where t.produto = left(trim(coalesce(qual, '')), 120) and t.avisado is null and t.em > now() - interval '10 minutes'
  returning t.nome, t.por into x;
  if not found then return jsonb_build_object('enviar', false, 'motivo', 'ja_avisado'); end if;
  return jsonb_build_object('enviar', true, 'nome', x.nome, 'por', x.por, 'subs', pc_aviso_dados(segredo)->'subs');
end $$;

-- ---------- quem pode chamar o quê ----------
revoke execute on function public.pc_travados_lista() from public, anon, authenticated;
revoke execute on function public.pc_travar(text, text, boolean) from public, anon;
grant execute on function public.pc_site(), public.pc_travados_site() to anon, authenticated;
grant execute on function public.pc_operacao(timestamptz), public.pc_travar(text, text, boolean) to authenticated;
revoke execute on function public.pc_aviso_travado_preparar(text, text) from public;
grant execute on function public.pc_aviso_travado_preparar(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

select 'produtos travados pronto' as resultado, (select count(*) from public.pc_travados) as travados_agora;
