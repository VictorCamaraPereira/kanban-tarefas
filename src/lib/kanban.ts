// Lógica pura do Kanban — sem Vue, sem navegador. Testável isolada (kanban.test.ts).

export type Prioridade = "baixa" | "media" | "alta";

export interface Coluna {
  id: string;
  titulo: string;
  limiteWip: number | null; // teto de tarefas simultâneas (null = sem limite)
}

export interface Tarefa {
  id: string;
  titulo: string;
  descricao: string;
  colunaId: string;
  prioridade: Prioridade;
  prazo: string | null; // AAAA-MM-DD
  tags: string[];
  ordem: number; // posição dentro da coluna
  criadaEm: string; // AAAA-MM-DD
  concluidaEm: string | null;
}

export const COLUNAS_PADRAO: Coluna[] = [
  { id: "a-fazer", titulo: "A fazer", limiteWip: null },
  { id: "fazendo", titulo: "Fazendo", limiteWip: 3 },
  { id: "revisao", titulo: "Revisão", limiteWip: 3 },
  { id: "feito", titulo: "Feito 🎉", limiteWip: null },
];

export const COLUNA_FEITO = "feito";

export function tarefasDaColuna(tarefas: Tarefa[], colunaId: string): Tarefa[] {
  return tarefas
    .filter((t) => t.colunaId === colunaId)
    .sort((a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo, "pt-BR"));
}

export function contagemPorColuna(
  tarefas: Tarefa[],
  colunas: Coluna[] = COLUNAS_PADRAO,
): { colunaId: string; quantidade: number; estourouWip: boolean }[] {
  return colunas.map((c) => {
    const quantidade = tarefas.filter((t) => t.colunaId === c.id).length;
    return {
      colunaId: c.id,
      quantidade,
      estourouWip: c.limiteWip !== null && quantidade > c.limiteWip,
    };
  });
}

/**
 * Move a tarefa pra outra coluna (ou reordena na mesma), na posição pedida.
 * Reescreve o campo `ordem` das colunas afetadas (0,1,2...) pra nunca empatar.
 * Entrar em "Feito" carimba concluidaEm; sair de lá limpa o carimbo.
 * Não muta a lista original. ID/coluna inexistente devolve a lista como está.
 */
export function moverTarefa(
  tarefas: Tarefa[],
  tarefaId: string,
  colunaDestinoId: string,
  indiceDestino: number,
  hojeISO: string,
  colunas: Coluna[] = COLUNAS_PADRAO,
): Tarefa[] {
  const tarefa = tarefas.find((t) => t.id === tarefaId);
  if (!tarefa || !colunas.some((c) => c.id === colunaDestinoId)) return tarefas;

  const semEla = tarefas.filter((t) => t.id !== tarefaId);
  const destino = tarefasDaColuna(semEla, colunaDestinoId);
  const indice = Math.max(0, Math.min(indiceDestino, destino.length));

  const movida: Tarefa = {
    ...tarefa,
    colunaId: colunaDestinoId,
    concluidaEm:
      colunaDestinoId === COLUNA_FEITO
        ? (tarefa.concluidaEm ?? hojeISO)
        : null,
  };
  destino.splice(indice, 0, movida);

  const ordemPorId = new Map<string, number>();
  destino.forEach((t, i) => ordemPorId.set(t.id, i));
  if (tarefa.colunaId !== colunaDestinoId) {
    tarefasDaColuna(semEla, tarefa.colunaId).forEach((t, i) => ordemPorId.set(t.id, i));
  }

  return [...semEla, movida].map((t) =>
    ordemPorId.has(t.id) ? { ...t, ordem: ordemPorId.get(t.id)! } : t,
  );
}

/** Move uma coluna pra esquerda/direita (botões, pra quem não arrasta). */
export function moverParaColunaVizinha(
  tarefas: Tarefa[],
  tarefaId: string,
  direcao: -1 | 1,
  hojeISO: string,
  colunas: Coluna[] = COLUNAS_PADRAO,
): Tarefa[] {
  const tarefa = tarefas.find((t) => t.id === tarefaId);
  if (!tarefa) return tarefas;
  const indiceAtual = colunas.findIndex((c) => c.id === tarefa.colunaId);
  const indiceDestino = indiceAtual + direcao;
  if (indiceDestino < 0 || indiceDestino >= colunas.length) return tarefas;
  const destino = colunas[indiceDestino];
  return moverTarefa(
    tarefas, tarefaId, destino.id,
    tarefasDaColuna(tarefas, destino.id).length, hojeISO, colunas,
  );
}

export interface NovaTarefa {
  titulo: string;
  descricao: string;
  colunaId: string;
  prioridade: Prioridade;
  prazo: string | null;
  tags: string[];
}

export function validarNovaTarefa(
  nova: NovaTarefa,
  colunas: Coluna[] = COLUNAS_PADRAO,
): string[] {
  const erros: string[] = [];
  if (!nova.titulo.trim()) erros.push("Título é obrigatório — post-it em branco não ajuda ninguém.");
  if (nova.titulo.trim().length > 90) erros.push("Título muito longo (máx. 90 caracteres).");
  if (!colunas.some((c) => c.id === nova.colunaId)) erros.push("Coluna inválida.");
  if (nova.prazo !== null && !dataValida(nova.prazo)) erros.push("Prazo inválido.");
  return erros;
}

/** Normaliza tags: minúsculas, sem #, sem duplicada, sem vazia. */
export function normalizarTags(tags: string[]): string[] {
  const limpas = tags
    .map((t) => t.trim().replace(/^#+/, "").toLowerCase())
    .filter(Boolean);
  return [...new Set(limpas)];
}

export function parseTags(texto: string): string[] {
  return normalizarTags(texto.split(/[,\s]+/));
}

export function adicionarTarefa(
  tarefas: Tarefa[],
  nova: NovaTarefa,
  id: string,
  hojeISO: string,
): Tarefa[] {
  const tarefa: Tarefa = {
    id,
    titulo: nova.titulo.trim(),
    descricao: nova.descricao.trim(),
    colunaId: nova.colunaId,
    prioridade: nova.prioridade,
    prazo: nova.prazo,
    tags: normalizarTags(nova.tags),
    ordem: tarefasDaColuna(tarefas, nova.colunaId).length,
    criadaEm: hojeISO,
    concluidaEm: nova.colunaId === COLUNA_FEITO ? hojeISO : null,
  };
  return [...tarefas, tarefa];
}

export function removerTarefa(tarefas: Tarefa[], tarefaId: string): Tarefa[] {
  const tarefa = tarefas.find((t) => t.id === tarefaId);
  if (!tarefa) return tarefas;
  const restantes = tarefas.filter((t) => t.id !== tarefaId);
  const ordemPorId = new Map<string, number>();
  tarefasDaColuna(restantes, tarefa.colunaId).forEach((t, i) => ordemPorId.set(t.id, i));
  return restantes.map((t) =>
    ordemPorId.has(t.id) ? { ...t, ordem: ordemPorId.get(t.id)! } : t,
  );
}

/** Remove tudo que tá em "Feito" (faxina do quadro). */
export function limparConcluidas(tarefas: Tarefa[]): Tarefa[] {
  return tarefas.filter((t) => t.colunaId !== COLUNA_FEITO);
}

// --- Prazo / progresso -------------------------------------------------------
export function estaAtrasada(t: Tarefa, hojeISO: string): boolean {
  return t.colunaId !== COLUNA_FEITO && t.prazo !== null && t.prazo < hojeISO;
}

export function venceHoje(t: Tarefa, hojeISO: string): boolean {
  return t.colunaId !== COLUNA_FEITO && t.prazo === hojeISO;
}

export function tarefasAtrasadas(tarefas: Tarefa[], hojeISO: string): Tarefa[] {
  return tarefas
    .filter((t) => estaAtrasada(t, hojeISO))
    .sort((a, b) => (a.prazo ?? "").localeCompare(b.prazo ?? ""));
}

/** % do quadro concluído (0–100). Quadro vazio = 0. */
export function progressoPercentual(tarefas: Tarefa[]): number {
  if (!tarefas.length) return 0;
  const feitas = tarefas.filter((t) => t.colunaId === COLUNA_FEITO).length;
  return Math.round((feitas / tarefas.length) * 100);
}

export function concluidasHoje(tarefas: Tarefa[], hojeISO: string): number {
  return tarefas.filter((t) => t.concluidaEm === hojeISO).length;
}

export function diferencaDias(deISO: string, ateISO: string): number {
  const [a1, m1, d1] = deISO.split("-").map(Number);
  const [a2, m2, d2] = ateISO.split("-").map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000);
}

/** Tempo médio (dias) entre criar e concluir, só das concluídas. null se nenhuma. */
export function tempoMedioConclusaoDias(tarefas: Tarefa[]): number | null {
  const concluidas = tarefas.filter((t) => t.concluidaEm !== null);
  if (!concluidas.length) return null;
  const soma = concluidas.reduce((s, t) => s + Math.max(0, diferencaDias(t.criadaEm, t.concluidaEm!)), 0);
  return Math.round((soma / concluidas.length) * 10) / 10;
}

export function formatarDataBR(dataISO: string | null): string {
  if (!dataISO) return "sem prazo";
  const [, mes, dia] = dataISO.split("-");
  return `${dia}/${mes}`;
}

/** Data AAAA-MM-DD que existe no calendário (2026-02-31 não existe). */
export function dataValida(dataISO: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataISO)) return false;
  const [ano, mes, dia] = dataISO.split("-").map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/** Filtra post-it corrompido do storage (ex.: tags como string quebrava a busca). */
export function sanitizarTarefas(valor: unknown): Tarefa[] | null {
  if (!Array.isArray(valor)) return null;
  const prioridades: Prioridade[] = ["baixa", "media", "alta"];
  return valor.filter((t): t is Tarefa => {
    if (typeof t !== "object" || t === null) return false;
    const x = t as Partial<Tarefa>;
    return typeof x.id === "string" && typeof x.titulo === "string"
      && typeof x.descricao === "string" && typeof x.colunaId === "string"
      && prioridades.includes(x.prioridade as Prioridade)
      && (x.prazo === null || (typeof x.prazo === "string" && dataValida(x.prazo)))
      && Array.isArray(x.tags) && x.tags.every((tag) => typeof tag === "string")
      && typeof x.ordem === "number" && Number.isFinite(x.ordem)
      && typeof x.criadaEm === "string" && dataValida(x.criadaEm)
      && (x.concluidaEm === null || (typeof x.concluidaEm === "string" && dataValida(x.concluidaEm)));
  });
}

export function somarDias(dataISO: string, dias: number): string {
  const [ano, mes, dia] = dataISO.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia + dias)).toISOString().slice(0, 10);
}

// --- Busca / filtro ----------------------------------------------------------
function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

export function filtrarTarefas(
  tarefas: Tarefa[],
  filtro: { busca?: string; prioridade?: Prioridade | "todas"; tag?: string },
): Tarefa[] {
  const busca = normalizar(filtro.busca ?? "");
  const tag = filtro.tag ? normalizar(filtro.tag) : "";
  return tarefas.filter((t) => {
    if (filtro.prioridade && filtro.prioridade !== "todas" && t.prioridade !== filtro.prioridade)
      return false;
    if (tag && !t.tags.some((tg) => normalizar(tg) === tag)) return false;
    if (!busca) return true;
    return (
      normalizar(t.titulo).includes(busca) ||
      normalizar(t.descricao).includes(busca) ||
      t.tags.some((tg) => normalizar(tg).includes(busca))
    );
  });
}

export function todasAsTags(tarefas: Tarefa[]): string[] {
  return [...new Set(tarefas.flatMap((t) => t.tags))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

const PESO_PRIORIDADE: Record<Prioridade, number> = { alta: 0, media: 1, baixa: 2 };

/** Ordena por urgência: atrasada primeiro, depois prioridade, depois prazo. */
export function ordenarPorUrgencia(tarefas: Tarefa[], hojeISO: string): Tarefa[] {
  return [...tarefas].sort((a, b) => {
    const atrasadaA = estaAtrasada(a, hojeISO) ? 0 : 1;
    const atrasadaB = estaAtrasada(b, hojeISO) ? 0 : 1;
    if (atrasadaA !== atrasadaB) return atrasadaA - atrasadaB;
    if (PESO_PRIORIDADE[a.prioridade] !== PESO_PRIORIDADE[b.prioridade])
      return PESO_PRIORIDADE[a.prioridade] - PESO_PRIORIDADE[b.prioridade];
    if (a.prazo === b.prazo) return a.ordem - b.ordem;
    if (a.prazo === null) return 1;
    if (b.prazo === null) return -1;
    return a.prazo.localeCompare(b.prazo);
  });
}

// --- Exemplos fictícios relativos a hoje -------------------------------------
export function gerarExemplos(hojeISO: string): Tarefa[] {
  const mk = (
    id: string, titulo: string, descricao: string, colunaId: string,
    prioridade: Prioridade, prazoEmDias: number | null, tags: string[],
    ordem: number, criadaDiasAtras = 3, concluidaDiasAtras: number | null = null,
  ): Tarefa => ({
    id, titulo, descricao, colunaId, prioridade, tags, ordem,
    prazo: prazoEmDias === null ? null : somarDias(hojeISO, prazoEmDias),
    criadaEm: somarDias(hojeISO, -criadaDiasAtras),
    concluidaEm: concluidaDiasAtras === null ? null : somarDias(hojeISO, -concluidaDiasAtras),
  });
  return [
    mk("t1", "Montar proposta do cliente exemplo", "Site institucional com formulário de contato.", "a-fazer", "alta", 1, ["freela", "proposta"], 0),
    mk("t2", "Estudar Vue 3 (exemplo)", "Composition API e reatividade, 1h por dia.", "a-fazer", "media", null, ["estudo"], 1),
    mk("t3", "Revisar currículo (exemplo)", "Atualizar projetos novos do portfólio.", "a-fazer", "baixa", 5, ["carreira"], 2),
    mk("t4", "Corrigir bug do formulário (exemplo)", "Validação de telefone quebrando no mobile.", "fazendo", "alta", 0, ["freela", "bug"], 0),
    mk("t5", "Treinar entrevista técnica", "Explicar um projeto em voz alta, cronometrado.", "fazendo", "media", -1, ["carreira"], 1),
    mk("t6", "Pedir feedback do mockup", "Cliente exemplo ainda não respondeu.", "revisao", "media", 2, ["freela"], 0),
    mk("t7", "Publicar projeto no portfólio", "Print, descrição e link do repositório.", "feito", "alta", -2, ["carreira"], 0, 6, 0),
    mk("t8", "Organizar pasta de projetos", "Um projeto por pasta, sem bagunça.", "feito", "baixa", null, ["organização"], 1, 8, 2),
  ];
}
