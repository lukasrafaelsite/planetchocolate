-- =====================================================================
-- PLANET CHOCOLATE: a Bia chama quem deixou o carrinho sem finalizar
-- Rode depois do instalar.sql e do atendente.sql. Pode rodar mais de uma vez: não apaga nada.
-- Só o atendente (com o segredo dele) lê; visitante do site não consegue.
-- =====================================================================

-- O carrinho mais recente de cada número, parado há "minutos" (e há no máximo "horas"), sem pedido depois,
-- que a loja não tirou nem marcou "já falei", e de quem a Bia não chamou nos últimos 7 dias.
create or replace function public.pc_atendente_abandonados(segredo text, minutos int default 10, horas int default 3) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not pc_atendente_ok(segredo) then raise exception 'sem_acesso' using errcode = '42501'; end if;
  with ultimos as (
    select distinct on (tel_d) id, tel_d, quando, atualizado, dados from pc_checkouts
    where atualizado > now() - make_interval(hours => greatest(1, least(horas, 720))) and length(tel_d) >= 10
    order by tel_d, atualizado desc)
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'tel', c.tel_d, 'nome', c.dados->>'nome', 'itens', c.dados->'itens') order by c.atualizado), '[]'::jsonb)
  into r
  from ultimos c
  where c.atualizado <= now() - make_interval(mins => greatest(5, minutos))
    and coalesce(c.dados->>'pedido', '') in ('', 'false')
    and coalesce(c.dados->>'tirado', '') in ('', 'false')
    and coalesce(c.dados->>'contatado', '') in ('', 'false')
    and case when jsonb_typeof(c.dados->'itens') = 'array' then jsonb_array_length(c.dados->'itens') else 0 end > 0
    and not exists (select 1 from pc_pedidos p where p.tel_d = any (pc_tel_variantes(c.tel_d)) and p.quando > c.quando - interval '2 minutes')
    and not exists (select 1 from pc_checkouts o where o.tel_d = any (pc_tel_variantes(c.tel_d)) and o.dados ? 'bia' and o.atualizado > now() - interval '7 days');
  return r;
end $$;

-- Marca antes de mandar (nunca chama duas vezes). No painel, em Clientes, vai para a aba "Já falei".
create or replace function public.pc_atendente_abandonado_marcar(segredo text, k text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not pc_atendente_ok(segredo) then raise exception 'sem_acesso' using errcode = '42501'; end if;
  update pc_checkouts set dados = dados || jsonb_build_object('bia', pc_iso(now()), 'contatado', pc_iso(now())), atualizado = now()
  where id = k and not dados ? 'bia';
  return found;
end $$;

revoke execute on function public.pc_atendente_abandonados(text, int, int), public.pc_atendente_abandonado_marcar(text, text) from public;
grant execute on function public.pc_atendente_abandonados(text, int, int), public.pc_atendente_abandonado_marcar(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

select 'a Bia chama o carrinho abandonado: pronto' as resultado;
