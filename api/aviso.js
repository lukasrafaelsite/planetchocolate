// /api/aviso — aviso no celular do dono quando um pedido é concluído (banco/aplicativo-vendas.sql).
//   { acao: "concluido", pedido }  quem chama: o banco (pg_net), as páginas da loja e o aviso da Charlun.
//                                   Não precisa de login: o banco confere se o pedido foi mesmo concluído e
//                                   se o aviso ainda não saiu (sai uma vez só).
//   { acao: "teste" }               com o login do dono (Authorization: Bearer): manda um aviso de teste.
const { enviar, lerJson, rpc } = require("./_charlun");
const { concluido, teste } = require("./_aviso");

module.exports = async (req, res) => {
  if (req.method !== "POST") return enviar(res, 405, { erro: "Use POST." });
  const b = await lerJson(req);
  try {
    if (b.acao === "teste") {
      const tk = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
      if (!tk) return enviar(res, 401, { erro: "Entre de novo no aplicativo." });
      let dono = false;
      try { dono = (await rpc("pc_eh_equipe", {}, tk)) === true; }
      catch (e) { if (e.status === 401) return enviar(res, 401, { erro: "Entre de novo no aplicativo." }); throw e; }
      if (!dono) return enviar(res, 403, { erro: "Só o dono da loja pode mandar o aviso de teste." });
      return enviar(res, 200, await teste());
    }
    const pedido = parseInt(b.pedido, 10);
    if (!(pedido > 0)) return enviar(res, 400, { erro: "Falta o pedido." });
    return enviar(res, 200, await concluido(pedido));
  } catch (e) {
    return enviar(res, e.status >= 400 && e.status < 500 ? 502 : e.status || 500, { erro: e.message || "erro" });
  }
};
