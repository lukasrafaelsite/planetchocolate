/* Cardápio digital — lógica. Os dados ficam em dados.js (não precisa mexer aqui). */
(function () {
  const L = window.LOJA, C = window.CARDAPIO, B = window.BASE; // B: base de dados compartilhada com o painel
  const $ = (s, el = document) => el.querySelector(s);
  const brl = v => "R$ " + (Math.round(v * 100) / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const bg = url => url ? `style="background-image:url('${esc(url)}')"` : "";
  // foto em moldura padrão: a foto inteira no centro, sem esticar nem ampliar; o espaço em volta é preenchido com a própria foto desfocada
  // foto deitada ou quadrada preenche o espaço (corte pelo meio); só a bem em pé aparece inteira (estilo.css)
  document.addEventListener("load", e => { const i = e.target; if (i.tagName === "IMG" && i.parentNode.classList.contains("fp")) i.classList.toggle("alta", i.naturalHeight > i.naturalWidth * 1.15); }, true);
  const fotoPad = url => url ? `<span class="fp" style="--f:url('${esc(url)}')"><img src="${esc(url)}" alt="" loading="lazy"></span>` : "";
  // preço grande: R$ pequeno, reais enormes, centavos no alto
  const precoGrande = (v, rot) => {
    const [r, c] = (Math.round(v * 100) / 100).toFixed(2).split(".");
    return `<span class="por">${rot ? `<i>${rot}</i>` : ""}<small>R$</small><b>${r.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}</b><small class="cent">,${c}</small></span>`;
  };
  // selo vermelho com "OFERTA" girando em volta
  const seloOferta = (pct, id) => `<span class="selo" aria-hidden="true"><svg viewBox="0 0 100 100"><defs><path id="anel-${id}" d="M50 50m-36 0a36 36 0 1 1 72 0a36 36 0 1 1-72 0"/></defs><text><textPath href="#anel-${id}">OFERTA • OFERTA • OFERTA •</textPath></text></svg><b>-${pct}%</b></span>`;

  // destaques passando em loop da direita para a esquerda (para enquanto o cliente arrasta)
  function loopDestaques(tr) {
    let parado = false, volta;
    const VEL = 0.5; // px por quadro (~30px por segundo)
    const pausa = () => { parado = true; clearTimeout(volta); };
    const segue = () => { clearTimeout(volta); volta = setTimeout(() => parado = false, 2500); };
    tr.addEventListener("touchstart", pausa, { passive: true });
    tr.addEventListener("touchend", segue, { passive: true });
    tr.addEventListener("mouseenter", pausa);
    tr.addEventListener("mouseleave", segue);
    let pos = tr.scrollLeft;
    (function passo() {
      const meio = tr.scrollWidth / 2;
      if (!parado) { pos += VEL; if (pos >= meio) pos -= meio; tr.scrollLeft = pos; }
      else { pos = tr.scrollLeft; if (pos >= meio) { pos -= meio; tr.scrollLeft = pos; } }
      requestAnimationFrame(passo);
    })();
  }
  const CHAVE ="cardapio_" + (L.nome || "loja").toLowerCase().replace(/\W+/g, "_");

  // ids para cada produto
  const PRODUTOS = [];
  C.forEach((cat, ci) => cat.produtos.forEach((p, pi) => { p._id = p.id || (ci + "-" + pi); p._cat = cat.categoria; PRODUTOS.push(p); }));
  const porId = id => PRODUTOS.find(p => p._id === id);
  const porNome = n => PRODUTOS.find(p => p.nome.trim() === String(n).trim());

  // ---------- cor da marca ----------
  if (L.capa_cor) {
    const r = document.documentElement.style;
    r.setProperty("--marca", L.capa_cor);
    r.setProperty("--marca-esc", escurecer(L.capa_cor, .38));
  }
  function escurecer(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v * (1 - f)));
    return "#" + c.map(v => v.toString(16).padStart(2, "0")).join("");
  }

  // ---------- horário ----------
  const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const min = h => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
  const hora = h => h.endsWith(":00") ? h.slice(0, 2).replace(/^0/, "") + "h" : h;
  function statusLoja() {
    // horário da loja (Rondônia, UTC−4): o celular do cliente em outro fuso não muda o aberto/fechado
    const agora = new Date(Date.now() - 240 * 60000), d = DIAS[agora.getUTCDay()], m = agora.getUTCHours() * 60 + agora.getUTCMinutes();
    const hoje = (L.horarios || []).find(h => h.dia === d);
    if (hoje) for (const [a, b] of hoje.faixas) {
      const fim = min(b) <= min(a) ? min(b) + 1440 : min(b);
      if (m >= min(a) && m < fim) return { aberto: true, txt: "Aberto até " + hora(b) };
      if (m < min(a)) return { aberto: false, txt: "Fechado • abre às " + hora(a), abre: "hoje às " + hora(a) };
    }
    for (let i = 1; i <= 7; i++) {
      const dd = DIAS[(agora.getUTCDay() + i) % 7], h = (L.horarios || []).find(x => x.dia === dd);
      if (h && h.faixas.length) { const q = `${i === 1 ? "amanhã" : dd.toLowerCase()} às ${hora(h.faixas[0][0])}`; return { aberto: false, txt: "Fechado • abre " + q, abre: q }; }
    }
    return { aberto: false, txt: "Fechado", abre: "" };
  }
  // loja fechada: nada entra no carrinho; o botão e o aviso dizem quando ela abre
  const lojaFechada = () => !statusLoja().aberto;
  const botaoFechada = () => { const s = statusLoja(); return s.abre ? "Fechado · abre " + s.abre : "Loja fechada agora"; };
  const avisoFechada = () => { const s = statusLoja(); return "A loja está fechada agora." + (s.abre ? " Abre " + s.abre + "." : ""); };

  // ---------- preços ----------
  // grupo com "grátis": quantas escolhas saem de graça antes de começar a cobrar (só quando o grupo soma os preços)
  const gratisDoGrupo = g => (g.modo_preco === "maior" || g.modo_preco === "media") ? 0 : Math.max(0, parseInt(g.gratis, 10) || 0);
  function precoMinimo(p) {
    let v = p.preco || 0;
    (p.adicionais || []).forEach(g => {
      if (g.min > 0) {
        const precos = g.opcoes.map(o => o.preco || 0).sort((a, b) => a - b);
        v += g.modo_preco === "soma" ? precos.slice(gratisDoGrupo(g), g.min).reduce((s, x) => s + x, 0) : (precos[0] || 0);
      }
    });
    return v;
  }
  function htmlPreco(p, classe = "") {
    const temObrig = (p.adicionais || []).some(g => g.min > 0 && g.opcoes.some(o => o.preco > 0));
    const v = precoMinimo(p);
    const ap = (!p.preco && temObrig) ? `<span class="apartir">A partir de</span> ` : "";
    if (p.preco_de) {
      const pct = Math.round((1 - p.preco / p.preco_de) * 100);
      return `${ap}<span class="preco promo ${classe}">${brl(v)}</span> <span class="preco-de">${brl(p.preco_de)}</span><span class="selo-desc">${pct}%</span>`;
    }
    return `${ap}<span class="preco ${classe}">${brl(v)}</span>`;
  }
  const cbChip = () => L.cashback_percentual ? `<span class="chip-cb">${L.cashback_percentual}% cashback</span>` : "";

  // ---------- combos do dia (criados no painel; a mesma conta da Bia) ----------
  const liso = s => String(s || "").replace(/\s+/g, " ").trim();
  const achaProd = n => PRODUTOS.find(p => liso(p.nome) === liso(n));
  const ehShake = n => /^milk ?shake/i.test(liso(n));
  const tamanhoDe = n => liso(n).replace(/milk ?shake( de)?/i, "").trim();
  const diaSemana = () => B && B.diaDaLoja ? B.diaDaLoja() : new Date(Date.now() - 240 * 60000).getUTCDay();
  const combosHoje = () => ((L.semana_combo || [])[diaSemana()] || []).map(id => (L.combos || []).find(c => c && c.id === id))
    .filter(c => c && c.regra && (c.itens || []).length && c.itens.every(i => { const p = achaProd(i.produto); return p && !travado(p); }));
  const comboPorId = id => combosHoje().find(c => c.id === id);
  const nomeCombo = c => liso(c.nome);
  // no título, o que vem depois do " - " vai para a linha de baixo, inteiro
  const tituloCombo = c => nomeCombo(c).split(/\s+[-–—]\s+/).map((t, i) => i ? `<span class="nc-sub">${esc(t)}</span>` : esc(t)).join(" ");
  // tamanho travado do item no combo: o marcado no painel; sem marcação, o que estiver no nome do combo ("300ml")
  const grupoTam = p => { const i = ((p && p.adicionais) || []).findIndex(g => g.min > 0 && /tamanho/i.test(g.titulo)); return i < 0 ? null : { i, g: p.adicionais[i] }; };
  const mlDe = s => (/(\d+)\s*ml/i.exec(s) || [])[1];
  function tamanhoCombo(c, item) {
    const t = grupoTam(achaProd(item.produto)); if (!t) return "";
    const ops = t.g.opcoes.map(o => tamanhoDe(o.nome));
    if (item.tamanho !== undefined) return ops.includes(item.tamanho) ? item.tamanho : "";
    const ml = mlDe(c.nome), iguais = ops.filter(x => mlDe(x) === ml);
    return ml && iguais.length === 1 ? iguais[0] : "";
  }
  const temTamanho = (p, tam) => { const t = grupoTam(p); return !tam || !t || t.g.opcoes.some(o => tamanhoDe(o.nome) === tam); };
  // o produto só com aquele tamanho, para calcular o preço
  const comTamanho = (p, tam) => { const t = tam && grupoTam(p); return !t ? p : Object.assign({}, p, { adicionais: p.adicionais.map((g, k) => k === t.i ? Object.assign({}, g, { opcoes: g.opcoes.filter(o => tamanhoDe(o.nome) === tam) }) : g) }); };
  const noSite = (c, onde) => !c.site || c.site[onde] !== false;
  const centavos = v => Math.round(v * 100) / 100;
  const vemNoCombo = c => c.itens.map(i => { const t = tamanhoCombo(c, i), n = liso(i.produto); return `${i.qtd}x ${n}${t && !n.includes(t) ? " " + t : ""}`; }).join(" + ");
  const regraTexto = c => { const r = c.regra, a = ehShake(r.alvo) && c.itens.length === 1 ? "milk shake (o de menor valor)" : liso(r.alvo);
    return r.tipo === "fechado" ? `Tudo por ${brl(r.valor)}` : `1 ${a} ${r.tipo === "gratis" ? "sai de graça" : r.tipo === "pct" ? `com ${+r.valor}% de desconto` : `sai por ${brl(r.valor)}`}`; };
  const fotoCombo = c => (achaProd(c.regra.tipo === "fechado" ? c.itens[0].produto : c.regra.alvo) || achaProd(c.itens[0].produto) || {}).foto || "";
  // unidades = [{chave, base, unit}]: devolve o desconto de cada uma (só sobre o preço do produto; adicional pago continua pago)
  function descontos(c, un) {
    const d = un.map(() => 0), r = c.regra, idx = un.map((u, i) => i);
    if (r.tipo === "fechado") {
      let sobra = Math.max(0, un.reduce((s, u) => s + u.base, 0) - r.valor);
      idx.sort((a, b) => un[b].base - un[a].base).forEach(i => { d[i] = centavos(Math.min(un[i].base, sobra)); sobra -= d[i]; });
    } else {
      const alvo = ehShake(r.alvo) ? "milk shake" : liso(r.alvo);
      const i = idx.filter(k => un[k].chave === alvo).sort((a, b) => un[a].base - un[b].base)[0];
      if (i !== undefined) d[i] = centavos(Math.max(0, r.tipo === "gratis" ? un[i].base : r.tipo === "pct" ? un[i].base * Math.min(100, r.valor) / 100 : un[i].base - r.valor));
    }
    return d;
  }
  // preço do combo com cada item pelo menor valor (o que aparece no banner, no destaque e no cardápio)
  function precoCombo(c) {
    const un = [];
    let apartir = false;
    c.itens.forEach(i => {
      const p = comTamanho(achaProd(i.produto), tamanhoCombo(c, i)), v = centavos(precoMinimo(p));
      if ((p.adicionais || []).some(g => g.min > 0 && new Set(g.opcoes.map(o => o.preco || 0)).size > 1)) apartir = true;
      for (let k = 0; k < i.qtd; k++) un.push({ chave: ehShake(p.nome) ? "milk shake" : liso(p.nome), base: v, unit: v });
    });
    const de = centavos(un.reduce((s, u) => s + u.unit, 0)), desc = centavos(descontos(c, un).reduce((s, x) => s + x, 0));
    return { de, por: centavos(de - desc), desc, apartir, pct: de ? Math.round(desc / de * 100) : 0 };
  }
  // combo guardado no carrinho só vale enquanto for o mesmo combo, no dia dele, com os mesmos preços e todos os itens
  const assinatura = c => JSON.stringify([c.itens, c.regra, c.itens.map(i => tamanhoCombo(c, i))]);
  function conferirCombos() {
    const grupos = new Map();
    carrinho.forEach(l => { if (l.combo) grupos.set(l.combo.g, (grupos.get(l.combo.g) || []).concat(l)); });
    const fora = [];
    grupos.forEach((ls, g) => {
      const info = ls[0].combo, c = comboPorId(info.id);
      const ok = c && assinatura(c) === info.def && ls.length === info.linhas && ls.every(l => { const p = porId(l.id); return p && (p.preco || 0) === l.base; });
      if (!ok) { fora.push(info.nome); carrinho = carrinho.filter(l => !(l.combo && l.combo.g === g)); }
    });
    if (fora.length) salvar();
    return fora;
  }
  const comboSaiu = fora => `${[...new Set(fora)].join(", ")} mudou ou não vale mais e saiu do carrinho. Monte de novo.`;

  // ---------- carrinho ----------
  // produto que saiu do cardápio (ou mudou de nome) sai do carrinho guardado. Se ele só mudou de lugar (um produto
  // de antes dele foi travado, pausado ou voltou), é achado pelo nome e continua no carrinho.
  const doCarrinho = l => { const nome = String(l.nome).trim(), p = porId(l.id); return p && p.nome.trim() === nome ? p : PRODUTOS.find(x => x.nome.trim() === nome); };
  // o preço de promoção muda conforme o dia: o item guardado acompanha o preço de hoje
  const precoDeHoje = (l, p) => {
    if (l.combo) return l;   // o preço do combo é conferido em conferirCombos()
    if (l.base != null && l.base !== p.preco) l.unit = Math.round((l.unit + (p.preco || 0) - l.base) * 100) / 100;
    else if (l.base == null && !Object.keys(l.sel || {}).length && p.preco) l.unit = p.preco;
    l.base = p.preco || 0;
    return l;
  };
  let carrinho = JSON.parse(localStorage.getItem(CHAVE + "_carrinho") || "[]").map(l => { const p = doCarrinho(l); return p ? precoDeHoje(Object.assign(l, { id: p._id, cat: p._cat }), p) : null; }).filter(Boolean);
  // foto enviada pelo painel é grande demais para guardar no aparelho: fica só a referência do produto
  const semFoto = linhas => linhas.map(l => /^data:/.test(l.foto || "") ? { ...l, foto: "" } : l);
  const fotoDe = l => (porId(l.id) || l).foto || l.foto;
  const salvar = () => { localStorage.setItem(CHAVE + "_carrinho", JSON.stringify(semFoto(carrinho))); badge(); fichaDoCarrinho(); };
  const subtotal = () => carrinho.reduce((s, l) => s + l.unit * l.qtd, 0);
  function badge() {
    const n = carrinho.reduce((s, l) => s + l.qtd, 0), b = $("#badge-carrinho");
    b.hidden = !n; b.textContent = n;
    cestaPc(n);
  }
  // produto que a loja travou (acabou) depois que a página abriu: sai do carrinho antes de fechar o pedido
  function tirarTravados() {
    if (!B || !B.estaTravado) return [];
    const fora = carrinho.filter(l => B.estaTravado({ id: (porId(l.id) || {}).id, nome: String(l.nome).trim() }));
    if (fora.length) { carrinho = carrinho.filter(l => !fora.includes(l)); salvar(); }
    return fora;
  }
  const acabou = fora => { const n = [...new Set(fora.map(l => String(l.nome).trim()))]; return `${n.join(", ")} ${n.length === 1 ? "acabou e saiu" : "acabaram e saíram"} do seu carrinho.`; };
  const conferirTravados = feito => { if (B && B.conferirTravados) B.conferirTravados().then(() => { const f = tirarTravados(); if (feito) feito(f); }).catch(() => {}); };
  const travado = p => !!(B && B.estaTravado && p && B.estaTravado(p));
  setTimeout(() => { const f = conferirCombos(); if (f.length) toast(comboSaiu(f)); }, 0);
  // computador: carrinho na barra de cima e o pedido sempre à vista do lado
  function cestaPc(n) {
    const el = $("#pc-cesta"), cn = $("#pc-carrinho-n"), cv = $("#pc-carrinho-v"), v = subtotal();
    if (cn) { cn.hidden = !n; cn.textContent = n; }
    if (cv) cv.textContent = n ? brl(v) : "";
    if (!el) return;
    const seta = `<svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6"/></svg>`;
    el.innerHTML = `<div class="pc-cesta-cab"><span class="pc-olho">Seu pedido</span><h3>${n ? `${n} ${n === 1 ? "item" : "itens"}` : "Ainda vazio"}</h3></div>
      ${n ? `<ul class="pc-cesta-lista">${carrinho.map(l => `<li><b class="num">${l.qtd}x</b><span>${esc(String(l.nome).trim())}${(l.resumo || []).length ? `<small>${esc(l.resumo.map(r => (r.itens || []).map(t => String(t).replace(/^1x /, "")).join(", ")).filter(Boolean).join(" · "))}</small>` : ""}</span><em class="num">${brl(l.unit * l.qtd)}</em></li>`).join("")}</ul>
        <div class="pc-cesta-tot"><span>Subtotal</span><b class="num">${brl(v)}</b></div>
        <button class="btn-pedir btn-avancar" data-aba="carrinho">Finalizar pedido ${seta}</button>
        <p class="pc-cesta-nota">A taxa de entrega aparece quando você escolhe o bairro.</p>`
      : `<div class="pc-cesta-vazia"><span class="pc-cesta-pote" aria-hidden="true"></span><p>Escolha um doce no cardápio: ele aparece aqui, com o total.</p></div>`}`;
  }

  // ============ PIXEL DA META ============
  // O número do pixel é colocado no painel (Meta) ou em dados.js ("pixel_meta"). Sem número, nada vai para a Meta.
  // Os mesmos eventos são contados no painel da loja, com ou sem pixel.
  //   PageView            entrou no site
  //   ViewContent         abriu um produto, ou passou de 30 s no site rolando a página (1 vez por visita)
  //   AddToCart           pôs um produto no carrinho (ou +1 de um que já estava); valor = preço x quantidade posta
  //   InitiateCheckout    tem produto no carrinho e preencheu nome + WhatsApp na finalização (1 vez por visita)
  //   AddPaymentInfo      escolheu a forma de pagamento na finalização (ou já chegou com a forma da última compra);
  //                       cada forma conta 1 vez por pedido; leva "forma_pagamento"
  //   CarrinhoAbandonado  iniciou a finalização e saiu do site sem confirmar (evento personalizado); leva a forma escolhida
  //   Purchase            confirmou o pedido (valor total, com a taxa de entrega); leva a forma escolhida
  // Cada evento vai com o MESMO ID no navegador (eventID) e na API de Conversões (event_id): a Meta conta 1 só.
  //   Purchase = "order_<nº do pedido>_<código>", 1 vez só por pedido (guardado neste aparelho e no banco);
  //   InitiateCheckout = "checkout_<código da finalização>"; AddPaymentInfo = "payment_<código>_<forma>".
  // fbc (clique do anúncio, cookie _fbc 90 dias) e fbp (cookie _fbp) vão em todos; nome, telefone, cidade e estado
  // vão em SHA-256 (correspondência avançada) assim que o cliente preenche nome e WhatsApp.
  const PIXELS = [].concat(L.pixel_meta || []).map(v => String(v).replace(/\D/g, "")).filter(Boolean);
  const PX_PADRAO = ["PageView", "ViewContent", "AddToCart", "InitiateCheckout", "AddPaymentInfo", "Purchase"];
  const PX_VIU = CHAVE + "_px_viu", PX_INI = CHAVE + "_px_ini", PX_PEND = CHAVE + "_px_pend", PX_PAG = CHAVE + "_px_pag", PX_FEITOS = CHAVE + "_px_feitos";
  let enviadoEm = 0;   // hora do último "Enviar pedido" (dois toques seguidos não viram dois pedidos)
  let pxForma = "";   // forma de pagamento escolhida na finalização que está aberta
  // quem é a visita, para a Meta juntar o evento do navegador com o mesmo evento enviado pelo servidor
  const pxVisitante = (() => { try { let v = localStorage.getItem(CHAVE + "_vid"); if (!v) { v = "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); localStorage.setItem(CHAVE + "_vid", v); } return v; } catch (e) { return ""; } })();
  const pxCookie = n => { const m = document.cookie.match(new RegExp("(?:^|; )" + n + "=([^;]*)")); return m ? decodeURIComponent(m[1]) : ""; };
  const pxPorCookie = (n, v, dias) => { try { document.cookie = `${n}=${v}; Max-Age=${Math.max(1, Math.round(dias * 86400))}; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`; } catch (e) {} };
  // quem chega por um anúncio traz ?fbclid=... no endereço: vira o fbc "fb.1.<milissegundos>.<fbclid>", guardado 90 dias
  // no cookie _fbc (o mesmo que o pixel usa) e neste aparelho; se o pixel já criou o _fbc, vale o dele
  const pxClique = (() => {
    try {
      const f = new URLSearchParams(location.search).get("fbclid");
      let c = pxCookie("_fbc");
      if (f && (!c || c.split(".").slice(3).join(".") !== f)) { c = "fb.1." + Date.now() + "." + f; pxPorCookie("_fbc", c, 90); }
      const g = JSON.parse(localStorage.getItem(CHAVE + "_fbc") || "null");
      if (c) { if (!g || g.c !== c) localStorage.setItem(CHAVE + "_fbc", JSON.stringify({ c, t: Date.now() })); return c; }
      // o navegador apagou o cookie antes dos 90 dias (Safari faz isso): volta com o que ficou guardado aqui
      if (g && Date.now() - g.t < 90 * 864e5) { pxPorCookie("_fbc", g.c, 90 - (Date.now() - g.t) / 864e5); return g.c; }
      return "";
    } catch (e) { return ""; }
  })();
  const pxFbc = () => pxCookie("_fbc") || pxClique;
  // correspondência avançada: dados do cliente normalizados e em SHA-256. O MESMO valor vai para o pixel (fbq init)
  // e para a API de Conversões. A loja entrega só em Ji-Paraná/RO; o site não pede CEP, então "zp" só vai se existir.
  const PX_CIDADE = L.cidade || "Ji-Paraná", PX_UF = L.uf || "RO";
  const semAcento = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  function pxNormal(cli) {
    let tel = String((cli && cli.tel) || "").replace(/\D/g, "");
    if (tel.length >= 12 && tel.startsWith("55")) tel = tel.slice(2);
    if (tel.length < 10 || tel.length > 11) return null;
    const nomes = String(cli.nome || "").toLowerCase().trim().split(/\s+/).map(n => n.replace(/[^\p{L}]/gu, "")).filter(Boolean);
    const cep = String(cli.cep || "").replace(/\D/g, "");
    const n = { ph: "55" + tel, fn: nomes[0] || "", ln: nomes.length > 1 ? nomes[nomes.length - 1] : "",
      ct: semAcento(cli.cidade || PX_CIDADE).toLowerCase().replace(/[^a-z]/g, ""), st: semAcento(cli.uf || PX_UF).toLowerCase().replace(/[^a-z]/g, "").slice(0, 2),
      zp: cep.length === 8 ? cep : "", country: "br", external_id: "55" + tel };
    Object.keys(n).forEach(k => { if (!n[k]) delete n[k]; });
    return n;
  }
  const pxSha = async t => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, "0")).join("");
  let pxAM = { k: "", h: null, p: Promise.resolve(null) };
  // a biblioteca do pixel só aceita receber os dados do cliente UMA vez, e só se começou sem nenhum (fbq init vazio)
  let pxNoPixel = "";
  // calcula os hashes (uma vez por cliente) e passa para o pixel; devolve os hashes para a API de Conversões
  function pxPreparar(cli) {
    const n = pxNormal(cli); if (!n) return Promise.resolve(null);
    const k = JSON.stringify(n); if (pxAM.k === k) return pxAM.p;
    const am = { k, h: null };
    am.p = (async () => {
      let h;
      try { h = {}; for (const c of Object.keys(n)) h[c] = await pxSha(n[c]); }
      catch (e) { h = null; }   // sem SHA-256 neste navegador: o pixel recebe os dados normalizados e faz o hash ele mesmo
      am.h = h;
      if (PIXELS.length && pxAM === am && !pxNoPixel) { pxNoPixel = k; try { PIXELS.forEach(id => window.fbq("init", id, h || n)); } catch (e) {} }
      return h;
    })();
    pxAM = am;
    return am.p;
  }
  // eventos que só podem sair 1 vez (a compra de cada pedido): guardados neste aparelho
  const pxFeitos = () => { try { return JSON.parse(localStorage.getItem(PX_FEITOS) || "[]"); } catch (e) { return []; } };
  const pxJaFeito = id => pxFeitos().includes(id);
  const pxMarcar = id => { try { localStorage.setItem(PX_FEITOS, JSON.stringify(pxFeitos().concat(id).slice(-80))); } catch (e) {} };
  // cli = { nome, tel } quando já se sabe quem é (finalização e compra); "guarda" = { fbc, fbp } da finalização
  function pixel(ev, dados, idEvento, cli, guarda) {
    const id = idEvento || ev + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const sai = am => {
      if (B) {
        const extra = { id, dados: dados || {}, url: location.href.slice(0, 500), vid: pxVisitante, fbp: pxCookie("_fbp") || (guarda && guarda.fbp) || "", fbc: pxFbc() || (guarda && guarda.fbc) || "" };
        if (cli && cli.tel) { extra.nome = cli.nome || ""; extra.tel = cli.tel; }
        if (am) extra.am = am;
        const manda = () => B.evento(ev, dados && dados.value, extra);
        // na primeira visita o cookie do pixel (_fbp) nasce um instante depois: espera para mandar junto
        if (ev === "PageView" && B.modo === "banco" && PIXELS.length && !extra.fbp) setTimeout(() => { extra.fbp = pxCookie("_fbp"); extra.fbc = pxFbc(); manda(); }, 1500);
        else manda();
      }
      if (!PIXELS.length) return;
      try { window.fbq(PX_PADRAO.includes(ev) ? "track" : "trackCustom", ev, dados || {}, { eventID: id }); } catch (e) {}
    };
    // com o cliente conhecido, os dados dele vão junto (no pixel e no servidor); já calculados, sai na hora
    const n = cli && pxNormal(cli);
    if (!n) return sai(pxAM.h || null);   // cliente já conhecido neste aparelho: os dados dele vão junto
    if (pxAM.k === JSON.stringify(n) && pxAM.h) return sai(pxAM.h);
    pxPreparar(cli).then(sai, () => sai(null));
  }
  const dinheiro = v => Math.round(v * 100) / 100;
  const pxCarrinho = valor => ({
    value: dinheiro(valor ?? subtotal()), currency: "BRL",
    num_items: carrinho.reduce((s, l) => s + l.qtd, 0),
    content_type: "product",
    content_ids: carrinho.map(l => l.id),
    contents: carrinho.map(l => ({ id: l.id, quantity: l.qtd, item_price: dinheiro(l.unit) })),
  });
  const pxPendente = () => { try { return JSON.parse(localStorage.getItem(PX_PEND) || "null"); } catch (e) { return null; } };
  let pxJaViu = sessionStorage.getItem(PX_VIU) === "1";
  function pxViu(p) {
    if (pxJaViu) return;
    pxJaViu = true; sessionStorage.setItem(PX_VIU, "1");
    pixel("ViewContent", p
      ? { content_type: "product", content_ids: [p._id], content_name: p.nome.trim(), content_category: p._cat, value: dinheiro(precoMinimo(p)), currency: "BRL" }
      : { content_name: "Cardápio", content_category: "Cardápio" });
  }
  // pôs no carrinho: o valor é o preço do item vezes a quantidade posta agora
  function pxAdicionou(l, qtd) {
    if (!l) return;
    const q = qtd || l.qtd || 1, unit = dinheiro(l.unit || 0);
    pixel("AddToCart", { value: dinheiro(unit * q), currency: "BRL", content_ids: [l.id], content_name: String(l.nome || "").trim(), content_type: "product",
      contents: [{ id: l.id, quantity: q, item_price: unit }], num_items: q }, "cart_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
  }
  // o painel guarda quem começou a finalizar (nome, WhatsApp e o que estava no carrinho) para a loja chamar depois
  let pxFichaGravada = Promise.resolve();   // a marca "pediu" só vai depois que a ficha chegou ao banco
  const pxFicha = (id, cli, valor) => { if (B && id) pxFichaGravada = Promise.resolve(B.checkout({ id, nome: cli.nome, tel: cli.tel, valor: dinheiro(valor), itens: carrinho.map(l => ({ qtd: l.qtd, nome: l.nome.trim() })) })).catch(() => {}); };
  // quem já deixou nome e WhatsApp neste aparelho: o carrinho fica guardado desde o "Adicionar", para a loja poder chamar
  const PX_CART = CHAVE + "_carrinho_id";
  const novoIdCarrinho = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let esperaFicha;
  function fichaDoCarrinho() {
    clearTimeout(esperaFicha);
    esperaFicha = setTimeout(() => { try {
      const pend = pxPendente(), aberto = pend && !pend.avisou ? pend : null;
      const cli = (aberto && aberto.c) || JSON.parse(localStorage.getItem(CHAVE + "_cliente") || "null");
      if (!cli || !cli.tel || !cli.nome) return;
      let id = aberto ? aberto.id : sessionStorage.getItem(PX_CART);
      if (!id) { if (!carrinho.length) return; id = novoIdCarrinho(); sessionStorage.setItem(PX_CART, id); }
      pxFicha(id, cli, subtotal());
    } catch (e) {} }, 1500);
  }
  function pxIniciou(valor, cli) {
    if (!carrinho.length) return;
    if (sessionStorage.getItem(PX_INI)) { // já contou: só atualiza os dados
      const p = pxPendente();
      if (p) { pxFicha(p.id, cli, valor); p.c = { nome: cli.nome, tel: cli.tel }; localStorage.setItem(PX_PEND, JSON.stringify(p)); }
      return;
    }
    sessionStorage.setItem(PX_INI, "1");
    const d = pxCarrinho(valor), id = sessionStorage.getItem(PX_CART) || novoIdCarrinho();
    const guarda = { fbc: pxFbc(), fbp: pxCookie("_fbp") };   // fbc e fbp ficam com a finalização até a compra
    localStorage.setItem(PX_PEND, JSON.stringify(Object.assign({ t: Date.now(), d, avisou: false, id, c: { nome: cli.nome, tel: cli.tel }, px: guarda }, pxForma ? { f: pxForma } : {})));
    pxFicha(id, cli, valor);
    pixel("InitiateCheckout", d, "checkout_" + id, cli, guarda);
  }
  // escolheu como vai pagar: avisa a Meta (cada forma 1 vez por pedido) e guarda a forma para o abandono e a compra
  function pxPagamento(forma, valor, cli) {
    if (!carrinho.length || !forma) return;
    pxForma = forma;
    const p = pxPendente(); if (p && !p.avisou && p.f !== forma) { p.f = forma; localStorage.setItem(PX_PEND, JSON.stringify(p)); }
    let ja = []; try { ja = JSON.parse(sessionStorage.getItem(PX_PAG) || "[]"); } catch (e) {}
    if (ja.includes(forma)) return;
    sessionStorage.setItem(PX_PAG, JSON.stringify(ja.concat(forma)));
    const fp = String(forma).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    pixel("AddPaymentInfo", { ...pxCarrinho(valor), forma_pagamento: forma }, "payment_" + (p && p.id ? p.id : Date.now().toString(36)) + "_" + fp, cli && cli.tel ? cli : null, p && p.px);
  }
  const comForma = (d, f) => f ? { ...d, forma_pagamento: f } : d;
  function pxAbandonou() {
    const p = pxPendente();
    if (!p || p.avisou) return;
    p.avisou = true; localStorage.setItem(PX_PEND, JSON.stringify(p));
    if (B && p.id) B.marcarCheckout(p.id, { saiu: new Date().toISOString() });
    pixel("CarrinhoAbandonado", comForma(carrinho.length ? pxCarrinho() : p.d, p.f), null, p.c);
  }
  // compra: 1 vez só por pedido; o ID é o do pedido ("order_<nº>_<código>") no navegador e na API de Conversões
  function pxComprou(numero, total, cli, forma, ref) {
    const p = pxPendente(), id = "order_" + numero + "_" + String(ref || "").slice(0, 6);
    if (B && p && p.id) pxFichaGravada.then(() => B.marcarCheckout(p.id, { pedido: numero }));
    if (!pxJaFeito(id)) { pxMarcar(id); pixel("Purchase", comForma({ ...pxCarrinho(total), order_id: String(numero) }, forma), id, cli, p && p.px); }
    localStorage.removeItem(PX_PEND); sessionStorage.removeItem(PX_INI); sessionStorage.removeItem(PX_PAG); sessionStorage.removeItem(PX_CART); pxForma = ""; // o próximo pedido conta de novo
  }
  if (PIXELS.length) {
    !function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = "2.0"; n.queue = [];
      t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    }(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
    // cliente que já comprou neste aparelho: o pixel começa com os dados dele (normalizados; a biblioteca faz o SHA-256).
    // Visitante novo: começa vazio, para receber os dados quando preencher nome e WhatsApp.
    let salvoN = null; try { const salvo = JSON.parse(localStorage.getItem(CHAVE + "_cliente") || "null"); salvoN = salvo && salvo.tel ? pxNormal(salvo) : null; } catch (e) {}
    if (salvoN) pxNoPixel = JSON.stringify(salvoN);
    // autoConfig desligado: a Meta não "adivinha" eventos pelos cliques nos botões (podia contar uma compra a mais)
    PIXELS.forEach(id => { window.fbq("set", "autoConfig", false, id); window.fbq("init", id, salvoN || {}); });
  }
  // cliente que já comprou neste aparelho: os hashes dele vão também para a API de Conversões
  try { const salvo = JSON.parse(localStorage.getItem(CHAVE + "_cliente") || "null"); if (salvo && salvo.tel) pxPreparar(salvo); } catch (e) {}
  { // estes valem sempre: sem número de pixel, os eventos são contados só no painel
    pixel("PageView");
    // a visita anterior acabou sem dar tempo de avisar o abandono (aba travada, celular desligou): avisa agora
    const pend = pxPendente();
    if (pend && Date.now() - pend.t > 7 * 864e5) localStorage.removeItem(PX_PEND); else pxAbandonou();
    // saiu do site (fechou, trocou de aba ou de aplicativo) com a finalização iniciada
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") pxAbandonou(); });
    window.addEventListener("pagehide", pxAbandonou);
    // 30 segundos com o site na frente e pelo menos uma rolagem da página
    if (!pxJaViu) {
      let seg = 0, rolou = false;
      const y0 = window.scrollY;
      window.addEventListener("scroll", () => { if (Math.abs(window.scrollY - y0) > 40) rolou = true; }, { passive: true });
      const rel = setInterval(() => {
        if (pxJaViu) return clearInterval(rel);
        if (document.visibilityState === "visible") seg++;
        if (seg >= 30 && rolou) { clearInterval(rel); pxViu(); }
      }, 1000);
    }
  }

  // ---------- pilha de telas (botão voltar do celular fecha a de cima) ----------
  const pilha = [];
  // página recarregada com uma tela aberta: o navegador guarda a marca antiga; sem limpar, o "voltar" não fecharia mais nada
  if (history.state && history.state.n) history.replaceState(null, "");
  function abrir(html, tipo = "folha") {
    const el = document.createElement("div");
    if (tipo === "folha") { el.className = "folha"; el.innerHTML = html; }
    else { el.className = "veu"; el.innerHTML = `<div class="modal">${html}</div>`; el.addEventListener("click", e => { if (e.target === el) voltar(); }); }
    $("#camadas").appendChild(el); pilha.push(el);
    document.body.style.overflow = "hidden";
    history.pushState({ n: pilha.length }, "");
    return el;
  }
  let depois = null;
  function fecharTopo(e) {
    const alvo = (e && e.state && e.state.n) || 0;
    while (pilha.length > alvo) pilha.pop().remove();
    if (!pilha.length) document.body.style.overflow = "";
    const top = pilha[pilha.length - 1]; if (top && top._render) top._render();
    if (depois) { const f = depois; depois = null; f(); }
  }
  const voltar = (cb) => { if (typeof cb === "function") depois = cb; history.back(); };
  window.addEventListener("popstate", fecharTopo);
  // computador: as telas abrem na lateral; clicar no fundo escuro fecha a de cima
  $("#camadas").addEventListener("click", e => { if (e.target.id === "camadas" && pilha.length) voltar(); });
  function fecharTudo(cb) { const n = pilha.length; if (typeof cb === "function") depois = cb; if (n) history.go(-n); else if (depois) { const f = depois; depois = null; f(); } }
  function toast(t) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2600); }
  const svgVoltar = `<svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>`;
  const barra = (titulo, extra = "") => `<div class="barra"><button class="ic" data-x="voltar" aria-label="Voltar">${svgVoltar}</button><h2>${esc(titulo)}</h2>${extra}</div>`;
  // calda de chocolate escorrendo embaixo dos blocos marrons
  const CALDA_D = "M0 0h390v10c-14 0-16 18-28 18s-12-14-26-14-10 20-26 20-14-22-30-22-12 12-26 12-12-16-28-16-12 22-28 22-14-18-28-18-10 10-24 10-16-14-30-14-12 18-26 18-14-12-28-12-10 8-24 8-14-14-26-14-10 10-22 10V0z";
  const CALDA = `<svg class="calda" viewBox="0 0 390 34" preserveAspectRatio="none" aria-hidden="true"><path d="${CALDA_D}"/></svg>`;
  // a mesma calda, mas pingando: gotas esticam nos pontos mais fundos da onda e caem (filtro "goo" deixa tudo grudento)
  // [posição %, onde começa (px), largura, comprimento, duração (s)]
  const PONTOS_CALDA = [[9.7, 12, 14, 20, 2.6], [23.1, 15, 16, 30, 3.2], [50.8, 19, 15, 24, 2.3], [65.1, 14, 12, 16, 3.6], [79.5, 22, 17, 34, 2.9], [92.8, 17, 13, 18, 3.4]];
  const caldaPingando = () => `<div class="calda-goo" aria-hidden="true"><svg viewBox="0 0 390 34" preserveAspectRatio="none"><path d="${CALDA_D}"/></svg>${PONTOS_CALDA.map(([x, t, w, h, d], k) => {
    const v = `--x:${x}%;--t:${t}px;--w:${w}px;--h:${h}px;--d:${d}s;--d2:${d * 2}s;--at:-${(k * 0.83 % d).toFixed(2)}s;--queda:${Math.round(46 - (t + h - w * 0.8))}px`;
    return `<i style="${v}"></i><b style="${v}"></b>`;
  }).join("")}</div>`;

  // ============ TELA INICIAL ============
  function montarHome() {
    document.title = L.nome + " — Cardápio";
    const logo = $("#logo"), h1 = $("#nome-loja");
    if (L.logo_topo) { h1.innerHTML = `<img src="${esc(L.logo_topo)}" alt="${esc(L.nome)}" class="logo-nome">`; logo.hidden = true; }
    else { h1.textContent = L.nome; if (L.logo) logo.style.backgroundImage = `url('${L.logo}')`; else logo.textContent = (L.nome || "?").trim()[0]; }
    if (L.logo) { const f = document.createElement("link"); f.rel = "icon"; f.href = L.logo; document.head.appendChild(f); }
    const st = statusLoja();
    montarPc(st);
    aplicarHorario();
    montarPromo();

    // abas
    const hojeC = combosHoje();
    $("#abas-trilho").innerHTML = (hojeC.length ? `<button data-cat="c"><span class="aba-nome">Combos de hoje</span></button>` : "") + C.map((c, i) => {
      return `<button data-cat="${i}"><span class="aba-nome">${esc(c.categoria)}</span></button>`;
    }).join("");

    // destaques
    const dest = (L.destaques || []).map(porNome).filter(Boolean);
    const destC = hojeC.filter(c => noSite(c, "destaque"));
    $("#bloco-destaques").hidden = !dest.length && !destC.length;
    const cardDestCombo = (c, copia) => { const v = precoCombo(c);
      return `<button class="dest dest-combo" data-combo="${esc(c.id)}" aria-label="${esc(nomeCombo(c))}" ${copia ? 'aria-hidden="true" tabindex="-1"' : ""}>
        <div class="dest-foto">${fotoPad(fotoCombo(c))}</div>
        <span class="dest-off">Combo</span>
        <span class="dest-mais" aria-hidden="true">+</span>
        <div class="dest-txt">
          <h3>${tituloCombo(c)}</h3>
          <div class="dest-preco">${v.apartir ? "<small>a partir de</small>" : ""}<b>${brl(v.por)}</b>${v.desc > 0 ? `<s>${brl(v.de)}</s>` : ""}</div>
        </div>
      </button>`;
    };
    const cardDest = (p, i, copia) => {
      const pct = p.preco_de ? Math.round((1 - p.preco / p.preco_de) * 100) : 0;
      const apartir = !p.preco && (p.adicionais || []).some(g => g.min > 0);
      return `<button class="dest" data-prod="${p._id}" aria-label="${esc(p.nome)}" ${copia ? 'aria-hidden="true" tabindex="-1"' : ""}>
        <div class="dest-foto">${fotoPad(p.foto)}</div>
        ${pct ? `<span class="dest-off">-${pct}%</span>` : `<span class="dest-num">${String(i + 1).padStart(2, "0")}</span>`}
        <span class="dest-mais" aria-hidden="true">+</span>
        <div class="dest-txt">
          <h3>${esc(p.nome.trim())}</h3>
          <div class="dest-preco">${apartir ? "<small>a partir de</small>" : ""}<b>${brl(precoMinimo(p))}</b>${p.preco_de ? `<s>${brl(p.preco_de)}</s>` : ""}</div>
        </div>
      </button>`;
    };
    // a lista vai duas vezes seguidas para o loop não ter emenda
    const fila = copia => destC.map(c => cardDestCombo(c, copia)).join("") + dest.map((p, i) => cardDest(p, i, copia)).join("");
    const nDest = destC.length + dest.length;
    $("#destaques").innerHTML = fila(false) + (nDest > 1 ? fila(true) : "");
    if (nDest > 1) loopDestaques($("#destaques"));

    // categorias
    const secaoCombos = hojeC.length ? `
      <section class="categoria" id="cat-c">
        <div class="cat-cab"><div class="goo" aria-hidden="true"><span class="barra-choc"></span>${gotejado(9)}</div><h2>Combos de hoje</h2><span class="qtd">valem só hoje</span></div>
        <div class="lista">${hojeC.map(cardCombo).join("")}</div>
      </section>` : "";
    $("#categorias").innerHTML = secaoCombos + C.map((c, i) => `
      <section class="categoria" id="cat-${i}">
        <div class="cat-cab"><div class="goo" aria-hidden="true"><span class="barra-choc"></span>${gotejado(i + 1)}</div><h2>${esc(c.categoria)}</h2><span class="qtd">${c.produtos.length} ${c.produtos.length === 1 ? "opção" : "opções"}</span></div>
        <div class="lista">${c.produtos.map(cardProduto).join("")}</div>
      </section>`).join("");
    $("#rodape").textContent = L.descricao || "";
    espiarRolagem();
  }
  // ---------- loja aberta ou fechada ----------
  // Fechada: o site fica em preto e branco e mais escuro (html.loja-fechada, estilo.css); só o aviso de quando abre
  // fica colorido. Confere de novo a cada 30 s e ao voltar para a aba: abriu ou fechou, tudo muda sozinho.
  let fechadaAntes = null;
  function aplicarHorario() {
    const st = statusLoja(), fechada = !st.aberto;
    document.documentElement.classList.toggle("loja-fechada", fechada);
    const sEl = $("#status-aberto"); if (sEl) { sEl.textContent = st.txt; sEl.className = st.aberto ? "aberto" : "fechado"; }
    const ps = $("#pc-status"); if (ps) { ps.textContent = st.txt; ps.className = "pc-status " + (st.aberto ? "aberto" : "fechado"); }
    const av = $("#fechado-aviso");
    if (av) {
      av.hidden = !fechada;
      av.innerHTML = fechada ? `<span class="fa-lua" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg></span>
        <div class="fa-txt"><span class="fa-olho">Loja fechada</span><b>${st.abre ? "Abre " + esc(st.abre) : "Fechada agora"}</b>
        <small>Dá para olhar o cardápio. Os pedidos voltam quando a loja abrir.</small></div>` : "";
    }
    if (fechadaAntes !== null && fechadaAntes !== fechada) pilha.forEach(x => { if (x._horario) x._horario(); });
    fechadaAntes = fechada;
  }
  setInterval(aplicarHorario, 30000);
  setTimeout(() => document.documentElement.classList.add("horario-vivo"), 1500);   // abre já do jeito certo; só a troca com a página aberta é suave
  document.addEventListener("visibilitychange", () => { if (!document.hidden) aplicarHorario(); });

  // ---------- computador: barra de cima e vitrine ao lado da promoção ----------
  function montarPc(st) {
    const marca = $("#pc-marca"), status = $("#pc-status"), vit = $("#pc-vitrine");
    if (marca) marca.innerHTML = L.logo_topo ? `<img src="${esc(L.logo_topo)}" alt="${esc(L.nome)}">` : `<b>${esc(L.nome)}</b>`;
    if (!vit) return;
    const ic = {
      moto: `<svg viewBox="0 0 24 24"><circle cx="6" cy="16.5" r="3"/><circle cx="18" cy="16.5" r="3"/><path d="M9 16.5h5l2-6h-4M13 6.5h3l2 4"/></svg>`,
      sacola: `<svg viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/></svg>`,
      moeda: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M14.5 9.5c-.5-1-1.4-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.2 0-2.1-.5-2.6-1.5M12 6.5V8M12 16v1.5"/></svg>`,
    };
    const inf = [];
    if (L.aceita_entrega !== false && L.tempo_entrega) inf.push(["moto", "Entrega", L.tempo_entrega]);
    if (L.aceita_retirada !== false && L.tempo_retirada) inf.push(["sacola", "Retirar na loja", L.tempo_retirada]);
    if (L.pedido_minimo) inf.push(["moeda", "Pedido mínimo", brl(L.pedido_minimo)]);
    vit.innerHTML = `<span class="pc-olho">Cardápio digital</span>
      <h2 class="pc-frase">${esc(L.descricao || L.nome)}</h2>
      <p class="pc-sub">Monte o seu pedido aqui e acompanhe cada etapa, da produção até chegar em você.</p>
      ${inf.length ? `<div class="pc-infos">${inf.map(([k, t, v]) => `<span class="pc-info">${ic[k]}<small>${t}</small><b>${esc(v)}</b></span>`).join("")}</div>` : ""}
      <div class="pc-acoes"><button class="btn-pedir" data-cat="${combosHoje().length ? "c" : "0"}">Ver o cardápio <svg viewBox="0 0 24 24"><path d="M12 5v13M6 13l6 6 6-6"/></svg></button><button class="pc-link" data-aba="acompanhar">Acompanhar meu pedido</button></div>`;
  }

  // ---------- retângulo de promoções (dados.js > promocoes) ----------
  let promos = [], promoAtual = 0, promoTimer;
  function montarPromo() {
    promos = (L.promocoes && L.promocoes.length ? L.promocoes : PRODUTOS.filter(p => p.preco_de).map(p => ({ produto: p.nome })))
      .map(x => ({ ...x, p: x.produto ? porNome(x.produto) : null })).filter(x => x.p || x.titulo);
    promos = combosHoje().filter(c => noSite(c, "banner")).map(c => ({ combo: c, p: null })).concat(promos);
    const box = $("#promo");
    if (!promos.length) { box.hidden = true; return; }
    const tr = $("#promo-trilho"), prog = $("#promo-pontos");
    tr.innerHTML = promos.map((x, i) => {
      if (x.combo) {
        const c = x.combo, v = precoCombo(c), foto = fotoCombo(c);
        return `<button class="slide" data-combo="${esc(c.id)}" aria-label="${esc(nomeCombo(c))}">
          ${foto ? `<span class="slide-borda" aria-hidden="true"></span><span class="slide-foto"><span class="fp" style="--f:url('${esc(foto)}')"><img src="${esc(foto)}" alt=""></span></span>` : ""}
          ${v.pct ? seloOferta(v.pct, "c" + i) : ""}
          <span class="slide-txt${foto ? "" : " cheio"}">
            <span class="eyebrow">Combo de hoje</span>
            <span class="nome nome-combo">${tituloCombo(c)}</span>
            ${v.desc > 0 ? `<span class="de">de ${brl(v.de)}</span>` : ""}
            ${precoGrande(v.por, v.apartir ? "a partir de" : (v.desc > 0 ? "por" : ""))}
            <span class="chamada">${esc(regraTexto(c))}</span>
          </span>
        </button>`;
      }
      const p = x.p, de = p && p.preco_de, por = p ? precoMinimo(p) : x.preco;
      const pct = de ? Math.round((1 - p.preco / p.preco_de) * 100) : 0;
      const nome = (x.titulo || p.nome).trim(), foto = x.foto || (p && p.foto);
      return `<button class="slide" ${p ? `data-prod="${p._id}"` : ""} aria-label="${esc(nome)}">
        ${foto ? `<span class="slide-borda" aria-hidden="true"></span><span class="slide-foto"><span class="fp" style="--f:url('${esc(foto)}')"><img src="${esc(foto)}" alt=""></span></span>` : ""}
        ${pct ? seloOferta(pct, i) : ""}
        <span class="slide-txt${foto ? "" : " cheio"}">
          <span class="eyebrow">${de ? "Promoção" : "Destaque da casa"}</span>
          <span class="nome">${esc(nome)}</span>
          ${de ? `<span class="de">de ${brl(de)}</span>` : ""}
          ${por ? precoGrande(por, de ? "por" : (p && !p.preco ? "a partir de" : "")) : ""}
          ${x.chamada ? `<span class="chamada">${esc(x.chamada)}</span>` : ""}
        </span>
      </button>`;
    }).join("");
    // barrinhas no topo (estilo stories): enchem em 4 s e passam para a próxima
    prog.hidden = promos.length < 2;
    prog.innerHTML = promos.map(() => "<i><b></b></i>").join("");
    const slides = [...tr.children], segs = [...prog.children];
    const marcar = i => {
      promoAtual = i;
      slides.forEach((s, k) => s.classList.toggle("ativo", k === i));
      segs.forEach((s, k) => { s.className = k < i ? "feito" : k === i ? "on" : ""; });
      const b = segs[i] && segs[i].firstChild;
      if (b) { b.style.animation = "none"; void b.offsetWidth; b.style.animation = ""; }
      $("[data-acao='pedir-promo']").hidden = !promos[i].p && !promos[i].combo;
    };
    tr.addEventListener("scroll", () => {
      const i = Math.round(tr.scrollLeft / tr.clientWidth);
      if (i !== promoAtual && promos[i]) marcar(i);
    }, { passive: true });
    prog.addEventListener("animationend", e => {
      if (e.target.parentNode !== segs[promoAtual]) return;
      tr.scrollTo({ left: ((promoAtual + 1) % promos.length) * tr.clientWidth, behavior: "smooth" });
    });
    tr.addEventListener("touchstart", () => box.classList.add("pausado"), { passive: true });
    tr.addEventListener("touchend", () => box.classList.remove("pausado"), { passive: true });
    marcar(0);
  }
  function compartilharPromoZap() {
    const x = promos[promoAtual]; if (!x) return;
    const p = x.p, link = location.href.split("#")[0];
    let t = `*${L.nome}* 🍫\n\n`;
    if (x.combo) t += `*${nomeCombo(x.combo)}* por ${brl(precoCombo(x.combo).por)}\n${vemNoCombo(x.combo)}\n${regraTexto(x.combo)}\n`;
    else if (p && p.preco_de) t += `*${p.nome.trim()}* de ~${brl(p.preco_de)}~ por *${brl(precoMinimo(p))}*\n`;
    else t += `*${(x.titulo || p.nome).trim()}*${p ? " — " + brl(precoMinimo(p)) : ""}\n`;
    if (x.chamada) t += x.chamada + "\n";
    t += `\nPeça aqui: ${link}`;
    window.open("https://wa.me/?text=" + encodeURIComponent(t), "_blank");
  }

  // gotas de chocolate penduradas na faixa da categoria (posições variam por categoria)
  function gotejado(seed) {
    let r = seed * 7919 % 233280;
    const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    const n = 8; let h = "";
    for (let i = 0; i < n; i++) {
      const x = 4 + i * (92 / (n - 1)) + (rnd() * 8 - 4);
      const w = 12 + rnd() * 12, len = (i % 3 === 1 ? 32 : 18) + rnd() * 12, d = 2.2 + rnd() * 1.4, at = -(rnd() * d * 2).toFixed(2);
      const v = `--x:${x.toFixed(1)}%;--w:${w.toFixed(1)}px;--h:${len.toFixed(0)}px;--d:${d.toFixed(2)}s;--d2:${(d * 2).toFixed(2)}s;--at:${at}s;--queda:${(54 - len).toFixed(0)}px`;
      h += `<i style="${v}"></i>`;
      h += `<b style="${v}"></b>`;
    }
    return h;
  }
  const cardProduto = p => {
    const pct = p.preco_de ? Math.round((1 - p.preco / p.preco_de) * 100) : 0;
    const apartir = !p.preco && (p.adicionais || []).some(g => g.min > 0 && g.opcoes.some(o => o.preco > 0));
    return `
    <button class="item ${p.foto ? "" : "sem-foto"} ${pct ? "em-promo" : ""}" data-prod="${p._id}">
      ${p.foto ? `<div class="foto">${fotoPad(p.foto)}${pct ? `<span class="item-off">-${pct}%</span>` : ""}</div>` : ""}
      <div class="item-txt">
        <h3>${esc(p.nome.trim())}</h3>
        ${p.descricao ? `<p>${esc(p.descricao)}</p>` : ""}
        <div class="item-rod">
          <div class="item-preco">${apartir ? "<small>a partir de</small>" : ""}<b>${brl(precoMinimo(p))}</b>${p.preco_de ? `<s>${brl(p.preco_de)}</s>` : ""}</div>
          <span class="item-mais" aria-hidden="true">+</span>
        </div>
      </div>
    </button>`;
  };

  const cardCombo = c => { const v = precoCombo(c), foto = fotoCombo(c);
    return `
    <button class="item item-combo ${foto ? "" : "sem-foto"}" data-combo="${esc(c.id)}">
      ${foto ? `<div class="foto">${fotoPad(foto)}${v.pct ? `<span class="item-off">-${v.pct}%</span>` : ""}</div>` : ""}
      <div class="item-txt">
        <h3>${tituloCombo(c)}</h3>
        <p>${esc(vemNoCombo(c))}</p>
        <span class="combo-regra">${esc(regraTexto(c))}</span>
        ${c.frase ? `<p>${esc(c.frase)}</p>` : ""}
        <div class="item-rod">
          <div class="item-preco">${v.apartir ? "<small>a partir de</small>" : ""}<b>${brl(v.por)}</b>${v.desc > 0 ? `<s>${brl(v.de)}</s>` : ""}</div>
          <span class="item-mais" aria-hidden="true">+</span>
        </div>
      </div>
    </button>`;
  };

  function espiarRolagem() {
    const abas = [...document.querySelectorAll("#abas-trilho button")];
    const obs = new IntersectionObserver(ents => {
      ents.forEach(e => {
        if (!e.isIntersecting) return;
        const i = e.target.id.split("-")[1];
        abas.forEach(a => a.classList.toggle("ativa", a.dataset.cat === i));
        const a = abas.find(x => x.dataset.cat === i); if (a) a.parentElement.scrollTo({ left: a.offsetLeft - 60, behavior: "smooth" });
      });
    }, { rootMargin: "-50px 0px -70% 0px" });
    document.querySelectorAll(".categoria").forEach(s => obs.observe(s));
  }
  function irCategoria(i) {
    const s = $("#cat-" + i); if (!s) return;
    // no computador a barra de cima e as categorias ficam presas no topo: desconta a altura das duas
    const topo = window.innerWidth >= 1024 ? (($("#pc-barra") || {}).offsetHeight || 0) + $("#abas").offsetHeight + 14 : 48;
    if ($("#home").hidden) trocarAba("home");
    window.scrollTo({ top: s.getBoundingClientRect().top + scrollY - topo, behavior: "smooth" });
  }

  // ============ PRODUTO ============
  // estado: sel["0"] = {opIndex: qtd}; subgrupo: sel["0.3.1"] (grupo 0 > opção 3 > subgrupo 1)
  function abrirProduto(p, editarIdx = null, noCombo = null) {
    const sel = {};
    let obs = "";
    if (noCombo && noCombo.linha) { Object.assign(sel, JSON.parse(JSON.stringify(noCombo.linha.sel))); obs = noCombo.linha.obs || ""; }
    // combo com tamanho: só aquele aparece, já marcado
    const tamFixo = noCombo && noCombo.tamanho ? grupoTam(p) : null;
    const opFixa = tamFixo ? tamFixo.g.opcoes.findIndex(o => tamanhoDe(o.nome) === noCombo.tamanho) : -1;
    if (opFixa >= 0) sel[tamFixo.i] = { [opFixa]: 1 };
    if (noCombo) { /* o preço aparece cheio aqui; o desconto é do combo */ }
    else if (editarIdx !== null) { Object.assign(sel, JSON.parse(JSON.stringify(carrinho[editarIdx].sel))); obs = carrinho[editarIdx].obs || ""; }
    else { pxViu(p); if (B && B.conferirTravados) B.conferirTravados().catch(() => {}); }   // travado enquanto a página estava aberta: o "Adicionar" avisa
    const temObrig = (p.adicionais || []).some(g => g.min > 0 && g.opcoes.some(o => o.preco > 0));
    const pctOff = p.preco_de ? Math.round((1 - p.preco / p.preco_de) * 100) : 0;
    const el = abrir(`
      <div class="corpo">
        <div class="prod-capa${p.foto ? "" : " sem-foto"}">${p.foto ? `<img class="capa-img" src="${esc(p.foto)}" alt="${esc(p.nome)}">` : ""}
          <button class="ic voltar" data-x="voltar" aria-label="Voltar">${svgVoltar}</button>
          <button class="ic partilha" data-x="partilhar" aria-label="Compartilhar"><svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/></svg></button>
        </div>
        <div class="prod-info">
          ${pctOff ? seloOferta(pctOff, "prod") : ""}
          <span class="eyebrow">${esc(p.preco_de ? "Promoção" : (p._cat || "").replace(/!+$/, ""))}</span>
          <h2>${esc(p.nome)}</h2>
          <div class="prod-preco">
            ${p.preco_de ? `<span class="de">de ${brl(p.preco_de)}</span>` : ""}
            ${precoGrande(precoMinimo(opFixa >= 0 ? comTamanho(p, noCombo.tamanho) : p), p.preco_de ? "por" : (!p.preco && temObrig && opFixa < 0 ? "a partir de" : ""))}
          </div>
          ${L.cashback_percentual ? `<div class="ganho-cb"><i>$</i><span>Você vai ganhar <b class="cb-val"></b> de cashback</span></div>` : ""}
          ${p.descricao ? `<p>${esc(p.descricao)}</p>` : ""}
          <svg class="calda" viewBox="0 0 390 34" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0h390v10c-14 0-16 18-28 18s-12-14-26-14-10 20-26 20-14-22-30-22-12 12-26 12-12-16-28-16-12 22-28 22-14-18-28-18-10 10-24 10-16-14-30-14-12 18-26 18-14-12-28-12-10 8-24 8-14-14-26-14-10 10-22 10V0z"/></svg>
        </div>
        ${(p.adicionais || []).length > 1 || contaOpcoes(p) > 8 ? `<div class="busca-op"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input placeholder="Pesquise pelo nome" data-x="filtro"></div>` : ""}
        <div class="grupos pad"></div>
        <div class="pad"><div class="campo"><label for="obs">Observações</label><textarea id="obs" placeholder="Ex.: tirar a granola, mandar separado...">${esc(obs)}</textarea></div></div>
      </div>
      <div class="rodape-fixo"><div class="falta-aviso" hidden></div><button class="btn-principal" data-x="avancar"><span>${noCombo ? "Usar no combo" : editarIdx !== null ? "Salvar alterações" : "Adicionar ao carrinho"}</span><span class="preco tot"></span></button></div>`);
    el.classList.add("prod");
    // a foto ocupa a largura toda; a altura segue o formato dela (entre 4:5 em pé e 5:4 deitada)
    const capaImg = $(".capa-img", el);
    if (capaImg) {
      const ajusta = () => { if (capaImg.naturalWidth) capaImg.parentNode.style.setProperty("--ar", Math.min(1.25, Math.max(.8, capaImg.naturalWidth / capaImg.naturalHeight))); };
      capaImg.complete ? ajusta() : capaImg.addEventListener("load", ajusta, { once: true });
    }
    const caixa = $(".grupos", el);

    function grupoAtivo(path) { // um subgrupo só conta se a opção-mãe estiver marcada
      const partes = path.split(".");
      for (let i = 1; i < partes.length; i += 2) {
        const gp = partes.slice(0, i).join("."), op = partes[i];
        if (!(sel[gp] && sel[gp][op] > 0)) return false;
      }
      return true;
    }
    function listarGrupos(grupos, base, out = []) {
      grupos.forEach((g, gi) => {
        const path = base ? base + "." + gi : String(gi);
        out.push({ g, path });
        g.opcoes.forEach((o, oi) => o.subgrupos && listarGrupos(o.subgrupos, path + "." + oi, out));
      });
      return out;
    }
    const TODOS = listarGrupos(p.adicionais || [], "");
    const qtdGrupo = path => Object.values(sel[path] || {}).reduce((s, x) => s + x, 0);

    function valorGrupo(g, path) {
      const s = sel[path] || {}, precos = [];
      let soma = 0;
      Object.entries(s).forEach(([oi, q]) => { if (q > 0) { soma += g.opcoes[oi].preco * q; precos.push(g.opcoes[oi].preco); } });
      if (!precos.length) return 0;
      if (g.modo_preco === "maior") return Math.max(...precos);
      if (g.modo_preco === "media") return precos.reduce((a, b) => a + b, 0) / precos.length;
      return soma - Object.entries(gratisDe(g, path)).reduce((t, [oi, n]) => t + (g.opcoes[oi].preco || 0) * n, 0);
    }
    // "grátis até N": das unidades escolhidas no grupo, as N de menor valor não são cobradas. Devolve {opção: quantas grátis}
    function gratisDe(g, path) {
      const livres = {}, n = gratisDoGrupo(g);
      if (!n) return livres;
      const unidades = [];
      Object.entries(sel[path] || {}).forEach(([oi, q]) => { for (let i = 0; i < q; i++) unidades.push(+oi); });
      unidades.sort((a, b) => (g.opcoes[a].preco || 0) - (g.opcoes[b].preco || 0) || a - b)
        .slice(0, n).forEach(oi => { livres[oi] = (livres[oi] || 0) + 1; });
      return livres;
    }
    function unitario() {
      return (p.preco || 0) + TODOS.filter(t => grupoAtivo(t.path)).reduce((s, t) => s + valorGrupo(t.g, t.path), 0);
    }
    function faltando() { return TODOS.filter(t => grupoAtivo(t.path) && qtdGrupo(t.path) < t.g.min); }

    function render() {
      caixa.innerHTML = renderGrupos(p.adicionais || [], "", false);
      atualizar();
    }
    function renderGrupos(grupos, base, sub) {
      return grupos.map((g, gi) => {
        const path = base ? base + "." + gi : String(gi);
        const q = qtdGrupo(path), ok = q >= g.min;
        const tipo = g.max === 1 ? "radio" : "multi";
        const desc = g.min > 0 ? (g.min === g.max ? `Escolha ${g.min} ${g.min > 1 ? "itens" : "item"}` : `Escolha de ${g.min} a ${g.max} itens`) : `Escolha até ${g.max} ${g.max > 1 ? "itens" : "item"}`;
        const tags = g.min > 0
          ? `<span class="tag ${ok ? "ok" : ""}">${ok ? "Selecionado" : "Obrigatório"}</span><span class="tag ${ok ? "cinza" : ""} num">${q}/${g.max}</span>`
          : (q ? `<span class="tag cinza num">${q}/${g.max}</span>` : "");
        // grátis até N: avisa no cabeçalho quantos saem de graça e quanto custa cada um depois
        const nGratis = gratisDoGrupo(g), livres = nGratis ? gratisDe(g, path) : {};
        const pagos = [...new Set(g.opcoes.map(o => o.preco || 0).filter(v => v > 0))];
        const avisoGratis = !nGratis || !pagos.length || nGratis >= g.max ? ""
          : `<small class="g-gratis">${nGratis} grátis${pagos.length === 1 ? ` · depois ${brl(pagos[0])} cada` : ` (${nGratis > 1 ? "os" : "o"} de menor valor) · depois, o preço de cada um`}</small>`;
        return `<div class="grupo ${sub ? "sub" : ""}" data-g="${path}">
          <div class="grupo-cab"><div><h3>${esc(g.titulo)}</h3><small>${desc}</small>${avisoGratis}</div><div class="tags">${tags}</div><i class="g-prog"><b style="width:${Math.min(100, q / g.max * 100)}%"></b></i></div>
          ${g.opcoes.map((o, oi) => {
            if (opFixa >= 0 && path === String(tamFixo.i) && oi !== opFixa) return "";
            const qo = (sel[path] || {})[oi] || 0;
            const usaStepper = tipo === "multi" && o.max !== 1;
            const limOp = o.max === -1 || !o.max ? Infinity : o.max;
            const podeMais = q < g.max && qo < limOp;
            let preco = o.preco ? `<em>+ ${brl(o.preco)}</em>` : "";
            if (nGratis && o.preco) {
              const f = livres[oi] || 0, selo = `<em class="gratis">grátis</em>`; // f = unidades desta opção que saíram de graça
              if (!qo) { if (q < nGratis) preco = selo; }                           // ainda cabe nas grátis
              else if (f >= qo) preco = selo;
              else if (f) preco = `<em class="gratis">${f} grátis</em><em>+ ${qo - f > 1 ? (qo - f) + " × " : ""}${brl(o.preco)}</em>`;
            }
            const info = usaStepper ? "" : `<span>${preco}</span>`;
            const ctrl = usaStepper
              ? `<div class="stepper"><button data-menos="${oi}" ${qo ? "" : "disabled"} aria-label="Menos">−</button><span class="q num">${qo}</span><button data-mais="${oi}" ${podeMais ? "" : "disabled"} aria-label="Mais">+</button></div>`
              : `<span class="radio ${tipo === "multi" ? "check" : ""}"></span>`;
            const subs = qo && o.subgrupos ? renderGrupos(o.subgrupos, path + "." + oi, true) : "";
            return `<div class="opcao ${qo && !usaStepper ? "marcado" : ""}" ${usaStepper ? "" : `data-toca="${oi}" role="button" tabindex="0"`} data-nome="${esc(o.nome.toLowerCase())}">
                ${o.foto ? `<div class="ft">${fotoPad(o.foto)}</div>` : ""}
                <div class="ot"><b>${esc(o.nome)}</b>${o.descricao ? `<span>${esc(o.descricao)}</span><br>` : ""}${usaStepper ? `<span>${preco}</span>` : info}</div>
                ${ctrl}
              </div>${subs}`;
          }).join("")}
        </div>`;
      }).join("");
    }
    function atualizar() {
      const u = unitario(), btn = $(".btn-principal", el), f = faltando(), fechada = !noCombo && editarIdx === null && lojaFechada();
      $(".tot", el).textContent = u > 0 ? brl(u) : "";
      btn.classList.toggle("falta", f.length > 0 && !fechada);
      // loja fechada: o botão diz quando ela abre (e não põe no carrinho)
      btn.classList.toggle("fechado", fechada);
      $("span", btn).textContent = fechada ? botaoFechada() : noCombo ? "Usar no combo" : editarIdx !== null ? "Salvar alterações" : "Adicionar ao carrinho";
      // o botão sempre diz "Adicionar ao carrinho"; se falta escolha obrigatória, avisa logo acima dele
      const av = $(".falta-aviso", el);
      av.hidden = fechada || !f.length;
      if (f.length) {
        const nome = f[0].g.titulo.replace(/[:\s]+$/, ""), q = qtdGrupo(f[0].path);
        av.innerHTML = `Falta: <b>${esc(/^(escolh|selecion|monte|adicione)/i.test(nome) ? nome : "Escolha " + nome.toLowerCase())}</b>${q ? ` <small>(${q} de no mínimo ${f[0].g.min})</small>` : ""}`;
      }
      const cb = $(".cb-val", el); if (cb) cb.textContent = brl(u * L.cashback_percentual / 100);
    }
    function mexer(gEl, oi, delta, toque) {
      const path = gEl.dataset.g;
      if (opFixa >= 0 && path === String(tamFixo.i)) return;
      const g = TODOS.find(t => t.path === path).g;
      sel[path] = sel[path] || {};
      const s = sel[path], q = qtdGrupo(path), atual = s[oi] || 0;
      if (toque) {
        if (g.max === 1) { const marcado = atual > 0; sel[path] = {}; if (!marcado) sel[path][oi] = 1; }
        else if (atual) delete s[oi];
        else if (q < g.max) s[oi] = 1;
        else { toast(`Máximo de ${g.max} itens neste grupo`); return; }
      } else {
        const o = g.opcoes[oi], lim = o.max === -1 || !o.max ? Infinity : o.max;
        const n = atual + delta;
        if (n < 0 || (delta > 0 && (q >= g.max || n > lim))) return;
        if (n === 0) delete s[oi]; else s[oi] = n;
      }
      // limpa subgrupos de opções desmarcadas
      Object.keys(sel).forEach(k => { if (k !== path && k.startsWith(path + ".") && !grupoAtivo(k)) delete sel[k]; });
      const y = $(".corpo", el).scrollTop;
      render();
      $(".corpo", el).scrollTop = y;
      // rola até o próximo grupo obrigatório quando um de escolha única fecha
      if (toque && g.max === 1 && sel[path][oi]) {
        const prox = faltando()[0];
        if (prox) setTimeout(() => $(`[data-g="${prox.path}"]`, el)?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
      }
    }
    el.addEventListener("click", e => {
      const t = e.target.closest("[data-toca],[data-mais],[data-menos],[data-x]");
      if (!t) return;
      const gEl = t.closest(".grupo");
      if (t.dataset.toca !== undefined) mexer(gEl, +t.dataset.toca, 0, true);
      else if (t.dataset.mais !== undefined) mexer(gEl, +t.dataset.mais, 1);
      else if (t.dataset.menos !== undefined) mexer(gEl, +t.dataset.menos, -1);
      else if (t.dataset.x === "partilhar") compartilhar(p.nome);
      else if (t.dataset.x === "avancar") {
        if (!noCombo && editarIdx === null && lojaFechada()) { atualizar(); return toast(avisoFechada()); }
        const f = faltando();
        if (f.length) {
          const gf = $(`[data-g="${f[0].path}"]`, el);
          if (gf) { gf.scrollIntoView({ behavior: "smooth", block: "start" }); gf.classList.remove("pisca"); void gf.offsetWidth; gf.classList.add("pisca"); }
          const av = $(".falta-aviso", el); av.classList.remove("treme"); void av.offsetWidth; av.classList.add("treme");
          return;
        }
        if (editarIdx === null && travado(p)) return toast(p.nome.trim() + " acabou agora. Escolha outro produto.");
        const linha = { id: p._id, cat: p._cat, nome: p.nome, foto: p.foto, sel: JSON.parse(JSON.stringify(sel)), resumo: resumoSel(), obs: $("#obs", el).value.trim(), unit: unitario(), base: p.preco || 0, qtd: 1 };
        if (noCombo) {
          // o desconto do combo não vale sobre adicional opcional pago
          linha.semOpcional = linha.unit - TODOS.filter(t => grupoAtivo(t.path) && !(t.g.min > 0)).reduce((s, t) => s + valorGrupo(t.g, t.path), 0);
          noCombo.feito(linha); voltar(); return;
        }
        if (editarIdx !== null) { linha.qtd = carrinho[editarIdx].qtd; carrinho[editarIdx] = linha; salvar(); voltar(); return; }
        carrinho.push(linha); salvar(); pxAdicionou(linha);
        modalAdicionado(carrinho.length - 1);
      }
    });
    el.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.dataset.toca !== undefined) e.target.click(); });
    el.addEventListener("input", e => {
      if (e.target.dataset.x !== "filtro") return;
      const q = e.target.value.toLowerCase().trim();
      el.querySelectorAll(".opcao").forEach(o => o.style.display = !q || o.dataset.nome.includes(q) ? "" : "none");
    });
    function resumoSel() {
      return TODOS.filter(t => grupoAtivo(t.path) && qtdGrupo(t.path)).map(t => ({
        grupo: t.g.titulo,
        itens: Object.entries(sel[t.path]).filter(([, q]) => q > 0).map(([oi, q]) => `${q}x ${t.g.opcoes[oi].nome}`)
      }));
    }
    el._horario = atualizar;   // a loja abriu ou fechou com a tela aberta
    render();
  }
  const contaOpcoes = p => (p.adicionais || []).reduce((s, g) => s + g.opcoes.length, 0);

  function modalAdicionado(idx) {
    const l = carrinho[idx];
    const m = abrir(`
      <div class="sacola"><div class="${fotoDe(l) ? "com-foto" : ""}" ${bg(fotoDe(l))}></div></div>
      <h3>${esc(l.nome)} adicionado ao carrinho!</h3>
      <div class="linha-qtd"><b>Quantidade</b>
        <div class="stepper"><button data-q="-1" aria-label="Menos">−</button><span class="q num">${l.qtd}</span><button data-q="1" aria-label="Mais">+</button></div></div>
      <div class="btns"><button class="btn-principal btn-avancar centro" data-x="carrinho">Avançar para o carrinho</button>
      <button class="btn-texto" data-x="continuar">Continuar comprando</button></div>`, "modal");
    m.addEventListener("click", e => {
      const t = e.target.closest("[data-q],[data-x]"); if (!t) return;
      if (+t.dataset.q > 0 && lojaFechada()) return toast(avisoFechada());
      if (t.dataset.q) { const antes = l.qtd; l.qtd = Math.max(1, l.qtd + +t.dataset.q); if (l.qtd > antes) pxAdicionou(l, l.qtd - antes); $(".q", m).textContent = l.qtd; salvar(); }
      else if (t.dataset.x === "continuar") fecharTudo();
      else if (t.dataset.x === "carrinho") fecharTudo(abrirCarrinho);
    });
  }

  // ============ COMBO ============
  // itens iguais: escolhe uma vez e vale para todos. Milk shake: cada um pode ser de um sabor, com o mesmo tamanho.
  function abrirCombo(c, grupo = null) {
    if (!c) return toast("Esse combo não vale mais hoje.");
    const antigas = grupo ? carrinho.filter(l => l.combo && l.combo.g === grupo) : [];
    const fixos = new Map(), sabores = [];
    c.itens.forEach(i => {
      const p = achaProd(i.produto), g = (p.adicionais || []);
      if (ehShake(p.nome) && g.length === 1 && g[0].min > 0) { for (let k = 0; k < i.qtd; k++) sabores.push(p._id); return; }
      const f = fixos.get(p._id) || { p, qtd: 0, linha: null, tam: tamanhoCombo(c, i) };
      f.qtd += i.qtd; fixos.set(p._id, f);
    });
    const tamShake = c.itens.filter(i => ehShake(i.produto)).map(i => tamanhoCombo(c, i)).find(Boolean) || "";
    const SHAKES = PRODUTOS.filter(p => ehShake(p.nome) && !travado(p) && (p.adicionais || []).length === 1 && p.adicionais[0].min > 0 && temTamanho(p, tamShake));
    const TAMANHOS = tamShake ? [tamShake] : [...new Set(SHAKES.flatMap(p => p.adicionais[0].opcoes.map(o => tamanhoDe(o.nome))))];
    let tamanho = tamShake, n = 1;
    if (antigas.length) {
      n = antigas[0].combo.n;
      let s = 0;
      antigas.forEach(l => {
        if (fixos.has(l.id)) { fixos.get(l.id).linha = l.combo.escolha; return; }
        for (let k = 0; k < l.combo.un && s < sabores.length; k++) sabores[s++] = l.id;
        const r = l.resumo[0]; if (r && !tamShake) tamanho = tamanhoDe(r.itens[0].replace(/^\d+x /, ""));
      });
    }
    // sem nada para escolher: produto sem opções, ou só com o tamanho que o combo já trava
    const semEscolha = f => !(f.p.adicionais || []).length || (!!f.tam && f.p.adicionais.length === 1);
    function linhaPronta(f) {
      const t = f.tam && grupoTam(f.p);
      if (!t) return { sel: {}, resumo: [], obs: "", unit: f.p.preco || 0, semOpcional: f.p.preco || 0 };
      const oi = t.g.opcoes.findIndex(o => tamanhoDe(o.nome) === f.tam), unit = (f.p.preco || 0) + (t.g.opcoes[oi].preco || 0);
      return { sel: { [t.i]: { [oi]: 1 } }, resumo: [{ grupo: t.g.titulo, itens: ["1x " + t.g.opcoes[oi].nome] }], obs: "", unit, semOpcional: unit };
    }
    const linhaDe = f => f.linha || (semEscolha(f) ? linhaPronta(f) : null);
    const obrigatorio = f => (f.p.adicionais || []).some(g => g.min > 0);
    function shake(id) {
      const p = porId(id), g = p.adicionais[0], oi = g.opcoes.findIndex(o => tamanhoDe(o.nome) === tamanho);
      if (oi < 0) return null;
      const unit = (p.preco || 0) + (g.opcoes[oi].preco || 0);
      return { p, chave: "milk shake", sel: { 0: { [oi]: 1 } }, resumo: [{ grupo: g.titulo, itens: ["1x " + g.opcoes[oi].nome] }], obs: "", unit, base: unit };
    }
    // as unidades do combo com o que já foi escolhido; null enquanto falta escolha
    function unidades() {
      const un = [];
      for (const f of fixos.values()) {
        const l = linhaDe(f); if (!l) return null;
        for (let k = 0; k < f.qtd; k++) un.push({ p: f.p, chave: ehShake(f.p.nome) ? "milk shake" : liso(f.p.nome), sel: l.sel, resumo: l.resumo, obs: l.obs, unit: l.unit, base: l.semOpcional, escolha: f.linha });
      }
      for (const id of sabores) { const u = shake(id); if (!u) return null; un.push(u); }
      return un;
    }
    function conta() {
      const un = unidades();
      if (!un) return null;
      const d = descontos(c, un), de = centavos(un.reduce((s, u) => s + u.unit, 0)), desc = centavos(d.reduce((s, x) => s + x, 0));
      return { un, d, de, desc, por: centavos(de - desc) };
    }
    const el = abrir(`<div class="corpo"></div>
      <div class="rodape-fixo"><div class="falta-aviso" hidden></div><button class="btn-principal" data-x="avancar"><span></span><span class="preco tot"></span></button></div>`);
    el.classList.add("prod", "combo");
    const foto = fotoCombo(c);
    const resumoTexto = l => l.resumo.map(r => r.itens.map(x => x.replace(/^1x /, "")).join(", ")).join(" · ");
    function falta() {
      for (const f of fixos.values()) if (!linhaDe(f)) {
        if (obrigatorio(f)) return "Escolha as opções de " + liso(f.p.nome);
        f.linha = { sel: {}, resumo: [], obs: "", unit: f.p.preco || 0, semOpcional: f.p.preco || 0 };
      }
      if (sabores.length && !unidades()) return tamanho ? "Esse sabor não tem " + tamanho + ": troque o sabor" : "Escolha o tamanho do milk shake";
      return "";
    }
    function render() {
      const x = conta(), v = precoCombo(c);
      const y = $(".corpo", el).scrollTop;
      $(".corpo", el).innerHTML = `
        <div class="prod-capa${foto ? "" : " sem-foto"}">${foto ? `<img class="capa-img" src="${esc(foto)}" alt="">` : ""}
          <button class="ic voltar" data-x="voltar" aria-label="Voltar">${svgVoltar}</button></div>
        <div class="prod-info">
          ${v.pct ? seloOferta(v.pct, "combo") : ""}
          <span class="eyebrow">Combo de hoje</span>
          <h2>${tituloCombo(c)}</h2>
          <div class="prod-preco">${(x ? x.desc : v.desc) > 0 ? `<span class="de">de ${brl(x ? x.de : v.de)}</span>` : ""}
            ${precoGrande(x ? x.por : v.por, x ? "por" : (v.apartir ? "a partir de" : "por"))}</div>
          <p><b>${esc(regraTexto(c))}.</b> ${esc(c.frase || "")}</p>
          ${CALDA}
        </div>
        <div class="pad combo-passos">
          ${[...fixos.values()].map(f => {
            const l = linhaDe(f), tem = !semEscolha(f);
            return `<div class="combo-item">
              <span class="combo-ft">${fotoPad(f.p.foto)}</span>
              <div><b>${f.qtd}x ${esc(liso(f.p.nome))}${f.tam && !liso(f.p.nome).includes(f.tam) ? " · " + esc(f.tam) : ""}</b>
                ${l && resumoTexto(l) ? `<span>${esc(resumoTexto(l))}</span>` : ""}
                ${tem && f.qtd > 1 ? `<small>Você escolhe uma vez e vale para os ${f.qtd}.</small>` : ""}
                ${tem ? `<button class="combo-escolher${l ? " feito" : ""}" data-escolher="${f.p._id}">${l ? "Trocar escolhas" : obrigatorio(f) ? "Escolher agora" : "Adicionais (se quiser)"}</button>` : ""}
              </div></div>`; }).join("")}
          ${sabores.length ? `<div class="combo-shake">
            <h3>${sabores.length > 1 ? "Os milk shakes" : "O milk shake"}</h3>
            ${sabores.length > 1 ? "<small>Cada um pode ser de um sabor; o tamanho é o mesmo.</small>" : ""}
            <div class="seg">${TAMANHOS.map(tm => `<button type="button" data-tam="${esc(tm)}" class="${tm === tamanho ? "on" : ""}">${esc(tm)}</button>`).join("")}</div>
            ${sabores.map((id, k) => `<label><span>${sabores.length > 1 ? `${k + 1}º sabor` : "Sabor"}</span><select data-sabor="${k}">${SHAKES.map(p => `<option value="${p._id}"${p._id === id ? " selected" : ""}>${esc(liso(p.nome).replace(/^milk ?shake( de)?/i, "").trim() || liso(p.nome))}</option>`).join("")}</select></label>`).join("")}
          </div>` : ""}
          ${x && x.desc > 0 ? `<p class="combo-economia">Você economiza <b>${brl(x.desc * n)}</b></p>` : ""}
          <div class="linha-qtd"><b>Quantos combos</b><div class="stepper"><button data-n="-1" aria-label="Menos" ${n > 1 ? "" : "disabled"}>−</button><span class="q num">${n}</span><button data-n="1" aria-label="Mais">+</button></div></div>
        </div>`;
      $(".corpo", el).scrollTop = y;
      const fechada = !grupo && lojaFechada(), f = falta(), bt = $(".btn-principal", el), av = $(".falta-aviso", el);
      bt.classList.toggle("fechado", fechada);
      bt.classList.toggle("falta", !!f && !fechada);
      $("span", bt).textContent = fechada ? botaoFechada() : grupo ? "Salvar alterações" : "Adicionar ao carrinho";
      $(".tot", bt).textContent = x ? brl(x.por * n) : "";
      av.hidden = fechada || !f; av.textContent = f ? "Falta: " + f : "";
    }
    function guardar() {
      const x = conta(), g = grupo || Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const linhas = new Map();
      x.un.forEach((u, i) => {
        const k = JSON.stringify([u.p._id, u.resumo, u.obs, x.d[i]]);
        const l = linhas.get(k) || { u, d: x.d[i], un: 0 };
        l.un++; linhas.set(k, l);
      });
      const novas = [...linhas.values()].map(({ u, d, un }) => ({ id: u.p._id, cat: u.p._cat, nome: u.p.nome, foto: u.p.foto, sel: u.sel, resumo: u.resumo,
        obs: [u.obs, "combo: " + liso(c.nome)].filter(Boolean).join(" · "), unit: centavos(u.unit - d), cheio: u.unit, base: u.p.preco || 0, qtd: un * n,
        combo: { id: c.id, g, nome: nomeCombo(c), def: assinatura(c), un, n, linhas: linhas.size, escolha: u.escolha || null } }));
      if (grupo) {
        const onde = carrinho.findIndex(l => l.combo && l.combo.g === grupo);
        carrinho = carrinho.filter(l => !(l.combo && l.combo.g === grupo));
        carrinho.splice(onde < 0 ? carrinho.length : onde, 0, ...novas);
        salvar(); voltar(); return;
      }
      carrinho.push(...novas); salvar(); novas.forEach(l => pxAdicionou(l));
      const m = abrir(`<div class="sacola"><div class="${foto ? "com-foto" : ""}" ${bg(foto)}></div></div>
        <h3>${esc(nomeCombo(c))} no carrinho!</h3>
        <div class="btns"><button class="btn-principal btn-avancar centro" data-x="carrinho">Avançar para o carrinho</button>
        <button class="btn-texto" data-x="continuar">Continuar comprando</button></div>`, "modal");
      m.addEventListener("click", e => {
        const tg = e.target.closest("[data-x]"); if (!tg) return;
        if (tg.dataset.x === "continuar") fecharTudo(); else if (tg.dataset.x === "carrinho") fecharTudo(abrirCarrinho);
      });
    }
    el.addEventListener("click", e => {
      const tg = e.target.closest("[data-escolher],[data-tam],[data-n],[data-x=avancar]"); if (!tg) return;
      if (tg.dataset.escolher) { const f = fixos.get(tg.dataset.escolher); abrirProduto(f.p, null, { linha: f.linha, tamanho: f.tam, feito: l => { f.linha = l; } }); }
      else if (tg.dataset.tam !== undefined) { tamanho = tg.dataset.tam; render(); }
      else if (tg.dataset.n) { n = Math.max(1, Math.min(20, n + +tg.dataset.n)); render(); }
      else {
        if (!grupo && lojaFechada()) { render(); return toast(avisoFechada()); }
        const f = falta();
        if (f) { toast(f); const av = $(".falta-aviso", el); av.classList.remove("treme"); void av.offsetWidth; av.classList.add("treme"); return; }
        guardar();
      }
    });
    el.addEventListener("change", e => { if (e.target.dataset.sabor !== undefined) { sabores[+e.target.dataset.sabor] = e.target.value; render(); } });
    el._render = render; el._horario = render;
    render();
  }

  // ============ CARRINHO ============
  function abrirCarrinho() {
    const el = abrir(`<div class="corpo"></div>
      <div class="rodape-fixo"><button class="btn-principal btn-avancar" data-x="avancar"><span>Confirmar pedido</span><span class="preco tot"></span></button></div>`);
    el.classList.add("car");
    const svgLixo = '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
    const svgLapis = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/></svg>';
    const calda = CALDA;
    // "Escolha Seu Chocolate:" vira "Chocolate"; "Escolha o tamanho" vira "Tamanho"
    const rotulo = t => { const r = String(t).replace(/[:\s]+$/, "").replace(/^escolha\s+((o|a|os|as|seu|sua|seus|suas)\s+)?/i, ""); return r.charAt(0).toUpperCase() + r.slice(1); };
    let primeira = true;
    function render() {
      const caiu = conferirCombos(); if (caiu.length) toast(comboSaiu(caiu));
      const corpo = $(".corpo", el), sub = subtotal(), nItens = carrinho.reduce((a, l) => a + l.qtd, 0);
      const voltarBtn = `<button class="ic voltar" data-x="voltar" aria-label="Voltar">${svgVoltar}</button>`;
      if (!carrinho.length) {
        corpo.innerHTML = `<header class="car-topo vazio-topo">${voltarBtn}
            <span class="eyebrow">Seu pedido</span><h2>Seu carrinho está vazio</h2>
            <p>Escolha um fondue, um espeto ou um açaí no cardápio e ele aparece aqui.</p>
            <button class="btn-caramelo" data-x="mais">Ver cardápio</button>${calda}</header>`;
        $(".rodape-fixo", el).hidden = true; return;
      }
      $(".rodape-fixo", el).hidden = false;
      const falta = L.pedido_minimo ? Math.max(0, L.pedido_minimo - sub) : 0;
      const naoTem = PRODUTOS.filter(p => !(p.adicionais || []).length && !travado(p) && !carrinho.some(l => l.id === p._id)).slice(0, 6);
      corpo.innerHTML = `
        <header class="car-topo">${voltarBtn}
          <span class="eyebrow">Seu pedido · ${nItens} ${nItens === 1 ? "item" : "itens"}</span>
          <h2>Carrinho</h2>
          <div class="car-sub"><span>Subtotal</span>${precoGrande(sub)}</div>
          ${falta ? `<div class="car-min"><span>Faltam <b>${brl(falta)}</b> para o pedido mínimo</span><i><b style="width:${Math.min(100, sub / L.pedido_minimo * 100)}%"></b></i></div>` : ""}
          ${L.cashback_percentual ? `<div class="car-min"><span>Você vai ganhar <b>${brl(sub * L.cashback_percentual / 100)}</b> de cashback</span></div>` : ""}
          ${calda}
        </header>
        <section class="comanda${primeira ? " entra" : ""}" aria-label="Itens do pedido">
          ${carrinho.map((l, i) => l.combo ? (carrinho.findIndex(o => o.combo && o.combo.g === l.combo.g) === i ? itemCombo(l.combo, i, svgLapis, svgLixo, rotulo) : "") : `
          <article class="ci" style="--i:${i}">
            <div class="ci-foto">${fotoDe(l) ? `<img src="${esc(fotoDe(l))}" alt="" loading="lazy">` : ""}</div>
            <div class="ci-txt">
              <h3>${esc(l.nome.trim())}</h3>
              ${l.resumo.length ? `<ul>${l.resumo.map(r => `<li><span>${esc(rotulo(r.grupo))}</span>${esc(r.itens.map(x => x.replace(/^1x /, "")).join(", "))}</li>`).join("")}</ul>` : ""}
              ${l.obs ? `<p class="ci-obs">“${esc(l.obs)}”</p>` : ""}
              ${l.resumo.length ? `<button class="ci-edit" data-edit="${i}">${svgLapis}Editar escolhas</button>` : ""}
              <div class="ci-rodape">
                <div class="ci-preco"><b class="num">${brl(l.unit * l.qtd)}</b>${l.qtd > 1 ? `<small class="num">${l.qtd} × ${brl(l.unit)}</small>` : ""}</div>
                <div class="stepper"><button data-i="${i}" data-d="-1" aria-label="${l.qtd === 1 ? "Tirar do carrinho" : "Menos"}">${l.qtd === 1 ? svgLixo : "−"}</button><span class="q num">${l.qtd}</span><button data-i="${i}" data-d="1" data-mais aria-label="Mais">+</button></div>
              </div>
            </div>
          </article>`).join("")}
          <button class="ci-mais" data-x="mais"><span>+</span>Adicionar mais produtos</button>
          <div class="ci-conta">
            <div><span>Subtotal</span><b class="num">${brl(sub)}</b></div>
            <div><span>Taxa de entrega</span><em>no próximo passo</em></div>
          </div>
        </section>
        ${naoTem.length ? `<section class="combina">
          <span class="eyebrow">Peça também</span><h3>Pra acompanhar</h3>
          <div class="combina-trilho">${naoTem.map(p => `
            <button class="cb-card" data-rapido="${p._id}" aria-label="Adicionar ${esc(p.nome.trim())}">
              <div class="cb-foto">${fotoPad(p.foto)}</div>
              <span class="dest-mais" aria-hidden="true">+</span>
              <div class="cb-txt"><h4>${esc(p.nome.trim())}</h4><b class="num">${brl(precoMinimo(p))}</b></div>
            </button>`).join("")}</div>
        </section>` : ""}`;
      $(".tot", el).textContent = brl(sub);
      const bt = $("[data-x=avancar]", el), fechada = lojaFechada();
      bt.classList.toggle("fechado", fechada); bt.classList.toggle("btn-avancar", !fechada);
      $("span", bt).textContent = fechada ? botaoFechada() : "Confirmar pedido";
      primeira = false;
    }
    el.addEventListener("click", e => {
      const t = e.target.closest("[data-d],[data-x],[data-rapido],[data-edit],[data-gd],[data-combo-edit]"); if (!t) return;
      if (t.dataset.comboEdit) { const l = carrinho.find(x => x.combo && x.combo.g === t.dataset.comboEdit); return l && abrirCombo(comboPorId(l.combo.id), l.combo.g); }
      if (t.dataset.gd) {
        const passo = +t.dataset.gd, ls = carrinho.filter(l => l.combo && l.combo.g === t.dataset.g);
        if (passo > 0 && lojaFechada()) { render(); return toast(avisoFechada()); }
        ls.forEach(l => { l.combo.n += passo; l.qtd = l.combo.un * l.combo.n; if (passo > 0) pxAdicionou(l, l.combo.un); });
        carrinho = carrinho.filter(l => !l.combo || l.combo.n > 0); salvar(); return render();
      }
      if ((t.dataset.rapido || +t.dataset.d > 0) && lojaFechada()) { render(); return toast(avisoFechada()); }
      if (t.dataset.d) { const l = carrinho[+t.dataset.i]; l.qtd += +t.dataset.d; if (+t.dataset.d > 0) pxAdicionou(l, +t.dataset.d); if (l.qtd <= 0) carrinho.splice(+t.dataset.i, 1); salvar(); render(); }
      else if (t.dataset.rapido) { const p = porId(t.dataset.rapido); if (travado(p)) { render(); return toast(p.nome.trim() + " acabou agora."); } if (p.adicionais?.length) abrirProduto(p); else { const nl = { id: p._id, cat: p._cat, nome: p.nome, foto: p.foto, sel: {}, resumo: [], obs: "", unit: p.preco, base: p.preco || 0, qtd: 1 }; carrinho.push(nl); salvar(); pxAdicionou(nl); render(); toast(p.nome.trim() + " adicionado"); } }
      else if (t.dataset.edit) abrirProduto(porId(carrinho[+t.dataset.edit].id), +t.dataset.edit);
      else if (t.dataset.x === "mais") fecharTudo();
      else if (t.dataset.x === "avancar") {
        if (lojaFechada()) { render(); return toast(avisoFechada()); }
        if (L.pedido_minimo && subtotal() < L.pedido_minimo) return toast("Pedido mínimo de " + brl(L.pedido_minimo));
        if (L.pergunta_descartaveis) perguntarDescartaveis(); else abrirCheckout(false);
      }
    });
    el._render = render; el._horario = render;
    render();
    conferirTravados(f => { render(); if (f.length) toast(acabou(f)); });
  }

  function itemCombo(info, i, svgLapis, svgLixo, rotulo) {
    const ls = carrinho.filter(l => l.combo && l.combo.g === info.g);
    const por = ls.reduce((s, l) => s + l.unit * l.qtd, 0), de = ls.reduce((s, l) => s + l.cheio * l.qtd, 0);
    const foto = fotoDe(ls.find(l => l.unit < l.cheio) || ls[0]);
    return `
          <article class="ci ci-combo" style="--i:${i}">
            <div class="ci-foto">${foto ? `<img src="${esc(foto)}" alt="" loading="lazy">` : ""}</div>
            <div class="ci-txt">
              <h3>${esc(info.nome)}</h3>
              <ul>${ls.map(l => `<li><span>${l.qtd}x ${esc(liso(l.nome))}${l.unit <= 0 ? " · grátis" : ""}</span>${esc(l.resumo.map(r => r.itens.map(x => x.replace(/^1x /, "")).join(", ")).join(" · "))}</li>`).join("")}</ul>
              <button class="ci-edit" data-combo-edit="${info.g}">${svgLapis}Editar escolhas</button>
              <div class="ci-rodape">
                <div class="ci-preco"><b class="num">${brl(por)}</b>${de > por ? `<small class="num"><s>${brl(de)}</s></small>` : ""}</div>
                <div class="stepper"><button data-g="${info.g}" data-gd="-1" aria-label="${info.n === 1 ? "Tirar do carrinho" : "Menos"}">${info.n === 1 ? svgLixo : "−"}</button><span class="q num">${info.n}</span><button data-g="${info.g}" data-gd="1" data-mais aria-label="Mais">+</button></div>
              </div>
            </div>
          </article>`;
  }

  function perguntarDescartaveis() {
    const m = abrir(`<h3>Precisa de itens descartáveis?</h3><p>Itens como: canudos, talheres, guardanapos ou outros.</p>
      <div class="duplo"><button class="btn-borda" data-d="0">Não preciso</button><button class="btn-principal centro" data-d="1">Sim, por favor</button></div>
      <p style="font-size:12px;margin-top:12px">Sua resposta vale para todos os itens deste pedido</p>`, "modal");
    m.addEventListener("click", e => {
      const t = e.target.closest("[data-d]"); if (!t) return;
      const quer = t.dataset.d === "1";
      voltar(() => abrirCheckout(quer));
    });
  }

  // ============ FINALIZAR ============
  function abrirCheckout(descartaveis) {
    const salvo = JSON.parse(localStorage.getItem(CHAVE + "_cliente") || "{}");
    const tipos = [];
    if (L.aceita_entrega !== false) tipos.push(["entrega", "Entrega", L.tempo_entrega]);
    if (L.aceita_retirada !== false) tipos.push(["retirada", "Retirar", L.tempo_retirada]);
    const pags = L.pagamentos_na_entrega || ["Dinheiro", "Cartão", "Pix"], comPix = pixLigado();
    const st = { tipo: salvo.tipo && tipos.some(t => t[0] === salvo.tipo) ? salvo.tipo : tipos[0][0], pag: pags.includes(salvo.pag) || (comPix && salvo.pag === PIX_SITE) ? salvo.pag : "", bairro: salvo.bairro || "" };
    const el = abrir(`${barra("Finalizar pedido")}
      <div class="corpo"><div class="pad" style="padding-top:8px">
        <div class="campo"><span class="rot">Seus dados</span>
          <input id="c-nome" placeholder="Nome e sobrenome" autocomplete="name" value="${esc(salvo.nome || "")}">
          <input id="c-tel" style="margin-top:8px" placeholder="WhatsApp com DDD" inputmode="tel" autocomplete="tel" value="${esc(salvo.tel || "")}"></div>
        <div class="campo"><span class="rot">Como você quer receber?</span><div class="seg" id="tipos">${tipos.map(t => `<button data-tipo="${t[0]}">${t[1]}${t[2] ? `<small>${t[2]}</small>` : ""}</button>`).join("")}</div></div>
        <div class="campo" id="bloco-end"><span class="rot">Endereço de entrega</span>
          <select id="c-bairro"><option value="">Selecione o bairro</option>${(L.bairros || []).map((b, i) => `<option value="${i}">${esc(b.nome)} — ${b.taxa ? brl(b.taxa) : "Grátis"}</option>`).join("")}</select>
          <input id="c-rua" style="margin-top:8px" placeholder="Rua / Avenida" autocomplete="address-line1" value="${esc(salvo.rua || "")}">
          <div class="par"><input id="c-num" placeholder="Número" inputmode="numeric" value="${esc(salvo.num || "")}"><input id="c-comp" placeholder="Complemento" value="${esc(salvo.comp || "")}"></div>
          <input id="c-ref" style="margin-top:8px" placeholder="Ponto de referência" value="${esc(salvo.ref || "")}"></div>
        <div class="campo" id="bloco-ret" hidden><span class="rot">Retirar em</span><div class="dica" style="font-size:14px">${esc(L.endereco || "")}</div></div>
        <div class="campo"><span class="rot">Pagamento${comPix ? "" : ` <small style="font-weight:500;color:var(--txt2)">na entrega</small>`}</span><div id="pags">${comPix ? `<button class="pag-op agora" data-pag="${PIX_SITE}"><span class="radio"></span><span class="pag-txt">Pix agora<small>Paga pelo celular e o pedido já chega pago na loja</small></span><span class="pag-selo">na hora</span></button><span class="pag-sep">ou pague na entrega</span>` : ""}${pags.map(p => `<button class="pag-op" data-pag="${esc(p)}"><span class="radio"></span>${esc(p)}</button>`).join("")}</div>
          <div id="bloco-troco" hidden><span class="rot" style="margin-top:12px">Precisa de troco?</span><div class="seg"><button type="button" data-troco="nao">Não preciso</button><button type="button" data-troco="sim">Sim, preciso</button></div><input id="c-troco" style="margin-top:8px" placeholder="Troco para quanto? Ex.: 100" inputmode="decimal" hidden></div></div>
        <div class="resumo" id="resumo"></div>
        <div class="erro" id="erro"></div>
      </div></div>
      <div class="rodape-fixo"><button class="btn-principal btn-avancar" data-x="enviar"><span>Enviar pedido</span><span class="preco tot"></span></button></div>`);
    if (st.bairro !== "") $("#c-bairro", el).value = st.bairro;
    function taxa() { if (st.tipo !== "entrega") return 0; const b = (L.bairros || [])[$("#c-bairro", el).value]; return b ? b.taxa : 0; }
    function render() {
      el.querySelectorAll("[data-tipo]").forEach(b => b.classList.toggle("on", b.dataset.tipo === st.tipo));
      el.querySelectorAll("[data-pag]").forEach(b => b.classList.toggle("marcado", b.dataset.pag === st.pag));
      $("#bloco-end", el).hidden = st.tipo !== "entrega";
      $("#bloco-ret", el).hidden = st.tipo !== "retirada";
      $("#bloco-troco", el).hidden = !/dinheiro/i.test(st.pag);
      el.querySelectorAll("[data-troco]").forEach(b => b.classList.toggle("on", b.dataset.troco === st.troco));
      $("#c-troco", el).hidden = st.troco !== "sim";
      const sub = subtotal(), tx = taxa(), tot = sub + tx;
      $("#resumo", el).innerHTML = `<div><span>Subtotal</span><span class="num">${brl(sub)}</span></div>
        ${st.tipo === "entrega" ? `<div><span>Taxa de entrega</span><span class="num">${$("#c-bairro", el).value === "" ? "selecione o bairro" : tx ? brl(tx) : "Grátis"}</span></div>` : ""}
        ${L.cashback_percentual ? `<div><span>Cashback que você ganha</span><span class="num">${brl(sub * L.cashback_percentual / 100)}</span></div>` : ""}
        <div class="total"><span>Total</span><span class="num">${brl(tot)}</span></div>`;
      $(".tot", el).textContent = brl(tot);
    }
    // pixel: a finalização começa quando nome e WhatsApp estão preenchidos (cliente antigo já chega com os dois)
    const dadosOk = () => $("#c-nome", el).value.trim().length >= 2 && $("#c-tel", el).value.replace(/\D/g, "").length >= 10;
    const quem = () => ({ nome: $("#c-nome", el).value.trim(), tel: $("#c-tel", el).value.trim() });
    const checarInicio = () => { if (!dadosOk()) return; pxIniciou(subtotal() + taxa(), quem()); if (st.pag) pxPagamento(st.pag, subtotal() + taxa(), quem()); };
    let esperaInicio;
    el.addEventListener("input", e => { if (e.target.id === "c-nome" || e.target.id === "c-tel") { clearTimeout(esperaInicio); esperaInicio = setTimeout(checarInicio, 900); } });
    el.addEventListener("change", () => { render(); checarInicio(); });
    checarInicio();
    const tirouTravados = f => { if (!carrinho.length) { fecharTudo(() => toast(acabou(f))); return; } render(); $("#erro", el).textContent = acabou(f) + " Confira o total e envie de novo."; };
    conferirTravados(f => { if (f.length) tirouTravados(f); });
    // enquanto preenche, confere de novo de tempo em tempo (a finalização fechada para de conferir)
    const vigia = setInterval(() => { if (!el.isConnected) return clearInterval(vigia); conferirTravados(f => { if (f.length) tirouTravados(f); }); }, 20000);
    el.addEventListener("click", e => {
      const t = e.target.closest("[data-tipo],[data-pag],[data-troco],[data-x]"); if (!t) return;
      if (t.dataset.troco) { st.troco = t.dataset.troco; render(); if (st.troco === "sim") $("#c-troco", el).focus(); }
      else if (t.dataset.tipo) { st.tipo = t.dataset.tipo; render(); }
      else if (t.dataset.pag) { st.pag = t.dataset.pag; render(); pxPagamento(st.pag, subtotal() + taxa(), dadosOk() ? quem() : null); }
      else if (t.dataset.x === "enviar") enviar();
    });
    function enviar() {
      const v = id => $(id, el).value.trim(), erro = $("#erro", el);
      const d = { nome: v("#c-nome"), tel: v("#c-tel"), rua: v("#c-rua"), num: v("#c-num"), comp: v("#c-comp"), ref: v("#c-ref"), bairro: $("#c-bairro", el).value, tipo: st.tipo, pag: st.pag };
      const falta = [];
      if (d.nome.length < 2) falta.push("nome");
      if (d.tel.replace(/\D/g, "").length < 10) falta.push("WhatsApp com DDD");
      if (st.tipo === "entrega" && (d.bairro === "" || !d.rua || !d.num)) falta.push("bairro, rua e número");
      if (!st.pag) falta.push("forma de pagamento");
      // dinheiro: tem que responder se precisa de troco e, se precisa, para quanto
      const emDinheiro = /dinheiro/i.test(st.pag), pedeTroco = emDinheiro && st.troco === "sim";
      const trocoPara = pedeTroco ? Number(v("#c-troco").replace(/[^\d,.]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) || 0 : 0;
      if (emDinheiro && !st.troco) falta.push("se precisa de troco");
      if (pedeTroco && !trocoPara) falta.push("troco para quanto");
      if (falta.length) { erro.textContent = "Preencha: " + falta.join(", ") + "."; erro.scrollIntoView({ behavior: "smooth" }); return; }
      const fora = tirarTravados(); if (fora.length) return tirouTravados(fora);
      const caiu = conferirCombos(); if (caiu.length) { erro.textContent = comboSaiu(caiu); erro.scrollIntoView({ behavior: "smooth" }); return; }
      if (pedeTroco && trocoPara < subtotal() + taxa()) { erro.textContent = `O troco precisa ser para um valor maior que o total (${brl(subtotal() + taxa())}).`; erro.scrollIntoView({ behavior: "smooth" }); return; }
      if (lojaFechada()) { erro.textContent = avisoFechada(); return; }
      // dois toques seguidos no botão não viram dois pedidos (nem duas compras na Meta)
      if (Date.now() - enviadoEm < 4000) return;
      enviadoEm = Date.now();
      localStorage.setItem(CHAVE + "_cliente", JSON.stringify(d));
      const sub = subtotal(), tx = taxa(), tot = sub + tx, b = (L.bairros || [])[d.bairro];
      const troco = trocoPara > tot ? trocoPara.toFixed(2).replace(".", ",") : "";
      const linhas = [];
      const numero = String(Math.floor(10000 + Math.random() * 90000));
      linhas.push(`*Novo pedido nº ${numero} — ${L.nome}*`, "");
      carrinho.forEach(l => {
        linhas.push(`*${l.qtd}x ${l.nome.trim()}* — ${brl(l.unit * l.qtd)}`);
        l.resumo.forEach(r => linhas.push(`   ${r.grupo} ${r.itens.join(", ")}`));
        if (l.obs) linhas.push(`   _Obs.: ${l.obs}_`);
      });
      linhas.push("", `Subtotal: ${brl(sub)}`);
      if (st.tipo === "entrega") linhas.push(`Entrega (${b.nome}): ${tx ? brl(tx) : "Grátis"}`);
      linhas.push(`*Total: ${brl(tot)}*`, "");
      linhas.push(`Pagamento: ${d.pag}${troco ? ` (troco para R$ ${troco})` : emDinheiro ? " (não precisa de troco)" : ""}`);
      linhas.push(`Descartáveis: ${descartaveis ? "Sim" : "Não"}`, "");
      if (st.tipo === "entrega") linhas.push(`*Entrega*`, `${d.rua}, ${d.num}${d.comp ? " — " + d.comp : ""}`, `Bairro: ${b.nome}`, ...(d.ref ? ["Ref.: " + d.ref] : []));
      else linhas.push("*Vou retirar no local*");
      linhas.push("", `Cliente: ${d.nome}`, `WhatsApp: ${d.tel}`);
      // Pix na hora: o pedido vai para o banco com uma "ref" que só este aparelho conhece; é com ela que o site pega o código do Pix
      const pixAgora = d.pag === PIX_SITE && pixLigado(), texto = linhas.join("\n");
      const ref = Date.now().toString(36) + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
      const pedidos = JSON.parse(localStorage.getItem(CHAVE + "_pedidos") || "[]");
      pedidos.unshift(Object.assign({ numero, tel: d.tel, quando: new Date().toISOString(), itens: semFoto(carrinho), total: tot, tipo: st.tipo }, pixAgora ? { ref, pix: true, nome: d.nome, texto } : {}));
      localStorage.setItem(CHAVE + "_pedidos", JSON.stringify(pedidos.slice(0, 20)));
      pxIniciou(tot, d); pxPagamento(d.pag, tot, d);
      const pend = pxPendente(), pxDoPedido = { fbc: pxFbc() || (pend && pend.px && pend.px.fbc) || "", fbp: pxCookie("_fbp") || (pend && pend.px && pend.px.fbp) || "" };
      pxComprou(numero, tot, d, d.pag, ref);
      if (B) B.novoPedido({
        ref, numero, quando: new Date().toISOString(), nome: d.nome, tel: d.tel, tipo: st.tipo, pag: d.pag, troco, descartaveis: !!descartaveis,
        endereco: st.tipo === "entrega" ? { rua: d.rua, num: d.num, comp: d.comp, ref: d.ref, bairro: b.nome } : null,
        itens: carrinho.map(l => ({ id: l.id, cat: l.cat || (porId(l.id) || {})._cat || "", qtd: l.qtd, nome: l.nome.trim(), unit: l.unit, resumo: l.resumo, obs: l.obs })), subtotal: sub, taxa: tx, total: tot,
        px: pxDoPedido,
      }).catch(() => {});
      const feito = { numero, nome: d.nome, tipo: st.tipo, total: tot, itens: carrinho.map(l => ({ qtd: l.qtd, nome: l.nome })) };
      if (pixAgora) {   // o WhatsApp não abre agora: primeiro o cliente paga; a loja já recebeu o pedido pelo painel
        carrinho = []; salvar();
        return fecharTudo(() => { trocarAba("tela-pedidos"); abrirPix(Object.assign({ ref, texto }, feito)); });
      }
      window.open(`https://wa.me/${L.whatsapp}?text=${encodeURIComponent(texto)}`, "_blank");
      carrinho = []; salvar();
      fecharTudo(() => { trocarAba("tela-pedidos"); abrirObrigado(feito); });
    }
    render();
  }

  // ============ ACOMPANHAR PEDIDO ============
  // Por enquanto mostra um PEDIDO DE EXEMPLO (para ver o layout). Quando o banco de dados entrar,
  // só a função buscarPedidos muda: recebe o telefone e devolve os pedidos em aberto nesse formato:
  // { numero, tipo: "entrega"|"retirada"|"local", itens: [{ qtd, nome }], total, status, horas: { recebido, producao, motoboy, entregue, cancelado } }
  // Regra: pedido entregue continua aparecendo só por 2 horas depois da entrega.
  const ETAPAS = ["recebido", "producao", "motoboy", "entregue"];
  const NOMES_ETAPA = {
    entrega: ["Pedido recebido", "Em produção", "Saiu com o motoboy", "Entregue"],
    retirada: ["Pedido recebido", "Em produção", "Pronto para retirar", "Retirado"],
    local: ["Pedido recebido", "Em produção", "Pronto", "Servido"],
  };
  const ICONES = {
    recebido: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="m9 11 2 2 4-4"/></svg>',
    producao: '<svg viewBox="0 0 24 24"><path d="M4 12h16a8 8 0 0 1-16 0z"/><path d="M9 3.5c-1 1.4 1 2.6 0 4M13 3.5c-1 1.4 1 2.6 0 4"/></svg>',
    motoboy: '<svg viewBox="0 0 24 24"><path d="M2.5 6.5h6v5h-6z"/><circle cx="6" cy="17" r="2.4"/><circle cx="18.5" cy="17" r="2.4"/><path d="M5.5 11.5V14M8.4 17h7.7M16 17l-.6-3.4L13.6 7H11.5M14.6 10.5h3.4"/><path d="M7 14h7.6"/></svg>',
    pronto: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
    entregue: '<svg viewBox="0 0 24 24"><path d="M4 11 12 4l8 7v9H4z"/><path d="m9 15 2 2 4-4"/></svg>',
    cancelado: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="m9 9 6 6M15 9l-6 6"/></svg>',
  };
  const ICO_ZAP = '<svg viewBox="0 0 24 24"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/><path d="M9 9.5c.3 1.8 2.2 3.9 4.6 4.6l1.2-1.1 1.7.8-.4 1.4c-3.4.4-7.4-3.3-7.6-6.9l1.4-.5.8 1.7z" fill="currentColor" stroke="none"/></svg>';
  const soDigitos = t => { let d = String(t || "").replace(/\D/g, ""); if (d.length >= 12 && d.startsWith("55")) d = d.slice(2); return d; };
  const formatarTel = t => { const d = soDigitos(t); return d.length < 10 || d.length > 11 ? String(t || "").trim() : `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}`; };
  const hm = v => new Date(v).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const quando = v => { const d = new Date(v); return (d.toDateString() === new Date().toDateString() ? "hoje" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })) + " às " + hm(d); };

  const MODO_EXEMPLO = false; // os pedidos vêm da base; a etapa é mudada no painel (Produção)
  let exemplo = "producao";
  async function buscarPedidos(tel) { return B ? B.pedidosDoTelefone(tel) : []; }

  // motoboy da Charlun chamado, mas ainda não pegou o pedido: para o cliente, o pedido ainda não saiu
  const ESPERA_MOTO = ["AGENDADO", "PEDINDO", "PENDING", "ACCEPTED", "PICKUP_ONGOING", "ARRIVED_AT_MERCHANT"];
  const esperandoMoto = p => p.tipo === "entrega" && p.status === "motoboy" && !!p.moto && ESPERA_MOTO.includes(p.moto.status);
  function frasePedido(p) {
    if (p.status === "cancelado") return "Este pedido foi cancelado. Se tiver alguma dúvida, fale com a loja pelo WhatsApp.";
    if (esperandoMoto(p)) return p.moto.status === "ARRIVED_AT_MERCHANT" ? "Seu pedido está pronto e o motoboy já chegou na loja para buscar." : "Seu pedido está pronto. Assim que o motoboy pegar, aparece aqui “Saiu com o motoboy”.";
    return {
      recebido: "A loja recebeu seu pedido e já vai começar a preparar.",
      producao: "Seu pedido está sendo preparado agora.",
      motoboy: { entrega: "O motoboy já está a caminho do seu endereço.", retirada: "Já pode vir buscar no balcão da loja.", local: "Já está indo para a sua mesa." }[p.tipo],
      entregue: { entrega: "Chegou! Bom apetite.", retirada: "Retirado. Bom apetite!", local: "Servido. Bom apetite!" }[p.tipo],
    }[p.status];
  }
  function previsao(p) {
    const vale = p.tipo === "entrega" ? ["recebido", "producao", "motoboy"] : p.tipo === "retirada" ? ["recebido", "producao"] : [];
    if (!vale.includes(p.status) || !p.horas.recebido) return null;
    const f = (String((p.tipo === "retirada" ? L.tempo_retirada : L.tempo_entrega) || "").match(/\d+/g) || []).map(Number);
    if (!f.length) return null;
    const ini = new Date(p.horas.recebido).getTime(), pronto = p.tipo === "retirada";
    return f[1] ? { rot: pronto ? "Fica pronto entre" : "Chega entre", txt: `${hm(ini + f[0] * 6e4)} e ${hm(ini + f[1] * 6e4)}` }
      : { rot: pronto ? "Fica pronto perto de" : "Chega perto de", txt: hm(ini + f[0] * 6e4) };
  }
  function cartaoPedido(p, i) {
    const nomes = NOMES_ETAPA[p.tipo] || NOMES_ETAPA.entrega, cancel = p.status === "cancelado", fim = p.status === "entregue";
    const espera = esperandoMoto(p);
    // "Saiu com o motoboy": a hora em que o motoboy da Charlun pegou (sem Charlun, a hora em que a loja marcou)
    const horas = Object.assign({}, p.horas, p.moto && p.moto.pegou ? { motoboy: p.moto.pegou } : {}, espera ? { motoboy: null } : {});
    const atual = espera ? ETAPAS.indexOf("producao") : ETAPAS.indexOf(p.status), prev = previsao(p), n = p.itens.reduce((s, x) => s + x.qtd, 0);
    const icone = e => ICONES[e === "motoboy" && p.tipo !== "entrega" ? "pronto" : e];
    let etapas = ETAPAS.map((e, j) => {
      const h = horas[e], cls = cancel ? "feito" : j < atual || (fim && j === atual) ? "feito" + (j === atual ? " atual" : "") : j === atual ? "atual" : "";
      return (!cancel || h) ? `<li class="${cls}"><i>${icone(e)}</i><span>${nomes[j]}</span><time class="num">${h ? hm(h) : "--:--"}</time></li>` : "";
    }).join("");
    if (cancel) etapas += `<li class="cancel"><i>${ICONES.cancelado}</i><span>Cancelado</span><time class="num">${hm(p.horas.cancelado)}</time></li>`;
    const ate = (fim || cancel) ? new Date(p.horas[fim ? "entregue" : "cancelado"]).getTime() + 2 * 36e5 : 0;
    return `<article class="comanda aco-ped${fim ? " fim" : ""}${cancel ? " cancelado" : ""}" style="--i:${i}">
      <span class="eyebrow">Pedido nº ${esc(p.numero)} · ${quando(p.horas.recebido)}</span>
      <h3>${cancel ? "Pedido cancelado" : espera ? "Pronto, esperando o motoboy" : esc(nomes[atual])}</h3>
      <p class="aco-frase">${esc(frasePedido(p))}</p>
      ${prev ? `<div class="aco-prev"><span>${prev.rot}</span><b class="num">${prev.txt}</b></div>` : ""}
      <ol class="aco-linha">${etapas}</ol>
      ${ate ? `<p class="aco-nota">Este acompanhamento fica aqui até as ${hm(ate)}.</p>` : ""}
      <details class="aco-itens" data-n="${esc(p.numero)}"><summary><span>${n} ${n === 1 ? "item" : "itens"}<em>ver</em></span><b class="num">${brl(p.total)}</b></summary>
        <ul>${p.itens.map(x => `<li><b class="num">${x.qtd}x</b>${esc(x.nome)}</li>`).join("")}</ul></details>
    </article>`;
  }
  const zapLoja = `<a class="aco-zap" href="https://wa.me/${esc(L.whatsapp)}" target="_blank" rel="noopener">${ICO_ZAP}Falar com a loja</a>`;
  // antes da busca: as 4 etapas em miniatura, para o cliente saber o que vai ver
  const COMO = () => `<section class="aco-como"><span class="eyebrow">Como funciona</span>
    <ol>${ETAPAS.map((e, j) => `<li><i>${ICONES[e]}</i><span>${["Recebido", "Em produção", "Motoboy", "Entregue"][j]}</span></li>`).join("")}</ol>
    <p>Digite o número e veja cada etapa do seu pedido com o horário. Depois de entregue, ele continua aqui por 2 horas.</p></section>`;
  const ESQUELETO = `<section class="comanda aco-esq" aria-label="Buscando seu pedido"><i style="width:42%"></i><b style="width:68%"></b><i style="width:86%"></i>${"<u></u>".repeat(4)}</section>`;

  function abrirAcompanhar(telInicial) {
    const cli = JSON.parse(localStorage.getItem(CHAVE + "_cliente") || "{}");
    const tel0 = telInicial || localStorage.getItem(CHAVE + "_acomp_tel") || cli.tel || "";
    const el = abrir(`<div class="corpo">
        <header class="car-topo vazio-topo aco-topo">
          <button class="ic voltar" data-x="voltar" aria-label="Voltar">${svgVoltar}</button>
          <span class="eyebrow">Acompanhar pedido</span>
          <h2>Onde está meu pedido?</h2>
          <form class="aco-busca" novalidate>
            <label for="a-tel">WhatsApp que você usou no pedido</label>
            <div class="aco-campo"><input id="a-tel" type="tel" inputmode="tel" autocomplete="tel" placeholder="(00) 00000-0000" value="${esc(formatarTel(tel0))}"><button class="btn-caramelo" type="submit">Buscar</button></div>
            <small class="aco-msg" role="alert"></small>
          </form>
          ${CALDA}${caldaPingando()}
        </header>
        <div class="aco-res" aria-live="polite"></div>
      </div>`);
    el.classList.add("car", "aco");
    const inp = $("#a-tel", el), msg = $(".aco-msg", el), res = $(".aco-res", el);
    let timer = 0, vez = 0;
    // modo: "normal" (mostra carregando), "trocar" (sem carregando) ou "auto" (atualização silenciosa a cada 30 s)
    async function buscar(modo) {
      clearTimeout(timer);
      const d = soDigitos(inp.value), minha = ++vez;
      if (d.length < 10 || d.length > 11) { msg.innerHTML = 'Digite o WhatsApp com DDD, igual ao do pedido. Ex.: <span class="num">(69)&nbsp;99999‑0000</span>'; res.innerHTML = COMO(); inp.focus(); return; }
      msg.textContent = ""; inp.value = formatarTel(d);
      if (modo === "normal") res.innerHTML = ESQUELETO;
      const abertos = [...res.querySelectorAll("details[open]")].map(x => x.dataset.n);
      try {
        const lista = await buscarPedidos(d);
        if (!el.isConnected || minha !== vez) return;
        localStorage.setItem(CHAVE + "_acomp_tel", d);
        res.classList.toggle("quieto", modo === "auto");
        res.innerHTML = (MODO_EXEMPLO ? `<div class="aco-exemplo"><span>Exemplo de layout · ver como</span><div>${[["recebido", "Recebido"], ["producao", "Produzindo"], ["motoboy", "Motoboy"], ["entregue", "Entregue"], ["nenhum", "Sem pedido"]].map(([k, t]) => `<button data-exemplo="${k}" class="${exemplo === k ? "on" : ""}">${t}</button>`).join("")}</div></div>` : "")
          + (lista.length
            ? lista.map(cartaoPedido).join("") + `<p class="aco-atual">Atualizado às ${hm(Date.now())} · atualiza sozinho <button data-aco="atualizar">Atualizar agora</button></p>`
            : `<section class="comanda aco-vazio"><span class="eyebrow">Nada por aqui</span><h3>Nenhum pedido em aberto</h3>
                <p>Não achamos pedido recente para <b class="num">${esc(formatarTel(d))}</b>. Confira se é o mesmo número que você usou no pedido. Pedidos entregues ficam aqui por 2 horas.</p>
                <div class="aco-acoes">${zapLoja}</div></section>`);
        res.querySelectorAll("details").forEach(x => { if (abertos.includes(x.dataset.n)) x.open = true; });
      } catch {
        if (!el.isConnected || minha !== vez) return;
        if (modo !== "auto") res.innerHTML = `<section class="comanda aco-vazio"><span class="eyebrow">Sem conexão</span><h3>Não deu para buscar agora</h3>
          <p>Confira sua internet e tente de novo. Se preferir, pergunte direto para a loja.</p>
          <div class="aco-acoes"><button class="aco-sec" data-aco="atualizar">Tentar de novo</button>${zapLoja}</div></section>`;
      }
      timer = setTimeout(() => { if (el.isConnected) buscar("auto"); }, 30000);
    }
    $(".aco-busca", el).addEventListener("submit", e => { e.preventDefault(); buscar("normal"); });
    inp.addEventListener("input", () => { msg.textContent = ""; });
    res.addEventListener("click", e => {
      const t = e.target.closest("[data-aco],[data-exemplo]"); if (!t) return;
      if (t.dataset.exemplo) { exemplo = t.dataset.exemplo; buscar("trocar"); }
      else buscar("normal");
    });
    if (soDigitos(tel0).length >= 10) buscar("normal"); else { res.innerHTML = COMO(); setTimeout(() => inp.focus(), 80); }
  }

  // ============ PIX NA HORA (a loja liga no painel, em Financeiro → Asaas) ============
  // O site nunca fala com o Asaas: pede o código ao banco de dados e pergunta a ele se o pagamento já caiu.
  const PIX_SITE = "Pix pelo site";
  const pixLigado = () => !!(L.pix_site && B && B.modo === "banco");
  const marcarPedidoLocal = (numero, mud) => { try { const ps = JSON.parse(localStorage.getItem(CHAVE + "_pedidos") || "[]"), p = ps.find(x => x.numero === numero); if (p) { Object.assign(p, mud); localStorage.setItem(CHAVE + "_pedidos", JSON.stringify(ps)); } } catch (e) {} };
  function abrirPix(o) {
    const el = abrir(`<div class="corpo">
        <header class="car-topo vazio-topo pix-topo">
          <button class="ic voltar" data-x="voltar" aria-label="Fechar"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
          <span class="eyebrow">Pedido nº ${esc(o.numero)} · falta pagar</span>
          <h2>Pague com Pix</h2>
          <p>Copie o código, abra o aplicativo do seu banco e cole em “Pix copia e cola”.</p>
          ${CALDA}
        </header>
        <div class="pix-corpo" aria-live="polite"></div>
      </div>`);
    el.classList.add("car", "pix");
    const corpo = $(".pix-corpo", el), inicio = Date.now(), zapPedido = `https://wa.me/${esc(L.whatsapp)}?text=${encodeURIComponent(o.texto || `Pedido nº ${o.numero}`)}`;
    let timer = 0, visto = "", codigo = "", deNovo = false, semAchar = 0, fim = false, rapido = 0;
    const parado = (olho, titulo, texto, botoes) => `<section class="comanda aco-vazio"><span class="eyebrow">${olho}</span><h3>${titulo}</h3><p>${texto}</p><div class="aco-acoes">${botoes}</div></section>`;
    const combinar = `<a class="aco-zap" href="${zapPedido}" target="_blank" rel="noopener">${ICO_ZAP}Combinar pelo WhatsApp</a>`;
    function pinta(r) {
      const chave = r.estado + "|" + (r.payload || "") + "|" + (r.msg || "");
      if (r.estado === "sem_rede") { const n = $(".pix-espera", el); if (n) n.classList.add("fora"); return; }
      if (chave === visto) { const n = $(".pix-espera", el); if (n) n.classList.remove("fora"); return; }
      visto = chave; codigo = r.payload || "";
      if (r.estado === "criando" || r.estado === "nao_encontrado") corpo.innerHTML = `<section class="comanda pix-cartao" aria-label="Gerando o seu Pix"><span class="eyebrow">Gerando o seu Pix</span><div class="pix-esq"><i></i><b></b><u></u></div></section>`;
      else if (r.estado === "aguardando") corpo.innerHTML = `<section class="comanda pix-cartao">
          <div class="pix-valor"><span class="eyebrow">Valor do pedido</span><b class="num">${brl(r.valor || o.total)}</b></div>
          ${r.imagem ? `<img class="pix-qr" src="data:image/png;base64,${esc(r.imagem)}" alt="QR Code do Pix" width="188" height="188">` : ""}
          <button class="btn-caramelo pix-copiar" data-pix="copiar">Copiar código Pix</button>
          <code class="pix-cod">${esc(codigo)}</code>
          <p class="pix-espera"><i></i><span>Esperando o pagamento. Esta tela avisa sozinha quando ele cair.</span></p>
          <div class="aco-acoes"><button class="aco-sec" data-pix="conferir">Já paguei</button></div>
          <p class="aco-nota">${r.expira ? `O código vale até as ${hm(r.expira)}. ` : ""}O pedido entra em produção assim que o pagamento cair.</p>
        </section><div class="pix-ajuda">${combinar}</div>`;
      else if (r.estado === "pago") corpo.innerHTML = `<section class="comanda pix-cartao pago"><i class="pix-ok"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></i><span class="eyebrow">Pedido nº ${esc(o.numero)}</span><h3>Pagamento confirmado</h3><p>Recebemos o seu Pix. O pedido já está com a loja.</p></section>`;
      else if (r.estado === "vencido") corpo.innerHTML = parado("Código vencido", "O tempo do Pix acabou", `O código do pedido nº ${esc(o.numero)} não vale mais. Fale com a loja para combinar o pagamento.`, combinar);
      else if (r.estado === "cancelado") corpo.innerHTML = parado("Pedido cancelado", "Este pedido foi cancelado", "Não pague este Pix. Se tiver alguma dúvida, fale com a loja.", zapLoja);
      else corpo.innerHTML = parado("Pix indisponível", "Não deu para gerar o Pix agora", `Seu pedido nº ${esc(o.numero)} já está com a loja. Tente gerar o código de novo ou combine o pagamento pelo WhatsApp.`, `<button class="aco-sec" data-pix="denovo">Tentar de novo</button>${combinar}`);
    }
    async function ciclo() {
      clearTimeout(timer); if (!el.isConnected || fim) return;
      let r; try { r = await B.pix(o.ref, deNovo); deNovo = false; } catch (e) { r = { estado: "sem_rede" }; }
      if (!el.isConnected || fim) return;
      if (!r || !r.estado) r = { estado: "sem_rede" };
      if (r.estado === "nao_encontrado" && ++semAchar > 25) r = { estado: "erro" };   // o pedido não chegou ao banco
      pinta(r);
      if (r.estado === "pago") {
        fim = true; marcarPedidoLocal(o.numero, { pago: true });
        $(".pix-topo .eyebrow", el).textContent = `Pedido nº ${o.numero} · pago`; $(".pix-topo h2", el).textContent = "Pix recebido"; $(".pix-topo p", el).textContent = "Tudo certo com o seu pagamento.";
        return setTimeout(() => { if (el.isConnected) voltar(() => abrirObrigado(o, true)); }, 1800);
      }
      if (["erro", "indisponivel", "vencido", "cancelado"].includes(r.estado)) return;
      const idade = Date.now() - inicio;
      timer = setTimeout(ciclo, r.estado === "criando" || r.estado === "nao_encontrado" ? 900 : r.estado === "sem_rede" ? 3000 : Date.now() < rapido ? 1300 : idade < 3 * 6e4 ? 4000 : idade < 10 * 6e4 ? 8000 : 20000);
    }
    // voltou do aplicativo do banco: confere na hora, sem esperar a próxima rodada
    const aoVoltar = () => { if (!el.isConnected) return document.removeEventListener("visibilitychange", aoVoltar); if (document.visibilityState === "visible" && !fim) { rapido = Date.now() + 15000; ciclo(); } };
    document.addEventListener("visibilitychange", aoVoltar);
    marcarPedidoLocal(o.numero, { fechou: false });
    el.addEventListener("click", async e => {
      if (e.target.closest("[data-x='voltar']") && !fim) marcarPedidoLocal(o.numero, { fechou: true });
      const t = e.target.closest("[data-pix]"); if (!t) return;
      if (t.dataset.pix === "copiar") {
        try { await navigator.clipboard.writeText(codigo); }
        catch (x) { const r = document.createRange(); r.selectNodeContents($(".pix-cod", el)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); try { document.execCommand("copy"); } catch (y) {} }
        t.textContent = "Código copiado"; t.classList.add("feito"); toast("Código copiado. Agora cole no aplicativo do banco.");
        setTimeout(() => { if (t.isConnected) { t.textContent = "Copiar código Pix"; t.classList.remove("feito"); } }, 2600);
      } else if (t.dataset.pix === "conferir") { rapido = Date.now() + 15000; toast("Conferindo o pagamento…"); ciclo(); }
      else if (t.dataset.pix === "denovo") { deNovo = true; semAchar = 0; visto = ""; pinta({ estado: "criando" }); ciclo(); }
    });
    pinta({ estado: "criando" }); ciclo();
  }

  // ============ OBRIGADO (aparece logo depois de enviar o pedido) ============
  // Botão do WhatsApp em forma de chocolate mordido; a calda escorre dele até o fim da página e vira uma poça.
  function abrirObrigado(p, pago) {
    const primeiro = String(p.nome || "").trim().split(/\s+/)[0];
    const n = p.itens.reduce((s, l) => s + l.qtd, 0);
    const msg = ["*Quero acompanhar meu pedido*", "", `Pedido nº ${p.numero}`, `O que é: ${p.itens.map(l => `${l.qtd}x ${l.nome.trim()}`).join(", ")}`, `Nome: ${p.nome}`].join("\n");
    const tipo = { entrega: "Entrega", retirada: "Retirada no balcão", local: "Comer no local" }[p.tipo] || "";
    const longos = [[30, 22, 0.35, 3.6], [71, 18, 0.7, 4.3]];              // [posição %, largura, atraso, tempo do fluxo]
    const curtos = [[13, 15, 38, 2.6], [51, 17, 60, 3.1], [88, 14, 28, 2.4]]; // [posição %, largura, comprimento, tempo]
    const el = abrir(`<div class="corpo">
        <header class="car-topo vazio-topo obg-topo">
          <button class="ic voltar" data-x="voltar" aria-label="Fechar"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
          <span class="eyebrow">Pedido nº ${esc(p.numero)} · ${pago ? "pago" : "enviado"}</span>
          <h2>Obrigado pelo seu pedido${primeiro ? ", " + esc(primeiro) : ""}!</h2>
          <p>${pago ? "Pix confirmado. Seu pedido já está com a loja e entra em produção." : "Seu pedido já foi para a loja pelo WhatsApp. Agora é só esperar a confirmação."}</p>
          ${CALDA}
        </header>
        <div class="obg-resumo">
          <div><span>Seu pedido</span><b>${n} ${n === 1 ? "item" : "itens"}${tipo ? " · " + tipo : ""}</b></div>
          <div class="dir"><span>Total</span><b class="num">${brl(p.total)}</b></div>
        </div>
        <div class="obg-acao">
          <div class="obg-goo" aria-hidden="true"><span class="og-barra"></span>
            ${longos.map(([x, w, dl, f], k) => `<i class="og-colo" style="--x:${x}%;--w:${w}px;--dl:${dl}s"></i><i class="og-fio" style="--x:${x}%;--w:${w}px;--dl:${dl}s"></i>
              <i class="og-conta" style="--x:${x}%;--w:${w}px;--y:${k ? 58 : 41}%;--dc:${(dl + 1.3).toFixed(2)}s"></i><u class="og-bolha" style="--x:${x}%;--w:${w}px;--f:${f}s;--dl:${(dl + 2).toFixed(2)}s"></u>`).join("")}
            ${curtos.map(([x, w, h, d], k) => { const v = `--x:${x}%;--w:${w}px;--h:${h}px;--d:${d}s;--d2:${d * 2}s;--at:-${(k * 0.9).toFixed(1)}s`; return `<i class="og-gota" style="${v}"></i><b class="og-pingo" style="${v}"></b>`; }).join("")}
            <span class="og-lago">${[6, 22, 40, 58, 76, 94].map((x, k) => `<s style="--x:${x}%;--d:${(2.1 + k * 0.37).toFixed(2)}s;--at:-${(k * 0.6).toFixed(1)}s"></s>`).join("")}</span>
          </div>
          <a class="zap-mordido" href="https://wa.me/${esc(L.whatsapp)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">
            <span class="zm-recheio"></span><span class="zm-casca"></span>
            <span class="zm-ic">${ICO_ZAP}</span>
            <span class="zm-txt"><b>Acompanhar seu pedido</b><small>pelo WhatsApp da loja</small></span>
          </a>
          <button class="obg-voltar" data-obg="cardapio">Voltar ao cardápio</button>
        </div>
      </div>`);
    el.classList.add("car", "obg");
    el.addEventListener("click", e => { if (e.target.closest("[data-obg]")) voltar(() => trocarAba("home")); });
  }

  // ============ PERFIL DA LOJA ============
  function abrirPerfil() {
    const hoje = DIAS[new Date(Date.now() - 240 * 60000).getUTCDay()];
    abrir(`${barra("Perfil da loja")}<div class="corpo">
      <div class="perfil-topo"><div class="logo-p" ${bg(L.logo)}>${L.logo ? "" : esc(L.nome[0])}</div><b>${esc(L.nome)}</b></div>
      <div class="sec-txt">${L.pedido_minimo ? "Pedido mínimo " + brl(L.pedido_minimo) : "Sem pedido mínimo"}${L.tempo_entrega ? " • Entrega em " + esc(L.tempo_entrega) : ""}</div>
      <div class="sec-cinza">Horário de atendimento</div>
      <div class="sec-txt"><b style="color:var(--txt)">${statusLoja().txt}</b>
        ${DIAS.map(d => { const h = (L.horarios || []).find(x => x.dia === d); return `<div class="hor ${d === hoje ? "hoje" : ""}"><span>${d}</span><span class="num">${h && h.faixas.length ? h.faixas.map(f => f.join(" às ")).join(", ") : "Fechado"}</span></div>`; }).join("")}</div>
      <div class="sec-cinza">Formas de pagamento</div>
      <div class="sec-txt">${pixLigado() ? `<div class="hor"><span style="color:var(--txt);font-weight:600">Pix</span><span>Na hora, pelo site</span></div>` : ""}${(L.pagamentos_na_entrega || []).map(p => `<div class="hor"><span style="color:var(--txt);font-weight:600">${esc(p)}</span><span>Pagamento na entrega</span></div>`).join("")}</div>
      <div class="sec-cinza">Endereço</div>
      <div class="sec-txt">${esc(L.endereco || "")}</div>
      ${(L.bairros || []).length ? `<div class="sec-cinza">Bairros e taxas de entrega</div><div class="sec-txt">${L.bairros.map(b => `<div class="hor"><span>${esc(b.nome)}</span><span class="num">${b.taxa ? brl(b.taxa) : "Grátis"}</span></div>`).join("")}</div>` : ""}
    </div>`);
  }

  // ============ BUSCA ============
  function abrirBusca() {
    const el = abrir(`<div class="barra"><button class="ic" data-x="voltar" aria-label="Voltar">${svgVoltar}</button>
      <input id="q" placeholder="Buscar no cardápio" style="flex:1;border:0;background:none;font:inherit;font-size:16px;color:inherit;outline:0"></div>
      <div class="corpo"><div class="lista" id="res" style="margin-top:8px"></div></div>`);
    const q = $("#q", el), res = $("#res", el);
    const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    function f() {
      const t = norm(q.value.trim());
      const lst = t ? PRODUTOS.filter(p => norm(p.nome + " " + p.descricao + " " + p._cat).includes(t)) : [];
      res.innerHTML = t ? (lst.length ? lst.map(cardProduto).join("") : `<div class="vazio"><b>Nada encontrado</b>Tente outra palavra, como “açaí” ou “morango”.</div>`) : "";
    }
    q.addEventListener("input", f); setTimeout(() => q.focus(), 50);
  }

  // ============ PEDIDOS / PROMOS ============
  function renderPedidos() {
    const ps = JSON.parse(localStorage.getItem(CHAVE + "_pedidos") || "[]"), box = $("#lista-pedidos");
    if (!ps.length) { box.innerHTML = `<div class="vazio"><b>Você ainda não fez pedidos</b>Quando enviar um pedido, ele aparece aqui para você repetir com um toque.</div>`; return; }
    box.innerHTML = ps.map((p, i) => `<div class="card-pedido">
      <div class="cab"><span>${new Date(p.quando).toLocaleDateString("pt-BR")} às ${new Date(p.quando).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span><span>${{ entrega: "Entrega", retirada: "Retirada", local: "No local" }[p.tipo] || ""}</span></div>
      <h4>${esc(L.nome)}</h4><ul>${p.itens.map(l => `<li>${l.qtd}x ${esc(l.nome)}</li>`).join("")}</ul>
      <div class="rod"><b class="num">${brl(p.total)}${p.pix ? `<small class="ped-pix${p.pago ? " pago" : ""}">${p.pago ? "Pix pago" : "Pix"}</small>` : ""}</b><span class="rod-btns">${p.numero && Date.now() - new Date(p.quando) < 12 * 36e5 ? `<button class="btn-borda" style="padding:6px 14px" data-acompanhar="${i}">Acompanhar</button>` : ""}<button class="btn-borda" style="padding:6px 14px" data-repetir="${i}">Repetir pedido</button></span></div>
      ${p.pix && !p.pago && p.ref && pixLigado() && Date.now() - new Date(p.quando) < 2 * 36e5 ? `<button class="btn-caramelo pagar-pix" data-pagar="${i}">Pagar com Pix</button>` : ""}</div>`).join("");
  }
  function renderPromos() {
    const ps = PRODUTOS.filter(p => p.preco_de);
    $("#lista-promos").innerHTML = ps.length ? `<div class="lista">${ps.map(cardProduto).join("")}</div>` : `<div class="vazio"><b>Sem promoções no momento</b>Volte mais tarde para ver as ofertas do dia.</div>`;
  }
  function trocarAba(aba) {
    if (aba === "carrinho") return abrirCarrinho();
    if (aba === "acompanhar") return abrirAcompanhar();
    document.querySelectorAll(".nav-baixo button, .pc-menu button").forEach(b => b.classList.toggle("ativo", b.dataset.aba === aba));
    ["home", "tela-pedidos", "tela-promos"].forEach(id => $("#" + id).hidden = id !== aba);
    if (aba === "tela-pedidos") renderPedidos();
    if (aba === "tela-promos") renderPromos();
    window.scrollTo(0, 0);
  }

  function compartilhar(titulo) {
    const d = { title: L.nome, text: titulo ? `${titulo} — ${L.nome}` : L.nome, url: location.href };
    if (navigator.share) navigator.share(d).catch(() => {}); else { navigator.clipboard?.writeText(location.href); toast("Link copiado"); }
  }

  // ---------- cliques globais ----------
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-prod],[data-acao],[data-aba],[data-cat],[data-x='voltar'],[data-repetir],[data-acompanhar],[data-pagar],[data-combo]");
    if (!t) return;
    if (t.dataset.x === "voltar") return voltar();
    if (t.dataset.combo) return abrirCombo(comboPorId(t.dataset.combo));
    if (t.dataset.prod) {
      return abrirProduto(porId(t.dataset.prod));
    }
    if (t.dataset.aba) { if (t.closest(".nav-baixo")) pingoMenu(t, true); return trocarAba(t.dataset.aba); }
    if (t.dataset.cat !== undefined) return irCategoria(t.dataset.cat);
    if (t.dataset.repetir !== undefined) {
      if (lojaFechada()) return toast(avisoFechada());
      const p = JSON.parse(localStorage.getItem(CHAVE + "_pedidos"))[+t.dataset.repetir];
      const marca = "r" + Date.now().toString(36);
      p.itens.forEach(l => { const nl = JSON.parse(JSON.stringify(l)), pr = doCarrinho(nl); if (nl.combo) { if (!pr) return; nl.id = pr._id; nl.combo.g += marca; } if (pr) precoDeHoje(nl, pr); carrinho.push(nl); pxAdicionou(nl); }); salvar(); return abrirCarrinho();
    }
    if (t.dataset.pagar !== undefined) { const p = JSON.parse(localStorage.getItem(CHAVE + "_pedidos"))[+t.dataset.pagar]; return abrirPix({ ref: p.ref, texto: p.texto, numero: p.numero, nome: p.nome, tipo: p.tipo, total: p.total, itens: p.itens.map(l => ({ qtd: l.qtd, nome: l.nome })) }); }
    if (t.dataset.acompanhar !== undefined) return abrirAcompanhar(JSON.parse(localStorage.getItem(CHAVE + "_pedidos"))[+t.dataset.acompanhar].tel);
    const a = t.dataset.acao;
    if (a === "perfil") abrirPerfil();
    else if (a === "busca") abrirBusca();
    else if (a === "compartilhar") compartilhar();
    else if (a === "zap-promo") compartilharPromoZap();
    else if (a === "pedir-promo") { const x = promos[promoAtual]; if (x && x.combo) abrirCombo(x.combo); else if (x && x.p) abrirProduto(x.p); }
    else if (a === "tema") { const on = document.documentElement.classList.toggle("escuro"); localStorage.setItem(CHAVE + "_tema", on ? "escuro" : "claro"); }
    else if (a === "cashback-info") abrir(`<h3>${L.cashback_percentual}% de cashback</h3><p>A cada pedido você ganha ${L.cashback_percentual}% do valor dos produtos de volta para usar como desconto no próximo pedido.</p><div class="btns" style="margin-top:18px"><button class="btn-principal centro" data-x="voltar">Entendi</button></div>`, "modal");
    else if (a === "lista-categorias") {
      const m = abrir(`<h3>Categorias</h3><div class="lista-cat" style="margin-top:10px">${combosHoje().length ? `<button data-ir="c"><span>Combos de hoje</span><span style="color:var(--txt2)">${combosHoje().length}</span></button>` : ""}${C.map((c, i) => `<button data-ir="${i}"><span>${esc(c.categoria)}</span><span style="color:var(--txt2)">${c.produtos.length}</span></button>`).join("")}</div>`, "modal");
      m.addEventListener("click", e2 => { const b = e2.target.closest("[data-ir]"); if (b) voltar(() => irCategoria(b.dataset.ir)); });
    }
  });

  // ---------- pingo de chocolate caindo no menu de baixo ----------
  const botoesNav = [...document.querySelectorAll(".nav-baixo button")];
  function reiniciarClasse(el, cls, ms) {
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    clearTimeout(el["_t_" + cls]); el["_t_" + cls] = setTimeout(() => el.classList.remove(cls), ms);
  }
  function pingoMenu(btn, rapido) {
    if (!btn || btn._pingo) return;
    btn._pingo = true;
    const queda = rapido ? 340 : 640;
    const gota = document.createElement("i");
    gota.className = "pingo";
    gota.style.setProperty("--queda", queda + "ms");
    btn.appendChild(gota);
    setTimeout(() => {
      const i = botoesNav.indexOf(btn);
      reiniciarClasse(btn, "treme", 1050);
      botoesNav.forEach((b, j) => {
        const d = Math.abs(j - i);
        if (d === 1) reiniciarClasse(b, "treme-viz", 1050);
        else if (d === 2) reiniciarClasse(b, "treme-longe", 1050);
      });
      for (let k = 0; k < 4; k++) {
        const r = document.createElement("b");
        r.className = "respingo";
        r.style.setProperty("--dx", (k % 2 ? 1 : -1) * (7 + Math.random() * 15) + "px");
        r.style.setProperty("--dy", -(10 + Math.random() * 14) + "px");
        btn.appendChild(r);
        setTimeout(() => r.remove(), 700);
      }
    }, queda);
    setTimeout(() => { gota.remove(); btn._pingo = false; }, queda + 340);
  }
  (function chuvaDeChocolate() {
    setTimeout(() => {
      if (!document.hidden && !lojaFechada()) pingoMenu(botoesNav[Math.floor(Math.random() * botoesNav.length)]);   // loja fechada: sem gotas
      chuvaDeChocolate();
    }, 4000 + Math.random() * 4000);
  })();
  setTimeout(() => pingoMenu(botoesNav[0]), 1200);

  montarHome(); badge();
  // O cliente foi ao aplicativo do banco pagar o Pix e, na volta, o celular recarregou o site: a tela do Pix reabre sozinha.
  setTimeout(() => {
    if (!pixLigado() || pilha.length) return;
    let p = null; try { p = JSON.parse(localStorage.getItem(CHAVE + "_pedidos") || "[]").find(x => x.pix && x.ref && !x.pago && !x.fechou && Date.now() - new Date(x.quando) < 30 * 6e4); } catch (e) {}
    if (p) { trocarAba("tela-pedidos"); abrirPix({ ref: p.ref, texto: p.texto, numero: p.numero, nome: p.nome, tipo: p.tipo, total: p.total, itens: p.itens.map(l => ({ qtd: l.qtd, nome: l.nome })) }); }
  }, 350);
})();
