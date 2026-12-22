// Servidor do site (Vercel): fala com o banco da loja (Supabase) e com a Charlun (plataforma Machine),
// no padrão Open Delivery – Logística. O Client Secret da Charlun só passa por aqui; nunca vai para o navegador.
// Variáveis na Vercel: PC_SERVIDOR (segredo; o banco guarda só o hash, em banco/entregas.sql).
const crypto = require("crypto");

const BANCO = process.env.PC_SUPABASE_URL || "https://kbsnyvtygsonvvmtjous.supabase.co";
const CHAVE = process.env.PC_SUPABASE_CHAVE || "sb_publishable_kIEuSoKzOnGJ4kuC7K9lZA_i6-adYsd";
const segredo = () => process.env.PC_SERVIDOR || "";

// ---------- respostas ----------
function enviar(res, st, corpo) {
  res.statusCode = st;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(corpo));
}
async function lerBruto(req) {
  const partes = [];
  for await (const c of req) partes.push(typeof c === "string" ? Buffer.from(c) : c);
  return Buffer.concat(partes);
}
async function lerJson(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  const b = await lerBruto(req);
  try { return JSON.parse(b.toString("utf8") || "{}"); } catch (e) { return {}; }
}

// ---------- banco ----------
async function rpc(fn, args, token) {
  const r = await fetch(`${BANCO}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: CHAVE, Authorization: "Bearer " + (token || CHAVE), "Content-Type": "application/json" },
    body: JSON.stringify(args || {}),
  });
  const t = await r.text(); let j = null;
  try { j = t ? JSON.parse(t) : null; } catch (e) {}
  if (!r.ok) { const e = new Error((j && (j.message || j.hint)) || t || "banco " + r.status); e.status = r.status; throw e; }
  return j;
}
const servidor = (pedido, ordem) => rpc("pc_entrega_servidor", { segredo: segredo(), pedido: pedido == null ? null : +pedido, ordem: ordem == null ? null : String(ordem) });
const marcar = (pedido, info, etapa) => rpc("pc_entrega_marcar", { segredo: segredo(), pedido: +pedido, info, etapa: etapa || null });

// ---------- Charlun ----------
let tk = null;   // token guardado enquanto a função continuar ligada
function erroCharlun(onde, st, texto, j) {
  const m = (j && (j.message || j.title || j.error_description || j.error || (j.errors && JSON.stringify(j.errors)))) || String(texto || "").slice(0, 240);
  const e = new Error(`A Charlun recusou ${onde} (${st})${m ? ": " + m : ""}`); e.status = 502; return e;
}
async function token(base, cred, novo) {
  if (!novo && tk && tk.base === base && tk.id === cred.client_id && tk.ate > Date.now() + 30000) return tk.valor;
  const corpo = new URLSearchParams({ grant_type: "client_credentials", client_id: cred.client_id, client_secret: cred.client_secret });
  const r = await fetch(base + "/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: corpo.toString() });
  const t = await r.text(); let j = {};
  try { j = JSON.parse(t); } catch (e) {}
  if (!r.ok || !j.access_token) throw erroCharlun("a entrada (Client ID e Client Secret)", r.status, t, j);
  tk = { base, id: cred.client_id, valor: j.access_token, ate: Date.now() + (+j.expires_in || 3600) * 1000 };
  return tk.valor;
}
async function charlun(base, cred, metodo, caminho, corpo, onde) {
  const ir = async novo => fetch(base + caminho, {
    method: metodo,
    headers: { Authorization: "Bearer " + await token(base, cred, novo), "Content-Type": "application/json", Accept: "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  let r = await ir(false);
  if (r.status === 401) r = await ir(true);
  const t = await r.text(); let j = null;
  try { j = t ? JSON.parse(t) : null; } catch (e) {}
  if (!r.ok) throw erroCharlun(onde || "o pedido", r.status, t, j);
  return j;
}

// ---------- o pedido no formato Open Delivery (DeliveryOrder) ----------
const dig = t => String(t == null ? "" : t).replace(/\D/g, "");
const preco = v => ({ value: Math.round((+v || 0) * 100) / 100, currency: "BRL" });
function formaDoPedido(p) {
  const t = String(p.pag || "").toLowerCase();
  return /pix/.test(t) ? "PIX" : /d[eé]bito/.test(t) ? "DEBIT" : /cr[eé]dito/.test(t) ? "CREDIT" : /cart|maquin/.test(t) ? "CREDIT_DEBIT"
    : /vale|ticket|sodexo|alelo|vr\b/.test(t) ? "MEAL_VOUCHER" : /dinheiro|esp[eé]cie/.test(t) ? "CASH" : "OTHER";
}
function numTroco(t) {
  let s = String(t == null ? "" : t).replace(/[^\d,.]/g, "");
  if (!s) return 0;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(/,/g, ".");
  const v = Number(s); return isFinite(v) ? v : 0;
}
function pedidoDeEntrega(d, ordem) {
  const c = d.config || {}, co = c.coleta || {}, p = d.pedido, e = p.endereco || {}, l = d.loja || {};
  const pago = !!(p.fin && p.fin.recebido), forma = formaDoPedido(p), total = +p.total || 0, troco = numTroco(p.troco);
  const cartao = ["CREDIT", "DEBIT", "CREDIT_DEBIT", "MEAL_VOUCHER", "FOOD_VOUCHER"].includes(forma);
  const pagamento = pago ? { method: "ONLINE" } : { method: "OFFLINE", wirelessPos: cartao, offlineMethod: [{ type: forma, amount: preco(total) }] };
  if (!pago && forma === "CASH" && troco > total) pagamento.change = preco(troco - total);
  const cep = dig(co.cep);
  const obs = [e.ref ? "Referência: " + e.ref : "", p.obs ? "Obs.: " + p.obs : "", p.descartaveis === true ? "Mandar descartáveis" : ""].filter(Boolean).join(" | ");
  return {
    orderId: ordem,
    orderDisplayId: String(p.numero),
    merchant: { id: c.merchant_id, name: l.nome || "Planet Chocolate" },
    pickupAddress: Object.assign({ country: "BR", state: co.uf || "", city: co.cidade || "", district: co.bairro || "", street: co.rua || "", number: co.numero || "S/N", postalCode: cep, complement: co.complemento || "" },
      isFinite(parseFloat(co.lat)) && isFinite(parseFloat(co.lng)) ? { latitude: parseFloat(co.lat), longitude: parseFloat(co.lng) } : {}),
    // a loja não confirma retirada nem entrega pelo sistema: quem confirma é o motoboy, no aplicativo da Charlun
    notifyReadyForPickup: false, notifyPickup: false, notifyConclusion: false,
    returnToMerchant: false,
    canCombine: true,
    deliveryAddress: { country: "BR", state: co.uf || "", city: co.cidade || "", district: e.bairro || "", street: e.rua || "", number: e.num || "S/N", postalCode: cep, complement: e.comp || "", reference: e.ref || "" },
    customerName: p.nome || "Cliente",
    customerPhone: dig(p.tel),
    vehicle: { type: ["MOTORBIKE_BAG", "MOTORBIKE_BOX"], container: "NORMAL" },
    limitTimes: { pickupLimit: 30, deliveryLimit: 90, orderCreatedAt: p.quando },
    totalOrderPrice: preco(total),
    orderDeliveryFee: preco(p.taxa),
    totalWeight: 1000,
    packageQuantity: 1,
    specialInstructions: obs.slice(0, 500),
    payments: pagamento,
  };
}

// assinatura dos avisos da Charlun: HMAC-SHA256 do corpo, com o Client Secret, em hexadecimal minúsculo
function assinaturaOk(bruto, assinatura, clientSecret) {
  if (!assinatura || !clientSecret) return false;
  const calc = crypto.createHmac("sha256", clientSecret).update(bruto).digest("hex");
  const a = Buffer.from(calc), b = Buffer.from(String(assinatura).trim().toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { enviar, lerBruto, lerJson, rpc, servidor, marcar, token, charlun, pedidoDeEntrega, assinaturaOk, segredo, dig };
