/* Aplicativo de vendas no celular do dono (planetchocolate.vercel.app/painel-vendas).
   Instala pelo Chrome do Android ou pelo Safari do iPhone ("Adicionar à Tela de Início"; vendas.webmanifest + sw-vendas.js),
   entra com o login do painel e mostra:
   vendido hoje, total vendido no período, pedidos, média por pedido, itens mais saídos e os concluídos de hoje.
   Avisos: pedido novo ("Novo Pedido! #nº", produtos e valor) e pedido concluído (valor e total do dia) chegam como
   notificação, mesmo com o aplicativo fechado (api/aviso.js). */
(function () {
  const B = window.BASE;
  // chave pública das notificações (a mesma de api/_aviso.js); a privada fica só no servidor
  const VAPID = window.PC_VAPID_PUB || "BHxs1Xo1hgnisxBln8CWuNNb0CaTlDpAXRP5AKfcKml4IfG-65YqEZFzhEdN7TEsR4vmrnniffI6Th8LtuCWgYI";
  const ESCOPO = "/painel-vendas";
  const $ = (s, el = document) => el.querySelector(s);
  const esc = t => String(t == null ? "" : t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const brl = v => "R$ " + (+v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const qtd = v => (+v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const z2 = n => String(n).padStart(2, "0");
  // horas no horário da loja (Rondônia, UTC-4), qualquer que seja o fuso do celular
  const hm = t => { const d = new Date(new Date(t).getTime() - 4 * 36e5); return isNaN(d) ? "" : z2(d.getUTCHours()) + ":" + z2(d.getUTCMinutes()); };
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  const PER = { hoje: "Pedidos concluídos hoje", semana: "Pedidos concluídos nos últimos 7 dias", mes: "Pedidos concluídos em ", tudo: "Todos os pedidos concluídos desde o começo" };
  const PER_ITENS = { hoje: "hoje", semana: "nos últimos 7 dias", mes: "neste mês", tudo: "desde o começo" };

  let dados = null, per = localStorage.getItem("pc_vendas_per") || "tudo", lendo = null, ultimoValor = null, promptInstalar = null;
  if (!PER[per]) per = "tudo";

  function toast(t) {
    const a = $("#toast"); a.textContent = t; a.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { a.hidden = true; }, 3200);
  }

  // ---------- entrada ----------
  function mostrarEntrada(msg) {
    $("#app").hidden = true; $("#entrada").hidden = false;
    $("#e-erro").textContent = msg || "";
    $("#e-ios").hidden = !(IOS && !instalado());   // no iPhone o aplicativo instalado tem o próprio login: instalar antes
    const s = B.sessao && B.sessao(); if (s && s.email) $("#e-email").value = s.email;
  }
  $("#entrada form").addEventListener("submit", async e => {
    e.preventDefault();
    const bt = $("#entrada button[type=submit]"); bt.disabled = true; bt.textContent = "Entrando…"; $("#e-erro").textContent = "";
    try { await B.entrar($("#e-email").value.trim(), $("#e-senha").value); $("#e-senha").value = ""; mostrarApp(); }
    catch (x) { $("#e-erro").textContent = x.message; }
    finally { bt.disabled = false; bt.textContent = "Entrar"; }
  });
  $("#sair").addEventListener("click", async () => {
    await desligarAvisos(true).catch(() => {});
    B.sair(); dados = null; mostrarEntrada();
  });

  // ---------- números ----------
  function mostrarApp() {
    $("#entrada").hidden = true; $("#app").hidden = false;
    const s = B.sessao() || {}; $("#quem").textContent = s.email || "";
    desenharPeriodo(); desenharInstalar(); desenharAvisos();
    ler();
  }
  async function ler() {
    if (lendo) return lendo;
    const bt = $("#atualizar"); bt.classList.add("girando");
    return lendo = B.vendasApp().then(d => { dados = d; desenhar(); })
      .catch(e => {
        if (e.status === 401 || e.status === 403 || /Entre de novo/.test(e.message)) { B.sair(); return mostrarEntrada("Entre de novo com o e-mail e a senha do painel."); }
        const falta = e.status === 404 || /pc_vendas_app|function/i.test(e.message);
        $("#h-meta").textContent = falta ? "Falta rodar o banco/aplicativo-vendas.sql no Supabase." : "Sem internet agora. Os números voltam quando a conexão voltar.";
      })
      .finally(() => { lendo = null; bt.classList.remove("girando"); });
  }
  function desenhar() {
    if (!dados) return;
    const h = dados.periodos.hoje, dia = new Date(dados.hoje + "T12:00:00Z");
    $("#h-dia").textContent = `${DIAS[dia.getUTCDay()]}, ${dia.getUTCDate()} de ${MESES[dia.getUTCMonth()]} · vendido hoje`;
    const v = $("#h-valor"); v.textContent = brl(h.valor);
    if (ultimoValor !== null && ultimoValor !== h.valor) { v.classList.remove("muda"); void v.offsetWidth; v.classList.add("muda"); }
    ultimoValor = h.valor;
    $("#h-meta").innerHTML = h.pedidos ? `<b>${h.pedidos}</b> ${h.pedidos === 1 ? "pedido concluído" : "pedidos concluídos"} · média <b>${brl(h.media)}</b>` : "Nenhum pedido concluído hoje ainda.";
    const a = dados.andamento || {}, ea = $("#h-andamento");
    ea.hidden = !a.pedidos; ea.textContent = a.pedidos ? `+ ${brl(a.valor)} a caminho · ${a.pedidos} ${a.pedidos === 1 ? "pedido" : "pedidos"} em andamento` : "";
    $("#noti-dia").textContent = "Total do dia " + brl(h.valor);
    desenharPeriodo();
    const u = dados.ultimos || [];
    $("#ultimos").innerHTML = u.length ? u.map(x => `<li><span class="h num">${hm(x.quando)}</span><span class="q">#${esc(x.numero)} <small>${esc(String(x.nome || "").split(" ")[0])}</small>${x.balcao ? `<span class="v-tag">balcão</span>` : ""}</span><span class="v num">${brl(x.total)}</span></li>`).join("")
      : `<li class="v-vazio">Quando um pedido for entregue ou retirado, ele aparece aqui.</li>`;
    $("#atualizado").textContent = "Atualizado às " + hm(dados.agora || Date.now());
  }
  function desenharPeriodo() {
    document.querySelectorAll("#periodos button").forEach(b => { const on = b.dataset.per === per; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    const dia = dados ? new Date(dados.hoje + "T12:00:00Z") : new Date();
    $("#p-nome").textContent = per === "mes" ? PER.mes + MESES[dia.getUTCMonth()] : PER[per];
    if (!dados) return;
    const p = dados.periodos[per] || { valor: 0, pedidos: 0, media: 0, itens: [] };
    $("#p-valor").textContent = brl(p.valor); $("#p-pedidos").textContent = p.pedidos.toLocaleString("pt-BR"); $("#p-media").textContent = brl(p.media);
    const max = Math.max(1, ...p.itens.map(i => +i.qtd || 0));
    $("#p-itens").innerHTML = p.itens.length ? p.itens.map((i, k) => `<li><span class="pos">${k + 1}</span><span class="nome">${esc(i.nome)}</span><span class="qtd num">${qtd(i.qtd)} <small>un.</small></span><span class="barra"><i style="width:${Math.max(4, Math.round((+i.qtd || 0) / max * 100))}%"></i></span></li>`).join("")
      : `<li class="v-vazio">Nenhum item vendido ${PER_ITENS[per]}.</li>`;
  }
  $("#periodos").addEventListener("click", e => {
    const b = e.target.closest("[data-per]"); if (!b) return;
    per = b.dataset.per; localStorage.setItem("pc_vendas_per", per); desenharPeriodo();
  });
  $("#atualizar").addEventListener("click", () => ler());
  // atualiza sozinho: a cada minuto com o aplicativo na tela, ao voltar para ele e quando chega um aviso
  setInterval(() => { if (!document.hidden && !$("#app").hidden) ler(); }, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("#app").hidden) { ler(); desenharAvisos(); } });

  // ---------- instalar: Android pelo botão do Chrome; iPhone pelo Safari (Compartilhar › Adicionar à Tela de Início) ----------
  const UA = navigator.userAgent;
  const IOS = /iPhone|iPad|iPod/i.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // no iPhone só o Safari põe o aplicativo na tela (Chrome, Instagram e Facebook não)
  const SAFARI_IOS = IOS && /Safari/i.test(UA) && !/CriOS|FxiOS|EdgiOS|Instagram|FBAN|FBAV|Line\//i.test(UA);
  const instalado = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); promptInstalar = e; desenharInstalar(); });
  window.addEventListener("appinstalled", () => { promptInstalar = null; desenharInstalar(); toast("Aplicativo instalado. Abra pelo ícone Planet Vendas."); });
  function desenharInstalar() {
    const el = $("#instalar");
    if (instalado()) { el.hidden = true; return; }
    if (IOS) {
      el.hidden = false; el.classList.add("ios");
      el.innerHTML = SAFARI_IOS
        ? `<div><b>Instale no iPhone</b><span>Toque em <b>Compartilhar</b> <svg class="v-ios-comp" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M7 11H5v10h14V11h-2"/></svg> aqui embaixo e depois em <b>Adicionar à Tela de Início</b>. Abra pelo ícone Planet Vendas.</span></div>`
        : `<div><b>Abra no Safari para instalar</b><span>No iPhone, só o Safari põe o aplicativo na tela. Copie o endereço e abra no Safari.</span></div><button class="v-bt cara" type="button" data-copiar-end>Copiar</button>`;
      return;
    }
    el.hidden = !promptInstalar;
  }
  document.addEventListener("click", async e => {
    if (!e.target.closest("[data-copiar-end]")) return;
    try { await navigator.clipboard.writeText(location.origin + "/painel-vendas"); toast("Endereço copiado. Cole no Safari."); } catch (x) { toast(location.origin + "/painel-vendas"); }
  });
  document.addEventListener("click", async e => {
    if (!e.target.closest("[data-instalar]") || !promptInstalar) return;
    const p = promptInstalar; promptInstalar = null; p.prompt();
    try { await p.userChoice; } catch (x) {}
    desenharInstalar();
  });

  // ---------- avisos no celular ----------
  let registro = null;
  const temPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw-vendas.js", { scope: ESCOPO }).then(r => { registro = r; desenharAvisos(); }).catch(() => desenharAvisos());
    navigator.serviceWorker.addEventListener("message", e => { if (e.data && e.data.tipo === "aviso") ler(); });
  }
  const chaveVapid = () => { const s = atob(VAPID.replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(s, c => c.charCodeAt(0)); };
  async function inscricao() {
    if (!temPush()) return null;
    const r = registro || await navigator.serviceWorker.getRegistration(ESCOPO);
    return r ? r.pushManager.getSubscription() : null;
  }
  async function aparelho() {
    try {
      if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
        const h = await navigator.userAgentData.getHighEntropyValues(["model", "platform"]);
        if (h.model) return (h.platform ? h.platform + " · " : "") + h.model;
        if (h.platform) return h.platform;
      }
    } catch (e) {}
    if (IOS) return /iPad/i.test(UA) || !/iPhone|iPod/i.test(UA) ? "iPad" : "iPhone";
    const m = UA.match(/Android[^;]*;\s*([^;)]+)/);
    return m && m[1] !== "K" ? "Android · " + m[1].trim() : /Android/i.test(UA) ? "Celular Android" : "Computador";
  }
  async function desenharAvisos() {
    const st = $("#av-estado"), ac = $("#av-acoes"); if (!st) return;
    st.className = "v-avisos-st";
    if (B.modo !== "banco") { st.innerHTML = "O aviso no celular funciona com o banco de dados ligado."; ac.innerHTML = ""; return; }
    // iPhone: o aviso só existe no aplicativo instalado na tela (iOS 16.4 ou mais novo), aberto pelo ícone
    if (IOS && !instalado()) { st.innerHTML = "No iPhone, o aviso só chega com o aplicativo <b>instalado</b>: no Safari, toque em <b>Compartilhar</b> e em <b>Adicionar à Tela de Início</b>, abra pelo ícone Planet Vendas e toque em “Ligar avisos”."; ac.innerHTML = ""; return; }
    if (!temPush()) {
      st.innerHTML = IOS ? "Este iPhone não recebe avisos de aplicativos: atualize para o <b>iOS 16.4</b> ou mais novo (Ajustes › Geral › Atualização de Software)."
        : "Este navegador não recebe avisos. No celular Android, abra pelo <b>Chrome</b> e instale o aplicativo.";
      ac.innerHTML = ""; return;
    }
    if (Notification.permission === "denied") {
      st.innerHTML = IOS ? "<b>Avisos bloqueados neste iPhone.</b> Vá em Ajustes › Notificações › Planet Vendas e ligue “Permitir Notificações”."
        : "<b>Avisos bloqueados neste celular.</b> Toque no cadeado ao lado do endereço (ou em Configurações › Apps › Planet Vendas › Notificações) e permita as notificações.";
      ac.innerHTML = ""; return;
    }
    const s = await inscricao().catch(() => null);
    if (s && Notification.permission === "granted") {
      st.classList.add("ok"); st.innerHTML = "<b>Avisos ligados neste celular.</b> Chega um aviso quando o pedido entra (produtos e valor) e outro quando é concluído (valor e total do dia).";
      ac.innerHTML = `<button class="v-bt cara" type="button" data-teste>Testar os avisos</button><button class="v-bt fantasma" type="button" data-desligar>Desligar</button>`;
      if (!desenharAvisos.salvo) { desenharAvisos.salvo = true; B.pushSalvar(s.toJSON(), await aparelho()).catch(() => {}); }   // mantém o banco em dia com este celular
    } else {
      st.innerHTML = "Toque no botão e permita as notificações. O aviso chega mesmo com o aplicativo fechado.";
      ac.innerHTML = `<button class="v-bt cara" type="button" data-ligar>Ligar avisos neste celular</button>`;
    }
  }
  async function ligarAvisos() {
    const p = await Notification.requestPermission();
    if (p !== "granted") { desenharAvisos(); return toast("Sem a permissão de notificações o aviso não chega."); }
    const r = registro || await navigator.serviceWorker.ready;
    let s = await r.pushManager.getSubscription();
    if (!s) s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveVapid() });
    await B.pushSalvar(s.toJSON(), await aparelho());
    desenharAvisos.salvo = true;
    toast("Pronto: este celular vai receber o aviso de cada pedido novo e de cada pedido concluído.");
  }
  async function desligarAvisos(saindo) {
    const s = await inscricao().catch(() => null); if (!s) return;
    const ep = s.endpoint;
    await s.unsubscribe().catch(() => {});
    if (B.modo === "banco") await B.pushApagar(ep).catch(() => {});
    desenharAvisos.salvo = false;
    if (!saindo) toast("Avisos desligados neste celular.");
  }
  $("#av-acoes").addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return;
    b.disabled = true;
    try {
      if (b.hasAttribute("data-ligar")) await ligarAvisos();
      else if (b.hasAttribute("data-desligar")) await desligarAvisos();
      else if (b.hasAttribute("data-teste")) {
        const r = await B.avisoTeste();
        const o_que = r.avisos > 1 ? "Avisos de teste enviados (pedido novo e concluído)" : "Aviso de teste enviado";
        toast(r.enviados ? (r.enviados === 1 ? `${o_que}. Devem chegar em segundos.` : `${o_que} para ${r.enviados} celulares.`) : "Nenhum celular com aviso ligado.");
      }
    } catch (x) { toast(x.message || "Não deu certo. Tente de novo."); }
    finally { b.disabled = false; desenharAvisos(); }
  });

  // ---------- começo ----------
  window.__vendas = { ler, desenhar: () => desenhar(), dados: () => dados };
  if (B.sessao && B.sessao()) mostrarApp(); else mostrarEntrada();
})();
