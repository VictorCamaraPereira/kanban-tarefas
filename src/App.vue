<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import {
  adicionarTarefa,
  COLUNAS_PADRAO,
  concluidasHoje,
  contagemPorColuna,
  estaAtrasada,
  filtrarTarefas,
  formatarDataBR,
  gerarExemplos,
  limparConcluidas,
  moverParaColunaVizinha,
  moverTarefa,
  parseTags,
  progressoPercentual,
  removerTarefa,
  sanitizarTarefas,
  tarefasAtrasadas,
  tarefasDaColuna,
  tempoMedioConclusaoDias,
  todasAsTags,
  validarNovaTarefa,
  venceHoje,
  type Prioridade,
  type Tarefa,
} from "./lib/kanban";
import {
  AuthError, currentUser, loadData, login, logout, readLegacyLocalData,
  register, saveData, type PublicUser,
} from "./lib/auth";

const CHAVE_LEGADA = "kanban-cortica-v1"; // quadro da era localStorage (migra no 1º login)

// --- Conta + login no servidor (banco, sincroniza entre aparelhos) ---
const usuario = ref<PublicUser | null>(null);
const carregandoAuth = ref(true);
const modoAuth = ref<"entrar" | "criar">("entrar");
const authForm = ref({ nome: "", email: "", senha: "" });
const authErro = ref("");
const enviandoAuth = ref(false);

function hojeISO(): string {
  const agora = new Date();
  const mes = String(agora.getMonth() + 1).padStart(2, "0");
  const dia = String(agora.getDate()).padStart(2, "0");
  return `${agora.getFullYear()}-${mes}-${dia}`;
}
const hoje = hojeISO();

const tarefas = ref<Tarefa[]>([]);
let ultimoSalvo: string | null = null;
let pronto = false;

async function abrirQuadro(user: PublicUser) {
  const dados = await loadData<Tarefa[]>();
  if (dados) {
    const lista = sanitizarTarefas(dados);
    if (!lista) throw new Error("Os dados da tua conta vieram estranhos do servidor. Recarrega aí.");
    ultimoSalvo = JSON.stringify(lista);
    tarefas.value = lista;
  } else {
    const antigos = readLegacyLocalData(user.email, CHAVE_LEGADA);
    const listaAntiga = antigos ? sanitizarTarefas(antigos.dados) : null;
    if (antigos && listaAntiga) {
      await saveData(listaAntiga);
      antigos.limpar();
      ultimoSalvo = JSON.stringify(listaAntiga);
      tarefas.value = listaAntiga;
      aviso.value = "☁️ Teu quadro que tava só neste navegador subiu pra tua conta — agora sincroniza entre aparelhos. 📌";
      usuario.value = user;
      pronto = true;
      return;
    }
    ultimoSalvo = null; // exemplos serão salvos na conta pelo watch
    tarefas.value = gerarExemplos(hoje);
  }
  usuario.value = user;
  pronto = true;
  if (!aviso.value) aviso.value = `Quadro de ${user.name} aberto. Só você vê esses post-its, mano. 📌`;
}

async function enviarAuth() {
  authErro.value = "";
  enviandoAuth.value = true;
  try {
    const user = modoAuth.value === "criar"
      ? await register(authForm.value.nome, authForm.value.email, authForm.value.senha)
      : await login(authForm.value.email, authForm.value.senha);
    authForm.value.senha = "";
    await abrirQuadro(user);
  } catch (e) {
    authErro.value = e instanceof AuthError ? e.message : "Deu ruim aqui, tenta de novo.";
  } finally {
    enviandoAuth.value = false;
  }
}

async function sair() {
  await logout();
  pronto = false;
  ultimoSalvo = null;
  usuario.value = null;
  tarefas.value = [];
  busca.value = ""; tagFiltro.value = ""; prioridadeFiltro.value = "todas";
  aviso.value = "";
}

onMounted(async () => {
  try {
    const user = await currentUser();
    if (user) await abrirQuadro(user);
  } finally {
    carregandoAuth.value = false;
  }
});
const busca = ref("");
const prioridadeFiltro = ref<Prioridade | "todas">("todas");
const tagFiltro = ref("");
const aviso = ref("");
const mostrarForm = ref(false);
const arrastandoId = ref<string | null>(null);
const colunaSobre = ref<string | null>(null);

const form = ref({
  titulo: "",
  descricao: "",
  colunaId: "a-fazer",
  prioridade: "media" as Prioridade,
  prazo: "",
  tags: "",
});

let timerSalvar: ReturnType<typeof setTimeout> | null = null;
watch(
  tarefas,
  (valor) => {
    if (!usuario.value || !pronto) return; // sem login/carregando, nada é salvo
    const payload = JSON.stringify(valor);
    if (payload === ultimoSalvo) return;
    if (timerSalvar) clearTimeout(timerSalvar);
    timerSalvar = setTimeout(() => {
      saveData(JSON.parse(payload) as Tarefa[])
        .then(() => { ultimoSalvo = payload; })
        .catch(() => {
          aviso.value = "⚠️ Não consegui salvar no servidor agora — confere a internet. A alteração tá na tela e tento de novo na próxima mexida.";
        });
    }, 600);
  },
  { deep: true },
);

const visiveis = computed(() =>
  filtrarTarefas(tarefas.value, {
    busca: busca.value,
    prioridade: prioridadeFiltro.value,
    tag: tagFiltro.value || undefined,
  }),
);
const contagens = computed(() => contagemPorColuna(tarefas.value));
const progresso = computed(() => progressoPercentual(tarefas.value));
const atrasadas = computed(() => tarefasAtrasadas(tarefas.value, hoje));
const feitasHoje = computed(() => concluidasHoje(tarefas.value, hoje));
const tempoMedio = computed(() => tempoMedioConclusaoDias(tarefas.value));
const tags = computed(() => todasAsTags(tarefas.value));
const filtrando = computed(
  () => busca.value.trim() !== "" || prioridadeFiltro.value !== "todas" || tagFiltro.value !== "",
);

function daColuna(colunaId: string): Tarefa[] {
  return tarefasDaColuna(visiveis.value, colunaId);
}
function contagem(colunaId: string) {
  return contagens.value.find((c) => c.colunaId === colunaId);
}

function adicionar() {
  const nova = {
    titulo: form.value.titulo,
    descricao: form.value.descricao,
    colunaId: form.value.colunaId,
    prioridade: form.value.prioridade,
    prazo: form.value.prazo || null,
    tags: parseTags(form.value.tags),
  };
  const erros = validarNovaTarefa(nova);
  if (erros.length) {
    aviso.value = erros.join(" ");
    return;
  }
  tarefas.value = adicionarTarefa(tarefas.value, nova, `t-${Date.now()}`, hoje);
  aviso.value = `Post-it "${nova.titulo.trim()}" colado no quadro. 📌`;
  form.value = { titulo: "", descricao: "", colunaId: "a-fazer", prioridade: "media", prazo: "", tags: "" };
  mostrarForm.value = false;
}

function mover(tarefa: Tarefa, direcao: -1 | 1) {
  tarefas.value = moverParaColunaVizinha(tarefas.value, tarefa.id, direcao, hoje);
}

function excluir(tarefa: Tarefa) {
  tarefas.value = removerTarefa(tarefas.value, tarefa.id);
  aviso.value = `Post-it "${tarefa.titulo}" arrancado do quadro.`;
}

function faxina() {
  const antes = tarefas.value.length;
  tarefas.value = limparConcluidas(tarefas.value);
  aviso.value = `Faxina feita: ${antes - tarefas.value.length} post-it(s) concluído(s) removido(s).`;
}

function restaurarExemplo() {
  tarefas.value = gerarExemplos(hoje);
  aviso.value = "Quadro restaurado pras tarefas fictícias de exemplo.";
}

// --- Arrastar e soltar (HTML5) ---
function comecarArrasto(tarefa: Tarefa, evento: DragEvent) {
  arrastandoId.value = tarefa.id;
  evento.dataTransfer?.setData("text/plain", tarefa.id);
  if (evento.dataTransfer) evento.dataTransfer.effectAllowed = "move";
}

function soltarNaColuna(colunaId: string, indice?: number) {
  const id = arrastandoId.value;
  colunaSobre.value = null;
  arrastandoId.value = null;
  if (!id) return;
  const destino = indice ?? tarefasDaColuna(tarefas.value, colunaId).length;
  tarefas.value = moverTarefa(tarefas.value, id, colunaId, destino, hoje);
}

function soltarSobreTarefa(alvo: Tarefa) {
  const id = arrastandoId.value;
  if (!id || id === alvo.id) return;
  const indice = tarefasDaColuna(tarefas.value, alvo.colunaId).findIndex((t) => t.id === alvo.id);
  soltarNaColuna(alvo.colunaId, indice);
}
</script>

<template>
  <main class="quadro">
    <header class="cabecalho">
      <div class="papel-titulo">
        <p class="selo">📌 QUADRO DE CORTIÇA · POST-IT DIGITAL</p>
        <h1>Kanban da Cortiça</h1>
        <p class="subtitulo">
          Gerenciador de tarefas Kanban: arrasta o post-it de coluna, controla prazo e
          prioridade — e vê o quadro esvaziar.
        </p>
      </div>
      <div class="carimbo" aria-hidden="true">TAREFAS<br />FICTÍCIAS</div>
    </header>

    <section v-if="carregandoAuth" class="auth-cartao" aria-label="Carregando">
      <span class="alfinete" aria-hidden="true">📌</span>
      <h2>Despregando o quadro…</h2>
      <p>Conferindo se já tem sessão aberta na tua conta.</p>
    </section>

    <section v-else-if="!usuario" class="auth-cartao" aria-label="Entrar ou criar conta">
      <span class="alfinete" aria-hidden="true">📌</span>
      <p class="selo">{{ modoAuth === "criar" ? "POST-IT NOVO NO QUADRO" : "QUEM TÁ AÍ?" }}</p>
      <h2>{{ modoAuth === "criar" ? "Criar conta" : "Entrar no teu quadro" }}</h2>
      <p>
        Cada conta tem o <strong>próprio quadro isolado no banco</strong> — ninguém vê os
        post-its do outro, e tudo sincroniza entre celular e PC. Senha só com hash + salt
        no servidor. Já tinha conta neste navegador? Entra com o mesmo e-mail que teu
        quadro sobe pra conta.
      </p>
      <form class="auth-form" @submit.prevent="enviarAuth">
        <label v-if="modoAuth === 'criar'">
          Nome
          <input v-model="authForm.nome" required autocomplete="name" placeholder="Ex.: Victor" />
        </label>
        <label>
          E-mail
          <input v-model="authForm.email" required type="email" autocomplete="email" placeholder="voce@exemplo.com" />
        </label>
        <label>
          Senha
          <input
            v-model="authForm.senha" required type="password" minlength="8"
            :autocomplete="modoAuth === 'criar' ? 'new-password' : 'current-password'"
            placeholder="mínimo 8 caracteres"
          />
        </label>
        <p v-if="authErro" class="auth-erro" role="alert">{{ authErro }}</p>
        <button type="submit" class="botao-principal auth-botao" :disabled="enviandoAuth">
          {{ enviandoAuth ? "Carimbando…" : modoAuth === "criar" ? "Criar conta e abrir meu quadro 📌" : "Entrar 📌" }}
        </button>
      </form>
      <button type="button" class="auth-troca" @click="modoAuth = modoAuth === 'criar' ? 'entrar' : 'criar'; authErro = ''">
        {{ modoAuth === "criar" ? "Já tenho conta — entrar" : "Ainda não tenho conta — criar" }}
      </button>
    </section>

    <template v-else>
    <p class="nota-exemplo">
      👤 Quadro de <strong>{{ usuario.name }}</strong> ({{ usuario.email }}) — isolado, só a tua
      conta vê. Salvo no banco da tua conta, sincronizando entre aparelhos. Arrasta os post-its ou usa as setinhas ← →.
      <button type="button" class="botao-sair" @click="sair">Sair</button>
    </p>

    <section class="resumo" aria-label="Resumo do quadro">
      <div class="cartao">
        <span>Progresso do quadro</span>
        <strong>{{ progresso }}%</strong>
        <div class="barra"><div class="barra-cheia" :style="{ width: progresso + '%' }"></div></div>
      </div>
      <div class="cartao" :class="{ alerta: atrasadas.length > 0 }">
        <span>Atrasadas</span>
        <strong>{{ atrasadas.length }}</strong>
        <small v-if="atrasadas.length">mais antiga: {{ atrasadas[0].titulo }}</small>
        <small v-else>nada vencido 🎉</small>
      </div>
      <div class="cartao">
        <span>Concluídas hoje</span>
        <strong>{{ feitasHoje }}</strong>
        <small>tempo médio: {{ tempoMedio === null ? "—" : tempoMedio + " dia(s)" }}</small>
      </div>
      <div class="cartao">
        <span>Total de post-its</span>
        <strong>{{ tarefas.length }}</strong>
        <small>limite WIP: Fazendo/Revisão máx. 3</small>
      </div>
    </section>

    <p v-if="aviso" class="aviso" role="status">{{ aviso }}</p>

    <section class="ferramentas">
      <input
        v-model="busca"
        type="search"
        placeholder="Buscar post-it ou tag… (sem acento funciona)"
        aria-label="Buscar tarefa"
      />
      <select v-model="prioridadeFiltro" aria-label="Filtrar por prioridade">
        <option value="todas">Qualquer prioridade</option>
        <option value="alta">Alta</option>
        <option value="media">Média</option>
        <option value="baixa">Baixa</option>
      </select>
      <select v-model="tagFiltro" aria-label="Filtrar por tag">
        <option value="">Qualquer tag</option>
        <option v-for="tag in tags" :key="tag" :value="tag">#{{ tag }}</option>
      </select>
      <button type="button" class="botao-principal" @click="mostrarForm = !mostrarForm">
        {{ mostrarForm ? "Fechar" : "+ Novo post-it" }}
      </button>
      <button type="button" @click="faxina">Faxina no Feito</button>
      <button type="button" @click="restaurarExemplo">Restaurar exemplo</button>
    </section>

    <form v-if="mostrarForm" class="formulario" @submit.prevent="adicionar">
      <label>
        Título
        <input v-model="form.titulo" required placeholder="Ex.: Enviar proposta pro cliente" />
      </label>
      <label>
        Descrição
        <input v-model="form.descricao" placeholder="Detalhe rápido (opcional)" />
      </label>
      <label>
        Coluna
        <select v-model="form.colunaId">
          <option v-for="c in COLUNAS_PADRAO" :key="c.id" :value="c.id">{{ c.titulo }}</option>
        </select>
      </label>
      <label>
        Prioridade
        <select v-model="form.prioridade">
          <option value="alta">Alta (post-it rosa)</option>
          <option value="media">Média (amarelo)</option>
          <option value="baixa">Baixa (verde)</option>
        </select>
      </label>
      <label>
        Prazo
        <input v-model="form.prazo" type="date" />
      </label>
      <label>
        Tags (separadas por vírgula)
        <input v-model="form.tags" placeholder="freela, urgente" />
      </label>
      <button type="submit" class="botao-principal">Colar no quadro 📌</button>
    </form>

    <p v-if="filtrando" class="filtrando">
      Filtro ativo: mostrando {{ visiveis.length }} de {{ tarefas.length }} post-its.
      (Arrastar com filtro ativo pode parecer estranho — limpa a busca pra reorganizar.)
    </p>

    <section class="colunas" aria-label="Colunas do Kanban">
      <div
        v-for="coluna in COLUNAS_PADRAO"
        :key="coluna.id"
        class="coluna"
        :class="{ sobre: colunaSobre === coluna.id }"
        @dragover.prevent="colunaSobre = coluna.id"
        @dragleave="colunaSobre = null"
        @drop.prevent="soltarNaColuna(coluna.id)"
      >
        <h2>
          {{ coluna.titulo }}
          <span class="contagem">{{ contagem(coluna.id)?.quantidade ?? 0 }}</span>
        </h2>
        <p v-if="contagem(coluna.id)?.estourouWip" class="wip">
          ⚠ WIP estourado (máx. {{ coluna.limiteWip }}) — termina um antes de puxar outro, mano.
        </p>
        <p v-if="daColuna(coluna.id).length === 0" class="vazia">Nenhum post-it aqui.</p>

        <article
          v-for="(tarefa, indice) in daColuna(coluna.id)"
          :key="tarefa.id"
          class="postit"
          :class="[
            'prioridade-' + tarefa.prioridade,
            { atrasada: estaAtrasada(tarefa, hoje), girado: indice % 2 === 1 },
          ]"
          draggable="true"
          @dragstart="comecarArrasto(tarefa, $event)"
          @dragend="arrastandoId = null; colunaSobre = null"
          @dragover.prevent
          @drop.prevent.stop="soltarSobreTarefa(tarefa)"
        >
          <span class="alfinete" aria-hidden="true">📌</span>
          <h3>{{ tarefa.titulo }}</h3>
          <p v-if="tarefa.descricao" class="descricao">{{ tarefa.descricao }}</p>
          <p class="meta">
            <span class="etiqueta">{{ tarefa.prioridade }}</span>
            <span v-if="estaAtrasada(tarefa, hoje)" class="prazo-atrasado">
              ⚠ venceu {{ formatarDataBR(tarefa.prazo) }}
            </span>
            <span v-else-if="venceHoje(tarefa, hoje)" class="prazo-hoje">⏰ vence hoje</span>
            <span v-else-if="tarefa.prazo">prazo {{ formatarDataBR(tarefa.prazo) }}</span>
          </p>
          <p v-if="tarefa.tags.length" class="tags">
            <button
              v-for="tag in tarefa.tags"
              :key="tag"
              type="button"
              class="tag"
              @click="tagFiltro = tagFiltro === tag ? '' : tag"
            >
              #{{ tag }}
            </button>
          </p>
          <div class="acoes">
            <button
              type="button"
              :disabled="coluna.id === COLUNAS_PADRAO[0].id"
              title="Mover pra coluna anterior"
              @click="mover(tarefa, -1)"
            >
              ←
            </button>
            <button
              type="button"
              :disabled="coluna.id === COLUNAS_PADRAO[COLUNAS_PADRAO.length - 1].id"
              title="Mover pra próxima coluna"
              @click="mover(tarefa, 1)"
            >
              →
            </button>
            <button type="button" class="excluir" title="Arrancar post-it" @click="excluir(tarefa)">
              ✕
            </button>
          </div>
        </article>
      </div>
    </section>

    <footer>
      Projeto de portfólio do Victor · Vue 3 + TypeScript · conta no servidor com senha em hash
      (scrypt + salt) e quadro isolado por usuário no banco (Vercel Blob privado).
    </footer>
    </template>
  </main>
</template>
