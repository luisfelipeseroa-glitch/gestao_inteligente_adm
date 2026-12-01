/* Armários dos colaboradores — banco: supabase/armarios.sql (todas as regras e travas ficam lá).
   O QR code de cada armário abre  .../#/armarios/NUMERO  pela câmera do próprio celular. */
(function () {
  'use strict';
  const U = window.UPA, esc = U.esc;
  const BASE = new URL('./', location.href).href;
  const NOMES = { free: 'Livre', busy: 'Em uso', late: 'Atrasado', open: 'Pode abrir', lock: 'Trancado sem registro', maint: 'Manutenção' };
  const H = 3600000;

  let E = null;          // estado vindo do banco (arm_estado)
  let host = null;
  let aba = 'meu';

  const rpc = (nome, p) => U.db(window.sb.rpc(nome, p));
  const quando = v => U.fmtDH(v);
  const mais = (v, h) => new Date(new Date(v).getTime() + h * H);
  const gestor = () => !!(E && E.eu.gestor);
  const teste = () => !E.config.ja_liberado;
  const arm = n => E.mapa.find(a => a.n === +n);
  const ori = id => E.orientacoes.find(o => o.id === +id);
  const guarda = id => E.guardas.find(g => g.id === +id);
  const link = resto => BASE + '#/armarios/' + resto;

  const CSS = `<style>
    .arm-card{background:#fff;border:1px solid var(--gray-200);border-radius:10px;padding:12px 14px;margin-bottom:10px;font-size:13px;line-height:1.5}
    .arm-card h4{margin:0 0 4px;font-size:15px}.arm-card .bts{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
    .arm-card.alerta{background:#FEF2F2;border-color:#FCA5A5}.arm-card.aviso{background:#FFFBEB;border-color:#FDE68A}
    .arm-sec{margin:18px 0 8px;font-size:14px;font-weight:800;color:var(--gray-800)}
    .arm-grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(46px,1fr));gap:5px}
    .arm-n{border:1px solid #0002;border-radius:7px;padding:9px 0;font-weight:800;font-size:13px;cursor:pointer;color:#111}
    .arm-free{background:#D1FAE5}.arm-busy{background:#DBEAFE}.arm-late{background:#FDE68A}.arm-open{background:#FCA5A5}.arm-lock{background:#E9D5FF}.arm-maint{background:#D1D5DB}
    .arm-n.minha{outline:3px solid #0B3A8C;outline-offset:-3px}
    .arm-leg{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;font-size:11px}.arm-leg span{padding:2px 8px;border-radius:6px}
    .arm-num{display:flex;gap:8px}.arm-num input{flex:1;min-width:0}
    #mod-body .arm-card input:not([type=checkbox]){padding:9px 10px;border:1.5px solid var(--gray-200);border-radius:6px;font-size:14px}#arm-mat{width:100%}
    .upa-modal-corpo .arm-ck{display:flex;gap:8px;align-items:flex-start;margin:10px 0;font-size:13px}.upa-modal-corpo .arm-ck input{width:auto;margin-top:3px}
    .arm-canvas{width:100%;height:150px;border:1.5px dashed var(--gray-400);border-radius:8px;background:#fff}
    .arm-qr{display:block;margin:6px auto;width:200px;height:200px;image-rendering:pixelated}
    .arm-foto{max-width:100%;border-radius:8px;margin:6px 0}
    .arm-kpi{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}.arm-kpi div{background:#fff;border:1px solid var(--gray-200);border-radius:10px;padding:10px;font-size:12px}.arm-kpi b{display:block;font-size:22px}
  </style>`;

  /* ---------- utilidades ---------- */
  function qrImg(texto, tam) {
    const q = window.qrcode(0, 'M'); q.addData(texto); q.make();
    return q.createDataURL(tam || 5, 8);
  }

  async function reduzir(arquivo) {
    const url = URL.createObjectURL(arquivo);
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Não foi possível ler a foto.')); i.src = url; });
      const f = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * f); c.height = Math.round(img.height * f);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.75));
      if (!blob) throw new Error('Não foi possível preparar a foto.');
      return blob;
    } finally { URL.revokeObjectURL(url); }
  }

  /* Envia a foto escolhida no campo; devolve o caminho (ou null se vazio). */
  async function enviarFoto(el, seletor, obrigatoria) {
    const arquivo = el.querySelector(seletor).files[0];
    if (!arquivo) { if (obrigatoria) throw new Error('A foto é obrigatória.'); return null; }
    const blob = await reduzir(arquivo);
    const nome = Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
    return U.enviarArquivo('armarios', E.eu.uid + '/' + nome, blob);
  }
  const campoFoto = (id, rotulo, camera) => `<label class="fl">${rotulo}</label><input type="file" id="${id}" accept="image/*" capture="${camera || 'environment'}">`;
  const marcado = (el, id) => el.querySelector(id).checked;
  const valor = (el, id) => el.querySelector(id).value.trim();

  async function atualizar() {
    E = await rpc('arm_estado');
    banner();
    if (host && host.isConnected) desenhar();
  }

  /* Janela com um formulário; se a ação der erro, a janela continua aberta. */
  function formulario(titulo, corpo, rotulo, acao, extras) {
    return U.modal({
      titulo, corpo, largura: 480,
      botoes: [{ rotulo: 'Cancelar' }, ...(extras || []),
        { rotulo, classe: 'btn-primary', acao: async el => { const r = await acao(el); if (r === false) return false; U.toast('Registrado.'); await atualizar(); } }],
    });
  }
  async function direto(nome, p, pergunta) {
    if (pergunta && !(await U.confirmar(pergunta))) return;
    await rpc(nome, p); U.toast('Registrado.'); await atualizar();
  }

  /* ---------- aviso na tela inicial ---------- */
  function pendenciasGestor() {
    return E.orientacoes.filter(o => o.status === 'pendente').length +
      E.mapa.filter(a => a.e === 'open' || a.e === 'lock').length;
  }
  function banner() {
    const home = document.getElementById('home-view'); if (!home || !E) return;
    let b = document.getElementById('arm-banner');
    const linhas = [];
    const m = E.minha;
    if (m && new Date(m.prazo) < new Date(E.agora)) linhas.push(`Seu armário ${m.armario} está com o prazo vencido desde ${quando(m.prazo)}.`);
    if (E.orientacoes.some(o => o.matricula === E.eu.matricula && o.status === 'confirmada' && !o.assinada_em)) linhas.push('Você tem uma orientação de conduta aguardando assinatura.');
    if (E.guardas.some(g => g.matricula === E.eu.matricula && !g.devolvido_em)) linhas.push('Há pertences seus guardados na Coordenação ADM.');
    if (E.mapa.some(a => a.meu_trancado)) linhas.push('Um armário que você usou consta trancado. Retire seu cadeado.');
    if (gestor() && pendenciasGestor()) linhas.push(`Armários: ${pendenciasGestor()} pendência(s) para a coordenação.`);
    if (!linhas.length) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'arm-banner'; home.prepend(b); }
    b.style.cssText = 'margin:10px;padding:12px 14px;border:1px solid #FCA5A5;background:#FEF2F2;border-radius:10px;font-size:13px;cursor:pointer;color:#7F1D1D';
    b.innerHTML = '<i class="fas fa-lock" style="margin-right:6px"></i>' + linhas.map(esc).join('<br>');
    b.onclick = () => U.go('armarios');
  }

  /* ---------- telas ---------- */
  const cartao = (html, botoes, classe) => `<div class="arm-card ${classe || ''}">${html}${botoes ? `<div class="bts">${botoes}</div>` : ''}</div>`;
  const bt = (a, id, rotulo, classe) => `<button type="button" class="btn ${classe || 'btn-ghost'}" data-a="${a}" data-id="${esc(id)}">${rotulo}</button>`;
  const secao = (titulo, itens, vazio) => itens.length ? `<div class="arm-sec">${titulo} (${itens.length})</div>${itens.join('')}` : (vazio ? `<div class="arm-sec">${titulo}</div><div class="vazio">${vazio}</div>` : '');

  function situacao(o) {
    if (o.status === 'abonada') return ['Abonada', 'verde'];
    if (o.assinada_em) return [o.recusa ? 'Recusa registrada' : 'Assinada', o.recusa ? 'vermelho' : 'verde'];
    return o.status === 'confirmada' ? ['Aguardando assinatura', 'amarelo'] : ['Em análise pela coordenação', 'azul'];
  }
  function cartaoOri(o, comoGestor) {
    const s = situacao(o), aberta = !o.assinada_em && o.status !== 'abonada';
    let b = bt('doc-ori', o.id, 'Ver / imprimir');
    if (!comoGestor && aberta) b += bt('justificar', o.id, 'Justificar');
    if (!comoGestor && o.status === 'confirmada' && !o.assinada_em) b += bt('assinar', o.id, 'Assinar', 'btn-primary');
    if (comoGestor && o.status === 'pendente') b += bt('confirmar', o.id, 'Confirmar', 'btn-primary') + bt('abonar', o.id, 'Abonar');
    if (comoGestor && o.status === 'confirmada' && !o.assinada_em) b += bt('qr-ori', o.id, 'QR para assinar') + bt('recusa', o.id, 'Registrar recusa');
    if (o.foto) b += bt('foto', o.foto, 'Ver foto');
    return cartao(`<h4>${esc(o.numero)} <span class="tag ${s[1]}">${s[0]}</span></h4>${comoGestor ? `<b>${esc(o.nome)}</b> · mat. ${esc(o.matricula)}<br>` : ''}Armário ${o.armario} · prazo ${quando(o.prazo)} · ${o.ordem}ª orientação
      ${o.justificativa ? `<br><small>Justificativa: ${esc(o.justificativa)}</small>` : ''}`, b);
  }
  function cartaoGuarda(g, comoGestor) {
    let b = bt('doc-tag', g.id, 'Ver / imprimir');
    if (comoGestor) {
      b += bt('foto', g.foto_antes, 'Foto antes') + bt('foto', g.foto_depois, 'Foto depois');
      if (!g.devolvido_em) b += bt('devolver', g.id, 'Registrar devolução', 'btn-primary');
    }
    return cartao(`<h4>${esc(g.numero)} <span class="tag ${g.devolvido_em ? 'verde' : 'amarelo'}">${g.devolvido_em ? 'Devolvido' : 'Guardado'}</span></h4><b>${esc(g.nome)}</b> · armário ${g.armario} · lacre ${esc(g.lacre)}<br>Aberto em ${quando(g.aberto_em)}<br><small>${esc(g.itens)}</small>
      ${!comoGestor && !g.devolvido_em ? '<br>Retire na Coordenação ADM, levando um documento.' : ''}`, b);
  }

  function telaMeu() {
    const m = E.minha, partes = [];
    if (E.ferias_em) partes.push(cartao(`Férias ou afastamento na escala a partir de <b>${U.fmtData(E.ferias_em)}</b>. Esvazie o armário e leve o cadeado antes.`, '', 'aviso'));
    E.mapa.filter(a => a.meu_trancado).forEach(a => partes.push(cartao(`O armário <b>${a.n}</b>, que você usou, consta <b>trancado</b>. Retire seu cadeado e avise a coordenação.`, '', 'alerta')));
    if (m) {
      const atrasado = new Date(m.prazo) < new Date(E.agora);
      partes.push(cartao(`<h4>Seu armário: ${m.armario} <span class="tag ${atrasado ? 'vermelho' : 'verde'}">${atrasado ? 'Atrasado' : 'No prazo'}</span></h4>
        Liberar até <b>${quando(m.prazo)}</b><br><small>${m.ext_status === 'aceito' ? 'Prazo estendido a seu pedido.' : m.ext_status === 'recusado' ? 'Pedido de mais tempo recusado pela coordenação.' : m.prazo_origem === 'escala' ? 'Calculado pela sua escala (fim do plantão + ' + E.config.tolerancia_h + 'h).' : 'Sem plantão na escala: regra padrão do turno.'}</small>
        ${atrasado ? `<br>A partir de ${quando(mais(m.prazo, E.config.abrir_apos_h))} o cadeado pode ser cortado e os bens guardados.` : ''}`,
        bt('liberar', m.armario, 'Liberar armário', 'btn-primary') + (!atrasado && !m.ext_status ? bt('estender', m.armario, 'Pedir mais tempo') : ''), atrasado ? 'alerta' : ''));
    } else {
      partes.push(cartao(`<h4>Usar um armário</h4>Aponte a câmera do celular para o QR code do armário, ou digite o número:
        <div class="arm-num" style="margin-top:8px"><input type="number" inputmode="numeric" id="arm-numero" min="1" max="${E.config.total}" placeholder="Número do armário"><button type="button" class="btn btn-primary" data-a="numero" data-id="">Continuar</button></div>
        <small>Se usar agora, o prazo será ${quando(E.prazo_previsto)}.</small>`));
    }
    const minhasO = E.orientacoes.filter(o => o.matricula === E.eu.matricula), minhasG = E.guardas.filter(g => g.matricula === E.eu.matricula);
    partes.push(secao('Minhas orientações', minhasO.map(o => cartaoOri(o))));
    partes.push(secao('Meus bens guardados', minhasG.map(g => cartaoGuarda(g))));
    return partes.join('');
  }

  function telaPendencias() {
    const O = E.orientacoes, M = E.mapa;
    const html = [
      secao('Orientações para analisar', O.filter(o => o.status === 'pendente').map(o => cartaoOri(o, true))),
      secao('Armários que podem ser abertos', M.filter(a => a.e === 'open').map(a => cartao(`<h4>Armário ${a.n}</h4>${a.quem ? esc(a.quem) + ' · prazo ' + quando(a.prazo) : 'Cadeado sem registro' + (a.ultimo ? ' · último usuário: ' + esc(a.ultimo) : '')}`, bt('abrir', a.n, 'Abrir e guardar', 'btn-primary') + (!a.quem ? bt('destrancado', a.n, 'Já está destrancado') : ''), 'alerta'))),
      secao('Atrasados', M.filter(a => a.e === 'late').map(a => cartao(`<b>Armário ${a.n}</b> · ${esc(a.quem)}<br>Prazo ${quando(a.prazo)} · pode abrir a partir de ${quando(mais(a.prazo, E.config.abrir_apos_h))}`, '', 'aviso'))),
      secao('Trancados sem registro', M.filter(a => a.e === 'lock').map(a => cartao(`<b>Armário ${a.n}</b>${a.ultimo ? ' · último usuário: ' + esc(a.ultimo) : ''}<br>${a.aviso ? 'Aviso afixado. Pode abrir a partir de ' + quando(mais(a.aviso, E.config.aviso_h)) : 'Afixe um aviso no armário e registre aqui.'}`, (a.aviso ? '' : bt('aviso', a.n, 'Registrar aviso afixado', 'btn-primary')) + bt('destrancado', a.n, 'Já está destrancado')))),
      secao('Aguardando assinatura', O.filter(o => o.status === 'confirmada' && !o.assinada_em).map(o => cartaoOri(o, true))),
      secao('Bens guardados aguardando devolução', E.guardas.filter(g => !g.devolvido_em).map(g => cartaoGuarda(g, true))),
      secao('Prazos estendidos', E.extensoes.map(x => cartao(`<b>${esc(x.nome)}</b> · armário ${x.armario} · +${x.ext_horas}h<br>${quando(x.ext_prazo_anterior)} → ${quando(x.prazo)}<br><small>${esc(x.ext_motivo)}</small>`, bt('recusar-ext', x.id, 'Recusar')))),
    ].join('');
    return html || '<div class="vazio">Nenhuma pendência.</div>';
  }

  const legenda = () => `<div class="arm-leg">${Object.keys(NOMES).map(k => `<span class="arm-${k}">${NOMES[k]}: ${E.mapa.filter(a => a.e === k).length}</span>`).join('')}</div>`;
  const telaMapa = () => legenda() + `<div class="arm-grade">${E.mapa.map(a => `<button type="button" class="arm-n arm-${a.e}${a.minha ? ' minha' : ''}" data-a="detalhe" data-id="${a.n}" title="${NOMES[a.e]}">${a.n}</button>`).join('')}</div>`;

  function telaDocs() {
    return cartao(`<h4>Conferir autenticidade</h4>Digite o código impresso no documento:<div class="arm-num" style="margin-top:8px"><input id="arm-codigo" maxlength="10" autocapitalize="characters" placeholder="Código"><button type="button" class="btn btn-primary" data-a="conferir" data-id="">Conferir</button></div>`) +
      secao('Orientações de conduta', E.orientacoes.map(o => cartaoOri(o, true)), 'Nenhuma orientação.') +
      secao('Termos de abertura e guarda', E.guardas.map(g => cartaoGuarda(g, true)), 'Nenhum termo.');
  }

  function telaPainel() {
    const n = k => E.mapa.filter(a => a.e === k).length;
    const uteis = E.mapa.length - n('maint'), ocup = uteis - n('free');
    const por = {};
    E.orientacoes.filter(o => o.status !== 'abonada').forEach(o => { (por[o.matricula] = por[o.matricula] || { nome: o.nome, mat: o.matricula, n: 0 }).n++; });
    const lista = Object.values(por).sort((a, b) => b.n - a.n);
    return `<div class="arm-kpi"><div><b>${uteis ? Math.round(ocup / uteis * 100) : 0}%</b>ocupação agora (${ocup} de ${uteis})</div><div><b>${E.pico}</b>pico de uso registrado</div><div><b>${n('late') + n('open')}</b>atrasados ou para abrir</div><div><b>${n('maint')}</b>em manutenção</div></div>
      <div class="arm-sec">Atrasos por colaborador</div>${U.tabela([{ t: 'Colaborador', f: r => `${esc(r.nome)}<br><small>mat. ${esc(r.mat)}</small>` }, { t: 'Atrasos', f: r => r.n + (r.n >= 2 ? ' <span class="tag vermelho">reincidente</span>' : '') }], lista, 'Nenhum atraso.')}`;
  }

  function telaQR() {
    return cartao(`<h4>Etiquetas dos armários</h4>Cada etiqueta tem o número e o QR code. Saem 12 por folha A4.
      <div class="arm-num" style="margin-top:8px"><input type="number" id="arm-de" value="1" min="1" max="${E.config.total}" aria-label="Do armário"><input type="number" id="arm-ate" value="${E.config.total}" min="1" max="${E.config.total}" aria-label="Até o armário"></div>`, bt('etiquetas', '', 'Imprimir etiquetas', 'btn-primary'));
  }

  function telaAcessos() {
    const lib = E.config.liberado;
    return cartao(`<h4>Quem vê o módulo <span class="tag ${lib ? 'verde' : 'amarelo'}">${lib ? 'Liberado para todos' : 'Em teste: só a lista abaixo'}</span></h4>`, bt('liberar-geral', lib ? '0' : '1', lib ? 'Voltar para somente a lista' : 'Liberar para todos', lib ? '' : 'btn-primary')) +
      cartao(`<h4>Adicionar ou alterar</h4><div class="arm-num"><input id="arm-mat" placeholder="Matrícula"></div><label style="display:flex;gap:8px;margin-top:8px"><input type="checkbox" id="arm-gestor" style="width:auto"> Gestor (vê tudo, abre armários, decide orientações)</label>`, bt('acesso-add', '', 'Salvar acesso', 'btn-primary')) +
      U.tabela([{ t: 'Matrícula', f: a => esc(a.matricula) }, { t: 'Perfil', f: a => a.gestor ? 'Gestor' : 'Colaborador' }, { t: '', f: a => a.matricula === E.eu.matricula ? '' : bt('acesso-del', a.matricula, 'Remover') }], E.acessos) +
      (teste() ? cartao('<h4>Fase de teste</h4>Apaga ocupações, orientações e termos criados nos testes e zera a numeração. Deixa de existir depois da primeira liberação para todos.', bt('limpar', '', 'Apagar registros de teste', 'btn-danger'), 'aviso') : '');
  }

  function desenhar() {
    const abas = [['meu', 'Meu armário']];
    if (gestor()) abas.push(['pend', 'Pendências' + (pendenciasGestor() ? ` (${pendenciasGestor()})` : '')], ['mapa', 'Mapa'], ['docs', 'Documentos'], ['painel', 'Painel'], ['qr', 'QR codes']);
    if (E.eu.dono) abas.push(['acessos', 'Acessos']);
    if (!abas.some(a => a[0] === aba)) aba = 'meu';
    const telas = { meu: telaMeu, pend: telaPendencias, mapa: telaMapa, docs: telaDocs, painel: telaPainel, qr: telaQR, acessos: telaAcessos };
    host.innerHTML = CSS + (teste() ? '<div class="somente-leitura"><i class="fas fa-flask"></i> Módulo em fase de teste. Norma em minuta, aguardando validação.</div>' : '') +
      `<div class="barra">${abas.length > 1 ? '' : '<span class="espaco"></span>'}<button type="button" class="btn btn-ghost" data-a="recarregar" data-id=""><i class="fas fa-rotate"></i> Atualizar</button></div>` +
      (abas.length > 1 ? `<div class="abas">${abas.map(a => `<button type="button" class="aba${a[0] === aba ? ' ativa' : ''}" data-a="aba" data-id="${a[0]}">${a[1]}</button>`).join('')}</div>` : '') +
      telas[aba]();
  }

  /* ---------- ações do colaborador ---------- */
  function abrirArmario(n) {
    const a = arm(n);
    if (!a) { U.toast('Armário inexistente.', 'erro'); return; }
    if (a.minha) { liberar(); return; }
    if (a.meu_trancado) { U.modal({ titulo: 'Armário ' + a.n, corpo: '<p>Consta trancado e você foi o último a usar. Retire seu cadeado e avise a coordenação.</p>', botoes: [{ rotulo: 'Fechar' }] }); return; }
    const trancado = { rotulo: 'Está trancado', acao: async () => { await rpc('arm_trancado', { p_armario: a.n }); U.toast('Informado à coordenação.'); await atualizar(); } };
    if (a.e !== 'free') {
      U.modal({ titulo: 'Armário ' + a.n, corpo: `<p>${a.e === 'maint' ? 'Em manutenção.' : a.e === 'lock' ? 'Consta trancado sem registro. A coordenação foi avisada.' : 'Em uso por outro colega.'}</p>`, botoes: [{ rotulo: 'Fechar' }] });
      return;
    }
    if (E.minha) {
      U.modal({ titulo: `Armário ${a.n} — livre`, corpo: `<p>Você já usa o armário ${E.minha.armario}. Libere-o antes de usar outro.</p>`, botoes: [{ rotulo: 'Fechar' }, trancado] });
      return;
    }
    formulario(`Armário ${a.n} — livre`, `<p><b>${esc(E.eu.nome)}</b><br>Liberar até <b>${quando(E.prazo_previsto)}</b></p>
      <label class="arm-ck"><input type="checkbox" id="m-aceite"> <span>Li a norma (minuta): vou retirar meus pertences e meu cadeado até o prazo. Passadas ${E.config.abrir_apos_h}h do vencimento, o cadeado poderá ser cortado na presença de 2 testemunhas e meus bens guardados. Não guardarei EPI nem roupa contaminada.</span></label>`,
      'Ocupar armário', async el => {
        if (!marcado(el, '#m-aceite')) throw new Error('É preciso dar o aceite.');
        await rpc('arm_ocupar', { p_armario: a.n, p_aceite: true });
      }, [trancado]);
  }

  function liberar() {
    formulario('Liberar armário ' + E.minha.armario, `<label class="arm-ck"><input type="checkbox" id="m-ok"> <span>Retirei todos os pertences e o meu cadeado.</span></label>${campoFoto('m-foto', 'Foto do armário vazio e aberto *')}`,
      'Liberar', async el => {
        if (!marcado(el, '#m-ok')) throw new Error('Confirme que retirou pertences e cadeado.');
        await rpc('arm_liberar', { p_foto: await enviarFoto(el, '#m-foto', true) });
      });
  }
  function estender() {
    formulario('Pedir mais tempo', `<p>Vale uma vez por ocupação, antes do vencimento. A coordenação pode recusar.</p><label class="fl">Quanto tempo</label><select id="m-h"><option value="12">+12 horas</option><option value="24">+24 horas</option></select><label class="fl">Motivo *</label><input id="m-mot" maxlength="300" placeholder="Ex.: dobra de plantão">`,
      'Pedir prazo', el => rpc('arm_estender', { p_horas: +valor(el, '#m-h'), p_motivo: valor(el, '#m-mot') }));
  }
  function justificar(o) {
    formulario('Justificar ' + o.numero, `<label class="fl">O que aconteceu *</label><textarea id="m-t" rows="4" maxlength="1000">${esc(o.justificativa || '')}</textarea>`,
      'Enviar', el => rpc('arm_justificar', { p_ori: o.id, p_texto: valor(el, '#m-t') }));
  }
  function comAssinatura(modal) {
    const c = modal.el.querySelector('canvas'), pad = U.assinatura(c);
    modal.el.querySelector('[data-limpar]').onclick = () => pad.limpar();
    return pad;
  }
  const campoAssinatura = rotulo => `<label class="fl">${rotulo}</label><canvas class="arm-canvas" width="440" height="150"></canvas><button type="button" class="btn btn-ghost" data-limpar>Limpar assinatura</button>`;

  function assinar(o) {
    let pad;
    const m = formulario('Assinar ' + o.numero, `<p>Leia o documento antes (botão "Ver / imprimir"). Você pode registrar sua observação em "Justificar" antes de assinar.</p>
      <label class="fl">Sua senha do GIUS *</label><input type="password" id="m-senha" autocomplete="current-password">
      ${campoAssinatura('Assinatura *')}${campoFoto('m-foto', 'Foto sua (opcional)', 'user')}`, 'Assinar', async el => {
        if (pad.vazio()) throw new Error('Assine no quadro.');
        const senha = el.querySelector('#m-senha').value;
        if (!senha) throw new Error('Informe a sua senha.');
        const r = await window.sb.auth.signInWithPassword({ email: U._emailDe(E.eu.matricula), password: senha });
        if (r.error) throw new Error('Senha incorreta.');
        await rpc('arm_assinar', { p_ori: o.id, p_assinatura: pad.dataUrl(), p_foto: await enviarFoto(el, '#m-foto', false) });
      });
    pad = comAssinatura(m);
  }

  /* ---------- ações da coordenação ---------- */
  const campoTestemunhas = '<label class="fl">Testemunha 1 (nome completo) *</label><input id="m-t1" maxlength="100"><label class="fl">Testemunha 2 (nome completo) *</label><input id="m-t2" maxlength="100">';

  function abrirGuardar(n) {
    const a = arm(n);
    formulario('Abrir armário ' + a.n, `<p>${a.quem ? 'Titular: <b>' + esc(a.quem) + '</b>' : 'Titular não identificado (cadeado sem registro).'}</p>${campoTestemunhas}
      <label class="fl">Número do lacre *</label><input id="m-lacre" maxlength="40"><label class="fl">Volumes e itens visíveis *</label><textarea id="m-itens" rows="3" maxlength="1000"></textarea>
      ${campoFoto('m-antes', 'Foto antes da retirada *')}${campoFoto('m-depois', 'Foto do volume lacrado *')}
      <label class="arm-ck"><input type="checkbox" id="m-ok"> <span>Bolsas, carteiras e nécessaires não foram abertas.</span></label>`, 'Registrar abertura', async el => {
        const p = { p_armario: a.n, p_t1: valor(el, '#m-t1'), p_t2: valor(el, '#m-t2'), p_lacre: valor(el, '#m-lacre'), p_itens: valor(el, '#m-itens') };
        if (p.p_t1.length < 3 || p.p_t2.length < 3 || !p.p_lacre || !p.p_itens) throw new Error('Preencha testemunhas, lacre e itens.');
        if (!marcado(el, '#m-ok')) throw new Error('Confirme que os volumes não foram abertos.');
        p.p_antes = await enviarFoto(el, '#m-antes', true); p.p_depois = await enviarFoto(el, '#m-depois', true);
        await rpc('arm_abrir', p);
      });
  }
  function devolver(g) {
    let pad;
    const m = formulario('Devolução — ' + g.numero, `<p>Lacre <b>${esc(g.lacre)}</b> · ${esc(g.nome)}</p>
      ${g.matricula ? '' : '<label class="fl">Nome de quem retira *</label><input id="m-quem" maxlength="100">'}
      <label class="arm-ck"><input type="checkbox" id="m-ok"> <span>Documento conferido e lacre íntegro.</span></label>${campoAssinatura('Assinatura de quem recebe *')}${campoFoto('m-foto', 'Foto da entrega (opcional)')}`, 'Registrar devolução', async el => {
        if (!marcado(el, '#m-ok')) throw new Error('Confirme documento e lacre.');
        if (pad.vazio()) throw new Error('Falta a assinatura.');
        await rpc('arm_devolver', { p_guarda: g.id, p_assinatura: pad.dataUrl(), p_recebedor: g.matricula ? '' : valor(el, '#m-quem'), p_foto: await enviarFoto(el, '#m-foto', false) });
      });
    pad = comAssinatura(m);
  }
  function recusa(o) {
    formulario('Recusa de assinatura — ' + o.numero, `<p>${esc(o.nome)} recusou-se a assinar na presença de:</p>${campoTestemunhas}`, 'Registrar recusa',
      el => rpc('arm_recusa', { p_ori: o.id, p_t1: valor(el, '#m-t1'), p_t2: valor(el, '#m-t2') }));
  }
  function qrAssinar(o) {
    const u = link('assinar/' + o.id);
    U.modal({ titulo: 'Assinar ' + o.numero, largura: 380, corpo: `<p style="text-align:center">${esc(o.nome)} aponta a câmera do próprio celular, entra com a matrícula e a senha e assina.</p><img class="arm-qr" alt="QR code para assinar" src="${qrImg(u)}">`, botoes: [{ rotulo: 'Fechar', acao: async () => { await atualizar(); } }] });
  }
  async function verFoto(caminho) {
    const url = await U.urlAssinada('armarios', caminho, 300);
    U.modal({ titulo: 'Foto', corpo: `<img class="arm-foto" alt="Foto registrada" src="${esc(url)}">`, botoes: [{ rotulo: 'Fechar' }] });
  }
  async function conferir(codigo) {
    if (!codigo) { U.toast('Digite o código.', 'erro'); return; }
    const r = await rpc('arm_conferir', { p_codigo: codigo });
    U.modal({ titulo: 'Conferência', corpo: r ? `<p><span class="tag verde">Documento encontrado</span></p><p><b>${esc(r.numero)}</b><br>${esc(r.tipo)} · ${esc(r.nome)}<br>${quando(r.em)}</p>` : '<p><span class="tag vermelho">Código não encontrado</span></p>', botoes: [{ rotulo: 'Fechar' }] });
  }

  function detalhe(n) {
    const a = arm(n), botoes = [{ rotulo: 'Fechar' }];
    const acao = (rotulo, nome, p) => ({ rotulo, acao: async () => { await rpc(nome, p); U.toast('Registrado.'); await atualizar(); } });
    if (a.e === 'free') botoes.push({ rotulo: 'Pôr em manutenção', acao: async () => { const t = await U.pedirMotivo('Manutenção do armário ' + a.n, 'Descreva o defeito.'); if (!t) return false; await direto('arm_manutencao', { p_armario: a.n, p_texto: t }); } });
    if (a.e === 'maint') botoes.push(acao('Liberar da manutenção', 'arm_manutencao', { p_armario: a.n, p_texto: '' }));
    if (a.e === 'open') botoes.push({ rotulo: 'Abrir e guardar', classe: 'btn-primary', acao: () => { abrirGuardar(a.n); } });
    if (!a.quem && (a.e === 'lock' || a.e === 'open')) { if (!a.aviso) botoes.push(acao('Registrar aviso', 'arm_aviso', { p_armario: a.n })); botoes.push(acao('Já está destrancado', 'arm_destrancado', { p_armario: a.n })); }
    if (E.eu.dono && teste() && ['busy', 'late', 'lock'].includes(a.e) && (a.quem || a.aviso)) botoes.push(acao('TESTE: vencer prazo', 'arm_teste_vencer', { p_armario: a.n }));
    U.modal({ titulo: `Armário ${a.n} — ${NOMES[a.e]}`, corpo: `<p>${a.quem ? `<b>${esc(a.quem)}</b> · mat. ${esc(a.mat)}<br>Prazo ${quando(a.prazo)}` : a.manut ? esc(a.manut) : a.ultimo ? 'Último usuário: ' + esc(a.ultimo) : 'Sem ocupante.'}</p>`, botoes });
  }

  /* ---------- documentos ---------- */
  const sigOk = s => /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(s || '') ? s : '';
  const rodape = nome => `<p style="margin-top:14px;font-size:10px;text-align:center;border-top:1px solid #ccc;padding-top:6px">Criado e editado por ${esc(nome)} | GIUS (Gestão Inteligente nas Unidades de Saúde)</p>`;
  const logos = () => `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><img src="${BASE}img/logo-upa.png" style="height:70px"><img src="${BASE}img/logo-gnosis.jpg" style="height:52px"></div>`;
  const marca = extra => [teste() ? 'DOCUMENTO DE TESTE · SEM VALIDADE' : '', extra || ''].filter(Boolean).map(t => `<p style="text-align:center;color:#B91C1C;font-weight:700;margin:4px 0">${t}</p>`).join('');
  const linhaAssin = (rotulo, img, acima) => `<span class="assin" style="width:43%;margin:26px 3% 0;vertical-align:bottom">${img ? `<img src="${img}">` : `<div style="min-height:36px">${acima || ''}</div>`}<div class="linha">${rotulo}</div></span>`;
  const blocoCodigo = d => d.codigo ? `<div style="display:flex;gap:10px;align-items:center;margin-top:16px;font-size:10px"><img src="${qrImg(link('conferir/' + d.codigo), 3)}" style="width:78px;height:78px"><div>Código de verificação: <b>${esc(d.codigo)}</b><br>Conferência no GIUS &gt; Armários &gt; Documentos.</div></div>` : '';

  async function docOri(o) {
    const sig = o.assinada_em && !o.recusa ? sigOk(await rpc('arm_assinatura', { p_tipo: 'ori', p_id: o.id })) : '';
    const cel = (r, v) => `<td><b>${r}:</b> ${esc(v)}</td>`;
    const relato = [`O armário nº ${o.armario} não foi liberado até ${quando(o.prazo)}, prazo previsto na Norma interna de uso dos armários (minuta).`,
      'Os armários são de uso comum. Quando um deles continua ocupado após o prazo, outro colega pode ficar sem local para guardar seus pertences.',
      'Orientamos retirar os pertences e o cadeado ao fim do plantão e, em caso de dobra ou plantão extra, pedir novo prazo antes do vencimento.'];
    const obs = [o.justificativa, o.motivo_abono ? 'Orientação abonada pela coordenação: ' + o.motivo_abono : ''].filter(Boolean);
    const caixa = (linhas, min) => `<div style="border:1px solid #444;padding:6px 10px;min-height:${min}px">${linhas.map(l => `<p style="margin:5px 0">${esc(l)}</p>`).join('')}</div>`;
    const t = (i, r) => 'Testemunha' + (o.recusa && r ? ': ' + esc(r) : '');
    U.imprimir(`${logos()}${marca(o.status === 'pendente' ? 'PENDENTE DE ANÁLISE DA COORDENAÇÃO' : o.status === 'abonada' ? 'ABONADA' : '')}
      <table><tr>${cel('Data', U.fmtData(o.criada_em))}${cel('Nº', `${o.numero} · ${o.ordem}ª orientação`)}</tr><tr><td colspan="2"><b>Unidade:</b> UPA 24h Rocinha</td></tr>
      <tr><td colspan="2"><b>Funcionário:</b> ${esc(o.nome)} · mat. ${esc(o.matricula)}</td></tr><tr><td colspan="2"><b>Assunto:</b> Orientação de Conduta Profissional · Uso dos armários</td></tr></table>
      <p style="text-align:justify;line-height:1.6">Eu, <b>${esc(o.nome)}</b>, com cargo de ${esc(o.funcao || '—')}, lotado(a) no(a) SMS UPA 24H ROCINHA, reconheço que fui orientado(a) quanto à minha postura profissional. O ponto a melhorar foi sinalizado a fim de promover mudança e crescimento profissional.</p>
      <p><b>Relato da orientação:</b></p>${caixa(relato, 90)}<p><b>Observação do colaborador sobre a orientação:</b></p>${caixa(obs, 55)}
      ${linhaAssin('Funcionário(a)' + (o.assinada_em ? `<br>${o.recusa ? 'recusa em ' : 'assinado em '}${quando(o.assinada_em)}` : ''), sig, o.recusa ? 'Colaborador recusou-se a assinar' : '')}
      ${linhaAssin(o.decidido_por ? `${esc(o.decidido_por)}<br>${esc(o.decidido_funcao || 'Coordenação')}` : 'Coordenação')}
      ${linhaAssin(t(1, o.testemunha1))}${linhaAssin(t(2, o.testemunha2))}
      ${blocoCodigo(o)}${rodape(o.decidido_por || 'Coordenação ADM')}`, o.numero);
  }

  async function docTag(g) {
    const sig = g.devolvido_em ? sigOk(await rpc('arm_assinatura', { p_tipo: 'tag', p_id: g.id })) : '';
    const linhas = [['Número', g.numero], ['Data da abertura', quando(g.aberto_em)], ['Armário', g.armario], ['Titular', g.nome + (g.matricula ? ' · mat. ' + g.matricula : '')], ['Motivo', g.motivo], ['Lacre nº', g.lacre], ['Volumes e itens visíveis', g.itens]];
    if (g.orientacao) linhas.push(['Orientação vinculada', g.orientacao]);
    linhas.push(['Devolução', g.devolvido_em ? `${quando(g.devolvido_em)} a ${g.devolvido_a}, com documento conferido e lacre íntegro (registrada por ${g.devolvido_por}).` : 'Pendente.']);
    U.imprimir(`${logos()}${marca()}<h2 style="text-align:center">TERMO DE ABERTURA E GUARDA</h2><table>${linhas.map(l => `<tr><td style="width:32%"><b>${l[0]}</b></td><td>${esc(l[1])}</td></tr>`).join('')}</table>
      <p style="text-align:justify">Procedimento: cadeado cortado na presença de 2 testemunhas, com fotos antes e depois. Bolsas, carteiras e nécessaires não foram abertas.</p>
      ${linhaAssin('Testemunha: ' + esc(g.testemunha1))}${linhaAssin('Testemunha: ' + esc(g.testemunha2))}${linhaAssin('Responsável pela abertura: ' + esc(g.aberto_por))}${linhaAssin('Recebimento: ' + esc(g.devolvido_a || g.nome), sig)}
      ${blocoCodigo(g)}${rodape(g.aberto_por)}`, g.numero);
  }

  function etiquetas() {
    const de = Math.max(1, +host.querySelector('#arm-de').value || 1), ate = Math.min(E.config.total, +host.querySelector('#arm-ate').value || E.config.total);
    if (ate < de) { U.toast('Confira a faixa de números.', 'erro'); return; }
    const folhas = [];
    for (let i = de; i <= ate; i += 12) {
      let cel = '';
      for (let n = i; n < Math.min(i + 12, ate + 1); n++) cel += `<div style="border:1px dashed #666;text-align:center;height:62mm;box-sizing:border-box;padding-top:3mm"><div style="font-size:22px;font-weight:800">ARMÁRIO ${n}</div><img src="${qrImg(link(n), 5)}" style="width:40mm;height:40mm;image-rendering:pixelated"><div style="font-size:10px">Aponte a câmera para usar ou liberar<br>UPA Rocinha · GIUS</div></div>`;
      folhas.push(`<div style="display:grid;grid-template-columns:repeat(3,1fr);${i + 12 <= ate ? 'page-break-after:always' : ''}">${cel}</div>`);
    }
    U.imprimir(folhas.join(''), 'Etiquetas dos armários', { margem: '8mm' });
  }

  /* ---------- cliques ---------- */
  const ACOES = {
    aba: id => { aba = id; desenhar(); },
    recarregar: () => atualizar(),
    numero: () => abrirArmario(+host.querySelector('#arm-numero').value),
    liberar: () => liberar(),
    estender: () => estender(),
    justificar: id => justificar(ori(id)),
    assinar: id => assinar(ori(id)),
    confirmar: id => direto('arm_decidir', { p_ori: +id, p_confirmar: true, p_motivo: null }, 'Confirmar a orientação? O colaborador poderá assinar.'),
    abonar: async id => { const t = await U.pedirMotivo('Abonar orientação'); if (t) await direto('arm_decidir', { p_ori: +id, p_confirmar: false, p_motivo: t }); },
    'qr-ori': id => qrAssinar(ori(id)),
    recusa: id => recusa(ori(id)),
    abrir: id => abrirGuardar(id),
    aviso: id => direto('arm_aviso', { p_armario: +id }, 'O aviso já está afixado no armário ' + id + '?'),
    destrancado: id => direto('arm_destrancado', { p_armario: +id }, 'Confirmar que o armário ' + id + ' está destrancado e vazio?'),
    'recusar-ext': id => direto('arm_recusar_extensao', { p_ocup: +id }, 'Recusar o prazo estendido? O colaborador terá pelo menos 1h para liberar.'),
    devolver: id => devolver(guarda(id)),
    foto: caminho => verFoto(caminho),
    detalhe: id => detalhe(id),
    conferir: () => conferir(host.querySelector('#arm-codigo').value.trim()),
    'doc-ori': id => docOri(ori(id)),
    'doc-tag': id => docTag(guarda(id)),
    etiquetas: () => etiquetas(),
    'liberar-geral': v => direto('arm_liberar_geral', { p_liberado: v === '1' }, v === '1' ? 'Liberar o módulo para TODOS os colaboradores? Depois disso os registros não podem mais ser apagados.' : 'Restringir novamente à lista de acesso?'),
    'acesso-add': () => direto('arm_acesso_definir', { p_matricula: host.querySelector('#arm-mat').value.trim(), p_gestor: host.querySelector('#arm-gestor').checked, p_remover: false }),
    'acesso-del': m => direto('arm_acesso_definir', { p_matricula: m, p_gestor: false, p_remover: true }, 'Remover o acesso da matrícula ' + m + '?'),
    limpar: () => direto('arm_teste_limpar', {}, 'Apagar TODOS os registros de teste dos armários?'),
  };

  U.registrar({
    id: 'armarios', label: 'Armários', icone: 'fa-lock', cor: 'c-rh',
    async home() { try { E = await rpc('arm_estado'); banner(); } catch (e) { console.error(e); } },
    async render(el) {
      try { E = await rpc('arm_estado'); }
      catch (e) {
        el.innerHTML = `<div class="vazio">Não foi possível abrir os armários: ${esc(e.message)}<br><small>Se for a primeira vez, rode o arquivo supabase/armarios.sql no Supabase.</small></div>`; return;
      }
      host = el;
      el.onclick = async ev => {
        const b = ev.target.closest('[data-a]'); if (!b || !ACOES[b.dataset.a]) return;
        b.disabled = true;
        try { await ACOES[b.dataset.a](b.dataset.id); } catch (e) { U.erro(e); } finally { b.disabled = false; }
      };
      const [, arg, extra] = location.hash.replace(/^#\/?/, '').split('/');
      if (arg === 'assinar' || arg === 'conferir') aba = arg === 'conferir' ? 'docs' : 'meu';
      else if (arg) aba = 'meu';
      banner(); desenhar();
      if (!arg) return;
      history.replaceState(null, '', location.pathname + location.search + '#/armarios');
      if (/^\d+$/.test(arg)) abrirArmario(+arg);
      else if (arg === 'assinar') {
        const o = ori(extra);
        if (o && o.matricula === E.eu.matricula && o.status === 'confirmada' && !o.assinada_em) assinar(o);
        else U.toast('Não há assinatura pendente sua neste QR code.', 'erro');
      } else if (arg === 'conferir' && gestor()) conferir(extra).catch(U.erro);
    },
  });
})();
