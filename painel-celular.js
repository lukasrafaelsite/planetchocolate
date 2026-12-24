/* Painel do administrador — área "App celular": instalar o aplicativo de vendas no Android e no iPhone
   (planetchocolate.vercel.app/painel-vendas) e ver os celulares que recebem o aviso de pedido concluído.
   O aplicativo em si: painel-vendas.html / painel-vendas.js. Banco: banco/aplicativo-vendas.sql */
(function () {
  const P = window.PAINEL, U = P && P.u;
  if (!P || !U) return;
  const { $, esc, aviso, cab, faixaDemo, confirmar, brl, hm, dm, diaLocal } = U;
  const B = U.B || window.BASE;
  const SITE = window.PC_API || (location.protocol === "file:" ? "https://planetchocolate.vercel.app" : location.origin);
  const LINK = SITE + "/painel-vendas";
  const CELULAR = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const ICO_CEL = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2.6"/><path d="M10.5 18.5h3"/></svg>`;
  const ICO_COPIAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>`;
  const ICO_ZAP = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9.5 9.5c.3 1.6 1.5 3.6 3.6 4.6l1.2-1.1 1.8.8c-.2 1.2-1.1 1.9-2.3 1.7-3-.5-5.4-3-5.9-5.9-.2-1.2.5-2.1 1.7-2.3l.8 1.8z"/></svg>`;

  // total concluído hoje (para a prévia do aviso mostrar o número de verdade)
  function hojeConcluido() {
    const hoje = diaLocal(Date.now());
    return (P.E.pedidos || []).filter(p => p.status === "entregue" && diaLocal((p.horas && p.horas.entregue) || p.quando) === hoje).reduce((s, p) => s + (+p.total || 0), 0);
  }

  P.telas.celular = {
    rotulo: "App celular", icone: ICO_CEL,
    montar(el) {
      const dia = hojeConcluido();
      el.innerHTML = cab({ olho: "Aplicativo de vendas · Android e iPhone", titulo: "App no celular", texto: "Vendido hoje, total vendido, pedidos, média por pedido e itens mais saídos. E um aviso no celular quando o pedido chega e outro quando é concluído." })
        + `<div class="miolo">${faixaDemo()}
        <div class="cel-grade">
          <section class="cel-vitrine" aria-hidden="true">
            <div class="cel-fone">
              <div class="cel-fone-tela">
                <span class="cel-hora num">${hm(Date.now())}</span>
                <span class="cel-data">${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span>
                <div class="cel-noti"><img src="img/app-192.png" alt="" width="36" height="36"><div><small>Planet Vendas · agora</small><b>Novo Pedido Concluído</b><span>Valor R$ 57,70</span><span>Total do dia ${esc(brl(dia + 57.7))}</span></div></div>
                <div class="cel-noti atras"><img src="img/app-192.png" alt="" width="36" height="36"><div><small>Planet Vendas · 25 min</small><b>Novo Pedido! #48211</b><span>2x Espeto de Morango, 1x Fondue Tradicional</span><span>Valor R$ 57,70</span></div></div>
              </div>
            </div>
          </section>
          <section class="cel-passos">
            <span class="olho">Como instalar</span>
            <h2 class="h2">Em 4 toques no celular</h2>
            <ol class="cel-lista-passos">
              <li><b>Abra no celular: Android no Chrome, iPhone no Safari</b>
                <div class="cel-link"><code>${esc(LINK.replace(/^https?:\/\//, ""))}</code><button type="button" class="bt linha mini" data-cel-copiar>${ICO_COPIAR}Copiar</button></div>
                <div class="cel-botoes">${CELULAR ? `<a class="bt cara" href="${esc(LINK)}">Abrir o aplicativo</a>` : ""}<a class="bt zap mini" href="https://wa.me/?text=${encodeURIComponent("Aplicativo de vendas da Planet Chocolate: " + LINK)}" target="_blank" rel="noopener">${ICO_ZAP}Mandar o link pelo WhatsApp</a></div>
                <span>No iPhone, se o link abrir dentro do WhatsApp, toque no ícone de abrir no Safari.</span></li>
              <li><b>Instale</b><span><b>Android:</b> toque em “Instalar”, no alto do aplicativo (ou menu <b>⋮</b> do Chrome → <b>Instalar aplicativo</b>).<br><b>iPhone:</b> toque em <b>Compartilhar</b> (o quadrado com a seta, embaixo) → <b>Adicionar à Tela de Início</b> → Adicionar.<br>O ícone <b>Planet Vendas</b> fica na tela do celular. Abra sempre por ele.</span></li>
              <li><b>Entre com o mesmo e-mail e senha deste painel</b><span>Só o dono entra. As operadoras não veem os números. No iPhone, entre pelo ícone (o aplicativo instalado tem o próprio login).</span></li>
              <li><b>Toque em “Ligar avisos neste celular”</b><span>Permita as notificações. Chega um aviso quando o pedido entra (produtos e valor) e outro quando é concluído (valor e total do dia), mesmo com o aplicativo fechado. No iPhone precisa do iOS 16.4 ou mais novo.</span></li>
            </ol>
          </section>
        </div>
        <section class="cel-aparelhos" id="cel-aparelhos"><p class="nota">Carregando os celulares…</p></section>
      </div>`;
      el.onclick = async e => {
        const t = e.target;
        if (t.closest("[data-cel-copiar]")) {
          try { await navigator.clipboard.writeText(LINK); } catch (x) { const a = document.createElement("textarea"); a.value = LINK; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); } catch (y) {} a.remove(); }
          return aviso("Link copiado");
        }
        const teste = t.closest("[data-cel-teste]");
        if (teste) {
          teste.disabled = true;
          try { const r = await B.avisoTeste(); aviso(r.enviados ? `${r.avisos > 1 ? "Avisos de teste (pedido novo e concluído) enviados" : "Aviso de teste enviado"} para ${r.enviados} ${r.enviados === 1 ? "celular" : "celulares"}` : "Nenhum celular com aviso ligado ainda"); this.aparelhos(el); }
          catch (x) { aviso(x.message); }
          finally { teste.disabled = false; }
          return;
        }
        const tirar = t.closest("[data-cel-tirar]");
        if (tirar) {
          if (!await confirmar({ titulo: "Parar os avisos neste celular?", texto: `${tirar.dataset.nome || "Este celular"} deixa de receber os avisos de pedido novo e concluído. Para voltar, é só tocar em “Ligar avisos” no aplicativo.`, sim: "Parar os avisos", perigo: true })) return;
          try { await B.pushApagar(tirar.dataset.celTirar); aviso("Avisos parados nesse celular"); this.aparelhos(el); }
          catch (x) { aviso("Não deu: " + x.message); }
        }
      };
      this.aparelhos(el);
    },
    async aparelhos(el) {
      const alvo = $("#cel-aparelhos", el); if (!alvo) return;
      const topo = n => `<div class="cel-ap-cab"><div><span class="olho">Aviso de pedido novo e concluído</span><h2 class="h2">Celulares que recebem</h2></div><span class="cel-ap-n num">${n}</span></div>`;
      if (B.modo !== "banco") { alvo.innerHTML = topo(0) + `<p class="nota">Com o banco de dados ligado, cada celular que ligar os avisos aparece aqui.</p>`; return; }
      let l;
      try { l = await B.pushLista(); }
      catch (x) { alvo.innerHTML = topo("–") + `<p class="nota">${/pc_push_lista|function|404/i.test(x.message + (x.status || "")) ? "Falta rodar o <b>banco/aplicativo-vendas.sql</b> no Supabase." : "Não deu para ler agora: " + esc(x.message)}</p>`; return; }
      if (!$("#cel-aparelhos", el)) return;
      alvo.innerHTML = topo(l.length) + (l.length
        ? `<ul class="cel-ap-lista">${l.map(a => `<li><span class="cel-ap-ico">${ICO_CEL}</span><div><b>${esc(a.aparelho || "Celular")}</b><small>Ligado em ${esc(dm(a.criado))}${a.usado ? ` · último aviso ${esc(dm(a.usado))} às ${esc(hm(a.usado))}` : ""}</small></div><button type="button" class="bt perigo mini" data-cel-tirar="${esc(a.endpoint)}" data-nome="${esc(a.aparelho || "")}">Parar</button></li>`).join("")}</ul>
           <button type="button" class="bt cara" data-cel-teste>Testar os avisos</button>`
        : `<p class="nota">Nenhum celular ainda. Depois de instalar, toque em “Ligar avisos neste celular” no aplicativo.</p>`);
    },
  };
})();
