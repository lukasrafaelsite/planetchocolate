-- =====================================================================
-- PLANET CHOCOLATE: o atendente do WhatsApp lembra do cliente
-- Rode depois do instalar.sql. Pode rodar mais de uma vez: não apaga nada.
--
-- O atendente (servidor da loja na Hostinger) lê os últimos pedidos do número que está conversando
-- com ele: o que a pessoa pediu (com as escolhas), quando, se foi entregue, o nome e o endereço da
-- última entrega. Assim ele pergunta se a pessoa gostou do último pedido, oferece repetir e confirma
-- o mesmo endereço. Ele prova quem é com um segredo que fica só no servidor; aqui fica só o hash
-- SHA-256 dele. Sem o segredo, a função recusa (nenhum visitante do site consegue ler).
-- =====================================================================

insert into pc_segredos (chave, valor) values ('atendente_hash', 'a06bf9e0e42858fd55d660ca2851b96a7658f6e0ee56dfc01014c3bcf700f5ee')
on conflict (chave) do update set valor = excluded.valor, atualizado = now();

create or replace function public.pc_atendente_ok(segredo text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(length(segredo) >= 32
    and encode(sha256(convert_to(segredo, 'UTF8')), 'hex') = (select valor from pc_segredos where chave = 'atendente_hash'), false);
$$;

-- O mesmo celular com e sem o 9 da frente (o WhatsApp às vezes manda sem): os dois jeitos contam.
create or replace function public.pc_tel_variantes(tel text) returns text[]
language sql immutable as $$
  select case
    when length(t) = 10 and substr(t, 3, 1) in ('6', '7', '8', '9') then array[t, left(t, 2) || '9' || substr(t, 3)]
    when length(t) = 11 and substr(t, 3, 1) = '9' then array[t, left(t, 2) || substr(t, 4)]
    else array[t] end
  from (select pc_dig(tel) as t) x;
$$;

-- Ficha do cliente para o atendente: últimos 6 pedidos (qualquer etapa), quantos já fez, desde quando,
-- e o endereço da última entrega. Venda manual do balcão não entra.
create or replace function public.pc_atendente_cliente(segredo text, tel text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v text[] := pc_tel_variantes(tel); r jsonb;
begin
  if not pc_atendente_ok(segredo) then raise exception 'sem_acesso' using errcode = '42501'; end if;
  if length(pc_dig(tel)) < 10 then return jsonb_build_object('pedidos', '[]'::jsonb, 'total_pedidos', 0); end if;
  with meus as (
    select * from pc_pedidos
    where tel_d = any (v) and not coalesce(dados->>'manual', '') in ('true', 't')
  )
  select jsonb_build_object(
    'total_pedidos', (select count(*) from meus where status <> 'cancelado'),
    'primeiro', (select pc_iso(min(quando)) from meus where status <> 'cancelado'),
    'pedidos', coalesce((select jsonb_agg(x.j order by x.quando desc) from (
        select m.quando, jsonb_build_object(
          'numero', m.numero, 'quando', pc_iso(m.quando), 'status', m.status, 'horas', m.dados->'horas',
          'tipo', m.dados->>'tipo', 'total', m.dados->'total', 'pag', m.dados->>'pag', 'nome', m.dados->>'nome',
          'canal', coalesce(nullif(m.dados->>'canal', ''), 'site'), 'bairro', m.dados->'endereco'->>'bairro',
          'moto', case when jsonb_typeof(m.dados->'entrega') = 'object' then jsonb_strip_nulls(jsonb_build_object(
            'pegou', (select min(e->>'em') from jsonb_array_elements(coalesce(m.dados->'entrega'->'eventos', '[]'::jsonb)) e
                      where e->>'tipo' in ('ORDER_PICKED', 'DELIVERY_ONGOING', 'ARRIVED_AT_CUSTOMER', 'ORDER_DELIVERED', 'DELIVERY_FINISHED')))) end,
          'itens', (select coalesce(jsonb_agg(jsonb_build_object('qtd', i->'qtd', 'nome', i->'nome', 'resumo', i->'resumo', 'obs', i->'obs')), '[]'::jsonb)
                    from jsonb_array_elements(case when jsonb_typeof(m.dados->'itens') = 'array' then m.dados->'itens' else '[]'::jsonb end) i)) as j
        from meus m order by m.quando desc limit 6) x), '[]'::jsonb),
    'endereco', (select m.dados->'endereco' from meus m
                 where m.dados->>'tipo' = 'entrega' and m.status <> 'cancelado' and jsonb_typeof(m.dados->'endereco') = 'object'
                 order by m.quando desc limit 1)
  ) into r;
  return r;
end $$;

-- ---------- quem pode chamar o quê ----------
revoke execute on function public.pc_atendente_ok(text) from public, anon, authenticated;
revoke execute on function public.pc_atendente_cliente(text, text) from public;
grant execute on function public.pc_atendente_cliente(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

select 'atendente lembra do cliente: pronto' as resultado,
  (select count(distinct tel_d) from public.pc_pedidos where tel_d <> '') as clientes_com_telefone;
