/* Painel da loja — área "Impressora": cadastro da impressora de cupom e impressão de cada pedido novo.
   A impressora fica cadastrada no computador em que foi adicionada (localStorage).
   O atalho do Windows abre o painel numa janela só dele (Chrome/Edge com --kiosk-printing): ali o pedido sai direto,
   sem a janela de imprimir. O atalho leva junto o cadastro (?imp=...), porque a janela dele tem memória separada.
   Para o mesmo pedido não sair duas vezes, a impressão sozinha roda só na janela do atalho,
   a não ser que a pessoa ligue "Imprimir também nesta janela".
   Pedido com "Pix pelo site" sai quando o pagamento cair. */
(function () {
  const P = window.PAINEL, U = P.u, E = P.E;
  const { $, $$, esc, brl, hm, dm, quando, telFmt, chave, caixa, aviso, confirmar, cab, faixaDemo, ICO } = U;
  const B = U.B || window.BASE;
  const CONF = "pc_impressora", FEITOS = "pc_impressos", ATALHO = "pc_imp_atalho", PULAR = "pc_imp_pular";
  const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k) || "null") || padrao; } catch (e) { return padrao; } };
  const guardar = c => localStorage.setItem(CONF, JSON.stringify(c));
  const sessao = k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } };
  const sessaoPor = (k, v) => { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) {} };

  const MODELOS = {
    mp4200: { nome: "Bematech MP-4200 TH", sub: "Térmica, USB, bobina de 80 ou 58 mm." },
    outra: { nome: "Outra impressora térmica", sub: "Qualquer impressora de cupom instalada no Windows (Elgin, Epson, Daruma…)." },
  };
  // Papel como o Windows mostra em "Tamanho do papel" (largura que a cabeça imprime × comprimento da folha).
  // A página do cupom tem EXATAMENTE esse tamanho: página diferente do papel o Chrome encolhe e centraliza
  // (sobra papel em cima e embaixo) e ainda põe data e endereço nas pontas, o que faz a impressora puxar a folha inteira.
  const PAPEIS = { 80: [[72, 297], [72, 420], [72, 3276]], 58: [[48, 297], [48, 420], [48, 3276]] };
  const papelDe = c => { const p = c.papel || {}; return { w: +p.w || (+c.largura === 58 ? 48 : 72), h: +p.h || 297 }; };
  const classeDe = w => (w <= 50 ? " l58 l48" : w < 76 ? " l72" : "");
  const folhaDe = c => { const p = papelDe(c); return { w: p.w, h: p.h, cls: classeDe(p.w) }; };
  function conf() {
    const c = Object.assign({ modelo: "", nome: "", auto: false, largura: 80, vias: 1, aqui: false, t: 0 }, ler(CONF, {}));
    if (!c.modelo && c.auto) c.modelo = "outra";   // ligada na versão anterior, que não tinha modelo
    return c;
  }
  const cadastrada = c => !!MODELOS[c.modelo];
  const nomeDe = c => c.nome || (MODELOS[c.modelo] || MODELOS.outra).nome;
  const noAtalho = () => sessao(ATALHO) === "1";
  const ativa = (c = conf()) => cadastrada(c) && c.auto && (noAtalho() || c.aqui);
  // ---------- programa de impressão (computador da loja, banco/programa.sql) ----------
  // ligado = deu sinal nos últimos 90 s (pela hora do banco, não a deste aparelho)
  // programaSabido = já leu o estado pelo menos uma vez (antes disso o navegador não imprime nada sozinho)
  let programa = null, programaLido = 0, programaSabido = false;
  const sinalHa = () => (programa && programa.visto ? new Date(programa.agora || Date.now()) - new Date(programa.visto) : Infinity);
  const programaLigado = () => sinalHa() < 90000;
  // a loja imprime pelo programa (deu sinal nos últimos 3 dias): aí o navegador nunca imprime sozinho,
  // porque fora do atalho ele abriria a janela de imprimir. Programa parado = aviso na tela, não janela.
  const usaPrograma = () => sinalHa() < 3 * 864e5;
  const programaParou = () => usaPrograma() && !programaLigado();
  const estadoPrograma = () => (programaLigado() ? "ligado" : programaParou() ? "parou" : "");
  P.impConf = conf; P.impAtiva = () => programaLigado() || (!usaPrograma() && ativa());
  P.impProgramaLigado = () => programaLigado(); P.impProgramaParou = () => programaParou();

  // ---------- o atalho chega com o cadastro no endereço ----------
  const b64 = t => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const deB64 = t => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), x => x.charCodeAt(0)));
  const limpo = c => { const p = papelDe(c);
    return { modelo: MODELOS[c.modelo] ? c.modelo : "outra", nome: String(c.nome || "").slice(0, 40), largura: +c.largura === 58 ? 58 : 80,
      papel: { w: [48, 58, 72, 80].includes(p.w) ? p.w : 72, h: Math.min(3300, Math.max(60, Math.round(p.h))) }, vias: +c.vias === 2 ? 2 : 1, auto: !!c.auto, t: +c.t || 0 }; };
  (function lerDoAtalho() {
    const q = new URLSearchParams(location.search), v = q.get("imp");
    if (v === null) return;
    try {
      const veio = JSON.parse(deB64(v)), tem = ler(CONF, {});
      // atalho de ajuste (veio.a): abre a mesma janela sem imprimir sozinho, só para acertar a janela de impressão
      if (!veio || !veio.a) sessaoPor(ATALHO, "1");
      // só vale se for mais novo que o que já está guardado na janela do atalho (mudança feita nela mesma ganha)
      if (veio && MODELOS[veio.modelo] && (+veio.t || 0) > (+tem.t || 0)) {
        guardar(Object.assign(limpo(veio), { aqui: !!tem.aqui }));
        if (veio.auto) sessaoPor(PULAR, "1");   // primeira vez: o que já estava na fila não sai de uma vez
      }
    } catch (e) {}
    q.delete("imp");
    history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
  })();

  // ---------- pedidos que já saíram (ou foram pulados) neste computador; guarda os 400 mais novos ----------
  function marcar(k, pulado) {
    const m = ler(FEITOS, {}); m[k] = pulado ? -Date.now() : Date.now();
    const ks = Object.keys(m); if (ks.length > 400) ks.sort((a, b) => Math.abs(m[a]) - Math.abs(m[b])).slice(0, ks.length - 400).forEach(x => delete m[x]);
    localStorage.setItem(FEITOS, JSON.stringify(m));
  }
  // vai para a impressora: chegou e ninguém começou ainda, das últimas 2 horas, e não está esperando o Pix
  const pronto = p => !p.manual && p.status === "recebido" && Date.now() - new Date(p.quando) < 2 * 36e5 && caixa(p).estado !== "pix";
  const naFila = () => E.pedidos.filter(pronto);
  const pularFila = () => naFila().forEach(p => marcar(chave(p), true));
  function ultimoImpresso() {
    const m = ler(FEITOS, {}); let k = "", t = 0;
    Object.keys(m).forEach(x => { if (m[x] > t) { t = m[x]; k = x; } });
    if (!t) return null;
    const p = E.pedidos.find(x => String(chave(x)) === k);
    return { numero: p ? p.numero : "", t };
  }
  const textoUltimo = () => { const u = ultimoImpresso(); return u ? `${u.numero ? `Pedido nº ${esc(u.numero)} · ` : ""}${quando(u.t)}` : "Nenhum ainda neste computador."; };

  // ---------- o cupom ----------
  const TIPO = { entrega: "ENTREGA", retirada: "RETIRADA NO BALCÃO", local: "NA MESA" };
  const grupo = t => { const r = String(t).replace(/[:\s]+$/, "").replace(/^escolha\s+((o|a|os|as|seu|sua|seus|suas)\s+)?/i, ""); return r.charAt(0).toUpperCase() + r.slice(1); };
  const linha = (a, b, cls = "") => `<div class="c-linha${cls ? " " + cls : ""}"><span>${a}</span><span>${b}</span></div>`;
  function cupom(p, c, via, teste, cls) {
    const L = E.loja || {}, e = p.endereco, cx = caixa(p), pago = cx.estado === "recebido" && !cx.auto;
    const itens = (p.itens || []).map(x => `<div class="c-it">
        ${linha(`<b>${esc(x.qtd)}x</b> ${esc(x.nome)}`, brl((x.unit || 0) * x.qtd))}
        ${(x.resumo || []).map(r => `<div class="c-comp">${esc(grupo(r.grupo))}: ${esc(r.itens.map(t => t.replace(/^1x /, "")).join(", "))}</div>`).join("")}
        ${x.obs ? `<div class="c-obs">OBS: ${esc(x.obs)}</div>` : ""}</div>`).join("");
    const sub = p.subtotal ?? (p.itens || []).reduce((s, x) => s + (x.unit || 0) * x.qtd, 0);
    return `<div class="cupom${cls ?? folhaDe(c).cls}">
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
    const c = conf(), f = folhaDe(c), raiz = document.documentElement;
    let area = $("#cupom-imp"); if (!area) { area = document.createElement("div"); area.id = "cupom-imp"; document.body.appendChild(area); }
    area.innerHTML = Array.from({ length: c.vias }, (_, i) => cupom(p, c, i + 1, teste, f.cls)).join("");
    let alto = f.h;
    if (!alto) {
      area.classList.add("medir");
      alto = Math.ceil(Math.max(...$$(".cupom", area).map(x => x.getBoundingClientRect().height)) * 25.4 / 96) + 2;
      area.classList.remove("medir");
    }
    if (f.max && alto > f.max) alto = f.max;
    let pg = $("#cupom-pagina"); if (!pg) { pg = document.createElement("style"); pg.id = "cupom-pagina"; document.head.appendChild(pg); }
    pg.textContent = `@page{size:${f.w}mm ${alto}mm;margin:0}`;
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
  function imprimir(p, teste) {
    if (!teste) { marcar(chave(p)); const u = $("#imp-ultimo"); if (u) u.innerHTML = textoUltimo(); }
    fila.push({ p, teste }); andar();
  }
  // botão "Imprimir": com o programa ligado (ou sem impressora neste navegador), quem imprime é o programa
  P.imprimir = async p => {
    if (programaLigado() || !cadastrada(conf())) {
      try {
        await B.pedirImpressao(chave(p));
        return aviso(programaLigado() ? `Pedido nº ${p.numero} foi para a impressora` : `Pedido nº ${p.numero} enviado, mas o programa de impressão não está ligado no computador da loja`);
      } catch (e) { if (B.modo === "banco") return aviso("Não deu para mandar para a impressora. Confira a internet e tente de novo."); }
    }
    imprimir(p); aviso(`Imprimindo o pedido nº ${p.numero}`);
  };
  async function lerPrograma(forcar) {
    if (!forcar && Date.now() - programaLido < 15000) return;
    programaLido = Date.now();
    const antes = estadoPrograma();
    try { programa = await B.programaEstado(); programaSabido = true; }
    catch (e) { if (e && e.status === 404) { programa = { faltaSql: true }; programaSabido = true; } }
    const st = $("#imp-prog-estado"); if (st) st.outerHTML = programaEstadoHtml();
    if (antes !== estadoPrograma()) U.pintarMenu();
  }

  // depois de cada leitura do banco: o que chegou e ainda não saiu no papel
  const avisados = new Set();
  function conferir() {
    if (sessao(PULAR)) { sessaoPor(PULAR, null); pularFila(); return; }
    if (!programaSabido) return;   // ainda não sabe se o programa está ligado: confere na próxima leitura
    if (usaPrograma()) {
      // quem imprime é o programa. O que ele já pegou fica marcado aqui também, para nunca sair de novo pelo navegador.
      if (programaLigado()) return pularFila();
      const novos = naFila().filter(p => !avisados.has(chave(p)));
      if (!novos.length) return;
      novos.forEach(p => avisados.add(chave(p)));
      return aviso("O programa de impressão está desligado: o pedido não saiu no papel. Abra “Impressora de pedidos” na Área de Trabalho.");
    }
    if (!ativa()) return;
    const m = ler(FEITOS, {});
    const novos = naFila().filter(p => !m[chave(p)]).sort((a, b) => (a.quando < b.quando ? -1 : 1));
    if (!novos.length) return;
    novos.forEach(p => imprimir(p));
    aviso(novos.length === 1 ? `Imprimindo o pedido nº ${novos[0].numero}` : `Imprimindo ${novos.length} pedidos`);
  }
  // primeiro o estado do programa, depois a conferência (antes as duas corriam juntas e, ao abrir a página,
  // o navegador imprimia achando que o programa estava desligado)
  (P.depoisDeLer = P.depoisDeLer || []).push(async () => { try { await lerPrograma(); conferir(); } catch (e) {} });

  // ---------- atalho do Windows: abre o painel imprimindo direto, sem janela ----------
  // ajuste = mesma janela (mesmo perfil do Chrome), mas mostrando a janela de impressão: o que for escolhido nela
  // (papel, margens Nenhuma, sem cabeçalhos e rodapés) fica valendo para o atalho que imprime direto
  function baixarAtalho(ajuste) {
    const c = conf(), site = location.protocol === "file:" ? "https://planetchocolate.vercel.app/painel" : location.origin + location.pathname;
    const cadastro = b64(JSON.stringify(Object.assign(limpo(Object.assign({}, c, { t: c.t || Date.now() })), ajuste ? { a: 1 } : {})));
    const bat = [
      "@echo off",
      ajuste ? "rem Abre a janela do painel SEM imprimir direto, para acertar uma vez a janela de impressao (papel, margens, cabecalhos)."
        : "rem Abre o painel da loja imprimindo os pedidos direto na impressora padrao do Windows.",
      // só letras e números no comentário: & | > < % e ! têm efeito em arquivo .bat
      `rem Impressora: ${nomeDe(c).normalize("NFD").replace(/[^A-Za-z0-9 .,-]/g, "")}, papel ${papelDe(c).w} x ${papelDe(c).h} mm`,
      `set "PAINEL=${site}?imp=${cadastro}#${ajuste ? "impressora" : "producao"}"`,
      'set "PERFIL=%LOCALAPPDATA%\\PainelLojaImpressora"',
      'set "NAV="',
      'for %%N in ("%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" "%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe") do if not defined NAV if exist "%%~N" set "NAV=%%~N"',
      "if not defined NAV (",
      "  echo Nao achei o Google Chrome nem o Microsoft Edge neste computador.",
      "  pause",
      "  exit /b 1",
      ")",
      'start "" "%NAV%" ' + (ajuste ? "" : "--kiosk-printing ") + '--user-data-dir="%PERFIL%" --no-first-run --no-default-browser-check --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --app="%PAINEL%"',
      "",
    ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([bat], { type: "application/octet-stream" }));
    a.download = ajuste ? "Ajustar a impressao (uma vez).bat" : "Painel da loja (impressora).bat";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // =====================================================================
  // ÁREA "IMPRESSORA"
  // =====================================================================
  const ok = ICO.certo, alerta = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v6M12 16.6v.4"/></svg>`;
  const est = (tipo, ic, titulo, texto, fim = "", id = "") => `<li class="${tipo}"><span class="ic">${ic}</span><div><b>${titulo}</b><span class="t"${id ? ` id="${id}"` : ""}>${texto}</span></div>${fim}</li>`;
  const seg = (nome, campo, atual, ops) => `<div class="cp"><span>${nome}</span><div class="seg" role="group" aria-label="${nome}">${ops.map(([v, t]) => `<button type="button" data-${campo}="${v}" class="${v === atual ? "on" : ""}" aria-pressed="${v === atual}">${t}</button>`).join("")}</div></div>`;

  function programaEstadoHtml() {
    if (programa && programa.faltaSql) return `<div class="imp-prog-st falta" id="imp-prog-estado"><i></i><span><b>Falta atualizar o banco</b>Rode o banco/programa.sql no Supabase para o painel ver o programa.</span></div>`;
    if (programaLigado()) return `<div class="imp-prog-st ok" id="imp-prog-estado"><i></i><span><b>Ligado</b>Impressora: ${esc(programa.impressora || "—")}${programa.ultimo ? ` · último pedido nº ${esc(programa.ultimo)}` : ""}${programa.erro ? ` · último erro: ${esc(programa.erro)}` : ""}</span></div>`;
    if (programaParou()) return `<div class="imp-prog-st parou" id="imp-prog-estado"><i></i><span><b>Parou</b>Último sinal ${esc(quando(programa.visto))}. Os pedidos não saem no papel até ele ligar de novo: abra “Impressora de pedidos” na Área de Trabalho.</span></div>`;
    return `<div class="imp-prog-st" id="imp-prog-estado"><i></i><span><b>Desligado</b>${programa && programa.visto ? `Último sinal ${esc(quando(programa.visto))}.` : "Nenhum computador com o programa ainda."}</span></div>`;
  }

  P.telas.impressora = {
    rotulo: "Impressora", icone: ICO.impressora, editando: false, f: null, ver: "",
    montar(el) {
      lerPrograma();
      const c = conf(), reg = cadastrada(c), form = !reg || this.editando;
      if (form && !this.f) this.f = reg ? { modelo: c.modelo, nome: c.nome, largura: c.largura, papel: papelDe(c), vias: c.vias, auto: c.auto } : { modelo: "mp4200", nome: "", largura: 80, papel: null, vias: 1, auto: true };
      if (!form) this.f = null;
      const d = form ? this.f : c;
      el.innerHTML = cab({
        olho: "Neste computador", titulo: "Impressora",
        texto: "Cada pedido novo sai no papel assim que chega. Pedido com Pix pelo site sai quando o pagamento cair.",
      }) + `<div class="miolo">${faixaDemo()}<div class="imp-grade">
        ${this.programaHtml()}
        ${form ? this.formHtml(d, reg) : this.estadoHtml(c)}
        ${this.ladoHtml(d)}
        ${this.passosHtml(d, reg)}
      </div></div>`;

      el.onclick = async e => {
        const t = e.target, f = this.f;
        const modelo = t.closest("[data-modelo]"), l = t.closest("[data-larg]"), v = t.closest("[data-vias]"), ver = t.closest("[data-ver]");
        if (modelo && f) { f.modelo = modelo.dataset.modelo; return this.montar(el); }
        if (l && f) { f.largura = +l.dataset.larg; f.papel = null; f.outro = false; return this.montar(el); }
        if (v && f) { f.vias = +v.dataset.vias; return this.montar(el); }
        if (ver) { this.ver = ver.dataset.ver; return this.montar(el); }
        if (t.closest("[data-salvar]")) return this.salvar(el);
        if (t.closest("[data-desistir]")) { this.editando = false; this.f = null; return this.montar(el); }
        if (t.closest("[data-editar]")) { this.editando = true; this.f = null; return this.montar(el); }
        if (t.closest("[data-ajuste]")) { baixarAtalho(true); return aviso("Atalho de ajuste baixado: use uma vez, no computador da impressora"); }
        if (t.closest("[data-atalho]")) { baixarAtalho(); return aviso("Atalho baixado: abra o arquivo no computador da impressora"); }
        if (t.closest("[data-teste]")) {
          const pa = $("#imp-papel", el); if (pa) { pa.classList.remove("sai"); void pa.offsetWidth; pa.classList.add("sai"); }
          imprimir(exemplo(), true); return aviso("Imprimindo um teste");
        }
        if (t.closest("[data-remover]")) {
          if (!await confirmar({ titulo: `Remover a ${nomeDe(conf())}?`, texto: "Este computador para de imprimir os pedidos sozinho. Dá para adicionar de novo quando quiser.", sim: "Remover", perigo: true })) return;
          localStorage.removeItem(CONF); this.editando = false; this.f = null; this.montar(el); aviso("Impressora removida deste computador");
        }
      };
      el.oninput = e => {
        if (e.target.matches("[data-nome]") && this.f) this.f.nome = e.target.value;
        if (e.target.matches("[data-papel-h]") && this.f) this.f.papel = { w: papelDe(this.f).w, h: +e.target.value || 297 };
      };
      el.onchange = e => {
        const i = e.target;
        if (i.matches("[data-fauto]") && this.f) { this.f.auto = i.checked; return; }
        if (i.matches("[data-papel]") && this.f) {
          if (i.value === "outro") { this.f.outro = true; this.f.papel = { w: papelDe(this.f).w, h: 160 }; }
          else { const [w, h] = i.value.split("x").map(Number); this.f.outro = false; this.f.papel = { w, h }; }
          return this.montar(el);
        }
        if (!i.matches("[data-liga]")) return;
        const k = conf();
        if (i.dataset.liga === "auto") { k.auto = i.checked; k.t = Date.now(); }
        else k.aqui = i.checked;
        // ao ligar, o que já estava esperando não sai de uma vez (dá para imprimir pelo botão de cada comanda)
        if (i.checked) pularFila();
        guardar(k); this.montar(el); U.pintarMenu();
        aviso(i.dataset.liga === "auto" ? (k.auto ? "Impressão sozinha ligada" : "Impressão sozinha desligada") : (k.aqui ? "Esta janela também imprime" : "Esta janela não imprime mais sozinha"));
      };
    },
    // novo pedido chegou: atualiza o "último impresso" e a prévia, mas não mexe no formulário aberto
    atualizar(el, mudou) { if (mudou && !this.f) this.montar(el); },

    // cartão do programa de impressão (o jeito recomendado: só a parte impressa, com corte)
    programaHtml() {
      return `<section class="imp-prog" style="grid-area:programa">
        <div class="imp-prog-topo"><span class="imp-selo">${ICO.impressora}</span>
          <div><span class="olho">Recomendado · no computador da impressora</span><h2 class="h2">Programa de impressão</h2>
          <p>Manda cada pedido direto para a impressora: sai só a parte impressa e o papel é cortado no fim. Não precisa configurar o Chrome.</p></div></div>
        ${programaEstadoHtml()}
        <ol class="imp-prog-passos">
          <li><b>Baixe o programa</b> no computador ligado na impressora.<a class="bt cara mini" href="programa/impressora-de-pedidos.cmd" download="Programa da loja - Planet Chocolate.cmd">${ICO.baixar}Baixar o programa</a></li>
          <li><b>Abra o arquivo</b> com dois cliques. Se o Windows avisar, clique em “Mais informações” e depois em “Executar assim mesmo”.</li>
          <li><b>Responda as perguntas</b>: e-mail e senha de operadora, o número da impressora (Enter = a padrão), a bobina e as vias. Sai um cupom de teste com uma régua.</li>
          <li><b>Deixe a janela aberta</b> (pode minimizar). Quando o computador ligar, ele abre sozinho e abre também a página dos pedidos.</li>
        </ol>
        <p class="imp-prog-nota">Com o programa ligado, o botão Imprimir do painel e da página das operadoras manda o pedido para ele, e o navegador não imprime sozinho (para não sair duas vezes).</p>
      </section>`;
    },

    salvar(el) {
      const f = this.f, antes = conf(), era = cadastrada(antes);
      const novo = Object.assign(limpo({ modelo: f.modelo, nome: (f.nome || "").trim(), largura: f.largura, papel: papelDe(f), vias: f.vias, auto: f.auto, t: Date.now() }), { aqui: !!antes.aqui });
      if (novo.auto && !(era && antes.auto)) pularFila();
      guardar(novo); this.editando = false; this.f = null; this.montar(el);
      aviso(!era ? "Impressora adicionada neste computador" : noAtalho() ? "Impressora salva" : "Salvo. Baixe o atalho de novo para a janela dele usar o que mudou");
    },

    formHtml(d, reg) {
      return `<section class="imp-form" style="grid-area:estado">
        <span class="olho">${reg ? "Editar a impressora" : "Sem o programa: imprimir pelo navegador"}</span>
        <h2 class="h2">${reg ? "Ajustar a impressora" : "Adicionar impressora"}</h2>
        <p class="nota imp-form-sub">Faça isso no computador que está ligado na impressora. O cadastro fica só nele.</p>
        <div class="imp-modelos" role="radiogroup" aria-label="Modelo da impressora">${Object.entries(MODELOS).map(([k, m]) => `
          <button type="button" role="radio" aria-checked="${k === d.modelo}" class="imp-modelo${k === d.modelo ? " on" : ""}" data-modelo="${k}">
            <span class="ic">${ICO.impressora}</span><b>${m.nome}</b><small>${m.sub}</small></button>`).join("")}</div>
        <div class="imp-campos">
          <label class="cp"><span>Nome</span><input data-nome value="${esc(d.nome)}" maxlength="40" placeholder="${esc(MODELOS[d.modelo].nome)}"><small>Só para você reconhecer. Ex.: Balcão.</small></label>
          ${seg("Bobina", "larg", d.largura, [[80, "80 mm"], [58, "58 mm"]])}
          ${this.papelHtml(d)}
          ${seg("Vias por pedido", "vias", d.vias, [[1, "1 via"], [2, "2 vias"]])}
        </div>
        <label class="liga imp-auto"><input type="checkbox" data-fauto ${d.auto ? "checked" : ""}><i></i><span>Imprimir sozinho cada pedido novo<small>Sai assim que o pedido chega. Pedido com Pix pelo site sai quando o pagamento cair.</small></span></label>
        <div class="imp-form-pe"><button type="button" class="bt cara grande" data-salvar>${reg ? "Salvar" : `${ICO.mais}Adicionar impressora`}</button>${reg ? `<button type="button" class="bt fantasma" data-desistir>Cancelar</button>` : ""}</div>
      </section>`;
    },

    // o mesmo "Tamanho do papel" da janela de impressão do Windows/Chrome
    papelHtml(d) {
      const pd = papelDe(d), lista = PAPEIS[d.largura] || PAPEIS[80], outro = d.outro || !lista.some(([w, h]) => w === pd.w && h === pd.h);
      return `<label class="cp imp-papel-cp"><span>Papel no Windows</span>
        <select data-papel>${lista.map(([w, h]) => `<option value="${w}x${h}"${!outro && pd.h === h ? " selected" : ""}>${w}mm * ${h}mm${h === 297 ? " (recomendado)" : ""}</option>`).join("")}<option value="outro"${outro ? " selected" : ""}>Outro comprimento…</option></select>
        ${outro ? `<input data-papel-h type="number" inputmode="numeric" min="60" max="3300" value="${pd.h}" aria-label="Comprimento do papel em mm">` : ""}
        <small>Escolha o mesmo que aparece em “Tamanho do papel” na janela de impressão.</small></label>`;
    },

    estadoHtml(c) {
      const m = MODELOS[c.modelo], at = noAtalho();
      const auto = programaLigado()
        ? est("ok", ok, "Quem imprime é o programa", "O programa de impressão está ligado, então este navegador não imprime sozinho (para não sair duas vezes).")
        : programaParou()
        ? est("alerta", alerta, "O programa de impressão parou", "Esta loja imprime pelo programa, então o navegador não imprime sozinho. Abra “Impressora de pedidos” na Área de Trabalho do computador da impressora.")
        : c.auto
        ? est("ok", ok, "Imprime sozinho", "Cada pedido novo sai no papel assim que chega.", `<label class="liga" aria-label="Imprimir sozinho"><input type="checkbox" data-liga="auto" checked><i></i></label>`)
        : est("alerta", alerta, "Impressão sozinha desligada", "Os pedidos só saem quando você aperta Imprimir na comanda.", `<label class="liga" aria-label="Imprimir sozinho"><input type="checkbox" data-liga="auto"><i></i></label>`);
      const janela = at
        ? est("ok", ok, "Esta é a janela do atalho", "O pedido sai direto, sem a janela de imprimir.")
        : est("alerta", alerta, "Esta janela não é a do atalho", c.auto && c.aqui ? "Aqui cada pedido abre a janela de impressão e é só apertar Imprimir." : "Os pedidos saem sozinhos na janela do atalho, no computador da impressora.", `<button type="button" class="bt linha mini" data-atalho>${ICO.baixar}Atalho</button>`);
      return `<section class="imp-cartao" style="grid-area:estado">
        <div class="imp-cartao-topo"><span class="imp-selo">${ICO.impressora}</span>
          <div><span class="olho">${esc(m.nome)}</span><h2 class="h2">${esc(nomeDe(c))}</h2><p class="nota">Papel ${papelDe(c).w} × ${papelDe(c).h} mm · ${c.vias === 2 ? "2 vias" : "1 via"} por pedido</p></div></div>
        <ul class="imp-estado">
          ${auto}${janela}
          ${est("", `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 1.8"/></svg>`, "Último pedido impresso", textoUltimo(), "", "imp-ultimo")}
        </ul>
        ${!at && c.auto ? `<label class="liga imp-aqui"><input type="checkbox" data-liga="aqui" ${c.aqui ? "checked" : ""}><i></i><span>Imprimir também nesta janela<small>Só se não for usar o atalho. Cada pedido abre a janela de impressão. Não ligue nas duas janelas, senão o pedido sai duas vezes.</small></span></label>` : ""}
        <div class="imp-cartao-pe"><button type="button" class="bt cara" data-teste>${ICO.impressora}Imprimir um teste</button><button type="button" class="bt linha" data-editar>${ICO.lapis}Editar</button><button type="button" class="bt perigo" data-remover>Remover</button></div>
      </section>`;
    },

    ladoHtml(d) {
      const recentes = E.pedidos.filter(p => p.status !== "cancelado" && !p.manual).slice().sort((a, b) => (a.quando < b.quando ? 1 : -1)).slice(0, 3);
      const real = this.ver ? recentes.find(p => String(chave(p)) === this.ver) : null;
      const p = real || exemplo(), pd = papelDe(d), cls = classeDe(pd.w);
      return `<aside class="imp-lado" style="grid-area:lado" aria-label="Como vai sair o pedido">
        <span class="olho">Como vai sair o pedido</span>
        <h2 class="h2">No papel, em tamanho real</h2>
        ${recentes.length ? `<div class="seg rola imp-qual" role="group" aria-label="Ver qual pedido"><button type="button" data-ver="" class="${real ? "" : "on"}" aria-pressed="${!real}">Exemplo</button>${recentes.map(x => { const on = real === x; return `<button type="button" data-ver="${esc(chave(x))}" class="${on ? "on" : ""}" aria-pressed="${on}">nº ${esc(x.numero)}</button>`; }).join("")}</div>` : ""}
        <div class="imp-palco inteiro">
          <div class="imp-regua" style="width:${pd.w}mm" aria-hidden="true"><i></i><span>${pd.w} mm</span><i></i></div>
          <div class="imp-boca"></div>
          <div class="imp-papel" id="imp-papel">${cupom(p, d, 1, false, cls)}</div>
        </div>
        <p class="nota imp-legenda">${d.vias === 2 ? "Com 2 vias, o mesmo pedido sai duas vezes, um embaixo do outro. " : ""}Tudo em preto e negrito, que é o que a térmica imprime bem.</p>
      </aside>`;
    },

    passosHtml(d, reg) {
      const mp = d.modelo === "mp4200", pd = papelDe(d), papel = `${pd.w}mm * ${pd.h}mm`;
      const padrao = `<b>Deixe a ${mp ? "Bematech MP-4200 TH" : "impressora"} como impressora padrão.</b><small>Configurações do Windows → Impressoras e scanners: desligue “Permitir que o Windows gerencie a impressora padrão” e defina ela como padrão.</small>`;
      const atalho = `<b>Baixe o atalho do painel e abra o painel sempre por ele</b>, no computador da impressora. Na primeira vez, entre com seu e-mail e senha.<small>O atalho abre o painel numa janela só dele, que manda o pedido direto para a impressora padrão. Pode deixar ela atrás de outras janelas, só não minimize.</small>
        ${reg ? `<button type="button" class="bt linha mini imp-bt-atalho" data-atalho>${ICO.baixar}Baixar atalho do painel</button>` : `<small class="imp-depois">O botão do atalho aparece depois de adicionar a impressora.</small>`}`;
      // janela de impressão do Chrome: o que for escolhido nela uma vez fica valendo para o atalho que imprime direto
      const janela = `<b>Acerte a janela de impressão do Chrome (uma vez só).</b> Baixe o atalho de ajuste, abra, aperte <b>Imprimir um teste</b> e, na janela de impressão, em “Mais definições”, escolha:
          <span class="imp-cfg"><span>Destino</span><code>${mp ? "Bematech MP-4200 TH" : "a sua impressora"}</code><span>Tamanho do papel</span><code>${papel}</code><span>Margens</span><code>Nenhuma</code><span>Cabeçalhos e rodapés</span><code>desmarcado</code><span>Escala</span><code>Padrão</code></span>
          <small>O tamanho do papel tem que ser o mesmo escolhido em “Papel no Windows”, aqui no cadastro. Clique em Imprimir e feche essa janela. Sem isso, o Chrome encolhe o cupom, põe data e endereço nas pontas e a impressora puxa a folha inteira.</small>
          ${reg ? `<button type="button" class="bt linha mini imp-bt-atalho" data-ajuste>${ICO.baixar}Baixar atalho de ajuste</button>` : ""}`;
      const sobra = `<small>Ainda sobrou papel em branco depois do cupom? No programa da impressora (botão direito nela → Preferências de impressão ou Propriedades da impressora), ligue a opção que tira as linhas em branco do fim${mp ? " (na Bematech: Remove Empty Lines = End Of Page)" : ""}.</small>`;
      const itens = [
        mp ? `<b>Instale o programa da Bematech</b> (driver para Windows, no site da Bematech) e ligue a impressora no USB.${d.largura === 58 ? `<small>Bobina de 58 mm: coloque o espaçador dentro da impressora.</small>` : ""}`
          : `<b>Instale a impressora</b> com o programa do fabricante e ligue no USB.`,
        padrao,
        `<b>Veja o papel que o Windows mostra para a impressora</b> (na janela de impressão, em “Tamanho do papel”) e escolha o mesmo aqui no cadastro, em <b>Papel no Windows</b>.<small>Bobina de 80 mm costuma aparecer como 72mm (é a parte que a cabeça imprime); a de 58 mm, como 48mm.</small>`,
        janela,
        atalho,
        `<b>Aperte “Imprimir um teste” na janela do atalho.</b>${sobra}`,
      ];
      return `<section class="imp-passos" style="grid-area:passos">
        <span class="olho">Sem o programa · uma vez só, no computador da impressora</span>
        <h2 class="h2">Imprimir pelo navegador</h2>
        <ol>${itens.map(t => `<li>${t}</li>`).join("")}</ol>
        <p class="nota">Sem o atalho também imprime: cada pedido abre a janela de impressão e é só apertar <b>Imprimir</b>.</p>
      </section>`;
    },
  };

  // para os testes automáticos
  P.imp = { cupom, preparar, exemplo, conf, naFila, MODELOS, b64, deB64, ultimoImpresso, ativa };
})();
