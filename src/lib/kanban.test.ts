import { describe, expect, it } from "vitest";
import {
  adicionarTarefa,
  concluidasHoje,
  contagemPorColuna,
  estaAtrasada,
  filtrarTarefas,
  gerarExemplos,
  limparConcluidas,
  moverParaColunaVizinha,
  moverTarefa,
  normalizarTags,
  ordenarPorUrgencia,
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
  type Tarefa,
} from "./kanban";

const HOJE = "2026-12-18";
const tar = (extra: Partial<Tarefa>): Tarefa => ({
  id: "x", titulo: "Tarefa", descricao: "", colunaId: "a-fazer", prioridade: "media",
  prazo: null, tags: [], ordem: 0, criadaEm: HOJE, concluidaEm: null, ...extra,
});

const quadro = (): Tarefa[] => [
  tar({ id: "a", titulo: "A", colunaId: "a-fazer", ordem: 0 }),
  tar({ id: "b", titulo: "B", colunaId: "a-fazer", ordem: 1 }),
  tar({ id: "c", titulo: "C", colunaId: "a-fazer", ordem: 2 }),
  tar({ id: "d", titulo: "D", colunaId: "fazendo", ordem: 0 }),
];

describe("colunas e contagem", () => {
  it("tarefasDaColuna ordena por ordem", () => {
    const lista = [tar({ id: "2", ordem: 5 }), tar({ id: "1", ordem: 1 }), tar({ id: "3", colunaId: "feito" })];
    expect(tarefasDaColuna(lista, "a-fazer").map((t) => t.id)).toEqual(["1", "2"]);
  });
  it("contagemPorColuna com alerta de WIP", () => {
    const muitas = Array.from({ length: 4 }, (_, i) => tar({ id: `f${i}`, colunaId: "fazendo", ordem: i }));
    const r = contagemPorColuna(muitas);
    expect(r.find((c) => c.colunaId === "fazendo")).toEqual({ colunaId: "fazendo", quantidade: 4, estourouWip: true });
    expect(r.find((c) => c.colunaId === "a-fazer")?.estourouWip).toBe(false);
  });
  it("coluna sem limite nunca estoura", () => {
    const muitas = Array.from({ length: 20 }, (_, i) => tar({ id: `a${i}`, ordem: i }));
    expect(contagemPorColuna(muitas)[0].estourouWip).toBe(false);
  });
});

describe("moverTarefa", () => {
  it("move pra outra coluna na posição pedida", () => {
    const r = moverTarefa(quadro(), "b", "fazendo", 0, HOJE);
    expect(tarefasDaColuna(r, "fazendo").map((t) => t.id)).toEqual(["b", "d"]);
    expect(tarefasDaColuna(r, "a-fazer").map((t) => t.id)).toEqual(["a", "c"]);
  });
  it("reescreve ordem sem empate nas duas colunas", () => {
    const r = moverTarefa(quadro(), "a", "fazendo", 1, HOJE);
    expect(tarefasDaColuna(r, "a-fazer").map((t) => t.ordem)).toEqual([0, 1]);
    expect(tarefasDaColuna(r, "fazendo").map((t) => t.ordem)).toEqual([0, 1]);
  });
  it("reordena dentro da mesma coluna", () => {
    const r = moverTarefa(quadro(), "c", "a-fazer", 0, HOJE);
    expect(tarefasDaColuna(r, "a-fazer").map((t) => t.id)).toEqual(["c", "a", "b"]);
  });
  it("índice além do fim vai pro fim; negativo vai pro começo", () => {
    expect(tarefasDaColuna(moverTarefa(quadro(), "a", "fazendo", 99, HOJE), "fazendo").map((t) => t.id)).toEqual(["d", "a"]);
    expect(tarefasDaColuna(moverTarefa(quadro(), "d", "a-fazer", -5, HOJE), "a-fazer").map((t) => t.id)).toEqual(["d", "a", "b", "c"]);
  });
  it("entrar em Feito carimba conclusão; sair limpa", () => {
    const feito = moverTarefa(quadro(), "a", "feito", 0, HOJE);
    expect(feito.find((t) => t.id === "a")?.concluidaEm).toBe(HOJE);
    const voltou = moverTarefa(feito, "a", "fazendo", 0, HOJE);
    expect(voltou.find((t) => t.id === "a")?.concluidaEm).toBeNull();
  });
  it("não muta a lista original", () => {
    const original = quadro();
    moverTarefa(original, "a", "feito", 0, HOJE);
    expect(original.find((t) => t.id === "a")?.colunaId).toBe("a-fazer");
  });
  it("id ou coluna inexistente devolve como está", () => {
    const q = quadro();
    expect(moverTarefa(q, "nada", "feito", 0, HOJE)).toBe(q);
    expect(moverTarefa(q, "a", "coluna-x", 0, HOJE)).toBe(q);
  });
  it("moverParaColunaVizinha anda e respeita as bordas", () => {
    const r = moverParaColunaVizinha(quadro(), "a", 1, HOJE);
    expect(r.find((t) => t.id === "a")?.colunaId).toBe("fazendo");
    const q = quadro();
    expect(moverParaColunaVizinha(q, "a", -1, HOJE)).toBe(q); // já é a primeira
    const feito = moverTarefa(q, "a", "feito", 0, HOJE);
    expect(moverParaColunaVizinha(feito, "a", 1, HOJE)).toBe(feito); // já é a última
  });
});

describe("adicionar / remover / limpar", () => {
  const nova = { titulo: " Nova ", descricao: " desc ", colunaId: "a-fazer", prioridade: "alta" as const, prazo: null, tags: ["#Freela", "freela", ""] };
  it("adiciona no fim da coluna, com trim e tags normalizadas", () => {
    const r = adicionarTarefa(quadro(), nova, "n1", HOJE);
    const t = r.find((x) => x.id === "n1")!;
    expect(t.titulo).toBe("Nova");
    expect(t.ordem).toBe(3);
    expect(t.tags).toEqual(["freela"]);
  });
  it("adicionar direto em Feito já nasce concluída", () => {
    const r = adicionarTarefa([], { ...nova, colunaId: "feito" }, "n1", HOJE);
    expect(r[0].concluidaEm).toBe(HOJE);
  });
  it("remover reordena a coluna", () => {
    const r = removerTarefa(quadro(), "a");
    expect(tarefasDaColuna(r, "a-fazer").map((t) => [t.id, t.ordem])).toEqual([["b", 0], ["c", 1]]);
  });
  it("remover inexistente não muda nada", () => {
    const q = quadro();
    expect(removerTarefa(q, "nada")).toBe(q);
  });
  it("limparConcluidas só tira o Feito", () => {
    const r = limparConcluidas([...quadro(), tar({ id: "z", colunaId: "feito" })]);
    expect(r.map((t) => t.id)).toEqual(["a", "b", "c", "d"]);
  });
  it("validarNovaTarefa", () => {
    expect(validarNovaTarefa(nova)).toEqual([]);
    expect(validarNovaTarefa({ ...nova, titulo: " " }).length).toBeGreaterThan(0);
    expect(validarNovaTarefa({ ...nova, titulo: "x".repeat(91) }).join(" ")).toContain("longo");
    expect(validarNovaTarefa({ ...nova, colunaId: "x" }).length).toBeGreaterThan(0);
    expect(validarNovaTarefa({ ...nova, prazo: "18/12/2026" }).length).toBeGreaterThan(0);
  });
  it("normalizarTags e parseTags", () => {
    expect(normalizarTags(["#Vue", " vue ", "TS", ""])).toEqual(["vue", "ts"]);
    expect(parseTags("freela, urgente #site")).toEqual(["freela", "urgente", "site"]);
    expect(parseTags("")).toEqual([]);
  });
});

describe("prazo, progresso e estatísticas", () => {
  it("atrasada só se não concluída e prazo passado", () => {
    expect(estaAtrasada(tar({ prazo: "2026-12-17" }), HOJE)).toBe(true);
    expect(estaAtrasada(tar({ prazo: HOJE }), HOJE)).toBe(false);
    expect(estaAtrasada(tar({ prazo: "2026-12-17", colunaId: "feito" }), HOJE)).toBe(false);
    expect(estaAtrasada(tar({ prazo: null }), HOJE)).toBe(false);
  });
  it("venceHoje", () => {
    expect(venceHoje(tar({ prazo: HOJE }), HOJE)).toBe(true);
    expect(venceHoje(tar({ prazo: HOJE, colunaId: "feito" }), HOJE)).toBe(false);
  });
  it("tarefasAtrasadas ordena pelo prazo", () => {
    const r = tarefasAtrasadas(
      [tar({ id: "1", prazo: "2026-12-15" }), tar({ id: "2", prazo: "2026-12-10" }), tar({ id: "3", prazo: "2026-12-20" })],
      HOJE,
    );
    expect(r.map((t) => t.id)).toEqual(["2", "1"]);
  });
  it("progresso percentual", () => {
    expect(progressoPercentual([])).toBe(0);
    expect(progressoPercentual([tar({ colunaId: "feito" }), tar({ id: "2" }), tar({ id: "3" }), tar({ id: "4" })])).toBe(25);
  });
  it("concluidasHoje", () => {
    expect(concluidasHoje([tar({ concluidaEm: HOJE }), tar({ id: "2", concluidaEm: "2026-12-17" })], HOJE)).toBe(1);
  });
  it("tempo médio de conclusão", () => {
    const lista = [
      tar({ id: "1", criadaEm: "2026-12-10", concluidaEm: "2026-12-14" }),
      tar({ id: "2", criadaEm: "2026-12-10", concluidaEm: "2026-12-16" }),
      tar({ id: "3" }),
    ];
    expect(tempoMedioConclusaoDias(lista)).toBe(5);
    expect(tempoMedioConclusaoDias([tar({})])).toBeNull();
  });
});

describe("busca, filtro e urgência", () => {
  const lista = [
    tar({ id: "1", titulo: "Revisar currículo", prioridade: "baixa", tags: ["carreira"], prazo: "2026-12-20" }),
    tar({ id: "2", titulo: "Corrigir bug urgente", prioridade: "alta", tags: ["freela", "bug"], prazo: "2026-12-10" }),
    tar({ id: "3", titulo: "Estudar Vue", prioridade: "media", tags: ["estudo"], prazo: null }),
  ];
  it("busca ignora acento e acha por tag", () => {
    expect(filtrarTarefas(lista, { busca: "curriculo" }).map((t) => t.id)).toEqual(["1"]);
    expect(filtrarTarefas(lista, { busca: "bug" }).map((t) => t.id)).toEqual(["2"]);
  });
  it("filtro por prioridade e tag", () => {
    expect(filtrarTarefas(lista, { prioridade: "alta" }).map((t) => t.id)).toEqual(["2"]);
    expect(filtrarTarefas(lista, { tag: "carreira" }).map((t) => t.id)).toEqual(["1"]);
    expect(filtrarTarefas(lista, { prioridade: "todas" })).toHaveLength(3);
  });
  it("todasAsTags únicas e ordenadas", () => {
    expect(todasAsTags(lista)).toEqual(["bug", "carreira", "estudo", "freela"]);
  });
  it("urgência: atrasada > prioridade > prazo", () => {
    expect(ordenarPorUrgencia(lista, HOJE).map((t) => t.id)).toEqual(["2", "3", "1"]);
  });
});

describe("exemplos fictícios", () => {
  it("quadro nasce com todas as colunas ocupadas e situações variadas", () => {
    const ex = gerarExemplos(HOJE);
    for (const coluna of ["a-fazer", "fazendo", "revisao", "feito"]) {
      expect(tarefasDaColuna(ex, coluna).length).toBeGreaterThan(0);
    }
    expect(tarefasAtrasadas(ex, HOJE).length).toBeGreaterThan(0);
    expect(ex.some((t) => venceHoje(t, HOJE))).toBe(true);
    expect(progressoPercentual(ex)).toBeGreaterThan(0);
  });
  it("ordens dos exemplos não empatam dentro da coluna", () => {
    const ex = gerarExemplos(HOJE);
    for (const coluna of ["a-fazer", "fazendo", "revisao", "feito"]) {
      const ordens = tarefasDaColuna(ex, coluna).map((t) => t.ordem);
      expect(new Set(ordens).size).toBe(ordens.length);
    }
  });
});

describe("regressões da revisão 10x", () => {
  it("prazo que não existe no calendário é erro", () => {
    const nova = { titulo: "X", descricao: "", colunaId: "a-fazer", prioridade: "alta" as const, prazo: "2026-02-31", tags: [] };
    expect(validarNovaTarefa(nova).join(" ")).toContain("Prazo inválido");
    expect(validarNovaTarefa({ ...nova, prazo: "2026-12-31" })).toEqual([]);
  });
  it("sanitizarTarefas filtra post-it corrompido (tags string quebrava a busca)", () => {
    const ok = tar({});
    expect(sanitizarTarefas([ok, { ...ok, tags: "freela" }, { ...ok, prazo: "lixo" }, null])).toHaveLength(1);
    expect(sanitizarTarefas("lixo")).toBeNull();
  });
  it("tempo médio nunca fica negativo com dado torto", () => {
    expect(tempoMedioConclusaoDias([tar({ colunaId: "feito", criadaEm: HOJE, concluidaEm: "2026-12-10" })])).toBe(0);
  });
});
