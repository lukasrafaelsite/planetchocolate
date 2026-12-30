/* ====== BASE DE DADOS do cardápio e do painel ======
   O site e o painel só conversam com os dados por aqui. Existem dois modos:
   - DEMONSTRAÇÃO (banco.js vazio): tudo fica guardado NESTE navegador; cada aparelho vê só o que foi feito nele.
   - BANCO (banco.js preenchido): tudo vai para o banco de dados (Supabase), igual em todos os aparelhos,
     com login de verdade no painel. As regras do banco estão em banco/instalar.sql.
   Não precisa mexer aqui para editar a loja: use o painel (painel.html). */
(function () {
  const BANCO = "planet_chocolate_painel";
  let abrindo;
  const banco = () => abrindo || (abrindo = new Promise((ok, erro) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error);
  }));
  async function ler(chave, padrao) {
    try {
      const d = await banco();
      return await new Promise((ok, erro) => {
        const r = d.transaction("kv").objectStore("kv").get(chave);
        r.onsuccess = () => ok(r.result === undefined ? padrao : r.result); r.onerror = () => erro(r.error);
      });
    } catch (e) { return padrao; }
  }
  // lê e grava na mesma transação: duas abas mexendo ao mesmo tempo não se atropelam
  async function mudar(chave, fn, padrao) {
    const d = await banco();
    return new Promise((ok, erro) => {
      const t = d.transaction("kv", "readwrite"), s = t.objectStore("kv"), r = s.get(chave); let saida;
      r.onsuccess = () => { saida = fn(r.result === undefined ? padrao : r.result); s.put(saida, chave); };
      t.oncomplete = () => ok(saida); t.onerror = () => erro(t.error); t.onabort = () => erro(t.error);
    });
  }
  const gravar = (chave, valor) => mudar(chave, () => valor);
  const copia = v => JSON.parse(JSON.stringify(v));
  const agoraIso = () => new Date().toISOString();
  const aleatorio = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const dig = t => { let d = String(t || "").replace(/\D/g, ""); if (d.length >= 12 && d.startsWith("55")) d = d.slice(2); return d; };
  const ETAPAS = ["recebido", "producao", "motoboy", "entregue"];
  // página das operadoras (/operadora): login próprio, só pedidos e esgotados
  const NA_OPERACAO = /operadora/i.test(location.pathname);
  const NO_PAINEL = /painel/i.test(location.pathname) || NA_OPERACAO;
  // cada página guarda a sua entrada: sair de uma não derruba a outra
  const K_ENTRADA = NA_OPERACAO ? "pc_operadora_sessao" : "pc_painel_sessao";

  // De qual anúncio a visita veio: o link do anúncio termina com ?an=nome-do-anuncio. Vale por 7 dias.
  function lerOrigem() {
    try {
      const q = new URLSearchParams(location.search);
      const an = (q.get("an") || q.get("utm_campaign") || "").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").slice(0, 60);
      if (an) localStorage.setItem("pc_origem", JSON.stringify({ an, t: Date.now() }));
      const o = JSON.parse(localStorage.getItem("pc_origem") || "null");
      return o && Date.now() - o.t < 7 * 864e5 ? o.an : "";
    } catch (e) { return ""; }
  }
  // Aplicativo de vendas (celular do dono): conta os pedidos CONCLUÍDOS, no dia da loja (Rondônia, UTC-4) em que foram concluídos.
  // O mesmo cálculo do banco (pc_vendas_app, em banco/aplicativo-vendas.sql); aqui só para a demonstração.
  const r2 = v => Math.round((+v || 0) * 100) / 100;
  const diaLoja = t => new Date(new Date(t).getTime() - 240 * 60000).toISOString().slice(0, 10);
  function resumoVendas(pedidos, agora) {
    const hoje = diaLoja(agora), menos = n => new Date(new Date(hoje + "T00:00:00Z").getTime() - n * 864e5).toISOString().slice(0, 10);
    const conc = pedidos.filter(p => p.status === "entregue").map(p => { const fim = (p.horas && p.horas.entregue) || p.quando; return { p, fim, dia: diaLoja(fim), total: +p.total || 0 }; });
    const periodo = desde => {
      const l = conc.filter(x => (!desde || x.dia >= desde) && x.dia <= hoje), it = {}, v = l.reduce((s, x) => s + x.total, 0);
      l.forEach(x => (x.p.itens || []).forEach(i => { const n = String(i.nome || "").trim(); if (!n) return; const o = it[n] || (it[n] = { nome: n, qtd: 0, valor: 0 }); o.qtd += +i.qtd || 0; o.valor += (+i.qtd || 0) * (+i.unit || 0); }));
      return { valor: r2(v), pedidos: l.length, media: l.length ? r2(v / l.length) : 0,
        itens: Object.values(it).sort((a, b) => b.qtd - a.qtd || b.valor - a.valor).slice(0, 10).map(o => Object.assign(o, { valor: r2(o.valor) })) };
    };
    const and = pedidos.filter(p => ["recebido", "producao", "motoboy"].includes(p.status) && agora - new Date(p.quando) < 2 * 864e5);
    return { agora: new Date(agora).toISOString(), hoje,
      periodos: { hoje: periodo(hoje), semana: periodo(menos(6)), mes: periodo(hoje.slice(0, 8) + "01"), tudo: periodo(null) },
      andamento: { pedidos: and.length, valor: r2(and.reduce((s, p) => s + (+p.total || 0), 0)) },
      ultimos: conc.filter(x => x.dia === hoje).sort((a, b) => (a.fim < b.fim ? 1 : -1)).slice(0, 8).map(x => ({ numero: x.p.numero, nome: x.p.nome || "", total: x.total, quando: x.fim, balcao: !!x.p.manual })),
      avisos: 0 };
  }

  // produto travado na página das operadoras (acabou): some do site até destravar. A trava guarda o código do
  // produto, ou o nome quando ele não tem código (cardápio do dados.js); o site confere os dois.
  let travados = new Set();
  const lerTravados = l => new Set((Array.isArray(l) ? l : []).map(t => String(t && typeof t === "object" ? t.produto : t).trim()).filter(Boolean));
  const estaTravado = p => !!p && [p.id, p.nome].some(k => k && travados.has(String(k).trim()));
  // Promoção e destaques por dia da semana (painel > Cardápio). semana_promo[0..6] = [{produto, chamada}] e
  // semana_destaque[0..6] = [nomes], 0 = domingo, no horário da loja (UTC−4). Com a semana de promoção salva, o preço de
  // promoção só vale no dia em que o produto está nela; nos outros dias ele sai pelo preço normal (o "De").
  // Sem semana salva, nada muda. A mesma regra está no atendente (atendente-planet\agente\server.mjs).
  const diaDaLoja = () => new Date(Date.now() - 240 * 60000).getUTCDay();
  function aplicarSemana(loja, cardapio, dia) {
    const nome = x => String(x || "").trim(), d = dia == null ? diaDaLoja() : dia;
    const L = Object.assign({}, loja);
    let C = cardapio || [];
    if (Array.isArray(L.semana_destaque)) L.destaques = (L.semana_destaque[d] || []).slice();
    if (Array.isArray(L.semana_promo)) {
      const hoje = L.semana_promo[d] || [], vale = new Set(hoje.map(x => nome(x.produto))), ativos = new Set();
      C = C.map(c => Object.assign({}, c, { produtos: (c.produtos || []).map(p => {
        if (!(p.preco_de > 0)) return p;
        if (vale.has(nome(p.nome))) { ativos.add(nome(p.nome)); return p; }
        const q = Object.assign({}, p, { preco: p.preco_de }); delete q.preco_de; return q;
      }) }));
      L.promocoes = hoje.filter(x => ativos.has(nome(x.produto))).map(x => Object.assign({}, x))
        .concat((L.promocoes || []).filter(x => !x.produto && x.titulo));
    }
    return { loja: L, cardapio: C };
  }
  // o que foi editado no painel entra por cima do dados.js; pausado, travado ou escondido não aparece para o cliente
  function aplicarNoSite(loja, cardapio, trav) {
    if (loja) Object.assign(window.LOJA, loja);
    if (cardapio) window.CARDAPIO = cardapio;
    travados = lerTravados(trav);
    window.CARDAPIO = window.CARDAPIO.filter(c => !c.oculta)
      .map(c => Object.assign({}, c, { produtos: c.produtos.filter(p => !p.pausado && !estaTravado(p)) })).filter(c => c.produtos.length);
    const hoje = aplicarSemana(window.LOJA, window.CARDAPIO);
    Object.assign(window.LOJA, hoje.loja); window.CARDAPIO = hoje.cardapio;
  }

  const BASE = window.BASE = {
    modo: "demonstracao",
    dig, ETAPAS,
    origem: NO_PAINEL ? "" : lerOrigem(),
    estaTravado,
    diaDaLoja, aplicarSemana,

    // ---------- SITE: aplica o que foi editado no painel antes de montar a página ----------
    async prepararSite() {
      const salvo = await Promise.race([Promise.all([ler("loja"), ler("cardapio"), ler("travados")]), new Promise(r => setTimeout(() => r([]), 2500))]);
      aplicarNoSite(salvo[0], salvo[1], salvo[2]);
    },
    // o carrinho e a finalização conferem de novo se algum produto foi travado depois que a página abriu
    async conferirTravados() { travados = lerTravados(await ler("travados", [])); return travados; },

    // ---------- PAINEL: loja e cardápio ----------
    async loja() { return Object.assign(copia(window.LOJA), await ler("loja", {})); },
    async cardapio() { return (await ler("cardapio")) || copia(window.CARDAPIO); },
    salvarLoja: loja => gravar("loja", loja),
    salvarCardapio: cardapio => gravar("cardapio", cardapio),

    // ---------- PEDIDOS ----------
    async novoPedido(p) {
      const pedido = Object.assign({ id: p.numero + "-" + aleatorio() }, p, { tel_d: dig(p.tel), status: "recebido", horas: { recebido: p.quando || agoraIso() }, an: p.an !== undefined ? p.an : BASE.origem });
      await mudar("pedidos", l => [pedido].concat(l).slice(0, 4000), []);
      return pedido;
    },
    pedidos: () => ler("pedidos", []),
    // muda a etapa (ou cancela). Voltar uma etapa apaga os horários das etapas seguintes.
    // "qual" é a identificação do pedido (id); pedidos antigos, sem id, são achados pelo número.
    mudarStatus(qual, status) {
      return mudar("pedidos", l => l.map(p => {
        if ((p.id || p.numero) !== qual) return p;
        const horas = {}, ate = ETAPAS.indexOf(status);
        if (status === "cancelado") Object.assign(horas, p.horas, { cancelado: agoraIso() });
        else ETAPAS.forEach((e, i) => { if (i <= ate) horas[e] = p.horas[e] || agoraIso(); });
        return Object.assign({}, p, { status, horas });
      }), []);
    },
    // o que o cliente vê em "Acompanhar": pedidos em aberto de hoje e os finalizados nas últimas 2 horas
    async pedidosDoTelefone(tel) {
      const d = dig(tel), agora = Date.now();
      return (await ler("pedidos", [])).filter(p => {
        if (p.tel_d !== d) return false;
        const fim = p.horas.cancelado || p.horas.entregue;
        return fim ? agora - new Date(fim) < 2 * 36e5 : agora - new Date(p.horas.recebido) < 24 * 36e5;
      }).map(p => ({ numero: p.numero, tipo: p.tipo, status: p.status, horas: p.horas, total: p.total, itens: p.itens.map(i => ({ qtd: i.qtd, nome: i.nome })) }));
    },

    // ---------- FINALIZAÇÕES INICIADAS (viram "carrinho abandonado" quando não confirmam) ----------
    checkout(c) {
      return mudar("checkouts", l => {
        const i = l.findIndex(x => x.id === c.id), novo = Object.assign({}, c, { tel_d: dig(c.tel) });
        if (i >= 0) l[i] = Object.assign({}, l[i], novo); else l.unshift(Object.assign({ quando: agoraIso(), an: BASE.origem }, novo));
        return l.slice(0, 3000);
      }, []).catch(() => {});
    },
    marcarCheckout: (id, mudanca) => mudar("checkouts", l => l.map(x => x.id === id ? Object.assign({}, x, mudanca) : x), []).catch(() => {}),
    checkouts: () => ler("checkouts", []),

    // ---------- EVENTOS (os mesmos que vão para o pixel) ----------
    // "extra" (id do evento, endereço da página, dados do carrinho e do cliente) só é usado no modo banco,
    // para o servidor repetir o evento para a Meta pela API de Conversões.
    evento(ev, valor, extra) {
      return mudar("eventos", l => { l.push({ t: Date.now(), ev, v: +valor || 0, an: BASE.origem }); return l.slice(-12000); }, []).catch(() => {});
    },
    eventos: () => ler("eventos", []),

    // ---------- META: token da API de Conversões (só existe com o banco: o token não pode ficar no site) ----------
    meta: async () => null,
    metaToken: async () => { throw new Error("O token só pode ser guardado com o banco de dados ligado."); },
    metaEnvios: () => null,

    // ---------- FINANCEIRO E RELATÓRIOS ----------
    // situação do Asaas (só existe com o banco) e os modelos de relatório que a loja salvou
    async fin() { return { asaas: null, relatorios: await ler("relatorios", null) }; },
    salvarRelatorios: lista => gravar("relatorios", lista),
    // venda feita fora do site (balcão, maquininha, Pix direto no CNPJ): entra como pedido já entregue e recebido
    async vendaManual(v) {
      const quando = v.quando || agoraIso(), numero = String(Math.floor(10000 + Math.random() * 90000)), por = (BASE.sessao() || {}).email || "";
      const pedido = { id: numero + "-" + aleatorio(), numero, quando, manual: true, tipo: "balcao", nome: (v.nome || "").trim() || "Venda no balcão", tel: v.tel || "", tel_d: dig(v.tel), pag: v.pag || "", obs: v.obs || "",
        itens: v.itens, subtotal: v.total, taxa: 0, total: v.total, status: "entregue", horas: { recebido: quando, entregue: quando }, an: "", fin: { recebido: quando, forma: v.forma, valor: v.total, por } };
      await mudar("pedidos", l => [pedido].concat(l).slice(0, 4000), []);
      return pedido;
    },
    // dá baixa num pedido (como o dinheiro entrou) ou marca como ainda não recebido
    baixa(qual, m) {
      const por = (BASE.sessao() || {}).email || "";
      return mudar("pedidos", l => l.map(p => (p.id || p.numero) !== qual ? p : Object.assign({}, p, { fin: m.aberto ? { aberto: true } : { recebido: m.quando || agoraIso(), forma: m.forma, valor: m.valor === undefined ? p.total : m.valor, por } })), []);
    },
    // Asaas e Pix pelo site: a chave do Asaas só pode ficar no banco, nunca no site
    asaasChave: async () => { throw new Error("O Asaas só pode ser ligado com o banco de dados."); },
    asaasCriarChave: async () => { throw new Error("O Asaas só pode ser ligado com o banco de dados."); },
    conferirPix: async () => 0,
    pix: async () => ({ estado: "indisponivel" }),

    // ---------- ANÚNCIOS ----------
    anuncios: () => ler("anuncios", []),
    salvarAnuncios: lista => gravar("anuncios", lista),

    // ---------- FOTOS: reduz a foto escolhida no aparelho (lado maior até 900 px) ----------
    foto(arquivo, lado) {
      lado = lado || 900;
      return new Promise((ok, erro) => {
        if (!arquivo || !/^image\//.test(arquivo.type)) return erro(new Error("Escolha um arquivo de imagem."));
        const url = URL.createObjectURL(arquivo), img = new Image();
        img.onload = () => {
          const f = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
          const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
          const transparente = /png|webp|gif/.test(arquivo.type);
          ok(c.toDataURL(transparente ? "image/webp" : "image/jpeg", 0.84));
        };
        img.onerror = () => { URL.revokeObjectURL(url); erro(new Error("Não deu para abrir essa imagem.")); };
        img.src = url;
      });
    },

    // ---------- PÁGINA DAS OPERADORAS: pedidos dos últimos 3 dias, loja e cardápio ----------
    async operacao() {
      const s = BASE.sessao() || {}, limite = Date.now() - 3 * 864e5;
      const [loja, cardapio, pedidos, trav] = await Promise.all([BASE.loja(), BASE.cardapio(), ler("pedidos", []), ler("travados", [])]);
      return { agora: agoraIso(), quem: { email: s.email || "", papel: "operadora", nome: "" }, loja, cardapio, travados: trav,
        pedidos: pedidos.filter(p => !p.manual && new Date(p.quando).getTime() > limite) };
    },
    // travar (acabou) e destravar: "qual" é o código do produto (ou o nome); devolve a lista de travados
    travar(qual, titulo, travar) {
      const k = String(qual || "").trim(), t = String(titulo || "").trim(), s = BASE.sessao() || {};
      if (!k) return Promise.reject(new Error("produto_invalido"));
      return mudar("travados", l => travar
        ? (l.some(x => x.produto === k) ? l : [{ produto: k, nome: t || k, por: String(s.email || "").split("@")[0], em: agoraIso() }].concat(l))
        : l.filter(x => x.produto !== k && x.produto !== t), []);
    },
    // produto esgotado: some do site até voltar; "qual" é o código do produto (ou o nome, se não tiver código)
    pausar(qual, pausar) {
      return mudar("cardapio", c => c.map(cat => Object.assign({}, cat, { produtos: cat.produtos.map(p => {
        if (!(p.id ? p.id === qual : p.nome === qual)) return p;
        const n = Object.assign({}, p); if (pausar) n.pausado = true; else delete n.pausado; return n;
      }) })), copia(window.CARDAPIO));
    },

    // ---------- PROGRAMA DE IMPRESSÃO (computador da loja): só existe com o banco ----------
    pedirImpressao: async () => { throw new Error("O programa de impressão só funciona com o banco de dados ligado."); },
    programaEstado: async () => null,
    programaSinal: async () => null,
    // ---------- MOTOBOY PELA CHARLUN: só existe com o banco ----------
    entregaConfig: async mudanca => {
      const k = "pc_demo_entrega", c = Object.assign({ merchant_id: "00000000-demo-0000-0000-000000000000", auto: true, coleta: {} }, JSON.parse(localStorage.getItem(k) || "{}"));
      if (mudanca) { if (mudanca.coleta) c.coleta = mudanca.coleta; if ("auto" in mudanca) c.auto = !!mudanca.auto; localStorage.setItem(k, JSON.stringify(c)); }
      return Object.assign({}, c, { ligado: false, pode_mudar: true });
    },
    motoboy: async () => { throw new Error("O motoboy pela Charlun só funciona com o banco de dados ligado."); },
    // Em análise há 5 min: vai para Em produção (no banco, quem confere o tempo é o próprio banco)
    aceitarSozinho: async qual => { const p = (BASE.__demoPedido ? BASE.__demoPedido(qual) : null); if (p && p.status !== "recebido") return false; await BASE.mudarStatus(qual, "producao"); return true; },
    // ---------- APLICATIVO DE VENDAS (celular do dono): o aviso no celular só existe com o banco ----------
    vendasApp: async () => resumoVendas(await ler("pedidos", []), Date.now()),
    pushSalvar: async () => { throw new Error("O aviso no celular só funciona com o banco de dados ligado."); },
    pushApagar: async () => 0,
    pushLista: async () => [],
    avisoTeste: async () => { throw new Error("O aviso no celular só funciona com o banco de dados ligado."); },

    // ---------- ACESSO AO PAINEL (na demonstração qualquer e-mail e senha entram) ----------
    sessao() { try { return JSON.parse(localStorage.getItem(K_ENTRADA) || "null"); } catch (e) { return null; } },
    async entrar(email, senha) {
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Digite um e-mail válido.");
      if (!senha) throw new Error("Digite a senha.");
      const s = { email, desde: agoraIso() }; localStorage.setItem(K_ENTRADA, JSON.stringify(s)); return s;
    },
    sair() { localStorage.removeItem(K_ENTRADA); },

    // ---------- só para os dados de exemplo da demonstração ----------
    _ler: ler, _gravar: gravar, _mudar: mudar,
  };

  // =====================================================================
  // MODO BANCO (Supabase): troca as funções acima pelas que falam com o banco.
  // O visitante só chama as funções públicas (ler o cardápio, gravar pedido, evento e finalização).
  // O painel chama as da equipe, com o login de quem entrou. As tabelas não são lidas direto por ninguém.
  // =====================================================================
  const CFG = window.BANCO || {};
  if (CFG.url && CFG.chave) ligarBanco(String(CFG.url).trim().replace(/\/+$/, ""), String(CFG.chave).trim());

  function ligarBanco(URL_B, CHAVE_B) {
    const K_SESSAO = K_ENTRADA, K_SITE = "pc_site_cache", K_FILA = "pc_pedidos_fila";
    const espera = ms => new Promise(r => setTimeout(r, ms));
    let avisarNovo = () => {};   // aviso "Novo Pedido!" no celular do dono: ligado mais abaixo, junto do aviso de concluído
    const lerSessao = () => { try { const s = JSON.parse(localStorage.getItem(K_SESSAO) || "null"); return s && s.refresh_token ? s : null; } catch (e) { return null; } };
    const guardarSessao = r => {
      const s = { email: (r.user && r.user.email) || (lerSessao() || {}).email || "", access_token: r.access_token, refresh_token: r.refresh_token, expira: Date.now() + (r.expires_in || 3600) * 1000 };
      localStorage.setItem(K_SESSAO, JSON.stringify(s)); return s;
    };
    async function pedir(caminho, corpo, token, opc) {
      const texto = JSON.stringify(corpo || {}), extra = Object.assign({}, opc);
      if (extra.keepalive && texto.length > 60000) delete extra.keepalive;   // o navegador só deixa "sobreviver à saída" pedidos pequenos
      const r = await fetch(URL_B + caminho, Object.assign({ method: "POST", headers: { apikey: CHAVE_B, Authorization: "Bearer " + (token || CHAVE_B), "Content-Type": "application/json" }, body: texto }, extra));
      const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
      if (!r.ok) { const e = new Error((j && (j.message || j.msg || j.error_description || j.error)) || ("Erro " + r.status)); e.status = r.status; throw e; }
      return j;
    }
    function expulsar() { localStorage.removeItem(K_SESSAO); zerarMovimento(); if (NO_PAINEL) location.reload(); }
    let renovando = null;
    async function tokenValido(forcar) {
      const s = lerSessao();
      if (!s) { const e = new Error("Entre de novo no painel."); e.status = 401; throw e; }
      if (!forcar && s.expira - Date.now() > 60000) return s.access_token;
      renovando = renovando || pedir("/auth/v1/token?grant_type=refresh_token", { refresh_token: s.refresh_token }).then(guardarSessao).finally(() => { renovando = null; });
      try { return (await renovando).access_token; }
      catch (e) { if (e.status >= 400 && e.status < 500 && e.status !== 429) expulsar(); throw e; }   // sessão vencida de vez: volta para a tela de entrada
    }
    const rpc = (fn, args, opc) => pedir("/rest/v1/rpc/" + fn, args, null, opc);
    async function rpcEquipe(fn, args) {
      try { return await pedir("/rest/v1/rpc/" + fn, args, await tokenValido()); }
      catch (e) { if (e.status !== 401) throw e; return pedir("/rest/v1/rpc/" + fn, args, await tokenValido(true)); }   // token recusado: renova e tenta mais uma vez
    }

    BASE.modo = "banco";

    // ---------- SITE ----------
    BASE.prepararSite = async function () {
      let d = null;
      try {
        d = await Promise.race([rpc("pc_site"), new Promise((_, nao) => setTimeout(() => nao(new Error("demorou")), 3500))]);
        try { localStorage.setItem(K_SITE, JSON.stringify(d)); } catch (e) {}
      } catch (e) { try { d = JSON.parse(localStorage.getItem(K_SITE) || "null"); } catch (x) {} }   // sem resposta do banco: usa a última cópia que este aparelho recebeu
      aplicarNoSite(d && d.loja, d && d.cardapio, d && d.travados);
      despacharFila();
    };
    BASE.conferirTravados = async () => {
      const l = await Promise.race([rpc("pc_travados_site"), espera(3000).then(() => null)]).catch(() => null);
      if (Array.isArray(l)) travados = lerTravados(l);
      return travados;
    };
    // o pedido fica numa fila neste aparelho até o banco confirmar que recebeu (a "ref" impede pedido em dobro)
    const lerFila = () => { try { return JSON.parse(localStorage.getItem(K_FILA) || "[]"); } catch (e) { return []; } };
    const gravarFila = f => { try { localStorage.setItem(K_FILA, JSON.stringify(f.slice(-20))); } catch (e) {} };
    async function enviarPedido(p) {
      const limpo = Object.assign({}, p); delete limpo._t;
      for (let i = 0; ; i++) {
        try {
          const r = await rpc("pc_pedido_novo", { p: limpo }, { keepalive: true });
          gravarFila(lerFila().filter(x => x.ref !== p.ref));
          if (r && r.id) avisarNovo(r.id);   // aviso "Novo Pedido!" no celular do dono (o banco também avisa; sai uma vez só)
          return true;
        }
        catch (e) {
          if (e.status && e.status < 500 && e.status !== 429) { gravarFila(lerFila().filter(x => x.ref !== p.ref)); throw e; }   // o banco recusou: não adianta insistir
          if (i >= 2) return false;
          await espera(1500 * (i + 1));
        }
      }
    }
    function despacharFila() { lerFila().filter(p => Date.now() - (p._t || 0) < 3 * 864e5).forEach(p => enviarPedido(p).catch(() => {})); }
    BASE.novoPedido = async p => {
      const pedido = Object.assign({}, p, { ref: p.ref || aleatorio() + aleatorio(), an: p.an !== undefined ? p.an : BASE.origem, _t: Date.now() });
      gravarFila(lerFila().concat(pedido));
      await enviarPedido(pedido);
      return pedido;
    };
    BASE.pedidosDoTelefone = tel => rpc("pc_pedidos_do_telefone", { tel: String(tel || "") }).then(l => l || []);
    BASE.checkout = c => rpc("pc_checkout", { c: Object.assign({ an: BASE.origem }, c) }, { keepalive: true }).catch(() => {});
    BASE.evento = (ev, valor, extra) => rpc("pc_evento", { nome: ev, quanto: +valor || 0, origem: BASE.origem, extra: extra || {} }, { keepalive: true }).catch(() => {});
    // Pix pelo site: só quem fez o pedido conhece a "ref" dele; o servidor cria a cobrança no Asaas e diz se já foi paga
    BASE.pix = (ref, deNovo) => rpc("pc_pix", { qual: ref, de_novo: !!deNovo });

    // ---------- PAINEL ----------
    let geral = null;   // loja, cardápio, anúncios e situação do token chegam juntos
    const lerGeral = () => geral || (geral = rpcEquipe("pc_painel").finally(() => setTimeout(() => { geral = null; }, 800)));
    BASE.loja = async () => Object.assign(copia(window.LOJA), (await lerGeral()).loja || {});
    BASE.cardapio = async () => (await lerGeral()).cardapio || copia(window.CARDAPIO);
    BASE.anuncios = async () => (await lerGeral()).anuncios || [];
    BASE.meta = async () => (await lerGeral()).meta;
    const salvar = (qual, conteudo) => rpcEquipe("pc_salvar", { qual, conteudo }).then(() => { geral = null; });
    BASE.salvarLoja = loja => salvar("loja", loja);
    BASE.salvarCardapio = cardapio => salvar("cardapio", cardapio);
    BASE.salvarAnuncios = lista => salvar("anuncios", lista);
    BASE.fin = atualizar => rpcEquipe("pc_fin_painel", { atualizar: !!atualizar });
    BASE.salvarRelatorios = lista => rpcEquipe("pc_relatorios_salvar", { lista });
    BASE.asaasChave = chave => rpcEquipe("pc_asaas_chave", { nova: chave }).then(a => { geral = null; return a; });
    BASE.asaasCriarChave = () => rpcEquipe("pc_asaas_criar_chave");
    BASE.metaToken = (token, teste) => rpcEquipe("pc_meta_token", { token: token === undefined ? null : token, teste: teste === undefined ? null : teste }).then(m => { geral = null; return m; });

    // pedidos, finalizações e eventos: a primeira leitura traz tudo; as seguintes, só o que mudou
    let mov;
    function zerarMovimento() { mov = { pedidos: new Map(), checkouts: new Map(), eventos: new Map(), desde: null, meta: null, lendo: null, lido: 0 }; }
    zerarMovimento();
    function lerMovimento() {
      if (mov.lendo) return mov.lendo;
      if (Date.now() - mov.lido < 1200) return Promise.resolve();
      const m = mov;
      return m.lendo = rpcEquipe("pc_movimento", { a_partir: m.desde }).then(r => {
        (r.pedidos || []).forEach(p => m.pedidos.set(p.id, p));
        (r.checkouts || []).forEach(c => m.checkouts.set(c.id, c));
        // os eventos vêm somados por hora, por tipo e por anúncio: "n" é quantos foram
        (r.eventos || []).forEach(e => m.eventos.set(e.h + "|" + e.ev + "|" + e.an, { t: new Date(e.t).getTime(), ev: e.ev, an: e.an, n: +e.n || 0, v: +e.v || 0 }));
        m.meta = r.meta || null; m.desde = new Date(new Date(r.agora).getTime() - 5000).toISOString(); m.lido = Date.now();
      }).finally(() => { m.lendo = null; });
    }
    const recentes = mapa => [...mapa.values()].sort((a, b) => a.quando < b.quando ? 1 : -1);
    BASE.pedidos = async () => { await lerMovimento(); return recentes(mov.pedidos); };
    BASE.checkouts = async () => { await lerMovimento(); return recentes(mov.checkouts); };
    BASE.eventos = async () => { await lerMovimento(); return [...mov.eventos.values()]; };
    BASE.metaEnvios = () => mov.meta;
    // pedido concluído: avisa o servidor do site, que manda o aviso para o celular do dono (sai uma vez só por pedido)
    const siteApi = () => window.PC_API || (location.protocol === "file:" ? "https://planetchocolate.vercel.app" : "");
    const avisarApi = corpo => {
      try { fetch(siteApi() + "/api/aviso", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), keepalive: true }).catch(() => {}); } catch (e) {}
    };
    const avisar = (acao, qual) => avisarApi({ acao, pedido: +qual });
    const avisarConcluido = qual => avisar("concluido", qual);
    avisarNovo = qual => avisar("novo", qual);
    BASE.mudarStatus = (qual, status) => rpcEquipe("pc_status", { pedido: +qual, novo: status }).then(() => { mov.lido = 0; if (status === "entregue") avisarConcluido(qual); });
    BASE.vendaManual = v => rpcEquipe("pc_venda_manual", { v }).then(r => { mov.lido = 0; return r; });
    BASE.baixa = (qual, m) => rpcEquipe("pc_baixa", { pedido: +qual, mudanca: m }).then(() => { mov.lido = 0; });
    // servidor do WhatsApp da loja (painel-whatsapp.js): entra com o mesmo login do painel
    BASE.tokenPainel = forcar => tokenValido(!!forcar);
    // página das operadoras (banco/operadoras.sql): sem data = tudo; com data = só o que mudou
    BASE.operacao = aPartir => rpcEquipe("pc_operacao", { a_partir: aPartir || null });
    BASE.pausar = (qual, pausar) => rpcEquipe("pc_pausar", { produto: String(qual), pausar: !!pausar });
    // produto travado (banco/produtos-travados.sql): some do site até destravar; o celular do dono recebe "Item Pausado"
    // e, ao destravar, "Item Despausado" (banco/item-despausado.sql; o banco também chama o servidor; sai uma vez só)
    BASE.travar = (qual, titulo, travar) => rpcEquipe("pc_travar", { qual: String(qual), titulo: String(titulo || ""), travar: !!travar })
      .then(lista => { avisarApi({ acao: travar ? "travado" : "destravado", produto: String(qual).trim() }); return Array.isArray(lista) ? lista : []; });
    // programa de impressão (banco/programa.sql): botão Imprimir pede a ele; o painel vê se ele está ligado
    BASE.pedirImpressao = qual => rpcEquipe("pc_pedir_impressao", { pedido: +qual });
    BASE.programaEstado = () => rpcEquipe("pc_programa_estado");
    // aplicativo da loja (Windows): avisa a cada 30 s que está ligado e imprimindo
    BASE.programaSinal = info => rpcEquipe("pc_programa_sinal", { info: info || {} });
    // motoboy pela Charlun (banco/entregas.sql): a configuração vem do banco; chamar e cancelar passam pelo servidor do site
    BASE.entregaConfig = mudanca => rpcEquipe("pc_entrega_config", { mudanca: mudanca || null });
    BASE.aceitarSozinho = qual => rpcEquipe("pc_aceitar_sozinho", { pedido: +qual });
    BASE.motoboy = async (acao, pedido, extra) => {
      const site = window.PC_API || (location.protocol === "file:" ? "https://planetchocolate.vercel.app" : "");
      const ir = async forcar => fetch(site + "/api/entrega", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await tokenValido(forcar) }, body: JSON.stringify(Object.assign({ acao, pedido: pedido == null ? null : +pedido }, extra || {})) });
      let r = await ir(false);
      if (r.status === 401) r = await ir(true);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const e = new Error(j.erro || "Não deu para falar com a Charlun (erro " + r.status + ")."); e.status = r.status; e.dados = j; throw e; }
      return j;
    };
    // aplicativo de vendas no celular do dono (banco/aplicativo-vendas.sql)
    BASE.vendasApp = () => rpcEquipe("pc_vendas_app");
    BASE.pushSalvar = (sub, aparelho) => rpcEquipe("pc_push_salvar", { sub, aparelho: aparelho || "" });
    BASE.pushApagar = endpoint => rpcEquipe("pc_push_apagar", { qual: endpoint });
    BASE.pushLista = () => rpcEquipe("pc_push_lista").then(l => l || []);
    BASE.avisoTeste = async () => {
      const ir = async forcar => fetch(siteApi() + "/api/aviso", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await tokenValido(forcar) }, body: JSON.stringify({ acao: "teste" }) });
      let r = await ir(false);
      if (r.status === 401) r = await ir(true);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || "Não deu para mandar o aviso (erro " + r.status + ").");
      return j;
    };
    BASE.conferirPix = () => rpcEquipe("pc_pix_conferir").then(n => { if (n) mov.lido = 0; return n || 0; });
    // no site, quem marca é o visitante (saiu / pediu); no painel, a equipe (já falei / tirar da lista)
    BASE.marcarCheckout = (id, mudanca) => (NO_PAINEL
      ? rpcEquipe("pc_checkout_marcar", { k: id, mudanca }).then(() => { mov.lido = 0; })
      : rpc("pc_checkout_marcar", { k: id, mudanca }, { keepalive: true }).catch(() => {}));

    // ---------- FOTOS: depois de reduzida, a foto sobe para o armazenamento do banco e o cardápio guarda só o endereço ----------
    const reduzir = BASE.foto;
    BASE.foto = async (arquivo, lado) => {
      const dados = await reduzir(arquivo, lado);
      try {
        const bolha = await (await fetch(dados)).blob(), nome = aleatorio() + (bolha.type === "image/webp" ? ".webp" : ".jpg");
        const r = await fetch(URL_B + "/storage/v1/object/pc-fotos/" + nome, { method: "POST", headers: { apikey: CHAVE_B, Authorization: "Bearer " + await tokenValido(), "Content-Type": bolha.type, "cache-control": "max-age=31536000" }, body: bolha });
        if (!r.ok) throw new Error("foto " + r.status);
        return URL_B + "/storage/v1/object/public/pc-fotos/" + nome;
      } catch (e) { return dados; }   // sem o armazenamento, a foto vai junto com o cardápio (funciona, só pesa mais)
    };

    // ---------- ACESSO AO PAINEL: e-mail e senha de verdade, e só entra quem a loja liberou ----------
    BASE.sessao = lerSessao;
    BASE.entrar = async (email, senha) => {
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Digite um e-mail válido.");
      if (!senha) throw new Error("Digite a senha.");
      let r;
      try { r = await pedir("/auth/v1/token?grant_type=password", { email, password: senha }); }
      catch (e) {
        if (e.status === 429) throw new Error("Muitas tentativas seguidas. Espere um minuto e tente de novo.");
        if (e.status >= 400 && e.status < 500) throw new Error(/confirm/i.test(e.message) ? "Este e-mail ainda não foi confirmado." : "E-mail ou senha incorretos.");
        throw new Error("Não deu para falar com o servidor. Confira a internet e tente de novo.");
      }
      guardarSessao(r); geral = null; zerarMovimento();
      // o painel do administrador só abre para o dono; a página das operadoras, para o dono e as operadoras
      try { await (NA_OPERACAO ? BASE.operacao(new Date().toISOString()) : lerGeral()); }
      catch (e) {
        localStorage.removeItem(K_SESSAO);
        throw new Error(e.status === 401 || e.status === 403 ? (NA_OPERACAO ? "Este e-mail não está liberado para os pedidos desta loja." : "Este e-mail não está liberado para o painel desta loja.") : "Entrou, mas não deu para abrir os dados. Tente de novo.");
      }
      return lerSessao();
    };
    BASE.sair = () => {
      const s = lerSessao(); localStorage.removeItem(K_SESSAO); geral = null; zerarMovimento();
      if (s) fetch(URL_B + "/auth/v1/logout", { method: "POST", headers: { apikey: CHAVE_B, Authorization: "Bearer " + s.access_token } }).catch(() => {});
    };
  }
})();
