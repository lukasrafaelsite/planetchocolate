/* Painel da loja — Relatórios: a loja monta o relatório (o que cada linha é e quais colunas aparecem),
   salva o modelo e baixa em PDF com o cabeçalho da loja. */
(function () {
  const P = window.PAINEL, E = P.E, U = P.u;
  const { B, $, $$, esc, brl, r2, ICO, cab, faixaDemo, aviso, confirmar, diaLocal, telFmt, chave, FORMAS, formaDoPedido, caixa, PERIODOS, faixa, vendidos } = U;
  const digitando = () => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
  const CALDA_PATH = "M0 0h390v10c-14 0-16 18-28 18s-12-14-26-14-10 20-26 20-14-22-30-22-12 12-26 12-12-16-28-16-12 22-28 22-14-18-28-18-10 10-24 10-16-14-30-14-12 18-26 18-14-12-28-12-10 8-24 8-14-14-26-14-10 10-22 10V0z";

  // o que cada linha do relatório pode ser, e as colunas que fazem sentido em cada caso
  const GRUPOS = {
    produto: { nome: "Produto", cols: ["categoria", "qtd", "valor", "medio", "pedidos", "parte"], padrao: ["categoria", "qtd", "valor"], itens: true },
    categoria: { nome: "Categoria", cols: ["qtd", "valor", "pedidos", "parte"], padrao: ["qtd", "valor", "parte"], itens: true },
    dia: { nome: "Dia", cols: ["pedidos", "qtd", "valor", "taxa", "ticket"], padrao: ["pedidos", "valor", "ticket"], ordem: "nome" },
    forma: { nome: "Forma de pagamento", cols: ["pedidos", "valor", "ticket", "parte"], padrao: ["pedidos", "valor", "parte"] },
    tipo: { nome: "Tipo de pedido", cols: ["pedidos", "qtd", "valor", "ticket", "parte"], padrao: ["pedidos", "valor", "parte"] },
    bairro: { nome: "Bairro", cols: ["pedidos", "valor", "taxa", "ticket", "parte"], padrao: ["pedidos", "valor", "taxa"] },
    cliente: { nome: "Cliente", cols: ["telefone", "pedidos", "qtd", "valor", "ticket"], padrao: ["telefone", "pedidos", "valor"] },
  };
  const COLS = {
    categoria: { t: "Categoria", f: "txt" }, telefone: { t: "WhatsApp", f: "txt" },
    qtd: { t: "Quantidade", c: "Qtd.", f: "int" }, pedidos: { t: "Pedidos", c: "Ped.", f: "int" },
    valor: { t: "Valor vendido", c: "Vendido", f: "brl" }, medio: { t: "Preço médio", c: "Médio", f: "brl" }, ticket: { t: "Ticket médio", c: "Ticket", f: "brl" }, taxa: { t: "Taxa de entrega", c: "Entrega", f: "brl" },
    parte: { t: "% do total", c: "%", f: "pct" },   // "c" = título curto, usado na tela do celular
  };
  const ORDENS = { valor: "Maior valor", qtd: "Mais unidades", pedidos: "Mais pedidos", nome: "Nome (A a Z)" };
  const TIPOS = { entrega: "Entrega", retirada: "Retirada", local: "Na mesa", balcao: "Balcão" };
  const PADROES = [
    { id: "produtos", nome: "Produtos vendidos", grupo: "produto", cols: ["categoria", "qtd", "valor"] },
    { id: "categorias", nome: "Vendas por categoria", grupo: "categoria", cols: ["qtd", "valor", "parte"] },
    { id: "dias", nome: "Vendas por dia", grupo: "dia", cols: ["pedidos", "valor", "ticket"], ordem: "nome" },
    { id: "formas", nome: "Formas de pagamento", grupo: "forma", cols: ["pedidos", "valor", "parte"] },
  ];
  const arruma = m => {
    const g = GRUPOS[m.grupo] ? m.grupo : "produto", G = GRUPOS[g];
    const cols = (Array.isArray(m.cols) ? m.cols : G.padrao).filter(c => G.cols.includes(c));
    return { id: m.id || "r" + Date.now().toString(36), nome: String(m.nome || "Relatório").slice(0, 60), grupo: g, cols: G.cols.filter(c => cols.includes(c)),
      ordem: ORDENS[m.ordem] ? m.ordem : G.ordem || "valor", limite: [0, 10, 20, 50].includes(+m.limite) ? +m.limite : 0, origem: ["tudo", "site", "balcao"].includes(m.origem) ? m.origem : "tudo",
      cats: Array.isArray(m.cats) ? m.cats.slice(0, 60) : [], total: m.total !== false, resumo: m.resumo !== false,
      per: PERIODOS.some(x => x[0] === m.per) ? m.per : "30", de: m.de || "", ate: m.ate || "" };
  };
  const fmt = (v, f) => f === "brl" ? brl(v || 0) : f === "pct" ? (Math.round((v || 0) * 1000) / 10).toFixed(1).replace(".", ",") + "%" : f === "int" ? String(Math.round(v || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ".") : esc(v || "—");
  const cnpjFmt = t => { const d = String(t || "").replace(/\D/g, ""); return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : String(t || "").trim(); };

  // ---------- a conta ----------
  function categoriasDoCardapio() { return E.cardapio.map(c => c.categoria); }
  function calcular(m, fx) {
    const G = GRUPOS[m.grupo], catDe = {};
    E.cardapio.forEach(c => c.produtos.forEach(p => { if (p.id) catDe["#" + p.id] = c.categoria; catDe[String(p.nome || "").trim().toLowerCase()] = c.categoria; }));
    const categoria = i => i.cat || catDe["#" + i.id] || catDe[String(i.nome || "").trim().toLowerCase()] || "Sem categoria";
    const pedidos = vendidos().filter(p => { const t = new Date(p.quando).getTime(); return t >= fx.ini && t < fx.fim && (m.origem === "site" ? !p.manual : m.origem === "balcao" ? !!p.manual : true); });
    const mapa = new Map(), pega = (k, base) => { let l = mapa.get(k); if (!l) mapa.set(k, l = Object.assign({ k, nome: k, qtd: 0, valor: 0, taxa: 0, ped: new Set() }, base)); return l; };
    const geral = { qtd: 0, valor: 0, taxa: 0, pedidos: 0 }, filtraCat = G.itens && m.cats.length;
    pedidos.forEach(p => {
      const itens = (p.itens || []).map(i => ({ nome: String(i.nome || "").trim(), qtd: +i.qtd || 0, v: (+i.unit || 0) * (+i.qtd || 0), cat: categoria(i) })).filter(x => !filtraCat || m.cats.includes(x.cat));
      const nItens = itens.reduce((s, x) => s + x.qtd, 0);
      if (G.itens) {
        if (!itens.length) return;
        itens.forEach(x => { const l = m.grupo === "produto" ? pega(x.nome + "|" + x.cat, { nome: x.nome, categoria: x.cat }) : pega(x.cat); l.qtd += x.qtd; l.valor += x.v; l.ped.add(chave(p)); geral.valor += x.v; });
        geral.qtd += nItens; geral.pedidos++;
        return;
      }
      let l;
      if (m.grupo === "dia") { const d = diaLocal(p.quando), dt = new Date(p.quando); l = pega(d, { nome: dt.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "") + ", " + dt.toLocaleDateString("pt-BR") }); }
      else if (m.grupo === "forma") { const c = caixa(p), f = c.forma || formaDoPedido(p); l = pega(f, { nome: FORMAS[f] || FORMAS.outro }); }
      else if (m.grupo === "tipo") l = pega(p.tipo || "outro", { nome: TIPOS[p.tipo] || "Outro" });
      else if (m.grupo === "bairro") l = pega(p.endereco && p.endereco.bairro ? p.endereco.bairro : "~", { nome: p.endereco && p.endereco.bairro ? p.endereco.bairro : "Sem entrega (retirada, mesa ou balcão)" });
      else { l = pega(p.tel_d || "~", { nome: p.tel_d ? p.nome : "Sem telefone (balcão)", telefone: p.tel_d ? telFmt(p.tel) : "" }); if (p.tel_d) l.nome = l.ultimo && l.ultimo > p.quando ? l.nome : p.nome; l.ultimo = l.ultimo && l.ultimo > p.quando ? l.ultimo : p.quando; }
      l.qtd += nItens; l.valor += p.total || 0; l.taxa += p.taxa || 0; l.ped.add(chave(p));
      geral.qtd += nItens; geral.valor += p.total || 0; geral.taxa += p.taxa || 0; geral.pedidos++;
    });
    const fecha = l => Object.assign(l, { pedidos: l.ped ? l.ped.size : l.pedidos, medio: l.qtd ? l.valor / l.qtd : 0, parte: geral.valor ? l.valor / geral.valor : 0 }, { ticket: (l.ped ? l.ped.size : l.pedidos) ? l.valor / (l.ped ? l.ped.size : l.pedidos) : 0 });
    let linhas = [...mapa.values()].map(fecha);
    const porNome = (a, b) => m.grupo === "dia" ? (a.k < b.k ? -1 : 1) : a.nome.localeCompare(b.nome, "pt-BR");
    linhas.sort(m.ordem === "nome" ? porNome : (a, b) => (b[m.ordem] - a[m.ordem]) || porNome(a, b));
    let outros = null;
    if (m.limite && linhas.length > m.limite) {
      const resto = linhas.slice(m.limite); linhas = linhas.slice(0, m.limite);
      const peds = new Set(); resto.forEach(l => l.ped.forEach(k => peds.add(k)));
      outros = fecha({ nome: `Outros (${resto.length} ${resto.length === 1 ? "linha" : "linhas"})`, categoria: "", telefone: "", qtd: resto.reduce((s, l) => s + l.qtd, 0), valor: resto.reduce((s, l) => s + l.valor, 0), taxa: resto.reduce((s, l) => s + l.taxa, 0), ped: peds });
    }
    const total = { nome: "Total", categoria: "", telefone: "", qtd: geral.qtd, valor: geral.valor, taxa: geral.taxa, pedidos: geral.pedidos, medio: geral.qtd ? geral.valor / geral.qtd : 0, ticket: geral.pedidos ? geral.valor / geral.pedidos : 0, parte: geral.valor ? 1 : 0 };
    return { linhas, outros, total, geral, nPedidos: pedidos.length };
  }

  // ---------- a folha (é ela que vira o PDF) ----------
  function folha(m, fx) {
    const L = E.loja, G = GRUPOS[m.grupo], r = calcular(m, fx);
    const dados = [L.cnpj ? "CNPJ " + cnpjFmt(L.cnpj) : "", L.endereco || "", L.whatsapp ? "WhatsApp " + telFmt(L.whatsapp) : ""].filter(Boolean);
    const cel = (l, c, soma) => `<td class="${COLS[c].f === "txt" ? "txt" : "num"}">${soma && COLS[c].f === "txt" ? "" : fmt(l[c], COLS[c].f)}</td>`;
    const tr = (l, cls, n) => `<tr class="${cls || ""}"><td class="pos num">${n || ""}</td><td class="nome">${esc(l.nome)}</td>${m.cols.map(c => cel(l, c, !!cls)).join("")}</tr>`;
    const vazio = !r.linhas.length;
    return `<article class="folha" id="folha">
      <header class="folha-cab">
        <div class="folha-marca">${L.logo_topo ? `<img src="${esc(L.logo_topo)}" alt="${esc(L.nome)}">` : `<b>${esc(L.nome)}</b>`}</div>
        <div class="folha-tit"><span>Relatório</span><h2>${esc(m.nome)}</h2><p>${esc(fx.texto)}</p></div>
        <svg class="folha-calda" viewBox="0 0 390 34" preserveAspectRatio="none" aria-hidden="true"><path d="${CALDA_PATH}"/></svg>
      </header>
      <div class="folha-dados"><b>${esc(L.nome)}</b>${dados.map(d => `<span>${esc(d)}</span>`).join("")}</div>
      ${m.resumo ? `<div class="folha-resumo">
        <div><span>Vendido</span><b>${brl(r.geral.valor)}</b></div>
        <div><span>Itens</span><b>${fmt(r.geral.qtd, "int")}</b></div>
        <div><span>Pedidos</span><b>${fmt(r.geral.pedidos, "int")}</b></div>
        <div><span>Ticket médio</span><b>${brl(r.geral.pedidos ? r.geral.valor / r.geral.pedidos : 0)}</b></div></div>` : ""}
      ${vazio ? `<p class="folha-vazio"><b>Nenhuma venda neste período</b>Troque o período ou os filtros do relatório.</p>` : `<div class="folha-rola"><table class="folha-tab">
        <thead><tr><th class="pos"></th><th class="nome">${esc(G.nome)}</th>${m.cols.map(c => `<th class="${COLS[c].f === "txt" ? "txt" : "num"}">${COLS[c].c ? `<span class="longo">${COLS[c].t}</span><span class="curto">${COLS[c].c}</span>` : COLS[c].t}</th>`).join("")}</tr></thead>
        <tbody>${r.linhas.map((l, i) => tr(l, "", i + 1)).join("")}${r.outros ? tr(r.outros, "outros") : ""}${m.total ? tr(r.total, "total") : ""}</tbody></table></div>`}
    </article>`;
  }

  // Salvar em PDF: abre a impressão do navegador só com a folha. O destino "Salvar como PDF" gera o arquivo.
  // A página não tem margem (assim o navegador não imprime data, título nem endereço); o respiro vem da moldura.
  function imprimir(nome) {
    const original = $("#folha"); if (!original) return;
    let area = $("#impressao"); if (!area) { area = document.createElement("div"); area.id = "impressao"; document.body.appendChild(area); }
    area.innerHTML = `<table class="pagina"><thead><tr><td></td></tr></thead><tbody><tr><td></td></tr></tbody><tfoot><tr><td></td></tr></tfoot></table>`;
    const copia = original.cloneNode(true); copia.removeAttribute("id"); $(".pagina > tbody td", area).appendChild(copia);
    const titulo = document.title, raiz = document.documentElement;
    const limpar = () => { document.title = titulo; raiz.classList.remove("imprimindo"); area.innerHTML = ""; window.removeEventListener("afterprint", limpar); };
    window.addEventListener("afterprint", limpar);
    document.title = nome.replace(/[\\/:*?"<>|]+/g, "-"); raiz.classList.add("imprimindo");
    Promise.all($$("img", copia).map(i => i.complete ? 0 : new Promise(ok => { i.onload = i.onerror = ok; setTimeout(ok, 2500); })))
      .then(() => (document.fonts && document.fonts.ready) || 0).then(() => setTimeout(() => window.print(), 60));
  }

  // =====================================================================
  // RELATÓRIOS
  // =====================================================================
  P.telas.relatorios = {
    rotulo: "Relatórios", icone: ICO.relatorios, id: "", m: null, mudou: false, aberto: null,
    modelos() { const s = (E.fin || {}).relatorios; return (Array.isArray(s) && s.length ? s : PADROES).map(arruma); },
    escolher(id) { const l = this.modelos(); this.m = JSON.parse(JSON.stringify(l.find(x => x.id === id) || l[0])); this.id = this.m.id; this.mudou = false; },
    async guardar(lista) { await B.salvarRelatorios(lista); E.fin = E.fin || {}; E.fin.relatorios = lista; },
    montar(el) {
      if (!this.m || (!this.mudou && !this.modelos().some(x => x.id === this.id))) this.escolher(this.id);
      if (this.aberto === null) this.aberto = window.innerWidth > 980;
      const m = this.m, G = GRUPOS[m.grupo], lista = this.modelos(), salvo = lista.some(x => x.id === m.id), fx = faixa(m.per, m.de, m.ate);
      const liga = (attr, on, titulo, sub) => `<label class="liga"><input type="checkbox" ${attr} ${on ? "checked" : ""}><i></i><span>${titulo}${sub ? `<small>${sub}</small>` : ""}</span></label>`;
      const cats = [...new Set(categoriasDoCardapio().concat(m.cats))];
      el.innerHTML = cab({
        olho: "Vendas do período", titulo: "Relatórios",
        texto: "Monte o relatório do seu jeito: escolha o que cada linha mostra e quais colunas aparecem. O PDF sai com o cabeçalho da loja.",
        acoes: `<button class="bt cara" data-pdf>${ICO.baixar}Baixar em PDF</button>`,
      }) + `<div class="miolo">${faixaDemo()}
        <div class="rel-modelos" role="tablist" aria-label="Relatórios salvos">${lista.map(x => `<button role="tab" data-modelo="${esc(x.id)}" class="${x.id === m.id ? "on" : ""}" aria-selected="${x.id === m.id}">${esc(x.id === m.id ? m.nome : x.nome)}</button>`).join("")}${salvo ? "" : `<button role="tab" class="on" aria-selected="true">${esc(m.nome)}</button>`}<button class="novo" data-novo>${ICO.mais}Novo relatório</button></div>
        <div class="rel">
          <details class="rel-monta" ${this.aberto ? "open" : ""}><summary><span class="olho">Personalizar</span><b>O que aparece neste relatório</b><em></em></summary>
            <div class="pilha">
              <label class="cp"><span>Nome do relatório</span><input id="r-nome" value="${esc(m.nome)}" maxlength="60"></label>
              <div class="cp"><span>Período</span><div class="seg quebra" role="group" aria-label="Período">${PERIODOS.map(([k, t]) => `<button type="button" data-per="${k}" class="${k === m.per ? "on" : ""}">${t}</button>`).join("")}</div>
                ${m.per === "datas" ? `<div class="rel-datas"><input type="date" id="r-de" aria-label="De" value="${esc(m.de || diaLocal(fx.ini))}" max="${diaLocal(Date.now())}"><span>até</span><input type="date" id="r-ate" aria-label="Até" value="${esc(m.ate || diaLocal(fx.fim - 1))}" max="${diaLocal(Date.now())}"></div>` : ""}</div>
              <div class="cp"><span>Cada linha é</span><div class="escolhas">${Object.entries(GRUPOS).map(([k, g]) => `<button type="button" data-grupo="${k}" class="${k === m.grupo ? "on" : ""}">${g.nome}</button>`).join("")}</div></div>
              <div class="cp"><span>Colunas que aparecem</span><div class="rel-cols">${G.cols.map(c => liga(`data-col="${c}"`, m.cols.includes(c), COLS[c].t)).join("")}</div></div>
              <div class="par">
                <label class="cp"><span>Ordem</span><select id="r-ordem">${Object.entries(ORDENS).map(([k, t]) => `<option value="${k}" ${k === m.ordem ? "selected" : ""}>${k === "nome" && m.grupo === "dia" ? "Data" : t}</option>`).join("")}</select></label>
                <label class="cp"><span>Quantas linhas</span><select id="r-limite">${[[0, "Todas"], [10, "As 10 primeiras"], [20, "As 20 primeiras"], [50, "As 50 primeiras"]].map(([k, t]) => `<option value="${k}" ${k === m.limite ? "selected" : ""}>${t}</option>`).join("")}</select></label>
              </div>
              <label class="cp"><span>Vendas de onde</span><select id="r-origem">${[["tudo", "Site e balcão"], ["site", "Só do site"], ["balcao", "Só do balcão"]].map(([k, t]) => `<option value="${k}" ${k === m.origem ? "selected" : ""}>${t}</option>`).join("")}</select></label>
              ${G.itens ? `<div class="cp"><span>Categorias</span><div class="escolhas miudas"><button type="button" data-cat="" class="${m.cats.length ? "" : "on"}">Todas</button>${cats.map(c => `<button type="button" data-cat="${esc(c)}" class="${m.cats.includes(c) ? "on" : ""}">${esc(c)}</button>`).join("")}</div></div>` : ""}
              <div class="rel-cols">${liga("data-liga=\"resumo\"", m.resumo, "Números no topo", "Vendido, itens, pedidos e ticket médio.")}${liga("data-liga=\"total\"", m.total, "Linha de total", "Soma no fim da tabela.")}</div>
              <div class="rel-acoes"><button class="bt choc" data-salvar>${salvo ? "Salvar relatório" : "Salvar este relatório"}</button>${salvo ? `<button class="bt linha" data-copia>Salvar como novo</button>` : ""}${salvo && lista.length > 1 ? `<button class="bt perigo" data-excluir>Excluir</button>` : ""}</div>
              <p class="nota" id="r-estado">${this.mudou ? "Você mudou este relatório e ainda não salvou." : salvo ? "Salvo. Fica guardado para a próxima vez." : ""}</p>
            </div></details>
          <div class="rel-previa" id="rel-previa">${folha(m, fx)}</div>
        </div></div>`;
      const mexeu = () => { this.mudou = true; };
      const refaz = () => { const y = window.scrollY; this.montar(el); window.scrollTo(0, y); };
      $("details", el).ontoggle = e => { this.aberto = e.target.open; };
      el.oninput = e => { if (e.target.id === "r-nome") { m.nome = e.target.value.slice(0, 60) || "Relatório"; mexeu(); const h = $("#folha h2", el), aba = $(".rel-modelos .on", el), st = $("#r-estado", el); if (h) h.textContent = m.nome; if (aba) aba.textContent = m.nome; if (st) st.textContent = "Você mudou este relatório e ainda não salvou."; } };
      el.onchange = e => {
        const t = e.target;
        if (t.id === "r-nome") return;
        if (t.id === "r-de" || t.id === "r-ate") { m.de = $("#r-de", el).value; m.ate = $("#r-ate", el).value; }
        else if (t.id === "r-ordem") m.ordem = t.value;
        else if (t.id === "r-limite") m.limite = +t.value;
        else if (t.id === "r-origem") m.origem = t.value;
        else if (t.dataset.col) { const tem = new Set(m.cols); if (t.checked) tem.add(t.dataset.col); else tem.delete(t.dataset.col); m.cols = G.cols.filter(c => tem.has(c)); }
        else if (t.dataset.liga) m[t.dataset.liga] = t.checked;
        else return;
        mexeu(); refaz();
      };
      el.onclick = async e => {
        const t = e.target, b = sel => t.closest(sel);
        if (b("[data-pdf]")) return imprimir(`${m.nome} - ${fx.texto}`);
        const mod = b("[data-modelo]");
        if (mod) { if (mod.dataset.modelo === m.id) return; this.escolher(mod.dataset.modelo); return refaz(); }
        if (b("[data-novo]")) { this.m = arruma({ id: "r" + Date.now().toString(36), nome: "Novo relatório", grupo: "produto", per: m.per, de: m.de, ate: m.ate }); this.id = this.m.id; this.mudou = true; this.aberto = true; refaz(); const i = $("#r-nome", el); if (i) { i.focus(); i.select(); } return; }
        const per = b("[data-per]"); if (per) { m.per = per.dataset.per; mexeu(); return refaz(); }
        const gr = b("[data-grupo]");
        if (gr) { if (gr.dataset.grupo === m.grupo) return; m.grupo = gr.dataset.grupo; m.cols = GRUPOS[m.grupo].padrao.slice(); m.ordem = GRUPOS[m.grupo].ordem || "valor"; if (!GRUPOS[m.grupo].itens) m.cats = []; mexeu(); return refaz(); }
        const ct = b("[data-cat]");
        if (ct) { const c = ct.dataset.cat; m.cats = !c ? [] : m.cats.includes(c) ? m.cats.filter(x => x !== c) : m.cats.concat(c); mexeu(); return refaz(); }
        try {
          if (b("[data-salvar]")) {
            if (!m.nome.trim()) return aviso("Dê um nome ao relatório.");
            const nova = lista.some(x => x.id === m.id) ? lista.map(x => x.id === m.id ? arruma(m) : x) : lista.concat(arruma(m));
            await this.guardar(nova); this.mudou = false; aviso("Relatório salvo."); return refaz();
          }
          if (b("[data-copia]")) {
            const base = m.nome.replace(/ \(cópia\)$/, ""), copia = arruma(Object.assign({}, m, { id: "r" + Date.now().toString(36), nome: (lista.some(x => x.nome === m.nome) ? base + " (cópia)" : m.nome).slice(0, 60) }));
            await this.guardar(lista.concat(copia)); this.m = copia; this.id = copia.id; this.mudou = false; aviso("Salvo como um relatório novo."); return refaz();
          }
          if (b("[data-excluir]")) {
            if (!await confirmar({ titulo: `Excluir “${m.nome}”?`, texto: "Só o modelo do relatório é apagado. As vendas continuam guardadas.", sim: "Excluir", perigo: true })) return;
            await this.guardar(lista.filter(x => x.id !== m.id)); this.m = null; this.id = ""; aviso("Relatório excluído."); return refaz();
          }
        } catch (x) { aviso("Não deu para salvar agora. Confira a internet e tente de novo."); }
      };
    },
    // chegou venda nova: só a folha é refeita, para não atrapalhar quem está montando o relatório
    atualizar(el, mudou) { if (!mudou || !this.m) return; const alvo = $("#rel-previa", el); if (alvo) alvo.innerHTML = folha(this.m, faixa(this.m.per, this.m.de, this.m.ate)); },
  };
})();
