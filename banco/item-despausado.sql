-- =====================================================================
-- PLANET CHOCOLATE: aviso "Item Despausado" no aplicativo de vendas
-- Rode depois do produtos-travados.sql. Pode rodar mais de uma vez: não apaga nada.
-- Se rodar de novo o produtos-travados.sql, rode este também depois (ele refaz o pc_travar).
--
--   - Pausar (travar) um item na página das operadoras > Produtos: o celular do dono recebe
--     "Item Pausado" (como antes).
--   - Despausar (destravar): agora o celular recebe "Item Despausado", com quem despausou.
--     Sai uma vez só, e só se o "Item Pausado" daquela pausa chegou a sair (pausou e
--     despausou na hora, antes do aviso: não avisa nada). Pausou de novo logo depois: não
--     avisa que voltou.
-- =====================================================================

create table if not exists public.pc_destravados (
  id bigint generated always as identity primary key,
  produto text not null,
  nome text not null default '',
  por text not null default '',
  em timestamptz not null default now(),
  avisado timestamptz);
create index if not exists pc_destravados_produto on public.pc_destravados (produto, em desc);
alter table public.pc_destravados enable row level security;
revoke all on public.pc_destravados from anon, authenticated;

-- ---------- travar e destravar (dono e operadora) ----------
-- "qual" é o código do produto (ou o nome, se não tiver código); "titulo" é o nome que aparece no aviso.
-- Travar de novo um produto já travado não muda nada nem avisa de novo.
create or replace function public.pc_travar(qual text, titulo text, travar boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text := left(trim(coalesce(qual, '')), 120); t text := left(trim(coalesce(titulo, '')), 120);
        quem text; n int; u text; x record;
begin
  perform pc_exigir_operacao();
  if k = '' then raise exception 'produto_invalido'; end if;
  select coalesce(nullif(trim(e.nome), ''), split_part(e.email, '@', 1)) into quem from pc_equipe e where e.user_id = auth.uid();
  select valor->>'url' into u from pc_config where chave = 'aviso';
  if travar then
    insert into pc_travados (produto, nome, por) values (k, coalesce(nullif(t, ''), k), left(coalesce(quem, ''), 80))
    on conflict (produto) do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      begin   -- o banco chama o servidor do site, que manda o aviso para o celular do dono (sai depois de gravar)
        perform net.http_post(url := coalesce(u, 'https://planetchocolate.vercel.app/api/aviso'),
                              body := jsonb_build_object('acao', 'travado', 'produto', k),
                              headers := '{"Content-Type": "application/json"}'::jsonb,
                              timeout_milliseconds := 8000);
      exception when others then null;   -- sem pg_net: o aviso sai pela própria página das operadoras
      end;
    end if;
  else
    for x in delete from pc_travados where produto = k or (t <> '' and produto = t) returning produto, nome, avisado loop
      if x.avisado is not null then   -- só avisa que voltou se o aviso de pausa chegou a sair
        insert into pc_destravados (produto, nome, por) values (x.produto, x.nome, left(coalesce(quem, ''), 80));
        begin
          perform net.http_post(url := coalesce(u, 'https://planetchocolate.vercel.app/api/aviso'),
                                body := jsonb_build_object('acao', 'destravado', 'produto', x.produto),
                                headers := '{"Content-Type": "application/json"}'::jsonb,
                                timeout_milliseconds := 8000);
        exception when others then null;
        end;
      end if;
    end loop;
  end if;
  return pc_travados_lista();
end $$;

-- ---------- servidor do site (com o segredo dele): diz se o aviso "Item Despausado" deve sair ----------
-- Uma vez só por despausa, nos primeiros 10 minutos; se o item já foi pausado de novo, não avisa.
create or replace function public.pc_aviso_destravado_preparar(segredo text, qual text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text := left(trim(coalesce(qual, '')), 120); x record;
begin
  perform pc_exigir_servidor(segredo);
  if exists (select 1 from pc_travados where produto = k) then
    return jsonb_build_object('enviar', false, 'motivo', 'pausado_de_novo');
  end if;
  update pc_destravados d set avisado = now()
   where d.avisado is null
     and d.id = (select id from pc_destravados where produto = k and avisado is null and em > now() - interval '10 minutes' order by em desc limit 1)
  returning d.nome, d.por into x;
  if not found then return jsonb_build_object('enviar', false, 'motivo', 'ja_avisado'); end if;
  return jsonb_build_object('enviar', true, 'nome', x.nome, 'por', x.por, 'subs', pc_aviso_dados(segredo)->'subs');
end $$;

-- ---------- quem pode chamar o quê ----------
revoke execute on function public.pc_travar(text, text, boolean) from public, anon;
grant execute on function public.pc_travar(text, text, boolean) to authenticated;
revoke execute on function public.pc_aviso_destravado_preparar(text, text) from public;
grant execute on function public.pc_aviso_destravado_preparar(text, text) to anon, authenticated;

notify pgrst, 'reload schema';

select 'aviso Item Despausado pronto' as resultado, (select count(*) from public.pc_travados) as pausados_agora;
