// ============================================================================
// GPD - PROJETO F | MODO CAMPO + DETALHES COMPARTILHADOS (v3)
// ============================================================================
let MATERIAIS_STATE = {};
let NODE_PODE_EDITAR = false;

function fecharModal(id) {
    document.getElementById(id).classList.add('hidden');
}

async function carregarPainelCampo() {
    const { data, error } = await sb
        .from('nodes')
        .select('*')
        .order('aberto_em', { ascending: false });

    if (error) {
        showToast('Erro ao carregar atividades.', 'error');
        return;
    }
    APP.nodes = data || [];
    atualizarDatalistsDinamicos(APP.nodes);
    renderizarListaCampo();
}

function renderizarListaCampo() {
    const busca = (document.getElementById('campo-busca')?.value || '').toUpperCase().trim();
    const projeto = document.getElementById('campo-filtro-projeto')?.value || 'TODOS';
    const status = document.getElementById('campo-filtro-status')?.value || 'TODOS';
    const container = document.getElementById('campo-lista-nodes');

    const filtrados = APP.nodes.filter(n => {
        if (projeto !== 'TODOS' && n.projeto !== projeto) return false;
        if (status !== 'TODOS' && n.status !== status) return false;
        if (busca) {
            const texto = `${n.node} ${n.lider_equipe} ${n.epo} ${n.cidade} ${n.projeto} ${n.fiscal_nome}`.toUpperCase();
            if (!texto.includes(busca)) return false;
        }
        return true;
    });

    if (!filtrados.length) {
        container.innerHTML = `<div class="col-span-full bg-white p-8 rounded-xl text-center text-slate-400 text-sm">Nenhum NODE OU SAR encontrado.</div>`;
        return;
    }

    container.innerHTML = filtrados.map(n => {
        const dias = calcularDiasAberto(n.aberto_em, n.concluido_em);
        const statusBadge = n.status === 'CONCLUIDA'
            ? `<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">FINALIZADO</span>`
            : `<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">EM ANDAMENTO</span>`;

        const tipoLabel = n.projeto === 'PROJETO F' ? 'NODE (PROJETO F)' : 'SAR (SAR MDU)';

        return `
        <div class="bg-white rounded-xl shadow-sm border border-slate-200 border-t-4 border-t-blue-700 p-4 flex flex-col justify-between gap-3">
            <div>
                <div class="flex justify-between items-start gap-2">
                    <div>
                        <h3 class="text-base font-extrabold text-blue-950">${n.node}</h3>
                        <p class="text-xs font-semibold text-blue-700">${tipoLabel} • ${n.cidade}</p>
                    </div>
                    <div class="flex flex-col items-end gap-1">
                        ${statusBadge}
                        ${badgeDias(dias, n.status)}
                    </div>
                </div>
                <div class="mt-3 text-xs text-slate-600 space-y-1">
                    <p><strong>Líder:</strong> ${n.lider_equipe} | <strong>EPO:</strong> ${n.epo}</p>
                    <p><strong>Aberto em:</strong> ${formatarDataHora(n.aberto_em)} por ${n.fiscal_nome}</p>
                </div>
            </div>
            <button onclick="abrirDetalhesNode('${n.id}')"
                class="w-full py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-bold rounded-lg transition">
                ${n.status === 'CONCLUIDA' ? 'Visualizar Materiais e Registros' : 'Lançar Materiais / Registros'}
            </button>
        </div>`;
    }).join('');
}

function abrirModalNode(nodeId = null) {
    const titulo = document.getElementById('modal-node-titulo');
    document.getElementById('node-edit-id').value = nodeId || '';

    if (nodeId) {
        const n = APP.nodes.find(x => x.id === nodeId);
        if (!n) return;
        titulo.textContent = `Editar NODE OU SAR: ${n.node}`;
        document.getElementById('node-codigo').value = n.node;
        document.getElementById('node-projeto').value = n.projeto;
        document.getElementById('node-cidade').value = n.cidade;
        document.getElementById('node-lider').value = n.lider_equipe;
        document.getElementById('node-epo').value = n.epo;
    } else {
        titulo.textContent = APP.user.perfil === 'CAMPO' ? 'Abrir NODE OU SAR' : 'Incluir NODE OU SAR (Gestão)';
        document.getElementById('node-codigo').value = '';
        document.getElementById('node-projeto').value = 'PROJETO F';
        document.getElementById('node-cidade').value = 'RIO DE JANEIRO';
        document.getElementById('node-lider').value = '';
        document.getElementById('node-epo').value = 'PROCISA';
    }
    document.getElementById('modal-node').classList.remove('hidden');
}

async function salvarNode(e) {
    e.preventDefault();
    const editId = document.getElementById('node-edit-id').value;
    const payload = {
        node: document.getElementById('node-codigo').value.trim().toUpperCase(),
        projeto: document.getElementById('node-projeto').value,
        cidade: document.getElementById('node-cidade').value.trim().toUpperCase(),
        lider_equipe: document.getElementById('node-lider').value.trim().toUpperCase(),
        epo: document.getElementById('node-epo').value.trim().toUpperCase(),
        atualizado_em: new Date().toISOString()
    };

    try {
        if (editId) {
            const antes = APP.nodes.find(x => x.id === editId);
            const { error } = await sb.from('nodes').update(payload).eq('id', editId);
            if (error) throw error;
            await registrarAuditoria({
                nodeId: editId, nodeCodigo: payload.node, acao: 'EDICAO_GESTAO',
                resumo: `Cabeçalho de ${payload.node} editado.`, antes, depois: payload
            });
            showToast('Registro atualizado!');
        } else {
            const novo = { ...payload, status: 'EM_ANDAMENTO', fiscal_id: APP.user.id, fiscal_nome: APP.user.nome };
            const { data, error } = await sb.from('nodes').insert([novo]).select().single();
            if (error) throw error;
            await registrarAuditoria({
                nodeId: data.id, nodeCodigo: data.node,
                acao: APP.user.perfil === 'CAMPO' ? 'ABERTURA' : 'INCLUSAO_GESTAO',
                resumo: `Atividade aberta para ${data.node} (${data.projeto} - ${data.cidade}).`, depois: data
            });
            showToast(`${data.node} aberto com sucesso!`);
        }

        fecharModal('modal-node');
        if (APP.user.perfil !== 'CAMPO' && APP.modoAtualOperador === 'GESTAO') await carregarPainelGestao();
        else await carregarPainelCampo();
    } catch (err) {
        console.error(err);
        showToast('Erro ao salvar.', 'error');
    }
}

// ============================================================================
// DETALHES DO NODE (GESTÃO ABRE SOMENTE LEITURA DOS ITENS DO FISCAL)
// ============================================================================
async function abrirDetalhesNode(nodeId) {
    APP.nodeAtualId = nodeId;
    const node = APP.nodes.find(x => x.id === nodeId);
    if (!node) return;

    const isVisaoGestao = APP.user.perfil !== 'CAMPO' && APP.modoAtualOperador === 'GESTAO';

    // No Modo Gestão, abre sempre em modo visualização (apenas itens informados pelo fiscal)
    // No Modo Campo, permite editar se estiver EM_ANDAMENTO
    NODE_PODE_EDITAR = isVisaoGestao ? false : (node.status === 'EM_ANDAMENTO');

    document.getElementById('det-titulo').textContent = `NODE/ID: ${node.node}`;
    document.getElementById('det-subtitulo').textContent =
        `${node.projeto} • ${node.cidade} • Líder: ${node.lider_equipe} • EPO: ${node.epo}`;

    document.getElementById('det-status-badge').innerHTML = node.status === 'CONCLUIDA'
        ? `<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">CONCLUÍDA</span>`
        : `<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">EM ANDAMENTO</span>`;

    // Botão "Editar Materiais" visível apenas para Gestão quando estiver em modo visualização
    document.getElementById('btn-habilitar-edicao-mat').classList.toggle('hidden', !isVisaoGestao);

    atualizarControlesEdicaoModal(isVisaoGestao);

    const isGestaoPerfil = APP.user.perfil === 'MASTER' || APP.user.perfil === 'OPERADOR';
    const footer = document.getElementById('det-footer');
    let botoes = `<span class="text-xs text-slate-500">Aberto em ${formatarDataHora(node.aberto_em)}</span><div class="flex gap-2">`;
    if (node.status === 'EM_ANDAMENTO') {
        botoes += `<button onclick="concluirNode('${node.id}')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow">Concluir e Validar Obra</button>`;
    } else if (isGestaoPerfil) {
        botoes += `<button onclick="reabrirNode('${node.id}')" class="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-900 text-xs font-bold rounded-lg shadow">Reabrir Atividade</button>`;
    }
    botoes += `<button onclick="fecharModal('modal-detalhes')" class="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold rounded-lg">Fechar</button></div>`;
    footer.innerHTML = botoes;

    trocarAbaDetalhes('materiais');
    document.getElementById('modal-detalhes').classList.remove('hidden');

    await carregarEstoqueAtivo();
    await Promise.all([carregarMateriaisDoNode(nodeId), carregarRegistrosDoNode(nodeId)]);
}

function atualizarControlesEdicaoModal(forcarApenasMarcados = false) {
    const filtroInput = document.getElementById('mat-filtro-lista');
    const apenasMarcados = document.getElementById('mat-apenas-marcados');
    if (filtroInput) filtroInput.value = '';
    if (apenasMarcados) apenasMarcados.checked = forcarApenasMarcados || !NODE_PODE_EDITAR;

    document.getElementById('btn-salvar-materiais').classList.toggle('hidden', !NODE_PODE_EDITAR);
    document.getElementById('box-select-rapido')?.classList.toggle('hidden', !NODE_PODE_EDITAR);
    document.getElementById('lbl-apenas-marcados')?.classList.toggle('hidden', !NODE_PODE_EDITAR);
    document.getElementById('form-add-registro').classList.toggle('hidden', !NODE_PODE_EDITAR);
}

function habilitarEdicaoMateriaisGestao() {
    NODE_PODE_EDITAR = true;
    document.getElementById('btn-habilitar-edicao-mat').classList.add('hidden');
    atualizarControlesEdicaoModal(false);
    renderizarTabelaMateriais();
    showToast('Modo edição habilitado. Você já pode inserir ou alterar materiais.', 'info');
}

function trocarAbaDetalhes(aba) {
    APP.abaModalAtual = aba;
    const isMat = aba === 'materiais';
    document.getElementById('det-conteudo-materiais').classList.toggle('hidden', !isMat);
    document.getElementById('det-conteudo-registros').classList.toggle('hidden', isMat);
    document.getElementById('det-tab-materiais').className = isMat
        ? 'px-4 py-2 text-sm font-bold border-b-2 border-blue-700 text-blue-800'
        : 'px-4 py-2 text-sm font-semibold border-b-2 border-transparent text-slate-500 hover:text-slate-800';
    document.getElementById('det-tab-registros').className = !isMat
        ? 'px-4 py-2 text-sm font-bold border-b-2 border-blue-700 text-blue-800'
        : 'px-4 py-2 text-sm font-semibold border-b-2 border-transparent text-slate-500 hover:text-slate-800';
}

// ============================================================================
// MATERIAIS PRÉ-CARREGADOS + LISTA SUSPENSA + CRUZAMENTO DE ESTOQUE
// ============================================================================
async function carregarMateriaisDoNode(nodeId) {
    const { data, error } = await sb.from('node_materiais').select('*').eq('node_id', nodeId);
    if (error) {
        showToast('Erro ao carregar materiais.', 'error');
        return;
    }

    const salvosMap = {};
    (data || []).forEach(item => { salvosMap[item.cod_sap] = item; });

    MATERIAIS_STATE = {};
    APP.catalogo.forEach(cat => {
        const salvo = salvosMap[cat.cod_sap];
        MATERIAIS_STATE[cat.cod_sap] = {
            id_salvo: salvo?.id || null,
            ja_salvo: Boolean(salvo),
            planilha_id: salvo?.planilha_id || null,
            alerta_estoque_zerado: salvo?.alerta_estoque_zerado || false,
            cod_sap: cat.cod_sap,
            material: cat.material,
            marcado: Boolean(salvo),
            local_descarga: salvo?.local_descarga || cat.local_descarga || '618414',
            qtd_consumo: salvo ? String(salvo.qtd_consumo) : '',
            qtd_descarte: (salvo && salvo.qtd_descarte !== null && salvo.qtd_descarte !== undefined) ? String(salvo.qtd_descarte) : ''
        };
    });

    atualizarContadorMarcados();
    popularDropdownMateriais();
    renderizarTabelaMateriais();
}

function atualizarContadorMarcados() {
    const total = Object.values(MATERIAIS_STATE).filter(m => m.marcado).length;
    const el = document.getElementById('mat-contador-marcados');
    if (el) el.textContent = total;
}

function popularDropdownMateriais() {
    const sel = document.getElementById('mat-select-rapido');
    if (!sel) return;
    const itens = Object.values(MATERIAIS_STATE).sort((a, b) => a.material.localeCompare(b.material));
    sel.innerHTML = `<option value="">-- Escolha um material (Cód. SAP - Descrição) --</option>` +
        itens.map(m => `<option value="${m.cod_sap}">${m.marcado ? '✓ ' : ''}${m.cod_sap} - ${m.material}</option>`).join('');
}

function selecionarMaterialDropdown(codSap) {
    if (!codSap || !MATERIAIS_STATE[codSap]) return;
    MATERIAIS_STATE[codSap].marcado = true;
    const filtro = document.getElementById('mat-filtro-lista');
    if (filtro) filtro.value = '';
    atualizarContadorMarcados();
    popularDropdownMateriais();
    renderizarTabelaMateriais();
    document.getElementById('mat-select-rapido').value = '';

    setTimeout(() => {
        const row = document.getElementById(`row-mat-${codSap}`);
        if (row) {
            row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            const inputConsumo = row.querySelector('input[type="number"]');
            if (inputConsumo) inputConsumo.focus();
        }
    }, 50);
}

function onToggleMaterial(codSap, checked) {
    const item = MATERIAIS_STATE[codSap];
    if (!item) return;

    if (!checked && item.ja_salvo && APP.user.perfil !== 'MASTER') {
        showToast('Apenas o perfil MASTER pode excluir materiais já salvos.', 'warn');
        const chk = document.getElementById(`chk-mat-${codSap}`);
        if (chk) chk.checked = true;
        return;
    }

    item.marcado = checked;
    atualizarContadorMarcados();
    popularDropdownMateriais();
    document.getElementById(`row-mat-${codSap}`)?.classList.toggle('bg-blue-50/70', checked);
}

function onChangeCampoMaterial(codSap, campo, valor) {
    if (!MATERIAIS_STATE[codSap]) return;
    MATERIAIS_STATE[codSap][campo] = valor;

    if ((campo === 'qtd_consumo' || campo === 'qtd_descarte') && valor.trim() !== '' && !MATERIAIS_STATE[codSap].marcado) {
        MATERIAIS_STATE[codSap].marcado = true;
        const chk = document.getElementById(`chk-mat-${codSap}`);
        if (chk) chk.checked = true;
        document.getElementById(`row-mat-${codSap}`)?.classList.add('bg-blue-50/70');
        atualizarContadorMarcados();
        popularDropdownMateriais();
    }
}

function renderizarTabelaMateriais() {
    const busca = (document.getElementById('mat-filtro-lista')?.value || '').toUpperCase().trim();
    const apenasMarcados = document.getElementById('mat-apenas-marcados')?.checked || false;
    const tbody = document.getElementById('det-tbody-materiais');
    const isGestao = APP.user.perfil === 'MASTER' || APP.user.perfil === 'OPERADOR';

    const lista = Object.values(MATERIAIS_STATE)
        .filter(item => {
            if (apenasMarcados && !item.marcado) return false;
            if (busca && !`${item.cod_sap} ${item.material}`.toUpperCase().includes(busca)) return false;
            return true;
        })
        .sort((a, b) => Number(b.marcado) - Number(a.marcado) || a.material.localeCompare(b.material));

    if (!lista.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="px-3 py-6 text-center text-slate-400">Nenhum material informado até o momento.</td></tr>`;
        return;
    }

    const dis = NODE_PODE_EDITAR ? '' : 'disabled';

    tbody.innerHTML = lista.map(item => {
        const est = APP.estoqueAtualMap[item.cod_sap];
        let infoEstoque = '<span class="text-slate-400">-</span>';
        if (APP.planilhaAtiva) {
            if (!est || est.saldo <= 0) {
                infoEstoque = isGestao
                    ? `<span class="px-2 py-0.5 rounded bg-orange-100 text-orange-800 font-bold">Zerado (${est ? est.saldo : 0})</span>`
                    : `<span class="text-slate-400">Sem saldo</span>`;
            } else {
                infoEstoque = `<span class="text-emerald-700 font-semibold">Disp: ${est.saldo}</span>`;
            }
        }
        if (item.alerta_estoque_zerado && isGestao) {
            infoEstoque = `<span class="px-2 py-0.5 rounded bg-red-100 text-red-700 font-bold">⚠ Informado c/ Estoque Zerado</span>`;
        }

        return `
        <tr id="row-mat-${item.cod_sap}" class="hover:bg-slate-50 ${item.marcado ? 'bg-blue-50/70' : ''}">
            <td class="px-3 py-2 text-center">
                <input id="chk-mat-${item.cod_sap}" type="checkbox" ${item.marcado ? 'checked' : ''} ${dis}
                    onchange="onToggleMaterial('${item.cod_sap}', this.checked)"
                    class="w-4 h-4 rounded text-blue-700 cursor-pointer" />
            </td>
            <td class="px-3 py-2 font-mono font-semibold text-slate-800 whitespace-nowrap">${item.cod_sap}</td>
            <td class="px-3 py-2 text-slate-800">${item.material}</td>
            <td class="px-3 py-1.5">
                <input type="text" value="${item.local_descarga}" ${dis}
                    oninput="onChangeCampoMaterial('${item.cod_sap}', 'local_descarga', this.value)"
                    class="w-20 px-2 py-1 border border-slate-300 rounded text-xs bg-white disabled:bg-slate-100" />
            </td>
            <td class="px-3 py-1.5">
                <input type="number" step="any" min="0" placeholder="0" value="${item.qtd_consumo}" ${dis}
                    oninput="onChangeCampoMaterial('${item.cod_sap}', 'qtd_consumo', this.value)"
                    class="w-24 px-2 py-1 border border-slate-300 rounded text-xs bg-white font-semibold disabled:bg-slate-100" />
            </td>
            <td class="px-3 py-1.5">
                <input type="number" step="any" min="0" placeholder="Opcional" value="${item.qtd_descarte}" ${dis}
                    oninput="onChangeCampoMaterial('${item.cod_sap}', 'qtd_descarte', this.value)"
                    class="w-24 px-2 py-1 border border-slate-300 rounded text-xs bg-white disabled:bg-slate-100" />
            </td>
            <td class="px-3 py-2 whitespace-nowrap">${infoEstoque}</td>
        </tr>`;
    }).join('');
}

async function salvarMateriaisLote() {
    if (!NODE_PODE_EDITAR) return;

    const selecionados = Object.values(MATERIAIS_STATE).filter(m => m.marcado);
    for (const item of selecionados) {
        if (item.qtd_consumo === '' || isNaN(parseFloat(item.qtd_consumo)) || parseFloat(item.qtd_consumo) < 0) {
            showToast(`Informe uma Qtd. Consumo válida para o SAP ${item.cod_sap}.`, 'warn');
            return;
        }
    }

    const btn = document.getElementById('btn-salvar-materiais');
    btn.disabled = true;
    btn.textContent = 'Salvando...';

    try {
        await carregarEstoqueAtivo();

        if (APP.user.perfil === 'MASTER') {
            const paraRemover = Object.values(MATERIAIS_STATE).filter(m => m.ja_salvo && !m.marcado && m.id_salvo);
            for (const rem of paraRemover) {
                await sb.from('node_materiais').delete().eq('id', rem.id_salvo);
            }
        }

        for (const item of selecionados) {
            const consumo = parseFloat(item.qtd_consumo);
            const descarte = item.qtd_descarte.trim() === '' ? null : parseFloat(item.qtd_descarte);
            const est = APP.estoqueAtualMap[item.cod_sap];
            const semSaldo = APP.planilhaAtiva ? (!est || est.saldo <= 0) : false;

            if (item.ja_salvo && item.id_salvo) {
                const { error } = await sb.from('node_materiais').update({
                    local_descarga: item.local_descarga.trim() || '618414',
                    qtd_consumo: consumo,
                    qtd_descarte: descarte,
                    atualizado_em: new Date().toISOString()
                }).eq('id', item.id_salvo);
                if (error) throw error;
            } else {
                const { error } = await sb.from('node_materiais').insert([{
                    node_id: APP.nodeAtualId,
                    cod_sap: item.cod_sap,
                    material: item.material,
                    local_descarga: item.local_descarga.trim() || '618414',
                    qtd_consumo: consumo,
                    qtd_descarte: descarte,
                    lancado_por: APP.user.nome,
                    planilha_id: APP.planilhaAtiva?.id || null,
                    alerta_estoque_zerado: semSaldo
                }]);
                if (error) throw error;
            }
        }

        const node = APP.nodes.find(x => x.id === APP.nodeAtualId);
        await registrarAuditoria({
            nodeId: APP.nodeAtualId,
            nodeCodigo: node?.node || '',
            acao: 'MATERIAL_ADD',
            resumo: `Materiais salvos (${selecionados.length} item(ns)) no NODE/ID ${node?.node || ''}.`
        });

        await carregarEstoqueAtivo();
        await carregarMateriaisDoNode(APP.nodeAtualId);
        showToast(`${selecionados.length} material(is) salvo(s) com sucesso!`);
        if (APP.user.perfil !== 'CAMPO' && APP.modoAtualOperador === 'GESTAO') await carregarPainelGestao();
    } catch (err) {
        console.error(err);
        showToast('Erro ao salvar materiais.', 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Salvar Materiais Selecionados';
    }
}

// ============================================================================
// REGISTROS / PENDÊNCIAS COM FOTOS COMPRIMIDAS
// ============================================================================
async function carregarRegistrosDoNode(nodeId) {
    const { data, error } = await sb
        .from('node_registros')
        .select('*')
        .eq('node_id', nodeId)
        .order('criado_em', { ascending: false });

    const container = document.getElementById('det-lista-registros');
    if (error || !data?.length) {
        container.innerHTML = `<p class="text-center text-xs text-slate-400 py-6">Nenhum registro ou pendência lançada.</p>`;
        return;
    }

    container.innerHTML = data.map(r => {
        const badgeTipo = r.tipo === 'PROBLEMA' ? 'bg-red-100 text-red-700'
            : r.tipo === 'PENDENCIA' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-700';

        const fotosHtml = (r.fotos_urls || []).length
            ? `<div class="flex flex-wrap gap-2 mt-2">
                ${r.fotos_urls.map(url => `<a href="${url}" target="_blank" rel="noopener"><img src="${url}" class="w-20 h-20 object-cover rounded-lg border border-slate-300 hover:opacity-80" /></a>`).join('')}
               </div>` : '';

        return `
        <div class="bg-white border border-slate-200 rounded-xl p-3.5">
            <div class="flex justify-between items-center gap-2 mb-1.5">
                <span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${badgeTipo}">${r.tipo}</span>
                <span class="text-[11px] text-slate-400">${formatarDataHora(r.criado_em)} • ${r.criado_por}</span>
            </div>
            <p class="text-sm text-slate-800 whitespace-pre-line">${r.descricao}</p>
            ${fotosHtml}
        </div>`;
    }).join('');
}

async function adicionarRegistroNode(e) {
    e.preventDefault();
    const btn = document.getElementById('btn-salvar-registro');
    const tipo = document.getElementById('reg-tipo').value;
    const descricao = document.getElementById('reg-descricao').value.trim();
    const files = Array.from(document.getElementById('reg-fotos').files || []);
    const node = APP.nodes.find(x => x.id === APP.nodeAtualId);

    btn.disabled = true;
    btn.textContent = files.length ? 'Comprimindo e enviando fotos...' : 'Salvando...';

    try {
        const fotosUrls = [];
        for (const file of files) {
            fotosUrls.push(await uploadFotoRegistro(file, APP.nodeAtualId));
        }

        const payload = { node_id: APP.nodeAtualId, tipo, descricao, fotos_urls: fotosUrls, criado_por: APP.user.nome };
        const { error } = await sb.from('node_registros').insert([payload]);
        if (error) throw error;

        await registrarAuditoria({
            nodeId: APP.nodeAtualId, nodeCodigo: node?.node || '', acao: 'REGISTRO_ADD',
            resumo: `Registro (${tipo}) com ${fotosUrls.length} foto(s): ${descricao.slice(0, 80)}`, depois: payload
        });

        document.getElementById('reg-descricao').value = '';
        document.getElementById('reg-fotos').value = '';
        showToast('Registro salvo com sucesso!');
        await carregarRegistrosDoNode(APP.nodeAtualId);
    } catch (err) {
        console.error(err);
        showToast('Erro ao salvar registro/fotos.', 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Salvar Registro';
    }
}

async function concluirNode(nodeId) {
    const node = APP.nodes.find(x => x.id === nodeId);
    if (!confirm(`Confirmar conclusão e validação completa de ${node?.node}?`)) return;

    const agora = new Date().toISOString();
    const { error } = await sb.from('nodes').update({
        status: 'CONCLUIDA', concluido_em: agora, validado_por: APP.user.nome, atualizado_em: agora
    }).eq('id', nodeId);

    if (error) return showToast('Erro ao concluir.', 'error');

    await registrarAuditoria({
        nodeId, nodeCodigo: node?.node || '', acao: 'CONCLUSAO',
        resumo: `Obra ${node?.node} concluída e validada por ${APP.user.nome}.`
    });

    showToast(`${node?.node} concluído e validado!`);
    fecharModal('modal-detalhes');
    if (APP.user.perfil !== 'CAMPO' && APP.modoAtualOperador === 'GESTAO') await carregarPainelGestao();
    else await carregarPainelCampo();
}
