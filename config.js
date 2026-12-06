// ============================================================================
// GPD - PROJETO F | CONFIGURAÇÃO E UTILITÁRIOS GLOBAIS (v3 - Estilo GPD)
// ============================================================================
const SUPABASE_URL = 'https://tprpbziznxgikiehkozg.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_KS4-HKyXlz1zxCPoRtInRA_DetVS5IA';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const APP = {
    user: null,
    catalogo: [],
    nodes: [],
    planilhas: [],
    planilhaAtiva: null,
    estoqueAtualMap: {},
    cidadesSugeridas: ['RIO DE JANEIRO', 'NITEROI', 'SAO GONCALO', 'DUQUE DE CAXIAS', 'NOVA IGUACU', 'CAMPOS DOS GOYTACAZES'],
    eposSugeridas: ['PROCISA'],
    nodeAtualId: null,
    abaModalAtual: 'materiais',
    modoAtualOperador: 'GESTAO'
};

// ============================================================================
// TOAST / FEEDBACK VISUAL
// ============================================================================
function showToast(msg, type = 'success') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    const colors = {
        success: 'bg-emerald-600 text-white',
        error: 'bg-red-600 text-white',
        info: 'bg-blue-700 text-white',
        warn: 'bg-amber-500 text-slate-900'
    };
    el.className = `${colors[type] || colors.info} px-4 py-3 rounded-lg shadow-lg text-sm font-medium flex items-center gap-2 transition-all duration-300`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
        el.classList.add('opacity-0', 'translate-y-2');
        setTimeout(() => el.remove(), 300);
    }, 4000);
}

// ============================================================================
// HELPERS DE DATA E DIAS
// ============================================================================
function calcularDiasAberto(abertoEm, concluidoEm = null) {
    if (!abertoEm) return 0;
    const inicio = new Date(abertoEm);
    const fim = concluidoEm ? new Date(concluidoEm) : new Date();
    return Math.floor(Math.max(0, fim - inicio) / (1000 * 60 * 60 * 24));
}

function formatarDataHora(iso) {
    if (!iso) return '-';
    return new Date(iso).toLocaleString('pt-BR', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
    });
}

function badgeDias(dias, status) {
    if (status === 'CONCLUIDA') return `<span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">${dias}d (fechado)</span>`;
    if (dias >= 7) return `<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">${dias} dias</span>`;
    if (dias >= 3) return `<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">${dias} dias</span>`;
    return `<span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">${dias} ${dias === 1 ? 'dia' : 'dias'}</span>`;
}

// ============================================================================
// COMPRESSÃO DE IMAGEM (PADRÃO GPD)
// ============================================================================
async function comprimirImagem(file, maxWidth = 1280, quality = 0.72) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Erro ao ler imagem.'));
        reader.onload = (e) => {
            const img = new Image();
            img.onerror = () => reject(new Error('Arquivo não é uma imagem válida.'));
            img.onload = () => {
                let width = img.width;
                let height = img.height;
                if (width > maxWidth) {
                    height = Math.round((height * maxWidth) / width);
                    width = maxWidth;
                }
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                canvas.getContext('2d').drawImage(img, 0, 0, width, height);
                canvas.toBlob(
                    (blob) => blob ? resolve(blob) : reject(new Error('Falha ao comprimir.')),
                    'image/jpeg',
                    quality
                );
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}

async function uploadFotoRegistro(file, nodeId) {
    const blob = await comprimirImagem(file);
    const fileName = `${nodeId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
    const { error } = await sb.storage.from('registros-fotos').upload(fileName, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) throw error;
    const { data } = sb.storage.from('registros-fotos').getPublicUrl(fileName);
    return data.publicUrl;
}

// ============================================================================
// AUDITORIA
// ============================================================================
async function registrarAuditoria({ nodeId = null, nodeCodigo = '', acao, resumo, antes = null, depois = null }) {
    if (!APP.user) return;
    const { error } = await sb.from('auditoria').insert([{
        node_id: nodeId,
        node_codigo: nodeCodigo,
        usuario_nome: `${APP.user.nome} (${APP.user.matricula || APP.user.login})`,
        perfil: APP.user.perfil,
        acao,
        resumo,
        dados_antes: antes,
        dados_depois: depois
    }]);
    if (error) console.error('Erro auditoria:', error);
}

// ============================================================================
// CATÁLOGO SAP E POSIÇÃO DE ESTOQUE ATIVA
// ============================================================================
async function carregarCatalogo() {
    const { data, error } = await sb
        .from('catalogo_materiais')
        .select('*')
        .eq('ativo', true)
        .order('material', { ascending: true });

    if (error) {
        showToast('Erro ao carregar catálogo SAP.', 'error');
        return;
    }
    APP.catalogo = data || [];
}

async function carregarEstoqueAtivo() {
    const { data: planilhas } = await sb
        .from('estoque_planilhas')
        .select('*')
        .order('criado_em', { ascending: false });

    APP.planilhas = planilhas || [];
    APP.planilhaAtiva = APP.planilhas.find(p => p.ativa) || APP.planilhas[0] || null;
    APP.estoqueAtualMap = {};

    if (!APP.planilhaAtiva) return;

    const [{ data: posicoes }, { data: baixas }] = await Promise.all([
        sb.from('estoque_posicoes').select('*').eq('planilha_id', APP.planilhaAtiva.id),
        sb.from('node_materiais').select('cod_sap, qtd_consumo, qtd_descarte').eq('planilha_id', APP.planilhaAtiva.id)
    ]);

    const baixasMap = {};
    (baixas || []).forEach(b => {
        const total = (Number(b.qtd_consumo) || 0) + (Number(b.qtd_descarte) || 0);
        baixasMap[b.cod_sap] = (baixasMap[b.cod_sap] || 0) + total;
    });

    (posicoes || []).forEach(p => {
        const qtdPlan = Number(p.qtd_planilha) || 0;
        const qtdBaixa = baixasMap[p.cod_sap] || 0;
        APP.estoqueAtualMap[p.cod_sap] = {
            qtd_planilha: qtdPlan,
            qtd_anterior: Number(p.qtd_anterior) || 0,
            baixas: qtdBaixa,
            saldo: qtdPlan - qtdBaixa
        };
    });
}

function atualizarDatalistsDinamicos(nodes = []) {
    const cidades = new Set(APP.cidadesSugeridas);
    const epos = new Set(APP.eposSugeridas);
    nodes.forEach(n => {
        if (n.cidade) cidades.add(n.cidade.toUpperCase().trim());
        if (n.epo) epos.add(n.epo.toUpperCase().trim());
    });
    const dlC = document.getElementById('datalist-cidades');
    if (dlC) dlC.innerHTML = [...cidades].sort().map(c => `<option value="${c}"></option>`).join('');
    const dlE = document.getElementById('datalist-epos');
    if (dlE) dlE.innerHTML = [...epos].sort().map(e => `<option value="${e}"></option>`).join('');
}

// ============================================================================
// LOGIN, TELA DE BEM-VINDO E ALTERAÇÃO DE SENHA
// ============================================================================
async function fazerLogin(e) {
    e.preventDefault();
    const credencial = document.getElementById('login-user').value.trim();
    const senha = document.getElementById('login-pass').value.trim();
    const btn = document.getElementById('btn-login');

    btn.disabled = true;
    btn.textContent = 'Entrando...';

    try {
        const { data, error } = await sb
            .from('usuarios')
            .select('*')
            .or(`matricula.eq.${credencial},login.eq.${credencial}`)
            .eq('senha', senha)
            .eq('ativo', true)
            .maybeSingle();

        if (error) throw error;
        if (!data) {
            showToast('Matrícula/Login ou senha inválidos.', 'error');
            return;
        }

        APP.user = data;
        sessionStorage.setItem('gpd_pf_user', JSON.stringify(data));
        await iniciarApp(true);
    } catch (err) {
        console.error(err);
        showToast(`Erro Supabase: ${err.message || 'Falha na conexão'}`, 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = 'Entrar no Sistema';
    }
}

function sairSistema() {
    sessionStorage.removeItem('gpd_pf_user');
    APP.user = null;
    location.reload();
}

function abrirModalMinhaSenha() {
    document.getElementById('minha-senha-atual').value = '';
    document.getElementById('minha-senha-nova').value = '';
    document.getElementById('minha-senha-confirma').value = '';
    document.getElementById('modal-minha-senha').classList.remove('hidden');
}

async function salvarMinhaSenha(e) {
    e.preventDefault();
    const atual = document.getElementById('minha-senha-atual').value.trim();
    const nova = document.getElementById('minha-senha-nova').value.trim();
    const confirma = document.getElementById('minha-senha-confirma').value.trim();

    if (atual !== APP.user.senha) return showToast('Senha atual incorreta.', 'error');
    if (nova.length < 4) return showToast('A nova senha deve ter pelo menos 4 caracteres.', 'warn');
    if (nova !== confirma) return showToast('A confirmação da nova senha não confere.', 'warn');

    const { error } = await sb.from('usuarios').update({ senha: nova }).eq('id', APP.user.id);
    if (error) return showToast('Erro ao alterar senha.', 'error');

    APP.user.senha = nova;
    sessionStorage.setItem('gpd_pf_user', JSON.stringify(APP.user));
    fecharModal('modal-minha-senha');
    showToast('Senha alterada com sucesso!');
}

function alternarVisaoOperador() {
    APP.modoAtualOperador = APP.modoAtualOperador === 'GESTAO' ? 'CAMPO' : 'GESTAO';
    const isGestao = APP.modoAtualOperador === 'GESTAO';
    document.getElementById('view-gestao').classList.toggle('hidden', !isGestao);
    document.getElementById('view-campo').classList.toggle('hidden', isGestao);
    document.getElementById('btn-alternar-visao').textContent = isGestao ? 'Ir para Modo Campo' : 'Voltar para Gestão';
    if (isGestao) carregarPainelGestao();
    else carregarPainelCampo();
}

async function iniciarApp(mostrarBoasVindas = false) {
    document.getElementById('tela-login').classList.add('hidden');

    // Exibe tela de Bem-Vindo antes de abrir a ferramenta
    const telaBV = document.getElementById('tela-boas-vindas');
    if (mostrarBoasVindas && telaBV) {
        document.getElementById('bv-nome').textContent = `Bem-vindo, ${APP.user.nome}!`;
        document.getElementById('bv-perfil').textContent = `Perfil: ${APP.user.perfil} • Carregando GPD - Projeto F...`;
        telaBV.classList.remove('hidden');
    }

    document.getElementById('header-user-name').textContent = `${APP.user.nome} (${APP.user.matricula || APP.user.login})`;

    const badgePerfil = document.getElementById('header-user-perfil');
    const coresPerfil = {
        MASTER: 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-200 text-blue-950',
        OPERADOR: 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-100 text-sky-900',
        CAMPO: 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900'
    };
    badgePerfil.textContent = APP.user.perfil;
    badgePerfil.className = coresPerfil[APP.user.perfil] || coresPerfil.CAMPO;

    const btnAlt = document.getElementById('btn-alternar-visao');
    btnAlt.classList.toggle('hidden', APP.user.perfil === 'CAMPO');

    const isMaster = APP.user.perfil === 'MASTER';
    document.getElementById('tab-btn-usuarios').classList.toggle('hidden', !isMaster);
    document.getElementById('tab-btn-opcoes').classList.toggle('hidden', !isMaster);

    const esperaMinima = mostrarBoasVindas ? new Promise(r => setTimeout(r, 1800)) : Promise.resolve();
    await Promise.all([carregarCatalogo(), carregarEstoqueAtivo(), esperaMinima]);

    if (APP.user.perfil === 'CAMPO') {
        document.getElementById('view-campo').classList.remove('hidden');
        document.getElementById('view-gestao').classList.add('hidden');
        await carregarPainelCampo();
    } else {
        APP.modoAtualOperador = 'GESTAO';
        btnAlt.textContent = 'Ir para Modo Campo';
        document.getElementById('view-gestao').classList.remove('hidden');
        document.getElementById('view-campo').classList.add('hidden');
        await carregarPainelGestao();
    }

    if (telaBV) telaBV.classList.add('hidden');
    document.getElementById('tela-app').classList.remove('hidden');
}

window.addEventListener('DOMContentLoaded', () => {
    const saved = sessionStorage.getItem('gpd_pf_user');
    if (saved) {
        try {
            APP.user = JSON.parse(saved);
            iniciarApp(false);
        } catch {
            sessionStorage.removeItem('gpd_pf_user');
        }
    }
});
// ============================================================================
// PWA - INSTALAÇÃO NO SMARTPHONE (ANDROID E IOS)
// ============================================================================
let deferredPromptPWA = null;

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(err => console.error('SW erro:', err));
    });
}

function mostrarBotoesInstalarPWA() {
    document.getElementById('btn-instalar-pwa-login')?.classList.remove('hidden');
    document.getElementById('btn-instalar-pwa-header')?.classList.remove('hidden');
}

function ocultarBotoesInstalarPWA() {
    document.getElementById('btn-instalar-pwa-login')?.classList.add('hidden');
    document.getElementById('btn-instalar-pwa-header')?.classList.add('hidden');
}

// Captura o evento nativo do Chrome/Android/Edge
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPromptPWA = e;
    mostrarBotoesInstalarPWA();
});

// Detecta iPhone/iPad (Safari não dispara beforeinstallprompt)
window.addEventListener('DOMContentLoaded', () => {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    if (isIOS && !isStandalone) {
        mostrarBotoesInstalarPWA();
    }
});

window.addEventListener('appinstalled', () => {
    deferredPromptPWA = null;
    ocultarBotoesInstalarPWA();
    showToast('GPD - Projeto F instalado no aparelho!');
});

async function instalarAppPWA() {
    if (deferredPromptPWA) {
        deferredPromptPWA.prompt();
        const { outcome } = await deferredPromptPWA.userChoice;
        if (outcome === 'accepted') {
            ocultarBotoesInstalarPWA();
        }
        deferredPromptPWA = null;
    } else {
        // Orientação para iOS (Safari) ou navegadores que exigem menu manual
        alert(
            'Para instalar o GPD - Projeto F no seu celular:\n\n' +
            '• iPhone (Safari): Toque no ícone Compartilhar (quadrado com seta) e escolha "Adicionar à Tela de Início".\n' +
            '• Android (Chrome): Toque nos 3 pontinhos no canto superior direito e escolha "Instalar aplicativo" ou "Adicionar à tela inicial".'
        );
    }
}
