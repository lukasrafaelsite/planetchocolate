/* Painel da loja — impressora de cupom (térmica 80 mm ou 58 mm).
   Cada computador escolhe se imprime sozinho: a escolha fica só nele (localStorage).
   Pedido novo sai na hora; pedido com "Pix pelo site" sai quando o pagamento cair.
   Sem janela nenhuma só quando o painel é aberto pelo atalho (Chrome/Edge com --kiosk-printing);
   fora dele, cada pedido abre a janela de impressão e é só apertar Imprimir. */
(function () {
  const P = window.PAINEL, U = P.u, E = P.E;
  const { $, $$, esc, brl, hm, dm, telFmt, chave, caixa, gaveta, aviso } = U;
  const CONF = "pc_impressora", FEITOS = "pc_impressos";
  const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k) || "null") || padrao; } catch (e) { return padrao; } };
  const conf = () => Object.assign({ auto: false, largura: 80, vias: 1 }, ler(CONF, {}));
  const guardar = c => localStorage.setItem(CONF, JSON.stringify(c));
  P.impConf = conf;

  // pedidos já impressos neste computador (guarda os 400 mais novos)
  function marcar(k) {
    const m = ler(FEITOS, {}); m[k] = Date.now();
    const ks = Object.keys(m); if (ks.length > 400) ks.sort((a, b) => m[a] - m[b]).slice(0, ks.length - 400).forEach(x => delete m[x]);
    localStorage.setItem(FEITOS, JSON.stringify(m));
  }
  // vai para a impressora: chegou e ninguém começou ainda, das últimas 2 horas, e não está esperando o Pix
  const pronto = p => !p.manual && p.status === "recebido" && Date.now() - new Date(p.quando) < 2 * 36e5 && caixa(p).estado !== "pix";
  const naFila = () => E.pedidos.filter(pronto);

  // ---------- o cupom ----------
  const TIPO = { entrega: "ENTREGA", retirada: "RETIRADA NO BALCÃO", local: "NA MESA" };
  const grupo = t => { const r = String(t).replace(/[:\s]+$/, "").replace(/^escolha\s+((o|a|os|as|seu|sua|seus|suas)\s+)?/i, ""); return r.charAt(0).toUpperCase() + r.slice(1); };
  const linha = (a, b, cls = "") => `<div class="c-linha${cls ? " " + cls : ""}"><span>${a}</span><span>${b}</span></div>`;
  function cupom(p, c, via, teste) {
    const L = E.loja || {}, e = p.endereco, cx = caixa(p), pago = cx.estado === "recebido" && !cx.auto;
    const itens = (p.itens || []).map(x => `<div class="c-it">
        ${linha(`<b>${esc(x.qtd)}x</b> ${esc(x.nome)}`, brl((x.unit || 0) * x.qtd))}
        ${(x.resumo || []).map(r => `<div class="c-comp">${esc(grupo(r.grupo))}: ${esc(r.itens.map(t => t.replace(/^1x /, "")).join(", "))}</div>`).join("")}
        ${x.obs ? `<div class="c-obs">OBS: ${esc(x.obs)}</div>` : ""}</div>`).join("");
    const sub = p.subtotal ?? (p.itens || []).reduce((s, x) => s + (x.unit || 0) * x.qtd, 0);
    return `<div class="cupom${c.largura === 58 ? " l58" : ""}">
      <div class="c-loja">${esc(L.nome || "Pedido")}</div>
      ${teste ? `<div class="c-teste">TESTE DA IMPRESSORA</div>` : ""}
      <div class="c-num"><b>Nº ${esc(p.numero)}</b><span>${dm(p.quando)}<br>${hm(p.quando)}</span></div>
      <div class="c-tipo">${TIPO[p.tipo] || "PEDIDO"}</div>
      <div class="c-cli"><b>${esc(p.nome)}</b>${p.tel ? `<br>${esc(telFmt(p.tel))}` : ""}</div>
      <hr>${itens}<hr>
      ${linha("Subtotal", brl(sub))}
      ${p.tipo === "entrega" ? linha(`Entrega${e && e.bairro ? " (" + esc(e.bairro) + ")" : ""}`, p.taxa ? brl(p.taxa) : "grátis") : ""}
      ${linha("TOTAL", brl(p.total), "c-total")}
      <hr>
      <div class="c-rot">Pagamento</div>
      <div class="c-pag">${esc(p.pag || "")}${p.troco ? ` · troco para R$ ${esc(p.troco)}` : ""}</div>
      ${pago ? `<div class="c-tipo c-pago">PAGO${cx.forma === "pix_site" ? " NO PIX" : ""} · ${brl(cx.valor)}</div>` : ""}
      ${p.descartaveis === true ? `<div class="c-pag">Mandar descartáveis: <b>SIM</b></div>` : p.descartaveis === false ? `<div class="c-pag">Sem descartáveis</div>` : ""}
      ${e ? `<hr><div class="c-rot">Entregar em</div><div class="c-end"><b>${esc(e.rua)}, ${esc(e.num)}</b>${e.comp ? ` · ${esc(e.comp)}` : ""}<br>Bairro: <b>${esc(e.bairro)}</b>${e.ref ? `<br>Ref.: ${esc(e.ref)}` : ""}</div>` : ""}
      ${p.tipo === "local" && p.mesa ? `<hr><div class="c-rot">Mesa</div><div class="c-end"><b>${esc(p.mesa)}</b></div>` : ""}
      <div class="c-pe">${c.vias > 1 ? `Via ${via} de ${c.vias} · ` : ""}impresso ${hm(Date.now())}<br>Não é documento fiscal</div>
    </div>`;
  }
  // pedido de mentira para o teste e para a prévia
  function exemplo() {
    const prods = (E.cardapio || []).flatMap(c => c.produtos || []).filter(p => !p.pausado).slice(0, 2);
    const itens = prods.length ? prods.map((p, i) => ({ qtd: i ? 1 : 2, nome: p.nome.trim(), unit: p.preco || 19.9, resumo: (p.adicionais || []).filter(g => g.opcoes && g.opcoes.length).slice(0, 2).map(g => ({ grupo: g.titulo, itens: [g.opcoes[0].nome] })), obs: i ? "" : "Caprichar no chocolate" }))
      : [{ qtd: 1, nome: "Produto de teste", unit: 19.9, resumo: [], obs: "" }];
    const sub = itens.reduce((s, x) => s + x.unit * x.qtd, 0), b = ((E.loja || {}).bairros || [])[0] || { nome: "Centro", taxa: 5 };
    return { numero: "00000", quando: new Date().toISOString(), nome: "Cliente de teste", tel: "69900000000", tipo: "entrega", pag: "Dinheiro", troco: "100", descartaveis: true,
      endereco: { rua: "Rua de teste", num: "123", comp: "", ref: "", bairro: b.nome }, itens, subtotal: sub, taxa: b.taxa || 0, total: sub + (b.taxa || 0), status: "recebido", horas: {} };
  }

  // ---------- impressão (uma de cada vez) ----------
  const fila = []; let ocupado = false;
  function preparar(p, teste) {
    const c = conf(), raiz = document.documentElement;
    let area = $("#cupom-imp"); if (!area) { area = document.createElement("div"); area.id = "cupom-imp"; document.body.appendChild(area); }
    area.innerHTML = Array.from({ length: c.vias }, (_, i) => cupom(p, c, i + 1, teste)).join("");
    area.classList.add("medir");
    const alto = Math.max(...$$(".cupom", area).map(x => x.getBoundingClientRect().height));
    area.classList.remove("medir");
    // a página tem a altura do cupom: a térmica corta logo depois, sem papel em branco
    let pg = $("#cupom-pagina"); if (!pg) { pg = document.createElement("style"); pg.id = "cupom-pagina"; document.head.appendChild(pg); }
    pg.textContent = `@page{size:${c.largura}mm ${Math.ceil(alto * 25.4 / 96) + 3}mm;margin:0}`;
    const titulo = document.title; document.title = `Pedido ${p.numero}`;
    raiz.classList.add("imprimindo-cupom");
    return () => { raiz.classList.remove("imprimindo-cupom"); pg.textContent = ""; area.innerHTML = ""; document.title = titulo; };
  }
  function andar() {
    if (ocupado || !fila.length) return;
    // relatório em PDF sendo impresso, ou janela minimizada: espera
    if (document.documentElement.classList.contains("imprimindo")) return setTimeout(andar, 1500);
    if (document.visibilityState === "hidden") return;
    ocupado = true;
    const { p, teste } = fila.shift(), limpar = preparar(p, teste);
    let feito = false;
    const fim = () => { if (feito) return; feito = true; window.removeEventListener("afterprint", fim); limpar(); ocupado = false; setTimeout(andar, 600); };
    window.addEventListener("afterprint", fim);
    setTimeout(() => { try { window.print(); } catch (x) {} setTimeout(fim, 300); }, 80);
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") andar(); });
  function imprimir(p, teste) { if (!teste) marcar(chave(p)); fila.push({ p, teste }); andar(); }
  P.imprimir = p => { imprimir(p); aviso(`Imprimindo o pedido nº ${p.numero}`); };

  // depois de cada leitura do banco: o que chegou e ainda não saiu no papel
  function conferir() {
    if (!conf().auto) return;
    const m = ler(FEITOS, {});
    const novos = naFila().filter(p => !m[chave(p)]).sort((a, b) => (a.quando < b.quando ? -1 : 1));
    if (!novos.length) return;
    novos.forEach(p => imprimir(p));
    aviso(novos.length === 1 ? `Imprimindo o pedido nº ${novos[0].numero}` : `Imprimindo ${novos.length} pedidos`);
  }
  (P.depoisDeLer = P.depoisDeLer || []).push(conferir);

  // ---------- atalho do Windows: abre o painel imprimindo direto, sem janela ----------
  function baixarAtalho() {
    const site = location.protocol === "file:" ? "https://planetchocolate.vercel.app/painel" : location.origin + location.pathname;
    const bat = [
      "@echo off",
      "rem Abre o painel da loja imprimindo os pedidos direto na impressora padrao do Windows.",
      `set "PAINEL=${site}#producao"`,
      'set "PERFIL=%LOCALAPPDATA%\\PainelLojaImpressora"',
      'set "NAV="',
      'for %%N in ("%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" "%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe") do if not defined NAV if exist "%%~N" set "NAV=%%~N"',
      "if not defined NAV (",
      "  echo Nao achei o Google Chrome nem o Microsoft Edge neste computador.",
      "  pause",
      "  exit /b 1",
      ")",
      'start "" "%NAV%" --kiosk-printing --user-data-dir="%PERFIL%" --no-first-run --no-default-browser-check --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --app="%PAINEL%"',
      "",
    ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bat], { type: "application/octet-stream" }));
    a.download = "Painel da loja (impressora).bat";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- gaveta "Impressora" ----------
  P.abrirImpressora = function () {
    const c = conf();
    const g = gaveta({
      olho: "Neste computador", titulo: "Impressora de pedidos",
      corpo: `<div class="imp-palco" aria-hidden="true"><div class="imp-boca"></div><div class="imp-papel" id="imp-papel"></div></div>
        <label class="liga imp-auto"><input type="checkbox" id="imp-auto" ${c.auto ? "checked" : ""}><i></i><span>Imprimir sozinho cada pedido novo<small>Vale só para este computador. Pedido com Pix pelo site sai quando o pagamento cair.</small></span></label>
        <div class="imp-op">
          <div class="cp"><span>Papel</span><div class="seg" id="imp-larg" role="group" aria-label="Largura do papel"><button type="button" data-l="80">80 mm</button><button type="button" data-l="58">58 mm</button></div></div>
          <div class="cp"><span>Vias por pedido</span><div class="seg" id="imp-vias" role="group" aria-label="Vias por pedido"><button type="button" data-v="1">1 via</button><button type="button" data-v="2">2 vias</button></div></div>
        </div>
        <section class="imp-passos">
          <span class="olho">Para sair sem a janela de imprimir</span>
          <ol>
            <li><b>Instale a impressora no Windows</b> com o programa do fabricante e deixe ela como <b>impressora padrão</b>.<small>Em Configurações → Impressoras, desligue “Permitir que o Windows gerencie a impressora padrão”.</small></li>
            <li><b>Baixe o atalho</b> e abra o painel sempre por ele. Na primeira vez, entre com seu e-mail e senha.</li>
            <li><b>Deixe a janela aberta</b> na Produção, sem minimizar. Cada pedido novo sai na hora.</li>
          </ol>
          <button type="button" class="bt linha mini" data-atalho>Baixar atalho do painel</button>
          <p class="nota">Sem o atalho também imprime: cada pedido abre a janela de impressão e é só apertar <b>Imprimir</b>.</p>
        </section>`,
      pe: `<button class="bt cara" data-teste>Imprimir um teste</button><button class="bt fantasma" data-fechar>Fechar</button>`,
    });
    const pintar = anima => {
      const k = conf(), papel = $("#imp-papel", g.el);
      papel.className = "imp-papel" + (k.largura === 58 ? " l58" : "") + (anima ? " sai" : "");
      papel.innerHTML = cupom(exemplo(), Object.assign({}, k, { vias: 1 }), 1, true);
      $$("#imp-larg [data-l]", g.el).forEach(b => { const on = +b.dataset.l === k.largura; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
      $$("#imp-vias [data-v]", g.el).forEach(b => { const on = +b.dataset.v === k.vias; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    };
    pintar();
    $("#imp-auto", g.el).onchange = e => {
      const k = conf(); k.auto = e.target.checked; guardar(k);
      // ao ligar, o que já estava na tela não sai de novo (dá para imprimir pelo botão de cada comanda)
      if (k.auto) naFila().forEach(p => marcar(chave(p)));
      aviso(k.auto ? "Impressão automática ligada neste computador" : "Impressão automática desligada");
      U.remontar();
    };
    g.el.addEventListener("click", e => {
      const l = e.target.closest("[data-l]"), v = e.target.closest("[data-v]"), k = conf();
      if (l) { k.largura = +l.dataset.l; guardar(k); pintar(true); U.remontar(); }
      else if (v) { k.vias = +v.dataset.v; guardar(k); pintar(); }
      else if (e.target.closest("[data-atalho]")) { baixarAtalho(); aviso("Atalho baixado: abra o arquivo para entrar no painel"); }
      else if (e.target.closest("[data-teste]")) { pintar(true); imprimir(exemplo(), true); }
    });
  };
  // para os testes automáticos
  P.imp = { cupom, preparar, exemplo, conf, naFila };
})();
