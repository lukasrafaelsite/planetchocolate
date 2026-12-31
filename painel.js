/* Painel da loja — núcleo: entrada, menu, Início (vendas por dia) e Produção.
   As outras áreas ficam em painel-cardapio.js (Cardápio e Loja) e painel-clientes.js (Clientes e Meta). */
(function () {
  const B = window.BASE;
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const r2 = v => Math.round(v * 100) / 100;
  const brl = v => "R$ " + r2(v).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const p2 = n => String(n).padStart(2, "0");
  // horas sempre no horário da loja: Rondônia (UTC−4, sem horário de verão), em qualquer aparelho
  const naLoja = d => new Date(new Date(d).getTime() - 240 * 60000);
  const diaLocal = d => { const x = naLoja(d); return `${x.getUTCFullYear()}-${p2(x.getUTCMonth() + 1)}-${p2(x.getUTCDate())}`; };
  const hm = d => { const x = naLoja(d); return isNaN(x) ? "" : `${p2(x.getUTCHours())}:${p2(x.getUTCMinutes())}`; };
  const dm = d => { const x = naLoja(d); return isNaN(x) ? "" : `${p2(x.getUTCDate())}/${p2(x.getUTCMonth() + 1)}`; };
  const minutosDesde = d => Math.max(0, Math.round((Date.now() - new Date(d)) / 6e4));
  const ha = d => { const m = minutosDesde(d); return m < 1 ? "agora" : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.floor(m / 60)} h${m % 60 && m < 600 ? " " + (m % 60) + " min" : ""}` : `há ${Math.floor(m / 1440)} ${Math.floor(m / 1440) === 1 ? "dia" : "dias"}`; };
  const quando = d => (diaLocal(d) === diaLocal(Date.now()) ? "hoje" : diaLocal(d) === diaLocal(Date.now() - 864e5) ? "ontem" : dm(d)) + " às " + hm(d);
  const telFmt = t => { const d = B.dig(t); return d.length < 10 || d.length > 11 ? String(t || "").trim() : `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}`; };
  const zap = t => "https://wa.me/55" + B.dig(t);
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const CALDA = `<svg class="calda" viewBox="0 0 390 34" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0h390v10c-14 0-16 18-28 18s-12-14-26-14-10 20-26 20-14-22-30-22-12 12-26 12-12-16-28-16-12 22-28 22-14-18-28-18-10 10-24 10-16-14-30-14-12 18-26 18-14-12-28-12-10 8-24 8-14-14-26-14-10 10-22 10V0z"/></svg>`;
  const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICO = {
    inicio: svg('<path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z"/>'),
    producao: svg('<path d="M4 12h16a8 8 0 0 1-16 0z"/><path d="M9 3.5c-1 1.4 1 2.6 0 4M13 3.5c-1 1.4 1 2.6 0 4"/>'),
    cardapio: svg('<path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
    clientes: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5 6-5s5.4 1.6 6 5"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M17.5 15.3c1.9.6 3.1 2.2 3.5 4.7"/>'),
    meta: svg('<path d="M4 10v4h3l8 4V6l-8 4z"/><path d="M18 9.5a3.5 3.5 0 0 1 0 5M8 14.5l1 5h2.2l-.7-4"/>'),
    loja: svg('<path d="M4 9 5.5 4h13L20 9"/><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9v11H4z"/><path d="M10 20v-5h4v5"/>'),
    x: svg('<path d="M6 6l12 12M18 6 6 18"/>'), mais: svg('<path d="M12 5v14M5 12h14"/>'),
    lapis: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>'), lixo: svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
    cima: svg('<path d="m6 14 6-6 6 6"/>'), baixo: svg('<path d="m6 10 6 6 6-6"/>'), esq: svg('<path d="m14 6-6 6 6 6"/>'), dir: svg('<path d="m10 6 6 6-6 6"/>'),
    estrela: svg('<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>'),
    banner: svg('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m3 16 5-5 4 4 3-3 6 6"/><circle cx="15.5" cy="9.5" r="1.3"/>'),
    pausa: svg('<path d="M8 5v14M16 5v14"/>'), olho: svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    olhoNao: svg('<path d="M3 3l18 18M10.6 5.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.5 6.6C3.6 8.6 2 12 2 12s3.6 7 10 7c1.6 0 3-.4 4.3-1"/>'),
    copiar: svg('<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>'),
    zap: svg('<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/><path d="M9 9.5c.3 1.8 2.2 3.9 4.6 4.6l1.2-1.1 1.7.8-.4 1.4c-3.4.4-7.4-3.3-7.6-6.9l1.4-.5.8 1.7z" fill="currentColor" stroke="none"/>'),
    som: svg('<path d="M4 10v4h3l5 4V6l-5 4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'), mudo: svg('<path d="M4 10v4h3l5 4V6l-5 4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>'),
    certo: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'), lupa: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
    financeiro: svg('<path d="M4 7.5h14a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 7.5V6a2 2 0 0 1 2-2h10v3.5"/><circle cx="16" cy="13.7" r="1.2"/>'),
    relatorios: svg('<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9.2 17v-3M12.5 17v-6M15.8 17v-4.2"/>'),
    baixar: svg('<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14"/>'), menos: svg('<path d="M5 12h14"/>'),
    impressora: svg('<path d="M7 8.5V3.5h10v5"/><rect x="3" y="8.5" width="18" height="8.5" rx="2.2"/><path d="M7 14h10v6.5H7z"/><path d="M17 11.5h.01"/>'),
  };

  // tudo que o painel está mostrando
  const E = { loja: null, cardapio: null, pedidos: [], checkouts: [], eventos: [], anuncios: [], meta: null, fin: null, exemplos: "" };
  // identificação do pedido: o número pode se repetir de vez em quando; o id, não
  const chave = p => p.id || p.numero;
  // no banco os eventos chegam somados (n = quantos); na demonstração, um por linha
  const qtdEv = e => e.n || 1;
  const P = window.PAINEL = { telas: {}, E };
  const ORDEM = ["inicio", "producao", "whatsapp", "financeiro", "relatorios", "cardapio", "clientes", "meta", "loja", "entregas", "impressora", "celular"];
  let atual = "", novosAgora = new Set(), relogioTique = 0, pixVisto = 0;

  // ---------- contas usadas em mais de uma área ----------
  const vendidos = () => E.pedidos.filter(p => p.status !== "cancelado");
  const emAberto = () => E.pedidos.filter(p => ["recebido", "producao", "motoboy"].includes(p.status) && Date.now() - new Date(p.quando) < 24 * 36e5);
  // carrinho abandonado: começou a finalizar, não confirmou, já passou de 15 min (ou saiu do site) e não pediu depois
  function abandonados() {
    const ultimoPedido = {}; E.pedidos.forEach(p => { if (!ultimoPedido[p.tel_d] || p.quando > ultimoPedido[p.tel_d]) ultimoPedido[p.tel_d] = p.quando; });
    // o pedido e a finalização podem chegar ao banco quase juntos e fora de ordem: 2 minutos de folga contam como a mesma compra
    const pediuDepois = c => ultimoPedido[c.tel_d] && new Date(ultimoPedido[c.tel_d]).getTime() > new Date(c.quando).getTime() - 120000;
    return E.checkouts.filter(c => !c.pedido && !c.tirado && c.tel_d && !(c.itens && !c.itens.length) && (c.saiu || minutosDesde(c.quando) >= 10) && !pediuDepois(c));
  }
  // ---------- dinheiro: como cada venda entrou ----------
  const FORMAS = { pix_site: "Pix pelo site", pix_cnpj: "Pix no CNPJ", credito: "Maquininha · crédito", debito: "Maquininha · débito", cartao: "Maquininha", dinheiro: "Dinheiro", outro: "Outra forma" };
  // forma escolhida pelo cliente no site, traduzida para as formas do Financeiro
  const formaDoPedido = p => { const t = String(p.pag || "").toLowerCase(); return /pix/.test(t) ? (/site/.test(t) ? "pix_site" : "pix_cnpj") : /d[eé]bito/.test(t) ? "debito" : /cr[eé]dito/.test(t) ? "credito" : /cart|maquin/.test(t) ? "cartao" : /dinheiro|esp[eé]cie/.test(t) ? "dinheiro" : "outro"; };
  // Situação do dinheiro de um pedido. Sem baixa feita à mão, pedido entregue conta como recebido na forma que o cliente escolheu.
  function caixa(p) {
    const f = p.fin || {}, valor = f.valor === undefined || f.valor === null ? p.total : f.valor;
    if (p.status === "cancelado") return { estado: f.recebido && f.forma === "pix_site" ? "devolver" : "fora", forma: f.forma, valor, quando: f.recebido };
    if (f.recebido) return { estado: "recebido", forma: f.forma || formaDoPedido(p), valor, quando: f.recebido, liquido: f.liquido, dobrado: f.pix_dobrado };
    if (f.espera === "pix") return { estado: "pix", forma: "pix_site", valor: p.total };
    if (f.aberto) return { estado: "aberto", forma: formaDoPedido(p), valor: p.total };
    if (p.status === "entregue") return { estado: "recebido", auto: true, forma: formaDoPedido(p), valor: p.total, quando: p.horas.entregue || p.quando };
    return { estado: "aberto", andamento: true, forma: formaDoPedido(p), valor: p.total };
  }
  // períodos usados no Financeiro e nos Relatórios
  const PERIODOS = [["hoje", "Hoje"], ["7", "7 dias"], ["30", "30 dias"], ["mes", "Este mês"], ["mes_passado", "Mês passado"], ["datas", "Datas"]];
  function faixa(per, de, ate) {
    const h = new Date(); h.setHours(0, 0, 0, 0);
    const dia = (b, n) => new Date(b.getFullYear(), b.getMonth(), b.getDate() + n).getTime(), lerData = t => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
    let ini = h.getTime(), fim = dia(h, 1);
    if (per === "7" || per === "30") ini = dia(h, 1 - +per);
    else if (per === "mes") ini = new Date(h.getFullYear(), h.getMonth(), 1).getTime();
    else if (per === "mes_passado") { ini = new Date(h.getFullYear(), h.getMonth() - 1, 1).getTime(); fim = new Date(h.getFullYear(), h.getMonth(), 1).getTime(); }
    else if (per === "datas") { let a = lerData(de) || h, b = lerData(ate) || a; if (a > b) [a, b] = [b, a]; ini = a.getTime(); fim = dia(b, 1); }
    const f = t => new Date(t).toLocaleDateString("pt-BR"), ultimo = fim - 1;
    return { ini, fim, texto: f(ini) === f(ultimo) ? f(ini) : `${f(ini)} a ${f(ultimo)}`, dias: Math.round((fim - ini) / 864e5) };
  }
  function precoMinimo(p) {
    let v = p.preco || 0;
    (p.adicionais || []).forEach(g => {
      // as primeiras "grátis" escolhas do grupo não são cobradas (igual ao site)
      if (g.min > 0) { const precos = g.opcoes.map(o => o.preco || 0).sort((a, b) => a - b); v += g.modo_preco === "soma" ? precos.slice(g.gratis || 0, g.min).reduce((s, x) => s + x, 0) : (precos[0] || 0); }
    });
    return v;
  }

  // ---------- avisos, gaveta e janelinhas ----------
  function aviso(t) { const el = $("#aviso"); el.textContent = t; el.hidden = false; clearTimeout(aviso.t); aviso.t = setTimeout(() => el.hidden = true, 2600); }
  function gaveta({ olho, titulo, corpo, pe }) {
    const veu = document.createElement("div"); veu.className = "veu";
    veu.innerHTML = `<section class="gaveta" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
      <header class="gaveta-cab"><h2>${olho ? `<small>${esc(olho)}</small>` : ""}<span data-titulo>${esc(titulo)}</span></h2><button class="ic-bt" data-fechar aria-label="Fechar">${ICO.x}</button>${CALDA}</header>
      <div class="gaveta-corpo">${corpo}</div>${pe ? `<footer class="gaveta-pe">${pe}</footer>` : ""}</section>`;
    const fechar = () => { veu.remove(); document.removeEventListener("keydown", tecla); if (!$("#camada").children.length) document.body.style.overflow = ""; };
    const tecla = e => { if (e.key === "Escape" && $("#camada").lastChild === veu) fechar(); };
    veu.addEventListener("mousedown", e => { if (e.target === veu) fechar(); });
    veu.addEventListener("click", e => { if (e.target.closest("[data-fechar]")) fechar(); });
    document.addEventListener("keydown", tecla);
    $("#camada").appendChild(veu); document.body.style.overflow = "hidden";
    return { el: veu, fechar };
  }
  function janela(html, montar) {
    return new Promise(ok => {
      const veu = document.createElement("div"); veu.className = "veu centro";
      veu.innerHTML = `<div class="janela" role="dialog" aria-modal="true">${html}</div>`;
      const sair = v => { veu.remove(); document.removeEventListener("keydown", tecla); ok(v); };
      const tecla = e => { if (e.key === "Escape") sair(null); };
      veu.addEventListener("mousedown", e => { if (e.target === veu) sair(null); });
      document.addEventListener("keydown", tecla);
      $("#camada").appendChild(veu); montar(veu, sair);
    });
  }
  const confirmar = ({ titulo, texto, sim = "Confirmar", perigo }) => janela(
    `<h3>${esc(titulo)}</h3>${texto ? `<p>${esc(texto)}</p>` : ""}<div class="acoes"><button class="bt fantasma" data-n>Voltar</button><button class="bt ${perigo ? "choc" : "cara"}" data-s>${esc(sim)}</button></div>`,
    (v, sair) => { $("[data-n]", v).onclick = () => sair(false); $("[data-s]", v).onclick = () => sair(true); $("[data-s]", v).focus(); }).then(Boolean);
  const perguntar = ({ titulo, rotulo, valor = "", sim = "Salvar", dica = "", vazioOk = false }) => janela(
    `<form><h3>${esc(titulo)}</h3><label class="cp" style="margin-top:16px"><span>${esc(rotulo)}</span><input value="${esc(valor)}" maxlength="80">${dica ? `<small>${esc(dica)}</small>` : ""}</label>
      <div class="acoes"><button type="button" class="bt fantasma" data-n>Voltar</button><button class="bt cara">${esc(sim)}</button></div></form>`,
    (v, sair) => { const i = $("input", v); $("[data-n]", v).onclick = () => sair(null); $("form", v).onsubmit = e => { e.preventDefault(); const t = i.value.trim(); if (t || vazioOk) sair(t); else i.focus(); }; setTimeout(() => { i.focus(); i.select(); }, 30); });

  const cab = ({ olho, titulo, texto = "", acoes = "", extra = "" }) => `<header class="cab"><div class="cab-linha"><div><span class="olho">${olho}</span><h1>${titulo}</h1>${texto ? `<p>${texto}</p>` : ""}</div>${acoes ? `<div class="cab-acoes">${acoes}</div>` : ""}</div>${extra}${CALDA}</header>`;
  const faixaDemo = () => E.exemplos === "sim" ? `<div class="demo"><span><b>Demonstração.</b> Os pedidos, clientes e números abaixo são de exemplo, para você ver o painel funcionando.</span><button data-acao="apagar-exemplos">Apagar os exemplos</button></div>` : "";

  // ---------- som de pedido novo ----------
  let audio, somLigado = localStorage.getItem("pc_painel_som") !== "nao";
  function tocar() {
    if (!somLigado) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      [[880, 0], [1175, .16], [1568, .32]].forEach(([f, t]) => {
        const o = audio.createOscillator(), g = audio.createGain(), i = audio.currentTime + t;
        o.type = "sine"; o.frequency.value = f; g.gain.setValueAtTime(.0001, i); g.gain.exponentialRampToValueAtTime(.28, i + .02); g.gain.exponentialRampToValueAtTime(.0001, i + .34);
        o.connect(g).connect(audio.destination); o.start(i); o.stop(i + .36);
      });
    } catch (e) {}
  }
  document.addEventListener("pointerdown", () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); } catch (e) {} }, { once: true });

  // ---------- menu ----------
  function pintarMenu() {
    const recebidos = emAberto().filter(p => p.status === "recebido").length, parados = abandonados().filter(c => !c.contatado).length;
    const conta = { producao: recebidos, clientes: parados, whatsapp: P.contaWhatsapp || 0 };   // whatsapp: conversas que pedem uma pessoa (painel-whatsapp.js)
    const botoes = ORDEM.filter(n => P.telas[n]).map(n => `<button data-ir="${n}" class="${n === atual ? "on" : ""}"${n === atual ? ' aria-current="page"' : ""}>${P.telas[n].icone}<span>${P.telas[n].rotulo}</span>${conta[n] ? `<b class="conta${n === "producao" ? " pulsa" : ""}">${conta[n]}</b>` : ""}</button>`).join("");
    const baixo = $("#nav-baixo"), rolado = baixo.scrollLeft;
    $("#nav-lado").innerHTML = botoes; baixo.innerHTML = botoes; baixo.scrollLeft = rolado;
    document.title = (recebidos ? `(${recebidos}) ` : "") + P.telas[atual || "inicio"].rotulo + " — Painel " + E.loja.nome;
  }
  async function ir(nome, semRolagem) {
    if (!P.telas[nome]) nome = "inicio";
    const de = P.telas[atual];
    if (de && de.sujo && nome !== atual) {
      if (!await confirmar({ titulo: "Sair sem salvar?", texto: "Você mudou dados em " + de.rotulo + " e ainda não salvou.", sim: "Sair sem salvar", perigo: true })) return;
      de.sujo = false;
    }
    const tela = $("#tela"); tela.onclick = tela.oninput = tela.onchange = null;
    atual = nome; if (location.hash !== "#" + nome) history.replaceState(null, "", "#" + nome);
    pintarMenu(); P.telas[nome].montar($("#tela"));
    if (!semRolagem) {
      window.scrollTo(0, 0);
      const baixo = $("#nav-baixo"), on = $(".on", baixo);   // no celular a barra de baixo rola: deixa a área aberta à vista
      if (on) baixo.scrollLeft = on.offsetLeft - (baixo.clientWidth - on.offsetWidth) / 2;
    }
  }
  const remontar = () => ir(atual, true);

  // ---------- leitura dos dados ----------
  async function lerMovimento() { [E.pedidos, E.checkouts, E.eventos] = await Promise.all([B.pedidos(), B.checkouts(), B.eventos()]); }
  async function lerTudo() { [E.loja, E.cardapio, E.anuncios, E.meta, E.fin] = await Promise.all([B.loja(), B.cardapio(), B.anuncios(), B.meta(), B.fin().catch(e => (e && e.status === 404 ? { faltaSql: true } : null))]); await lerMovimento(); }
  const marcaFin = p => { const f = p.fin || {}; return f.recebido ? "r" + (f.forma || "") + (f.valor || "") : f.espera ? "e" : f.aberto ? "a" : ""; };
  const esperandoPix = () => E.pedidos.filter(p => (p.fin || {}).espera === "pix" && !(p.fin || {}).recebido && p.status !== "cancelado" && Date.now() - new Date(p.quando) < 3 * 36e5);
  const assinatura = () => E.pedidos.length + "|" + E.pedidos.slice(0, 80).map(p => chave(p) + p.status + marcaFin(p)).join() + "|" + E.checkouts.length + "|" + E.checkouts.slice(0, 40).map(c => (c.pedido || "") + (c.saiu ? 1 : 0)).join() + "|" + E.eventos.reduce((s, e) => s + qtdEv(e), 0);
  async function tique() {
    const antes = assinatura(), conhecidos = new Set(E.pedidos.map(chave)), noPix = new Set(esperandoPix().map(chave));
    // cliente que pagou e fechou o site antes da confirmação: o painel pergunta ao banco se o Pix já caiu
    if (noPix.size && Date.now() - pixVisto > 15000) { pixVisto = Date.now(); B.conferirPix().catch(() => {}); }
    try { await lerMovimento(); } catch (e) { return; }
    const novos = E.pedidos.filter(p => !conhecidos.has(chave(p)) && p.status === "recebido");
    const pagos = E.pedidos.filter(p => noPix.has(chave(p)) && (p.fin || {}).recebido);
    novosAgora = new Set(novos.map(chave));
    if (novos.length) { tocar(); aviso(novos.length === 1 ? `Pedido novo: nº ${novos[0].numero}` : `${novos.length} pedidos novos`); }
    else if (pagos.length) { tocar(); aviso(pagos.length === 1 ? `Pix do pedido nº ${pagos[0].numero} caiu` : `${pagos.length} pagamentos por Pix caíram`); }
    const mudou = antes !== assinatura();
    if (mudou) pintarMenu();
    const t = P.telas[atual]; if (t && t.atualizar) t.atualizar($("#tela"), mudou);
    depoisDeLer();
  }
  // outras partes (impressora) olham os pedidos a cada leitura
  const depoisDeLer = () => (P.depoisDeLer || []).forEach(f => { try { f(); } catch (e) {} });

  // =====================================================================
  // INÍCIO — vendas de pedidos confirmados, somando por dia
  // =====================================================================
  P.telas.inicio = {
    rotulo: "Início", icone: ICO.inicio, dias: 14,
    montar(el) {
      const hoje = diaLocal(Date.now()), ontem = diaLocal(Date.now() - 864e5), porDia = {};
      vendidos().forEach(p => { const d = diaLocal(p.quando); const x = porDia[d] || (porDia[d] = { v: 0, n: 0 }); x.v += p.total; x.n++; });
      const H = porDia[hoje] || { v: 0, n: 0 }, O = porDia[ontem] || { v: 0, n: 0 }, noBalcao = vendidos().filter(p => p.manual && diaLocal(p.quando) === hoje).length;
      const [reais, cent] = r2(H.v).toFixed(2).split(".");
      const ab = emAberto(), conta = s => ab.filter(p => p.status === s).length;
      const dias = Array.from({ length: this.dias }, (_, i) => { const t = Date.now() - (this.dias - 1 - i) * 864e5, d = diaLocal(t); return { d, t, ...(porDia[d] || { v: 0, n: 0 }) }; });
      const max = Math.max(1, ...dias.map(d => d.v)), tot = dias.reduce((s, d) => s + d.v, 0), ped = dias.reduce((s, d) => s + d.n, 0);
      const melhor = dias.reduce((a, d) => d.v > a.v ? d : a, dias[0]);
      const sem = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
      // mais pedidos no período
      const inicioPeriodo = dias[0].d, qtd = {};
      vendidos().filter(p => diaLocal(p.quando) >= inicioPeriodo).forEach(p => p.itens.forEach(i => { const x = qtd[i.nome] || (qtd[i.nome] = { n: 0, v: 0 }); x.n += i.qtd; x.v += (i.unit || 0) * i.qtd; }));
      const rank = Object.entries(qtd).sort((a, b) => b[1].n - a[1].n).slice(0, 6), topo = rank.length ? rank[0][1].n : 1;
      // caminho do cliente hoje
      const ev = n => E.eventos.filter(e => e.ev === n && diaLocal(e.t) === hoje).reduce((s, e) => s + qtdEv(e), 0);
      const f = { v: ev("PageView"), c: ev("ViewContent"), i: ev("InitiateCheckout"), p: ev("Purchase") }, base = Math.max(1, f.v);
      el.innerHTML = `<header class="cab"><div class="ini-topo">
          <div><span class="olho">${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })} · vendido hoje</span>
            <b class="valorzao num"><small>R$</small>${reais.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}<sup>,${cent}</sup></b>
            <p class="hoje-meta"><b>${H.n}</b> ${H.n === 1 ? "pedido confirmado" : "pedidos confirmados"}${noBalcao ? ` (${noBalcao} no balcão)` : ""} · ticket médio <b>${brl(H.n ? H.v / H.n : 0)}</b> · ontem fechou em <b>${brl(O.v)}</b></p></div>
          <div class="agora"><span class="olho">Agora na produção</span>
            <div class="agora-linha"><div class="${conta("recebido") ? "quente" : ""}"><b class="num">${conta("recebido")}</b><span>esperando</span></div><div><b class="num">${conta("producao")}</b><span>fazendo</span></div><div><b class="num">${conta("motoboy")}</b><span>saindo</span></div></div>
            <button class="bt cara" data-ir="producao">Abrir a produção</button></div>
        </div>${CALDA}</header>
        <div class="miolo">${faixaDemo()}
          <section class="bloco">
            <div class="graf-cab"><div><span class="olho">Pedidos confirmados</span><h2 class="h2">Vendas por dia</h2></div>
              <div class="seg" role="group" aria-label="Período">${[7, 14, 30].map(n => `<button data-dias="${n}" class="${n === this.dias ? "on" : ""}">${n} dias</button>`).join("")}</div></div>
            <div class="barras" role="img" aria-label="Vendas por dia nos últimos ${this.dias} dias">${dias.map((d, i) => `<div class="barra${d.d === hoje ? " hoje" : ""}${d.v ? "" : " zero"}" tabindex="0" style="--h:${(d.v / max * 100).toFixed(1)}%;--i:${i}"><b>${brl(d.v)} · ${d.n} ped.</b><i></i></div>`).join("")}</div>
            <div class="barras-dias" aria-hidden="true">${dias.map(d => `<span class="${d.d === hoje ? "hoje" : ""}"><b>${d.d.slice(8)}</b>${this.dias > 14 ? "" : d.d === hoje ? "hoje" : sem[new Date(d.t).getDay()]}</span>`).join("")}</div>
            <div class="resumo4">
              <div><b class="num">${brl(tot)}</b><span>vendido em ${this.dias} dias</span></div>
              <div><b class="num">${ped}</b><span>pedidos confirmados</span></div>
              <div><b class="num">${brl(ped ? tot / ped : 0)}</b><span>ticket médio</span></div>
              <div><b class="num">${melhor.v ? brl(melhor.v) : "—"}</b><span>${melhor.v ? `melhor dia: ${sem[new Date(melhor.t).getDay()]}, ${dm(melhor.t)}` : "melhor dia"}</span></div>
            </div>
          </section>
          <section class="bloco duas">
            <div><span class="olho">Últimos ${this.dias} dias</span><h2 class="h2">O que mais sai</h2>
              ${rank.length ? `<ol class="rank">${rank.map(([n, x]) => `<li style="--p:${(x.n / topo).toFixed(3)}"><span>${esc(n)}</span><b class="num">${x.n} <small>un. · ${brl(x.v)}</small></b><i></i></li>`).join("")}</ol>` : `<p class="vazio"><b>Ainda sem vendas</b>Quando os pedidos entrarem, os campeões aparecem aqui.</p>`}</div>
            <div><span class="olho">Hoje no site</span><h2 class="h2">Do clique ao pedido</h2>
              <div class="funil">
                <div class="funil-ln" style="--p:1"><span>Entraram no site</span><b class="num">${f.v}</b><i></i></div>
                <div class="funil-ln" style="--p:${f.c / base}"><span>Viram os produtos</span><b class="num">${f.c}<em>${pct(f.c, f.v)}%</em></b><i></i></div>
                <div class="funil-ln" style="--p:${f.i / base}"><span>Começaram a finalizar</span><b class="num">${f.i}<em>${pct(f.i, f.v)}%</em></b><i></i></div>
                <div class="funil-ln compra" style="--p:${f.p / base}"><span>Confirmaram o pedido</span><b class="num">${f.p}<em>${pct(f.p, f.v)}%</em></b><i></i></div>
              </div>
              <p class="nota" style="margin-top:14px">Os números por anúncio ficam em <button class="bt fantasma mini" data-ir="meta">Meta</button></p></div>
          </section>
        </div>`;
      $$("[data-dias]", el).forEach(b => b.onclick = () => { this.dias = +b.dataset.dias; this.montar(el); });
    },
    atualizar(el, mudou) { if (mudou) this.montar(el); },
  };

  // =====================================================================
  // PRODUÇÃO — a fila da cozinha
  // =====================================================================
  const COLUNAS = [["recebido", "Recebidos", "Chegou"], ["producao", "Em produção", "Fazendo"], ["motoboy", "Prontos e na rua", "Saindo"]];
  const TIPO = { entrega: "Entrega", retirada: "Retirada", local: "Na mesa" };
  const AVANCA = {
    recebido: { entrega: "Começar a produzir", retirada: "Começar a produzir", local: "Começar a produzir" },
    producao: { entrega: "Saiu com o motoboy", retirada: "Pronto para retirar", local: "Pronto para servir" },
    motoboy: { entrega: "Entregue", retirada: "Cliente retirou", local: "Servido" },
  };
  const limiteMin = p => { const n = (String((p.tipo === "entrega" ? E.loja.tempo_entrega : E.loja.tempo_retirada) || "").match(/\d+/g) || []).map(Number); return n.length ? Math.max(...n) : 50; };
  const rotuloGrupo = t => { const r = String(t).replace(/[:\s]+$/, "").replace(/^escolha\s+((o|a|os|as|seu|sua|seus|suas)\s+)?/i, ""); return r.charAt(0).toUpperCase() + r.slice(1); };
  function comanda(p) {
    const atrasado = minutosDesde(p.quando) > limiteMin(p), e = p.endereco, i = B.ETAPAS.indexOf(p.status), cx = caixa(p);
    return `<article class="cmd${atrasado ? " atrasado" : ""}${novosAgora.has(chave(p)) ? " novo" : ""}" data-k="${esc(chave(p))}" data-n="${esc(p.numero)}">
      <div class="cmd-topo"><b class="cmd-n num"><small>Nº</small>${esc(p.numero)}</b><span class="tipo ${p.tipo}">${TIPO[p.tipo] || ""}${p.tipo === "local" && p.mesa ? " " + esc(p.mesa) : ""}</span><time class="ha num" data-desde="${esc(p.quando)}">${ha(p.quando)}</time></div>
      <div class="cmd-cli"><span>${esc(p.nome)}</span><a href="${zap(p.tel)}" target="_blank" rel="noopener">${esc(telFmt(p.tel))}</a></div>
      <ul class="cmd-it">${p.itens.map(x => `<li><b class="num">${x.qtd}x</b>${esc(x.nome)}
        ${(x.resumo || []).map(r => `<small><span>${esc(rotuloGrupo(r.grupo))}:</span> ${esc(r.itens.map(t => t.replace(/^1x /, "")).join(", "))}</small>`).join("")}
        ${x.obs ? `<em>${esc(x.obs)}</em>` : ""}</li>`).join("")}</ul>
      <div class="cmd-info">
        ${e ? `<div><span>Entregar em</span>${esc(e.rua)}, ${esc(e.num)}${e.comp ? " — " + esc(e.comp) : ""} · <b>${esc(e.bairro)}</b>${e.ref ? ` · ref.: ${esc(e.ref)}` : ""}</div>` : ""}
        <div><span>Pagamento</span>${esc(p.pag)}${p.troco ? ` · <b>troco para R$ ${esc(p.troco)}</b>` : /dinheiro/i.test(p.pag) ? " · não precisa de troco" : ""}${p.descartaveis ? " · com descartáveis" : ""}${cx.estado === "pix" ? ` <b class="selo-pag espera">esperando o Pix</b>` : cx.estado === "recebido" && !cx.auto ? ` <b class="selo-pag pago">pago ${brl(cx.valor)}</b>` : ""}</div>
      </div>
      <div class="cmd-total"><span>${p.taxa ? `entrega ${brl(p.taxa)}` : p.tipo === "entrega" ? "entrega grátis" : ""}</span><b class="num">${brl(p.total)}</b></div>
      <div class="cmd-pe"><button class="bt cara avanca" data-status="${B.ETAPAS[i + 1]}">${AVANCA[p.status][p.tipo] || "Avançar"}</button>
        ${i > 0 ? `<button class="bt fantasma" data-status="${B.ETAPAS[i - 1]}">Voltar etapa</button>` : ""}<button class="bt fantasma" data-imprimir>${ICO.impressora}Imprimir</button><button class="bt perigo" data-cancelar>Cancelar pedido</button></div>
    </article>`;
  }
  P.telas.producao = {
    rotulo: "Produção", icone: ICO.producao, aba: "recebido", quieto: false,
    montar(el) {
      const ab = emAberto().sort((a, b) => a.quando < b.quando ? -1 : 1), hoje = diaLocal(Date.now());
      const fim = E.pedidos.filter(p => !p.manual && ["entregue", "cancelado"].includes(p.status) && diaLocal(p.horas[p.status] || p.quando) === hoje);
      const de = s => ab.filter(p => p.status === s), imp = P.impAtiva ? P.impAtiva() : false;
      if (!de(this.aba).length && ab.length && !this.escolheu) this.aba = (COLUNAS.find(c => de(c[0]).length) || COLUNAS[0])[0];
      el.innerHTML = cab({
        olho: "Cozinha · atualiza sozinho", titulo: "Produção",
        texto: ab.length ? `${ab.length} ${ab.length === 1 ? "pedido em andamento" : "pedidos em andamento"}. O mais antigo fica em cima. Cada toque aqui muda o que o cliente vê em “Acompanhar”.` : "Nenhum pedido em andamento agora. Quando alguém confirmar um pedido no site, ele aparece aqui na hora, com aviso sonoro.",
        acoes: `<span class="relogio num" id="relogio">${hm(Date.now())}</span><button class="bt linha" data-acao="som" aria-pressed="${somLigado}">${somLigado ? ICO.som + "Som ligado" : ICO.mudo + "Som desligado"}</button>${P.impAtiva ? `<button class="bt linha${imp ? " imp-on" : ""}" data-ir="impressora">${ICO.impressora}${imp ? "Imprimindo sozinho" : "Impressora"}</button>` : ""}`,
      }) + `<div class="miolo">${faixaDemo()}
        <div class="etapas-abas" role="tablist">${COLUNAS.map(([s, , curto]) => `<button role="tab" data-aba="${s}" class="${s === this.aba ? "on" : ""}" aria-selected="${s === this.aba}"><b class="num">${de(s).length}</b>${curto}</button>`).join("")}</div>
        <div class="trilho${this.quieto ? " quieto" : ""}">${COLUNAS.map(([s, nome]) => `<section class="col${s === this.aba ? " on" : ""}" data-col="${s}">
          <div class="col-cab"><h2>${nome}</h2><b class="num">${de(s).length}</b></div>
          ${de(s).length ? `<div class="col-lista">${de(s).map(comanda).join("")}</div>` : `<p class="col-vazia">${{ recebido: "Nenhum pedido esperando.", producao: "Nada sendo feito agora.", motoboy: "Nada pronto ou na rua." }[s]}</p>`}
        </section>`).join("")}</div>
        <section class="bloco"><details${this.fimAberto ? " open" : ""}><summary class="fim-cab"><h2 class="h2">Finalizados hoje</h2><span class="nota">${fim.filter(p => p.status === "entregue").length} entregues${fim.some(p => p.status === "cancelado") ? ` · ${fim.filter(p => p.status === "cancelado").length} cancelados` : ""}</span><em>ver lista</em></summary>
          <div class="fim-lista">${fim.length ? fim.map(p => `<div class="fim ${p.status}" data-k="${esc(chave(p))}" data-n="${esc(p.numero)}"><b class="num">${esc(p.numero)}</b><span>${esc(p.nome)}</span><span class="some">${esc(p.itens.map(i => `${i.qtd}x ${i.nome}`).join(", "))}</span><span class="num">${p.status === "cancelado" ? "cancelado" : hm(p.horas.entregue)} · ${brl(p.total)}</span><button class="bt fantasma mini" data-reabrir>Reabrir</button></div>`).join("") : `<p class="vazio">Nenhum pedido finalizado hoje ainda.</p>`}</div></details></section>
      </div>`;
      this.quieto = false;
      $$("[data-aba]", el).forEach(b => b.onclick = () => { this.aba = b.dataset.aba; this.escolheu = true; this.quieto = true; this.montar(el); });
      $("details", el).ontoggle = e => { this.fimAberto = e.target.open; };
      el.onclick = async e => {
        const linha = e.target.closest("[data-k]"); if (!linha) return;
        const k = linha.dataset.k, p = E.pedidos.find(x => chave(x) === k), bs = e.target.closest("[data-status]"); if (!p) return;
        const n = p.numero;
        if (e.target.closest("[data-imprimir]")) return P.imprimir && P.imprimir(p);
        let novo = bs ? bs.dataset.status : e.target.closest("[data-reabrir]") ? "motoboy" : "";
        if (e.target.closest("[data-cancelar]")) {
          const moto = P.entregaCancelavel && P.entregaCancelavel(p);
          if (!await confirmar({ titulo: `Cancelar o pedido nº ${n}?`, texto: `O cliente ${p.nome} vai ver o pedido como cancelado em “Acompanhar”, e ele sai da soma de vendas.${moto ? " O motoboy chamado na Charlun também é cancelado." : ""}`, sim: "Cancelar pedido", perigo: true })) return;
          if (moto && !await P.cancelarComMotoboy(p)) return;
          novo = "cancelado";
        }
        if (!novo) return;
        try { await B.mudarStatus(k, novo); await lerMovimento(); } catch (x) { return aviso("Não deu para mudar o pedido agora. Confira a internet e tente de novo."); }
        this.quieto = true; pintarMenu(); this.montar(el);
        aviso(novo === "cancelado" ? `Pedido nº ${n} cancelado` : `Nº ${n}: ${{ recebido: "voltou para recebidos", producao: "em produção", motoboy: p.tipo === "entrega" ? "saiu com o motoboy" : "pronto", entregue: "finalizado" }[novo]}`);
      };
    },
    atualizar(el, mudou) {
      if (mudou) { this.quieto = !novosAgora.size; return this.montar(el); }
      const r = $("#relogio", el); if (r) r.textContent = hm(Date.now());
      $$(".ha[data-desde]", el).forEach(t => { t.textContent = ha(t.dataset.desde); });
    },
  };

  // =====================================================================
  // DADOS DE EXEMPLO (só na demonstração)
  // =====================================================================
  async function semear() {
    if (B.modo !== "demonstracao") return;
    E.exemplos = await B._ler("exemplos", "");
    if (E.exemplos) return;
    if ((await B.pedidos()).length) { E.exemplos = "nao"; return B._gravar("exemplos", "nao"); }
    let s = 20261207; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const um = l => l[Math.floor(rnd() * l.length)], entre = (a, b) => a + Math.floor(rnd() * (b - a + 1)), iso = t => new Date(t).toISOString(), M = 6e4, agora = Date.now();
    const prods = E.cardapio.flatMap(c => c.produtos), pags = E.loja.pagamentos_na_entrega || ["Pix"], bairros = (E.loja.bairros || []).slice(0, 14);
    const gente = n => n.map((nome, i) => { const tel = `(69) 90000-${String(1001 + i * 37).padStart(4, "0")}`; return { nome, tel }; });
    const clientes = gente(["Ana Paula Souza", "Bruno Lima", "Carla Mendes", "Diego Rocha", "Elaine Castro", "Fábio Nunes", "Gabriela Reis", "Hugo Martins", "Isabela Freitas", "João Pedro Alves", "Karina Duarte", "Lucas Barros", "Marina Teles", "Natan Oliveira", "Olívia Prado", "Paulo Vítor Ramos", "Rafaela Moura", "Sérgio Pinto"]);
    const indecisos = ["Tatiane Borges", "Ulisses Faria", "Vanessa Leal", "William Cruz", "Yasmin Torres", "Zeca Antunes", "Bianca Araújo"].map((nome, i) => ({ nome, tel: `(69) 90000-${9001 + i * 41}` }));
    const ruas = ["Rua das Flores", "Av. Brasil", "Rua Sete de Setembro", "Rua Dom Pedro II", "Av. Tancredo Neves", "Rua das Mangueiras", "Rua Padre Chiquinho"];
    const origens = ["", "", "", "story-fondue", "story-fondue", "reels-acai"];
    const item = () => {
      const p = um(prods); let unit = p.preco || 0; const resumo = [];
      (p.adicionais || []).forEach(g => { if (g.min > 0 && g.opcoes.length) { const esc2 = []; for (let k = 0; k < g.min; k++) { const o = um(g.opcoes); esc2.push("1x " + o.nome); unit += o.preco || 0; } resumo.push({ grupo: g.titulo, itens: esc2 }); } });
      return { qtd: rnd() < .22 ? 2 : 1, nome: p.nome.trim(), unit: r2(unit), resumo, obs: rnd() < .14 ? um(["Sem granola, por favor", "Mandar bem gelado", "Caprichar no chocolate", "Separar a calda"]) : "" };
    };
    const pedidos = [], eventos = [], ev = (t, nome, v, an) => eventos.push({ ex: true, t, ev: nome, v: v || 0, an });
    const pedido = (t, status) => {
      const c = um(clientes), tipo = rnd() < .7 ? "entrega" : "retirada", b = um(bairros) || { nome: "Centro", taxa: 8 };
      const itens = Array.from({ length: entre(1, 3) }, item), sub = itens.reduce((x, i) => x + i.unit * i.qtd, 0), taxa = tipo === "entrega" ? b.taxa : 0, an = um(origens);
      const horas = { recebido: iso(t) }, ate = B.ETAPAS.indexOf(status === "cancelado" ? "recebido" : status);
      let passo = t; [0, entre(3, 8), entre(12, 20), entre(14, 26)].forEach((d, i) => { passo += d * M; if (i && i <= ate) horas[B.ETAPAS[i]] = iso(Math.min(passo, agora)); });
      if (status === "cancelado") horas.cancelado = iso(t + 5 * M);
      pedidos.push({ ex: true, numero: String(entre(10000, 99999)), quando: iso(t), nome: c.nome, tel: c.tel, tel_d: B.dig(c.tel), tipo, pag: um(pags), troco: "", descartaveis: rnd() < .5,
        endereco: tipo === "entrega" ? { rua: um(ruas), num: String(entre(12, 980)), comp: rnd() < .25 ? "casa dos fundos" : "", ref: rnd() < .25 ? "perto da praça" : "", bairro: b.nome } : null,
        itens, subtotal: r2(sub), taxa, total: r2(sub + taxa), status, horas, an });
      ev(t - 8 * M, "PageView", 0, an); ev(t - 6 * M, "ViewContent", 0, an); ev(t - 2 * M, "InitiateCheckout", r2(sub + taxa), an); ev(t - M, "AddPaymentInfo", r2(sub + taxa), an);
      if (status !== "cancelado") ev(t, "Purchase", r2(sub + taxa), an);
    };
    const curiosos = (ini, fim, n) => {
      const quandoQuer = () => ini + rnd() * Math.max(M, fim - ini), an = () => um(origens.concat(["story-fondue", "reels-acai", "reels-acai"]));
      for (let i = 0; i < n * 6; i++) ev(quandoQuer(), "PageView", 0, an());
      for (let i = 0; i < n * 3; i++) ev(quandoQuer(), "ViewContent", 0, an());
      for (let i = 0; i < Math.round(n * .6); i++) { const t = quandoQuer(), a = an(), v = entre(22, 78) + .9; ev(t, "InitiateCheckout", v, a); if (rnd() < .6) ev(t + M, "AddPaymentInfo", v, a); if (rnd() < .85) ev(t + 3 * M, "CarrinhoAbandonado", v, a); }
    };
    const zeroHoje = new Date().setHours(0, 0, 0, 0);
    for (let d = 13; d >= 1; d--) {
      const dia = zeroHoje - d * 864e5, fds = [0, 5, 6].includes(new Date(dia).getDay()), n = entre(7, 14) + (fds ? 5 : 0);
      for (let i = 0; i < n; i++) pedido(dia + (11 * 60 + rnd() * 10.5 * 60) * M, rnd() < .04 ? "cancelado" : "entregue");
      curiosos(dia + 11 * 60 * M, dia + 22 * 60 * M, n);
    }
    const nHoje = entre(6, 9);
    for (let i = 0; i < nHoje; i++) pedido(Math.max(zeroHoje + (i + 1) * M, agora - (70 + rnd() * 300) * M), "entregue");
    [[2, "recebido"], [6, "recebido"], [13, "producao"], [19, "producao"], [27, "motoboy"], [34, "motoboy"]].forEach(([m, st]) => pedido(Math.max(zeroHoje, agora - m * M), st));
    curiosos(Math.max(zeroHoje, agora - 6 * 36e5), agora, nHoje + 4);
    const checkouts = [22, 70, 190, 60 * 22, 60 * 27, 60 * 49, 60 * 53].map((min, i) => {
      const c = indecisos[i], itens = Array.from({ length: entre(1, 2) }, item), t = agora - min * M;
      return { ex: true, id: "ex" + i, quando: iso(t), nome: c.nome, tel: c.tel, tel_d: B.dig(c.tel), valor: r2(itens.reduce((x, y) => x + y.unit * y.qtd, 0) + 8), itens: itens.map(y => ({ qtd: y.qtd, nome: y.nome })), an: um(origens), saiu: iso(t + 3 * M), contatado: i === 4 ? iso(t + 90 * M) : undefined };
    });
    pedidos.sort((a, b) => a.quando < b.quando ? 1 : -1); eventos.sort((a, b) => a.t - b.t);
    await Promise.all([B._gravar("pedidos", pedidos), B._gravar("eventos", eventos.filter(e => e.t <= agora)), B._gravar("checkouts", checkouts),
      B._gravar("anuncios", [{ ex: true, slug: "story-fondue", nome: "Story do fondue", criado: iso(agora - 12 * 864e5) }, { ex: true, slug: "reels-acai", nome: "Reels do açaí", criado: iso(agora - 9 * 864e5) }]),
      B._gravar("exemplos", "sim")]);
    E.exemplos = "sim";
  }
  async function apagarExemplos() {
    if (!await confirmar({ titulo: "Apagar os exemplos?", texto: "Somem os pedidos, clientes, números e anúncios de exemplo. O que foi feito de verdade neste aparelho continua.", sim: "Apagar exemplos", perigo: true })) return;
    const sem = l => l.filter(x => !x.ex);
    await Promise.all(["pedidos", "eventos", "checkouts", "anuncios"].map(k => B._mudar(k, sem, [])).concat(B._gravar("exemplos", "apagados")));
    E.exemplos = "apagados"; await lerTudo(); remontar(); aviso("Exemplos apagados");
  }

  // =====================================================================
  // ENTRADA E PARTIDA
  // =====================================================================
  const logoHtml = l => l.logo_topo ? `<img src="${esc(l.logo_topo)}" alt="${esc(l.nome)}">` : `<b>${esc(l.nome)}</b>`;
  function mostrarEntrada(recado) {
    const L = window.LOJA;
    $("#painel").hidden = true; $("#entrada").hidden = false;
    $("#entrada-logo").innerHTML = logoHtml(L); $("#entrada-nome").textContent = L.nome; document.title = "Entrar — Painel " + L.nome;
    $("#entrada-nota").textContent = B.modo === "demonstracao" ? "Demonstração: qualquer e-mail e senha entram, e os dados ficam só neste aparelho. O acesso de verdade, com um login para cada pessoa, entra junto com o banco de dados." : "";
    const form = $("#entrada form"), erro = $(".entrada-erro"), botao = $("button[type=submit]", form);
    erro.textContent = recado || "";
    form.onsubmit = async e => {
      e.preventDefault(); erro.textContent = ""; botao.disabled = true;
      try { await B.entrar($("#e-email").value.trim(), $("#e-senha").value); }
      catch (x) { erro.textContent = x.message || "Não deu para entrar. Tente de novo."; botao.disabled = false; return; }
      $("#e-senha").value = "";
      try { await abrirPainel(); } catch (x) { erro.textContent = "Entrou, mas não deu para carregar o painel. Confira a internet e tente de novo."; }
      botao.disabled = false;
    };
    setTimeout(() => $("#e-email").focus(), 60);
  }
  async function abrirPainel() {
    await lerTudo(); await semear(); await lerTudo();
    $("#entrada").hidden = true; $("#painel").hidden = false;
    $("#lado-marca").innerHTML = logoHtml(E.loja); $("#quem").textContent = (B.sessao() || {}).email || "";
    $("#ver-site").href = location.protocol === "file:" ? "index.html" : "./";
    ir((location.hash || "#inicio").slice(1));
    depoisDeLer();   // o que chegou com o painel fechado
    clearInterval(relogioTique); relogioTique = setInterval(tique, B.modo === "banco" ? 5000 : 4000);
  }
  document.addEventListener("click", e => {
    const irPara = e.target.closest("[data-ir]"); if (irPara) return ir(irPara.dataset.ir);
    const a = e.target.closest("[data-acao]"); if (!a) return;
    if (a.dataset.acao === "sair") { clearInterval(relogioTique); B.sair(); mostrarEntrada(); }
    else if (a.dataset.acao === "apagar-exemplos") apagarExemplos();
    else if (a.dataset.acao === "som") { somLigado = !somLigado; localStorage.setItem("pc_painel_som", somLigado ? "sim" : "nao"); if (somLigado) tocar(); remontar(); }
  });
  window.addEventListener("hashchange", () => { const n = location.hash.slice(1); if (n && n !== atual && !$("#painel").hidden) ir(n); });
  // com o banco, uma ação pode falhar por falta de internet: em vez de ficar em silêncio, o painel avisa
  window.addEventListener("unhandledrejection", e => {
    if (B.modo !== "banco" || $("#painel").hidden || (e.reason && e.reason.avisado)) return;
    aviso(e.reason && e.reason.status === 403 ? "Seu acesso não permite essa ação." : "Não deu para concluir. Confira a internet e tente de novo.");
  });

  // sessão guardada que o banco não aceita mais (ou sem internet): volta para a tela de entrada com o motivo
  P.iniciar = () => (B.sessao() ? abrirPainel().catch(x => {
    const recusado = x && (x.status === 401 || x.status === 403); if (recusado) B.sair();
    mostrarEntrada(recusado ? "Sua entrada venceu. Entre de novo." : "Não deu para carregar o painel. Confira a internet e recarregue a página.");
  }) : mostrarEntrada());
  // o que as outras áreas usam
  // foto grande, para ver, copiar ou baixar e editar fora
  async function emPng(blob) {
    const url = URL.createObjectURL(blob), img = new Image();
    await new Promise((ok, falha) => { img.onload = ok; img.onerror = falha; img.src = url; });
    const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext("2d").drawImage(img, 0, 0); URL.revokeObjectURL(url);
    return new Promise((ok, falha) => c.toBlob(b => b ? ok(b) : falha(new Error("sem imagem")), "image/png"));
  }
  const verFoto = ({ src, nome, editar }) => janela(
    `<div class="visor"><h3>${esc(nome)}</h3><div class="visor-q"><img src="${esc(src)}" alt="${esc(nome)}"></div><p class="visor-medida"></p>
      <div class="acoes"><button class="bt cara" data-copiar>Copiar imagem</button><button class="bt linha" data-baixar>Baixar</button>${editar ? `<button class="bt linha" data-editar-foto>Trocar no produto</button>` : ""}<button class="bt fantasma" data-n>Fechar</button></div></div>`,
    (v, sair) => {
      const img = $(".visor img", v), pegar = () => fetch(src).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.blob(); });
      const medir = () => { $(".visor-medida", v).textContent = `${img.naturalWidth} × ${img.naturalHeight}`; };
      if (img.complete && img.naturalWidth) medir(); else img.onload = medir;
      $("[data-n]", v).onclick = () => sair(null);
      if (editar) $("[data-editar-foto]", v).onclick = () => sair("editar");
      $("[data-copiar]", v).onclick = async () => {
        try { await navigator.clipboard.write([new ClipboardItem({ "image/png": pegar().then(emPng) })]); aviso("Imagem copiada"); }
        catch (x) { aviso("Este aparelho não deixou copiar. Use o Baixar."); }
      };
      $("[data-baixar]", v).onclick = async () => {
        try {
          let b = await pegar(); if (!/jpe?g|png/.test(b.type)) b = await emPng(b); // webp nem todo editor abre
          const a = document.createElement("a"); a.href = URL.createObjectURL(b);
          a.download = (nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "foto") + (/png/.test(b.type) ? ".png" : ".jpg");
          document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        } catch (x) { aviso("Não consegui baixar agora. Confira a internet."); }
      };
    });
  P.u = { B, $, $$, esc, r2, brl, p2, diaLocal, hm, dm, ha, quando, minutosDesde, telFmt, zap, pct, CALDA, ICO, cab, faixaDemo, aviso, gaveta, janela, verFoto, confirmar, perguntar, vendidos, abandonados, precoMinimo, pintarMenu, remontar, lerMovimento, lerTudo, ir, chave, qtdEv, FORMAS, formaDoPedido, caixa, PERIODOS, faixa };
})();
