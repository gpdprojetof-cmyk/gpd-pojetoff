// ============================================================================
// GPD - PROJETO F | MODO GESTÃO (v5 - INTERLIGAÇÃO + Excel Individual)
// ============================================================================
let AUDITORIA_CACHE = [];
let ESTOQUE_TABELA_CACHE = [];
let ALERTAS_POR_NODE = {};
let USUARIOS_CACHE = [];
let PERIODO_GESTAO = 'TUDO';

// Relógio AO VIVO (Real-Time) no header
setInterval(() => {
    const el = document.getElementById('relogio-ao-vivo');
    if (el) el.textContent = new Date().toLocaleTimeString('pt-BR');
}, 1000);

function trocarAbaGestao(aba) {
    ['painel', 'estoque', 'auditoria', 'usuarios', 'opcoes'].forEach(nome => {
        document.getElementById(`gestao-aba-${nome}`)?.classList.toggle('hidden', nome !== aba);
        const btn = document.getElementById(`tab-btn-${nome}`);
        if (btn) {
            btn.className = nome === aba
                ? 'px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#16348c] text-white shadow-sm'
                : 'px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50';
            if ((nome === 'usuarios' || nome === 'opcoes') && APP.user.perfil !== 'MASTER') {
                btn.classList.add('hidden');
            }
        }
    });

    if (aba === 'estoque') carregarAbaEstoque();
    if (aba === 'auditoria') carregarAuditoria();
    if (aba === 'usuarios') carregarUsuarios();
    if (aba === 'opcoes') renderizarTabelaCatalogo();
}

function selecionarPeriodoGestao(periodo) {
    PERIODO_GESTAO = periodo;
    ['HOJE', 'ONTEM', '7DIAS', 'MES', 'TUDO'].forEach(p => {
        const btn = document.getElementById(`per-${p}`);
        if (!btn) return;
        btn.className = p === periodo
            ? 'px-2.5 py-1 rounded text-[11px] font-extrabold bg-cyan-400 text-slate-950 shadow-sm'
            : 'px-2.5 py-1 rounded text-[11px] font-bold bg-blue-900/80 hover:bg-blue-800 text-blue-100';
    });
    if (periodo !== 'CUSTOM') {
        const de = document.getElementById('gestao-data-de');
        const ate = document.getElementById('gestao-data-ate');
        if (de) de.value = '';
        if (ate) ate.value = '';
    }
    renderizarTabelaGestao();
}

function aplicarFiltroDataCustom() {
    PERIODO_GESTAO = 'CUSTOM';
    ['HOJE', 'ONTEM', '7DIAS', 'MES', 'TUDO'].forEach(p => {
        const btn = document.getElementById(`per-${p}`);
        if (btn) btn.className = 'px-2.5 py-1 rounded text-[11px] font-bold bg-blue-900/80 hover:bg-blue-800 text-blue-100';
    });
    renderizarTabelaGestao();
}

async function carregarPainelGestao() {
    document.getElementById('gestao-header-controls')?.classList.remove('hidden');

    const [{ data: nodes, error }, { data: alertas }] = await Promise.all([
        sb.from('nodes').select('*').order('aberto_em', { ascending: false }),
        sb.from('node_materiais').select('node_id').eq('alerta_estoque_zerado', true)
    ]);

    if (error) return showToast('Erro ao carregar painel de gestão.', 'error');

    ALERTAS_POR_NODE = {};
    (alertas || []).forEach(a => {
        ALERTAS_POR_NODE[a.node_id] = (ALERTAS_POR_NODE[a.node_id] || 0) + 1;
    });

    APP.nodes = nodes || [];
    atualizarDatalistsDinamicos(APP.nodes);
    atualizarKPIsGestao();
    renderizarTabelaGestao();
}

function atualizarKPIsGestao() {
    const total = APP.nodes.length;
    const abertos = APP.nodes.filter(n => n.status === 'EM_ANDAMENTO');
    const concluidos = APP.nodes.filter(n => n.status === 'CONCLUIDA').length;
    const atrasados = abertos.filter(n => calcularDiasAberto(n.aberto_em) >= 7).length;
    const zerados = Object.keys(ALERTAS_POR_NODE).length;

    document.getElementById('kpi-total').textContent = total;
    document.getElementById('kpi-abertos').textContent = abertos.length;
    document.getElementById('kpi-concluidos').textContent = concluidos;
    document.getElementById('kpi-atrasados').textContent = atrasados;
    document.getElementById('kpi-zerados').textContent = zerados;
    const badgeAtivas = document.getElementById('badge-ativas-tab');
    if (badgeAtivas) badgeAtivas.textContent = abertos.length;
}

function passaNoFiltroPeriodo(abertoEm) {
    if (PERIODO_GESTAO === 'TUDO') return true;
    const dt = new Date(abertoEm);
    const agora = new Date();
    const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());

    if (PERIODO_GESTAO === 'HOJE') return dt >= inicioHoje;
    if (PERIODO_GESTAO === 'ONTEM') {
        const inicioOntem = new Date(inicioHoje);
        inicioOntem.setDate(inicioOntem.getDate() - 1);
        return dt >= inicioOntem && dt < inicioHoje;
    }
    if (PERIODO_GESTAO === '7DIAS') {
        const seteDias = new Date(inicioHoje);
        seteDias.setDate(seteDias.getDate() - 7);
        return dt >= seteDias;
    }
    if (PERIODO_GESTAO === 'MES') {
        const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
        return dt >= inicioMes;
    }
    if (PERIODO_GESTAO === 'CUSTOM') {
        const deVal = document.getElementById('gestao-data-de')?.value;
        const ateVal = document.getElementById('gestao-data-ate')?.value;
        if (deVal && dt < new Date(`${deVal}T00:00:00`)) return false;
        if (ateVal && dt > new Date(`${ateVal}T23:59:59`)) return false;
        return true;
    }
    return true;
}

function obterNodesFiltradosGestao() {
    const busca = (document.getElementById('gestao-busca')?.value || '').toUpperCase().trim();
    const status = document.getElementById('gestao-filtro-status')?.value || 'TODOS';
    const projeto = document.getElementById('gestao-filtro-projeto')?.value || 'TODOS';

    return APP.nodes.filter(n => {
        if (!passaNoFiltroPeriodo(n.aberto_em)) return false;
        if (status !== 'TODOS' && n.status !== status) return false;
        if (projeto !== 'TODOS' && n.projeto !== projeto) return false;
        if (busca && !`${n.node} ${n.lider_equipe} ${n.epo} ${n.cidade} ${n.fiscal_nome}`.toUpperCase().includes(busca)) return false;
        return true;
    });
}

function renderizarTabelaGestao() {
    const lista = obterNodesFiltradosGestao();
    const tbody = document.getElementById('gestao-tbody-nodes');
    const isMaster = APP.user.perfil === 'MASTER';

    if (!lista.length) {
        tbody.innerHTML = `<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">Nenhum NODES/SAR/INTERLIGAÇÃO encontrado.</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map(n => {
        const dias = calcularDiasAberto(n.aberto_em, n.concluido_em);
        const statusBadge = n.status === 'CONCLUIDA'
            ? `<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">CONCLUÍDA</span>`
            : `<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">EM ANDAMENTO</span>`;

        const qtdAlertas = ALERTAS_POR_NODE[n.id] || 0;
        const alertaBadge = qtdAlertas > 0
            ? `<div class="mt-1"><span class="px-2 py-0.5 rounded bg-orange-100 text-orange-800 text-[11px] font-bold">⚠ ${qtdAlertas} item(ns) c/ estoque zerado</span></div>`
            : '';

        return `
        <tr class="hover:bg-blue-50/40">
            <td class="px-4 py-3 font-extrabold text-[#142c7a]">${n.node}</td>
            <td class="px-4 py-3">
                <div class="font-semibold text-blue-700 text-xs">${n.projeto}</div>
                <div class="text-xs text-slate-500">${n.cidade}</div>
            </td>
            <td class="px-4 py-3">
                <div class="font-medium text-slate-800 text-xs">${n.lider_equipe}</div>
                <div class="text-xs text-slate-500">${n.epo}</div>
            </td>
            <td class="px-4 py-3 text-xs text-slate-700">${n.fiscal_nome}</td>
            <td class="px-4 py-3 text-xs text-slate-600">${formatarDataHora(n.aberto_em)}</td>
            <td class="px-4 py-3">${badgeDias(dias, n.status)}</td>
            <td class="px-4 py-3">${statusBadge}${alertaBadge}</td>
            <td class="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                <button onclick="abrirDetalhesNode('${n.id}')" class="text-xs font-bold text-[#16348c] hover:underline">Visualizar</button>
                <button onclick="exportarCarregamentoIndividual('${n.id}')" class="text-xs font-bold text-emerald-700 hover:underline">Excel</button>
                <button onclick="abrirModalNode('${n.id}')" class="text-xs font-semibold text-slate-600 hover:underline">Editar</button>
                ${n.status === 'CONCLUIDA' ? `<button onclick="reabrirNode('${n.id}')" class="text-xs font-semibold text-amber-600 hover:underline">Reabrir</button>` : ''}
                ${isMaster ? `<button onclick="excluirNode('${n.id}', '${n.node}')" class="text-xs font-semibold text-red-600 hover:underline">Excluir</button>` : ''}
            </td>
        </tr>`;
    }).join('');
}

async function reabrirNode(nodeId) {
    const node = APP.nodes.find(x => x.id === nodeId);
    if (!confirm(`Reabrir ${node?.node}? O fiscal poderá editar novamente.`)) return;
    const { error } = await sb.from('nodes').update({
        status: 'EM_ANDAMENTO', concluido_em: null, atualizado_em: new Date().toISOString()
    }).eq('id', nodeId);
    if (error) return showToast('Erro ao reabrir.', 'error');

    await registrarAuditoria({ nodeId, nodeCodigo: node?.node || '', acao: 'REABERTURA', resumo: `${node?.node} reaberto por ${APP.user.nome}.` });
    showToast(`${node?.node} reaberto!`);
    fecharModal('modal-detalhes');
    await carregarPainelGestao();
}

async function excluirNode(nodeId, nodeCodigo) {
    if (APP.user.perfil !== 'MASTER') return;
    if (!confirm(`ATENÇÃO: Excluir permanentemente o NODES/SAR/INTERLIGAÇÃO ${nodeCodigo} e todos os seus materiais/registros?`)) return;

    const { error } = await sb.from('nodes').delete().eq('id', nodeId);
    if (error) return showToast('Erro ao excluir.', 'error');

    await registrarAuditoria({ nodeCodigo, acao: 'EXCLUSAO', resumo: `NODES/SAR/INTERLIGAÇÃO ${nodeCodigo} excluído pelo MASTER ${APP.user.nome}.` });
    showToast(`${nodeCodigo} excluído.`);
    await carregarPainelGestao();
}

// ============================================================================
// EXPORTAÇÃO CARREGAMENTO MASSIVO — GERAL E INDIVIDUAL POR ATIVIDADE
// ============================================================================
function gerarPlanilhaMassivo(materiais, nodeMap, nomeArquivo) {
    const rows = materiais.map(m => {
        const n = nodeMap[m.node_id];
        return {
            'COD SAP': Number(m.cod_sap) || m.cod_sap,
            'Material': m.material,
            'PROJETO': n.projeto,
            'CIDADE': n.cidade,
            'LOCAL DE DESCARGA': Number(m.local_descarga) || m.local_descarga,
            'Node/Site/Cód Imóvel': n.node,
            'QTD. CONSUMO': Number(m.qtd_consumo),
            'QTD. DESCARTE': m.qtd_descarte !== null && m.qtd_descarte !== undefined ? Number(m.qtd_descarte) : ''
        };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Planilha1');
    XLSX.writeFile(wb, nomeArquivo);
    showToast(`Planilha exportada com ${rows.length} linha(s)!`);
}

async function exportarCarregamentoMassivo() {
    const nodesFiltrados = obterNodesFiltradosGestao();
    if (!nodesFiltrados.length) return showToast('Nenhum NODES/SAR/INTERLIGAÇÃO para exportar.', 'warn');

    const nodeIds = nodesFiltrados.map(n => n.id);
    const nodeMap = Object.fromEntries(nodesFiltrados.map(n => [n.id, n]));

    const { data: materiais, error } = await sb.from('node_materiais').select('*').in('node_id', nodeIds).order('criado_em', { ascending: true });
    if (error) return showToast('Erro ao buscar materiais.', 'error');
    if (!materiais?.length) return showToast('Nenhum material lançado nos registros filtrados.', 'warn');

    const hoje = new Date().toISOString().slice(0, 10).split('-').reverse().join('_');
    gerarPlanilhaMassivo(materiais, nodeMap, `carregamento_massivo_${hoje}.xlsx`);
}

async function exportarCarregamentoIndividual(nodeId) {
    const node = APP.nodes.find(n => n.id === nodeId);
    if (!node) return showToast('Atividade não encontrada.', 'error');

    const { data: materiais, error } = await sb
        .from('node_materiais')
        .select('*')
        .eq('node_id', nodeId)
        .order('criado_em', { ascending: true });

    if (error) return showToast('Erro ao buscar materiais da atividade.', 'error');
    if (!materiais?.length) return showToast(`A atividade ${node.node} ainda não possui materiais lançados.`, 'warn');

    const hoje = new Date().toISOString().slice(0, 10).split('-').reverse().join('_');
    const codLimpo = node.node.replace(/[^a-zA-Z0-9_-]/g, '_');
    gerarPlanilhaMassivo(materiais, { [node.id]: node }, `carregamento_massivo_${codLimpo}_${hoje}.xlsx`);
}

// ============================================================================
// ABA ESTOQUE / PLANILHAS
// ============================================================================
async function carregarAbaEstoque() {
    await carregarEstoqueAtivo();
    const sel = document.getElementById('select-planilha-historico');
    if (!APP.planilhas.length) {
        sel.innerHTML = `<option value="">Nenhuma planilha carregada</option>`;
        ESTOQUE_TABELA_CACHE = [];
        renderizarTabelaEstoque();
        return;
    }

    sel.innerHTML = APP.planilhas.map(p =>
        `<option value="${p.id}">${p.ativa ? '★ [ATIVA] ' : ''}${formatarDataHora(p.criado_em)} - ${p.nome_arquivo} (${p.total_itens_validos} itens)</option>`
    ).join('');

    await carregarComparativoPlanilha(APP.planilhaAtiva.id);
}

async function importarPlanilhaEstoque() {
    const fileInput = document.getElementById('input-planilha-estoque');
    const file = fileInput.files?.[0];
    if (!file) return showToast('Selecione um arquivo .xls ou .xlsx.', 'warn');

    const btn = document.getElementById('btn-importar-estoque');
    btn.disabled = true;
    btn.textContent = 'Processando...';

    try {
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

        const catalogoSet = new Set(APP.catalogo.map(c => String(c.cod_sap).trim()));
        const somaPorSap = {};
        let ignorados = 0;

        rows.forEach(r => {
            const rawSap = r['Cód. SAP'] ?? r['COD SAP'] ?? r['Cód.SAP'] ?? r['SAP'] ?? '';
            const codSap = String(rawSap).trim().replace(/\.0$/, '');
            const rawQtd = r['Qtd.'] ?? r['QTD'] ?? r['Quantidade'] ?? 0;
            const qtd = Number(String(rawQtd).replace(',', '.')) || 0;

            if (!codSap || !catalogoSet.has(codSap)) {
                ignorados++;
                return;
            }
            somaPorSap[codSap] = (somaPorSap[codSap] || 0) + qtd;
        });

        const codigosValidos = Object.keys(somaPorSap);
        if (!codigosValidos.length) return showToast('Nenhum código SAP da planilha corresponde ao catálogo.', 'warn');

        const anteriorMap = {};
        if (APP.planilhaAtiva) {
            const { data: posAnt } = await sb.from('estoque_posicoes').select('cod_sap, qtd_planilha').eq('planilha_id', APP.planilhaAtiva.id);
            (posAnt || []).forEach(p => { anteriorMap[p.cod_sap] = Number(p.qtd_planilha) || 0; });
            await sb.from('estoque_planilhas').update({ ativa: false }).eq('ativa', true);
        }

        const { data: novaPlan, error: errPlan } = await sb.from('estoque_planilhas').insert([{
            nome_arquivo: file.name,
            carregado_por: APP.user.nome,
            total_itens_validos: codigosValidos.length,
            total_itens_ignorados: ignorados,
            ativa: true
        }]).select().single();
        if (errPlan) throw errPlan;

        const posicoesInsert = APP.catalogo.map(cat => ({
            planilha_id: novaPlan.id,
            cod_sap: cat.cod_sap,
            qtd_planilha: somaPorSap[cat.cod_sap] || 0,
            qtd_anterior: anteriorMap[cat.cod_sap] || 0
        }));

        const { error: errPos } = await sb.from('estoque_posicoes').insert(posicoesInsert);
        if (errPos) throw errPos;

        await registrarAuditoria({
            acao: 'ESTOQUE_UPLOAD',
            resumo: `Planilha "${file.name}" carregada: ${codigosValidos.length} SAPs atualizados (${ignorados} linhas fora do catálogo ignoradas).`
        });

        fileInput.value = '';
        showToast(`Estoque atualizado! ${codigosValidos.length} SAPs válidos, ${ignorados} ignorados.`);
        await carregarAbaEstoque();
    } catch (err) {
        console.error(err);
        showToast('Erro ao processar planilha de estoque.', 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Carregar Planilha';
    }
}

async function carregarComparativoPlanilha(planilhaId) {
    if (!planilhaId) return;
    const [{ data: posicoes }, { data: baixas }] = await Promise.all([
        sb.from('estoque_posicoes').select('*').eq('planilha_id', planilhaId),
        sb.from('node_materiais').select('cod_sap, qtd_consumo, qtd_descarte').eq('planilha_id', planilhaId)
    ]);

    const baixasMap = {};
    (baixas || []).forEach(b => {
        baixasMap[b.cod_sap] = (baixasMap[b.cod_sap] || 0) + (Number(b.qtd_consumo) || 0) + (Number(b.qtd_descarte) || 0);
    });

    const catMap = Object.fromEntries(APP.catalogo.map(c => [c.cod_sap, c.material]));

    ESTOQUE_TABELA_CACHE = (posicoes || []).map(p => {
        const atual = Number(p.qtd_planilha) || 0;
        const anterior = Number(p.qtd_anterior) || 0;
        const baixa = baixasMap[p.cod_sap] || 0;
        return {
            cod_sap: p.cod_sap,
            material: catMap[p.cod_sap] || p.cod_sap,
            anterior, atual, delta: atual - anterior, baixa, saldo: atual - baixa
        };
    }).sort((a, b) => a.saldo - b.saldo);

    renderizarTabelaEstoque();
}

function renderizarTabelaEstoque() {
    const busca = (document.getElementById('estoque-busca')?.value || '').toUpperCase().trim();
    const apenasZerados = document.getElementById('estoque-apenas-zerados')?.checked || false;
    const tbody = document.getElementById('gestao-tbody-estoque');

    const filtrados = ESTOQUE_TABELA_CACHE.filter(item => {
        if (apenasZerados && item.saldo > 0) return false;
        if (busca && !`${item.cod_sap} ${item.material}`.toUpperCase().includes(busca)) return false;
        return true;
    });

    if (!filtrados.length) {
        tbody.innerHTML = `<tr><td colspan="8" class="px-4 py-6 text-center text-slate-400">Nenhum dado de estoque para exibir.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtrados.map(i => {
        const deltaCor = i.delta > 0 ? 'text-emerald-700' : i.delta < 0 ? 'text-red-600' : 'text-slate-400';
        const deltaTxt = i.delta > 0 ? `+${i.delta}` : `${i.delta}`;
        const sitBadge = i.saldo <= 0
            ? `<span class="px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">ZERADO / NEGATIVO</span>`
            : `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">DISPONÍVEL</span>`;

        return `
        <tr class="hover:bg-blue-50/40">
            <td class="px-4 py-2.5 font-mono font-semibold">${i.cod_sap}</td>
            <td class="px-4 py-2.5">${i.material}</td>
            <td class="px-4 py-2.5 text-right text-slate-500">${i.anterior}</td>
            <td class="px-4 py-2.5 text-right font-semibold">${i.atual}</td>
            <td class="px-4 py-2.5 text-right font-bold ${deltaCor}">${deltaTxt}</td>
            <td class="px-4 py-2.5 text-right text-blue-700 font-semibold">${i.baixa}</td>
            <td class="px-4 py-2.5 text-right font-extrabold ${i.saldo <= 0 ? 'text-red-600' : 'text-slate-900'}">${i.saldo}</td>
            <td class="px-4 py-2.5 text-center">${sitBadge}</td>
        </tr>`;
    }).join('');
}

// ============================================================================
// AUDITORIA
// ============================================================================
async function carregarAuditoria() {
    const { data, error } = await sb.from('auditoria').select('*').order('criado_em', { ascending: false }).limit(300);
    if (error) return showToast('Erro ao carregar auditoria.', 'error');
    AUDITORIA_CACHE = data || [];
    renderizarAuditoria();
}

function renderizarAuditoria() {
    const busca = (document.getElementById('audit-busca')?.value || '').toUpperCase().trim();
    const acao = document.getElementById('audit-acao')?.value || 'TODOS';
    const tbody = document.getElementById('gestao-tbody-auditoria');

    const filtrados = AUDITORIA_CACHE.filter(a => {
        if (acao !== 'TODOS' && a.acao !== acao) return false;
        if (busca && !`${a.node_codigo || ''} ${a.usuario_nome} ${a.resumo} ${a.acao}`.toUpperCase().includes(busca)) return false;
        return true;
    });

    if (!filtrados.length) {
        tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-6 text-center text-slate-400">Nenhum registro de auditoria.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtrados.map(a => `
        <tr class="hover:bg-blue-50/40">
            <td class="px-4 py-2.5 whitespace-nowrap text-slate-500">${formatarDataHora(a.criado_em)}</td>
            <td class="px-4 py-2.5 font-bold text-[#142c7a]">${a.node_codigo || '-'}</td>
            <td class="px-4 py-2.5">${a.usuario_nome} <span class="text-[10px] text-slate-400">(${a.perfil})</span></td>
            <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded bg-blue-50 text-[#142c7a] font-semibold">${a.acao}</span></td>
            <td class="px-4 py-2.5 text-slate-700">${a.resumo}</td>
        </tr>`).join('');
}

// ============================================================================
// USUÁRIOS (EXCLUSIVO MASTER)
// ============================================================================
async function carregarUsuarios() {
    if (APP.user.perfil !== 'MASTER') return;
    const { data, error } = await sb.from('usuarios').select('*').order('nome');
    if (error) return;
    USUARIOS_CACHE = data || [];

    const tbody = document.getElementById('gestao-tbody-usuarios');
    tbody.innerHTML = USUARIOS_CACHE.map(u => `
        <tr class="hover:bg-blue-50/40">
            <td class="px-4 py-2.5 font-mono font-bold text-[#142c7a]">${u.matricula || u.login}</td>
            <td class="px-4 py-2.5 font-medium">${u.nome}</td>
            <td class="px-4 py-2.5 font-mono text-xs text-slate-600">${u.senha}</td>
            <td class="px-4 py-2.5 text-xs font-bold">${u.perfil}</td>
            <td class="px-4 py-2.5">
                <span class="px-2 py-0.5 rounded-full text-xs font-semibold ${u.ativo ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">
                    ${u.ativo ? 'Ativo' : 'Inativo'}
                </span>
            </td>
            <td class="px-4 py-2.5 text-right space-x-2 whitespace-nowrap">
                <button onclick="editarUsuario('${u.id}')" class="text-xs font-bold text-[#16348c] hover:underline">Editar</button>
                <button onclick="alternarStatusUsuario('${u.id}', ${!u.ativo})" class="text-xs font-semibold text-amber-600 hover:underline">${u.ativo ? 'Desativar' : 'Ativar'}</button>
                <button onclick="excluirUsuario('${u.id}', '${u.nome}')" class="text-xs font-semibold text-red-600 hover:underline">Excluir</button>
            </td>
        </tr>`).join('');
}

function editarUsuario(id) {
    const u = USUARIOS_CACHE.find(x => x.id === id);
    if (!u) return;
    document.getElementById('usr-edit-id').value = u.id;
    document.getElementById('usr-matricula').value = u.matricula || u.login;
    document.getElementById('usr-nome').value = u.nome;
    document.getElementById('usr-senha').value = u.senha;
    document.getElementById('usr-perfil').value = u.perfil;
}

function limparFormUsuario() {
    document.getElementById('usr-edit-id').value = '';
    document.getElementById('usr-matricula').value = '';
    document.getElementById('usr-nome').value = '';
    document.getElementById('usr-senha').value = '';
    document.getElementById('usr-perfil').value = 'CAMPO';
}

async function salvarUsuario(e) {
    e.preventDefault();
    if (APP.user.perfil !== 'MASTER') return;

    const editId = document.getElementById('usr-edit-id').value;
    const matricula = document.getElementById('usr-matricula').value.trim();
    const payload = {
        matricula, login: matricula,
        nome: document.getElementById('usr-nome').value.trim(),
        senha: document.getElementById('usr-senha').value.trim(),
        perfil: document.getElementById('usr-perfil').value
    };

    const { error } = editId
        ? await sb.from('usuarios').update(payload).eq('id', editId)
        : await sb.from('usuarios').insert([payload]);

    if (error) return showToast('Erro ao salvar usuário (matrícula pode já existir).', 'error');

    limparFormUsuario();
    showToast(editId ? 'Usuário atualizado!' : 'Usuário cadastrado!');
    await carregarUsuarios();
}

async function alternarStatusUsuario(id, ativo) {
    if (APP.user.perfil !== 'MASTER') return;
    const { error } = await sb.from('usuarios').update({ ativo }).eq('id', id);
    if (error) return showToast('Erro ao alterar status.', 'error');
    showToast('Status atualizado!');
    await carregarUsuarios();
}

async function excluirUsuario(id, nome) {
    if (APP.user.perfil !== 'MASTER') return;
    if (id === APP.user.id) return showToast('Você não pode excluir seu próprio usuário.', 'warn');
    if (!confirm(`Excluir permanentemente o usuário ${nome}?`)) return;

    const { error } = await sb.from('usuarios').delete().eq('id', id);
    if (error) return showToast('Erro ao excluir (usuário pode ter vínculos). Desative-o se preferir.', 'error');
    showToast('Usuário excluído!');
    await carregarUsuarios();
}

// ============================================================================
// ABA OPÇÕES — CRUD DE CATÁLOGO SAP (EXCLUSIVO MASTER)
// ============================================================================
function renderizarTabelaCatalogo() {
    if (APP.user.perfil !== 'MASTER') return;
    const busca = (document.getElementById('cat-busca')?.value || '').toUpperCase().trim();
    const tbody = document.getElementById('gestao-tbody-catalogo');

    const filtrados = APP.catalogo.filter(c => !busca || `${c.cod_sap} ${c.material}`.toUpperCase().includes(busca));
    if (!filtrados.length) {
        tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-6 text-center text-slate-400">Nenhum código SAP encontrado.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtrados.map(c => `
        <tr class="hover:bg-blue-50/40">
            <td class="px-4 py-2.5 font-mono font-bold text-[#142c7a]">${c.cod_sap}</td>
            <td class="px-4 py-2.5">${c.material}</td>
            <td class="px-4 py-2.5">${c.local_descarga}</td>
            <td class="px-4 py-2.5">${c.projeto_padrao || '-'}</td>
            <td class="px-4 py-2.5 text-right space-x-2 whitespace-nowrap">
                <button onclick="editarItemCatalogo('${c.cod_sap}')" class="text-xs font-bold text-[#16348c] hover:underline">Editar</button>
                <button onclick="excluirItemCatalogo('${c.cod_sap}')" class="text-xs font-semibold text-red-600 hover:underline">Excluir</button>
            </td>
        </tr>`).join('');
}

function editarItemCatalogo(codSap) {
    const c = APP.catalogo.find(x => x.cod_sap === codSap);
    if (!c) return;
    document.getElementById('cat-edit-mode').value = '1';
    const inp = document.getElementById('cat-cod-sap');
    inp.value = c.cod_sap;
    inp.readOnly = true;
    inp.classList.add('bg-slate-100');
    document.getElementById('cat-material').value = c.material;
    document.getElementById('cat-descarga').value = c.local_descarga || '618414';
    document.getElementById('cat-projeto').value = c.projeto_padrao || 'PROJETO F';
}

function limparFormCatalogo() {
    document.getElementById('cat-edit-mode').value = '0';
    const inp = document.getElementById('cat-cod-sap');
    inp.value = '';
    inp.readOnly = false;
    inp.classList.remove('bg-slate-100');
    document.getElementById('cat-material').value = '';
    document.getElementById('cat-descarga').value = '618414';
    document.getElementById('cat-projeto').value = 'PROJETO F';
}

async function salvarItemCatalogo(e) {
    e.preventDefault();
    if (APP.user.perfil !== 'MASTER') return;

    const isEdit = document.getElementById('cat-edit-mode').value === '1';
    const cod_sap = document.getElementById('cat-cod-sap').value.trim();
    const payload = {
        cod_sap,
        material: document.getElementById('cat-material').value.trim().toUpperCase(),
        local_descarga: document.getElementById('cat-descarga').value.trim() || '618414',
        projeto_padrao: document.getElementById('cat-projeto').value.trim().toUpperCase() || 'PROJETO F',
        ativo: true,
        atualizado_em: new Date().toISOString()
    };

    const { error } = isEdit
        ? await sb.from('catalogo_materiais').update(payload).eq('cod_sap', cod_sap)
        : await sb.from('catalogo_materiais').upsert([payload]);

    if (error) return showToast('Erro ao salvar código SAP.', 'error');

    await registrarAuditoria({
        acao: 'CATALOGO_SAP',
        resumo: `${isEdit ? 'Editado' : 'Incluído'} SAP ${cod_sap} - ${payload.material}.`
    });

    limparFormCatalogo();
    await carregarCatalogo();
    renderizarTabelaCatalogo();
    showToast('Catálogo SAP atualizado!');
}

async function excluirItemCatalogo(codSap) {
    if (APP.user.perfil !== 'MASTER') return;
    if (!confirm(`Excluir o código SAP ${codSap} do catálogo?`)) return;

    const { error } = await sb.from('catalogo_materiais').delete().eq('cod_sap', codSap);
    if (error) {
        const { error: errUpd } = await sb.from('catalogo_materiais').update({ ativo: false }).eq('cod_sap', codSap);
        if (errUpd) return showToast('Erro ao remover código SAP.', 'error');
        showToast('Código SAP desativado (possui histórico em obras).', 'info');
    } else {
        showToast('Código SAP excluído!');
    }

    await registrarAuditoria({ acao: 'CATALOGO_SAP', resumo: `Removido/desativado SAP ${codSap} do catálogo.` });
    await carregarCatalogo();
    renderizarTabelaCatalogo();
}
