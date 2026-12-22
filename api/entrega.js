// POST /api/entrega  { acao: "chamar" | "agendar" | "cancelar" | "testar", pedido, minutos }
// agendar: guarda no pedido a hora de chamar (a área Motoboy manda chamar X min depois de aceitar); quem chama na hora
// marcada é a página das operadoras ou o aplicativo da loja, que ficam abertos.
// Quem chama é a página das operadoras (ou o painel), com a entrada da equipe no cabeçalho Authorization.
const { enviar, lerJson, rpc, servidor, marcar, token, charlun, pedidoDeEntrega, segredo } = require("./_charlun");

const PRESO = 2 * 60 * 1000;   // "chamando" há mais de 2 min sem resposta: deixa chamar de novo

module.exports = async (req, res) => {
  if (req.method !== "POST") return enviar(res, 405, { erro: "Use POST." });
  const corpo = await lerJson(req);
  const tokenEquipe = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!tokenEquipe) return enviar(res, 401, { erro: "Entre de novo na página dos pedidos." });
  let quem;
  try { quem = await rpc("pc_entrega_quem", {}, tokenEquipe); }
  catch (e) { return enviar(res, 401, { erro: "Sua entrada venceu. Entre de novo na página dos pedidos." }); }
  if (!segredo()) return enviar(res, 500, { erro: "O servidor do site ainda não foi configurado para a Charlun." });

  const acao = corpo.acao;
  let d;
  try { d = await servidor(acao === "testar" ? null : corpo.pedido); }
  catch (e) { return enviar(res, 500, { erro: "Não deu para ler o banco da loja: " + e.message }); }
  const cred = d.credenciais, c = d.config || {}, base = String(c.base_url || "").replace(/\/+$/, "");
  if (!cred || !cred.client_id) return enviar(res, 409, { erro: "Falta ligar a Charlun na área Motoboy (Client ID e Client Secret)." });

  try {
    if (acao === "testar") {
      await token(base, cred, true);
      return enviar(res, 200, { ok: true, texto: "A Charlun aceitou o Client ID e o Client Secret." });
    }
    const p = d.pedido;
    if (!p) return enviar(res, 404, { erro: "Pedido não encontrado." });
    const ent = p.entrega && typeof p.entrega === "object" ? p.entrega : {};
    const agora = new Date().toISOString();

    if (acao === "agendar") {
      if (p.tipo !== "entrega" || ["cancelado", "entregue"].includes(p.status)) return enviar(res, 400, { erro: "Este pedido não precisa de motoboy." });
      if (ent.status && !["REJECTED", "CANCELLED", "ERRO", "AGENDADO"].includes(ent.status)) return enviar(res, 409, { erro: "O motoboy já foi chamado para este pedido.", entrega: ent });
      const min = Math.min(90, Math.max(1, Math.round(+corpo.minutos || 0)));
      const quando = new Date(Date.now() + min * 60000).toISOString();
      const m = await marcar(p.id, { status: "AGENDADO", chamar_em: quando, por: quem.nome, erro: null, evento: { tipo: "AGENDADO", em: agora, texto: `Motoboy vai ser chamado ${min} min depois de aceitar · ${quem.nome}` } });
      return enviar(res, 200, { ok: true, entrega: m.entrega });
    }

    if (acao === "chamar") {
      if (p.tipo !== "entrega") return enviar(res, 400, { erro: "Pedido de retirada não precisa de motoboy." });
      if (["cancelado", "entregue"].includes(p.status)) return enviar(res, 400, { erro: "Este pedido já foi " + (p.status === "cancelado" ? "cancelado." : "entregue.") });
      const preso = ent.status === "PEDINDO" && Date.now() - new Date(ent.pedido_em || 0).getTime() > PRESO;
      if (ent.status && !["REJECTED", "CANCELLED", "ERRO", "AGENDADO"].includes(ent.status) && !preso) return enviar(res, 409, { erro: "O motoboy já foi chamado para este pedido.", entrega: ent });
      const co = c.coleta || {};
      if (!co.rua || !co.cidade || !co.uf || String(co.cep || "").replace(/\D/g, "").length !== 8) return enviar(res, 409, { erro: "Falta o endereço da loja na área Motoboy (rua, cidade, UF e CEP)." });
      // mesmo pedido recusado: tenta de novo com o mesmo número; depois de cancelado, com um número novo
      const tentativa = ent.status === "REJECTED" ? (+ent.tentativa || 1) : (+ent.tentativa || 0) + 1;
      const ordem = tentativa === 1 ? String(p.id) : `${p.id}-${tentativa}`;
      // marca antes de chamar: dois cliques ao mesmo tempo não chamam dois motoboys
      await marcar(p.id, { status: "PEDINDO", ordem, tentativa, pedido_em: agora, por: quem.nome, erro: null, motoboy: null, rastreio: null, chamar_em: null, posicao: null, eta: null, evento: { tipo: "PEDINDO", em: agora, texto: "Chamando o motoboy na Charlun · " + quem.nome } });
      try {
        const r = await charlun(base, cred, "POST", "/v1/logistics/delivery", pedidoDeEntrega(d, ordem), "o pedido de entrega");
        const info = { status: "PENDING", ordem, tentativa, evento: { tipo: "PENDING", em: new Date().toISOString(), texto: "A Charlun recebeu o pedido e está procurando um motoboy" } };
        if (r && (r.deliveryId || r.id)) info.deliveryId = String(r.deliveryId || r.id);
        if (r && r.externalTrackingURL) info.rastreio = r.externalTrackingURL;
        const m = await marcar(p.id, info);
        return enviar(res, 200, { ok: true, entrega: m.entrega });
      } catch (e) {
        await marcar(p.id, { status: "ERRO", erro: e.message, evento: { tipo: "ERRO", em: new Date().toISOString(), texto: e.message } }).catch(() => {});
        return enviar(res, 502, { erro: e.message });
      }
    }

    if (acao === "cancelar" && ent.status === "AGENDADO") {
      const m = await marcar(p.id, { status: "CANCELLED", chamar_em: null, evento: { tipo: "CANCELLED", em: agora, texto: "Chamada do motoboy desmarcada · " + quem.nome } });
      return enviar(res, 200, { ok: true, entrega: m.entrega });
    }

    if (acao === "cancelar") {
      if (!ent.ordem || ["CANCELLED", "ERRO", "REJECTED", "ORDER_DELIVERED", "DELIVERY_FINISHED"].includes(ent.status)) return enviar(res, 400, { erro: "Não tem motoboy chamado para cancelar." });
      await charlun(base, cred, "POST", `/v1/logistics/cancel/${encodeURIComponent(ent.ordem)}`, { reason: "OTHER", action: "CANCEL_DELIVERY", message: String(corpo.motivo || "Cancelado pela loja").slice(0, 200) }, "o cancelamento");
      const m = await marcar(p.id, { status: "CANCELLED", evento: { tipo: "CANCELLED", em: agora, texto: "Motoboy cancelado pela loja · " + quem.nome } });
      return enviar(res, 200, { ok: true, entrega: m.entrega });
    }
    return enviar(res, 400, { erro: "Ação desconhecida." });
  } catch (e) {
    return enviar(res, e.status === 502 ? 502 : 500, { erro: e.message });
  }
};
