// ============================================================================
// GPD - PROJETO F | MODO CAMPO + DETALHES COMPARTILHADOS DE NODE
// ============================================================================

function fecharModal(id) {
    document.getElementById(id).classList.add('hidden');
}

async function carregarPainelCampo() {
    const { data, error } = await sb
        .from('nodes')
        .select('*')
        .order('aberto_em', { ascending: false });

    if (error) {
        showToast('Erro ao carregar NODES.', 'error');
        return;
    }
    APP.nodes = data || [];
    atualizarDatalistsDinamicos(APP.nodes);
    renderizarListaCampo();
}

function renderizarListaCampo() {
    const busca = (document.getElementById('campo-busca')?.value || '').toUpperCase().trim();
    const status = document.getElementById('campo-filtro-status')?.value || 'TODOS';
    const container = document.getElementById('campo-lista-nodes');

    const filtrados = APP.nodes.filter(n => {
        if (status !== 'TODOS' && n.status !== status) return false;
        if (busca) {
            const texto = `${n.node} ${n.lider_equipe} ${n.epo} ${n.cidade} ${n.projeto}`.toUpperCase();
            if (!texto.includes(busca)) return false;
        }
        return true;
    });

    if (!filtrados.length) {
        container.innerHTML = `<div class="col-span-full bg-white p-8 rounded-xl text-center text-slate-400 text-sm">Nenhum NODE encontrado.</div>`;
        return;
    }

    container.innerHTML = filtrados.map(n => {
        const dias = calcularDiasAberto(n.aberto_em, n.concluido_em);
        const statusBadge = n.status === 'CONCLUIDA'
            ? `<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">CONCLUÍDA</span>`
            : `<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">EM ANDAMENTO</span>`;

        return `
        <div class="bg-white rounded-xl shadow-sm border border-slate-200 p-4 flex flex-col justify-between gap-3">
            <div>
                <div class="flex justify-between items-start gap-2">
                    <div>
                        <h3 class="text-base font-extrabold text-slate-900">${n.node}</h3>
                        <p class="text-xs font-semibold text-indigo-700">${n.projeto} • ${n.cidade}</p>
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
                class="w-full py-2 bg-slate-900 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition">
                ${n.status === 'CONCLUIDA' ? 'Visualizar Materiais e Registros' : 'Lançar Materiais / Registros'}
            </button>
        </div>`;
    }).join('');
}

// ============================================================================
// ABRIR / EDITAR CABEÇALHO DO NODE
// ============================================================================
function abrirModalNode(nodeId = null) {
    const titulo = document.getElementById('modal-node-titulo');
    document.getElementById('node-edit-id').value = nodeId || '';

    if (nodeId) {
        const n = APP.nodes.find(x => x.id === nodeId);
        if (!n) return;
        titulo.textContent = `Editar NODE: ${n.node}`;
        document.getElementById('node-codigo').value = n.node;
        document.getElementById('node-projeto').value = n.projeto;
        document.getElementById('node-cidade').value = n.cidade;
        document.getElementById('node-lider').value = n.lider_equipe;
        document.getElementById('node-epo').value = n.epo;
    } else {
        titulo.textContent = APP.user.perfil === 'GESTAO' ? 'Incluir NODE (Gestão)' : 'Abrir Novo NODE';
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
                nodeId: editId,
                nodeCodigo: payload.node,
                acao: 'EDICAO_GESTAO',
                resumo: `Cabeçalho do NODE ${payload.node} editado.`,
                antes,
                depois: payload
            });
            showToast('NODE atualizado com sucesso!');
        } else {
            const novo = {
                ...payload,
                status: 'EM_ANDAMENTO',
                fiscal_id: APP.user.id,
                fiscal_nome: APP.user.nome
            };
            const { data, error } = await sb.from('nodes').insert([novo]).select().single();
            if (error) throw error;

            await registrarAuditoria({
                nodeId: data.id,
                nodeCodigo: data.node,
                acao: APP.user.perfil === 'GESTAO' ? 'INCLUSAO_GESTAO' : 'ABERTURA',
                resumo: `Atividade aberta para o NODE ${data.node} (${data.projeto} - ${data.cidade}).`,
                depois: data
            });
            showToast(`NODE ${data.node} aberto com sucesso!`);
        }

        fecharModal('modal-node');
        if (APP.user.perfil === 'GESTAO') await carregarPainelGestao();
        else await carregarPainelCampo();
    } catch (err) {
        console.error(err);
        showToast('Erro ao salvar NODE.', 'error');
    }
}

// ============================================================================
// DETALHES DO NODE (MATERIAIS + REGISTROS + CONCLUSÃO)
// ============================================================================
async function abrirDetalhesNode(nodeId) {
    APP.nodeAtualId = nodeId;
    const node = APP.nodes.find(x => x.id === nodeId);
    if (!node) return;

    const podeEditar = APP.user.perfil === 'GESTAO' || node.status === 'EM_ANDAMENTO';

    document.getElementById('det-titulo').textContent = `NODE ${node.node}`;
    document.getElementById('det-subtitulo').textContent =
        `${node.projeto} • ${node.cidade} • Líder: ${node.lider_equipe} • EPO: ${node.epo}`;

    const badge = document.getElementById('det-status-badge');
    badge.innerHTML = node.status === 'CONCLUIDA'
        ? `<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">CONCLUÍDA</span>`
        : `<span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">EM ANDAMENTO</span>`;

    // Mostra/oculta formulários conforme permissão
    document.getElementById('form-add-material').classList.toggle('hidden', !podeEditar);
    document.getElementById('form-add-registro').classList.toggle('hidden', !podeEditar);

    // Rodapé com botões de conclusão / reabertura
    const footer = document.getElementById('det-footer');
    let botoes = `<span class="text-xs text-slate-500">Aberto em ${formatarDataHora(node.aberto_em)}</span><div class="flex gap-2">`;
    if (node.status === 'EM_ANDAMENTO') {
        botoes += `<button onclick="concluirNode('${node.id}')" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow">Concluir e Validar Obra</button>`;
    } else if (APP.user.perfil === 'GESTAO') {
        botoes += `<button onclick="reabrirNode('${node.id}')" class="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-900 text-xs font-bold rounded-lg shadow">Reabrir Atividade</button>`;
    }
    botoes += `<button onclick="fecharModal('modal-detalhes')" class="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold rounded-lg">Fechar</button></div>`;
    footer.innerHTML = botoes;

    trocarAbaDetalhes('materiais');
    document.getElementById('modal-detalhes').classList.remove('hidden');

    await Promise.all([
        carregarMateriaisDoNode(nodeId, podeEditar),
        carregarRegistrosDoNode(nodeId)
    ]);
}

function trocarAbaDetalhes(aba) {
    APP.abaModalAtual = aba;
    const isMat = aba === 'materiais';
    document.getElementById('det-conteudo-materiais').classList.toggle('hidden', !isMat);
    document.getElementById('det-conteudo-registros').classList.toggle('hidden', isMat);

    document.getElementById('det-tab-materiais').className = isMat
        ? 'px-4 py-2 text-sm font-semibold border-b-2 border-indigo-600 text-indigo-700'
        : 'px-4 py-2 text-sm font-semibold border-b-2 border-transparent text-slate-500 hover:text-slate-800';

    document.getElementById('det-tab-registros').className = !isMat
        ? 'px-4 py-2 text-sm font-semibold border-b-2 border-indigo-600 text-indigo-700'
        : 'px-4 py-2 text-sm font-semibold border-b-2 border-transparent text-slate-500 hover:text-slate-800';
}

async function carregarMateriaisDoNode(nodeId, podeEditar) {
    const { data, error } = await sb
        .from('node_materiais')
        .select('*')
        .eq('node_id', nodeId)
        .order('criado_em', { ascending: false });

    const tbody = document.getElementById('det-tbody-materiais');
    if (error || !data?.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="px-3 py-6 text-center text-slate-400">Nenhum material lançado neste NODE.</td></tr>`;
        return;
    }

    tbody.innerHTML = data.map(item => `
        <tr class="hover:bg-slate-50">
            <td class="px-3 py-2 font-mono font-semibold">${item.cod_sap}</td>
            <td class="px-3 py-2">${item.material}</td>
            <td class="px-3 py-2">${item.local_descarga}</td>
            <td class="px-3 py-2 text-right font-bold text-slate-900">${item.qtd_consumo}</td>
            <td class="px-3 py-2 text-right text-slate-600">${item.qtd_descarte ?? '-'}</td>
            <td class="px-3 py-2 text-right">
                ${podeEditar ? `<button onclick="removerMaterialNode('${item.id}', '${item.cod_sap}')" class="text-red-600 hover:underline font-semibold">Remover</button>` : '-'}
            </td>
        </tr>
    `).join('');
}

async function adicionarMaterialNode(e) {
    e.preventDefault();
    const buscaVal = document.getElementById('mat-busca').value.trim();
    const codSapExtraido = buscaVal.split(' - ')[0].trim();
    const itemCat = APP.catalogo.find(m => m.cod_sap === codSapExtraido || m.material.toUpperCase() === buscaVal.toUpperCase());

    if (!itemCat) {
        showToast('Selecione um material válido da lista SAP.', 'warn');
        return;
    }

    const descarga = document.getElementById('mat-descarga').value.trim() || itemCat.local_descarga || '618414';
    const consumo = parseFloat(document.getElementById('mat-consumo').value);
    const descarteRaw = document.getElementById('mat-descarte').value.trim();
    const descarte = descarteRaw === '' ? null : parseFloat(descarteRaw);

    const node = APP.nodes.find(x => x.id === APP.nodeAtualId);

    const payload = {
        node_id: APP.nodeAtualId,
        cod_sap: itemCat.cod_sap,
        material: itemCat.material,
        local_descarga: descarga,
        qtd_consumo: consumo,
        qtd_descarte: descarte,
        lancado_por: APP.user.nome
    };

    const { error } = await sb.from('node_materiais').insert([payload]);
    if (error) {
        console.error(error);
        showToast('Erro ao adicionar material.', 'error');
        return;
    }

    await registrarAuditoria({
        nodeId: APP.nodeAtualId,
        nodeCodigo: node?.node || '',
        acao: 'MATERIAL_ADD',
        resumo: `Adicionado SAP ${itemCat.cod_sap} (${itemCat.material}) | Consumo: ${consumo}${descarte !== null ? ` | Descarte: ${descarte}` : ''}`,
        depois: payload
    });

    document.getElementById('mat-busca').value = '';
    document.getElementById('mat-consumo').value = '';
    document.getElementById('mat-descarte').value = '';
    showToast('Material lançado!');
    await carregarMateriaisDoNode(APP.nodeAtualId, true);
}

async function removerMaterialNode(itemId, codSap) {
    if (!confirm(`Remover o material SAP ${codSap}?`)) return;
    const node = APP.nodes.find(x => x.id === APP.nodeAtualId);

    const { error } = await sb.from('node_materiais').delete().eq('id', itemId);
    if (error) {
        showToast('Erro ao remover material.', 'error');
        return;
    }

    await registrarAuditoria({
        nodeId: APP.nodeAtualId,
        nodeCodigo: node?.node || '',
        acao: 'MATERIAL_DEL',
        resumo: `Removido material SAP ${codSap} do NODE ${node?.node || ''}.`
    });

    showToast('Material removido.');
    await carregarMateriaisDoNode(APP.nodeAtualId, true);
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
        container.innerHTML = `<p class="text-center text-xs text-slate-400 py-6">Nenhum registro ou pendência lançada neste NODE.</p>`;
        return;
    }

    container.innerHTML = data.map(r => {
        const badgeTipo = r.tipo === 'PROBLEMA'
            ? 'bg-red-100 text-red-700'
            : r.tipo === 'PENDENCIA'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-blue-100 text-blue-700';

        const fotosHtml = (r.fotos_urls || []).length
            ? `<div class="flex flex-wrap gap-2 mt-2">
                ${r.fotos_urls.map(url => `
                    <a href="${url}" target="_blank" rel="noopener">
                        <img src="${url}" class="w-20 h-20 object-cover rounded-lg border border-slate-300 hover:opacity-80" />
                    </a>`).join('')}
               </div>`
            : '';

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
            const url = await uploadFotoRegistro(file, APP.nodeAtualId);
            fotosUrls.push(url);
        }

        const payload = {
            node_id: APP.nodeAtualId,
            tipo,
            descricao,
            fotos_urls: fotosUrls,
            criado_por: APP.user.nome
        };

        const { error } = await sb.from('node_registros').insert([payload]);
        if (error) throw error;

        await registrarAuditoria({
            nodeId: APP.nodeAtualId,
            nodeCodigo: node?.node || '',
            acao: 'REGISTRO_ADD',
            resumo: `Registro (${tipo}) adicionado com ${fotosUrls.length} foto(s): ${descricao.slice(0, 80)}`,
            depois: payload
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

// ============================================================================
// CONCLUIR E VALIDAR OBRA
// ============================================================================
async function concluirNode(nodeId) {
    const node = APP.nodes.find(x => x.id === nodeId);
    if (!confirm(`Confirmar conclusão e validação completa do NODE ${node?.node}?`)) return;

    const agora = new Date().toISOString();
    const { error } = await sb
        .from('nodes')
        .update({
            status: 'CONCLUIDA',
            concluido_em: agora,
            validado_por: APP.user.nome,
            atualizado_em: agora
        })
        .eq('id', nodeId);

    if (error) {
        showToast('Erro ao concluir NODE.', 'error');
        return;
    }

    await registrarAuditoria({
        nodeId,
        nodeCodigo: node?.node || '',
        acao: 'CONCLUSAO',
        resumo: `Obra do NODE ${node?.node} concluída e validada por ${APP.user.nome}.`
    });

    showToast(`NODE ${node?.node} concluído e validado!`);
    fecharModal('modal-detalhes');
    if (APP.user.perfil === 'GESTAO') await carregarPainelGestao();
    else await carregarPainelCampo();
}
