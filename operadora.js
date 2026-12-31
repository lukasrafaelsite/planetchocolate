/* Página das operadoras (/operadora): Meus pedidos (Em análise → Em produção → Prontos e na rua),
   Cozinha (tela grande só com os itens), Produtos (trava o que acabou e destrava quando voltar) e Impressora.
   Entra com o login de operadora (banco/operadoras.sql) ou do dono. Não abre nada do painel do administrador:
   Financeiro, Loja, Cardápio completo, Meta, Relatórios e Clientes ficam só lá. */
(function () {
  const B = window.BASE;
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const r2 = v => Math.round(v * 100) / 100;
  const brl = v => "R$ " + r2(v || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const p2 = n => String(n).padStart(2, "0");
  // horário da loja: Rondônia (UTC−4, sem horário de verão), pelo relógio do banco. Computador com o fuso errado
  // (ex.: Brasília) ou com o relógio adiantado/atrasado não muda nada: pedido, cupom, "loja aberta" e os 5 minutos.
  const FUSO_LOJA_MIN = -240;
  let desvio = 0;   // relógio do banco − relógio deste computador (vem de cada leitura do banco)
  const agoraBanco = () => Date.now() + desvio;
  const naLoja = d => new Date(new Date(d).getTime() + FUSO_LOJA_MIN * 60000);   // ler com getUTC...
  const diaLocal = d => { const x = naLoja(d); return `${x.getUTCFullYear()}-${p2(x.getUTCMonth() + 1)}-${p2(x.getUTCDate())}`; };
  const hm = d => { const x = naLoja(d); return isNaN(x) ? "" : `${p2(x.getUTCHours())}:${p2(x.getUTCMinutes())}`; };
  const dm = d => { const x = naLoja(d); return isNaN(x) ? "" : `${p2(x.getUTCDate())}/${p2(x.getUTCMonth() + 1)}`; };
  const minutosDesde = d => Math.max(0, Math.round((agoraBanco() - new Date(d)) / 6e4));
  const ha = d => { const m = minutosDesde(d); return m < 1 ? "agora" : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h${m % 60 && m < 600 ? " " + (m % 60) + " min" : ""}` : `${Math.floor(m / 1440)} d`; };
  const quando = d => (diaLocal(d) === diaLocal(agoraBanco()) ? "hoje" : diaLocal(d) === diaLocal(agoraBanco() - 864e5) ? "ontem" : dm(d)) + " às " + hm(d);
  const telFmt = t => { const d = B.dig(t); return d.length < 10 || d.length > 11 ? String(t || "").trim() : `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}`; };
  const zap = t => "https://wa.me/55" + B.dig(t);
  const CALDA = `<svg class="calda" viewBox="0 0 390 34" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0h390v10c-14 0-16 18-28 18s-12-14-26-14-10 20-26 20-14-22-30-22-12 12-26 12-12-16-28-16-12 22-28 22-14-18-28-18-10 10-24 10-16-14-30-14-12 18-26 18-14-12-28-12-10 8-24 8-14-14-26-14-10 10-22 10V0z"/></svg>`;
  const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICO = {
    pedidos: svg('<path d="M5 4h14v16l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 9h6M9 13h4"/>'),
    cozinha: svg('<path d="M4 12h16a8 8 0 0 1-16 0z"/><path d="M9 3.5c-1 1.4 1 2.6 0 4M13 3.5c-1 1.4 1 2.6 0 4"/>'),
    produtos: svg('<path d="M12 3.2 4 7.3v9.4l8 4.1 8-4.1V7.3z"/><path d="m4 7.3 8 4.1 8-4.1M12 11.4v9.4"/>'),
    cadeado: svg('<rect x="5" y="10.5" width="14" height="10" rx="2.4"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"/><path d="M12 14.6v2.2"/>'),
    aberto: svg('<rect x="5" y="10.5" width="14" height="10" rx="2.4"/><path d="M8 10.5V7.8a4 4 0 0 1 7.7-1.6"/><path d="M12 14.6v2.2"/>'),
    impressora: svg('<path d="M7 8.5V3.5h10v5"/><rect x="3" y="8.5" width="18" height="8.5" rx="2.2"/><path d="M7 14h10v6.5H7z"/><path d="M17 11.5h.01"/>'),
    x: svg('<path d="M6 6l12 12M18 6 6 18"/>'), mais: svg('<path d="M12 5v14M5 12h14"/>'),
    lapis: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>'), certo: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
    baixar: svg('<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14"/>'), lupa: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
    som: svg('<path d="M4 10v4h3l5 4V6l-5 4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'), mudo: svg('<path d="M4 10v4h3l5 4V6l-5 4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>'),
    zap: svg('<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/><path d="M9 9.5c.3 1.8 2.2 3.9 4.6 4.6l1.2-1.1 1.7.8-.4 1.4c-3.4.4-7.4-3.3-7.6-6.9l1.4-.5.8 1.7z" fill="currentColor" stroke="none"/>'),
    fone: svg('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>'),
    mapa: svg('<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>'),
    moto: svg('<circle cx="6" cy="16.5" r="3"/><circle cx="18" cy="16.5" r="3"/><path d="M9 16.5h5l2-6h-4M13 6.5h3l2 4"/>'),
    sacola: svg('<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>'),
    voltar: svg('<path d="M9 7 4 12l5 5"/><path d="M4 12h11a5 5 0 0 1 0 10h-2"/>'),
  };

  // ---------- dados ----------
  const E = { loja: null, cardapio: [], travados: [], pedidos: [], exemplos: "" };
  const chave = p => p.id || p.numero;
  const P = window.PAINEL = { telas: {}, E, depoisDeLer: [] };
  const ORDEM = ["pedidos", "cozinha", "produtos", "entregas", "impressora"];
  const ALIAS = { producao: "pedidos", esgotados: "produtos", "": "pedidos" };
  let atual = "", quem = null, desde = null, novosAgora = new Set(), relogio = 0, pixVisto = 0, lendo = false;
  const mapa = new Map();

  // como o dinheiro do pedido está (o mesmo critério do painel do administrador)
  const formaDoPedido = p => { const t = String(p.pag || "").toLowerCase(); return /pix/.test(t) ? (/site/.test(t) ? "pix_site" : "pix_cnpj") : /d[eé]bito/.test(t) ? "debito" : /cr[eé]dito/.test(t) ? "credito" : /cart|maquin/.test(t) ? "cartao" : /dinheiro|esp[eé]cie/.test(t) ? "dinheiro" : "outro"; };
  function caixa(p) {
    const f = p.fin || {}, valor = f.valor === undefined || f.valor === null ? p.total : f.valor;
    if (p.status === "cancelado") return { estado: "fora", forma: f.forma, valor };
    if (f.recebido) return { estado: "recebido", forma: f.forma || formaDoPedido(p), valor, quando: f.recebido };
    if (f.espera === "pix") return { estado: "pix", forma: "pix_site", valor: p.total };
    if (p.status === "entregue") return { estado: "recebido", auto: true, forma: formaDoPedido(p), valor: p.total };
    return { estado: "aberto", forma: formaDoPedido(p), valor: p.total };
  }

  // ---------- avisos e janelinhas ----------
  function aviso(t) { const el = $("#aviso"); el.textContent = t; el.hidden = false; clearTimeout(aviso.t); aviso.t = setTimeout(() => el.hidden = true, 2600); }
  function janela(html, montar) {
    return new Promise(ok => {
      const veu = document.createElement("div"); veu.className = "veu centro";
      veu.innerHTML = `<div class="janela" role="dialog" aria-modal="true">${html}</div>`;
      const sair = v => { veu.remove(); document.removeEventListener("keydown", tecla, true); ok(v); };
      const tecla = e => { if (e.key === "Escape") { e.stopPropagation(); sair(null); } };
      veu.addEventListener("mousedown", e => { if (e.target === veu) sair(null); });
      document.addEventListener("keydown", tecla, true);
      $("#camada").appendChild(veu); montar(veu, sair);
    });
  }
  const confirmar = ({ titulo, texto, sim = "Confirmar", perigo }) => janela(
    `<h3>${esc(titulo)}</h3>${texto ? `<p>${esc(texto)}</p>` : ""}<div class="acoes"><button class="bt fantasma" data-n>Voltar</button><button class="bt ${perigo ? "choc" : "cara"}" data-s>${esc(sim)}</button></div>`,
    (v, sair) => { $("[data-n]", v).onclick = () => sair(false); $("[data-s]", v).onclick = () => sair(true); $("[data-s]", v).focus(); }).then(Boolean);
  const cab = ({ olho, titulo, texto = "", acoes = "", extra = "" }) => `<header class="cab"><div class="cab-linha"><div><span class="olho">${olho}</span><h1>${titulo}</h1>${texto ? `<p>${texto}</p>` : ""}</div>${acoes ? `<div class="cab-acoes">${acoes}</div>` : ""}</div>${extra}${CALDA}</header>`;
  const faixaDemo = () => B.modo === "demonstracao" ? `<div class="demo"><span><b>Demonstração.</b> Sem o banco ligado, os pedidos ficam só neste aparelho.</span></div>` : "";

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

  // ---------- loja aberta ou fechada (mesma conta do site) ----------
  const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const minDe = h => { const [a, b] = String(h).split(":").map(Number); return a * 60 + (b || 0); };
  const horaTxt = h => String(h).endsWith(":00") ? String(h).slice(0, 2).replace(/^0/, "") + "h" : h;
  function statusLoja() {
    const L = E.loja || {}, agora = naLoja(agoraBanco()), d = DIAS[agora.getUTCDay()], m = agora.getUTCHours() * 60 + agora.getUTCMinutes();
    const hoje = (L.horarios || []).find(h => h.dia === d);
    if (hoje) for (const [a, b] of hoje.faixas || []) {
      const fim = minDe(b) <= minDe(a) ? minDe(b) + 1440 : minDe(b);
      if (m >= minDe(a) && m < fim) return { aberto: true, txt: "Loja aberta até " + horaTxt(b) };
      if (m < minDe(a)) return { aberto: false, txt: "Loja fechada · abre às " + horaTxt(a) };
    }
    return { aberto: false, txt: "Loja fechada agora" };
  }

  // ---------- etapas ----------
  const TIPO = { entrega: "Entrega", retirada: "Retirada", local: "Na mesa", balcao: "Balcão" };
  const RAIAS = [
    { k: "recebido", nome: "Em análise", dica: "Aceite para começar a fazer" },
    { k: "producao", nome: "Em produção", dica: "Avise quando ficar pronto" },
    { k: "motoboy", nome: "Prontos e na rua", dica: "Entregue (ou o motoboy entregou) vai para Concluídos" },
    { k: "entregue", nome: "Concluídos", dica: "Entregues e cancelados de hoje" },
  ];
  const AVANCA = {
    recebido: () => "Aceitar pedido",
    producao: p => (p.tipo === "entrega" ? (P.entregaCancelavel && P.entregaCancelavel(p) ? null : P.entregaPodeChamar && P.entregaPodeChamar(p) ? "Chamar motoboy" : "Saiu para entrega") : "Pronto para retirar"),
    // com o motoboy da Charlun, quem conclui é ele (no aplicativo dele): o cartão não tem botão
    motoboy: p => (p.tipo === "entrega" ? (P.entregaCancelavel && P.entregaCancelavel(p) ? null : "Entregue ao cliente") : "Cliente retirou"),
  };
  const ESTADO = { recebido: "Em análise", producao: "Em produção", motoboy: "Pronto", entregue: "Concluído", cancelado: "Cancelado" };
  const emAberto = () => E.pedidos.filter(p => ["recebido", "producao", "motoboy"].includes(p.status) && agoraBanco() - new Date(p.quando) < 24 * 36e5);
  const limiteMin = p => { const L = E.loja || {}, n = (String((p.tipo === "entrega" ? L.tempo_entrega : L.tempo_retirada) || "").match(/\d+/g) || []).map(Number); return n.length ? Math.max(...n) : 50; };
  const grupoTxt = t => { const r = String(t).replace(/[:\s]+$/, "").replace(/^escolha\s+((o|a|os|as|seu|sua|seus|suas)\s+)?/i, ""); return r.charAt(0).toUpperCase() + r.slice(1); };
  const num = t => { const v = parseFloat(String(t ?? "").replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return isFinite(v) ? v : 0; };
  function pagInfo(p) {
    const cx = caixa(p);
    if (cx.estado === "pix") return { t: "Aguardando o Pix", c: "espera" };
    if (cx.estado === "recebido" && !cx.auto) return { t: cx.forma === "pix_site" ? "Pago no Pix" : "Pago", c: "pago" };
    return { t: (p.pag || "Pagamento na entrega") + (p.troco ? ` · troco p/ ${brl(num(p.troco))}` : /dinheiro/i.test(p.pag || "") ? " · sem troco" : ""), c: "" };
  }

  // =====================================================================
  // MENU E NAVEGAÇÃO
  // =====================================================================
  function pintarMenu() {
    const ab = emAberto(), analise = ab.filter(p => p.status === "recebido").length, fazendo = ab.filter(p => p.status === "producao").length;
    const conta = { pedidos: analise, cozinha: fazendo, produtos: (E.travados || []).length, entregas: P.entregasAtivas ? P.entregasAtivas().length : 0 };
    const botoes = ORDEM.filter(n => P.telas[n]).map(n => `<button data-ir="${n}" class="${n === atual ? "on" : ""}"${n === atual ? ' aria-current="page"' : ""}>${P.telas[n].icone}<span>${P.telas[n].rotulo}</span>${conta[n] ? `<b class="conta${n === "pedidos" ? " pulsa" : n === "produtos" ? " trava" : " calma"}"${n === "produtos" ? ` title="${conta[n]} travado${conta[n] > 1 ? "s" : ""}"` : ""}>${conta[n]}</b>` : ""}</button>`).join("");
    // botão do programa da loja: mostra quando ele está ligado (o estado vem do painel-impressora.js)
    const lp = $("#lado-programa"), app = P.impApp && P.impApp();
    if (lp && app) {
      // dentro do aplicativo da loja: o botão mostra a impressora e leva para a área Impressora
      const ok = app.impressora && app.auto && !app.erro;
      lp.classList.toggle("ligado", !!ok); lp.classList.toggle("parou", !ok);
      $("b", lp).textContent = ok ? "Imprimindo sozinho" : !app.impressora ? "Escolha a impressora" : !app.auto ? "Impressão sozinha desligada" : "Impressora com problema";
      $("small", lp).textContent = ok ? app.impressora : !app.impressora ? "Não achei a impressora de cupom. Clique para escolher." : !app.auto ? "Os pedidos só saem pelo botão Imprimir." : app.erro;
    } else if (lp && P.impProgramaLigado) {
      const on = P.impProgramaLigado(), parou = !on && !!(P.impProgramaParou && P.impProgramaParou());
      lp.classList.toggle("ligado", on); lp.classList.toggle("parou", parou);
      // o botão sempre diz que baixa o aplicativo; o estado da impressão vai embaixo
      $("b", lp).textContent = parou ? "A impressão parou" : "Baixar o aplicativo da loja";
      $("small", lp).textContent = on ? "Pedidos Planet Chocolate · impressão ligada agora" : parou ? "Clique para baixar o aplicativo Pedidos Planet Chocolate e abrir no computador da impressora." : "Pedidos Planet Chocolate · imprime cada pedido sozinho";
    }
    const baixo = $("#nav-baixo");
    $("#nav-lado").innerHTML = botoes; baixo.innerHTML = botoes;
    document.title = (analise ? `(${analise}) ` : "") + (P.telas[atual] ? P.telas[atual].rotulo : "Pedidos") + " — " + ((E.loja || {}).nome || "Pedidos");
  }
  function ir(nome, semRolagem) {
    nome = ALIAS[nome] !== undefined ? ALIAS[nome] : nome;
    if (!P.telas[nome]) nome = "pedidos";
    const tela = $("#tela"); tela.onclick = tela.oninput = tela.onchange = tela.onkeydown = null;
    atual = nome; if (location.hash !== "#" + nome) history.replaceState(null, "", location.pathname + location.search + "#" + nome);
    pintarMenu(); P.telas[nome].montar(tela);
    if (!semRolagem) window.scrollTo(0, 0);
  }
  const remontar = () => ir(atual, true);
  P.u = { B, $, $$, esc, r2, brl, p2, diaLocal, hm, dm, ha, quando, minutosDesde, agora: agoraBanco, telFmt, zap, CALDA, ICO, cab, faixaDemo, aviso, janela, confirmar, pintarMenu, remontar, ir, chave, caixa, formaDoPedido };

  // ---------- leitura ----------
  const assinatura = () => E.pedidos.length + "|" + E.pedidos.slice(0, 120).map(p => chave(p) + p.status + ((p.fin || {}).recebido ? "r" : (p.fin || {}).espera ? "e" : "") + (p.entrega ? ":" + (p.entrega.status || "") + (p.entrega.atualizado || "") : "")).join() + "|" + JSON.stringify((E.cardapio || []).map(c => (c.produtos || []).filter(p => p.pausado).length)) + "|" + (E.travados || []).map(t => t.produto).join();
  async function ler(tudo) {
    const r = await B.operacao(tudo ? null : desde);
    if (r.loja) E.loja = Object.assign({}, window.LOJA || {}, r.loja);
    if (r.cardapio) E.cardapio = r.cardapio;
    else if (!(E.cardapio || []).length) E.cardapio = JSON.parse(JSON.stringify(window.CARDAPIO || []));   // cardápio ainda não salvo no painel: o do dados.js
    E.cardapioCru = r.cardapio || E.cardapioCru || E.cardapio;
    E.cardapio = B.aplicarSemana(E.loja || window.LOJA, E.cardapioCru).cardapio;   // preço de promoção só no dia dela
    if (Array.isArray(r.travados)) E.travados = r.travados;
    if (r.quem) quem = r.quem;
    if (tudo || B.modo !== "banco") mapa.clear();
    (r.pedidos || []).forEach(p => mapa.set(chave(p), p));
    const limite = agoraBanco() - 3 * 864e5;
    [...mapa.keys()].forEach(k => { if (new Date(mapa.get(k).quando).getTime() < limite) mapa.delete(k); });
    E.pedidos = [...mapa.values()].sort((a, b) => (a.quando < b.quando ? 1 : -1));
    desde = new Date(new Date(r.agora).getTime() - 5000).toISOString();
    if (B.modo === "banco" && r.agora) { const d = new Date(r.agora).getTime() - Date.now(); if (isFinite(d)) desvio = d; }
  }
  const depoisDeLer = () => (P.depoisDeLer || []).forEach(f => { try { f(); } catch (e) {} });
  async function tique() {
    if (lendo) return; lendo = true;
    try {
      const antes = assinatura(), conhecidos = new Set(E.pedidos.map(chave));
      const noPix = new Set(E.pedidos.filter(p => caixa(p).estado === "pix" && agoraBanco() - new Date(p.quando) < 3 * 36e5).map(chave));
      if (noPix.size && Date.now() - pixVisto > 15000) { pixVisto = Date.now(); B.conferirPix().catch(() => {}); }
      try { await ler(false); }
      catch (e) { if (e && (e.status === 401 || e.status === 403)) { sairDaqui("Sua entrada venceu. Entre de novo."); } return; }
      const novos = E.pedidos.filter(p => !conhecidos.has(chave(p)) && p.status === "recebido");
      const pagos = E.pedidos.filter(p => noPix.has(chave(p)) && (p.fin || {}).recebido);
      novosAgora = new Set(novos.map(chave));
      if (novos.length) { tocar(); aviso(novos.length === 1 ? `Pedido novo: nº ${novos[0].numero}` : `${novos.length} pedidos novos`); }
      else if (pagos.length) { tocar(); aviso(pagos.length === 1 ? `Pix do pedido nº ${pagos[0].numero} caiu` : `${pagos.length} Pix caíram`); }
      const mudou = antes !== assinatura();
      if (mudou) pintarMenu();
      const t = P.telas[atual]; if (t && t.atualizar) t.atualizar($("#tela"), mudou);
      depoisDeLer();
      aceitarSozinho();
    } finally { lendo = false; }
  }
  // Em análise há 5 min sem ninguém aceitar: vai para Em produção (o banco confere o tempo; Pix pelo site esperando não vai)
  const tentouAceitar = new Map();
  async function aceitarSozinho() {
    if (!B.aceitarSozinho) return;
    const vencidos = E.pedidos.filter(p => p.status === "recebido" && agoraBanco() - new Date(p.quando) >= autoMin() * 60000 && caixa(p).estado !== "pix"
      && Date.now() - (tentouAceitar.get(String(chave(p))) || 0) > 60000);
    let algum = [];
    for (const p of vencidos) {
      tentouAceitar.set(String(chave(p)), Date.now());
      try { if (await B.aceitarSozinho(chave(p))) algum.push(p); } catch (e) { console.warn("Aceite sozinho do pedido " + p.numero + " não foi:", e && e.message); }
    }
    if (!algum.length) return;
    try { await ler(false); } catch (e) {}
    // foi para produção: pede o motoboy na Charlun (se a área Motoboy estiver assim)
    if (P.entregaAuto) for (const v of algum) { const p = E.pedidos.find(x => String(chave(x)) === String(chave(v))) || v; try { await P.entregaAuto(p); } catch (e) {} }
    try { await ler(false); } catch (e) {}
    aviso(algum.length === 1 ? `Pedido nº ${algum[0].numero} foi para produção sozinho (${autoMin()} min sem aceite)` : `${algum.length} pedidos foram para produção sozinhos (${autoMin()} min sem aceite)`);
    pintarMenu(); const t = P.telas[atual]; if (t && t.atualizar) t.atualizar($("#tela"), true);
    depoisDeLer();
  }

  // muda a etapa e lê de novo na hora
  async function mudar(p, novo) {
    try { await B.mudarStatus(chave(p), novo); await ler(false); }
    catch (x) { aviso("Não deu para mudar o pedido agora. Confira a internet e tente de novo."); return false; }
    pintarMenu(); return true;
  }
  P.mudar = mudar;

  // =====================================================================
  // MEUS PEDIDOS
  // =====================================================================
  const resumoItens = p => (p.itens || []).map(x => `${x.qtd}x ${x.nome}`).join(" · ");
  // Em análise: quanto falta para ir sozinho para produção (5 min desde que chegou; Pix pelo site espera o pagamento)
  const autoMin = () => (P.aceiteMin ? P.aceiteMin() : 5);   // área Motoboy (padrão 5)
  // (os 5 minutos contam pelo relógio do banco: agoraBanco, lá em cima)
  const autoTxt = (quandoIso, pix) => {
    if (pix) return "Espera o Pix cair para ir para produção";
    const falta = autoMin() - (agoraBanco() - new Date(quandoIso).getTime()) / 60000;
    return falta >= 1 ? `Vai para produção sozinho em ${Math.ceil(falta)} min` : falta > 0 ? "Vai para produção sozinho em menos de 1 min" : "Indo para produção…";
  };
  function cartao(p, sel) {
    const k = chave(p), lim = limiteMin(p), m = minutosDesde(p.quando), atrasado = m > lim, pg = pagInfo(p), e = p.endereco;
    return `<article class="op-card ${p.status}${atrasado ? " atraso" : ""}${novosAgora.has(k) ? " novo" : ""}${sel === k ? " sel" : ""}" data-k="${esc(k)}" tabindex="0" aria-label="Pedido ${esc(p.numero)} de ${esc(p.nome)}"${["recebido", "producao", "motoboy"].includes(p.status) ? ' draggable="true"' : ""}>
      <div class="op-card-topo"><b class="op-n num">#${esc(p.numero)}</b><span class="op-tipo ${esc(p.tipo)}" title="${TIPO[p.tipo] || "Pedido"}">${p.tipo === "entrega" ? ICO.moto : ICO.sacola}<span>${TIPO[p.tipo] || "Pedido"}</span></span><time class="op-ha num" data-desde="${esc(p.quando)}">${ha(p.quando)}</time></div>
      <div class="op-cli"><b>${esc(p.nome)}</b>${e && e.bairro ? `<span>${esc(e.bairro)}</span>` : ""}</div>
      <p class="op-resumo">${esc(resumoItens(p))}</p>
      <div class="op-card-pe"><span class="op-pag ${pg.c}">${esc(pg.t)}</span><b class="num">${brl(p.total)}</b></div>
      ${P.entregaChip ? P.entregaChip(p) : ""}
      ${p.status === "recebido" ? `<p class="op-auto" data-auto="${esc(p.quando)}"${caixa(p).estado === "pix" ? ' data-pix="1"' : ""}>${esc(autoTxt(p.quando, caixa(p).estado === "pix"))}</p>` : ""}
      ${(() => {
        const rot = AVANCA[p.status](p);
        if (rot === "Chamar motoboy") return `<button type="button" class="bt choc op-avanca" data-motoboy="chamar">${ICO.moto}Chamar motoboy</button>`;
        if (rot) return `<button type="button" class="bt ${p.status === "recebido" ? "cara" : "choc"} op-avanca" data-avancar>${rot}</button>`;
        return `<p class="op-moto-info">${p.status === "producao" ? "Vai para Prontos e na rua quando o motoboy pegar" : "Vai para Concluídos quando o motoboy entregar"}</p>`;
      })()}
      <i class="op-tempo" style="--f:${Math.min(1, m / lim).toFixed(3)}" aria-hidden="true"></i>
    </article>`;
  }
  // cartão da coluna Concluídos: menor, sem botão (clicar abre o pedido, com "Reabrir")
  function cartaoFim(p, sel) {
    const k = chave(p), h = p.horas || {}, por = p.por || {}, e = p.endereco, canc = p.status === "cancelado";
    return `<article class="op-card op-card-fim ${p.status}${sel === k ? " sel" : ""}" data-k="${esc(k)}" tabindex="0" aria-label="Pedido ${esc(p.numero)} de ${esc(p.nome)}, ${canc ? "cancelado" : "concluído"}">
      <div class="op-card-topo"><b class="op-n num">#${esc(p.numero)}</b><span class="op-fim-tag ${p.status}">${canc ? "Cancelado" : p.tipo === "entrega" ? "Entregue" : "Retirado"}</span><time class="op-ha num">${hm(h[p.status] || p.quando)}</time></div>
      <div class="op-cli"><b>${esc(p.nome)}</b>${e && e.bairro ? `<span>${esc(e.bairro)}</span>` : ""}</div>
      <div class="op-card-pe"><span class="op-fraco">${por[p.status] ? "por " + esc(por[p.status]) : ""}</span><b class="num">${brl(p.total)}</b></div>
    </article>`;
  }
  function linhaDoTempo(p) {
    const h = p.horas || {}, por = p.por || {};
    const passos = [["recebido", "Chegou"], ["producao", "Aceito"], ["motoboy", p.tipo === "entrega" ? "Saiu para entrega" : "Pronto para retirar"], ["entregue", p.tipo === "entrega" ? "Entregue" : "Retirado"]];
    if (p.status === "cancelado") return `<ol class="op-linha"><li class="feito"><b>Chegou</b><span>${h.recebido ? hm(h.recebido) : ""}</span></li><li class="feito cancel"><b>Cancelado</b><span>${h.cancelado ? hm(h.cancelado) : ""}${por.cancelado ? " · " + esc(por.cancelado) : ""}</span></li></ol>`;
    return `<ol class="op-linha">${passos.map(([k, t]) => `<li class="${h[k] ? "feito" : ""}${p.status === k ? " agora" : ""}"><b>${t}</b><span>${h[k] ? hm(h[k]) : "—"}${h[k] && por[k] ? " · " + esc(por[k]) : ""}</span></li>`).join("")}</ol>`;
  }
  function detalhe(p) {
    const e = p.endereco, pg = pagInfo(p), cx = caixa(p), aberto = ["recebido", "producao", "motoboy"].includes(p.status), i = B.ETAPAS.indexOf(p.status);
    const sub = p.subtotal ?? (p.itens || []).reduce((s, x) => s + (x.unit || 0) * x.qtd, 0), troco = num(p.troco), levar = troco > p.total ? troco - p.total : 0;
    const mapaUrl = e ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(`${e.rua}, ${e.num} - ${e.bairro}${(E.loja || {}).cidade ? ", " + E.loja.cidade : ""}`) : "";
    return `<aside class="op-detalhe" aria-label="Pedido nº ${esc(p.numero)}" data-k="${esc(chave(p))}">
      <div class="op-det-rola">
        <header class="op-det-cab">
          <div><span class="olho">${TIPO[p.tipo] || "Pedido"} · ${ESTADO[p.status] || ""}</span><h2>Pedido <b class="num">#${esc(p.numero)}</b></h2><p>${quando(p.quando)} · há <span class="num" data-desde="${esc(p.quando)}">${ha(p.quando)}</span></p></div>
          <button type="button" class="ic-bt" data-fechar-det aria-label="Fechar o pedido">${ICO.x}</button>
        </header>
        ${linhaDoTempo(p)}
        <section class="op-sec"><h3>Cliente</h3>
          <p class="op-forte">${esc(p.nome)}</p>
          <div class="op-contato"><span class="num">${esc(telFmt(p.tel))}</span>${p.tel ? `<a class="bt zap mini" href="${zap(p.tel)}" target="_blank" rel="noopener">${ICO.zap}WhatsApp</a><a class="bt linha mini" href="tel:${esc(B.dig(p.tel))}">${ICO.fone}Ligar</a>` : ""}</div>
        </section>
        ${e ? `<section class="op-sec"><h3>Entregar em</h3>
            <p class="op-forte">${esc(e.rua)}, ${esc(e.num)}${e.comp ? ` <span class="op-fraco">· ${esc(e.comp)}</span>` : ""}</p>
            <p>Bairro <b>${esc(e.bairro)}</b>${p.taxa ? ` · taxa ${brl(p.taxa)}` : ""}</p>${e.ref ? `<p class="op-ref">Referência: ${esc(e.ref)}</p>` : ""}
            <a class="op-mapa" href="${mapaUrl}" target="_blank" rel="noopener">${ICO.mapa}Abrir no mapa</a></section>`
          : `<section class="op-sec"><h3>Retirada</h3><p>O cliente vem buscar na loja.</p></section>`}
        ${P.entregaHtml ? P.entregaHtml(p) : ""}
        <section class="op-sec"><h3>Itens</h3>
          <ul class="op-itens">${(p.itens || []).map(x => `<li><b class="num">${esc(x.qtd)}x</b><div><span>${esc(x.nome)}</span>
            ${(x.resumo || []).map(r => `<small>${esc(grupoTxt(r.grupo))}: ${esc(r.itens.map(t => t.replace(/^1x /, "")).join(", "))}</small>`).join("")}
            ${x.obs ? `<em>${esc(x.obs)}</em>` : ""}</div><span class="num">${brl((x.unit || 0) * x.qtd)}</span></li>`).join("")}</ul>
          <div class="op-contas"><div><span>Subtotal</span><span class="num">${brl(sub)}</span></div>${p.tipo === "entrega" ? `<div><span>Entrega</span><span class="num">${p.taxa ? brl(p.taxa) : "grátis"}</span></div>` : ""}<div class="tot"><span>Total</span><b class="num">${brl(p.total)}</b></div></div>
        </section>
        <section class="op-sec"><h3>Pagamento</h3>
          <p class="op-forte">${esc(p.pag || "—")} ${pg.c ? `<span class="op-pag ${pg.c}">${esc(pg.t)}</span>` : ""}</p>
          ${levar ? `<p class="op-troco">Levar troco de <b class="num">${brl(levar)}</b> <span>(cliente paga com ${brl(troco)})</span></p>` : p.troco ? `<p>Troco para ${esc(p.troco)}</p>` : /dinheiro/i.test(p.pag || "") ? `<p>Não precisa de troco</p>` : ""}
          ${cx.estado === "pix" ? `<p class="op-fraco">O cliente escolheu Pix pelo site e ainda não pagou. O pedido sai na impressora quando o Pix cair.</p>` : ""}
          ${p.descartaveis === true ? `<p>Mandar descartáveis: <b>sim</b></p>` : p.descartaveis === false ? `<p>Sem descartáveis</p>` : ""}
          ${p.obs ? `<p class="op-ref">Observação: ${esc(p.obs)}</p>` : ""}
        </section>
      </div>
      <footer class="op-det-pe">
        ${aberto ? (() => {
          const rot = AVANCA[p.status](p);
          if (rot === "Chamar motoboy") return `<button type="button" class="bt cara grande" data-motoboy="chamar">${ICO.moto}Chamar motoboy</button><button type="button" class="bt fantasma" data-status="motoboy">Saiu para entrega (sem Charlun)</button>`;
          if (rot) return `<button type="button" class="bt cara grande" data-status="${B.ETAPAS[i + 1]}">${rot}</button>`;
          return p.status === "producao"
            ? `<p class="op-moto-info">Passa sozinho para Prontos e na rua quando o motoboy da Charlun pegar o pedido.</p><button type="button" class="bt fantasma" data-status="motoboy">Passar à mão</button>`
            : `<p class="op-moto-info">O motoboy da Charlun conclui a entrega no aplicativo dele.</p><button type="button" class="bt fantasma" data-status="entregue">Concluir à mão</button>`;
        })() : p.status === "entregue" ? `<button type="button" class="bt linha" data-status="motoboy">${ICO.voltar}Reabrir</button>` : ""}
        <div class="op-det-mais">
          ${aberto && i > 0 ? `<button type="button" class="bt fantasma" data-status="${B.ETAPAS[i - 1]}">Voltar etapa</button>` : ""}
          <button type="button" class="bt fantasma" data-imprimir>${ICO.impressora}Imprimir</button>
          ${aberto ? `<button type="button" class="bt perigo" data-cancelar>Cancelar</button>` : ""}
        </div>
      </footer>
    </aside>`;
  }

  P.telas.pedidos = {
    rotulo: "Meus pedidos", icone: ICO.pedidos, filtro: "todos", busca: "", sel: "", aba: "recebido", vista: "quadro",
    montar(el) {
      const st = statusLoja();
      el.innerHTML = `<header class="cab op-cab"><div class="op-cab-linha">
          <div><span class="olho">Central de pedidos</span><h1>Meus pedidos</h1></div>
          <span class="op-loja${st.aberto ? " on" : ""}" id="op-loja"><i></i>${esc(st.txt)}</span>
          <div class="op-ferr">
            <label class="op-busca">${ICO.lupa}<input id="op-busca" type="search" placeholder="Nº, nome ou telefone" value="${esc(this.busca)}" aria-label="Procurar pedido"></label>
            <div class="seg escura" role="group" aria-label="Tipo de pedido">${[["todos", "Todos"], ["entrega", "Entrega"], ["retirada", "Retirada"]].map(([k, t]) => `<button type="button" data-filtro="${k}" class="${this.filtro === k ? "on" : ""}" aria-pressed="${this.filtro === k}">${t}</button>`).join("")}</div>
            <button type="button" class="bt linha mini" data-som aria-pressed="${somLigado}">${somLigado ? ICO.som + "Som" : ICO.mudo + "Mudo"}</button>
            <span class="relogio op-relogio num" id="relogio">${hm(agoraBanco())}</span>
          </div></div>${CALDA}</header>
        <div class="op-miolo">${faixaDemo()}<div id="op-corpo"></div></div>`;
      this.corpo(el);
      el.oninput = e => { if (e.target.id === "op-busca") { this.busca = e.target.value; this.corpo(el); } };
      el.onkeydown = e => {
        const c = e.target.closest && e.target.closest(".op-card");
        if (c && (e.key === "Enter" || e.key === " ") && e.target === c) { e.preventDefault(); this.sel = c.dataset.k; this.corpo(el); }
      };
      el.onclick = async e => {
        const t = e.target;
        const f = t.closest("[data-filtro]"); if (f) { this.filtro = f.dataset.filtro; $$("[data-filtro]", el).forEach(b => { const on = b === f; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }); return this.corpo(el); }
        if (t.closest("[data-som]")) { somLigado = !somLigado; localStorage.setItem("pc_painel_som", somLigado ? "sim" : "nao"); if (somLigado) tocar(); const b = t.closest("[data-som]"); b.innerHTML = somLigado ? ICO.som + "Som" : ICO.mudo + "Mudo"; b.setAttribute("aria-pressed", somLigado); return; }
        const aba = t.closest("[data-aba]"); if (aba) { this.aba = aba.dataset.aba; this.escolheu = true; this.vista = "quadro"; return this.corpo(el); }
        if (t.closest("[data-vista]")) { this.vista = this.vista === "quadro" ? "fim" : "quadro"; return this.corpo(el); }
        // fechar: X do pedido ou o fundo escuro (telas menores, onde o pedido abre por cima)
        if (t.closest("[data-fechar-det]") || (t.classList && t.classList.contains("op-corpo") && this.sel)) { this.sel = ""; return this.corpo(el); }
        const card = t.closest("[data-k]"); if (!card) return;
        const p = E.pedidos.find(x => String(chave(x)) === card.dataset.k); if (!p) return;
        if (t.closest("[data-avancar]")) {
          const b = t.closest("[data-avancar]"); b.disabled = true;
          const prox = B.ETAPAS[B.ETAPAS.indexOf(p.status) + 1];
          if (await mudar(p, prox)) { aviso(`Pedido nº ${p.numero}: ${ESTADO[prox] === "Concluído" ? "concluído" : ESTADO[prox].toLowerCase()}`); this.saiu(p, prox); this.motoboyAuto(p, prox, el); }
          return this.corpo(el);
        }
        if (t.closest("[data-imprimir]")) return P.imprimir ? P.imprimir(p) : aviso("Impressora não carregou");
        const bs = t.closest("[data-status]");
        if (bs) { bs.disabled = true; if (await mudar(p, bs.dataset.status)) { aviso(`Pedido nº ${p.numero}: ${(ESTADO[bs.dataset.status] || "").toLowerCase()}`); this.saiu(p, bs.dataset.status); this.motoboyAuto(p, bs.dataset.status, el); } return this.corpo(el); }
        // motoboy pela Charlun (painel-entregas.js)
        const mb = t.closest("[data-motoboy]");
        if (mb && P.motoboy) { mb.disabled = true; await P.motoboy(p, mb.dataset.motoboy); await tique(); return this.corpo(el); }
        if (t.closest("[data-cancelar]")) {
          const moto = P.entregaCancelavel && P.entregaCancelavel(p);
          if (!await confirmar({ titulo: `Cancelar o pedido nº ${p.numero}?`, texto: `O cliente ${p.nome} vai ver o pedido como cancelado em “Acompanhar”.${moto ? " O motoboy chamado na Charlun também é cancelado." : ""}`, sim: "Cancelar pedido", perigo: true })) return;
          if (moto && !await P.cancelarComMotoboy(p)) return this.corpo(el);
          if (await mudar(p, "cancelado")) { aviso(`Pedido nº ${p.numero} cancelado${moto ? " (e o motoboy na Charlun)" : ""}`); this.saiu(p, "cancelado"); }
          return this.corpo(el);
        }
        if (card.classList.contains("op-card") || card.classList.contains("op-fim")) { this.sel = this.sel === card.dataset.k ? "" : card.dataset.k; this.corpo(el); }
      };
    },
    // aceitou um pedido de entrega: chama o motoboy sozinho, se a área Motoboy estiver assim
    motoboyAuto(p, novo, el) { if (novo === "producao" && P.entregaAuto) P.entregaAuto(p).then(async ok => { if (ok) { await tique(); this.corpo(el); } }); },
    // arrastar o pedido para a coluna seguinte = apertar o botão do pedido (só para a frente)
    arrastar(el) {
      const alvo = $("#op-corpo", el); if (!alvo || alvo.dataset.arrasto) return;
      alvo.dataset.arrasto = "1";
      const limpa = () => $$(".op-raia.solta", alvo).forEach(x => x.classList.remove("solta"));
      const pode = (p, raia) => p && raia && B.ETAPAS.indexOf(raia.dataset.raia) > B.ETAPAS.indexOf(p.status);
      alvo.addEventListener("dragstart", e => {
        const c = e.target.closest && e.target.closest(".op-card[draggable]"); if (!c) return;
        this.arrastando = c.dataset.k; c.classList.add("arrastando");
        try { e.dataTransfer.setData("text/plain", c.dataset.k); e.dataTransfer.effectAllowed = "move"; } catch (x) {}
      });
      alvo.addEventListener("dragend", e => { const c = e.target.closest && e.target.closest(".op-card"); if (c) c.classList.remove("arrastando"); this.arrastando = ""; limpa(); });
      alvo.addEventListener("dragover", e => {
        const raia = e.target.closest && e.target.closest(".op-raia"), p = E.pedidos.find(x => String(chave(x)) === this.arrastando);
        if (!pode(p, raia)) return;
        e.preventDefault(); e.dataTransfer.dropEffect = "move";
        if (!raia.classList.contains("solta")) { limpa(); raia.classList.add("solta"); }
      });
      alvo.addEventListener("dragleave", e => { const raia = e.target.closest && e.target.closest(".op-raia"); if (raia && !raia.contains(e.relatedTarget)) raia.classList.remove("solta"); });
      alvo.addEventListener("drop", async e => {
        const raia = e.target.closest && e.target.closest(".op-raia"), p = E.pedidos.find(x => String(chave(x)) === this.arrastando);
        limpa(); this.arrastando = "";
        if (!pode(p, raia)) return;
        e.preventDefault();
        const novo = raia.dataset.raia;
        if (await mudar(p, novo)) { aviso(`Pedido nº ${p.numero}: ${(ESTADO[novo] || "").toLowerCase()}`); this.saiu(p, novo); this.motoboyAuto(p, novo, el); }
        this.corpo(el);
      });
    },
    // concluído ou cancelado sai do quadro: o pedido aberto fecha junto (na lista de concluídos continua aberto)
    saiu(p, novo) { if (novo === "cancelado" && this.sel === String(chave(p))) this.sel = ""; },
    corpo(el) {
      const alvo = $("#op-corpo", el); if (!alvo) return;
      const q = this.busca.trim().toLowerCase(), qd = q.replace(/\D/g, "");
      const passa = p => (this.filtro === "todos" || p.tipo === this.filtro) && (!q || String(p.numero).includes(q) || String(p.nome || "").toLowerCase().includes(q) || (qd.length >= 3 && String(p.tel_d || B.dig(p.tel)).includes(qd)));
      const ab = emAberto().filter(passa).sort((a, b) => (a.quando < b.quando ? -1 : 1));
      const hoje = diaLocal(agoraBanco());
      const fim = E.pedidos.filter(p => ["entregue", "cancelado"].includes(p.status) && diaLocal((p.horas || {})[p.status] || p.quando) === hoje).filter(passa);
      let sel = this.sel && E.pedidos.find(p => String(chave(p)) === this.sel);
      if (!sel) this.sel = "";
      const fimOrd = fim.slice().sort((a, b) => (((a.horas || {})[a.status] || a.quando) < ((b.horas || {})[b.status] || b.quando) ? 1 : -1));
      const de = s => (s === "entregue" ? fimOrd : ab.filter(p => p.status === s));
      this.vista = "quadro";
      if (!de(this.aba).length && ab.length && !this.escolheu) this.aba = (RAIAS.find(r => r.k !== "entregue" && de(r.k).length) || RAIAS[0]).k;
      const rolagens = $$(".op-lista", alvo).map(x => x.scrollTop);
      alvo.innerHTML = `<div class="op-corpo${sel ? " com-detalhe" : ""}">
        <div class="op-quadro-area">
          <div class="op-abas" role="tablist">${RAIAS.map(r => `<button type="button" role="tab" data-aba="${r.k}" class="${r.k === this.aba && this.vista === "quadro" ? "on" : ""}" aria-selected="${r.k === this.aba}"><b class="num">${de(r.k).length}</b>${r.nome}</button>`).join("")}</div>
          ${this.vista === "quadro" ? `<div class="op-quadro">${RAIAS.map(r => `<section class="op-raia ${r.k}${r.k === this.aba ? " on" : ""}" data-raia="${r.k}" aria-label="${r.nome}">
              <header class="op-raia-cab"><i aria-hidden="true"></i><h2>${r.nome}</h2><b class="num">${de(r.k).length}</b><small>${r.dica}</small></header>
              <div class="op-lista">${de(r.k).length ? de(r.k).map(p => (r.k === "entregue" ? cartaoFim(p, this.sel) : cartao(p, this.sel))).join("") : `<p class="op-vazio">${{ recebido: q || this.filtro !== "todos" ? "Nenhum pedido com esse filtro." : "Nenhum pedido esperando. O pedido novo aparece aqui na hora, com som.", producao: "Nada sendo feito agora.", motoboy: "Nada pronto ou na rua.", entregue: "Nenhum pedido concluído hoje ainda." }[r.k]}</p>`}</div>
            </section>`).join("")}</div>`
          : `<section class="op-fins"><h2 class="h2">Concluídos hoje</h2>${fim.length ? `<div class="op-fim-lista">${fim.map(p => `<button type="button" class="op-fim ${p.status}${this.sel === String(chave(p)) ? " sel" : ""}" data-k="${esc(chave(p))}"><b class="num">#${esc(p.numero)}</b><span>${esc(p.nome)}</span><span class="op-fraco">${esc(resumoItens(p))}</span><span class="num">${p.status === "cancelado" ? "cancelado" : hm((p.horas || {}).entregue || p.quando)}</span><b class="num">${brl(p.total)}</b></button>`).join("")}</div>` : `<p class="op-vazio">Nenhum pedido concluído hoje ainda.</p>`}</section>`}
        </div>
        ${sel ? detalhe(sel) : ""}
      </div>`;
      $$(".op-lista", alvo).forEach((x, i) => { x.scrollTop = rolagens[i] || 0; });
      this.arrastar(el);
    },
    atualizar(el, mudou) {
      const st = statusLoja(), lj = $("#op-loja", el); if (lj) { lj.className = "op-loja" + (st.aberto ? " on" : ""); lj.innerHTML = `<i></i>${esc(st.txt)}`; }
      if (mudou && !this.arrastando) this.corpo(el);
    },
  };

  // =====================================================================
  // COZINHA — tela grande, só o que tem que ser feito
  // =====================================================================
  P.telas.cozinha = {
    rotulo: "Cozinha", icone: ICO.cozinha,
    montar(el) {
      const ab = emAberto(), fazendo = ab.filter(p => p.status === "producao").sort((a, b) => (((a.horas || {}).producao || a.quando) < ((b.horas || {}).producao || b.quando) ? -1 : 1));
      const esperando = ab.filter(p => p.status === "recebido").length;
      el.innerHTML = `<div class="kds">
        <header class="kds-topo"><div><span class="olho">Cozinha</span><h1>${fazendo.length ? `${fazendo.length} ${fazendo.length === 1 ? "pedido para fazer" : "pedidos para fazer"}` : "Nada para fazer agora"}</h1></div>
          ${esperando ? `<button type="button" class="kds-espera" data-ir="pedidos"><b class="num">${esperando}</b> ${esperando === 1 ? "pedido esperando" : "pedidos esperando"} aceite →</button>` : ""}
          <span class="relogio num" id="relogio">${hm(agoraBanco())}</span></header>
        ${fazendo.length ? `<div class="kds-grade">${fazendo.map(p => {
          const desde = (p.horas || {}).producao || p.quando, m = minutosDesde(desde), lim = limiteMin(p);
          return `<article class="kds-tk${m > lim * 0.7 ? " tarde" : ""}${novosAgora.has(chave(p)) ? " novo" : ""}" data-k="${esc(chave(p))}">
            <header><b class="num">#${esc(p.numero)}</b><span class="op-tipo ${esc(p.tipo)}">${p.tipo === "entrega" ? ICO.moto : ICO.sacola}${TIPO[p.tipo] || ""}</span><time class="num" data-desde="${esc(desde)}">${ha(desde)}</time></header>
            <p class="kds-cli">${esc(p.nome)}</p>
            <ul>${(p.itens || []).map(x => `<li><b class="num">${esc(x.qtd)}x</b><div><span>${esc(x.nome)}</span>${(x.resumo || []).map(r => `<small>${esc(grupoTxt(r.grupo))}: ${esc(r.itens.map(t => t.replace(/^1x /, "")).join(", "))}</small>`).join("")}${x.obs ? `<em>${esc(x.obs)}</em>` : ""}</div></li>`).join("")}</ul>
            ${p.descartaveis === true ? `<p class="kds-desc">Mandar descartáveis</p>` : ""}
            <button type="button" class="bt cara grande" data-pronto>${AVANCA.producao(p)}</button>
          </article>`; }).join("")}</div>`
          : `<div class="kds-vazio"><p>Quando um pedido for aceito em <b>Meus pedidos</b>, ele aparece aqui com os itens em letra grande.</p></div>`}
      </div>`;
      el.onclick = async e => {
        const b = e.target.closest("[data-pronto]"); if (!b) return;
        const k = b.closest("[data-k]").dataset.k, p = E.pedidos.find(x => String(chave(x)) === k); if (!p) return;
        b.disabled = true;
        if (await mudar(p, "motoboy")) aviso(`Pedido nº ${p.numero} pronto`);
        this.montar(el);
      };
    },
    atualizar(el, mudou) { if (mudou) this.montar(el); },
  };

  // =====================================================================
  // PRODUTOS — acabou um produto: trava (some do site e o dono recebe um aviso); voltou: destrava
  // =====================================================================
  // a trava guarda o código do produto, ou o nome quando ele não tem código (cardápio do dados.js)
  const chaveProd = p => String(p.id || p.nome || "").trim();
  const travaDe = p => (E.travados || []).find(t => t.produto === chaveProd(p) || t.produto === String(p.nome || "").trim());
  // "a partir de": o menor preço com as escolhas obrigatórias (a mesma conta do cardápio)
  function precoProd(p) {
    let v = +p.preco || 0, ap = false;
    (p.adicionais || []).forEach(g => {
      if (!(g.min > 0)) return;
      const ps = (g.opcoes || []).map(o => +o.preco || 0).sort((a, b) => a - b);
      const gratis = g.modo_preco === "maior" || g.modo_preco === "media" ? 0 : Math.max(0, parseInt(g.gratis, 10) || 0);
      const soma = g.modo_preco === "soma" ? ps.slice(gratis, g.min).reduce((s, x) => s + x, 0) : (ps[0] || 0);
      if (soma > 0) { v += soma; ap = true; }
    });
    return (ap && !+p.preco ? "a partir de " : "") + brl(v);
  }
  P.telas.produtos = {
    rotulo: "Produtos", icone: ICO.produtos, busca: "",
    montar(el) {
      el.innerHTML = `<header class="cab op-cab"><div class="op-cab-linha">
          <div><span class="olho">Cardápio do site</span><h1>Produtos</h1></div>
          <span class="op-loja" id="pr-estado"></span>
          <div class="op-ferr"><label class="op-busca">${ICO.lupa}<input id="pr-busca" type="search" placeholder="Procurar produto" value="${esc(this.busca)}" aria-label="Procurar produto"></label></div>
        </div>${CALDA}</header>
        <div class="op-miolo">${faixaDemo()}<p class="nota es-nota">Acabou algum produto? Toque em <b>Travar</b>: ele some do cardápio do site na hora e o dono recebe um aviso no celular. Ele só volta quando alguém tocar em <b>Destravar</b>.</p>
          <div id="pr-travados"></div><div id="pr-lista"></div></div>`;
      this.lista(el);
      el.oninput = e => { if (e.target.id === "pr-busca") { this.busca = e.target.value; this.lista(el); } };
      el.onclick = async e => {
        const b = e.target.closest("[data-travar],[data-destravar]"); if (!b || b.disabled) return;
        const travar = b.dataset.travar !== undefined, qual = travar ? b.dataset.travar : b.dataset.destravar, nome = b.dataset.nome || qual;
        if (travar && !(await confirmar({ titulo: `Travar ${nome}?`, texto: "Ele some do cardápio do site agora e só volta quando alguém destravar. O dono recebe um aviso no celular.", sim: "Travar", perigo: true }))) return;
        $$(`[data-travar="${CSS.escape(qual)}"],[data-destravar="${CSS.escape(qual)}"]`, el).forEach(x => { x.disabled = true; });
        try {
          E.travados = await B.travar(qual, nome, travar);
          aviso(travar ? `${nome}: travado, saiu do cardápio do site` : `${nome}: destravado, voltou para o cardápio`);
        } catch (x) {
          const falta = x.status === 404 || /pc_travar|function/i.test(x.message || "");
          aviso(falta ? "A trava de produto ainda não foi ligada no banco. Avise o dono da loja." : "Não deu para mudar agora. Confira a internet e tente de novo.");
        }
        pintarMenu(); this.lista(el);
      };
    },
    lista(el) {
      const tv = E.travados || [], q = this.busca.trim().toLowerCase();
      const est = $("#pr-estado", el);
      if (est) { est.className = "op-loja" + (tv.length ? "" : " on"); est.innerHTML = `<i></i>${tv.length ? `${tv.length} ${tv.length === 1 ? "produto travado" : "produtos travados"}` : "Tudo à venda"}`; }
      // travados agora: no topo, com quem travou e quando, para destravar rápido
      const topo = $("#pr-travados", el);
      if (topo) topo.innerHTML = tv.length ? `<section class="pr-trav" aria-label="Travados agora">
          <h2 class="pr-trav-tit">${ICO.cadeado}<span>Travados agora</span><small>fora do cardápio do site</small></h2>
          <div class="pr-trav-lista">${tv.map(t => `<div class="pr-trav-it">
            <span class="pr-trav-txt"><b>${esc(t.nome || t.produto)}</b><small>${t.por ? `por ${esc(t.por)} · ` : ""}${t.em ? quando(t.em) : ""}</small></span>
            <button class="bt verde mini" data-destravar="${esc(t.produto)}" data-nome="${esc(t.nome || t.produto)}">${ICO.aberto}Destravar</button></div>`).join("")}</div>
        </section>` : "";
      const alvo = $("#pr-lista", el); if (!alvo) return;
      const cats = (E.cardapio || []).filter(c => !c.oculta).map(c => ({ c, ps: (c.produtos || []).filter(p => !q || String(p.nome).toLowerCase().includes(q)) })).filter(x => x.ps.length);
      alvo.innerHTML = cats.length ? cats.map(({ c, ps }) => { const n = ps.filter(travaDe).length; return `<section class="es-cat"><h2 class="es-cat-tit">${esc(c.categoria || c.nome || "")}<span class="num">${n ? `${n} travado${n > 1 ? "s" : ""}` : ""}</span></h2>
        <div class="es-lista">${ps.map(p => { const t = travaDe(p), nome = String(p.nome).trim(); return `<div class="es-prod${t ? " esg" : p.pausado ? " pausa" : ""}">
          <span class="es-foto">${p.foto ? `<img src="${esc(p.foto)}" alt="" loading="lazy">` : ""}${t ? `<i class="es-cad">${ICO.cadeado}</i>` : ""}</span>
          <span class="es-nome"><b>${esc(nome)}</b><small>${t ? `Travado${t.por ? " por " + esc(t.por) : ""}${t.em ? " · " + hm(t.em) : ""}` : p.pausado ? "Pausado no painel do administrador" : `<span class="num">${precoProd(p)}</span>`}</small></span>
          ${t ? `<button class="bt verde mini" data-destravar="${esc(t.produto)}" data-nome="${esc(nome)}">${ICO.aberto}Destravar</button>`
            : p.pausado ? "" : `<button class="bt linha mini pr-travar" data-travar="${esc(chaveProd(p))}" data-nome="${esc(nome)}">${ICO.cadeado}Travar</button>`}
        </div>`; }).join("")}</div></section>`; }).join("")
        : `<p class="op-vazio">${q ? "Nenhum produto com esse nome." : "O cardápio ainda não foi carregado."}</p>`;
    },
    atualizar(el, mudou) { if (mudou) this.lista(el); },
  };

  // =====================================================================
  // ENTRADA E PARTIDA
  // =====================================================================
  const logoHtml = l => l.logo_topo ? `<img src="${esc(l.logo_topo)}" alt="${esc(l.nome)}">` : `<b>${esc(l.nome)}</b>`;
  function mostrarEntrada(recado) {
    const L = window.LOJA || {};
    clearInterval(relogio);
    $("#painel").hidden = true; $("#entrada").hidden = false;
    $("#entrada-logo").innerHTML = logoHtml(L); $("#entrada-nome").textContent = L.nome || "loja"; document.title = "Entrar — Pedidos " + (L.nome || "");
    $("#entrada-nota").textContent = B.modo === "demonstracao" ? "Demonstração: qualquer e-mail e senha entram, e os pedidos ficam só neste aparelho." : "Use o e-mail e a senha que a loja criou para você.";
    const form = $("#entrada form"), erro = $(".entrada-erro"), botao = $("button[type=submit]", form);
    erro.textContent = recado || "";
    form.onsubmit = async e => {
      e.preventDefault(); erro.textContent = ""; botao.disabled = true;
      try { await B.entrar($("#e-email").value.trim(), $("#e-senha").value); }
      catch (x) { erro.textContent = x.message || "Não deu para entrar. Tente de novo."; botao.disabled = false; return; }
      $("#e-senha").value = "";
      try { await abrir(); } catch (x) { erro.textContent = "Entrou, mas não deu para carregar os pedidos. Confira a internet e tente de novo."; }
      botao.disabled = false;
    };
    setTimeout(() => $("#e-email").focus(), 60);
  }
  function sairDaqui(recado) { clearInterval(relogio); B.sair(); mapa.clear(); E.pedidos = []; desde = null; mostrarEntrada(recado); }
  async function abrir() {
    await ler(true);
    $("#entrada").hidden = true; $("#painel").hidden = false;
    $("#lado-marca").innerHTML = logoHtml(E.loja || window.LOJA || {});
    const s = B.sessao() || {};
    $("#quem").textContent = (quem && (quem.nome || quem.email)) || s.email || "";
    $("#ver-site").href = location.protocol === "file:" ? "index.html" : "./";
    ir((location.hash || "#pedidos").slice(1));
    depoisDeLer();   // o que chegou com a página fechada (impressora)
    clearInterval(relogio); relogio = setInterval(tique, B.modo === "banco" ? 5000 : 4000);
  }
  // relógio, minutos de cada pedido e barra de tempo
  setInterval(() => {
    $$("#relogio").forEach(x => { x.textContent = hm(agoraBanco()); });
    $$("[data-desde]").forEach(x => { x.textContent = ha(x.dataset.desde); });
    $$("[data-auto]").forEach(x => { x.textContent = autoTxt(x.dataset.auto, !!x.dataset.pix); });
    $$(".op-card[data-k]").forEach(c => { const p = E.pedidos.find(x => String(chave(x)) === c.dataset.k); if (!p) return; const m = minutosDesde(p.quando), lim = limiteMin(p); const b = $(".op-tempo", c); if (b) b.style.setProperty("--f", Math.min(1, m / lim).toFixed(3)); c.classList.toggle("atraso", m > lim); });
  }, 20000);
  document.addEventListener("click", e => {
    const irPara = e.target.closest("[data-ir]"); if (irPara) return ir(irPara.dataset.ir);
    const a = e.target.closest("[data-acao]"); if (!a) return;
    if (a.dataset.acao === "sair") sairDaqui();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && atual === "pedidos" && P.telas.pedidos.sel && !$("#camada").children.length) { P.telas.pedidos.sel = ""; P.telas.pedidos.corpo($("#tela")); }
  });
  window.addEventListener("hashchange", () => { const n = location.hash.slice(1); if (n && n !== atual && !$("#painel").hidden) ir(n); });
  // janela escondida (minimizada ou atrás de outra) o Chrome só deixa ler 1 vez por minuto: ao voltar para ela, lê na hora
  // versão nova publicada: atualiza a página sozinha (a entrada continua feita). Confere a cada 2 min, só quando ninguém
  // está mexendo (sem janela aberta, sem arrastar, sem digitar)
  (function versaoNova() {
    if (location.protocol === "file:") return;
    const arqs = ["operadora.js", "painel-entregas.js", "painel-impressora.js", "base.js"];
    const marca = () => Promise.all(arqs.map(a => fetch(a, { method: "HEAD", cache: "no-store" }).then(r => (r.ok ? r.headers.get("etag") || r.headers.get("last-modified") || "" : "")).catch(() => ""))).then(l => l.join("|"));
    let inicial = null;
    marca().then(m => { inicial = m; });
    setInterval(async () => {
      if (!inicial || inicial.split("|").some(x => !x)) { inicial = await marca(); return; }
      const agora = await marca();
      if (!agora || agora.split("|").some(x => !x) || agora === inicial) return;
      const ocupado = document.querySelector(".janela, .veu") || (P.telas.pedidos && P.telas.pedidos.arrastando) || (document.activeElement && document.activeElement.matches("input, textarea, select"));
      if (ocupado) return;
      aviso("Versão nova do sistema: atualizando…");
      setTimeout(() => location.reload(), 1200);
    }, 120000);
  })();
  // aplicativo da loja: o relógio dele chama a leitura (o Windows não consegue segurar) e o botão da barra leva à Impressora
  window.__planetTique = () => { if (!$("#painel").hidden && relogio && !lendo) tique(); };
  if (window.PLANET_APP) {
    const lp = $("#lado-programa");
    if (lp) {
      lp.removeAttribute("download"); lp.setAttribute("href", "#impressora");
      const ic = $("svg", lp); if (ic) ic.outerHTML = ICO.impressora;
      lp.addEventListener("click", e => { e.preventDefault(); if (!$("#painel").hidden) ir("impressora"); });
    }
  }
  const voltou = () => { if (document.visibilityState === "visible" && !$("#painel").hidden && relogio) tique(); };
  document.addEventListener("visibilitychange", voltou);
  window.addEventListener("focus", voltou);
  window.addEventListener("unhandledrejection", e => {
    if (B.modo !== "banco" || $("#painel").hidden || (e.reason && e.reason.avisado)) return;
    aviso(e.reason && e.reason.status === 403 ? "Seu acesso não permite essa ação." : "Não deu para concluir. Confira a internet e tente de novo.");
  });
  P.iniciar = () => (B.sessao() ? abrir().catch(x => {
    const recusado = x && (x.status === 401 || x.status === 403); if (recusado) B.sair();
    mostrarEntrada(recusado ? "Sua entrada venceu. Entre de novo." : "Não deu para carregar os pedidos. Confira a internet e recarregue a página.");
  }) : mostrarEntrada());
})();
