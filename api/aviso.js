// /api/aviso — aviso no celular do dono (aplicativo de vendas; banco/aplicativo-vendas.sql).
//   { acao: "novo", pedido }       pedido chegou: "Novo Pedido! #nº", produtos e valor. Quem chama: o banco (pg_net)
//                                   e o site, logo depois que o cliente envia o pedido.
//   { acao: "concluido", pedido }  pedido concluído (pago): "Pedido Pago", valor e total do dia. Quem chama: o banco (pg_net), as páginas
//                                   da loja e o aviso da Charlun.
//                                   Os dois não precisam de login: o banco confere o pedido e se o aviso ainda não
//                                   saiu (cada aviso sai uma vez só).
//   { acao: "travado", produto }  item pausado (travado) na página das operadoras: "Item Pausado", qual e quem pausou.
//   { acao: "destravado", produto } item despausado: "Item Despausado", qual e quem despausou.
//                                   Quem chama: o banco (pg_net) e a página das operadoras. Sem login: o banco confere
//                                   se o item acabou de ser pausado/despausado e se o aviso ainda não saiu.
//   { acao: "teste" }               com o login do dono (Authorization: Bearer): manda os dois avisos de teste
//                                   ("Novo Pedido!" e "Pedido Pago") com os últimos pedidos de verdade.
const { enviar, lerJson, rpc } = require("./_charlun");
const { novo, concluido, travado, destravado, teste } = require("./_aviso");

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
      return enviar(res, 200, await teste(tk));
    }
    if (b.acao === "travado" || b.acao === "destravado") {
      const produto = String(b.produto || "").trim();
      if (!produto) return enviar(res, 400, { erro: "Falta o produto." });
      return enviar(res, 200, await (b.acao === "travado" ? travado(produto) : destravado(produto)));
    }
    const pedido = parseInt(b.pedido, 10);
    if (!(pedido > 0)) return enviar(res, 400, { erro: "Falta o pedido." });
    return enviar(res, 200, await (b.acao === "novo" ? novo(pedido) : concluido(pedido)));
  } catch (e) {
    return enviar(res, e.status >= 400 && e.status < 500 ? 502 : e.status || 500, { erro: e.message || "erro" });
  }
};
