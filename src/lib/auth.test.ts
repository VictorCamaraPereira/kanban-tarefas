import { describe, expect, it } from "vitest";
import {
  AuthError, currentUser, dataKey, login, logout, migrateLegacy, register,
  type StorageLike,
} from "./auth";

function memoryStorage(): StorageLike & { dump(): string } {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
    dump: () => [...map.values()].join("\n"),
  };
}

describe("auth local (conta + login)", () => {
  it("cria conta, entra automaticamente e nunca guarda a senha em texto puro", async () => {
    const s = memoryStorage();
    const user = await register(s, "Victor", "Victor@Exemplo.com", "senha-forte-123");
    expect(user.email).toBe("victor@exemplo.com");
    expect(s.dump()).not.toContain("senha-forte-123");
    expect((await currentUser(s))?.id).toBe(user.id);
  });

  it("rejeita e-mail duplicado, e-mail inválido e senha curta", async () => {
    const s = memoryStorage();
    await register(s, "Ana", "ana@exemplo.com", "senha-forte-123");
    await expect(register(s, "Outra", "ANA@exemplo.com", "outra-senha-123")).rejects.toThrow(AuthError);
    await expect(register(s, "Bia", "sem-arroba", "senha-forte-123")).rejects.toThrow(/E-mail inválido/);
    await expect(register(s, "Bia", "bia@exemplo.com", "curta")).rejects.toThrow(/8 caracteres/);
  });

  it("login com senha errada ou e-mail inexistente falha com erro genérico", async () => {
    const s = memoryStorage();
    await register(s, "Ana", "ana@exemplo.com", "senha-forte-123");
    await logout(s);
    await expect(login(s, "ana@exemplo.com", "senha-errada-123")).rejects.toThrow("E-mail ou senha incorretos.");
    await expect(login(s, "ninguem@exemplo.com", "senha-forte-123")).rejects.toThrow("E-mail ou senha incorretos.");
    const ok = await login(s, "ana@exemplo.com", "senha-forte-123");
    expect((await currentUser(s))?.id).toBe(ok.id);
  });

  it("sair encerra a sessão e sessão expirada não entra", async () => {
    const s = memoryStorage();
    await register(s, "Ana", "ana@exemplo.com", "senha-forte-123");
    await logout(s);
    expect(await currentUser(s)).toBeNull();
    await login(s, "ana@exemplo.com", "senha-forte-123");
    const daquiA8Dias = new Date(Date.now() + 8 * 86_400_000);
    expect(await currentUser(s, daquiA8Dias)).toBeNull();
  });

  it("salts diferentes: mesma senha em contas diferentes gera hash diferente", async () => {
    const s = memoryStorage();
    await register(s, "Ana", "ana@exemplo.com", "mesma-senha-123");
    await register(s, "Bia", "bia@exemplo.com", "mesma-senha-123");
    const hashes = [...s.dump().matchAll(/"hash":"([^"]+)"/g)].map((m) => m[1]);
    expect(hashes).toHaveLength(2);
    expect(hashes[0]).not.toBe(hashes[1]);
  });
});

describe("isolamento de dados por usuário", () => {
  it("cada conta lê só a própria chave namespaced", async () => {
    const s = memoryStorage();
    const ana = await register(s, "Ana", "ana@exemplo.com", "senha-forte-123");
    s.setItem(dataKey(ana.id, "tarefas"), JSON.stringify([{ titulo: "segredo da Ana" }]));
    const bia = await register(s, "Bia", "bia@exemplo.com", "senha-forte-456");
    expect(dataKey(bia.id, "tarefas")).not.toBe(dataKey(ana.id, "tarefas"));
    expect(s.getItem(dataKey(bia.id, "tarefas"))).toBeNull();
    s.setItem(dataKey(bia.id, "tarefas"), JSON.stringify([{ titulo: "da Bia" }]));
    expect(s.getItem(dataKey(ana.id, "tarefas"))).toContain("segredo da Ana");
    expect(s.getItem(dataKey(bia.id, "tarefas"))).not.toContain("Ana");
  });

  it("dado legado (pré-login) migra só pra primeira conta e some da chave antiga", async () => {
    const s = memoryStorage();
    s.setItem("kanban-cortica-v1", JSON.stringify([{ titulo: "antigo" }]));
    const ana = await register(s, "Ana", "ana@exemplo.com", "senha-forte-123");
    expect(migrateLegacy(s, "kanban-cortica-v1", ana.id, "tarefas")).toBe(true);
    expect(s.getItem("kanban-cortica-v1")).toBeNull();
    expect(s.getItem(dataKey(ana.id, "tarefas"))).toContain("antigo");
    const bia = await register(s, "Bia", "bia@exemplo.com", "senha-forte-456");
    expect(migrateLegacy(s, "kanban-cortica-v1", bia.id, "tarefas")).toBe(false);
    expect(s.getItem(dataKey(bia.id, "tarefas"))).toBeNull();
  });
});
