/**
 * Conta + login no SERVIDOR (função serverless + Vercel Blob privado).
 *
 * Antes conta e quadro moravam no localStorage de um navegador só. Agora
 * ficam no banco (Blob privado do projeto) e sincronizam entre aparelhos:
 * entra com o mesmo e-mail/senha no celular e os post-its tão lá. Senha:
 * scrypt+salt no servidor; sessão em cookie HttpOnly — o navegador não
 * guarda senha, token nem dado da conta.
 *
 * Migração: quem já tinha conta/quadro neste navegador não perde nada — no
 * primeiro login/cadastro com o mesmo e-mail, se o servidor ainda não tem
 * dados pra conta, o quadro local sobe pro banco e as chaves antigas são
 * limpas (ver readLegacyLocalData).
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt?: string;
}

export class AuthError extends Error {
  status: number;
  constructor(mensagem: string, status = 0) {
    super(mensagem);
    this.status = status;
  }
}

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

const NS = "kanban-cortica";
const USERS_KEY = `${NS}:users:v1`;
const SESSION_KEYS = [`${NS}:sessions:v1`, `${NS}:session-token:v1`];

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateCredentials(name: string | null, email: string, password: string): void {
  if (name !== null && name.trim().length < 2) throw new AuthError("Informe seu nome (mínimo 2 letras).");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email)))
    throw new AuthError("E-mail inválido. Confere aí, mano.");
  if (password.length < 8) throw new AuthError("Senha precisa ter pelo menos 8 caracteres.");
}

const defaultFetch: FetchFn = (url, init) => fetch(url, init);

interface ServerUser { id: string; nome: string; email: string; criadoEm?: string }
const toPublic = (u: ServerUser): PublicUser => ({
  id: u.id, name: u.nome, email: u.email, createdAt: u.criadoEm,
});

async function callApi<T>(
  action: string,
  init: { method?: string; body?: unknown } = {},
  fetchFn: FetchFn = defaultFetch,
): Promise<T> {
  let response: Response;
  try {
    response = await fetchFn(`/api/conta?acao=${action}`, {
      method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
      credentials: "same-origin",
      headers: init.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new AuthError("Sem conexão com o servidor. Confere a internet e tenta de novo.");
  }
  const data = (await response.json().catch(() => ({}))) as { erro?: string } & T;
  if (!response.ok) throw new AuthError(data.erro || "Deu ruim no servidor. Tenta de novo.", response.status);
  return data;
}

function clearOldSession(storage: StorageLike) {
  try { for (const key of SESSION_KEYS) storage.removeItem(key); } catch { /* segue */ }
}

export async function register(
  name: string,
  email: string,
  password: string,
  fetchFn: FetchFn = defaultFetch,
  storage: StorageLike = localStorage,
): Promise<PublicUser> {
  validateCredentials(name, email, password);
  const r = await callApi<{ usuario: ServerUser }>("cadastrar", {
    body: { nome: name.trim(), email: normalizeEmail(email), senha: password },
  }, fetchFn);
  clearOldSession(storage);
  return toPublic(r.usuario);
}

export async function login(
  email: string,
  password: string,
  fetchFn: FetchFn = defaultFetch,
  storage: StorageLike = localStorage,
): Promise<PublicUser> {
  const r = await callApi<{ usuario: ServerUser }>("entrar", {
    body: { email: normalizeEmail(email), senha: password },
  }, fetchFn);
  clearOldSession(storage);
  return toPublic(r.usuario);
}

export async function currentUser(fetchFn: FetchFn = defaultFetch): Promise<PublicUser | null> {
  try {
    const r = await callApi<{ usuario: ServerUser }>("eu", {}, fetchFn);
    return toPublic(r.usuario);
  } catch (e) {
    if (e instanceof AuthError && e.status === 401) return null;
    throw e;
  }
}

export async function logout(fetchFn: FetchFn = defaultFetch): Promise<void> {
  await callApi("sair", { body: {} }, fetchFn).catch(() => undefined);
}

/** Quadro da conta no banco, ou null se ainda não salvou nada. */
export async function loadData<T>(fetchFn: FetchFn = defaultFetch): Promise<T | null> {
  const r = await callApi<{ dados: T | null }>("dados", {}, fetchFn);
  return r.dados;
}

export async function saveData(data: unknown, fetchFn: FetchFn = defaultFetch): Promise<void> {
  await callApi("salvar", { method: "PUT", body: { dados: data } }, fetchFn);
}

export interface LegacyLocalData {
  dados: unknown;
  /** Apaga as chaves antigas — só chamar depois de salvar no servidor. */
  limpar: () => void;
}

/**
 * Quadro da era localStorage pra migrar: o da conta local com o mesmo
 * e-mail, ou o da chave legada pré-login. Null se não há nada.
 * NÃO apaga nada aqui — `limpar()` só depois do salvamento confirmado.
 */
export function readLegacyLocalData(
  email: string,
  legacyKey: string,
  storage: StorageLike = localStorage,
): LegacyLocalData | null {
  try {
    const emailNorm = normalizeEmail(email);
    const rawUsers = storage.getItem(USERS_KEY);
    const users = rawUsers ? (JSON.parse(rawUsers) as { id: string; email: string }[]) : [];
    const oldUser = Array.isArray(users)
      ? users.find((u) => normalizeEmail(u.email ?? "") === emailNorm)
      : undefined;
    if (oldUser) {
      const dataKey = `${NS}:u:${oldUser.id}:tarefas`;
      const raw = storage.getItem(dataKey);
      if (raw) {
        return {
          dados: JSON.parse(raw) as unknown,
          limpar: () => {
            storage.removeItem(dataKey);
            const remaining = users.filter((u) => u.id !== oldUser.id);
            if (remaining.length) storage.setItem(USERS_KEY, JSON.stringify(remaining));
            else storage.removeItem(USERS_KEY);
            clearOldSession(storage);
          },
        };
      }
    }
    const rawLegacy = storage.getItem(legacyKey);
    if (rawLegacy) {
      return {
        dados: JSON.parse(rawLegacy) as unknown,
        limpar: () => { storage.removeItem(legacyKey); clearOldSession(storage); },
      };
    }
  } catch {
    /* dado antigo corrompido: nada pra migrar */
  }
  return null;
}
