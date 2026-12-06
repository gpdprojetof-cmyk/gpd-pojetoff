// ============================================================================
// GPD - PROJETO F | MODO GESTÃO (PAINEL, REABERTURA, XLSX, AUDITORIA, USUÁRIOS)
// ============================================================================
let AUDITORIA_CACHE = [];

function trocarAbaGestao(aba) {
    ['painel', 'auditoria', 'usuarios'].forEach(nome => {
        document.getElementById(`gestao-aba-${nome}`).classList.toggle('hidden', nome !== aba);
        const btn = document.getElementById(`tab-btn-${nome}`);
        btn.className = nome === aba
            ? 'px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 text-white'
            : 'px-4 py-2 rounded-lg text-sm font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50';
    });

    if (aba === 'auditoria') carregarAuditoria();
    if (aba === 'usuarios') carregarUsuarios();
}

async function carregarPainelGestao() {
    const { data, error } = await sb
        .from('nodes')
        .select('*')
        .order('aberto_em', { ascending: false });

    if (error) {
        showToast('Erro ao carregar painel de gestão.', 'error');
        return;
    }

    APP.nodes = data || [];
    atualizarDatalistsDinamicos(APP.nodes);
    atualizarKPIsGestao();
    renderizarTabelaGestao();
}

function atualizarKPIsGestao() {
    const total = APP.nodes.length;
    const abertos = APP.nodes.filter(n => n.status === 'EM_ANDAMENTO');
    const concluidos = APP.nodes.filter(n => n.status === 'CONCLUIDA').length;
    const atrasados = abertos.filter(n => calcularDiasAberto(n.aberto_em) >= 7).length;

    document.getElementById('kpi-total').textContent = total;
    document.getElementById('kpi-abertos').textContent = abertos.length;
    document.getElementById('kpi-concluidos').textContent = concluidos;
    document.getElementById('kpi-atrasados').textContent = atrasados;
}

function obterNodesFiltradosGestao() {
    const busca = (document.getElementById('gestao-busca')?.value || '').toUpperCase().trim();
    const status = document.getElementById('gestao-filtro-status')?.value || 'TODOS';
    const projeto = document.getElementById('gestao-filtro-projeto')?.value || 'TODOS';

    return APP.nodes.filter(n => {
        if (status !== 'TODOS' && n.status !== status) return false;
        if (projeto !== 'TODOS' && n.projeto !== projeto) return false;
        if (busca) {
            const texto = `${n.node} ${n.lider_equipe} ${n.epo} ${n.cidade} ${n.fiscal_nome}`.toUpperCase();
            if (!texto.includes(busca)) return false;
        }
        return true;
    });
}

function renderizarTabelaGestao() {
    const lista = obterNodesFiltradosGestao();
    const tbody = document.getElementById('gestao-tbody-nodes');

    if (!lista.length) {
        tbody.innerHTML = `<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">Nenhum NODE encontrado.</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map(n => {
        const dias = calcularDiasAberto(n.aberto_em, n.concluido_em);
        const statusBadge = n.status === 'CONCLUIDA'
            ? `<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">CONCLUÍDA</span>`
            : `<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">EM ANDAMENTO</span>`;

        return `
        <tr class="hover:bg-slate-50">
            <td class="px-4 py-3 font-extrabold text-slate-900">${n.node}</td>
            <td class="px-4 py-3">
                <div class="font-semibold text-indigo-700 text-xs">${n.projeto}</div>
                <div class="text-xs text-slate-500">${n.cidade}</div>
            </td>
            <td class="px-4 py-3">
                <div class="font-medium text-slate-800 text-xs">${n.lider_equipe}</div>
                <div class="text-xs text-slate-500">${n.epo}</div>
            </td>
            <td class="px-4 py-3 text-xs text-slate-700">${n.fiscal_nome}</td>
            <td class="px-4 py-3 text-xs text-slate-600">${formatarDataHora(n.aberto_em)}</td>
            <td class="px-4 py-3">${badgeDias(dias, n.status)}</td>
            <td class="px-4 py-3">${statusBadge}</td>
            <td class="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                <button onclick="abrirDetalhesNode('${n.id}')" class="text-xs font-semibold text-indigo-600 hover:underline">Abrir</button>
                <button onclick="abrirModalNode('${n.id}')" class="text-xs font-semibold text-slate-600 hover:underline">Editar</button>
                ${n.status === 'CONCLUIDA'
                    ? `<button onclick="reabrirNode('${n.id}')" class="text-xs font-semibold text-amber-600 hover:underline">Reabrir</button>`
                    : ''}
            </td>
        </tr>`;
    }).join('');
}

// ============================================================================
// REABRIR ATIVIDADE (EXCLUSIVO GESTÃO)
// ============================================================================
async function reabrirNode(nodeId) {
    const node = APP.nodes.find(x => x.id === nodeId);
    if (!confirm(`Reabrir o NODE ${node?.node}? O fiscal poderá editar novamente.`)) return;

    const { error } = await sb
        .from('nodes')
        .update({
            status: 'EM_ANDAMENTO',
            concluido_em: null,
            atualizado_em: new Date().toISOString()
        })
        .eq('id', nodeId);

    if (error) {
        showToast('Erro ao reabrir NODE.', 'error');
        return;
    }

    await registrarAuditoria({
        nodeId,
        nodeCodigo: node?.node || '',
        acao: 'REABERTURA',
        resumo: `NODE ${node?.node} reaberto pela gestão (${APP.user.nome}).`
    });

    showToast(`NODE ${node?.node} reaberto!`);
    fecharModal('modal-detalhes');
    await carregarPainelGestao();
}

// ============================================================================
// EXPORTAÇÃO CARREGAMENTO MASSIVO (.XLSX) — FORMATO EXATO DA PLANILHA ANEXADA
// ============================================================================
async function exportarCarregamentoMassivo() {
    const nodesFiltrados = obterNodesFiltradosGestao();
    if (!nodesFiltrados.length) {
        showToast('Nenhum NODE disponível para exportação.', 'warn');
        return;
    }

    const nodeIds = nodesFiltrados.map(n => n.id);
    const nodeMap = Object.fromEntries(nodesFiltrados.map(n => [n.id, n]));

    const { data: materiais, error } = await sb
        .from('node_materiais')
        .select('*')
        .in('node_id', nodeIds)
        .order('criado_em', { ascending: true });

    if (error) {
        showToast('Erro ao buscar materiais para exportação.', 'error');
        return;
    }

    if (!materiais?.length) {
        showToast('Os NODES filtrados ainda não possuem materiais lançados.', 'warn');
        return;
    }

    // Colunas idênticas à Planilha1 do carregamento_massivo_06_12.xlsx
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

    const hoje = new Date().toISOString().slice(0, 10).split('-').reverse().join('_');
    XLSX.writeFile(wb, `carregamento_massivo_${hoje}.xlsx`);
    showToast(`Planilha exportada com ${rows.length} linha(s)!`);
}

// ============================================================================
// ABA AUDITORIA
// ============================================================================
async function carregarAuditoria() {
    const { data, error } = await sb
        .from('auditoria')
        .select('*')
        .order('criado_em', { ascending: false })
        .limit(300);

    if (error) {
        showToast('Erro ao carregar auditoria.', 'error');
        return;
    }
    AUDITORIA_CACHE = data || [];
    renderizarAuditoria();
}

function renderizarAuditoria() {
    const busca = (document.getElementById('audit-busca')?.value || '').toUpperCase().trim();
    const acao = document.getElementById('audit-acao')?.value || 'TODOS';
    const tbody = document.getElementById('gestao-tbody-auditoria');

    const filtrados = AUDITORIA_CACHE.filter(a => {
        if (acao !== 'TODOS' && a.acao !== acao) return false;
        if (busca) {
            const texto = `${a.node_codigo || ''} ${a.usuario_nome} ${a.resumo} ${a.acao}`.toUpperCase();
            if (!texto.includes(busca)) return false;
        }
        return true;
    });

    if (!filtrados.length) {
        tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-6 text-center text-slate-400">Nenhum registro de auditoria.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtrados.map(a => `
        <tr class="hover:bg-slate-50">
            <td class="px-4 py-2.5 whitespace-nowrap text-slate-500">${formatarDataHora(a.criado_em)}</td>
            <td class="px-4 py-2.5 font-bold text-slate-800">${a.node_codigo || '-'}</td>
            <td class="px-4 py-2.5">${a.usuario_nome} <span class="text-[10px] text-slate-400">(${a.perfil})</span></td>
            <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded bg-slate-100 font-semibold">${a.acao}</span></td>
            <td class="px-4 py-2.5 text-slate-700">${a.resumo}</td>
        </tr>
    `).join('');
}

// ============================================================================
// ABA USUÁRIOS
// ============================================================================
async function carregarUsuarios() {
    const { data, error } = await sb.from('usuarios').select('*').order('nome');
    const tbody = document.getElementById('gestao-tbody-usuarios');
    if (error || !data) return;

    tbody.innerHTML = data.map(u => `
        <tr class="hover:bg-slate-50">
            <td class="px-4 py-2.5 font-medium">${u.nome}</td>
            <td class="px-4 py-2.5 font-mono text-xs">${u.login}</td>
            <td class="px-4 py-2.5 text-xs font-bold">${u.perfil}</td>
            <td class="px-4 py-2.5">
                <span class="px-2 py-0.5 rounded-full text-xs font-semibold ${u.ativo ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">
                    ${u.ativo ? 'Ativo' : 'Inativo'}
                </span>
            </td>
            <td class="px-4 py-2.5 text-right">
                <button onclick="alternarStatusUsuario('${u.id}', ${!u.ativo})"
                    class="text-xs font-semibold text-indigo-600 hover:underline">
                    ${u.ativo ? 'Desativar' : 'Ativar'}
                </button>
            </td>
        </tr>
    `).join('');
}

async function salvarNovoUsuario(e) {
    e.preventDefault();
    const payload = {
        nome: document.getElementById('usr-nome').value.trim(),
        login: document.getElementById('usr-login').value.trim(),
        senha: document.getElementById('usr-senha').value.trim(),
        perfil: document.getElementById('usr-perfil').value
    };

    const { error } = await sb.from('usuarios').insert([payload]);
    if (error) {
        showToast('Erro ao cadastrar usuário (login pode já existir).', 'error');
        return;
    }

    document.getElementById('usr-nome').value = '';
    document.getElementById('usr-login').value = '';
    document.getElementById('usr-senha').value = '';
    showToast('Usuário cadastrado!');
    await carregarUsuarios();
}

async function alternarStatusUsuario(id, ativo) {
    const { error } = await sb.from('usuarios').update({ ativo }).eq('id', id);
    if (error) {
        showToast('Erro ao alterar status.', 'error');
        return;
    }
    showToast('Status atualizado!');
    await carregarUsuarios();
}
