// Cliente da conta no servidor: fala com /api/conta (cookie HttpOnly),
// não guarda senha/quadro no navegador, e sabe ler o quadro antigo do
// localStorage pra migração (limpando só depois de salvar no banco).
import { describe, expect, it } from "vitest";
import {
  AuthError, currentUser, loadData, login, readLegacyLocalData, register,
  saveData, validateCredentials, type FetchFn, type StorageLike,
} from "./auth";

function armazenamentoFalso(): StorageLike & { mapa: Map<string, string> } {
  const mapa = new Map<string, string>();
  return {
    mapa,
    getItem: (chave) => mapa.get(chave) ?? null,
    setItem: (chave, valor) => void mapa.set(chave, valor),
    removeItem: (chave) => void mapa.delete(chave),
  };
}

function fetchFalso(respostas: Record<string, { status: number; corpo: unknown }>) {
  const chamadas: { url: string; init?: RequestInit }[] = [];
  const fetchFn: FetchFn = async (url, init) => {
    chamadas.push({ url, init });
    const acao = new URL(url, "http://local").searchParams.get("acao") ?? "";
    const r = respostas[acao] ?? { status: 404, corpo: { erro: "sem rota" } };
    return new Response(JSON.stringify(r.corpo), {
      status: r.status, headers: { "Content-Type": "application/json" },
    });
  };
  return { fetchFn, chamadas };
}

describe("auth no servidor (cliente da API)", () => {
  it("cadastra e entra pela API, sem guardar senha no navegador", async () => {
    const store = armazenamentoFalso();
    store.setItem("kanban-cortica:session-token:v1", "token-antigo");
    const { fetchFn, chamadas } = fetchFalso({
      cadastrar: { status: 201, corpo: { usuario: { id: "u-1", nome: "Ana", email: "ana@exemplo.com" } } },
      entrar: { status: 200, corpo: { usuario: { id: "u-1", nome: "Ana", email: "ana@exemplo.com" } } },
    });
    const user = await register("Ana", "Ana@Exemplo.com", "senha-forte-1", fetchFn, store);
    expect(user).toMatchObject({ name: "Ana", email: "ana@exemplo.com" });
    expect(chamadas[0].url).toContain("acao=cadastrar");
    expect(chamadas[0].init?.credentials).toBe("same-origin");
    expect(store.mapa.has("kanban-cortica:session-token:v1")).toBe(false);
    expect([...store.mapa.values()].join("")).not.toContain("senha-forte-1");
    await login("ana@exemplo.com", "senha-forte-1", fetchFn, store);
    expect(chamadas[1].url).toContain("acao=entrar");
  });

  it("valida, erro do servidor vira mensagem, 401 em eu = sem sessão", async () => {
    expect(() => validateCredentials("X", "torto", "curta")).toThrow(AuthError);
    const { fetchFn } = fetchFalso({
      entrar: { status: 401, corpo: { erro: "E-mail ou senha não conferem." } },
      eu: { status: 401, corpo: { erro: "Sem sessão aberta." } },
    });
    await expect(login("ana@exemplo.com", "errada-123", fetchFn, armazenamentoFalso()))
      .rejects.toThrow("não conferem");
    expect(await currentUser(fetchFn)).toBeNull();
  });

  it("carrega e salva o quadro pela API", async () => {
    const { fetchFn, chamadas } = fetchFalso({
      dados: { status: 200, corpo: { dados: [{ id: "t1" }] } },
      salvar: { status: 200, corpo: { ok: true } },
    });
    expect(await loadData(fetchFn)).toEqual([{ id: "t1" }]);
    await saveData([{ id: "t2" }], fetchFn);
    expect(chamadas[1].init?.method).toBe("PUT");
  });

  it("migração: quadro da conta local com o mesmo e-mail, limpa só no limpar()", () => {
    const store = armazenamentoFalso();
    store.setItem("kanban-cortica:users:v1", JSON.stringify([
      { id: "velha1", email: "ana@exemplo.com" },
      { id: "velha2", email: "bia@exemplo.com" },
    ]));
    store.setItem("kanban-cortica:u:velha1:tarefas", JSON.stringify([{ titulo: "da Ana" }]));
    store.setItem("kanban-cortica:u:velha2:tarefas", JSON.stringify([{ titulo: "da Bia" }]));
    const antigos = readLegacyLocalData("ANA@exemplo.com", "kanban-cortica-v1", store);
    expect(antigos?.dados).toEqual([{ titulo: "da Ana" }]);
    expect(store.mapa.has("kanban-cortica:u:velha1:tarefas")).toBe(true);
    antigos?.limpar();
    expect(store.mapa.has("kanban-cortica:u:velha1:tarefas")).toBe(false);
    expect(store.mapa.has("kanban-cortica:u:velha2:tarefas")).toBe(true);
    expect(readLegacyLocalData("ninguem@exemplo.com", "kanban-cortica-v1", store)).toBeNull();
  });

  it("migração: chave legada pré-login também sobe", () => {
    const store = armazenamentoFalso();
    store.setItem("kanban-cortica-v1", JSON.stringify([{ titulo: "antigo" }]));
    const antigos = readLegacyLocalData("ana@exemplo.com", "kanban-cortica-v1", store);
    expect(antigos?.dados).toEqual([{ titulo: "antigo" }]);
    antigos?.limpar();
    expect(store.mapa.has("kanban-cortica-v1")).toBe(false);
  });
});
