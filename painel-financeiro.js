/* Painel da loja — Financeiro: o que entrou e por onde, o que falta receber, venda feita fora do site e a ligação com o Asaas. */
(function () {
  const P = window.PAINEL, E = P.E, U = P.u;
  const { B, $, $$, esc, brl, r2, ICO, CALDA, faixaDemo, aviso, gaveta, confirmar, quando, hm, diaLocal, telFmt, precoMinimo, chave, FORMAS, formaDoPedido, caixa, PERIODOS, faixa } = U;
  const digitando = () => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
  const COR = { pix_site: "#E3A75A", pix_cnpj: "#2E9C91", credito: "#7B3F1E", debito: "#4B2414", cartao: "#A8623A", dinheiro: "#2A7B4B", outro: "#B9A594" };
  const ORDEM_FORMAS = ["pix_site", "pix_cnpj", "credito", "debito", "cartao", "dinheiro", "outro"];
  const NO_BALCAO = ["dinheiro", "pix_cnpj", "credito", "debito", "outro"];   // formas que a loja escolhe ao lançar uma venda
  const ETAPA = { recebido: "pedido recebido", producao: "em produção", motoboy: "saiu / pronto", entregue: "entregue" };
  const lerValor = t => { const v = parseFloat(String(t || "").replace(/[^\d,.]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return isFinite(v) ? r2(v) : 0; };
  const din = v => v ? r2(v).toFixed(2).replace(".", ",") : "";
  const pino = f => `<span class="pino"><i style="background:${COR[f] || COR.outro}"></i>${esc(FORMAS[f] || FORMAS.outro)}</span>`;
  const agoraLocal = t => { const d = new Date(t || Date.now()); return `${diaLocal(d)}T${U.p2(d.getHours())}:${U.p2(d.getMinutes())}`; };
  const resumoItens = p => (p.itens || []).map(i => `${i.qtd}x ${i.nome}`).join(", ");

  // =====================================================================
  // FINANCEIRO
  // =====================================================================
  P.telas.financeiro = {
    rotulo: "Financeiro", icone: ICO.financeiro, per: "hoje", de: "", ate: "", mostrar: 60, vez: 0,
    montar(el) {
      const fx = faixa(this.per, this.de, this.ate), todos = E.pedidos.map(p => ({ p, c: caixa(p) }));
      const entradas = todos.filter(x => x.c.estado === "recebido" && new Date(x.c.quando) >= fx.ini && new Date(x.c.quando) < fx.fim).sort((a, b) => a.c.quando < b.c.quando ? 1 : -1);
      const total = entradas.reduce((s, x) => s + x.c.valor, 0), [reais, cent] = r2(total).toFixed(2).split(".");
      const porForma = {}; entradas.forEach(x => { const f = porForma[x.c.forma] || (porForma[x.c.forma] = { v: 0, n: 0 }); f.v += x.c.valor; f.n++; });
      const formas = ORDEM_FORMAS.filter(f => porForma[f]).sort((a, b) => porForma[b].v - porForma[a].v);
      const receber = todos.filter(x => (x.c.estado === "pix" || x.c.estado === "aberto") && Date.now() - new Date(x.p.quando) < 60 * 864e5).sort((a, b) => a.p.quando < b.p.quando ? 1 : -1);
      const faltam = receber.reduce((s, x) => s + x.c.valor, 0);
      const conferir = todos.filter(x => x.c.estado === "devolver" || x.c.dobrado);
      const a = (E.fin || {}).asaas || {}, rotulo = this.per === "datas" ? fx.texto : PERIODOS.find(x => x[0] === this.per)[1].toLowerCase();
      // extrato separado por dia
      const visiveis = entradas.slice(0, this.mostrar), dias = [];
      visiveis.forEach(x => { const d = diaLocal(x.c.quando); let g = dias[dias.length - 1]; if (!g || g.d !== d) dias.push(g = { d, t: x.c.quando, lista: [] }); g.lista.push(x); });
      const somaDia = {}; entradas.forEach(x => { const d = diaLocal(x.c.quando); somaDia[d] = (somaDia[d] || 0) + x.c.valor; });
      const linha = (x, acao) => `<button class="fin-ln" data-k="${esc(chave(x.p))}">
          <time class="num">${acao ? esc(U.dm(x.p.quando)) : hm(x.c.quando)}</time>
          <span class="quem">${x.p.manual ? "Balcão" : "Nº " + esc(x.p.numero)} · ${esc(x.p.nome)}<small>${acao ? esc(acao) : esc(resumoItens(x.p))}</small></span>
          ${pino(x.c.forma)}<b class="valor num">${brl(x.c.valor)}</b></button>`;

      el.innerHTML = `<header class="cab"><div class="ini-topo">
          <div><span class="olho">Recebido · ${esc(rotulo)}</span>
            <b class="valorzao num"><small>R$</small>${reais.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}<sup>,${cent}</sup></b>
            <p class="hoje-meta"><b>${entradas.length}</b> ${entradas.length === 1 ? "entrada" : "entradas"} · falta receber <b>${brl(faltam)}</b>${a.ok && a.saldo !== undefined && a.saldo !== null ? ` · saldo no Asaas <b>${brl(+a.saldo)}</b>` : ""}</p></div>
          <div class="fin-lado">
            <div class="seg rola escura" role="group" aria-label="Período">${PERIODOS.map(([k, t]) => `<button data-per="${k}" class="${k === this.per ? "on" : ""}">${t}</button>`).join("")}</div>
            ${this.per === "datas" ? `<div class="fin-datas"><input type="date" id="f-de" aria-label="De" value="${esc(this.de || diaLocal(fx.ini))}" max="${diaLocal(Date.now())}"><span>até</span><input type="date" id="f-ate" aria-label="Até" value="${esc(this.ate || diaLocal(fx.fim - 1))}" max="${diaLocal(Date.now())}"></div>` : ""}
            <button class="bt cara" data-lancar>${ICO.mais}Lançar venda</button>
          </div>
        </div>${CALDA}</header>
        <div class="miolo">${faixaDemo()}
          ${conferir.length ? `<section class="bloco"><span class="olho">Precisa da sua atenção</span><h2 class="h2">Conferir</h2>
            ${conferir.map(x => `<div class="fin-alerta"><b>Nº ${esc(x.p.numero)} · ${esc(x.p.nome)}</b><span>${x.c.estado === "devolver"
              ? `Este pedido foi cancelado, mas o Pix de ${brl(x.c.valor)} já tinha caído. Devolva o valor pelo aplicativo do Asaas.`
              : `Você deu baixa em ${esc((FORMAS[x.c.forma] || "").toLowerCase())} e o cliente também pagou ${brl(x.c.dobrado)} pelo Pix do site. Devolva um dos dois.`}</span></div>`).join("")}</section>` : ""}
          <section class="bloco"><span class="olho">${esc(fx.texto)}</span><h2 class="h2">Por onde o dinheiro entrou</h2>
            ${total ? `<div class="reparte" role="img" aria-label="Divisão do recebido por forma de pagamento">${formas.map(f => `<i style="--p:${(porForma[f].v / total).toFixed(4)};background:${COR[f]}" title="${esc(FORMAS[f])}: ${brl(porForma[f].v)}"></i>`).join("")}</div>
              <div class="formas">${formas.map(f => `<div class="forma-ln"><i style="background:${COR[f]}"></i><span>${esc(FORMAS[f])}<small>${porForma[f].n} ${porForma[f].n === 1 ? "entrada" : "entradas"}</small></span><em class="num">${Math.round(porForma[f].v / total * 100)}%</em><b class="num">${brl(porForma[f].v)}</b></div>`).join("")}</div>`
              : `<p class="vazio"><b>Nada recebido ${this.per === "hoje" ? "hoje ainda" : "neste período"}</b>Pedido entregue entra aqui sozinho, na forma de pagamento que o cliente escolheu. Venda feita fora do site você lança no botão “Lançar venda”.</p>`}
          </section>
          ${receber.length ? `<section class="bloco"><span class="olho">Ainda não entrou · ${brl(faltam)}</span><h2 class="h2">A receber</h2>
            <div class="fin-lista">${receber.slice(0, 40).map(x => linha(x, x.c.estado === "pix" ? "esperando o Pix pelo site" : x.c.andamento ? ETAPA[x.p.status] || "em andamento" : "marcado como não recebido")).join("")}</div>
            <p class="nota" style="margin-top:14px">Toque num pedido para dar baixa e dizer como o dinheiro entrou. O Pix pelo site dá baixa sozinho quando o pagamento cai.</p></section>` : ""}
          <section class="bloco"><span class="olho">${entradas.length} ${entradas.length === 1 ? "entrada" : "entradas"} · ${esc(fx.texto)}</span><h2 class="h2">Entradas</h2>
            ${dias.length ? dias.map(g => `<h3 class="dia-cab"><span>${new Date(g.t).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span><b class="num">${brl(somaDia[g.d])}</b></h3>
              <div class="fin-lista">${g.lista.map(x => linha(x)).join("")}</div>`).join("") + (entradas.length > visiveis.length ? `<button class="bt linha" data-mais style="margin-top:20px">Mostrar mais ${Math.min(60, entradas.length - visiveis.length)}</button>` : "")
              : `<p class="vazio"><b>Sem entradas ${this.per === "hoje" ? "hoje" : "no período"}</b>Troque o período lá em cima para ver outros dias.</p>`}
          </section>
          <section class="bloco" id="fin-asaas"></section>
        </div>`;
      this.pintaAsaas(el);
      if (B.modo === "banco" && a.ligado && a.ok === true && !a.pendente && (!a.saldo_em || Date.now() - new Date(a.saldo_em) > 120000) && Date.now() - (this.pediuSaldo || 0) > 60000) { this.pediuSaldo = Date.now(); this.conferirAsaas(el, true); }
      else if (a.pendente) this.conferirAsaas(el);

      el.onchange = e => {
        if (e.target.id === "f-de" || e.target.id === "f-ate") { this.de = $("#f-de", el).value; this.ate = $("#f-ate", el).value; this.mostrar = 60; this.montar(el); }
        else if (e.target.id === "asaas-pix") this.ligarPixSite(el, e.target.checked);
      };
      el.onclick = async e => {
        const t = e.target, per = t.closest("[data-per]");
        if (per) { this.per = per.dataset.per; this.mostrar = 60; return this.montar(el); }
        if (t.closest("[data-mais]")) { this.mostrar += 60; return this.montar(el); }
        if (t.closest("[data-lancar]")) return abrirVenda(() => this.montar(el));
        const ln = t.closest(".fin-ln[data-k]"); if (ln) { const p = E.pedidos.find(x => chave(x) === ln.dataset.k); if (p) abrirBaixa(p, () => this.montar(el)); return; }
        if (t.closest("[data-asaas-conferir]")) return this.conferirAsaas(el, true);
        if (t.closest("[data-asaas-criar]")) {
          if (!await confirmar({ titulo: "Criar chave Pix no Asaas?", texto: "O Asaas cria uma chave aleatória na sua conta. É por ela que o Pix dos pedidos vai entrar.", sim: "Criar chave" })) return;
          try { E.fin.asaas = await B.asaasCriarChave(); } catch (x) { return aviso("Não deu para pedir a chave agora. Tente de novo."); }
          this.pintaAsaas(el); return this.conferirAsaas(el);
        }
        if (t.closest("[data-asaas-tirar]")) {
          if (!await confirmar({ titulo: "Desligar o Asaas?", texto: "A chave é apagada do banco e o site para de oferecer Pix na hora. Os pedidos e os valores já recebidos continuam aqui.", sim: "Desligar", perigo: true })) return;
          try { E.fin.asaas = await B.asaasChave(""); E.loja.pix_site = false; aviso("Asaas desligado."); } catch (x) { return aviso("Não deu para desligar. Tente de novo."); }
          return this.montar(el);
        }
      };
    },

    // ---------- receber pelo site: ligação com o Asaas ----------
    pintaAsaas(el) {
      const alvo = $("#fin-asaas", el); if (!alvo) return;
      const comBanco = B.modo === "banco", a = (E.fin || {}).asaas || {}, pixLigado = !!E.loja.pix_site && !!a.chave_pix;
      const campo = (rot, bt) => `<form class="pixel-linha" id="form-asaas"><label class="cp"><span>${rot}</span><input id="asaas-chave" autocomplete="off" spellcheck="false" maxlength="400" placeholder="Começa com $aact_" ${comBanco ? "" : "disabled"}><small>No Asaas: menu da conta → Integrações → Chaves de API → Gerar nova chave. Copie a chave inteira e cole aqui. Ela fica guardada só no banco de dados.</small></label><button class="bt cara" ${comBanco ? "" : "disabled"}>${bt}</button></form>`;
      let corpo;
      if (comBanco && (E.fin || {}).faltaSql) corpo = `<p class="estado ruim"><span>Falta atualizar o banco de dados: rode o arquivo banco/financeiro.sql no Editor SQL do Supabase. Depois disso o Asaas, o lançamento de vendas e os relatórios salvos passam a funcionar.</span></p>`;
      else if (!comBanco) corpo = campo("Chave de API do Asaas", "Ligar o Asaas") + `<p class="estado"><span>A chave do Asaas só pode ficar guardada no banco de dados, nunca no site. Este campo libera quando o banco estiver ligado.</span></p>`;
      else if (!a.ligado) corpo = campo("Chave de API do Asaas", "Ligar o Asaas") + `<p class="estado"><span>Sem Asaas: o cliente paga na entrega, como hoje. Com o Asaas ligado, o site passa a oferecer Pix na hora e o pedido já chega pago.</span></p>`;
      else if (a.pendente && a.ok !== true) corpo =`<p class="estado conferindo"><span>Conferindo a chave com o Asaas…</span></p>`;
      else if (a.ok === false) corpo = `<p class="estado ruim"><span>O Asaas não aceitou a chave (final ${esc(a.final)}): “${esc(a.erro || "sem resposta")}”</span></p>` + campo("Colar outra chave", "Trocar a chave") + `<p class="nota" style="margin-top:12px"><button type="button" class="bt fantasma mini" data-asaas-conferir>Tentar de novo com a mesma chave</button><button type="button" class="bt perigo mini" data-asaas-tirar>Desligar o Asaas</button></p>`;
      else corpo = `<p class="estado ok"><span>Asaas ligado (chave final ${esc(a.final)})${a.ambiente === "teste" ? " · <b>ambiente de teste</b>: o dinheiro aqui é de mentira" : ""}.</span></p>
          <div class="asaas-saldo"><div><span class="olho">Saldo na conta Asaas</span><b class="num">${a.saldo === undefined || a.saldo === null ? "—" : brl(+a.saldo)}</b><small>${a.pendente ? "atualizando…" : a.saldo_em ? "atualizado " + quando(a.saldo_em) : ""}</small></div>
            <button type="button" class="bt linha mini" data-asaas-conferir ${a.pendente ? "disabled" : ""}>Atualizar</button></div>
          ${a.chave_pix ? `<label class="liga" style="margin-top:22px"><input type="checkbox" id="asaas-pix" ${pixLigado ? "checked" : ""}><i></i><span>Oferecer Pix na hora no site<small>${pixLigado ? "Ligado: ao finalizar, o cliente pode pagar por Pix e o pedido chega aqui como pago." : "Desligado: o cliente só escolhe formas de pagar na entrega."}</small></span></label>`
            : `<p class="estado ruim" style="margin-top:18px"><span>${esc(a.chave_aviso || "Sua conta Asaas ainda não tem chave Pix ativa. Sem ela não dá para gerar o Pix dos pedidos.")} <button type="button" class="bt fantasma mini" data-asaas-criar ${a.pendente ? "disabled" : ""}>Criar chave Pix no Asaas</button><button type="button" class="bt fantasma mini" data-asaas-conferir ${a.pendente ? "disabled" : ""}>Conferir de novo</button></span></p>`}
          <p class="nota" style="margin-top:18px;max-width:72ch">O Pix cai direto na sua conta Asaas, que cobra a tarifa dela por Pix recebido. O site pergunta ao Asaas se o pagamento caiu e dá baixa sozinho. <button type="button" class="bt perigo mini" data-asaas-tirar>Desligar o Asaas</button></p>`;
      alvo.innerHTML = `<span class="olho">Receber pelo site</span><h2 class="h2">Asaas</h2>${corpo}`;
      const f = $("#form-asaas", alvo);
      if (f) f.onsubmit = async e => {
        e.preventDefault(); const v = $("#asaas-chave", alvo).value.trim();
        if (v.length < 20 || !/^\$aact_/.test(v)) return aviso("Cole a chave inteira. Ela é comprida e começa com $aact_.");
        try { E.fin = E.fin || {}; E.fin.asaas = await B.asaasChave(v); } catch (x) { return aviso("Não deu para guardar a chave. Tente de novo."); }
        this.pintaAsaas(el); this.conferirAsaas(el);
      };
    },
    // o Asaas responde em um ou dois segundos: o painel espera a resposta e mostra
    async conferirAsaas(el, pedirDeNovo) {
      const minha = ++this.vez;
      const colando = () => (document.activeElement || {}).id === "asaas-chave";
      try { if (pedirDeNovo) { E.fin = await B.fin(true); if (!colando()) this.pintaAsaas(el); } } catch (x) { return; }
      for (let i = 0; i < 30 && minha === this.vez && ((E.fin || {}).asaas || {}).pendente; i++) {
        await new Promise(r => setTimeout(r, 1300));
        if (!el.isConnected || !$("#fin-asaas", el) || minha !== this.vez) return;
        try { E.fin = await B.fin(); } catch (x) { return; }
        if (!colando()) this.pintaAsaas(el);
      }
      // saldo novo também aparece lá em cima
      if (minha === this.vez && $("#fin-asaas", el) && !digitando() && !$("#camada").children.length) { const y = window.scrollY; this.montar(el); window.scrollTo(0, y); }
    },
    async ligarPixSite(el, ligar) {
      E.loja.pix_site = !!ligar;
      try { await B.salvarLoja(E.loja); aviso(ligar ? "Pix na hora ligado no site." : "Pix na hora desligado."); } catch (x) { E.loja.pix_site = !ligar; aviso("Não deu para salvar. Tente de novo."); }
      this.pintaAsaas(el);
    },
    atualizar(el, mudou) { if (mudou && !digitando() && !$("#camada").children.length) { const y = window.scrollY; this.montar(el); window.scrollTo(0, y); } },
  };

  // ---------- dar baixa: como o dinheiro deste pedido entrou ----------
  function abrirBaixa(p, depois) {
    const c = caixa(p), k = chave(p), recebido = c.estado === "recebido";
    const opcoes = ORDEM_FORMAS.filter(f => f !== "pix_site" || c.forma === "pix_site");
    const explica = c.estado === "pix" ? "O cliente escolheu pagar por Pix no site e o pagamento ainda não caiu. Quando cair, a baixa é automática. Se ele pagou de outro jeito, marque aqui."
      : c.auto ? "Pedido entregue conta como recebido na forma que o cliente escolheu no site. Se entrou de outro jeito (maquininha, Pix no CNPJ), troque aqui."
      : recebido && p.fin && p.fin.forma === "pix_site" ? `Pago pelo Pix do site${c.liquido ? `. Depois da tarifa do Asaas ficaram ${brl(c.liquido)}` : ""}.`
      : recebido ? `Baixa feita ${p.fin && p.fin.por ? "por " + p.fin.por + " " : ""}${quando(c.quando)}.`
      : "Diga como o dinheiro deste pedido entrou.";
    const g = gaveta({
      olho: p.manual ? "Venda no balcão" : `Pedido nº ${p.numero} · ${quando(p.quando)}`, titulo: p.nome,
      corpo: `<ul class="hist" style="margin-top:-14px">${(p.itens || []).map(i => `<li><div><span>${esc(i.qtd)}x ${esc(i.nome)}</span><b class="num">${brl((i.unit || 0) * i.qtd)}</b></div></li>`).join("")}
          ${p.taxa ? `<li><div><span>Taxa de entrega</span><b class="num">${brl(p.taxa)}</b></div></li>` : ""}<li><div><span><b>Total do pedido</b></span><b class="num">${brl(p.total)}</b></div></li></ul>
        <p class="nota" style="margin:18px 0 20px">${esc(explica)}</p>
        <div class="pilha">
          <div class="cp"><span>Como entrou</span><div class="escolhas" id="bx-formas">${opcoes.map(f => `<button type="button" data-forma="${f}" class="${f === c.forma ? "on" : ""}"><i style="background:${COR[f]}"></i>${esc(FORMAS[f])}</button>`).join("")}</div></div>
          <label class="cp"><span>Valor recebido</span><div class="dinheiro"><input id="bx-valor" inputmode="decimal" value="${din(c.valor)}"></div><small>Diferente do total só se você deu desconto ou cobrou a mais.</small></label>
        </div>`,
      pe: `<button class="bt cara" data-salvar>${recebido ? "Salvar" : "Dar baixa"}</button>${recebido && !p.manual ? `<button class="bt fantasma" data-aberto>Não recebi</button>` : ""}${p.manual ? `<button class="bt perigo" data-apagar>Apagar venda</button>` : ""}`,
    });
    let forma = c.forma;
    const feito = async (msg) => { await U.lerMovimento(); U.pintarMenu(); g.fechar(); depois(); aviso(msg); };
    g.el.addEventListener("click", async e => {
      const f = e.target.closest("[data-forma]");
      if (f) { forma = f.dataset.forma; $$("[data-forma]", g.el).forEach(b => b.classList.toggle("on", b === f)); return; }
      try {
        if (e.target.closest("[data-salvar]")) {
          const valor = lerValor($("#bx-valor", g.el).value);
          if (!FORMAS[forma]) return aviso("Escolha como o dinheiro entrou.");
          if (valor <= 0) return aviso("Digite o valor recebido.");
          await B.baixa(k, { forma, valor, quando: recebido ? c.quando : new Date().toISOString() });
          return feito(`Baixa de ${brl(valor)} em ${FORMAS[forma].toLowerCase()}`);
        }
        if (e.target.closest("[data-aberto]")) { await B.baixa(k, { aberto: true }); return feito("Marcado como não recebido"); }
        if (e.target.closest("[data-apagar]")) {
          if (!await confirmar({ titulo: "Apagar esta venda?", texto: `A venda de ${brl(p.total)} sai do Financeiro, do Início e dos Relatórios.`, sim: "Apagar venda", perigo: true })) return;
          await B.mudarStatus(k, "cancelado"); return feito("Venda apagada");
        }
      } catch (x) { aviso("Não deu para salvar agora. Confira a internet e tente de novo."); }
    });
  }

  // ---------- lançar venda feita fora do site (balcão, maquininha, Pix direto no CNPJ) ----------
  function abrirVenda(depois) {
    const prods = E.cardapio.flatMap(c => c.produtos.map(p => ({ id: p.id || "", nome: String(p.nome || "").trim(), cat: c.categoria, preco: precoMinimo(p) })));
    const st = { forma: "", itens: [], busca: "" };
    const g = gaveta({
      olho: "Fora do site", titulo: "Lançar venda",
      corpo: `<div class="pilha">
          <div class="cp"><span>Como recebeu</span><div class="escolhas" id="v-formas">${NO_BALCAO.map(f => `<button type="button" data-forma="${f}"><i style="background:${COR[f]}"></i>${esc(FORMAS[f])}</button>`).join("")}</div></div>
          <label class="cp"><span>Quando foi</span><input type="datetime-local" id="v-quando" value="${agoraLocal()}" max="${agoraLocal(Date.now() + 6e5)}"></label>
          <div class="cp"><span>O que foi vendido</span>
            <div class="busca" style="max-width:none">${ICO.lupa}<input id="v-busca" placeholder="Procurar no cardápio" aria-label="Procurar no cardápio"></div>
            <div class="v-prods" id="v-prods"></div>
            <button type="button" class="bt fantasma mini" data-avulso style="margin-top:6px">${ICO.mais}Item fora do cardápio</button></div>
          <div id="v-itens"></div>
          <div class="par"><label class="cp"><span>Cliente (opcional)</span><input id="v-nome" maxlength="80" placeholder="Nome"></label><label class="cp"><span>WhatsApp (opcional)</span><input id="v-tel" inputmode="tel" maxlength="20" placeholder="(00) 00000-0000"></label></div>
          <label class="cp"><span>Observação (opcional)</span><input id="v-obs" maxlength="200" placeholder="Ex.: encomenda de aniversário"></label>
        </div>`,
      pe: `<span class="v-total">Total<b class="num" id="v-total">${brl(0)}</b></span><button class="bt cara" data-salvar>Lançar venda</button>`,
    });
    const el = g.el, soma = () => st.itens.reduce((s, i) => s + i.unit * i.qtd, 0);
    const pintaProds = () => {
      const q = st.busca.trim().toLowerCase(), lista = prods.filter(p => !q || p.nome.toLowerCase().includes(q) || p.cat.toLowerCase().includes(q)).slice(0, q ? 30 : 60);
      $("#v-prods", el).innerHTML = lista.length ? lista.map(p => `<button type="button" data-prod="${prods.indexOf(p)}"><span>${esc(p.nome)}<small>${esc(p.cat)}</small></span><b class="num">${brl(p.preco)}</b></button>`).join("") : `<p class="nota" style="padding:10px 0">Nada com esse nome no cardápio. Use “Item fora do cardápio”.</p>`;
    };
    const pintaItens = () => {
      $("#v-itens", el).innerHTML = st.itens.length ? `<span class="mini-rot">Nesta venda</span>` + st.itens.map((i, n) => `<div class="v-item" data-i="${n}">
          <div class="v-qtd"><button type="button" class="ic-bt" data-menos aria-label="Menos um">${ICO.menos}</button><b class="num">${i.qtd}</b><button type="button" class="ic-bt" data-mais1 aria-label="Mais um">${ICO.mais}</button></div>
          ${i.avulso ? `<input class="cx" data-nome value="${esc(i.nome)}" maxlength="80" placeholder="O que foi vendido" aria-label="Nome do item">` : `<span class="v-nome">${esc(i.nome)}</span>`}
          <div class="cp"><div class="dinheiro"><input data-unit inputmode="decimal" value="${din(i.unit)}" placeholder="0,00" aria-label="Preço de cada um"></div></div>
          <button type="button" class="ic-bt" data-tirar aria-label="Tirar">${ICO.x}</button></div>`).join("") : "";
      $("#v-total", el).textContent = brl(soma());
    };
    pintaProds(); pintaItens();
    el.addEventListener("input", e => {
      const t = e.target;
      if (t.id === "v-busca") { st.busca = t.value; return pintaProds(); }
      const ln = t.closest(".v-item"); if (!ln) return;
      const i = st.itens[+ln.dataset.i];
      if (t.dataset.unit !== undefined) { i.unit = lerValor(t.value); $("#v-total", el).textContent = brl(soma()); }
      else if (t.dataset.nome !== undefined) i.nome = t.value;
    });
    el.addEventListener("click", async e => {
      const t = e.target, f = t.closest("#v-formas [data-forma]");
      if (f) { st.forma = f.dataset.forma; $$("#v-formas [data-forma]", el).forEach(b => b.classList.toggle("on", b === f)); return; }
      const pr = t.closest("[data-prod]");
      if (pr) { const p = prods[+pr.dataset.prod], ja = st.itens.find(i => !i.avulso && i.nome === p.nome && i.cat === p.cat); if (ja) ja.qtd++; else st.itens.push({ id: p.id, nome: p.nome, cat: p.cat, qtd: 1, unit: p.preco }); return pintaItens(); }
      if (t.closest("[data-avulso]")) { st.itens.push({ avulso: true, nome: "", cat: "Fora do cardápio", qtd: 1, unit: 0 }); pintaItens(); const novo = $$("[data-nome]", el).pop(); if (novo) novo.focus(); return; }
      const ln = t.closest(".v-item");
      if (ln) {
        const n = +ln.dataset.i, i = st.itens[n];
        if (t.closest("[data-mais1]")) i.qtd++; else if (t.closest("[data-menos]")) { if (i.qtd > 1) i.qtd--; else st.itens.splice(n, 1); } else if (t.closest("[data-tirar]")) st.itens.splice(n, 1); else return;
        return pintaItens();
      }
      if (!t.closest("[data-salvar]")) return;
      const total = r2(soma()), dt = new Date($("#v-quando", el).value);
      if (!st.forma) { aviso("Escolha como você recebeu."); return $("#v-formas", el).scrollIntoView({ behavior: "smooth", block: "center" }); }
      if (!st.itens.length) return aviso("Escolha o que foi vendido.");
      if (st.itens.some(i => !String(i.nome).trim())) return aviso("Dê um nome ao item fora do cardápio.");
      if (st.itens.some(i => !(i.unit > 0))) return aviso("Coloque o preço de cada item.");
      if (isNaN(dt) || dt > new Date(Date.now() + 6e5)) return aviso("Confira a data da venda: ela não pode ser no futuro.");
      const bt = t.closest("[data-salvar]"); bt.disabled = true;
      try {
        await B.vendaManual({ forma: st.forma, pag: FORMAS[st.forma], quando: dt.toISOString(), total, nome: $("#v-nome", el).value.trim(), tel: $("#v-tel", el).value.trim(), obs: $("#v-obs", el).value.trim(),
          itens: st.itens.map(i => ({ id: i.id || undefined, qtd: i.qtd, nome: String(i.nome).trim(), unit: i.unit, cat: i.cat })) });
        await U.lerMovimento(); U.pintarMenu(); g.fechar(); depois(); aviso(`Venda de ${brl(total)} lançada`);
      } catch (x) { bt.disabled = false; aviso("Não deu para lançar agora. Confira a internet e tente de novo."); }
    });
  }
  P.fin = { COR, pino, lerValor, din };
})();
