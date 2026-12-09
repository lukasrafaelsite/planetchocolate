/* ====== BANCO DE DADOS (Supabase) ======
   Com os dois campos preenchidos, o site e o painel passam a usar o banco: o que a loja muda no painel
   aparece para todos os clientes, e os pedidos chegam na Produção em qualquer aparelho.
   Vazios = modo demonstração (os dados ficam só no navegador onde foram feitos).

   url ..... endereço do projeto, ex.: "https://abcdefgh.supabase.co"
   chave ... a chave PÚBLICA do projeto (aparece como "anon public" ou "publishable").
             A chave secreta (service_role / secret) NUNCA entra aqui. */
window.BANCO = window.BANCO || { url: "https://kbsnyvtygsonvvmtjous.supabase.co", chave: "sb_publishable_kIEuSoKzOnGJ4kuC7K9lZA_i6-adYsd" };
