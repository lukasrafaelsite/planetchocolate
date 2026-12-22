/* Motoboy pela Charlun (plataforma Machine, padrão Open Delivery – Logística).
   Área "Motoboy" (página das operadoras e painel do administrador) e o bloco "Motoboy" do pedido aberto.
   A ligação: o painel gera o ID da loja (Merchant ID) e mostra a URL do Webhook para cadastrar na Charlun;
   a Charlun devolve o Client ID e o Client Secret, que o dono cola aqui. Quem fala com a Charlun é o
   servidor do site (/api/entrega); o Client Secret nunca volta para o navegador. banco/entregas.sql */
(function () {
  const P = window.PAINEL, U = P.u;
  const { $, $$, esc, aviso, confirmar, cab, faixaDemo, hm, quando } = U;
  const B = U.B || window.BASE;
  if (!P || !B || !B.entregaConfig) return;
  const chave = U.chave || (p => p.id || p.numero);
  const SITE = window.PC_API || (location.protocol === "file:" ? "https://planetchocolate.vercel.app" : location.origin);
  const WEBHOOK = SITE + "/api/opendelivery/v1/newLogisticEvent";
  const ICO_MOTO = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="17" r="3"/><circle cx="18.5" cy="17" r="3"/><path d="M8.5 17h6.5l2-5h-4l-2 2.5M14 7h2.5l2 5"/></svg>`;
  const ICO_COPIAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>`;

  // ---------- configuração (lida a cada minuto) ----------
  let cfg = null, lidoEm = 0, lendo = null;
  function lerCfg(forcar) {
    if (!forcar && cfg && Date.now() - lidoEm < 60000) return Promise.resolve(cfg);
    if (!lendo) lendo = B.entregaConfig().then(c => { cfg = c; lidoEm = Date.now(); return c; }).catch(e => { if (!cfg) throw e; return cfg; }).finally(() => { lendo = null; });
    return lendo;
  }
  (P.depoisDeLer = P.depoisDeLer || []).push(() => { lerCfg().catch(() => {}); });
  const ligado = () => !!(cfg && cfg.ligado);

  // ---------- o andamento da entrega ----------
  const PASSO = {
    PEDINDO: ["Chamando o motoboy…", "espera"], PENDING: ["Procurando motoboy", "espera"], ACCEPTED: ["Motoboy aceitou", "ok"],
    PICKUP_ONGOING: ["Motoboy a caminho da loja", "ok"], ARRIVED_AT_MERCHANT: ["Motoboy chegou na loja", "ok"], ORDER_PICKED: ["Motoboy pegou o pedido", "ok"],
    DELIVERY_ONGOING: ["A caminho do cliente", "ok"], ARRIVED_AT_CUSTOMER: ["Chegou no cliente", "ok"], ORDER_DELIVERED: ["Entregue pelo motoboy", "fim"],
    DELIVERY_FINISHED: ["Entrega finalizada", "fim"], RETURNING_TO_MERCHANT: ["Voltando para a loja", "alerta"], RETURNED_TO_MERCHANT: ["Voltou para a loja", "alerta"],
    REJECTED: ["A Charlun recusou", "erro"], CANCELLED: ["Motoboy cancelado", "erro"], ERRO: ["Não deu para chamar", "erro"],
  };
  const LIVRE = ["REJECTED", "CANCELLED", "ERRO"];                  // dá para chamar de novo
  const CANCELA = ["PEDINDO", "PENDING", "ACCEPTED", "PICKUP_ONGOING", "ARRIVED_AT_MERCHANT"];
  const ent = p => (p && p.entrega && typeof p.entrega === "object" ? p.entrega : null);
  const ativa = p => { const e = ent(p); return !!(e && e.status && !LIVRE.includes(e.status)); };
  const passo = e => PASSO[e.status] || [e.status, "ok"];
  const telLink = t => String(t || "").replace(/\D/g, "");

  // etiqueta no cartão do pedido
  P.entregaChip = p => {
    const e = ent(p); if (!e || !e.status || p.tipo !== "entrega") return "";
    const [t, c] = passo(e);
    return `<span class="op-moto ${c}" title="Motoboy · Charlun">${ICO_MOTO}<span>${esc(t)}</span></span>`;
  };

  // bloco "Motoboy" do pedido aberto
  P.entregaHtml = p => {
    if (p.tipo !== "entrega" || ["cancelado"].includes(p.status) && !ent(p)) return "";
    const e = ent(p);
    if (!e || !e.status || LIVRE.includes(e.status)) {
      if (["entregue", "cancelado"].includes(p.status)) return "";
      const erro = e && e.status ? `<p class="op-moto-erro">${esc(passo(e)[0])}${e.erro ? `: ${esc(e.erro)}` : ""}</p>` : "";
      return `<section class="op-sec op-moto-sec"><h3>Motoboy · Charlun</h3>${erro}
        ${ligado() ? `<button type="button" class="bt choc op-moto-bt" data-motoboy="chamar">${ICO_MOTO}${e && e.status ? "Chamar de novo" : "Chamar motoboy"}</button>
          <p class="op-fraco">O endereço, o cliente e o valor a cobrar vão sozinhos para a Charlun.</p>`
          : `<p class="op-fraco">Para chamar o motoboy daqui, ligue a Charlun na área <button type="button" class="op-link" data-ir="entregas">Motoboy</button>.</p>`}
      </section>`;
    }
    const [t, c] = passo(e), m = e.motoboy || {}, evs = (e.eventos || []).slice(-5).reverse();
    return `<section class="op-sec op-moto-sec"><h3>Motoboy · Charlun</h3>
      <p class="op-moto-st ${c}"><i></i><b>${esc(t)}</b>${e.atualizado ? `<span class="num">${hm(e.atualizado)}</span>` : ""}</p>
      ${m.nome ? `<div class="op-moto-quem">${m.foto ? `<img src="${esc(m.foto)}" alt="" loading="lazy">` : `<span class="op-moto-av">${ICO_MOTO}</span>`}<div><b>${esc(m.nome)}</b>${m.telefone ? `<a href="tel:${esc(telLink(m.telefone))}" class="num">${esc(m.telefone)}</a>` : ""}</div></div>` : ""}
      ${e.rastreio ? `<a class="op-mapa" href="${esc(e.rastreio)}" target="_blank" rel="noopener">Acompanhar o motoboy no mapa</a>` : ""}
      ${evs.length ? `<ol class="op-moto-hist">${evs.map(x => `<li><span class="num">${x.em ? hm(x.em) : ""}</span>${esc(x.texto || x.tipo)}${x.obs ? ` · ${esc(x.obs)}` : ""}</li>`).join("")}</ol>` : ""}
      ${CANCELA.includes(e.status) ? `<button type="button" class="bt fantasma mini" data-motoboy="cancelar">Cancelar motoboy</button>` : ""}
    </section>`;
  };

  // chamar ou cancelar (pelo servidor do site)
  P.motoboy = async (p, acao) => {
    if (acao === "cancelar" && !await confirmar({ titulo: `Cancelar o motoboy do pedido nº ${p.numero}?`, texto: "Se ele já estiver a caminho, a Charlun pode cobrar a corrida.", sim: "Cancelar motoboy", perigo: true })) return false;
    try {
      const r = await B.motoboy(acao, chave(p));
      if (r && r.entrega) p.entrega = r.entrega;
      aviso(acao === "chamar" ? `Motoboy chamado para o pedido nº ${p.numero}` : `Motoboy do pedido nº ${p.numero} cancelado`);
      return true;
    } catch (e) {
      if (e.dados && e.dados.entrega) p.entrega = e.dados.entrega;
      aviso(e.message || "Não deu para falar com a Charlun. Tente de novo.");
      return false;
    }
  };
  // aceitou um pedido de entrega: chama sozinho (se ligado na área Motoboy)
  P.entregaAuto = async p => {
    try { await lerCfg(); } catch (e) { return; }
    if (!ligado() || !cfg.auto || p.tipo !== "entrega" || ativa(p)) return;
    return P.motoboy(p, "chamar");
  };

  // =====================================================================
  // ÁREA "MOTOBOY"
  // =====================================================================
  const campo = (rot, nome, val, extra = "") => `<label class="cp"><span>${rot}</span><input data-ent="${nome}" value="${esc(val || "")}" ${extra}></label>`;
  const copiar = (rot, valor, dica) => `<div class="ent-copia"><span class="ent-rot">${rot}</span><div class="ent-valor"><code>${esc(valor)}</code><button type="button" class="bt linha mini" data-copiar="${esc(valor)}">${ICO_COPIAR}Copiar</button></div>${dica ? `<small>${dica}</small>` : ""}</div>`;

  P.telas.entregas = {
    rotulo: "Motoboy", icone: ICO_MOTO,
    montar(el) {
      el.innerHTML = cab({ olho: "Entregas · Charlun", titulo: "Motoboy", texto: "Chame o motoboy da Charlun sem digitar o pedido: o endereço, o cliente e o valor a cobrar vão sozinhos." })
        + `<div class="miolo" id="ent-tela">${faixaDemo()}<p class="nota">Carregando…</p></div>`;
      lerCfg(true).then(c => { if ($("#ent-tela", el)) this.desenhar(el, c); })
        .catch(() => { const t = $("#ent-tela", el); if (t) t.innerHTML = `<p class="nota">Não deu para ler a configuração. ${B.modo === "banco" ? "Falta rodar o banco/entregas.sql no Supabase, ou a internet caiu." : ""}</p>`; });
    },
    atualizar() {},
    desenhar(el, c) {
      const co = c.coleta || {}, dono = !!c.pode_mudar, d = dono ? "" : "disabled";
      const estado = c.ligado
        ? `<div class="imp-prog-st ok" id="ent-estado"><i></i><span><b>Ligado</b>Client ID terminado em ${esc(c.client_id_fim || "")}. ${c.auto ? "O motoboy é chamado sozinho quando um pedido de entrega é aceito." : "O motoboy é chamado pelo botão de cada pedido."}</span></div>`
        : `<div class="imp-prog-st parou" id="ent-estado"><i></i><span><b>Falta ligar</b>Mande os dados abaixo para a Charlun e cole aqui o Client ID e o Client Secret que ela devolver.</span></div>`;
      $("#ent-tela", el).innerHTML = `${faixaDemo()}<div class="ent-grade">
        <section class="imp-prog ent-topo">
          <div class="imp-prog-topo"><span class="imp-selo">${ICO_MOTO}</span>
            <div><span class="olho">Charlun · Open Delivery</span><h2 class="h2">Motoboy sem digitar</h2>
            <p>Igual era com a Anota AI: cada pedido de entrega vai para a Charlun com o endereço, o cliente e o valor a cobrar. O pedido mostra o motoboy e muda sozinho para “saiu” quando ele pega e para “entregue” quando ele entrega.</p></div></div>
          ${estado}
          ${c.ligado && dono ? `<div class="ent-acoes"><button type="button" class="bt linha mini" data-ent-testar>Testar a ligação</button></div>` : ""}
        </section>

        <section class="imp-cartao ent-passo"><span class="ent-n">1</span>
          <span class="olho">Na Charlun</span><h2 class="h2">Mande estes dados</h2>
          <p class="nota">Na Charlun: <b>Configurações → Integrações → aba Open Delivery → Integrar nova loja</b>. Se a aba aparecer “Desabilitada”, peça para a central da Charlun habilitar.</p>
          ${copiar("ID da plataforma (Merchant ID)", c.merchant_id || "")}
          ${copiar("URL do Webhook", WEBHOOK, "É por aqui que a Charlun avisa quando o motoboy aceita, pega e entrega.")}
          ${copiar("Nome da integração", "Planet Chocolate (site)")}
        </section>

        <section class="imp-cartao ent-passo"><span class="ent-n">2</span>
          <span class="olho">O que a Charlun devolve</span><h2 class="h2">Client ID e Client Secret</h2>
          <p class="nota">Depois de ativar, a Charlun mostra o Client ID e o Client Secret na loja integrada. Cole aqui.${dono ? "" : " Só o dono da loja muda."}</p>
          <div class="imp-campos">
            ${campo("Client ID", "client_id", "", `autocomplete="off" placeholder="${c.ligado ? "já cadastrado · termina em " + esc(c.client_id_fim || "") : "cole aqui"}" ${d}`)}
            ${campo("Client Secret", "client_secret", "", `type="password" autocomplete="new-password" placeholder="${c.ligado ? "••••••••" : "cole aqui"}" ${d}`)}
          </div>
          ${dono ? `<div class="imp-cartao-pe"><button type="button" class="bt cara" data-ent-salvar="credenciais">Salvar e ligar</button>${c.ligado ? `<button type="button" class="bt perigo" data-ent-desligar>Desligar</button>` : ""}</div>` : ""}
        </section>

        <section class="imp-cartao ent-passo"><span class="ent-n">3</span>
          <span class="olho">De onde o motoboy busca</span><h2 class="h2">Endereço da loja</h2>
          <div class="imp-campos ent-end">
            ${campo("Rua", "rua", co.rua, d)}${campo("Número", "numero", co.numero, d)}
            ${campo("Bairro", "bairro", co.bairro, d)}${campo("Complemento", "complemento", co.complemento, `placeholder="Loja, sala…" ${d}`)}
            ${campo("Cidade", "cidade", co.cidade, d)}${campo("UF", "uf", co.uf, `maxlength="2" ${d}`)}
            ${campo("CEP", "cep", co.cep, `inputmode="numeric" placeholder="00000-000" ${d}`)}
          </div>
          <p class="nota">O pedido do site não pede CEP: a entrega vai com o CEP da loja e a cidade dela.</p>
          <label class="liga imp-auto"><input type="checkbox" data-ent-auto ${c.auto ? "checked" : ""} ${d}><i></i><span>Chamar o motoboy sozinho quando aceitar um pedido de entrega<small>Desligado, o motoboy é chamado pelo botão “Chamar motoboy” de cada pedido.</small></span></label>
          ${dono ? `<div class="imp-cartao-pe"><button type="button" class="bt cara" data-ent-salvar="coleta">Salvar endereço</button></div>` : ""}
        </section>
      </div>`;

      const val = n => { const i = $(`[data-ent="${n}"]`, el); return i ? i.value.trim() : ""; };
      const salvar = async (mudanca, ok) => {
        try { cfg = await B.entregaConfig(mudanca); lidoEm = Date.now(); this.desenhar(el, cfg); aviso(ok); U.pintarMenu && U.pintarMenu(); }
        catch (e) { aviso(/falta_client_secret/.test(e.message) ? "Cole também o Client Secret" : "Não deu para salvar: " + e.message); }
      };
      el.onclick = async e => {
        const t = e.target, cp = t.closest("[data-copiar]");
        if (cp) {
          const v = cp.dataset.copiar;
          try { await navigator.clipboard.writeText(v); } catch (x) { const a = document.createElement("textarea"); a.value = v; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); } catch (y) {} a.remove(); }
          return aviso("Copiado");
        }
        const sv = t.closest("[data-ent-salvar]");
        if (sv && sv.dataset.entSalvar === "credenciais") {
          if (!val("client_id") || !val("client_secret")) return aviso("Cole o Client ID e o Client Secret");
          return salvar({ client_id: val("client_id"), client_secret: val("client_secret") }, "Charlun ligada");
        }
        if (sv && sv.dataset.entSalvar === "coleta") {
          const co2 = { rua: val("rua"), numero: val("numero"), bairro: val("bairro"), complemento: val("complemento"), cidade: val("cidade"), uf: val("uf").toUpperCase(), cep: val("cep") };
          if (!co2.rua || !co2.cidade || co2.uf.length !== 2 || co2.cep.replace(/\D/g, "").length !== 8) return aviso("Preencha rua, cidade, UF (2 letras) e o CEP (8 números)");
          return salvar({ coleta: co2, auto: !!($("[data-ent-auto]", el) || {}).checked }, "Endereço salvo");
        }
        if (t.closest("[data-ent-desligar]")) {
          if (!await confirmar({ titulo: "Desligar a Charlun?", texto: "O Client ID e o Client Secret são apagados daqui. Os pedidos param de chamar o motoboy.", sim: "Desligar", perigo: true })) return;
          return salvar({ client_id: "" }, "Charlun desligada");
        }
        if (t.closest("[data-ent-testar]")) {
          const b = t.closest("[data-ent-testar]"); b.disabled = true;
          try { const r = await B.motoboy("testar", null); aviso(r.texto || "A Charlun aceitou"); }
          catch (x) { aviso(x.message); }
          b.disabled = false;
        }
      };
      el.onchange = e => {
        if (e.target.matches("[data-ent-auto]") && dono) salvar({ auto: e.target.checked }, e.target.checked ? "O motoboy é chamado sozinho ao aceitar" : "O motoboy é chamado pelo botão");
      };
    },
  };
})();
