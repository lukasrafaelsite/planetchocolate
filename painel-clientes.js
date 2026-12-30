/* Painel da loja — Clientes (carrinho abandonado e quem pediu) e Meta (pixel, verificações e anúncios). */
(function () {
  const P = window.PAINEL, E = P.E, U = P.u;
  const { B, $, $$, esc, brl, r2, ICO, cab, faixaDemo, aviso, gaveta, confirmar, quando, ha, telFmt, zap, pct, abandonados, diaLocal } = U;
  const nomeAnuncio = slug => { const a = E.anuncios.find(x => x.slug === slug); return a ? a.nome : slug; };
  const digitando = () => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };

  // =====================================================================
  // CLIENTES
  // =====================================================================
  function quemPediu() {
    const m = {};
    E.pedidos.forEach(p => {
      if (p.manual && !p.tel_d) return;   // venda no balcão sem telefone não vira cliente
      const c = m[p.tel_d] || (m[p.tel_d] = { tel_d: p.tel_d, tel: p.tel, nome: p.nome, n: 0, v: 0, ultimo: "", bairro: "", pedidos: [] });
      c.pedidos.push(p); if (p.status !== "cancelado") { c.n++; c.v += p.total; }
      if (p.quando > c.ultimo) { c.ultimo = p.quando; c.nome = p.nome; c.tel = p.tel; if (p.endereco) c.bairro = p.endereco.bairro; }
    });
    return Object.values(m);
  }
  P.telas.clientes = {
    rotulo: "Clientes", icone: ICO.clientes, aba: "abandonado", ordem: "recente", busca: "",
    montar(el) {
      const ab = abandonados().sort((a, b) => (a.quando < b.quando ? 1 : -1));
      // quem já foi chamado (pela Bia ou pela equipe) sai de "Carrinho abandonado" e fica em "Já falei"
      const falar = ab.filter(c => !c.contatado), falados = ab.filter(c => c.contatado), jaFalei = this.aba === "falei", lista = jaFalei ? falados : falar;
      const cli = quemPediu(), parado = falar.reduce((s, c) => s + (c.valor || 0), 0);
      el.innerHTML = cab({
        olho: "Quem passou pelo cardápio", titulo: "Clientes",
        texto: "Quem começou a finalizar e não confirmou, para você chamar no WhatsApp, e quem já pediu, com o histórico de cada um.",
      }) + `<div class="miolo">${faixaDemo()}
        <div class="abas" role="tablist"><button role="tab" data-aba="abandonado" class="${this.aba === "abandonado" ? "on" : ""}">Abandonados<b class="num">${falar.length}</b></button><button role="tab" data-aba="falei" class="${jaFalei ? "on" : ""}">Já falei<b class="num">${falados.length}</b></button><button role="tab" data-aba="pediu" class="${this.aba === "pediu" ? "on" : ""}">Quem pediu<b class="num">${cli.length}</b></button></div>
        <div id="cli-corpo"></div></div>`;
      const corpo = $("#cli-corpo", el);
      if (this.aba !== "pediu") {
        corpo.innerHTML = lista.length ? `${jaFalei ? "" : `<p class="parado"><b class="num">${brl(parado)}</b>parados em ${falar.length} ${falar.length === 1 ? "carrinho" : "carrinhos"} que você ainda não chamou.</p>`}
          ${lista.map(c => `<div class="cli" data-id="${esc(c.id)}">
            <div class="cli-nome">${esc(c.nome || "Sem nome")}<small class="num">${esc(telFmt(c.tel))}</small></div>
            <div class="cli-meio"><span class="itens">${esc((c.itens || []).map(i => `${i.qtd}x ${i.nome}`).join(", "))}</span>começou ${quando(c.quando)}${c.an ? ` · veio do anúncio <b>${esc(nomeAnuncio(c.an))}</b>` : ""}${c.contatado ? ` · <b>${c.bia ? "a Bia chamou" : "a loja chamou"} ${quando(c.contatado)}</b>` : ""}</div>
            <div class="cli-valor num">${brl(c.valor || 0)}<small>no carrinho</small></div>
            <div class="cli-acoes"><a class="bt zap mini" href="${zap(c.tel)}" target="_blank" rel="noopener" data-chamou>${ICO.zap}Chamar</a><button class="bt fantasma mini" data-falei>${c.contatado ? "Desmarcar" : "Já falei"}</button><button class="ic-bt" data-tirar aria-label="Tirar da lista" title="Tirar da lista">${ICO.x}</button></div>
          </div>`).join("")}
          <p class="nota" style="margin-top:18px">${jaFalei ? "Quem a Bia ou a loja já chamou. Se a pessoa pedir, ela sai daqui sozinha." : "Entra aqui quem colocou produto no carrinho e não confirmou o pedido (precisa já ter deixado nome e WhatsApp no site), depois de 10 minutos parado. Quando a Bia ou a loja chama, vai para Já falei."}</p>`
          : jaFalei ? `<p class="vazio"><b>Ninguém chamado ainda</b>Quem a Bia ou a loja chamar aparece aqui.</p>`
          : `<p class="vazio"><b>Nenhum carrinho para chamar</b>Quando alguém deixar um carrinho sem confirmar o pedido, aparece aqui.</p>`;
      } else {
        corpo.innerHTML = `<div class="ferramentas"><div class="busca">${ICO.lupa}<input id="cli-busca" placeholder="Nome, telefone ou bairro" aria-label="Procurar cliente" value="${esc(this.busca)}"></div>
          <div class="seg" role="group" aria-label="Ordem">${[["recente", "Mais recentes"], ["gasto", "Quem mais comprou"]].map(([k, t]) => `<button data-ordem="${k}" class="${this.ordem === k ? "on" : ""}">${t}</button>`).join("")}</div></div><div id="cli-lista"></div>`;
        const pinta = () => {
          const q = this.busca.trim().toLowerCase(), qd = q.replace(/\D/g, "");
          const lista = cli.filter(c => !q || c.nome.toLowerCase().includes(q) || (c.bairro || "").toLowerCase().includes(q) || (qd.length >= 3 && c.tel_d.includes(qd)))
            .sort((a, b) => this.ordem === "gasto" ? b.v - a.v : (a.ultimo < b.ultimo ? 1 : -1));
          $("#cli-lista", el).innerHTML = lista.length ? lista.slice(0, 300).map(c => `<button class="cli" data-tel="${esc(c.tel_d)}">
            <div class="cli-nome">${esc(c.nome)}<small class="num">${esc(telFmt(c.tel))}</small></div>
            <div class="cli-meio"><b>${c.n} ${c.n === 1 ? "pedido" : "pedidos"}</b> · último ${quando(c.ultimo)}${c.bairro ? ` · ${esc(c.bairro)}` : ""}</div>
            <div class="cli-valor num">${brl(c.v)}<small>já comprou</small></div><div class="cli-acoes">${ICO.dir}</div></button>`).join("")
            : `<p class="vazio"><b>${cli.length ? "Ninguém com esse nome" : "Ainda sem clientes"}</b>${cli.length ? "Tente outro nome, telefone ou bairro." : "Cada pedido confirmado no site cria o cliente aqui."}</p>`;
        };
        pinta();
        $("#cli-busca", el).oninput = e => { this.busca = e.target.value; pinta(); };
        this.cli = cli;
      }
      el.onclick = async e => {
        const t = e.target, aba = t.closest("[data-aba]"), ord = t.closest("[data-ordem]");
        if (aba) { this.aba = aba.dataset.aba; return this.montar(el); }
        if (ord) { this.ordem = ord.dataset.ordem; return this.montar(el); }
        const linha = t.closest(".cli[data-id]");
        if (linha) {
          const id = linha.dataset.id, c = E.checkouts.find(x => x.id === id);
          if (t.closest("[data-falei]")) { await B.marcarCheckout(id, { contatado: c.contatado ? "" : new Date().toISOString() }); }
          else if (t.closest("[data-tirar]")) { if (!await confirmar({ titulo: "Tirar da lista?", texto: `${c.nome || "Essa pessoa"} some dos carrinhos abandonados.`, sim: "Tirar" })) return; await B.marcarCheckout(id, { tirado: true }); }
          else return;
          await U.lerMovimento(); U.pintarMenu(); return this.montar(el);
        }
        const cl = t.closest(".cli[data-tel]"); if (cl) abrirCliente(this.cli.find(c => c.tel_d === cl.dataset.tel));
      };
    },
    atualizar(el, mudou) { if (mudou && !digitando() && !$("#camada").children.length) this.montar(el); },
  };
  function abrirCliente(c) {
    if (!c) return;
    const lista = c.pedidos.slice().sort((a, b) => a.quando < b.quando ? 1 : -1);
    const st = { recebido: "recebido", producao: "em produção", motoboy: "saiu / pronto", entregue: "entregue", cancelado: "cancelado" };
    gaveta({
      olho: `${c.n} ${c.n === 1 ? "pedido" : "pedidos"} · ${brl(c.v)}`, titulo: c.nome,
      corpo: `<p class="nota num" style="margin-bottom:6px">${esc(telFmt(c.tel))}${c.bairro ? " · " + esc(c.bairro) : ""}</p>
        <ul class="hist">${lista.map(p => `<li><div><span>Nº ${esc(p.numero)} · ${quando(p.quando)} · ${st[p.status] || ""}</span><b class="num">${brl(p.total)}</b></div>
          <p>${esc(p.itens.map(i => `${i.qtd}x ${i.nome}`).join(", "))}</p>${p.endereco ? `<span>${esc(p.endereco.rua)}, ${esc(p.endereco.num)} · ${esc(p.endereco.bairro)}</span>` : ""}</li>`).join("")}</ul>`,
      pe: `<a class="bt zap" style="flex:1" href="${zap(c.tel)}" target="_blank" rel="noopener">${ICO.zap}Chamar no WhatsApp</a>`,
    });
  }

  // =====================================================================
  // META — pixel, verificações e anúncios
  // =====================================================================
  const EVENTOS = [
    // título = o nome que o Gerenciador de Eventos da Meta mostra
    ["PageView", "PageView", "entrou no site"],
    ["ViewContent", "Ver conteúdo", "ViewContent · abriu um produto ou ficou 30 s rolando"],
    ["AddToCart", "Adicionar ao carrinho", "AddToCart · pôs um produto no carrinho"],
    ["InitiateCheckout", "Iniciar finalização da compra", "InitiateCheckout · carrinho + nome e WhatsApp"],
    ["AddPaymentInfo", "Adicionar informações de pagamento", "AddPaymentInfo · escolheu a forma de pagamento, que vai junto no evento"],
    ["CarrinhoAbandonado", "CarrinhoAbandonado", "evento personalizado · iniciou e saiu sem confirmar"],
    ["Purchase", "Compra", "Purchase · confirmou o pedido"],
  ];
  const enderecoSite = () => location.protocol === "file:" ? new URL("index.html", location.href).href : new URL("./", location.href).href;
  const fazSlug = t => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  P.telas.meta = {
    rotulo: "Meta", icone: ICO.meta, dias: 7,
    montar(el) {
      const ini = new Date().setHours(0, 0, 0, 0) - (this.dias - 1) * 864e5, evs = E.eventos.filter(e => e.t >= ini), pixel = String(E.loja.pixel_meta || "");
      const conta = {}, soma = {}, ultimo = {};
      evs.forEach(e => { conta[e.ev] = (conta[e.ev] || 0) + U.qtdEv(e); soma[e.ev] = (soma[e.ev] || 0) + (e.v || 0); });
      E.eventos.forEach(e => { if (!ultimo[e.ev] || e.t > ultimo[e.ev]) ultimo[e.ev] = e.t; });
      const topo = Math.max(1, ...EVENTOS.map(x => conta[x[0]] || 0));
      // por anúncio
      const porAn = {}, cel = an => porAn[an] || (porAn[an] = { v: 0, c: 0, i: 0, a: 0, n: 0, r: 0 });
      const campo = { PageView: "v", ViewContent: "c", InitiateCheckout: "i", CarrinhoAbandonado: "a" };
      evs.forEach(e => { if (campo[e.ev]) cel(e.an || "")[campo[e.ev]] += U.qtdEv(e); });
      E.pedidos.filter(p => p.status !== "cancelado" && !p.manual && new Date(p.quando) >= ini).forEach(p => { const x = cel(p.an || ""); x.n++; x.r += p.total; });
      const cadastrados = E.anuncios.map(a => a.slug), soltos = Object.keys(porAn).filter(s => s && !cadastrados.includes(s));
      const site = enderecoSite(), link = slug => site + "?an=" + slug;
      const linha = (nome, slug, extra = "") => { const x = porAn[slug] || { v: 0, c: 0, i: 0, a: 0, n: 0, r: 0 };
        return `<tr class="${slug ? "" : "semanun"}" data-slug="${esc(slug)}"><td class="nome"><b>${esc(nome)}</b>${slug ? `<code title="${esc(link(slug))}">${esc(link(slug))}</code>` : `<code>visitas sem link de anúncio</code>`}</td>
          <td>${x.v}</td><td>${x.c}</td><td>${x.i}</td><td>${x.a}</td><td class="forte">${x.n}</td><td class="forte">${brl(x.r)}</td><td>${pct(x.n, x.v)}%</td><td>${extra}</td></tr>`; };
      const periodo = this.dias === 1 ? "hoje" : `nos últimos ${this.dias} dias`;
      // token da API de Conversões: fica só no banco; o painel sabe apenas se existe e como termina
      const comBanco = B.modo === "banco", mt = E.meta || {}, env = B.metaEnvios() || {};
      const recusa = (() => { try { return JSON.parse(env.ultimo_erro).error.message; } catch (x) { return env.ultimo_erro || ""; } })();
      const estadoToken = !comBanco ? "O token só pode ficar guardado no banco de dados, nunca no site, porque qualquer visitante conseguiria copiar. Este campo libera quando o banco estiver ligado."
        : !mt.token ? "Sem token: os eventos saem só pelo navegador de quem visita o site."
        : !pixel ? `Token guardado (final ${esc(mt.final)}), mas falta o número do pixel acima: sem ele o servidor não tem para onde enviar.`
        : `Token guardado (final ${esc(mt.final)}). O servidor também envia cada evento para a Meta.`;
      const envios = comBanco && mt.token && (env.ok || env.erro || env.fila)
        ? `<p class="estado${env.erro ? " ruim" : " ok"}"><span>Últimas 24 horas pelo servidor: ${env.ok || 0} ${env.ok === 1 ? "aceito" : "aceitos"} pela Meta${env.erro ? `, ${env.erro} ${env.erro === 1 ? "recusado" : "recusados"}` : ""}${env.fila ? `, ${env.fila} esperando resposta` : ""}.${env.erro && recusa ? ` Última recusa: “${esc(recusa)}”` : ""}</span></p>` : "";
      el.innerHTML = cab({
        olho: "Pixel e anúncios", titulo: "Meta",
        texto: "Coloque o pixel, confira se os eventos estão saindo e veja quanto cada anúncio trouxe de visita, carrinho e pedido.",
        acoes: `<div class="seg" role="group" aria-label="Período" style="background:rgba(255,240,220,.1)">${[[1, "Hoje"], [7, "7 dias"], [30, "30 dias"]].map(([n, t]) => `<button data-dias="${n}" class="${n === this.dias ? "on" : ""}" style="${n === this.dias ? "background:linear-gradient(180deg,#FBDCA6,#E3A75A);color:#2A130A" : "color:rgba(255,244,230,.8)"}">${t}</button>`).join("")}</div>`,
      }) + `<div class="miolo">${faixaDemo()}
        <section class="bloco"><span class="olho">Facebook e Instagram</span><h2 class="h2">Pixel da Meta</h2>
          <form class="pixel-linha" id="form-pixel"><label class="cp"><span>Número do pixel</span><input id="pixel-id" inputmode="numeric" value="${esc(pixel)}" placeholder="Ex.: 1234567890123456" maxlength="24"><small>Está no Gerenciador de Eventos da Meta, em Fontes de dados. Deixe vazio para desligar.</small></label><button class="bt cara">Salvar pixel</button></form>
          <p class="estado${pixel ? " ok" : ""}">${pixel ? `Pixel ${esc(pixel)} ligado: o site envia os eventos abaixo para a Meta.` : "Sem pixel: os eventos são contados só aqui no painel. Nada vai para a Meta."}</p>
          <form class="pixel-linha" id="form-token" style="margin-top:26px"><label class="cp"><span>Token da API de Conversões</span><input id="pixel-token" autocomplete="off" spellcheck="false" maxlength="600" placeholder="${mt.token ? "Token guardado. Cole outro para trocar." : "Cole aqui o token gerado na Meta"}" ${comBanco ? "" : "disabled"}><small>No Gerenciador de Eventos: Configurações → API de Conversões → Gerar token de acesso. Com ele o servidor repete cada evento para a Meta, que deixa de perder quem usa bloqueador de anúncio.</small></label><button class="bt cara" ${comBanco ? "" : "disabled"}>Salvar token</button></form>
          <p class="estado${comBanco && mt.token && pixel ? " ok" : ""}"><span>${estadoToken}${comBanco && mt.token ? ` <button type="button" class="bt fantasma mini" data-tirar-token>Tirar o token</button>` : ""}</span></p>${envios}
          ${comBanco && mt.token ? `<form class="pixel-linha" id="form-teste" style="margin-top:22px"><label class="cp"><span>Código de teste (opcional)</span><input id="pixel-teste" autocomplete="off" spellcheck="false" maxlength="40" value="${esc(mt.teste || "")}" placeholder="Ex.: TEST12345"><small>Para conferir: no Gerenciador de Eventos, aba “Testar eventos”, copie o código, salve aqui e abra o site. Os eventos aparecem lá na hora. Depois de conferir, apague o código.</small></label><button class="bt linha">${mt.teste ? "Salvar código" : "Ligar teste"}</button></form>` : ""}</section>
        <section class="bloco"><span class="olho">Verificações · ${periodo}</span><h2 class="h2">O que o site está enviando</h2>
          <div class="verif">${EVENTOS.map(([k, nome, sub]) => { const n = conta[k] || 0, v = soma[k] || 0;
            return `<div class="verif-ln${n ? " ok" : ""}"><span class="bola">${n ? ICO.certo : ""}</span><div><b>${nome}</b><small>${sub}${ultimo[k] ? ` · último ${ha(ultimo[k])}` : " · ainda não aconteceu"}</small></div>
              <span class="barrinha" style="--p:${(n / topo).toFixed(3)}"><i></i></span><b class="num">${n}${v && k !== "PageView" && k !== "ViewContent" ? `<small>${brl(v)}</small>` : ""}</b></div>`; }).join("")}</div>
          <p class="nota" style="margin-top:14px">Esta contagem é feita pelo próprio site, com os mesmos eventos que ele manda para o pixel. A conferência oficial, do lado da Meta, fica no Gerenciador de Eventos${comBanco && mt.token ? ": lá cada evento aparece como recebido pelo navegador e pelo servidor, contado uma vez só" : ""}.</p></section>
        <section class="bloco"><span class="olho">Qual anúncio está trazendo pedido · ${periodo}</span><h2 class="h2">Anúncios</h2>
          <p class="nota" style="margin-top:6px;max-width:70ch">Dê um nome ao anúncio e use o link criado como destino dele no Gerenciador de Anúncios. Quem entrar por esse link fica marcado por 7 dias, e os números dele aparecem na linha do anúncio.</p>
          <form class="anun-novo" id="form-anuncio"><label class="cp"><span>Nome do anúncio</span><input id="anuncio-nome" placeholder="Ex.: Reels do fondue de morango" maxlength="60"></label><button class="bt cara">${ICO.mais}Criar link</button></form>
          <div class="rola"><table class="tab"><thead><tr><th>Anúncio</th><th>Visitas</th><th>Viram</th><th>Iniciaram</th><th>Abandonaram</th><th>Pedidos</th><th>Vendido</th><th>Conversão</th><th></th></tr></thead><tbody>
            ${E.anuncios.map(a => linha(a.nome, a.slug, `<button class="ic-bt" data-copiar title="Copiar o link" aria-label="Copiar o link">${ICO.copiar}</button><button class="ic-bt" data-excluir-anuncio title="Excluir" aria-label="Excluir anúncio">${ICO.lixo}</button>`)).join("")}
            ${soltos.map(s => linha(s + " (link sem cadastro)", s, `<button class="ic-bt" data-copiar title="Copiar o link" aria-label="Copiar o link">${ICO.copiar}</button>`)).join("")}
            ${linha("Sem anúncio", "")}
          </tbody></table></div></section>
      </div>`;
      $$("[data-dias]", el).forEach(b => b.onclick = () => { this.dias = +b.dataset.dias; this.montar(el); });
      $("#form-pixel", el).onsubmit = async e => {
        e.preventDefault(); const v = $("#pixel-id", el).value.replace(/\D/g, "");
        if (v && (v.length < 10 || v.length > 20)) return aviso("O número do pixel tem só algarismos, em geral 15 ou 16.");
        E.loja.pixel_meta = v; await B.salvarLoja(E.loja); aviso(v ? "Pixel salvo. O site já está enviando." : "Pixel desligado."); this.montar(el);
      };
      $("#form-token", el).onsubmit = async e => {
        e.preventDefault(); const v = $("#pixel-token", el).value.trim();
        if (v.length < 30) return aviso("Cole o token inteiro. Ele é bem comprido e começa com EAA.");
        // grava também os dados da loja: é de lá que o servidor tira o número do pixel na hora de enviar
        try { await B.salvarLoja(E.loja); E.meta = await B.metaToken(v); aviso(pixel ? "Token guardado. O servidor já envia os eventos." : "Token guardado. Falta o número do pixel."); this.montar(el); } catch (x) { aviso("Não deu para guardar o token. Tente de novo."); }
      };
      const fTeste = $("#form-teste", el);
      if (fTeste) fTeste.onsubmit = async e => {
        e.preventDefault(); const v = $("#pixel-teste", el).value.trim();
        try { E.meta = await B.metaToken(undefined, v); aviso(v ? "Teste ligado: os eventos aparecem em “Testar eventos”." : "Código de teste apagado."); this.montar(el); } catch (x) { aviso("Não deu para salvar o código. Tente de novo."); }
      };
      $("#form-anuncio", el).onsubmit = async e => {
        e.preventDefault(); const i = $("#anuncio-nome", el), nome = i.value.trim(); if (nome.length < 2) return i.focus();
        let slug = fazSlug(nome) || "anuncio", k = 2; const base = slug; while (E.anuncios.some(a => a.slug === slug)) slug = base + "-" + k++;
        E.anuncios.push({ slug, nome, criado: new Date().toISOString() }); await B.salvarAnuncios(E.anuncios);
        this.montar(el); copiar(link(slug), "Link criado e copiado.");
      };
      const copiar = async (texto, msg) => { try { await navigator.clipboard.writeText(texto); aviso(msg || "Link copiado."); } catch (x) { window.prompt("Copie o link do anúncio:", texto); } };
      el.onclick = async e => {
        if (e.target.closest("[data-tirar-token]")) {
          if (!await confirmar({ titulo: "Tirar o token?", texto: "O servidor para de enviar os eventos para a Meta. O pixel do navegador continua funcionando.", sim: "Tirar o token", perigo: true })) return;
          try { E.meta = await B.metaToken("", ""); aviso("Token apagado."); this.montar(el); } catch (x) { aviso("Não deu para apagar. Tente de novo."); }
          return;
        }
        const tr = e.target.closest("tr[data-slug]"); if (!tr) return;
        if (e.target.closest("[data-copiar]")) return copiar(link(tr.dataset.slug));
        if (e.target.closest("[data-excluir-anuncio]")) {
          const a = E.anuncios.find(x => x.slug === tr.dataset.slug);
          if (!await confirmar({ titulo: `Excluir “${a.nome}”?`, texto: "O link continua funcionando e as visitas dele continuam contando, só que sem o nome.", sim: "Excluir", perigo: true })) return;
          E.anuncios = P.E.anuncios = E.anuncios.filter(x => x !== a); await B.salvarAnuncios(E.anuncios); this.montar(el);
        }
      };
    },
    atualizar(el, mudou) { if (mudou && !digitando()) this.montar(el); },
  };
})();
