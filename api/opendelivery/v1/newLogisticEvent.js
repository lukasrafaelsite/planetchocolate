// Avisos da Charlun (Open Delivery – Logística): motoboy aceitou, chegou na loja, pegou, entregou...
// URL do Webhook para cadastrar na Charlun: https://planetchocolate.vercel.app/api/opendelivery/v1/newLogisticEvent
// (qualquer caminho abaixo de /api/opendelivery chega aqui, pelo vercel.json)
const { enviar, lerBruto, servidor, marcar, assinaturaOk } = require("../../_charlun");
const { concluido } = require("../../_aviso");

// passo da Charlun -> etapa do pedido na loja
const ETAPA = { ORDER_PICKED: "motoboy", DELIVERY_ONGOING: "motoboy", ARRIVED_AT_CUSTOMER: "motoboy", ORDER_DELIVERED: "entregue", DELIVERY_FINISHED: "entregue" };
const REPETE = ["PICKUP_ONGOING", "DELIVERY_ONGOING", "RETURNING_TO_MERCHANT"];   // chegam várias vezes com a posição do motoboy
const TEXTO = {
  PENDING: "Procurando motoboy", ACCEPTED: "Motoboy aceitou", REJECTED: "A Charlun recusou o pedido", PICKUP_ONGOING: "Motoboy a caminho da loja",
  ARRIVED_AT_MERCHANT: "Motoboy chegou na loja", ORDER_PICKED: "Motoboy pegou o pedido", DELIVERY_ONGOING: "Motoboy a caminho do cliente",
  ARRIVED_AT_CUSTOMER: "Motoboy chegou no cliente", ORDER_DELIVERED: "Pedido entregue", RETURNING_TO_MERCHANT: "Motoboy voltando para a loja",
  RETURNED_TO_MERCHANT: "Motoboy voltou para a loja", DELIVERY_FINISHED: "Entrega finalizada", CANCELLED: "Entrega cancelada",
};

module.exports = async (req, res) => {
  if (req.method === "GET" || req.method === "HEAD") return enviar(res, 200, { ok: true, servico: "Planet Chocolate · avisos de entrega (Open Delivery)" });
  if (req.method !== "POST") return enviar(res, 405, { erro: "Use POST." });
  const bruto = await lerBruto(req);
  let ev;
  try { ev = JSON.parse(bruto.toString("utf8") || "{}"); } catch (e) { return enviar(res, 400, { erro: "corpo inválido" }); }
  let d;
  try { d = await servidor(null, ev.orderId || ""); } catch (e) { return enviar(res, 503, { erro: "banco indisponível" }); }
  const c = d.config || {}, cred = d.credenciais || {};
  // quem manda é a Charlun: a loja certa e a assinatura com o Client Secret
  const loja = req.headers["x-app-merchantid"];
  if (!c.merchant_id || (loja && loja !== c.merchant_id)) return enviar(res, 401, { erro: "loja desconhecida" });
  const assinatura = req.headers["x-app-signature"];
  if (assinatura ? !assinaturaOk(bruto, assinatura, cred.client_secret) : process.env.PC_EXIGIR_ASSINATURA === "1") return enviar(res, 401, { erro: "assinatura inválida" });

  const p = d.pedido, tipo = ev.event && ev.event.type;
  if (!p || !tipo) return enviar(res, 200, { ok: true, ignorado: "pedido não encontrado" });
  const ent = p.entrega && typeof p.entrega === "object" ? p.entrega : {};
  if (ent.ordem && String(ev.orderId) !== String(ent.ordem)) return enviar(res, 200, { ok: true, ignorado: "aviso de um chamado antigo" });

  const quando = ev.event.datetime || new Date().toISOString();
  const motivo = ev.event.message || (ev.event.rejectionInfo && (ev.event.rejectionInfo.reason || ev.event.rejectionInfo.message)) || "";
  const info = { status: tipo, ultimo_aviso: quando };
  if (!(REPETE.includes(tipo) && ent.status === tipo)) info.evento = { tipo, em: quando, texto: TEXTO[tipo] || tipo, ...(motivo ? { obs: String(motivo).slice(0, 200) } : {}) };
  if (ev.deliveryId) info.deliveryId = String(ev.deliveryId);
  const dp = ev.deliveryPerson || ev.deliveryMan;
  if (dp && (dp.name || dp.phone)) info.motoboy = { nome: dp.name || "", telefone: dp.phone || "", foto: dp.pictureURL || "" };
  if (ev.externalTrackingURL) info.rastreio = ev.externalTrackingURL;
  if (ev.eta) info.eta = ev.eta;
  // onde o motoboy está agora (vem junto dos avisos "a caminho")
  const g = ev.geoLocalization;
  if (g && isFinite(parseFloat(g.latitude)) && isFinite(parseFloat(g.longitude))) info.posicao = { lat: parseFloat(g.latitude), lng: parseFloat(g.longitude), em: quando };
  if (ev.deliveryPrice) info.preco = ev.deliveryPrice;
  if (tipo === "REJECTED") info.erro = motivo || "A Charlun não conseguiu atender";
  try { await marcar(p.id, info, ETAPA[tipo]); }
  catch (e) { return enviar(res, 503, { erro: "não deu para guardar" }); }
  // entregue: aviso no celular do dono (aplicativo de vendas). Sai uma vez só; erro aqui não atrapalha a Charlun.
  if (ETAPA[tipo] === "entregue") await concluido(p.id).catch(() => {});
  return enviar(res, 200, { ok: true });
};
