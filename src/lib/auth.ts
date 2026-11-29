/**
 * Autenticação por senha única (ADR-0003, docs/08-seguranca.md). Só Web Crypto: roda no Node e
 * no middleware Edge. Cookie `studyos_auth` = `<expiraçãoEpochSegundos>.<HMAC-SHA256 base64url>`.
 */

export const AUTH_COOKIE = "studyos_auth";
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

const encoder = new TextEncoder();
const EXP_RE = /^\d{1,12}$/;
const SIG_RE = /^[A-Za-z0-9_-]{43}$/;

function toBase64Url(bytes: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

async function hmac(secret: string, data: string): Promise<ArrayBuffer> {
  return crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(data));
}

/** Comparação em tempo constante de dois buffers do mesmo tamanho (HMACs têm 32 bytes). */
function constantTimeEqual(a: ArrayBuffer, b: ArrayBuffer): boolean {
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Senha e segredo do ambiente; null se algum faltar (o login nunca aceita sem senha configurada). */
export function authConfig(): { password: string; secret: string } | null {
  const password = process.env.APP_PASSWORD;
  const secret = process.env.AUTH_SECRET;
  if (!password || !secret) return null;
  return { password, secret };
}

/**
 * Compara a senha digitada com a configurada em tempo constante: compara os HMACs das duas
 * strings, que têm sempre o mesmo tamanho, então o tempo não revela nada sobre a senha.
 */
export async function passwordMatches(input: string, expected: string, secret: string): Promise<boolean> {
  if (!expected) return false;
  const [a, b] = await Promise.all([hmac(secret, input), hmac(secret, expected)]);
  return constantTimeEqual(a, b);
}

export async function createSessionToken(secret: string, nowMs: number = Date.now()): Promise<string> {
  const exp = Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS;
  return `${exp}.${toBase64Url(await hmac(secret, String(exp)))}`;
}

export async function verifySessionToken(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): Promise<boolean> {
  if (!secret) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [exp, sig] = parts;
  if (!EXP_RE.test(exp) || !SIG_RE.test(sig)) return false;
  if (Number(exp) * 1000 <= nowMs) return false;
  // crypto.subtle.verify compara em tempo constante.
  return crypto.subtle.verify("HMAC", await hmacKey(secret), fromBase64Url(sig), encoder.encode(exp));
}

const COOKIE_FLAGS = "HttpOnly; Secure; SameSite=Lax; Path=/";

export function sessionCookie(token: string): string {
  return `${AUTH_COOKIE}=${token}; ${COOKIE_FLAGS}; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearSessionCookie(): string {
  return `${AUTH_COOKIE}=; ${COOKIE_FLAGS}; Max-Age=0`;
}

/** Valor de um cookie a partir do header Cookie. */
export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

/** true se o header Cookie tem uma sessão válida para o AUTH_SECRET atual. */
export async function isAuthenticated(cookieHeader: string | null): Promise<boolean> {
  const token = readCookie(cookieHeader, AUTH_COOKIE);
  const secret = process.env.AUTH_SECRET ?? "";
  return token !== null && verifySessionToken(token, secret);
}
