/* Painel do administrador — área "WhatsApp": conecta o número da loja (QR ou código), mostra as conversas e se
   cada uma gerou pedido no site, deixa responder por aqui, liga o atendente de IA e testa o atendente sem WhatsApp.
   Quem faz o trabalho é o servidor da loja (gateway + atendente, fora deste site). Este painel fala com ele em
   /loja/*, com o mesmo login do painel: o servidor confere no banco se quem pede é o dono. */
(function () {
  const P = window.PAINEL, U = P && P.u;
  if (!P || !U) return;
  const { $, esc, aviso, cab, confirmar, verFoto, brl, hm, dm, ha, diaLocal } = U;
  const B = U.B || window.BASE;
  const GW = window.PC_WHATSAPP || "https://planet.189.73.130.189.sslip.io";
  const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICO = {
    zap: svg('<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9.5 9.5c.3 1.6 1.5 3.6 3.6 4.6l1.2-1.1 1.8.8c-.2 1.2-1.1 1.9-2.3 1.7-3-.5-5.4-3-5.9-5.9-.2-1.2.5-2.1 1.7-2.3l.8 1.8z"/>'),
    voltar: svg('<path d="m15 5-7 7 7 7"/>'), enviar: svg('<path d="M4 12 20 4l-6 16-3-7z"/><path d="m11 13 9-9"/>'),
    play: svg('<path d="M8 5.5v13l10-6.5z"/>'), recibo: svg('<path d="M6 3.5h12v17l-2.5-1.6-2 1.6-2-1.6-2 1.6-2-1.6L6 20.5z"/><path d="M9 8.5h6M9 12h6"/>'),
  };
  const ABAS = [["conversas", "Conversas"], ["relatorio", "Relatório"], ["conexao", "Conexão"], ["atendente", "Atendente"], ["imagens", "Imagens"], ["testar", "Testar"]];
  const ETAPA = { recebido: "Em análise", producao: "Em produção", motoboy: "Saiu / pronto", entregue: "Concluído", cancelado: "Cancelado" };
  const MODOS = [
    ["desligado", "Desligado", "Ninguém recebe resposta automática."],
    ["teste", "Só teste", "Responde só os números de teste."],
    ["ligado", "Ligado", "Responde todos os clientes."],
  ];
  // quando o atendente retoma a conversa que parou no meio do pedido (0 = não retoma)
  const TEMPOS_RETOMAR = [[0, "Não retomar"], [20, "20 min"], [30, "30 min"], [45, "45 min"], [60, "1 hora"]];
  const S = { aba: null, estado: null, erroLinha: "", conversas: [], assConv: "", aberta: null, fio: null, assFio: "", blobs: new Map(), timer: 0, sim: [], simVer: [], simFotos: [], simEstado: {}, simPerfil: {}, simEsperando: false, pendentes: 0, contado: 0 };

  // ---------- servidor da loja ----------
  async function api(caminho, corpo, ms) {
    const ir = async forcar => fetch(GW + "/loja" + caminho, {
      method: corpo === undefined ? "GET" : "POST",
      headers: Object.assign({ Authorization: "Bearer " + await B.tokenPainel(forcar) }, corpo === undefined ? {} : { "Content-Type": "application/json" }),
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(ms || 20000),
    });
    let r = await ir(false);
    if (r.status === 401) r = await ir(true);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.erro || "Erro " + r.status); e.status = r.status; throw e; }
    return d;
  }
  async function blobDe(arquivo) {
    if (S.blobs.has(arquivo)) return S.blobs.get(arquivo);
    const r = await fetch(GW + "/loja/midia?arquivo=" + encodeURIComponent(arquivo), { headers: { Authorization: "Bearer " + await B.tokenPainel() } });
    if (!r.ok) throw new Error("O arquivo não está mais no servidor.");
    const url = URL.createObjectURL(await r.blob());
    S.blobs.set(arquivo, url);
    return url;
  }
  const erroRede = x => x instanceof TypeError || x.name === "TimeoutError" ? "Não deu para falar com o servidor do WhatsApp. Confira a internet." : x.message;

  // ---------- telefones e pedidos ----------
  const fone = n => { const d = String(n || "").replace(/\D/g, ""); const s = d.length >= 12 && d.startsWith("55") ? d.slice(2) : d; return s.length < 10 ? (n || "") : `(${s.slice(0, 2)}) ${s.slice(2, -4)}-${s.slice(-4)}`; };
  // o WhatsApp às vezes guarda o celular sem o 9: compara sem o 55 e sem o 9 da frente
  const chaveTel = t => { let d = String(t || "").replace(/\D/g, ""); if (d.length >= 12 && d.startsWith("55")) d = d.slice(2); if (d.length === 11 && d[2] === "9") d = d.slice(0, 2) + d.slice(3); return d; };
  const numeroCompleto = t => { const d = String(t || "").replace(/\D/g, ""); return d.length === 10 || d.length === 11 ? "55" + d : d; };
  function pedidosDe(c) {
    const k = chaveTel(c && c.numero);
    if (k.length < 10) return [];
    return (P.E.pedidos || []).filter(p => !p.manual && chaveTel(p.tel_d || p.tel) === k).sort((a, b) => (a.quando < b.quando ? 1 : -1));
  }
  // "gerou pedido": pedido do site com o número da conversa, feito depois que a conversa começou
  const gerados = c => pedidosDe(c).filter(p => new Date(p.quando).getTime() >= (c.primeira || 0) - 30 * 6e4);
  const nomeDe = c => (c && (c.nome || fone(c.numero))) || "Cliente";
  const inicial = c => (nomeDe(c).replace(/[^A-Za-zÀ-ú0-9]/g, "")[0] || "?").toUpperCase();
  const precisaPessoa = c => c.pausa && c.pausa.motivo === "passou para uma pessoa";
  // a equipe respondeu: a IA só entra se o cliente ficar uns minutos sem resposta
  const comEquipe = c => c.pausa && c.pausa.motivo === "equipe na conversa";
  const minEspera = c => Math.max(1, Math.round(((c.pausa && c.pausa.esperaSegundos) || 120) / 60));
  // *negrito* e _itálico_ do WhatsApp, sem abrir HTML
  const fmt = t => esc(t).replace(/\*([^*\n]+)\*/g, "<b>$1</b>").replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, "$1<i>$2</i>").replace(/\n/g, "<br>");
  const previa = u => !u ? "" : (u.peloRobo ? "Atendente: " : u.deMim ? "Loja: " : "") + (u.texto || { audio: "Áudio", imagem: "Foto", video: "Vídeo", documento: "Arquivo", figurinha: "Figurinha", localizacao: "Localização", contato: "Contato" }[u.tipo] || "Mensagem");

  // ---------- menu: quantas conversas pedem uma pessoa ----------
  async function contarPendentes() {
    if (B.modo !== "banco" || Date.now() - S.contado < 60000) return;
    S.contado = Date.now();
    try { const d = await api("/conversas"); S.conversas = d.conversas || []; mudouPendentes(); } catch (x) {}
  }
  function mudouPendentes() {
    const n = S.conversas.filter(precisaPessoa).length;
    if (n !== S.pendentes) { S.pendentes = n; P.contaWhatsapp = n; U.pintarMenu(); }
  }
  (P.depoisDeLer = P.depoisDeLer || []).push(contarPendentes);

  // =====================================================================
  P.telas.whatsapp = {
    rotulo: "WhatsApp", icone: ICO.zap,
    montar(el) {
      if (B.modo !== "banco") {
        el.innerHTML = cab({ olho: "WhatsApp da loja · atendente", titulo: "WhatsApp" }) + `<div class="miolo"><p class="nota">A área do WhatsApp funciona com o banco de dados ligado.</p></div>`;
        return;
      }
      el.innerHTML = cab({ olho: "WhatsApp da loja · atendente", titulo: "WhatsApp", texto: "As conversas do número da loja, o que virou pedido e o atendente que responde sozinho.", acoes: `<span class="wa-st" id="wa-st"><i></i>Conferindo…</span>` })
        + `<div class="miolo wa-miolo"><nav class="abas wa-abas" id="wa-abas" aria-label="Partes do WhatsApp"></nav><div id="wa-corpo"><p class="nota">Carregando…</p></div></div>`;
      el.onclick = e => clique(e, el);
      el.onkeydown = e => {
        if (e.key === "Enter" && !e.shiftKey && e.target.matches("#wa-resp-txt, #wa-sim-txt")) { e.preventDefault(); (e.target.id === "wa-resp-txt" ? responder : simular)(el); }
        if (e.key === "Enter" && e.target.matches("[data-wa-enter]")) { e.preventDefault(); const b = $(e.target.dataset.waEnter, el); if (b) b.click(); }
      };
      S.assConv = ""; S.assFio = "";
      passo(el, true);
    },
  };

  function abas(el) {
    const n = S.conversas.filter(precisaPessoa).length;
    $("#wa-abas", el).innerHTML = ABAS.map(([k, t]) => `<button data-wa-aba="${k}" class="${S.aba === k ? "on" : ""}"${S.aba === k ? ' aria-current="page"' : ""}>${t}${k === "conversas" && n ? `<b>${n}</b>` : ""}</button>`).join("");
  }
  function irAba(el, aba) {
    S.aba = aba; abas(el);
    const corpo = $("#wa-corpo", el);
    if (aba === "conversas") { S.assConv = ""; S.assFio = ""; corpo.innerHTML = `<div class="wa-conv${S.aberta ? " aberta" : ""}" id="wa-conv"><div class="wa-lista" id="wa-lista"></div><section class="wa-fio" id="wa-fio" aria-label="Conversa"></section></div>`; desenharLista(el); desenharFio(el, true); }
    if (aba === "conexao") desenharConexao(el);
    if (aba === "atendente") desenharAtendente(el);
    if (aba === "imagens") abrirImagens(el);
    if (aba === "testar") desenharTeste(el);
    if (aba === "relatorio") abrirRelatorio(el);
  }

  // ---------- relatório da atendente ----------
  const PERIODOS = [["hoje", "Hoje"], ["7", "7 dias"], ["30", "30 dias"], ["tudo", "Desde o começo"]];
  // começo do período no horário da loja (UTC−4)
  const inicioPeriodo = p => p === "tudo" ? 0 : (Math.floor((Date.now() - 4 * 36e5) / 864e5) - (p === "hoje" ? 0 : +p - 1)) * 864e5 + 4 * 36e5;
  // mesmo cliente com ou sem 55 e com ou sem o nono dígito
  const mesmoTel = t => { let d = String(t || "").replace(/\D/g, ""); if (d.length >= 12 && d.startsWith("55")) d = d.slice(2); return d.slice(0, 2) + d.slice(-8); };
  function contas(desde) {
    const E = P.E, vale = E.pedidos.filter(p => p.status !== "cancelado").map(p => ({ p, em: +new Date(p.quando), tel: mesmoTel(p.tel_d || p.tel) }));
    const dela = vale.filter(x => x.p.canal === "whatsapp" && x.em >= desde);
    const chamados = E.checkouts.filter(c => c.bia && +new Date(c.bia) >= desde);
    // recuperado: a pessoa pediu (no site ou na conversa) em até 3 dias depois de a Bia chamar
    const voltou = new Map();
    let recuperados = 0;
    chamados.forEach(c => {
      const em = +new Date(c.bia), tel = mesmoTel(c.tel_d || c.tel);
      const dele = vale.filter(x => x.tel === tel && x.em > em && x.em - em < 3 * 864e5);
      if (dele.length) { recuperados++; dele.forEach(x => voltou.set(x.p.id || x.p.numero, +x.p.total || 0)); }
    });
    const vendido = dela.reduce((s, x) => s + (+x.p.total || 0), 0);
    return { pedidos: dela.length, clientes: new Set(dela.map(x => x.tel)).size, vendido, ticket: dela.length ? vendido / dela.length : 0,
      chamados: chamados.length, recuperados, voltou: [...voltou.values()].reduce((a, b) => a + b, 0) };
  }
  async function abrirRelatorio(el) {
    const corpo = $("#wa-corpo", el); if (!corpo) return;
    S.periodo = S.periodo || "tudo";
    const periodo = S.periodo, desde = inicioPeriodo(periodo), c = contas(desde);
    let t = null, erro = "";
    const pinta = () => {
      if (S.aba !== "relatorio" || S.periodo !== periodo) return;
      const n = v => t ? v : "…", parte = (a, b) => b ? Math.min(100, Math.round(a / b * 100)) : 0;
      const funil = (titulo, de, rotDe, para, rotPara, dica) => `<section class="wa-rel-bloco"><h3>${titulo}</h3>
        <div class="wa-rel-funil"><p><b class="num">${de}</b><span>${rotDe}</span></p><i aria-hidden="true">→</i><p class="ganho"><b class="num">${para}</b><span>${rotPara}</span></p></div>
        <div class="wa-rel-barra" aria-hidden="true"><i style="width:${typeof de === "number" ? parte(para, de) : 0}%"></i></div><p class="nota">${dica}</p></section>`;
      corpo.innerHTML = `<div class="wa-rel">
        <div class="wa-tempos" role="radiogroup" aria-label="Período">${PERIODOS.map(([k, r]) => `<button role="radio" aria-checked="${k === periodo}" class="${k === periodo ? "on" : ""}" data-wa-periodo="${k}">${r}</button>`).join("")}</div>
        <section class="wa-rel-topo"><span class="olho">A Bia já vendeu</span><b class="num">${brl(c.vendido)}</b>
          <p>${c.pedidos} ${c.pedidos === 1 ? "pedido fechado" : "pedidos fechados"} por ela na conversa${c.pedidos ? ` · média de ${brl(c.ticket)} por pedido` : ""}</p></section>
        ${erro ? `<p class="nota">${esc(erro)}</p>` : ""}
        ${funil("Atendimentos", t ? t.conversas : "…", "clientes que ela atendeu", c.clientes, "fizeram pedido", t && t.conversas ? `${parte(c.clientes, t.conversas)} de cada 100 atendidos compraram.` : "Conta cada cliente uma vez.")}
        ${funil("Carrinhos abandonados", c.chamados, "que ela chamou", c.recuperados, "recuperados", c.recuperados ? `${brl(c.voltou)} voltaram em pedidos, até 3 dias depois de ela chamar.` : "Recuperado é quem pediu em até 3 dias depois de ela chamar, no site ou na conversa.")}
        <dl class="wa-rel-mais"><div><dt>Mensagens que ela mandou</dt><dd class="num">${n(t && t.respostas)}</dd></div><div><dt>Áudios de clientes que ela ouviu</dt><dd class="num">${n(t && t.audios)}</dd></div></dl>
        <p class="nota">Pedidos cancelados não entram. O painel guarda os pedidos dos últimos 200 dias e os carrinhos dos últimos 45.</p></div>`;
    };
    pinta();
    try { t = await api("/relatorio?desde=" + desde); } catch (x) { erro = erroRede(x); }
    pinta();
  }

  // ---------- leitura de tempos em tempos (só com a área aberta) ----------
  async function passo(el, primeira) {
    clearTimeout(S.timer);
    if (location.hash.replace("#", "") !== "whatsapp") return;
    try {
      S.estado = await api("/estado");
      S.erroLinha = "";
    } catch (x) { S.erroLinha = erroRede(x); }
    pintarLinha(el);
    if (primeira) {
      if (!S.aba) S.aba = S.estado && S.estado.status === "conectado" ? "conversas" : "conexao";
      if (S.aba === "conversas") await lerConversas();
      irAba(el, S.aba);
    } else if (S.aba === "conexao") desenharConexao(el, true);
    else if (S.aba === "atendente") infoAtendente(el);
    if (S.aba === "conversas" && !primeira) {
      await lerConversas();
      desenharLista(el);
      if (S.aberta) await lerFio(el);
    }
    const rapido = S.aba === "conexao" && S.estado && ["qr", "conectando", "desligado"].includes(S.estado.status);
    S.timer = setTimeout(() => passo(el), rapido ? 2500 : 6000);
  }
  async function lerConversas() {
    try { const d = await api("/conversas"); S.conversas = d.conversas || []; S.contado = Date.now(); mudouPendentes(); } catch (x) {}
  }
  function pintarLinha(el) {
    const st = $("#wa-st", el); if (!st) return;
    const e = S.estado;
    if (S.erroLinha || !e) { st.className = "wa-st"; st.innerHTML = `<i></i>Servidor fora do ar`; st.title = S.erroLinha; return; }
    const at = e.atendente && e.atendente.config, modo = at ? at.modo : null;
    const txt = e.status === "conectado" ? `Conectado · ${fone(e.numero)}` : e.status === "qr" ? "Esperando o QR" : ["conectando", "reconectando"].includes(e.status) ? "Conectando…" : "Sem número conectado";
    st.className = "wa-st" + (e.status === "conectado" ? " on" : ["qr", "conectando", "reconectando", "desligado"].includes(e.status) ? " espera" : "");
    st.innerHTML = `<i></i>${esc(txt)}${modo ? `<em>Atendente: ${modo === "ligado" ? "ligado" : modo === "teste" ? "só teste" : "desligado"}</em>` : ""}`;
    st.title = "";
  }

  // =====================================================================
  // CONVERSAS
  function desenharLista(el) {
    const alvo = $("#wa-lista", el); if (!alvo) return;
    const ass = JSON.stringify(S.conversas.map(c => [c.id, c.total, c.pausa && c.pausa.motivo, c.nome])) + "|" + S.aberta + "|" + (P.E.pedidos || []).length;
    if (ass === S.assConv) return;
    S.assConv = ass;
    abas(el);
    if (!S.conversas.length) {
      alvo.innerHTML = `<div class="wa-vazio"><span class="wa-vazio-ico">${ICO.zap}</span><b>Nenhuma conversa ainda</b><p>Quando alguém escrever para o número da loja, a conversa aparece aqui.</p>${S.estado && S.estado.status !== "conectado" ? `<button class="bt cara" data-wa-aba="conexao">Conectar o número</button>` : ""}</div>`;
      return;
    }
    alvo.innerHTML = S.conversas.map(c => {
      const g = gerados(c)[0], u = c.ultima || {};
      return `<button class="wa-item${S.aberta === c.id ? " on" : ""}" data-wa-abrir="${esc(c.id)}">
        <span class="wa-av">${esc(inicial(c))}</span>
        <span class="wa-item-txt"><b>${esc(nomeDe(c))}</b><span>${esc(previa(u))}</span>
          <span class="wa-chips">${precisaPessoa(c) ? `<em class="chip wa-pessoa">Precisa de você</em>` : comEquipe(c) ? `<em class="chip wa-pausa">Equipe atendendo</em>` : c.pausa ? `<em class="chip wa-pausa">Atendente pausado</em>` : ""}${g ? `<em class="chip wa-pedido">Pedido nº ${esc(g.numero)}</em>` : ""}</span></span>
        <span class="wa-item-lado">${u.quando ? esc(curto(u.quando)) : ""}</span>
      </button>`;
    }).join("");
  }
  const curto = t => diaLocal(t) === diaLocal(Date.now()) ? hm(t) : dm(t);

  async function lerFio(el) {
    if (!S.aberta) return;
    try { S.fio = await api("/conversa?id=" + encodeURIComponent(S.aberta)); } catch (x) { if (!S.fio) S.fio = { erro: erroRede(x) }; }
    desenharFio(el);
  }
  function desenharFio(el, novo) {
    const alvo = $("#wa-fio", el); if (!alvo) return;
    const conv = $("#wa-conv", el); if (conv) conv.classList.toggle("aberta", !!S.aberta);
    if (!S.aberta) { alvo.innerHTML = `<div class="wa-fio-vazio"><span class="wa-vazio-ico">${ICO.zap}</span><p>Escolha uma conversa para ler e responder.</p></div>`; S.assFio = ""; return; }
    const f = S.fio;
    if (!f || f.id !== S.aberta) { if (novo) alvo.innerHTML = `<p class="nota wa-carregando">Carregando a conversa…</p>`; return; }
    if (f.erro) { alvo.innerHTML = `<p class="nota wa-carregando">${esc(f.erro)}</p>`; return; }
    const c = Object.assign({}, f.resumo || {}, { pausa: f.pausa });
    const ass = (f.mensagens || []).length + "|" + ((f.mensagens || []).slice(-1)[0] || {}).id + "|" + JSON.stringify(f.pausa) + "|" + JSON.stringify(f.ficha && f.ficha.gostos) + "|" + (P.E.pedidos || []).length;
    if (ass === S.assFio && $("#wa-msgs", alvo)) return;
    const primeiraVez = !$("#wa-msgs", alvo) || alvo.dataset.id !== S.aberta;
    const caixa = $("#wa-msgs", alvo), noFim = !caixa || caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 80;
    S.assFio = ass;
    const peds = pedidosDe(c), desta = new Set(gerados(c).map(p => p.id || p.numero));
    const cabeca = `<header class="wa-fio-cab">
        <button class="wa-voltar" data-wa-fechar aria-label="Voltar para as conversas">${ICO.voltar}</button>
        <span class="wa-av">${esc(inicial(c))}</span>
        <div class="wa-fio-quem"><h2>${esc(nomeDe(c))}</h2><small>${c.numero ? `<a href="https://wa.me/${esc(String(c.numero).replace(/\D/g, ""))}" target="_blank" rel="noopener">${esc(fone(c.numero))}</a>` : "Número escondido pelo WhatsApp"}</small></div>
        ${c.pausa ? `<div class="wa-pausa${precisaPessoa(c) ? " pessoa" : ""}"><span>${precisaPessoa(c) ? `<b>Precisa de você.</b> ${esc(c.pausa.resumo || "")} A IA só responde se o cliente ficar ${minEspera(c)} min sem resposta.` : comEquipe(c) ? `<b>Equipe atendendo.</b> A IA só responde se o cliente ficar ${minEspera(c)} min sem resposta` : "Atendente pausado nesta conversa"}<small>até ${esc(hm(c.pausa.pausadoAte))}${diaLocal(c.pausa.pausadoAte) !== diaLocal(Date.now()) ? " de " + esc(dm(c.pausa.pausadoAte)) : ""}</small></span><button class="bt linha mini" data-wa-retomar>Voltar o atendente</button></div>` : ""}
      </header>
      ${peds.length ? `<div class="wa-peds" aria-label="Pedidos deste cliente">${peds.slice(0, 6).map(p => `<div class="wa-ped${desta.has(p.id || p.numero) ? " desta" : ""}">${ICO.recibo}<span><b>Pedido nº ${esc(p.numero)}</b><small>${esc(dm(p.quando))} às ${esc(hm(p.quando))} · ${esc(brl(p.total))}</small><em>${esc(ETAPA[p.status] || p.status)}${desta.has(p.id || p.numero) ? " · desta conversa" : ""}</em></span></div>`).join("")}</div>` : ""}
      ${f.ficha && (f.ficha.gostos || []).length ? `<div class="wa-ficha" aria-label="O que o atendente já sabe deste cliente"><span class="olho">Ele já sabe</span><ul>${f.ficha.gostos.map(g => `<li>${esc(g)}</li>`).join("")}</ul></div>` : ""}`;
    let ultimoDia = "";
    const msgs = (f.mensagens || []).map(m => {
      const d = diaLocal(m.quando), sep = d !== ultimoDia ? `<span class="wa-dia">${d === diaLocal(Date.now()) ? "Hoje" : esc(dm(m.quando))}</span>` : "";
      ultimoDia = d;
      const lado = m.peloRobo ? "wa-nos" : m.deMim ? "wa-loja" : "wa-cli";
      const quem = m.peloRobo ? `<span class="quem">Atendente</span>` : m.deMim ? `<span class="quem">${m.painel ? "Loja · pelo painel" : "Loja"}</span>` : "";
      let corpo = "";
      if (m.tipo === "imagem") corpo = m.arquivo ? `<img data-wa-arq="${esc(m.arquivo)}" alt="Foto">` : m.url ? `<img src="${esc(m.url)}" alt="Foto" loading="lazy">` : `<i class="wa-tipo">Foto</i>`;
      else if (m.tipo === "audio") corpo = m.arquivo ? `<button class="wa-ouvir" data-wa-ouvir="${esc(m.arquivo)}">${ICO.play}Ouvir áudio${m.segundos ? ` · ${m.segundos} s` : ""}</button>` : `<i class="wa-tipo">Áudio</i>`;
      else if (m.tipo !== "texto") corpo = `<i class="wa-tipo">${esc({ video: "Vídeo", documento: "Arquivo", figurinha: "Figurinha", localizacao: "Localização", contato: "Contato" }[m.tipo] || "Mensagem")}</i>`;
      const texto = m.texto && (m.tipo === "texto" || m.tipo === "localizacao" || m.tipo === "contato" || corpo) ? `<span class="wa-t">${fmt(m.texto)}</span>` : "";
      return `${sep}<div class="wa-b ${lado}">${quem}${corpo}${texto}<time>${esc(hm(m.quando))}</time></div>`;
    }).join("");
    const conectado = S.estado && S.estado.status === "conectado";
    if (primeiraVez) {
      alvo.dataset.id = S.aberta;
      alvo.innerHTML = `<div id="wa-fio-cab">${cabeca}</div><div class="wa-msgs" id="wa-msgs">${msgs || `<p class="nota">Sem mensagens.</p>`}</div>
        <div class="wa-resp"><textarea id="wa-resp-txt" rows="1" placeholder="${conectado ? "Responder como a loja…" : "Conecte o número para responder"}"${conectado ? "" : " disabled"}></textarea><button class="bt cara so-ic" id="wa-resp-bt" data-wa-responder aria-label="Enviar"${conectado ? "" : " disabled"}>${ICO.enviar}</button></div>
        <p class="wa-resp-nota">Respondendo por aqui (ou pelo celular), a IA espera 2 minutos depois de cada mensagem do cliente e só responde se ninguém da loja responder.</p>`;
    } else {
      $("#wa-fio-cab", alvo).innerHTML = cabeca;
      $("#wa-msgs", alvo).innerHTML = msgs;
    }
    const cx = $("#wa-msgs", alvo);
    if (primeiraVez || noFim) cx.scrollTop = cx.scrollHeight;
    carregarFotos(alvo);
  }
  function carregarFotos(alvo) {
    alvo.querySelectorAll("img[data-wa-arq]:not([src])").forEach(img => blobDe(img.dataset.waArq).then(u => { img.src = u; }).catch(() => { img.replaceWith(Object.assign(document.createElement("i"), { className: "wa-tipo", textContent: "Foto (não está mais no servidor)" })); }));
  }
  async function responder(el) {
    const t = $("#wa-resp-txt", el), bt = $("#wa-resp-bt", el);
    const texto = t && t.value.trim(); if (!texto || !S.aberta || !S.fio || !S.fio.resumo) return;
    t.disabled = bt.disabled = true;
    try {
      await api("/enviar", { chat: S.fio.resumo.chat, texto });
      t.value = ""; S.assFio = "";
      await lerFio(el);
    } catch (x) { aviso(erroRede(x)); }
    t.disabled = bt.disabled = false; t.focus();
  }

  // =====================================================================
  // CONEXÃO
  function desenharConexao(el, soAtualizar) {
    const corpo = $("#wa-corpo", el); if (!corpo) return;
    const e = S.estado;
    if (S.erroLinha || !e) { corpo.innerHTML = `<div class="wa-card wa-erro"><h3>Servidor do WhatsApp fora do ar</h3><p class="nota">${esc(S.erroLinha || "Tentando de novo…")}</p></div>`; return; }
    const chave = e.status + "|" + (e.qr || "").length + (e.qr || "").slice(-24) + "|" + (e.codigo || "") + "|" + (e.numero || "") + "|" + (e.motivo || "");
    if (soAtualizar && corpo.dataset.chave === chave) return;
    corpo.dataset.chave = chave;
    if (e.status === "conectado") {
      corpo.innerHTML = `<div class="wa-ligado">
        <span class="olho">Número conectado</span>
        <b class="wa-ligado-num num">${esc(fone(e.numero))}</b>
        ${e.nome ? `<span class="wa-ligado-nome">${esc(e.nome)}</span>` : ""}
        <p>As mensagens desse número chegam em <b>Conversas</b>. O celular continua funcionando normal, como no WhatsApp Web.</p>
        <div class="wa-ligado-acoes"><button class="bt cara" data-wa-aba="conversas">Ver as conversas</button><button class="bt perigo" data-wa-desconectar>Desconectar o número</button></div>
      </div>`;
      return;
    }
    if (e.status === "qr" && e.qr) {
      corpo.innerHTML = `<div class="wa-conexao">
        <div class="wa-qr-lado"><div class="wa-qr"><img src="${e.qr}" alt="QR code para conectar o WhatsApp da loja"></div><p class="nota">O QR muda sozinho a cada poucos segundos.</p></div>
        <div class="wa-passos">
          <span class="olho">Conectar o número da loja</span><h2 class="h2">Leia o QR com o celular da loja</h2>
          <ol><li><b>Abra o WhatsApp</b> no celular do número que vai atender.</li><li>Toque em <b>Aparelhos conectados</b> (nos três pontinhos ou em Configurações) e em <b>Conectar aparelho</b>.</li><li><b>Aponte a câmera</b> para o QR.</li></ol>
          <div class="wa-codigo"><span class="olho">O celular não está aqui?</span><p class="nota">Conecte por código: digite o número e, no celular, toque em “Conectar com número de telefone”.</p>
            <div class="wa-linha-campo"><input class="cx" id="wa-tel" inputmode="numeric" placeholder="55 69 99999-9999" data-wa-enter="#wa-codigo-bt" aria-label="Número com 55 e DDD"><button class="bt cara" id="wa-codigo-bt" data-wa-codigo>Gerar código</button></div>
            ${e.codigo ? `<b class="wa-cod num">${esc(e.codigo)}</b>` : ""}</div>
        </div></div>`;
      return;
    }
    if (["parado", "desconectado", "reconectando"].includes(e.status)) {
      corpo.innerHTML = `<div class="wa-card wa-erro"><h3>${e.status === "reconectando" ? "Reconectando" : "Sem número conectado"}</h3><p class="nota">${esc(e.motivo || "Conecte o número da loja para receber as conversas.")}</p><button class="bt cara" data-wa-reconectar>${e.status === "desconectado" ? "Gerar o QR" : "Reconectar"}</button></div>`;
      return;
    }
    corpo.innerHTML = `<div class="wa-card"><h3>Preparando o QR…</h3><p class="nota">Leva alguns segundos.</p><span class="wa-roda" aria-hidden="true"></span></div>`;
  }

  // =====================================================================
  // ATENDENTE
  function desenharAtendente(el) {
    const corpo = $("#wa-corpo", el); if (!corpo) return;
    const e = S.estado || {}, at = (e.atendente && e.atendente.config) || null;
    if (!at) { corpo.innerHTML = `<div class="wa-card wa-erro"><h3>Atendente não encontrado</h3><p class="nota">${esc(S.erroLinha || "O atendente ainda não foi instalado no servidor da loja.")}</p></div>`; return; }
    corpo.innerHTML = `<div class="wa-at">
      <section class="wa-modo">
        <span class="olho">Atendente de IA</span><h2 class="h2">Quem recebe resposta automática</h2>
        <div class="wa-modos" role="radiogroup">${MODOS.map(([k, t, d]) => `<button role="radio" aria-checked="${at.modo === k}" class="${at.modo === k ? "on" : ""}" data-wa-modo="${k}"><b>${t}</b><small>${d}</small></button>`).join("")}</div>
        <p class="wa-modo-nota" id="wa-modo-nota"></p>
      </section>
      <section class="wa-card"><h3>Números de teste</h3><p class="nota">No modo “Só teste”, o atendente responde só estes números. Um por linha, com DDD.</p>
        <label class="cp"><textarea id="wa-testes" rows="3" placeholder="(69) 99999-9999">${esc((at.numerosTeste || []).map(fone).join("\n"))}</textarea></label>
        <button class="bt cara" data-wa-salvar-testes>Salvar números</button></section>
      <section class="wa-card"><h3>Aviso quando precisar de alguém</h3><p class="nota">Quando o atendente passar o cliente para uma pessoa, este WhatsApp recebe um aviso com o resumo e o link da conversa.</p>
        <label class="cp"><input id="wa-aviso" inputmode="tel" placeholder="(69) 99999-9999" value="${esc(at.numeroAviso ? fone(at.numeroAviso) : "")}" data-wa-enter="#wa-aviso-bt"></label>
        <button class="bt cara" id="wa-aviso-bt" data-wa-salvar-aviso>Salvar</button></section>
      <section class="wa-card"><h3>Conversa que parou no meio</h3><p class="nota">Se o cliente parar de responder antes de fechar o pedido, o atendente manda uma mensagem gentil, uma vez só, lembrando o que faltava. Só com a loja aberta.</p>
        <div class="wa-tempos" role="radiogroup" aria-label="Quando retomar a conversa">${TEMPOS_RETOMAR.map(([v, t]) => { const r = at.recuperar || {}, on = v ? r.ligado !== false && +r.depoisMinutos === v : r.ligado === false; return `<button role="radio" aria-checked="${on}" class="${on ? "on" : ""}" data-wa-retomar-min="${v}">${t}</button>`; }).join("")}</div></section>
      <section class="wa-card"><h3>Carrinho abandonado</h3><p class="nota">Quem pôs no carrinho do site e não finalizou recebe uma mensagem da Bia depois de 10 minutos, uma vez só, com a loja aberta (no máximo 30 por dia). Vale para quem já deixou nome e WhatsApp no site.</p>
        <div class="wa-tempos" role="radiogroup" aria-label="Chamar o carrinho abandonado">${[[1, "Chamar"], [0, "Não chamar"]].map(([v, t]) => { const on = ((at.abandono || {}).ligado !== false) === !!v; return `<button role="radio" aria-checked="${on}" class="${on ? "on" : ""}" data-wa-abandono="${v}">${t}</button>`; }).join("")}</div></section>
      <section class="wa-card"><h3>Chave da Anthropic</h3><p class="nota" id="wa-chave-st"></p>
        <div class="wa-linha-campo"><input class="cx" type="password" id="wa-chave" autocomplete="off" spellcheck="false" placeholder="sk-ant-…" data-wa-enter="#wa-chave-bt" aria-label="Chave da Anthropic"><button class="bt cara" id="wa-chave-bt" data-wa-salvar-chave>Salvar</button></div></section>
      <section class="wa-card wa-info"><h3>O que ele sabe</h3><dl id="wa-info"></dl><button class="bt linha" data-wa-aba="testar">Testar o atendente</button></section>
    </div>`;
    infoAtendente(el);
  }
  function infoAtendente(el) {
    const e = S.estado || {}, at = (e.atendente && e.atendente.config) || {}, s = (e.atendente && e.atendente.saude) || null;
    const nota = $("#wa-modo-nota", el);
    if (nota) nota.textContent = at.modo === "teste" && !(at.numerosTeste || []).length ? "No modo “Só teste” sem número de teste, ninguém recebe resposta. Coloque um número abaixo."
      : at.modo === "teste" ? "No modo “Só teste”, o atendente responde só os números abaixo; o pedido que ele fecha com eles vai para a cozinha como um pedido do site."
      : at.modo === "ligado" && e.status !== "conectado" ? "Ligado, mas sem número conectado: conecte o número em Conexão." : at.modo === "ligado" ? "O atendente responde todos os clientes que escreverem para o número da loja." : "";
    const ch = $("#wa-chave-st", el), k = e.chave || {};
    if (ch) ch.innerHTML = k.tem ? `<b class="wa-ok">Chave salva · termina em ${esc(k.fim)}</b> Para trocar, cole a nova e salve.` : `<b class="wa-falta">Nenhuma chave.</b> Crie em platform.claude.com e cole aqui.`;
    const info = $("#wa-info", el);
    if (info) info.innerHTML = s ? `<dt>Cardápio</dt><dd>${s.produtos} produtos e ${s.fotos} fotos, lidos do site${s.cardapioLido ? ` às ${esc(hm(s.cardapioLido))}` : ""}${s.erroCardapio ? ` · <span class="wa-falta">última leitura falhou</span>` : ""}</dd>
      <dt>Preços, fotos e taxas</dt><dd>Os mesmos do cardápio do site. Produto travado ou pausado ele não oferece.</dd>
      <dt>Pedidos</dt><dd>Anota o pedido na conversa (escolhas, entrega, pagamento), confere o total com a conta do cardápio e, quando o cliente confirma, manda para a cozinha como um pedido do site. Responde também em que etapa está o pedido.</dd>
      <dt>Vendas</dt><dd>Mostra fotos, descobre do que a pessoa gosta para indicar e, antes de fechar, oferece um adicional que o produto permite e algo que combine com o pedido (de preferência a promoção do dia), sem insistir.</dd>
      <dt>Clientes</dt><dd>Lembra dos pedidos de quem já comprou: pergunta se gostou do último, oferece repetir, confirma o mesmo endereço e guarda o que a pessoa gosta para a próxima vez.</dd>
      <dt>Áudio</dt><dd>${s.audio ? "Entende os áudios dos clientes: transcreve aqui no servidor da loja, em poucos segundos, e responde por escrito." : s.audioLigado ? `<span class="wa-falta">O ouvido não respondeu agora:</span> por enquanto ele pede para o cliente escrever.` : "Desligado: pede para o cliente escrever."}</dd>
      <dt>Modelo</dt><dd>${esc(/haiku/.test(s.modelo) ? "Claude Haiku (o mais econômico)" : s.modelo)}</dd>
      <dt>Respostas hoje</dt><dd class="num">${s.hojeRespostas || 0}</dd>` : `<dt>Situação</dt><dd class="wa-falta">O atendente não respondeu agora.</dd>`;
  }
  async function salvarAtendente(el, mudanca, recado) {
    try {
      const r = await api("/atendente", mudanca);
      if (!r.ok) return aviso(r.erro || "Não deu para salvar.");
      if (S.estado && S.estado.atendente) S.estado.atendente.config = r.atendente;
      aviso(recado); pintarLinha(el);
      if (S.aba === "atendente") desenharAtendente(el);
    } catch (x) { aviso(erroRede(x)); }
  }

  // =====================================================================
  // IMAGENS (as fotos que o atendente manda; mudar aqui não muda o site)
  const urlFoto = arquivo => GW + "/imagens/" + arquivo;
  function linhaImagem(i) {
    const nome = "Capa do cardápio", apagada = i.origem === "apagada";
    const selo = apagada ? `<em class="apagada">Sem capa: o link vai só em texto</em>` : i.origem === "trocada" ? `<em class="trocada">Trocada por você</em>` : i.arquivo ? `<em>Original</em>` : `<em class="apagada">Copiando do site…</em>`;
    return `<li class="wa-img${apagada ? " vazia" : ""}" data-wa-img-nome="${esc(i.nome)}">
      <span class="wa-img-q">${i.arquivo ? `<button type="button" data-wa-img-ver="${esc(urlFoto(i.arquivo))}" aria-label="Ver ${nome} grande"><img src="${esc(urlFoto(i.arquivo))}" alt="${nome}"></button>` : `<i>sem foto</i>`}</span>
      <div class="wa-img-txt"><b>${nome}</b>${selo}<small></small></div>
      <div class="wa-img-acoes">
        <label class="bt cara">${i.arquivo ? "Trocar" : "Enviar foto"}<input type="file" accept="image/jpeg,image/png,image/webp" data-wa-img-arq></label>
        ${i.arquivo ? `<button class="bt linha" data-wa-img="apagar">Apagar</button>` : ""}
        ${i.origem === "trocada" || apagada ? `<button class="bt linha" data-wa-img="voltar">Voltar a original</button>` : ""}
      </div></li>`;
  }
  function desenharImagens(el) {
    const corpo = $("#wa-corpo", el); if (!corpo || S.aba !== "imagens" || !S.imagens) return;
    corpo.innerHTML = `<div class="wa-imagens">
      <p class="wa-img-aviso">Aqui ficam só as imagens do atendente que <b>não são de produto</b>. As fotos dos produtos são as do site: troque no <b>Cardápio</b> (toque na foto para ver, copiar ou baixar) e ele passa a usar em poucos minutos.<span>As fotos podem ser <b>deitadas (16:9)</b>, com o produto no meio.</span></p>
      <h3>Capa que vai com o link do cardápio</h3><ul>${linhaImagem(S.imagens.capa)}</ul></div>`;
    corpo.querySelectorAll(".wa-img img").forEach(img => {
      const medir = () => {
        const w = img.naturalWidth, h = img.naturalHeight, m = img.closest(".wa-img").querySelector("small"); if (!w) return;
        m.textContent = `${w} × ${h}`;
      };
      if (img.complete) medir(); else img.onload = medir;
    });
    corpo.querySelectorAll("[data-wa-img-arq]").forEach(c => { c.onchange = () => trocarImagem(el, c); });
  }
  async function abrirImagens(el) {
    const corpo = $("#wa-corpo", el);
    if (S.imagens) desenharImagens(el); else corpo.innerHTML = `<p class="nota">Carregando as fotos…</p>`;
    try { S.imagens = await api("/imagens", undefined, 60000); desenharImagens(el); }
    catch (x) { if (S.aba === "imagens" && !S.imagens) corpo.innerHTML = `<p class="nota">${esc(erroRede(x))}</p>`; }
  }
  async function mudarImagem(el, mudanca, recado) {
    try { S.imagens = await api("/imagens", mudanca, 60000); desenharImagens(el); aviso(recado); }
    catch (x) { aviso(erroRede(x)); desenharImagens(el); }
  }
  // diminui para no máximo 1350 px e vira JPG antes de enviar (foto de celular tem vários MB)
  function reduzir(arquivo) {
    return new Promise((ok, falha) => {
      const url = URL.createObjectURL(arquivo), img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1350 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.88));
      };
      img.onerror = () => { URL.revokeObjectURL(url); falha(new Error("Não consegui abrir essa imagem. Use JPG ou PNG.")); };
      img.src = url;
    });
  }
  async function trocarImagem(el, campo) {
    const arquivo = campo.files[0], linha = campo.closest(".wa-img"); if (!arquivo) return;
    linha.classList.add("enviando");
    try { await mudarImagem(el, { nome: linha.dataset.waImgNome, acao: "trocar", dados: await reduzir(arquivo) }, "Foto trocada para o atendente"); }
    catch (x) { linha.classList.remove("enviando"); aviso(x.message); }
  }

  // =====================================================================
  // TESTAR (o atendente responde aqui, sem WhatsApp)
  function desenharTeste(el) {
    const corpo = $("#wa-corpo", el); if (!corpo) return;
    corpo.innerHTML = `<div class="wa-teste">
      <div class="wa-teste-lado"><span class="olho">Testar sem WhatsApp</span><h2 class="h2">Converse como se fosse um cliente</h2>
        <p class="nota">O atendente responde e anota o pedido aqui, com o cardápio, os preços e as fotos de agora. Nada vai para o WhatsApp nem para a cozinha. Uma conversa até fechar o pedido custa cerca de 1 centavo de dólar na Anthropic.</p>
        <label class="cp"><span>Número do cliente (opcional)</span><input id="wa-sim-num" inputmode="tel" placeholder="(69) 99999-9999"></label>
        <p class="nota wa-sim-num-nota">Com o número de quem já pediu, ele lembra dos pedidos dessa pessoa (pergunta se gostou, oferece repetir, confirma o endereço) e responde “cadê meu pedido”.</p>
        <div class="wa-sim-acoes"><button class="bt linha" data-wa-sim-sumiu>Cliente parou de responder</button><button class="bt linha" data-wa-sim-limpar>Começar de novo</button></div></div>
      <section class="wa-fio wa-sim"><div class="wa-msgs" id="wa-sim-msgs"></div>
        <div class="wa-resp"><textarea id="wa-sim-txt" rows="1" placeholder="Escreva como o cliente escreveria…"></textarea><button class="bt cara so-ic" id="wa-sim-bt" data-wa-simular aria-label="Enviar">${ICO.enviar}</button></div></section>
    </div>`;
    desenharSim(el);
  }
  function desenharSim(el) {
    const cx = $("#wa-sim-msgs", el); if (!cx) return;
    cx.innerHTML = (S.simVer.length ? S.simVer.map(m => m.quem === "nota" ? `<p class="wa-nota-sist${m.ok ? " ok" : m.info ? " info" : ""}">${esc(m.texto)}</p>`
      : `<div class="wa-b ${m.quem === "cliente" ? "wa-cli" : "wa-nos"}${m.foto ? " wa-com-foto" : ""}">${m.quem === "cliente" ? "" : `<span class="quem">Atendente</span>`}${m.foto ? `<img src="${esc(m.foto)}" alt="${esc(m.nomeFoto || "Foto do produto")}">` : ""}${m.texto ? `<span class="wa-t">${fmt(m.texto)}</span>` : ""}</div>`).join("")
      : `<p class="wa-sim-dica">Experimente fazer um pedido: “oi”, “quero um fondue clássico”… e vá respondendo como um cliente.</p>`)
      + (S.simEsperando ? `<div class="wa-b wa-nos wa-digitando" aria-label="Digitando"><i></i><i></i><i></i></div>` : "");
    cx.scrollTop = cx.scrollHeight;
  }
  // retomar: testa a mensagem que o atendente manda quando o cliente para de responder no meio do pedido
  async function simular(el, retomar) {
    const t = $("#wa-sim-txt", el); const texto = retomar ? "" : t && t.value.trim();
    if ((!texto && !retomar) || S.simEsperando) return;
    if (retomar && !S.sim.length) return aviso("Converse um pouco com o atendente antes.");
    if (!retomar) { t.value = ""; S.simVer.push({ quem: "cliente", texto }); }
    S.simEsperando = true; desenharSim(el);
    try {
      const r = await api("/simular", Object.assign({}, S.simEstado, { historico: S.sim, texto, retomar: !!retomar, perfil: S.simPerfil, nome: "Cliente de teste", numero: numeroCompleto(($("#wa-sim-num", el) || {}).value), fotosEnviadas: S.simFotos }), 120000);
      if (r.erro) { S.simVer.push({ quem: "nota", texto: r.erro }); }
      else {
        if (r.retomada) S.simVer.push({ quem: "nota", info: true, texto: `${r.retomadaMinutos === 60 ? "1 hora" : (r.retomadaMinutos || 30) + " minutos"} depois, sem resposta do cliente…` });
        if (r.retomada && !(r.mensagens || []).length) S.simVer.push({ quem: "nota", info: true, texto: "O atendente achou melhor não mandar nada: a conversa já tinha terminado." });
        const msgs = (r.mensagens || []).map(m => typeof m === "string" ? { texto: m, foto: null } : m);
        for (let i = 0; i < msgs.length; i++) {
          const m = msgs[i];
          if (i > 0) { S.simEsperando = false; desenharSim(el); await new Promise(ok => setTimeout(ok, 900 + Math.random() * 900)); S.simEsperando = true; desenharSim(el); }
          await new Promise(ok => setTimeout(ok, Math.min(4500, Math.max(1200, (m.texto || "").length * 28))));
          S.simVer.push({ quem: "atendente", texto: m.texto, foto: m.foto && m.foto.url, nomeFoto: m.foto && m.foto.nome });
          desenharSim(el);
        }
        if (r.pedido) S.simVer.push({ quem: "nota", ok: true, texto: `Pedido nº ${r.pedido.numero} fechado: ${r.pedido.total}. No teste, o pedido não vai para a cozinha.` });
        if (r.passar_para_pessoa) S.simVer.push({ quem: "nota", texto: `Aqui o atendente chamaria uma pessoa da loja${r.resumo_para_dono ? ": " + r.resumo_para_dono : "."}` });
        if ((r.anotou || []).length) S.simVer.push({ quem: "nota", info: true, texto: `Anotou na ficha do cliente: ${r.anotou.join("; ")}` });
        S.simEstado = { rascunho: r.rascunho || null, pedidosFeitos: r.pedidosFeitos || [], ultimoPedido: r.ultimoPedido || null };
        if (r.perfil) S.simPerfil = r.perfil;
        const nossa = msgs.map(m => (m.foto ? `[enviou a foto: ${m.foto.nome}] ` : "") + m.texto).join("\n");
        if (!retomar) S.sim.push({ role: "user", content: texto }, { role: "assistant", content: nossa || "[sem resposta]" });
        else if (nossa) S.sim.push({ role: "assistant", content: nossa });
        S.simFotos.push(...msgs.filter(m => m.foto).map(m => m.foto.nome));
      }
    } catch (x) { S.simVer.push({ quem: "nota", texto: erroRede(x) }); }
    S.simEsperando = false; desenharSim(el);
    const t2 = $("#wa-sim-txt", el); if (t2) t2.focus();
  }

  // =====================================================================
  async function clique(e, el) {
    const t = e.target;
    const per = t.closest("[data-wa-periodo]"); if (per) { S.periodo = per.dataset.waPeriodo; return abrirRelatorio(el); }
    const aba = t.closest("[data-wa-aba]"); if (aba) { if (aba.dataset.waAba === "conversas") S.assConv = ""; irAba(el, aba.dataset.waAba); window.scrollTo(0, 0); return; }
    const ver = t.closest("[data-wa-img-ver]");
    if (ver) return void verFoto({ src: ver.dataset.waImgVer, nome: "Capa do cardápio" });
    const img = t.closest("[data-wa-img]");
    if (img) {
      const nome = img.closest(".wa-img").dataset.waImgNome, acao = img.dataset.waImg, rotulo = img.closest(".wa-img").querySelector("b").textContent;
      if (acao === "apagar" && !await confirmar({ titulo: `Apagar a foto de ${rotulo}?`, texto: "O link do cardápio passa a ir só em texto. Dá para voltar com “Voltar a original”.", sim: "Apagar foto", perigo: true })) return;
      return mudarImagem(el, { nome, acao }, acao === "apagar" ? "Capa apagada" : "Voltou a capa original");
    }
    const abrir = t.closest("[data-wa-abrir]");
    if (abrir) {
      S.aberta = abrir.dataset.waAbrir; S.fio = null; S.assFio = ""; S.assConv = ""; desenharLista(el); desenharFio(el, true);
      if (matchMedia("(max-width:980px)").matches) { const f = $("#wa-fio", el); if (f) f.scrollIntoView({ block: "start" }); }
      await lerFio(el); return;
    }
    if (t.closest("[data-wa-fechar]")) { S.aberta = null; S.fio = null; S.assConv = ""; desenharLista(el); desenharFio(el); return; }
    const ouvir = t.closest("[data-wa-ouvir]");
    if (ouvir) {
      ouvir.disabled = true;
      try { const a = Object.assign(document.createElement("audio"), { controls: true, src: await blobDe(ouvir.dataset.waOuvir) }); ouvir.replaceWith(a); a.play().catch(() => {}); }
      catch (x) { aviso(x.message); ouvir.disabled = false; }
      return;
    }
    if (t.closest("[data-wa-responder]")) return responder(el);
    if (t.closest("[data-wa-retomar]")) {
      if (!S.fio || !S.fio.resumo) return;
      try { await api("/retomar", { chat: S.fio.resumo.chat }); aviso("O atendente voltou a responder esta conversa"); S.assFio = ""; S.assConv = ""; await lerConversas(); desenharLista(el); await lerFio(el); }
      catch (x) { aviso(erroRede(x)); }
      return;
    }
    if (t.closest("[data-wa-codigo]")) {
      const b = t.closest("[data-wa-codigo]"); b.disabled = true;
      try { const r = await api("/codigo", { telefone: numeroCompleto($("#wa-tel", el).value) }); S.estado.codigo = r.codigo; $("#wa-corpo", el).dataset.chave = ""; desenharConexao(el); }
      catch (x) { aviso(erroRede(x)); b.disabled = false; }
      return;
    }
    if (t.closest("[data-wa-reconectar]")) { try { await api("/reconectar", {}); aviso("Preparando o QR…"); } catch (x) { aviso(erroRede(x)); } return passo(el); }
    if (t.closest("[data-wa-desconectar]")) {
      if (!await confirmar({ titulo: "Desconectar o número?", texto: "As mensagens param de chegar aqui e o atendente para de responder. Para voltar, é preciso ler o QR de novo.", sim: "Desconectar", perigo: true })) return;
      try { await api("/desconectar", {}); aviso("Número desconectado"); } catch (x) { aviso(erroRede(x)); }
      return passo(el);
    }
    const modo = t.closest("[data-wa-modo]");
    if (modo) {
      const m = modo.dataset.waModo, at = (S.estado && S.estado.atendente && S.estado.atendente.config) || {};
      if (m === at.modo) return;
      if (m === "ligado" && !await confirmar({ titulo: "Ligar o atendente para todos?", texto: "Ele vai responder todos os clientes que escreverem para o número da loja. Se alguém da loja responder uma conversa, ele espera 2 minutos depois de cada mensagem do cliente e só responde se ninguém da loja responder.", sim: "Ligar para todos" })) return;
      return salvarAtendente(el, { modo: m }, m === "ligado" ? "Atendente ligado para todos" : m === "teste" ? "Atendente só para os números de teste" : "Atendente desligado");
    }
    if (t.closest("[data-wa-salvar-testes]")) {
      const l = $("#wa-testes", el).value.split(/[\n,;]+/).map(numeroCompleto).filter(Boolean);
      return salvarAtendente(el, { numerosTeste: l }, l.length ? `${l.length} ${l.length === 1 ? "número de teste salvo" : "números de teste salvos"}` : "Números de teste apagados");
    }
    if (t.closest("[data-wa-salvar-aviso]")) return salvarAtendente(el, { numeroAviso: numeroCompleto($("#wa-aviso", el).value) }, "Número para aviso salvo");
    const aband = t.closest("[data-wa-abandono]");
    if (aband) { const v = aband.dataset.waAbandono === "1"; return salvarAtendente(el, { abandono: { ligado: v } }, v ? "A Bia vai chamar quem deixar o carrinho" : "Carrinho abandonado desligado"); }
    const tempo = t.closest("[data-wa-retomar-min]");
    if (tempo) {
      const v = +tempo.dataset.waRetomarMin, at = (S.estado && S.estado.atendente && S.estado.atendente.config) || {}, r = at.recuperar || {};
      return salvarAtendente(el, { recuperar: v ? { ligado: true, depoisMinutos: v } : { ligado: false, depoisMinutos: +r.depoisMinutos || 30 } },
        v ? `Retoma a conversa parada depois de ${v === 60 ? "1 hora" : v + " minutos"}` : "Não retoma conversa parada");
    }
    if (t.closest("[data-wa-salvar-chave]")) {
      const b = t.closest("[data-wa-salvar-chave]"), campo = $("#wa-chave", el);
      if (!campo.value.trim()) return aviso("Cole a chave antes de salvar.");
      b.disabled = true; $("#wa-chave-st", el).textContent = "Conferindo com a Anthropic…";
      try {
        const r = await api("/chave", { chave: campo.value.trim() }, 45000);
        if (!r.ok) { aviso(r.erro || "Não deu para salvar."); }
        else { campo.value = ""; S.estado.chave = { tem: true, fim: r.fim }; aviso(r.saldo === false ? "Chave salva, mas a conta está sem saldo" : "Chave salva"); }
      } catch (x) { aviso(erroRede(x)); }
      b.disabled = false; infoAtendente(el);
      return;
    }
    if (t.closest("[data-wa-simular]")) return simular(el);
    if (t.closest("[data-wa-sim-sumiu]")) return simular(el, true);
    if (t.closest("[data-wa-sim-limpar]")) { S.sim = []; S.simVer = []; S.simFotos = []; S.simEstado = {}; S.simPerfil = {}; desenharSim(el); }
  }
})();
