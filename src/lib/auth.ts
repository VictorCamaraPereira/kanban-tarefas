/**
 * Conta + login 100% locais (sem backend, sem serviço externo).
 *
 * Segurança, na moral:
 * - Senha NUNCA fica em texto puro: PBKDF2-HMAC-SHA256 (WebCrypto),
 *   120 mil iterações, salt aleatório de 16 bytes por conta.
 * - Sessão: token aleatório de 32 bytes; no storage fica só o SHA-256
 *   dele, com validade de 7 dias. Sair apaga a sessão.
 * - Isolamento: todo dado do usuário mora numa chave namespaced
 *   `kanban-cortica:u:<userId>:<sufixo>` (ver `dataKey`). Uma conta não lê a
 *   chave da outra.
 * - Limitação honesta: como é só navegador, quem tem acesso físico ao
 *   aparelho/devtools consegue ver o localStorage. Isso protege o uso
 *   normal (contas separadas no mesmo navegador), não é cofre.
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
  createdAt: string;
}

interface StoredUser extends PublicUser {
  salt: string; // base64
  hash: string; // base64 do PBKDF2
  iterations: number;
}

interface StoredSession {
  tokenHash: string; // base64 do SHA-256 do token
  userId: string;
  expiresAt: string; // ISO
}

export class AuthError extends Error {}

const NS = "kanban-cortica";
const USERS_KEY = `${NS}:users:v1`;
const SESSIONS_KEY = `${NS}:sessions:v1`;
const SESSION_TOKEN_KEY = `${NS}:session-token:v1`;
export const SESSION_DAYS = 7;
const ITERATIONS = 120_000;

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  crypto.getRandomValues(out);
  return out;
}

function randomId(): string {
  return bytesToBase64(randomBytes(12)).replace(/[^a-zA-Z0-9]/g, "").slice(0, 16);
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

async function sha256Base64(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return bytesToBase64(new Uint8Array(digest));
}

/** Comparação em tempo (quase) constante, pra não vazar pelo relógio. */
function safeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateCredentials(name: string | null, email: string, password: string): void {
  if (name !== null && name.trim().length < 2) throw new AuthError("Informe seu nome (mínimo 2 letras).");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email)))
    throw new AuthError("E-mail inválido. Confere aí, mano.");
  if (password.length < 8) throw new AuthError("Senha precisa ter pelo menos 8 caracteres.");
}

function readJson<T>(storage: StorageLike, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function loadUsers(storage: StorageLike): StoredUser[] {
  const users = readJson<StoredUser[]>(storage, USERS_KEY, []);
  return Array.isArray(users) ? users : [];
}

function loadSessions(storage: StorageLike): StoredSession[] {
  const sessions = readJson<StoredSession[]>(storage, SESSIONS_KEY, []);
  return Array.isArray(sessions) ? sessions : [];
}

function toPublic(user: StoredUser): PublicUser {
  return { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt };
}

async function startSession(storage: StorageLike, userId: string, now: Date): Promise<void> {
  const token = bytesToBase64(randomBytes(32));
  const tokenHash = await sha256Base64(token);
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000).toISOString();
  const sessions = loadSessions(storage).filter(
    (s) => new Date(s.expiresAt).getTime() > now.getTime(),
  );
  sessions.push({ tokenHash, userId, expiresAt });
  storage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  storage.setItem(SESSION_TOKEN_KEY, token);
}

/** Chave isolada por usuário: é aqui que mora o isolamento dos dados. */
export function dataKey(userId: string, suffix: string): string {
  return `${NS}:u:${userId}:${suffix}`;
}

export async function register(
  storage: StorageLike,
  name: string,
  email: string,
  password: string,
  now = new Date(),
): Promise<PublicUser> {
  validateCredentials(name, email, password);
  const normalized = normalizeEmail(email);
  const users = loadUsers(storage);
  if (users.some((u) => u.email === normalized))
    throw new AuthError("Já existe conta com esse e-mail. Tenta entrar, mano.");
  const salt = randomBytes(16);
  const hash = await pbkdf2(password, salt, ITERATIONS);
  const user: StoredUser = {
    id: randomId(),
    name: name.trim(),
    email: normalized,
    createdAt: now.toISOString(),
    salt: bytesToBase64(salt),
    hash: bytesToBase64(hash),
    iterations: ITERATIONS,
  };
  users.push(user);
  storage.setItem(USERS_KEY, JSON.stringify(users));
  await startSession(storage, user.id, now);
  return toPublic(user);
}

export async function login(
  storage: StorageLike,
  email: string,
  password: string,
  now = new Date(),
): Promise<PublicUser> {
  const normalized = normalizeEmail(email);
  const user = loadUsers(storage).find((u) => u.email === normalized);
  // Erro genérico de propósito: não entrega se o e-mail existe ou não.
  if (!user) throw new AuthError("E-mail ou senha incorretos.");
  const hash = await pbkdf2(password, base64ToBytes(user.salt), user.iterations);
  if (!safeEqual(hash, base64ToBytes(user.hash)))
    throw new AuthError("E-mail ou senha incorretos.");
  await startSession(storage, user.id, now);
  return toPublic(user);
}

export async function currentUser(
  storage: StorageLike,
  now = new Date(),
): Promise<PublicUser | null> {
  const token = storage.getItem(SESSION_TOKEN_KEY);
  if (!token) return null;
  const tokenHash = await sha256Base64(token);
  const session = loadSessions(storage).find((s) => s.tokenHash === tokenHash);
  if (!session || new Date(session.expiresAt).getTime() <= now.getTime()) {
    storage.removeItem(SESSION_TOKEN_KEY);
    return null;
  }
  const user = loadUsers(storage).find((u) => u.id === session.userId);
  return user ? toPublic(user) : null;
}

export async function logout(storage: StorageLike): Promise<void> {
  const token = storage.getItem(SESSION_TOKEN_KEY);
  if (token) {
    const tokenHash = await sha256Base64(token);
    const sessions = loadSessions(storage).filter((s) => s.tokenHash !== tokenHash);
    storage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  }
  storage.removeItem(SESSION_TOKEN_KEY);
}

/**
 * Migração do dado antigo (pré-login, chave única): só a PRIMEIRA conta
 * criada neste navegador herda o dado legado, e a chave antiga some.
 * Contas seguintes nascem limpas — nada vaza pra elas.
 * Retorna true se migrou.
 */
export function migrateLegacy(
  storage: StorageLike,
  legacyKey: string,
  userId: string,
  suffix: string,
): boolean {
  const legacy = storage.getItem(legacyKey);
  if (legacy === null) return false;
  const isFirstUser = loadUsers(storage).length <= 1;
  const target = dataKey(userId, suffix);
  if (!isFirstUser || storage.getItem(target) !== null) return false;
  storage.setItem(target, legacy);
  storage.removeItem(legacyKey);
  return true;
}
