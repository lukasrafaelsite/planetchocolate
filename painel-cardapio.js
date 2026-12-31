/* Painel da loja — Cardápio (produtos, preços, fotos, promoção, banner, destaques, categorias) e Loja (dados gerais). */
(function () {
  const P = window.PAINEL, E = P.E, U = P.u;
  const { B, $, $$, esc, brl, r2, ICO, cab, aviso, gaveta, confirmar, perguntar, precoMinimo, verFoto } = U;
  const igual = (a, b) => String(a || "").trim() === String(b || "").trim();
  const novoId = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const todos = () => E.cardapio.flatMap(c => c.produtos);
  const acha = id => { for (const c of E.cardapio) { const i = c.produtos.findIndex(p => p.id === id); if (i >= 0) return { c, i, p: c.produtos[i] }; } return null; };
  const garantirIds = () => todos().forEach(p => { if (!p.id) p.id = novoId(); });
  // dinheiro digitado: aceita "24,90", "24.90" e "1.234,50"
  const numero = t => { t = String(t || "").replace(/[^\d.,]/g, ""); if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); return r2(parseFloat(t) || 0); };
  const din = v => v ? r2(v).toFixed(2).replace(".", ",") : "";
  const desconto = p => p.preco_de ? Math.round((1 - p.preco / p.preco_de) * 100) : 0;

  // promoção e destaques por dia da semana, guardados pelo nome do produto (0 = domingo; regra em base.js)
  const SEMANA = [[1, "Segunda"], [2, "Terça"], [3, "Quarta"], [4, "Quinta"], [5, "Sexta"], [6, "Sábado"], [0, "Domingo"]];
  const porNome = n => todos().find(p => igual(p.nome, n));
  const nomeDe = (tipo, x) => tipo === "promo" ? x.produto : x;
  // enquanto a semana nunca foi salva, o painel mostra o que o site faz hoje: tudo o que está em promoção, todos os dias
  function semana(tipo) {
    const chave = tipo === "promo" ? "semana_promo" : "semana_destaque";
    if (Array.isArray(E.loja[chave])) return E.loja[chave];
    let base;
    if (tipo === "promo") {
      const noBanner = (E.loja.promocoes || []).filter(x => x.produto && porNome(x.produto) && porNome(x.produto).preco_de);
      const fora = todos().filter(p => p.preco_de && !noBanner.some(x => igual(x.produto, p.nome)));
      base = noBanner.map(x => ({ produto: x.produto, chamada: x.chamada || "" })).concat(fora.map(p => ({ produto: p.nome, chamada: "" })));
    } else base = (E.loja.destaques || []).filter(porNome);
    return [0, 1, 2, 3, 4, 5, 6].map(() => JSON.parse(JSON.stringify(base)));
  }
  const guardar = (tipo, dias) => { E.loja[tipo === "promo" ? "semana_promo" : "semana_destaque"] = dias; };
  const diasDe = (tipo, nome) => SEMANA.filter(([d]) => (semana(tipo)[d] || []).some(x => igual(nomeDe(tipo, x), nome)));
  function mexerNasListas(f) {   // produto renomeado ou excluído: vale para a semana e para as listas antigas
    [["semana_promo", "promo"], ["semana_destaque", "dest"]].forEach(([k, t]) => { if (Array.isArray(E.loja[k])) E.loja[k] = E.loja[k].map(l => f(t, l || [])); });
    E.loja.promocoes = f("promo", E.loja.promocoes || []); E.loja.destaques = f("dest", E.loja.destaques || []);
  }
  const tirarReferencias = nome => mexerNasListas((t, l) => l.filter(x => !(nomeDe(t, x) && igual(nomeDe(t, x), nome))));
  const renomear = (antes, depois) => (combos().forEach(c => { c.itens.forEach(i => { if (igual(i.produto, antes)) i.produto = depois; }); if (c.regra.alvo && igual(c.regra.alvo, antes)) c.regra.alvo = depois; }), mexerNasListas)((t, l) => l.map(x => { if (!igual(nomeDe(t, x), antes)) return x; return t === "promo" ? Object.assign({}, x, { produto: depois }) : depois; }));
  // ---------- combos: criados como um produto (nome, itens e regra) e colocados nos dias ----------
  const combos = () => E.loja.combos || [];
  const semanaCombo = () => [0, 1, 2, 3, 4, 5, 6].map(d => ((E.loja.semana_combo || [])[d] || []).filter(id => combos().some(c => c.id === id)));
  // tamanho do item no combo (igual ao site): o marcado aqui; sem marcação, o do nome do combo ou o menor
  const tamanhoDe = n => String(n).replace(/\s+/g, " ").replace(/milk ?shake( de)?/i, "").trim();
  const grupoTam = p => ((p && p.adicionais) || []).find(g => g.min > 0 && /tamanho/i.test(g.titulo));
  function tamanhoCombo(c, i) {
    const g = grupoTam(porNome(i.produto)); if (!g) return "";
    const ops = g.opcoes.map(o => tamanhoDe(o.nome));
    if (i.tamanho && ops.includes(i.tamanho)) return i.tamanho;
    const ml = s => (/(\d+)\s*ml/i.exec(s) || [])[1], iguais = ops.filter(x => ml(x) === ml(c.nome));
    return ml(c.nome) && iguais.length === 1 ? iguais[0] : tamanhoDe([...g.opcoes].sort((a, b) => (a.preco || 0) - (b.preco || 0))[0].nome);
  }
  const comTamanho = (p, tam) => !tam ? p : Object.assign({}, p, { adicionais: p.adicionais.map(g => g === grupoTam(p) ? Object.assign({}, g, { opcoes: g.opcoes.filter(o => tamanhoDe(o.nome) === tam) }) : g) });
  const itensCombo = c => c.itens.map(i => { const t = tamanhoCombo(c, i), n = String(i.produto).trim(); return `${i.qtd}x ${n}${t && !n.includes(t) ? " " + t : ""}`; }).join(" + ");
  function regraCombo(c) {
    const r = c.regra, alvo = String(r.alvo || "").trim();
    return r.tipo === "fechado" ? `tudo por ${brl(r.valor)}` : `1 ${alvo} ${r.tipo === "gratis" ? "sai de graça" : r.tipo === "pct" ? `com ${r.valor}% de desconto` : `sai por ${brl(r.valor)}`}`;
  }
  // a mesma conta da Bia: preço de cada item naquele dia (a promoção do produto só vale nos dias dela), quem ganha e o total
  const centavos = v => Math.round(v * 100) / 100;
  function contaCombo(c, d) {
    const promo = E.loja.semana_promo, un = [];
    for (const i of c.itens) {
      const p = porNome(i.produto); if (!p) return null;
      const semPromo = Array.isArray(promo) && p.preco_de > 0 && !(promo[d] || []).some(x => igual(x.produto, p.nome));
      const v = centavos(precoMinimo(comTamanho(semPromo ? Object.assign({}, p, { preco: p.preco_de }) : p, tamanhoCombo(c, i))));
      for (let k = 0; k < i.qtd; k++) un.push({ nome: String(p.nome).trim(), de: v, por: v });
    }
    const r = c.regra, de = centavos(un.reduce((s, u) => s + u.de, 0));
    let desc = 0;
    if (r.tipo === "fechado") desc = Math.max(0, de - r.valor);
    else {
      const u = un.filter(x => igual(x.nome, r.alvo)).sort((a, b) => a.de - b.de)[0];
      if (u) { desc = r.tipo === "gratis" ? u.de : r.tipo === "pct" ? u.de * Math.min(100, r.valor) / 100 : Math.max(0, u.de - r.valor); u.por = centavos(u.de - desc); }
    }
    desc = centavos(desc);
    return { un, de, desc, por: centavos(de - desc) };
  }
  function contaHtml(c, d) {
    const x = contaCombo(c, d); if (!x) return "";
    const linhas = new Map();
    x.un.forEach(u => { const k = `${u.nome}|${u.de}|${u.por}`; linhas.set(k, { u, n: (linhas.get(k) || { n: 0 }).n + 1 }); });
    const preco = u => u.por === u.de ? brl(u.de) : `<s>${brl(u.de)}</s> ${u.por > 0 ? brl(u.por) : "Grátis"}`;
    return `<span class="cb-conta">${[...linhas.values()].map(({ u, n }) => `<span class="cb-lin${u.por < u.de ? " ganha" : ""}"><span>${n}x ${esc(u.nome)}</span><b class="num">${preco(u)}${n > 1 ? " <i>cada</i>" : ""}</b></span>`).join("")}
      <span class="cb-lin cb-total"><span>Total do combo</span><b class="num">${x.desc > 0 ? `<s>${brl(x.de)}</s> ` : ""}${brl(x.por)}</b></span>
      <span class="${x.desc > 0 ? "cb-eco" : "cb-eco sem"}">${x.desc > 0 ? `Cliente economiza ${brl(x.desc)}` : "Sem desconto: a Bia não aplica. Confira a regra."}</span></span>`;
  }
  const diasDoCombo = id => SEMANA.filter(([d]) => semanaCombo()[d].includes(id));
  async function salvar(msg) {
    garantirIds();
    // combo com produto que não existe mais sai, junto com os dias dele
    if (E.loja.combos) { E.loja.combos = E.loja.combos.filter(c => c.itens.every(i => porNome(i.produto))); E.loja.semana_combo = semanaCombo(); }
    mexerNasListas((t, l) => l.filter(x => !nomeDe(t, x) || porNome(nomeDe(t, x)))); // nome que não existe mais sai
    try { await Promise.all([B.salvarCardapio(E.cardapio), B.salvarLoja(E.loja)]); }
    catch (x) { x.avisado = true; aviso("Não deu para salvar agora. Confira a internet e tente de novo."); throw x; }
    aviso(msg || "Salvo. Já aparece no cardápio.");
  }
  const fotoHtml = (f, vazio = "sem foto") => f ? `<img src="${esc(f)}" alt="" loading="lazy">` : vazio;

  // =====================================================================
  // CARDÁPIO
  // =====================================================================
  // ---------- guia "Promoção e destaques": um quadro de 7 colunas para cada ----------
  const QUADROS = {
    promo: { olho: "Banner do topo e preço de promoção", titulo: "Promoção da semana", texto: "Só entra produto com a promoção ligada. O preço de promoção vale só nos dias em que ele está aqui; nos outros, o site e a Bia cobram o preço normal." },
    dest: { olho: "Carrossel da página inicial", titulo: "Destaques da semana", texto: "Entra qualquer produto, com ou sem promoção." },
  };
  function cartao(tipo, d, x, k, total) {
    const p = porNome(nomeDe(tipo, x)); if (!p) return "";
    const semPromo = tipo === "promo" && !p.preco_de;
    return `<li class="kan-item${semPromo ? " parada" : ""}" data-k="${k}">
      <span class="kan-foto">${fotoHtml(p.foto, "")}</span>
      <div class="kan-txt"><b>${esc(p.nome.trim())}</b><small class="num">${semPromo ? "promoção desligada" : `${brl(precoMinimo(p))}${p.preco_de ? ` <s>${brl(p.preco_de)}</s>` : ""}`}${p.pausado ? " · pausado" : ""}</small></div>
      <div class="kan-acoes"><button data-kan="sobe" aria-label="Subir" title="Subir" ${k === 0 ? "disabled" : ""}>${ICO.cima}</button><button data-kan="desce" aria-label="Descer" title="Descer" ${k === total - 1 ? "disabled" : ""}>${ICO.baixo}</button>
        ${tipo === "promo" ? `<button data-kan="frase" aria-label="Frase do banner" title="Frase do banner">${ICO.lapis}</button>` : ""}<button data-kan="tirar" aria-label="Tirar deste dia" title="Tirar deste dia">${ICO.x}</button></div></li>`;
  }
  function quadro(tipo) {
    const q = QUADROS[tipo], dias = semana(tipo), hoje = B.diaDaLoja();
    return `<section class="bloco kan-bloco" data-tipo="${tipo}"><span class="olho">${q.olho}</span><h2 class="h2">${q.titulo}<small>${q.texto}</small></h2>
      <div class="kan">${SEMANA.map(([d, nome]) => { const l = dias[d] || [];
        return `<div class="kan-col${d === hoje ? " hoje" : ""}" data-dia="${d}"><header><b>${nome}</b><span>${d === hoje ? "Hoje · " : ""}${l.length}</span></header>
          <ul>${l.map((x, k) => cartao(tipo, d, x, k, l.length)).join("")}</ul>
          <button class="kan-mais" data-kan="mais">${ICO.mais}Adicionar</button></div>`; }).join("")}</div></section>`;
  }
  // escolhe os produtos que entram num dia (ou na semana toda)
  function escolher(tipo, d) {
    const dia = SEMANA.find(s => s[0] === d)[1], ja = semana(tipo)[d] || [];
    const lista = todos().filter(p => (tipo !== "promo" || p.preco_de) && !ja.some(x => igual(nomeDe(tipo, x), p.nome)));
    const vazio = tipo === "promo" ? "Todos os produtos em promoção já estão neste dia. Para colocar outro, ligue a promoção dele na guia Produtos." : "Todos os produtos já estão neste dia.";
    return U.janela(`<form class="kan-escolha"><h3>Adicionar em ${dia.toLowerCase()}</h3>
        ${lista.length ? `<ul>${lista.map(p => `<li><label><input type="checkbox" value="${esc(p.id)}"><span class="kan-foto">${fotoHtml(p.foto, "")}</span><span><b>${esc(p.nome.trim())}</b><small class="num">${brl(precoMinimo(p))}${p.preco_de ? ` <s>${brl(p.preco_de)}</s>` : ""}</small></span></label></li>`).join("")}</ul>
          <label class="kan-todos"><input type="checkbox" data-todos> Colocar em todos os dias da semana</label>` : `<p>${vazio}</p>`}
        <div class="acoes"><button type="button" class="bt fantasma" data-n>Voltar</button>${lista.length ? `<button class="bt cara">Adicionar</button>` : ""}</div></form>`,
      (v, sair) => {
        $("[data-n]", v).onclick = () => sair(null);
        $("form", v).onsubmit = e => {
          e.preventDefault();
          const ids = $$("ul input:checked", v).map(i => i.value);
          if (!ids.length) return aviso("Marque pelo menos um produto.");
          sair({ nomes: ids.map(id => acha(id).p.nome), todos: $("[data-todos]", v).checked });
        };
      });
  }
  const fotoCombo = c => (porNome(c.regra.tipo === "fechado" ? c.itens[0].produto : c.regra.alvo) || {}).foto;
  function quadroCombo() {
    const dias = semanaCombo(), hoje = B.diaDaLoja(), lista = combos();
    return `<section class="bloco kan-bloco" data-tipo="combo"><span class="olho">Site, cardápio do WhatsApp e Bia</span><h2 class="h2">Combos da semana<small>Crie o combo como um produto (nome, itens e regra) e escolha os dias. A Bia oferece e dá o desconto sozinha, e ele aparece primeiro no cardápio (no site e no link que ela manda). Em cada combo, marque se ele vai também no banner e nos destaques do site. Itens iguais levam as mesmas escolhas; no milk shake o cliente escolhe o sabor de cada um.</small></h2>
      <button class="bt cara cb-novo" data-combo="novo">${ICO.mais}Criar combo</button>
      ${lista.length ? `<ul class="cb-lista">${lista.map(c => { const d = diasDoCombo(c.id);
        const ref = d.some(s => s[0] === hoje) || !d.length ? hoje : d[0][0], valor = (contaCombo(c, ref) || {}).por;
        const outros = d.filter(s => (contaCombo(c, s[0]) || {}).por !== valor).map(s => s[1].slice(0, 3));
        return `<li data-id="${esc(c.id)}"><span class="kan-foto">${fotoHtml(fotoCombo(c), "")}</span>
          <div><b>${esc(c.nome)}</b><em>${esc(regraCombo(c))}</em><small>${!d.length ? "Sem dia: não está valendo" : d.length === 7 ? "Todo dia" : d.map(s => s[1].slice(0, 3)).join(", ")}</small>${outros.length ? `<small>${outros.join(", ")}: o valor muda por causa da promoção do produto (veja na coluna do dia)</small>` : ""}</div>
          <span class="cb-acoes"><button data-combo="editar" aria-label="Editar combo" title="Editar">${ICO.lapis}</button><button data-combo="excluir" aria-label="Excluir combo" title="Excluir">${ICO.lixo}</button></span><span class="cb-onde"><em>Mostrar no site</em>${[["banner", "Banner"], ["destaque", "Destaques"]].map(([k, n]) => `<button type="button" data-onde="${k}" aria-pressed="${!c.site || c.site[k] !== false}">${n}</button>`).join("")}</span>${contaHtml(c, ref)}</li>`; }).join("")}</ul>` : ""}
      <div class="kan">${SEMANA.map(([d, nome]) => `<div class="kan-col${d === hoje ? " hoje" : ""}" data-dia="${d}"><header><b>${nome}</b><span>${d === hoje ? "Hoje · " : ""}${dias[d].length}</span></header>
          <ul>${dias[d].map((id, k) => { const c = lista.find(x => x.id === id); return `<li class="kan-item" data-k="${k}"><span class="kan-foto">${fotoHtml(fotoCombo(c), "")}</span><div class="kan-txt"><b>${esc(c.nome)}</b><small>${esc(regraCombo(c))}</small></div>${contaHtml(c, d)}
            <div class="kan-acoes"><button data-kan="sobe" aria-label="Subir" title="Subir" ${k === 0 ? "disabled" : ""}>${ICO.cima}</button><button data-kan="desce" aria-label="Descer" title="Descer" ${k === dias[d].length - 1 ? "disabled" : ""}>${ICO.baixo}</button><button data-kan="tirar" aria-label="Tirar deste dia" title="Tirar deste dia">${ICO.x}</button></div></li>`; }).join("")}</ul>
          <button class="kan-mais" data-kan="mais">${ICO.mais}Adicionar</button></div>`).join("")}</div></section>`;
  }
  function editorCombo(id, diaInicial, refaz) {
    const atual = combos().find(c => c.id === id);
    const c = atual ? JSON.parse(JSON.stringify(atual)) : { id: "c" + novoId(), nome: "", frase: "", itens: [{ produto: "", qtd: 3 }], regra: { tipo: "gratis", valor: 0, alvo: "" } };
    const marcados = atual ? diasDoCombo(id).map(s => s[0]) : diaInicial != null ? [diaInicial] : SEMANA.map(s => s[0]);
    const g = gaveta({
      olho: atual ? "Editar" : "Novo", titulo: "Combo",
      corpo: `<div class="cb-form">
        <label class="cp"><span>Nome do combo</span><input id="cb-nome" maxlength="45" value="${esc(c.nome)}" placeholder="Leve 3 açaís e pague 2"></label>
        <div class="cp"><span>O que vai no combo</span><div id="cb-itens"></div><button type="button" class="bt fantasma mini" data-mais-item>${ICO.mais}Outro produto</button></div>
        <label class="cp"><span>Regra</span><select id="cb-tipo">${[["gratis", "Um item sai de graça"], ["pct", "Um item com desconto em %"], ["preco", "Um item sai por um valor"], ["fechado", "O combo todo por um preço"]].map(([v, t]) => `<option value="${v}"${c.regra.tipo === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="cp" id="cb-alvo-c"><span>Qual item ganha</span><select id="cb-alvo"></select></label>
        <label class="cp" id="cb-valor-c"><span id="cb-valor-r"></span><input id="cb-valor" inputmode="decimal" value="${esc(c.regra.tipo === "pct" ? c.regra.valor || "" : din(c.regra.valor))}"></label>
        <label class="cp"><span>Frase para chamar atenção (se quiser)</span><input id="cb-frase" maxlength="80" value="${esc(c.frase || "")}"></label>
        <div class="cp"><span>Em quais dias</span><div class="cb-dias">${SEMANA.map(([d, n]) => `<label><input type="checkbox" value="${d}"${marcados.includes(d) ? " checked" : ""}>${n.slice(0, 3)}</label>`).join("")}</div></div>
        <div class="cp"><span>Mostrar no site também em</span><div class="cb-dias">${[["banner", "Banner"], ["destaque", "Destaques"]].map(([k, n]) => `<label><input type="checkbox" data-site="${k}"${!c.site || c.site[k] !== false ? " checked" : ""}>${n}</label>`).join("")}</div></div>
        <p class="cb-previa" aria-live="polite"></p></div>`,
      pe: `<button class="bt cara" style="flex:1" data-salvar-combo>Salvar combo</button>`,
    });
    const el = g.el, v = s => $(s, el);
    const opcoes = sel => `<option value="">Escolha o produto</option>` + todos().map(p => `<option value="${esc(p.nome)}"${igual(p.nome, sel) ? " selected" : ""}>${esc(p.nome.trim())}</option>`).join("");
    const pintaItens = () => { v("#cb-itens").innerHTML = c.itens.map((i, k) => `<div class="cb-item" data-i="${k}"><input type="number" min="1" max="20" value="${i.qtd}" aria-label="Quantidade"><select aria-label="Produto">${opcoes(i.produto)}</select>${c.itens.length > 1 ? `<button type="button" class="ic-bt" data-tira-item aria-label="Tirar">${ICO.x}</button>` : ""}${seletorTam(i)}</div>`).join(""); };
    function seletorTam(i) {
      const g = grupoTam(porNome(i.produto)); if (!g) return "";
      const atual = tamanhoCombo(c, i);
      return `<label class="cb-tam">Tamanho no combo<select data-tam-item>${g.opcoes.map(o => tamanhoDe(o.nome)).map(t => `<option value="${esc(t)}"${t === atual ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
    }
    const ler = () => {
      c.nome = v("#cb-nome").value.replace(/\s+/g, " ").trim(); c.frase = v("#cb-frase").value.replace(/\s+/g, " ").trim();
      c.itens = $$(".cb-item", el).map(l => { const t = $("[data-tam-item]", l); return Object.assign({ produto: $("select", l).value, qtd: Math.max(1, Math.min(20, parseInt($("input", l).value, 10) || 1)) }, t ? { tamanho: t.value } : {}); });
      const tipo = v("#cb-tipo").value, escolhidos = c.itens.map(i => i.produto).filter(Boolean);
      const alvo = [v("#cb-alvo").value, c.regra.alvo].find(n => n && escolhidos.includes(n)) || escolhidos[0] || "";   // ao abrir para editar, mantém o item que ganha
      v("#cb-alvo").innerHTML = [...new Set(escolhidos)].map(n => `<option value="${esc(n)}"${n === alvo ? " selected" : ""}>${esc(n.trim())}</option>`).join("") || `<option value="">Escolha o produto acima</option>`;
      v("#cb-alvo-c").hidden = tipo === "fechado"; v("#cb-valor-c").hidden = tipo === "gratis";
      v("#cb-valor-r").textContent = tipo === "pct" ? "Desconto (%)" : tipo === "preco" ? "O item sai por (R$)" : "Preço do combo todo (R$)";
      c.regra = { tipo, alvo: tipo === "fechado" ? "" : alvo, valor: tipo === "gratis" ? 0 : numero(v("#cb-valor").value) };
      c.site = {}; $$("[data-site]", el).forEach(i => { c.site[i.dataset.site] = i.checked; });
      const quais = $$(".cb-dias input:not([data-site]):checked", el).map(i => +i.value), agora = B.diaDaLoja();
      v(".cb-previa").innerHTML = escolhidos.length === c.itens.length && (tipo === "gratis" || c.regra.valor > 0) ? `${esc(itensCombo(c))}: ${esc(regraCombo(c))}.${contaHtml(c, !quais.length || quais.includes(agora) ? agora : quais[0])}` : "";
    };
    pintaItens(); ler();
    // trocou o produto da linha: os tamanhos são os do produto novo
    el.addEventListener("change", e => {
      const l = e.target.closest(".cb-item");
      if (!l || e.target !== $("select", l)) return;
      const t = $(".cb-tam", l); if (t) t.remove();
      ler(); pintaItens(); ler();
    });
    el.addEventListener("input", e => { if (!e.target.closest(".cb-item > select")) ler(); }); el.addEventListener("change", ler);
    el.addEventListener("click", async e => {
      if (e.target.closest("[data-mais-item]")) { ler(); c.itens.push({ produto: "", qtd: 1 }); pintaItens(); return ler(); }
      const t = e.target.closest("[data-tira-item]");
      if (t) { ler(); c.itens.splice(+t.closest("[data-i]").dataset.i, 1); pintaItens(); return ler(); }
      if (!e.target.closest("[data-salvar-combo]")) return;
      ler();
      if (c.nome.length < 3) return aviso("Dê um nome para o combo.");
      if (c.itens.some(i => !i.produto)) return aviso("Escolha o produto de cada linha.");
      const unidades = c.itens.reduce((s, i) => s + i.qtd, 0);
      if (c.regra.tipo !== "fechado" && unidades < 2) return aviso("O combo precisa de pelo menos 2 unidades (a que compra e a que ganha).");
      if (c.regra.tipo !== "gratis" && !(c.regra.valor > 0)) return aviso("Preencha o valor da regra.");
      if (c.regra.tipo === "pct" && c.regra.valor > 100) return aviso("O desconto vai até 100%.");
      const dias = semanaCombo(), quer = $$(".cb-dias input:not([data-site]):checked", el).map(i => +i.value);
      E.loja.combos = atual ? combos().map(x => x.id === c.id ? c : x) : combos().concat(c);
      E.loja.semana_combo = dias.map((l, d) => quer.includes(d) ? (l.includes(c.id) ? l : l.concat(c.id)) : l.filter(x => x !== c.id));
      g.fechar(); await refaz(quer.length ? "Combo salvo." : "Combo salvo sem dia: marque os dias para valer.");
    });
  }
  async function cliqueCombo(e, refaz) {
    const onde = e.target.closest("[data-onde]");
    if (onde) {
      const id = onde.closest("[data-id]").dataset.id, k = onde.dataset.onde, liga = onde.getAttribute("aria-pressed") !== "true";
      E.loja.combos = combos().map(x => x.id === id ? Object.assign({}, x, { site: Object.assign({ banner: true, destaque: true }, x.site, { [k]: liga }) }) : x);
      return refaz(liga ? "Vai aparecer no site." : "Saiu dessa parte do site.");
    }
    const novo = e.target.closest("[data-combo]");
    if (novo) {
      const a = novo.dataset.combo, li = novo.closest("[data-id]"), c = li && combos().find(x => x.id === li.dataset.id);
      if (a === "novo") return editorCombo(null, null, refaz);
      if (a === "editar") return editorCombo(c.id, null, refaz);
      if (!await confirmar({ titulo: `Excluir “${c.nome}”?`, texto: "Ele sai de todos os dias.", sim: "Excluir combo", perigo: true })) return;
      E.loja.combos = combos().filter(x => x.id !== c.id); E.loja.semana_combo = semanaCombo(); return refaz("Combo excluído.");
    }
    const bt = e.target.closest("[data-kan]"); if (!bt) return;
    const d = +bt.closest("[data-dia]").dataset.dia, acao = bt.dataset.kan, dias = semanaCombo(), l = dias[d];
    if (acao === "mais") {
      const livres = combos().filter(c => !l.includes(c.id));
      if (!combos().length) return editorCombo(null, d, refaz);
      const dia = SEMANA.find(s => s[0] === d)[1];
      const r = await U.janela(`<form class="kan-escolha"><h3>Combo em ${dia.toLowerCase()}</h3>
          ${livres.length ? `<ul>${livres.map(c => `<li><label><input type="checkbox" value="${esc(c.id)}"><span class="kan-foto">${fotoHtml(fotoCombo(c), "")}</span><span><b>${esc(c.nome)}</b><small>${esc(regraCombo(c))}</small></span></label></li>`).join("")}</ul>` : `<p>Todos os combos já estão neste dia.</p>`}
          <button type="button" class="bt fantasma mini" data-criar>${ICO.mais}Criar um combo novo</button>
          <div class="acoes"><button type="button" class="bt fantasma" data-n>Voltar</button>${livres.length ? `<button class="bt cara">Adicionar</button>` : ""}</div></form>`,
        (v, sair) => {
          $("[data-n]", v).onclick = () => sair(null); $("[data-criar]", v).onclick = () => sair("criar");
          $("form", v).onsubmit = ev => { ev.preventDefault(); const ids = $$("ul input:checked", v).map(i => i.value); if (!ids.length) return aviso("Marque pelo menos um combo."); sair(ids); };
        });
      if (!r) return; if (r === "criar") return editorCombo(null, d, refaz);
      l.push(...r);
    } else {
      const k = +bt.closest("[data-k]").dataset.k;
      if (acao === "tirar") l.splice(k, 1);
      else { const j = k + (acao === "sobe" ? -1 : 1); if (j < 0 || j >= l.length) return; [l[k], l[j]] = [l[j], l[k]]; }
    }
    E.loja.semana_combo = dias; return refaz(acao === "mais" ? "Adicionado." : undefined);
  }
  async function cliqueQuadro(e, refaz) {
    const bt = e.target.closest("[data-kan]"); if (!bt) return;
    const tipo = bt.closest("[data-tipo]").dataset.tipo, d = +bt.closest("[data-dia]").dataset.dia, acao = bt.dataset.kan;
    const item = bt.closest("[data-k]"), k = item ? +item.dataset.k : -1;
    const dias = JSON.parse(JSON.stringify(semana(tipo))), l = dias[d] || (dias[d] = []);
    if (acao === "mais") {
      const r = await escolher(tipo, d); if (!r) return;
      (r.todos ? SEMANA.map(s => s[0]) : [d]).forEach(dd => {
        const destino = dias[dd] || (dias[dd] = []);
        r.nomes.forEach(n => { if (!destino.some(x => igual(nomeDe(tipo, x), n))) destino.push(tipo === "promo" ? { produto: n, chamada: fraseDe(dias, n) } : n); });
      });
      guardar(tipo, dias); return refaz("Adicionado.");
    }
    if (acao === "frase") {
      const f = await janelaFrase(l[k]); if (f === null) return;
      dias.forEach(x => (x || []).forEach(y => { if (igual(y.produto, l[k].produto)) y.chamada = f; }));
      guardar(tipo, dias); return refaz("Frase do banner salva.");
    }
    if (acao === "tirar") l.splice(k, 1);
    else { const j = k + (acao === "sobe" ? -1 : 1); if (j < 0 || j >= l.length) return; [l[k], l[j]] = [l[j], l[k]]; }
    guardar(tipo, dias); return refaz();
  }
  const fraseDe = (dias, n) => { for (const l of dias) { const x = (l || []).find(y => igual(y.produto, n)); if (x && x.chamada) return x.chamada; } return ""; };
  function linhaProduto(p) {
    const d = desconto(p), apartir = !p.preco && (p.adicionais || []).some(g => g.min > 0);
    const dias = d > 0 ? diasDe("promo", p.nome) : [];
    const quando = !dias.length ? `<span class="chip pausa">Promoção sem dia</span>` : `<span class="chip ${dias.some(s => s[0] === B.diaDaLoja()) ? "banner" : ""}">${dias.length === 7 ? "Todo dia" : dias.map(s => s[1].slice(0, 3)).join(", ")}</span>`;
    return `<div class="prod${p.pausado ? " pausado" : ""}" data-id="${esc(p.id)}">
      <div class="prod-foto" data-editar>${fotoHtml(p.foto)}</div>
      <div class="prod-txt" data-editar><b>${esc(p.nome.trim())}</b><div class="selos">${d > 0 ? `<span class="chip promo">Promoção −${d}%</span>${quando}` : ""}${p.pausado ? `<span class="chip pausa">Pausado</span>` : ""}${(p.adicionais || []).length ? `<span class="chip">${p.adicionais.length} ${p.adicionais.length === 1 ? "grupo de complementos" : "grupos de complementos"}</span>` : ""}</div></div>
      <div class="prod-preco" data-editar>${apartir ? "<small>a partir de</small>" : ""}<b class="num">${brl(precoMinimo(p))}</b>${p.preco_de ? `<s class="num">${brl(p.preco_de)}</s>` : ""}</div>
      <div class="prod-acoes">
        <button class="ic-bt${p.pausado ? " on" : ""}" data-alternar="pausa" aria-pressed="${!!p.pausado}" aria-label="Pausar" title="${p.pausado ? "Voltar a vender" : "Pausar (esgotado)"}">${ICO.pausa}</button>
        <button class="ic-bt" data-editar aria-label="Editar ${esc(p.nome.trim())}" title="Editar">${ICO.lapis}</button>
      </div></div>`;
  }
  let aba = "produtos";
  const rolagem = {};
  P.telas.cardapio = {
    rotulo: "Cardápio", icone: ICO.cardapio,
    montar(el) {
      garantirIds();
      const n = todos().length, pausados = todos().filter(p => p.pausado).length;
      el.innerHTML = cab({
        olho: `${n} ${n === 1 ? "produto" : "produtos"} em ${E.cardapio.length} ${E.cardapio.length === 1 ? "categoria" : "categorias"}${pausados ? ` · ${pausados} pausado${pausados > 1 ? "s" : ""}` : ""}`,
        titulo: "Cardápio", texto: aba === "semana" ? "Monte o que entra em promoção e nos destaques em cada dia. O site e a Bia seguem o dia de hoje." : "Toque num produto para mudar foto, nome, preço e complementos. O que você salva aqui já aparece no site.",
        acoes: `<button class="bt linha" data-nova-cat>${ICO.mais}Nova categoria</button><button class="bt cara" data-novo-prod="0">${ICO.mais}Novo produto</button>`,
      }) + `<div class="miolo"><nav class="abas" aria-label="Partes do cardápio">${[["produtos", "Produtos"], ["semana", "Promoção e destaques"]].map(([k, t]) => `<button data-card-aba="${k}" class="${aba === k ? "on" : ""}"${aba === k ? ' aria-current="page"' : ""}>${t}</button>`).join("")}</nav>
        ${aba === "semana" ? quadro("promo") + quadro("dest") + quadroCombo() : E.cardapio.map((c, ci) => `<section class="cat${c.oculta ? " oculta" : ""}" data-ci="${ci}">
          <div class="cat-cab"><h2>${esc(c.categoria)}<small>${c.produtos.length} ${c.produtos.length === 1 ? "produto" : "produtos"}${c.oculta ? " · escondida do site" : ""}</small></h2>
            <button class="ic-bt" data-cat="nome" aria-label="Mudar o nome da categoria" title="Mudar o nome">${ICO.lapis}</button>
            <button class="ic-bt" data-cat="sobe" aria-label="Subir categoria" title="Subir" ${ci === 0 ? "disabled" : ""}>${ICO.cima}</button>
            <button class="ic-bt" data-cat="desce" aria-label="Descer categoria" title="Descer" ${ci === E.cardapio.length - 1 ? "disabled" : ""}>${ICO.baixo}</button>
            <button class="ic-bt${c.oculta ? " on" : ""}" data-cat="olho" aria-pressed="${!!c.oculta}" aria-label="Esconder categoria" title="${c.oculta ? "Mostrar no site" : "Esconder do site"}">${c.oculta ? ICO.olhoNao : ICO.olho}</button>
            <button class="ic-bt" data-cat="excluir" aria-label="Excluir categoria" title="Excluir">${ICO.lixo}</button></div>
          ${c.produtos.map(linhaProduto).join("")}
          <button class="novo-prod" data-novo-prod="${ci}"><span>+</span>Novo produto em ${esc(c.categoria)}</button>
        </section>`).join("")}
      </div>`;
      // o quadro abre mostrando o dia de hoje
      $$(".kan", el).forEach(k => { const h = $(".kan-col.hoje", k); if (h) k.scrollLeft = rolagem[k.closest("[data-tipo]").dataset.tipo] ?? Math.max(0, h.offsetLeft - k.offsetLeft - 8); });
      el.onclick = e => this.clique(e, el);
    },
    async clique(e, el) {
      const t = e.target, refaz = async msg => { $$(".kan", el).forEach(k => { rolagem[k.closest("[data-tipo]").dataset.tipo] = k.scrollLeft; }); await salvar(msg); const y = window.scrollY; this.montar(el); window.scrollTo(0, y); };
      const g = t.closest("[data-card-aba]");
      if (g) { aba = g.dataset.cardAba; delete rolagem.promo; delete rolagem.dest; delete rolagem.combo; return this.montar(el); }
      if (t.closest('[data-tipo="combo"]')) return cliqueCombo(e, refaz);
      if (t.closest("[data-kan]")) return cliqueQuadro(e, refaz);
      if (t.closest("[data-nova-cat]")) {
        const nome = await perguntar({ titulo: "Nova categoria", rotulo: "Nome da categoria", sim: "Criar" }); if (!nome) return;
        E.cardapio.push({ categoria: nome, produtos: [] }); await salvar("Categoria criada. Ela aparece no site quando tiver um produto."); this.montar(el);
        return $(`[data-ci="${E.cardapio.length - 1}"]`, el).scrollIntoView({ behavior: "smooth", block: "center" });
      }
      const np = t.closest("[data-novo-prod]");
      if (np) { if (!E.cardapio.length) return aviso("Crie primeiro uma categoria."); return abrirEditor(null, +np.dataset.novoProd, () => this.montar(el)); }
      const sec = t.closest("[data-ci]"), ci = sec ? +sec.dataset.ci : -1, c = E.cardapio[ci], bc = t.closest("[data-cat]");
      if (bc && c) {
        const a = bc.dataset.cat;
        if (a === "nome") { const nome = await perguntar({ titulo: "Nome da categoria", rotulo: "Nome", valor: c.categoria }); if (!nome) return; c.categoria = nome; }
        else if (a === "sobe" || a === "desce") { const j = ci + (a === "sobe" ? -1 : 1); [E.cardapio[ci], E.cardapio[j]] = [E.cardapio[j], E.cardapio[ci]]; }
        else if (a === "olho") { if (c.oculta) delete c.oculta; else c.oculta = true; }
        else if (a === "excluir") {
          if (!await confirmar({ titulo: `Excluir “${c.categoria}”?`, texto: c.produtos.length ? `Os ${c.produtos.length} produtos dela são excluídos junto. Não dá para desfazer.` : "A categoria está vazia.", sim: "Excluir categoria", perigo: true })) return;
          c.produtos.forEach(p => tirarReferencias(p.nome)); E.cardapio.splice(ci, 1);
        }
        return refaz();
      }
      const linha = t.closest(".prod[data-id]"); if (!linha) return;
      const a = acha(linha.dataset.id); if (!a) return;
      const alt = t.closest("[data-alternar]");
      if (alt) {
        const p = a.p, k = alt.dataset.alternar;
        if (p.pausado) delete p.pausado; else p.pausado = true;
        return refaz(k === "pausa" ? (p.pausado ? "Pausado: saiu do cardápio até você reativar." : "Voltou para o cardápio.") : undefined);
      }
      const editar = () => abrirEditor(a.p.id, 0, () => this.montar(el));
      // tocar na foto abre ela grande; o nome e o lápis abrem a edição
      if (t.closest(".prod-foto") && a.p.foto) return void verFoto({ src: a.p.foto, nome: a.p.nome.trim(), editar: true }).then(r => r === "editar" && editar());
      if (t.closest("[data-editar]")) editar();
    },
  };
  // frase que aparece no banner junto do produto
  function janelaFrase(x) {
    return perguntar({ titulo: "Frase no banner", rotulo: x.produto ? x.produto.trim() : x.titulo, valor: x.chamada || "", sim: "Salvar frase", vazioOk: true, dica: "Uma linha curta. Deixe em branco para não mostrar frase." });
  }

  // ---------- editor do produto ----------
  function abrirEditor(id, ci, depois) {
    const a = id ? acha(id) : null, novo = !a;
    const r = novo ? { id: novoId(), nome: "", descricao: "", preco: 0, foto: "", adicionais: [] } : JSON.parse(JSON.stringify(a.p));
    r.adicionais = r.adicionais || [];
    const catAntes = novo ? ci : E.cardapio.indexOf(a.c), nomeAntes = r.nome;
    const st = { promo: !!r.preco_de, pausado: !!r.pausado };
    const liga = (idc, on, titulo, sub) => `<label class="liga"><input type="checkbox" id="${idc}" ${on ? "checked" : ""}><i></i><span>${titulo}<small>${sub}</small></span></label>`;
    const G = gaveta({
      olho: novo ? "Cardápio" : "Editar produto", titulo: novo ? "Novo produto" : r.nome.trim(),
      corpo: `<div class="pilha">
          <div class="foto-campo"><div class="f" id="ed-foto">${fotoHtml(r.foto)}</div><div class="b"><label class="bt linha mini">Escolher foto<input type="file" accept="image/*" id="ed-arq" hidden></label><button class="bt fantasma mini" data-tirar-foto ${r.foto ? "" : "hidden"}>Tirar a foto</button><span class="nota">Pode ser deitada (16:9), com o produto no meio: o site corta em quadrado sozinho.</span></div></div>
          <label class="cp"><span>Nome do produto</span><input id="ed-nome" maxlength="90" value="${esc(r.nome.trim())}" placeholder="Ex.: Fondue de morango"></label>
          <label class="cp"><span>Descrição</span><textarea id="ed-desc" placeholder="O que vem, tamanho, para quantas pessoas…">${esc(r.descricao || "")}</textarea></label>
          <label class="cp"><span>Categoria</span><select id="ed-cat">${E.cardapio.map((c, i) => `<option value="${i}" ${i === catAntes ? "selected" : ""}>${esc(c.categoria)}</option>`).join("")}</select></label>
        </div>
        <h3 class="sec-tit">Preço</h3>
        <div class="pilha">${liga("ed-promo", st.promo, "Colocar em promoção", "Vale nos dias escolhidos em Cardápio > Promoção e destaques.")}<div class="par" id="ed-precos"></div></div>
        <h3 class="sec-tit">Venda</h3>
        <div class="pilha" style="gap:4px">
          ${liga("ed-pausa", st.pausado, "Pausar (esgotado)", "Some do cardápio até você desligar esta chave.")}
        </div>
        <h3 class="sec-tit">Complementos<small>Tamanhos, sabores e adicionais que o cliente escolhe antes de pôr no carrinho. Em “Grátis”, diga quantas escolhas saem de graça: daí em diante cobra o preço de cada opção.</small></h3>
        <div id="ed-grupos"></div>
        <button class="novo-prod" data-novo-grupo><span>+</span>Novo grupo de complementos</button>`,
      pe: `<button class="bt cara" data-salvar>${novo ? "Criar produto" : "Salvar produto"}</button>${novo ? "" : `<button class="bt fantasma" data-duplicar>Duplicar</button><button class="bt perigo" data-excluir>Excluir</button>`}`,
    }), el = G.el;
    const pintaPrecos = () => {
      $("#ed-precos", el).innerHTML = st.promo
        ? `<label class="cp"><span>De (preço normal)</span><div class="dinheiro"><input id="ed-de" inputmode="decimal" value="${din(r.preco_de || r.preco)}" placeholder="0,00"></div></label><label class="cp"><span>Por (na promoção)</span><div class="dinheiro"><input id="ed-preco" inputmode="decimal" value="${r.preco_de ? din(r.preco) : ""}" placeholder="0,00"></div></label>`
        : `<label class="cp" style="grid-column:1/-1"><span>Preço</span><div class="dinheiro"><input id="ed-preco" inputmode="decimal" value="${din(r.preco_de || r.preco)}" placeholder="0,00"></div><small>Deixe vazio quando o preço vem do tamanho escolhido nos complementos.</small></label>`;
    };
    // frase que explica o grupo quando ele tem escolhas grátis (ou avisa o que falta para a cobrança funcionar)
    const semGratis = g => g.modo_preco === "maior" || g.modo_preco === "media";
    const dicaGrupo = g => {
      const gr = semGratis(g) ? 0 : (g.gratis || 0), max = Math.max(1, g.max || 1, g.min || 0);
      if (!gr) return { txt: "" };
      const precos = [...new Set(g.opcoes.map(o => o.preco || 0).filter(v => v > 0))];
      if (!precos.length) return { alerta: true, txt: `<b>Falta o preço das opções.</b> Coloque em cada uma o valor que será cobrado depois d${gr > 1 ? `as ${gr} grátis` : "a grátis"}.` };
      if (gr >= max) return { alerta: true, txt: `<b>Assim nada é cobrado:</b> o cliente só pode escolher ${max} e ${gr > 1 ? `${gr} saem` : "1 sai"} de graça. Aumente o “Máx.” para ele poder pedir a mais.` };
      return { txt: `O cliente escolhe até ${max}. ${gr > 1 ? `As ${gr} primeiras saem` : "A 1ª sai"} de graça; da ${gr + 1}ª em diante cobra o preço da opção.${precos.length > 1 ? " Com preços diferentes, as grátis são as mais baratas." : ""}` };
    };
    const pintaDica = (caixa, g) => { const d = $(".grp-dica", caixa), x = dicaGrupo(g); if (!d) return; d.innerHTML = x.txt; d.hidden = !x.txt; d.classList.toggle("alerta", !!x.alerta); };
    const pintaGrupos = () => {
      $("#ed-grupos", el).innerHTML = r.adicionais.map((g, gi) => `<div class="grp" data-g="${gi}">
        <div class="grp-cab"><label class="grp-tit"><span class="mini-rot">Título do grupo</span><input class="cx" data-k="titulo" value="${esc(g.titulo || "")}" placeholder="Ex.: Escolha o tamanho"></label>
          <label><span class="mini-rot" title="Quantas opções o cliente é obrigado a escolher">Mín.</span><input class="cx num" data-k="min" inputmode="numeric" value="${g.min || 0}"></label>
          <label><span class="mini-rot" title="Até quantas opções ele pode escolher">Máx.</span><input class="cx num" data-k="max" inputmode="numeric" value="${g.max || 1}"></label>
          <label><span class="mini-rot" title="Quantas escolhas saem de graça. Daí em diante cobra o preço de cada opção">Grátis</span><input class="cx num" data-k="gratis" inputmode="numeric" value="${semGratis(g) ? 0 : (g.gratis || 0)}" ${semGratis(g) ? "disabled" : ""}></label>
          <button class="ic-bt" data-tira-grupo aria-label="Excluir grupo" title="Excluir grupo">${ICO.lixo}</button></div>
        <p class="grp-dica" hidden></p>
        ${g.opcoes.map((o, oi) => `<div class="opc" data-o="${oi}"><input class="cx" data-k="nome" value="${esc(o.nome || "")}" placeholder="Nome da opção" aria-label="Nome da opção"><div class="cp"><div class="dinheiro"><input class="cx" data-k="preco" inputmode="decimal" value="${din(o.preco)}" placeholder="0,00" aria-label="Preço da opção"></div></div><button class="ic-bt" data-tira-opcao aria-label="Excluir opção" title="Excluir opção">${ICO.x}</button></div>`).join("")}
        <button class="bt fantasma mini" data-nova-opcao style="margin-top:8px">${ICO.mais}Opção</button></div>`).join("")
        || `<p class="nota" style="padding:4px 0 8px">Este produto não tem complementos: o cliente só escolhe a quantidade.</p>`;
      r.adicionais.forEach((g, gi) => pintaDica($(`[data-g="${gi}"]`, el), g));
    };
    pintaPrecos(); pintaGrupos();
    el.addEventListener("input", e => {
      const t = e.target, g = t.closest("[data-g]"); if (!g || !t.dataset.k) return;
      const grupo = r.adicionais[+g.dataset.g], o = t.closest("[data-o]"), k = t.dataset.k;
      if (o) { const op = grupo.opcoes[+o.dataset.o]; if (k === "preco") op.preco = numero(t.value); else op.nome = t.value; }
      else if (k === "titulo") grupo.titulo = t.value; else grupo[k] = Math.max(0, parseInt(t.value, 10) || 0);
      pintaDica(g, grupo);
    });
    el.addEventListener("change", async e => {
      const t = e.target;
      if (t.id === "ed-promo") {
        // guarda o que já foi digitado: ao ligar, o preço atual vira o “De”; ao desligar, o “De” volta a ser o preço
        if (t.checked) { r.preco = numero($("#ed-preco", el).value) || r.preco; delete r.preco_de; }
        else { r.preco = numero($("#ed-de", el).value) || r.preco_de || r.preco; delete r.preco_de; }
        st.promo = t.checked; pintaPrecos(); if (st.promo) $("#ed-preco", el).focus();
      }
      else if (t.id === "ed-arq" && t.files[0]) {
        try { r.foto = await B.foto(t.files[0], 1280); $("#ed-foto", el).innerHTML = fotoHtml(r.foto); $("[data-tirar-foto]", el).hidden = false; }
        catch (x) { aviso(x.message); }
        t.value = "";
      }
    });
    el.addEventListener("click", async e => {
      if (e.target.closest("#ed-foto img")) return void verFoto({ src: r.foto, nome: $("#ed-nome", el).value.trim() || "foto" });
      const t = e.target, g = t.closest("[data-g]");
      if (t.closest("[data-tirar-foto]")) { r.foto = ""; $("#ed-foto", el).innerHTML = fotoHtml(""); t.closest("[data-tirar-foto]").hidden = true; return; }
      if (t.closest("[data-novo-grupo]")) { r.adicionais.push({ titulo: "", min: 0, max: 1, modo_preco: "soma", opcoes: [{ nome: "", preco: 0, max: 1 }] }); pintaGrupos(); return $(`[data-g="${r.adicionais.length - 1}"] [data-k="titulo"]`, el).focus(); }
      if (g && t.closest("[data-tira-grupo]")) { r.adicionais.splice(+g.dataset.g, 1); return pintaGrupos(); }
      if (g && t.closest("[data-nova-opcao]")) { const gr = r.adicionais[+g.dataset.g]; gr.opcoes.push({ nome: "", preco: 0, max: 1 }); pintaGrupos(); return $(`[data-g="${g.dataset.g}"] [data-o="${gr.opcoes.length - 1}"] [data-k="nome"]`, el).focus(); }
      if (g && t.closest("[data-tira-opcao]")) { r.adicionais[+g.dataset.g].opcoes.splice(+t.closest("[data-o]").dataset.o, 1); return pintaGrupos(); }
      if (t.closest("[data-excluir]")) {
        if (!await confirmar({ titulo: `Excluir “${nomeAntes.trim()}”?`, texto: "O produto sai do cardápio de vez. Para tirar só por um tempo, use Pausar.", sim: "Excluir produto", perigo: true })) return;
        a.c.produtos.splice(a.c.produtos.indexOf(a.p), 1); tirarReferencias(nomeAntes); await salvar("Produto excluído."); G.fechar(); return depois();
      }
      if (t.closest("[data-duplicar]")) {
        const c = JSON.parse(JSON.stringify(a.p)); c.id = novoId(); c.nome = a.p.nome.trim() + " (cópia)";
        a.c.produtos.splice(a.c.produtos.indexOf(a.p) + 1, 0, c); await salvar("Cópia criada logo abaixo do original."); G.fechar(); return depois();
      }
      if (!t.closest("[data-salvar]")) return;
      // confere antes de salvar
      const nome = $("#ed-nome", el).value.trim(), por = numero($("#ed-preco", el).value), de = st.promo ? numero($("#ed-de", el).value) : 0;
      const erro = (msg, alvo) => { aviso(msg); const x = $(alvo, el); if (x) { x.focus(); x.scrollIntoView({ block: "center", behavior: "smooth" }); } };
      if (nome.length < 2) return erro("Dê um nome ao produto.", "#ed-nome");
      if (todos().some(p => p.id !== r.id && igual(p.nome, nome))) return erro("Já existe um produto com esse nome.", "#ed-nome");
      if (st.promo && !(por > 0)) return erro("Na promoção, preencha o preço “Por”.", "#ed-preco");
      if (st.promo && !(de > por)) return erro("O preço “De” precisa ser maior que o “Por”.", "#ed-de");
      r.adicionais.forEach(g => { g.opcoes = g.opcoes.filter(o => String(o.nome || "").trim()); g.opcoes.forEach(o => { o.nome = o.nome.trim(); o.preco = o.preco || 0; }); });
      r.adicionais = r.adicionais.filter(g => g.opcoes.length);
      const semTitulo = r.adicionais.findIndex(g => !String(g.titulo || "").trim());
      if (semTitulo >= 0) { pintaGrupos(); return erro("Dê um título ao grupo de complementos.", `[data-g="${semTitulo}"] [data-k="titulo"]`); }
      r.adicionais.forEach(g => { g.titulo = g.titulo.trim(); g.max = Math.max(1, g.max || 1); g.min = Math.min(g.min || 0, g.opcoes.length); if (g.max < g.min) g.max = g.min; if (!(g.gratis > 0) || semGratis(g)) delete g.gratis; });
      if (!por && !r.adicionais.some(g => g.min > 0 && g.opcoes.some(o => o.preco > 0))) return erro("Coloque o preço (ou um complemento obrigatório com preço).", "#ed-preco");
      Object.assign(r, { nome, descricao: $("#ed-desc", el).value.trim(), preco: por });
      if (st.promo) r.preco_de = de; else delete r.preco_de;
      if ($("#ed-pausa", el).checked) r.pausado = true; else delete r.pausado;
      // lugar no cardápio
      const cat = +$("#ed-cat", el).value;
      if (novo) E.cardapio[cat].produtos.push(r);
      else if (cat !== catAntes) { a.c.produtos.splice(a.c.produtos.indexOf(a.p), 1); E.cardapio[cat].produtos.push(r); }
      else a.c.produtos[a.c.produtos.indexOf(a.p)] = r;
      // a semana guarda os produtos pelo nome
      if (!novo && !igual(nomeAntes, nome)) renomear(nomeAntes, nome);
      await salvar(st.promo && !diasDe("promo", nome).length ? "Salvo. Agora escolha os dias em Promoção e destaques." : novo ? "Produto criado. Já está no cardápio." : "Produto salvo. Já aparece no cardápio."); G.fechar(); depois();
    });
    if (novo) setTimeout(() => $("#ed-nome", el).focus(), 80);
  }

  // =====================================================================
  // LOJA — dados gerais
  // =====================================================================
  const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  P.telas.loja = {
    rotulo: "Loja", icone: ICO.loja, sujo: false,
    montar(el) {
      const l = this.l = JSON.parse(JSON.stringify(E.loja)); this.sujo = false;
      l.bairros = l.bairros || []; l.pagamentos_na_entrega = l.pagamentos_na_entrega || []; l.horarios = l.horarios || [];
      l.aceita_entrega = l.aceita_entrega !== false; l.aceita_retirada = l.aceita_retirada !== false; delete l.aceita_consumo_local; l.pergunta_descartaveis = !!l.pergunta_descartaveis;
      const liga = (k, titulo, sub) => `<label class="liga"><input type="checkbox" data-liga="${k}" ${l[k] ? "checked" : ""}><i></i><span>${titulo}<small>${sub}</small></span></label>`;
      const foto = (k, rot, larga) => `<div class="cp"><span>${rot}</span><div class="foto-campo"><div class="f${larga ? " larga" : ""}" data-previa="${k}">${fotoHtml(l[k])}</div><div class="b"><label class="bt linha mini">Escolher imagem<input type="file" accept="image/*" data-arq="${k}" hidden></label><span class="nota">${larga ? "Versão clara, sem fundo, para o topo marrom." : "Quadrada. Vira também o ícone da aba."}</span></div></div></div>`;
      el.innerHTML = cab({ olho: "Dados gerais", titulo: "Loja", texto: "Nome, WhatsApp que recebe os pedidos, horários, formas de pagamento e taxa de entrega de cada bairro." }) + `<div class="miolo">
        <section class="bloco"><span class="olho">Como a loja aparece</span><h2 class="h2">Sua loja</h2>
          <div class="form2" style="margin-top:18px">
            <label class="cp"><span>Nome da loja</span><input data-campo="nome" value="${esc(l.nome)}" maxlength="60"></label>
            <label class="cp"><span>WhatsApp que recebe os pedidos</span><input data-campo="whatsapp" inputmode="numeric" value="${esc(l.whatsapp)}" placeholder="5569999990000"><small>Só números, com 55 + DDD. É para esse número que o pedido é enviado.</small></label>
            <label class="cp larga"><span>Frase do rodapé</span><input data-campo="descricao" value="${esc(l.descricao || "")}" maxlength="120"></label>
            <label class="cp larga"><span>Endereço (para quem retira)</span><input data-campo="endereco" value="${esc(l.endereco || "")}" maxlength="140"></label>
            <label class="cp"><span>CNPJ (opcional)</span><input data-campo="cnpj" inputmode="numeric" value="${esc(l.cnpj || "")}" placeholder="00.000.000/0001-00" maxlength="20"><small>Aparece no cabeçalho dos relatórios em PDF.</small></label>
            ${foto("logo", "Logo")}${foto("logo_topo", "Logo do topo do site", true)}
          </div></section>
        <section class="bloco"><span class="olho">Como você atende</span><h2 class="h2">Atendimento</h2>
          <div class="ligas" style="margin-top:12px">
            ${liga("aceita_entrega", "Entrega", "O cliente recebe em casa.")}${liga("aceita_retirada", "Retirada", "O cliente busca na loja.")}
            ${liga("pergunta_descartaveis", "Perguntar sobre descartáveis", "Canudo, talher e guardanapo.")}
          </div>
          <div class="form2" style="margin-top:18px">
            <label class="cp"><span>Tempo de entrega</span><input data-campo="tempo_entrega" value="${esc(l.tempo_entrega || "")}" placeholder="30-50 min"></label>
            <label class="cp"><span>Tempo para retirar</span><input data-campo="tempo_retirada" value="${esc(l.tempo_retirada || "")}" placeholder="20-40 min"></label>
            <label class="cp"><span>Pedido mínimo</span><div class="dinheiro"><input data-campo="pedido_minimo" inputmode="decimal" value="${din(l.pedido_minimo)}" placeholder="0,00"></div><small>Vazio = sem valor mínimo.</small></label>
          </div></section>
        <section class="bloco"><span class="olho">Na entrega ou na retirada</span><h2 class="h2">Formas de pagamento</h2>
          <div class="pags" id="pags"></div>
          <form class="anun-novo" id="novo-pag" style="max-width:520px"><label class="cp"><span>Outra forma</span><input placeholder="Ex.: Vale-refeição" maxlength="40"></label><button class="bt linha">Adicionar</button></form></section>
        <section class="bloco"><span class="olho">O site mostra aberto ou fechado sozinho</span><h2 class="h2">Horários</h2>
          <div style="margin-top:12px" id="dias"></div></section>
        <section class="bloco"><span class="olho">${l.bairros.length} bairros atendidos</span><h2 class="h2">Bairros e taxa de entrega</h2>
          <div class="ferramentas"><div class="busca">${ICO.lupa}<input id="b-busca" placeholder="Procurar bairro" aria-label="Procurar bairro"></div><button class="bt linha" data-novo-bairro>${ICO.mais}Novo bairro</button></div>
          <div class="bairros" id="bairros"></div></section>
        <div class="barra-salvar"><button class="bt cara grande" data-salvar-loja>Salvar alterações</button><span id="estado-loja">Nada para salvar.</span></div>
      </div>`;
      const marca = () => { this.sujo = true; $("#estado-loja", el).textContent = "Alterações ainda não salvas."; };
      const pintaPags = () => { $("#pags", el).innerHTML = l.pagamentos_na_entrega.map((p, i) => `<span class="chip">${esc(p)}<button data-tira-pag="${i}" aria-label="Tirar ${esc(p)}">×</button></span>`).join("") || `<span class="nota">Nenhuma forma de pagamento cadastrada.</span>`; };
      const faixa = d => { const h = l.horarios.find(x => x.dia === d); return h && h.faixas && h.faixas.length ? h.faixas[0] : null; };
      const pintaDias = () => { $("#dias", el).innerHTML = DIAS.map(d => { const f = faixa(d); return `<div class="dia${f ? "" : " fechado"}" data-dia="${d}"><b>${d}</b><label class="liga"><input type="checkbox" data-abre ${f ? "checked" : ""}><i></i><span>${f ? "Abre" : "Fechado"}</span></label>
        <div class="horas"><input type="time" data-h="0" value="${f ? f[0] : "10:00"}" aria-label="Abre às"><span>até</span><input type="time" data-h="1" value="${f ? f[1] : "22:00"}" aria-label="Fecha às"></div></div>`; }).join(""); };
      const pintaBairros = () => { const q = $("#b-busca", el).value.trim().toLowerCase();
        $("#bairros", el).innerHTML = l.bairros.map((b, i) => !q || b.nome.toLowerCase().includes(q) ? `<div class="bairro" data-b="${i}"><input class="cx" data-bk="nome" value="${esc(b.nome)}" placeholder="Nome do bairro" aria-label="Bairro"><div class="cp"><div class="dinheiro"><input class="cx" data-bk="taxa" inputmode="decimal" value="${din(b.taxa)}" placeholder="Grátis" aria-label="Taxa"></div></div><button class="ic-bt" data-tira-bairro aria-label="Excluir bairro">${ICO.x}</button></div>` : "").join("") || `<p class="vazio">Nenhum bairro com esse nome.</p>`; };
      pintaPags(); pintaDias(); pintaBairros();
      el.oninput = e => {
        const t = e.target;
        if (t.id === "b-busca") return pintaBairros();
        if (t.dataset.campo) { l[t.dataset.campo] = t.dataset.campo === "pedido_minimo" ? numero(t.value) : t.dataset.campo === "whatsapp" ? t.value.replace(/\D/g, "") : t.value; return marca(); }
        const b = t.closest("[data-b]"); if (b && t.dataset.bk) { const x = l.bairros[+b.dataset.b]; if (t.dataset.bk === "taxa") x.taxa = numero(t.value); else x.nome = t.value; return marca(); }
        const d = t.closest("[data-dia]"); if (d && t.dataset.h) { const f = faixa(d.dataset.dia); if (f) { f[+t.dataset.h] = t.value; marca(); } }
      };
      el.onchange = async e => {
        const t = e.target;
        if (t.dataset.liga) { l[t.dataset.liga] = t.checked; return marca(); }
        if (t.dataset.arq && t.files[0]) { try { l[t.dataset.arq] = await B.foto(t.files[0], 600); $(`[data-previa="${t.dataset.arq}"]`, el).innerHTML = fotoHtml(l[t.dataset.arq]); marca(); } catch (x) { aviso(x.message); } t.value = ""; return; }
        const d = t.closest("[data-dia]");
        if (d && t.dataset.abre !== undefined) {
          let h = l.horarios.find(x => x.dia === d.dataset.dia); if (!h) l.horarios.push(h = { dia: d.dataset.dia, faixas: [] });
          h.faixas = t.checked ? [[$('[data-h="0"]', d).value || "10:00", $('[data-h="1"]', d).value || "22:00"]] : [];
          pintaDias(); marca();
        }
      };
      $("#novo-pag", el).onsubmit = e => { e.preventDefault(); const i = $("input", e.target), v = i.value.trim(); if (!v) return i.focus(); if (!l.pagamentos_na_entrega.some(p => igual(p, v))) l.pagamentos_na_entrega.push(v); i.value = ""; pintaPags(); marca(); };
      el.onclick = async e => {
        const t = e.target, tp = t.closest("[data-tira-pag]");
        if (tp) { l.pagamentos_na_entrega.splice(+tp.dataset.tiraPag, 1); pintaPags(); return marca(); }
        if (t.closest("[data-novo-bairro]")) { $("#b-busca", el).value = ""; l.bairros.unshift({ nome: "", taxa: 0 }); pintaBairros(); marca(); return $('[data-b="0"] [data-bk="nome"]', el).focus(); }
        if (t.closest("[data-tira-bairro]")) { l.bairros.splice(+t.closest("[data-b]").dataset.b, 1); pintaBairros(); return marca(); }
        if (!t.closest("[data-salvar-loja]")) return;
        if (String(l.nome || "").trim().length < 2) return aviso("Coloque o nome da loja.");
        if (l.whatsapp.length < 12) return aviso("O WhatsApp precisa ter 55 + DDD + número.");
        if (!l.aceita_entrega && !l.aceita_retirada) return aviso("Deixe ligada pelo menos uma forma de atender.");
        if (!l.pagamentos_na_entrega.length) return aviso("Cadastre pelo menos uma forma de pagamento.");
        l.nome = l.nome.trim(); l.bairros = l.bairros.filter(b => b.nome.trim()).map(b => ({ nome: b.nome.trim(), taxa: b.taxa || 0 }));
        l.horarios = DIAS.map(d => ({ dia: d, faixas: (l.horarios.find(x => x.dia === d) || { faixas: [] }).faixas }));
        // destaques, banner e pixel são mudados em outras áreas: valem os que estão guardados agora
        ["destaques", "promocoes", "semana_promo", "semana_destaque", "combos", "semana_combo", "pixel_meta"].forEach(k => { l[k] = E.loja[k]; });
        E.loja = P.E.loja = l; await B.salvarLoja(l); this.sujo = false; aviso("Dados da loja salvos. Já valem no site.");
        $("#lado-marca").innerHTML = l.logo_topo ? `<img src="${esc(l.logo_topo)}" alt="${esc(l.nome)}">` : `<b>${esc(l.nome)}</b>`;
        U.pintarMenu(); this.montar(el);
      };
    },
  };
})();
