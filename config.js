// ============================================================================
// GPD - PROJETO F | CONFIGURAÇÃO E UTILITÁRIOS GLOBAIS
// ============================================================================
const SUPABASE_URL = 'https://tprpbziznxgikiehkozg.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_KS4-HKyXlz1zxCPoRtInRA_DetVS5IA';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Estado global da aplicação
const APP = {
    user: null,
    catalogo: [],
    nodes: [],
    cidadesSugeridas: ['RIO DE JANEIRO', 'NITEROI', 'SAO GONCALO', 'DUQUE DE CAXIAS', 'NOVA IGUACU', 'CAMPOS DOS GOYTACAZES'],
    eposSugeridas: ['PROCISA'],
    nodeAtualId: null,
    abaModalAtual: 'materiais'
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
        info: 'bg-blue-600 text-white',
        warn: 'bg-amber-500 text-slate-900'
    };
    el.className = `${colors[type] || colors.info} px-4 py-3 rounded-lg shadow-lg text-sm font-medium flex items-center gap-2 transition-all duration-300`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
        el.classList.add('opacity-0', 'translate-y-2');
        setTimeout(() => el.remove(), 300);
    }, 3500);
}

// ============================================================================
// CÁLCULO DE DIAS EM ABERTO
// ============================================================================
function calcularDiasAberto(abertoEm, concluidoEm = null) {
    if (!abertoEm) return 0;
    const inicio = new Date(abertoEm);
    const fim = concluidoEm ? new Date(concluidoEm) : new Date();
    const diffMs = Math.max(0, fim - inicio);
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function formatarDataHora(iso) {
    if (!iso) return '-';
    return new Date(iso).toLocaleString('pt-BR', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
    });
}

function badgeDias(dias, status) {
    if (status === 'CONCLUIDA') {
        return `<span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">${dias}d (fechado)</span>`;
    }
    if (dias >= 7) {
        return `<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">${dias} dias</span>`;
    }
    if (dias >= 3) {
        return `<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">${dias} dias</span>`;
    }
    return `<span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">${dias} ${dias === 1 ? 'dia' : 'dias'}</span>`;
}

// ============================================================================
// COMPRESSÃO DE IMAGEM (PADRÃO GPD - CANVAS CLIENT-SIDE)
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
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                canvas.toBlob(
                    (blob) => {
                        if (!blob) return reject(new Error('Falha ao comprimir imagem.'));
                        resolve(blob);
                    },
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
    const { error } = await sb.storage
        .from('registros-fotos')
        .upload(fileName, blob, { contentType: 'image/jpeg', upsert: false });

    if (error) throw error;

    const { data } = sb.storage.from('registros-fotos').getPublicUrl(fileName);
    return data.publicUrl;
}

// ============================================================================
// AUDITORIA CENTRALIZADA
// ============================================================================
async function registrarAuditoria({ nodeId = null, nodeCodigo = '', acao, resumo, antes = null, depois = null }) {
    if (!APP.user) return;
    const { error } = await sb.from('auditoria').insert([{
        node_id: nodeId,
        node_codigo: nodeCodigo,
        usuario_nome: APP.user.nome,
        perfil: APP.user.perfil,
        acao,
        resumo,
        dados_antes: antes,
        dados_depois: depois
    }]);
    if (error) console.error('Erro ao gravar auditoria:', error);
}

// ============================================================================
// CARREGAMENTO DE CATÁLOGO E AUTOCOMPLETAR (CIDADES / EPOS)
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
    const dl = document.getElementById('datalist-materiais');
    if (dl) {
        dl.innerHTML = APP.catalogo
            .map(m => `<option value="${m.cod_sap} - ${m.material}"></option>`)
            .join('');
    }
}

function atualizarDatalistsDinamicos(nodes = []) {
    const cidades = new Set(APP.cidadesSugeridas);
    const epos = new Set(APP.eposSugeridas);
    nodes.forEach(n => {
        if (n.cidade) cidades.add(n.cidade.toUpperCase().trim());
        if (n.epo) epos.add(n.epo.toUpperCase().trim());
    });

    const dlCidades = document.getElementById('datalist-cidades');
    if (dlCidades) {
        dlCidades.innerHTML = [...cidades].sort().map(c => `<option value="${c}"></option>`).join('');
    }
    const dlEpos = document.getElementById('datalist-epos');
    if (dlEpos) {
        dlEpos.innerHTML = [...epos].sort().map(e => `<option value="${e}"></option>`).join('');
    }
}

// ============================================================================
// AUTENTICAÇÃO E SESSÃO
// ============================================================================
async function fazerLogin(e) {
    e.preventDefault();
    const login = document.getElementById('login-user').value.trim();
    const senha = document.getElementById('login-pass').value.trim();
    const btn = document.getElementById('btn-login');

    btn.disabled = true;
    btn.textContent = 'Entrando...';

    try {
        const { data, error } = await sb
            .from('usuarios')
            .select('*')
            .eq('login', login)
            .eq('senha', senha)
            .eq('ativo', true)
            .maybeSingle();

        if (error) throw error;
        if (!data) {
            showToast('Usuário ou senha inválidos.', 'error');
            return;
        }

        APP.user = data;
        sessionStorage.setItem('gpd_pf_user', JSON.stringify(data));
        await iniciarApp();
    } catch (err) {
        console.error(err);
        showToast('Erro ao conectar no Supabase. Verifique config.js.', 'error');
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

async function iniciarApp() {
    document.getElementById('tela-login').classList.add('hidden');
    document.getElementById('tela-app').classList.remove('hidden');

    document.getElementById('header-user-name').textContent = APP.user.nome;
    const badgePerfil = document.getElementById('header-user-perfil');
    badgePerfil.textContent = APP.user.perfil === 'GESTAO' ? 'MODO GESTÃO' : 'MODO CAMPO';
    badgePerfil.className = APP.user.perfil === 'GESTAO'
        ? 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800'
        : 'px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800';

    await carregarCatalogo();

    if (APP.user.perfil === 'GESTAO') {
        document.getElementById('view-gestao').classList.remove('hidden');
        document.getElementById('view-campo').classList.add('hidden');
        await carregarPainelGestao();
    } else {
        document.getElementById('view-campo').classList.remove('hidden');
        document.getElementById('view-gestao').classList.add('hidden');
        await carregarPainelCampo();
    }
}

// Auto-login se sessão ativa
window.addEventListener('DOMContentLoaded', () => {
    const saved = sessionStorage.getItem('gpd_pf_user');
    if (saved) {
        try {
            APP.user = JSON.parse(saved);
            iniciarApp();
        } catch {
            sessionStorage.removeItem('gpd_pf_user');
        }
    }
});
