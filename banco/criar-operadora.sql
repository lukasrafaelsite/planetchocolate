-- =====================================================================
-- PLANET CHOCOLATE: criar uma operadora (ou trocar a senha dela)
-- Rode o banco/operadoras.sql antes, uma vez só.
-- Troque os 3 valores entre aspas logo abaixo e clique em Run. Uma operadora por vez.
-- Ela entra em planetchocolate.vercel.app/operadora com esse e-mail e senha.
-- =====================================================================
do $$
declare
  v_email text := lower(trim('operadora@email.com'));
  v_senha text := 'troque-esta-senha';
  v_nome  text := trim('Nome da operadora');
  v_id uuid;
begin
  perform set_config('search_path', 'public, extensions', true);
  -- os valores de exemplo ficam no GitHub público: nunca viram login de verdade
  if v_email = 'operadora@email.com' or v_senha = 'troque-esta-senha' then
    raise exception 'Troque o e-mail e a senha de exemplo pelos da operadora antes de rodar.';
  end if;
  if v_email !~ '^\S+@\S+\.\S+$' then raise exception 'E-mail invalido: %', v_email; end if;
  if length(v_senha) < 6 then raise exception 'A senha precisa ter pelo menos 6 letras ou numeros'; end if;
  select id into v_id from auth.users where lower(email) = v_email limit 1;
  -- nunca mexe na senha nem no acesso de quem é dono
  if v_id is not null and exists (select 1 from public.pc_equipe where user_id = v_id and papel = 'dono') then
    raise exception 'Este e-mail e do dono do painel. Use outro e-mail para a operadora.';
  end if;
  if v_id is null then
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
      crypt(v_senha, gen_salt('bf', 10)), now(),
      '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');
    begin
      insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), v_id, v_id::text, 'email',
        jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
        now(), now(), now());
    exception when others then
      raise notice 'identidade nao criada: %', sqlerrm;
    end;
  else
    update auth.users set encrypted_password = crypt(v_senha, gen_salt('bf', 10)),
      email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = v_id;
  end if;
  insert into public.pc_equipe (user_id, email, papel, nome) values (v_id, v_email, 'operadora', nullif(v_nome, ''))
  on conflict (user_id) do update set email = excluded.email, nome = excluded.nome, papel = 'operadora';
end $$;

select email as "e-mail", papel, coalesce(nome, '') as nome from public.pc_equipe order by papel, email;

-- Para tirar o acesso de uma operadora (troque o e-mail e rode só esta linha):
-- delete from public.pc_equipe where email = 'operadora@email.com' and papel = 'operadora';
