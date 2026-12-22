-- =====================================================================
-- PLANET CHOCOLATE: programa de impressão direta (computador da loja)
-- Rode depois do operadoras.sql. Pode rodar mais de uma vez.
-- O programa entra com um login da equipe (dono ou operadora), imprime cada pedido novo
-- direto na impressora (só a parte impressa, com corte) e avisa a cada 30 s que está ligado.
-- O botão "Imprimir" do painel e da página das operadoras pede a impressão para o programa.
-- =====================================================================

-- botão "Imprimir": marca o pedido para o programa imprimir de novo
create or replace function public.pc_pedir_impressao(pedido bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform pc_exigir_operacao();
  update pc_pedidos set dados = dados || jsonb_build_object('imprimir', pc_iso(now())), atualizado = now() where id = pedido;
  if not found then raise exception 'pedido_nao_encontrado'; end if;
end $$;

-- o programa avisa que está ligado (e em qual impressora)
create or replace function public.pc_programa_sinal(info jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform pc_exigir_operacao();
  insert into pc_config (chave, valor) values ('programa_impressora', jsonb_strip_nulls(jsonb_build_object(
      'visto', pc_iso(now()), 'impressora', left(info->>'impressora', 80), 'ultimo', left(info->>'ultimo', 20),
      'versao', left(info->>'versao', 20), 'erro', left(info->>'erro', 160))))
  on conflict (chave) do update set valor = excluded.valor, atualizado = now();
end $$;

-- o painel e a página das operadoras perguntam se o programa está ligado
create or replace function public.pc_programa_estado() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform pc_exigir_operacao();
  return (select valor || jsonb_build_object('agora', pc_iso(now())) from pc_config where chave = 'programa_impressora');
end $$;

grant execute on function public.pc_pedir_impressao(bigint), public.pc_programa_sinal(jsonb), public.pc_programa_estado() to authenticated;

notify pgrst, 'reload schema';

select 'programa de impressao pronto' as resultado;
