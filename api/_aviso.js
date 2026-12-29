// Aviso no celular do dono (aplicativo de vendas, /painel-vendas) quando um pedido é concluído.
// Web Push padrão (RFC 8291 + VAPID RFC 8292), sem biblioteca: o Android mostra o aviso mesmo com o aplicativo fechado.
// Variáveis na Vercel: PC_VAPID (chave privada VAPID, base64url) e PC_SERVIDOR. banco/aplicativo-vendas.sql
const crypto = require("crypto");
const { rpc, segredo } = require("./_charlun");

// chave pública VAPID (a mesma do aplicativo, em painel-vendas.js); a privada fica só na Vercel
const VAPID_PUB = process.env.PC_VAPID_PUB || "BHxs1Xo1hgnisxBln8CWuNNb0CaTlDpAXRP5AKfcKml4IfG-65YqEZFzhEdN7TEsR4vmrnniffI6Th8LtuCWgYI";
const SUJEITO = "https://planetchocolate.vercel.app";
// só serviços de aviso conhecidos (Chrome/Android, Firefox, Edge, Safari)
const SERVICOS = /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/i;

const b64u = b => Buffer.from(b).toString("base64url");
const deB64u = s => Buffer.from(String(s || "").trim(), "base64url");
const hmac = (k, d) => crypto.createHmac("sha256", k).update(d).digest();

function brl(v) {
  const n = Math.round((+v || 0) * 100) / 100, [i, c] = Math.abs(n).toFixed(2).split(".");
  return (n < 0 ? "-" : "") + "R$ " + i.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + c;
}

let chave = null;
function chaveVapid() {
  if (chave) return chave;
  const d = String(process.env.PC_VAPID || "").trim(), pub = deB64u(VAPID_PUB);
  if (!d) { const e = new Error("Falta a chave PC_VAPID na Vercel."); e.status = 500; throw e; }
  chave = crypto.createPrivateKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d }, format: "jwk" });
  return chave;
}
function vapid(endpoint) {
  const aud = new URL(endpoint).origin;
  const h = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" })), c = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUJEITO }));
  const s = crypto.sign("sha256", Buffer.from(h + "." + c), { key: chaveVapid(), dsaEncoding: "ieee-p1363" });
  return `vapid t=${h}.${c}.${b64u(s)}, k=${VAPID_PUB}`;
}

// conteúdo cifrado para um celular (aes128gcm, um bloco só). "sal" e "efemera" só nos testes.
function cifrar(sub, texto, sal, efemera) {
  const ua = deB64u(sub.p256dh), auth = deB64u(sub.auth);
  const ecdh = crypto.createECDH("prime256v1");
  if (efemera) ecdh.setPrivateKey(deB64u(efemera)); else ecdh.generateKeys();
  const as = ecdh.getPublicKey();
  const ikm = hmac(hmac(auth, ecdh.computeSecret(ua)), Buffer.concat([Buffer.from("WebPush: info\0"), ua, as, Buffer.from([1])]));
  const salt = sal ? deB64u(sal) : crypto.randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const corpo = Buffer.concat([c.update(Buffer.concat([Buffer.from(texto), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([as.length]), as, corpo]);
}

async function mandarUm(sub, msg) {
  let u;
  try { u = new URL(sub.endpoint); } catch (e) { return { endpoint: sub.endpoint, ok: false, morto: true }; }
  const livre = process.env.PC_PUSH_QUALQUER === "1";   // só nos testes (serviço de aviso de mentira, local)
  if (!livre && (u.protocol !== "https:" || !SERVICOS.test(u.hostname))) return { endpoint: sub.endpoint, ok: false, morto: true };
  try {
    const r = await fetch(sub.endpoint, {
      method: "POST",
      headers: { TTL: "21600", Urgency: "high", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", Authorization: vapid(sub.endpoint) },
      body: cifrar(sub, JSON.stringify(msg)),
    });
    return { endpoint: sub.endpoint, ok: r.ok, status: r.status, morto: r.status === 404 || r.status === 410 };
  } catch (e) { return { endpoint: sub.endpoint, ok: false, erro: e.message }; }
}

async function espalhar(subs, msg, pedido) {
  const rs = await Promise.all((subs || []).map(s => mandarUm(s, msg)));
  const entregues = rs.filter(r => r.ok).map(r => r.endpoint), mortos = rs.filter(r => r.morto).map(r => r.endpoint);
  if (rs.length) await rpc("pc_aviso_resultado", { segredo: segredo(), entregues, mortos, pedido: pedido || null }).catch(() => {});
  return { celulares: rs.length, enviados: entregues.length, removidos: mortos.length, falhas: rs.filter(r => !r.ok && !r.morto).map(r => r.status || r.erro) };
}

const texto = (valor, dia) => `Valor ${brl(valor)}\nTotal do dia ${brl(dia)}`;

// pedido concluído (entregue ou retirado = pago): "Pedido Pago". O banco diz se o aviso deve sair (uma vez só) e para quais celulares
async function concluido(pedido) {
  const d = await rpc("pc_aviso_preparar", { segredo: segredo(), pedido: +pedido });
  if (!d || !d.enviar) return { enviados: 0, motivo: (d && d.motivo) || "" };
  return espalhar(d.subs, { titulo: "Pedido Pago", corpo: texto(d.valor, d.dia_total), tag: "pedido-" + pedido, url: "/painel-vendas", dia: +d.dia_total || 0 }, pedido);
}

// os produtos do pedido numa linha: os 2 primeiros e o resto como "e mais N itens"
function produtos(itens) {
  const l = (itens || []).filter(i => i && String(i.nome || "").trim()).map(i => `${Math.round(+i.qtd || 1)}x ${String(i.nome).trim()}`);
  if (l.length <= 2) return l.join(", ");
  const resto = l.length - 2;
  return `${l.slice(0, 2).join(", ")} e mais ${resto} ${resto === 1 ? "item" : "itens"}`;
}

// pedido novo do site: "Novo Pedido! #nº", os produtos e o valor (sai uma vez só, nos primeiros 30 min)
async function novo(pedido) {
  const d = await rpc("pc_aviso_novo_preparar", { segredo: segredo(), pedido: +pedido });
  if (!d || !d.enviar) return { enviados: 0, motivo: (d && d.motivo) || "" };
  const linha = produtos(d.itens);
  return espalhar(d.subs, { titulo: `Novo Pedido! #${d.numero}`, corpo: (linha ? linha + "\n" : "") + `Valor ${brl(d.valor)}`, tag: "novo-" + pedido, url: "/painel-vendas" });
}

// item pausado (travado) na página das operadoras: "Item Pausado", qual e quem pausou (sai uma vez só por pausa)
async function travado(produto) {
  const d = await rpc("pc_aviso_travado_preparar", { segredo: segredo(), qual: String(produto || "").slice(0, 120) });
  if (!d || !d.enviar) return { enviados: 0, motivo: (d && d.motivo) || "" };
  const nome = String(d.nome || produto).trim(), por = String(d.por || "").trim();
  return espalhar(d.subs, { titulo: "Item Pausado", corpo: `${nome} foi pausado${por ? " por " + por : ""}.\nSaiu do cardápio do site até despausar.`, tag: "travado-" + String(produto).slice(0, 60), url: "/painel-vendas" });
}

// item despausado (destravado): "Item Despausado", qual e quem despausou (banco/item-despausado.sql; sai uma vez só e
// só se o aviso de pausa daquela vez tinha saído)
async function destravado(produto) {
  const d = await rpc("pc_aviso_destravado_preparar", { segredo: segredo(), qual: String(produto || "").slice(0, 120) });
  if (!d || !d.enviar) return { enviados: 0, motivo: (d && d.motivo) || "" };
  const nome = String(d.nome || produto).trim(), por = String(d.por || "").trim();
  return espalhar(d.subs, { titulo: "Item Despausado", corpo: `${nome} foi despausado${por ? " por " + por : ""}.\nVoltou para o cardápio do site.`, tag: "despausado-" + String(produto).slice(0, 60), url: "/painel-vendas" });
}

// aviso de teste (botão do aplicativo / do painel): manda os dois avisos, com pedidos de verdade dos últimos dias.
//   "Novo Pedido! #nº (teste)": o pedido que está em andamento (em análise, produção ou na rua); sem nenhum, o último que chegou.
//   "Pedido Pago (teste)": o último entregue, com o total do dia de agora.
// Os pedidos vêm com o login do dono (pc_movimento); venda de balcão e cancelado ficam de fora.
async function teste(token) {
  const d = await rpc("pc_aviso_dados", { segredo: segredo(), dia: null });
  if (!(d.subs || []).length) return { celulares: 0, enviados: 0 };
  let peds = [];
  if (token) {
    try {
      const m = await rpc("pc_movimento", { a_partir: new Date(Date.now() - 3 * 864e5).toISOString() }, token);
      peds = ((m && m.pedidos) || []).filter(p => p && p.status !== "cancelado" && String(p.manual) !== "true");
    } catch (e) {}
  }
  const chegada = p => Date.parse(p.quando) || 0, fim = p => Date.parse((p.horas && p.horas.entregue) || p.quando) || 0;
  const porChegada = peds.slice().sort((a, b) => chegada(b) - chegada(a));
  const doNovo = porChegada.find(p => ["recebido", "producao", "motoboy"].includes(p.status)) || porChegada[0];
  const doFim = peds.filter(p => p.status === "entregue").sort((a, b) => fim(b) - fim(a))[0];
  let avisos = 1;
  if (doNovo) {
    const linha = produtos(doNovo.itens);
    await espalhar(d.subs, { titulo: `Novo Pedido! #${doNovo.numero} (teste)`, corpo: (linha ? linha + "\n" : "") + `Valor ${brl(doNovo.total)}`, tag: "teste-novo", url: "/painel-vendas" });
    avisos = 2;
  }
  const r = await espalhar(d.subs, { titulo: "Pedido Pago (teste)", corpo: texto(doFim ? doFim.total : 0, d.dia_total), tag: "teste", url: "/painel-vendas", dia: +d.dia_total || 0 });
  return Object.assign(r, { avisos, pedido_novo: doNovo ? String(doNovo.numero) : null, pedido_concluido: doFim ? String(doFim.numero) : null });
}

module.exports = { novo, concluido, travado, destravado, teste, produtos, cifrar, vapid, brl, VAPID_PUB };
