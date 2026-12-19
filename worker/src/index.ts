interface Env {
  DB: D1Database;
  SESSION_DAYS?: string;
}

type UserRow = {
  id: string;
  username: string;
  display_name: string;
  email: string | null;
  phone: string | null;
  disabled_at: number | null;
};

const encoder = new TextEncoder();
const SESSION_COOKIE = "hello_session";
const PASSWORD_ITERATIONS = 310_000;
const SESSION_SECONDS = 60 * 60 * 24 * 30;

function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}

function randomToken(bytes = 32): string {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(data, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function derivePassword(password: string, saltHex: string): Promise<string> {
  const salt = Uint8Array.from(saltHex.match(/.{2}/g) ?? [], (b) => parseInt(b, 16));
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PASSWORD_ITERATIONS },
    key,
    256
  );
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function cookie(value: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function getCookie(request: Request, name: string): string | null {
  const raw = request.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=") || null;
  }
  return null;
}

async function createSession(db: D1Database, userId: string): Promise<{ token: string; expiresAt: number }> {
  const token = randomToken();
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + SESSION_SECONDS;
  await db.prepare(
    "INSERT INTO sessions (token_hash,user_id,created_at,expires_at,last_seen_at) VALUES (?,?,?,?,?)"
  ).bind(await sha256(token), userId, now, expiresAt, now).run();
  return { token, expiresAt };
}

async function currentUser(request: Request, db: D1Database): Promise<UserRow | null> {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const now = Math.floor(Date.now() / 1000);
  return db.prepare(`
    SELECT u.id,u.username,u.display_name,u.email,u.phone,u.disabled_at
    FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>? AND u.disabled_at IS NULL
  `).bind(await sha256(token), now).first<UserRow>();
}

function publicUser(user: UserRow) {
  return { id: user.id, username: user.username, displayName: user.display_name, email: user.email, phone: user.phone };
}

async function handleRegister(request: Request, env: Env): Promise<Response> {
  const input = await request.json() as Record<string, unknown>;
  const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
  const displayName = typeof input.displayName === "string" ? input.displayName.trim() : "";
  const password = typeof input.password === "string" ? input.password : "";
  const email = typeof input.email === "string" && input.email.trim() ? input.email.trim().toLowerCase() : null;
  const phone = typeof input.phone === "string" && input.phone.trim() ? input.phone.trim() : null;

  if (!/^[a-z0-9_]{3,24}$/.test(username)) return json({ error: "Username must be 3–24 characters: letters, numbers or underscore." }, 400);
  if (displayName.length < 1 || displayName.length > 48) return json({ error: "Display name must be 1–48 characters." }, 400);
  if (password.length < 10 || password.length > 128) return json({ error: "Password must be 10–128 characters." }, 400);
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return json({ error: "Enter a valid email address." }, 400);
  if (phone && phone.length > 32) return json({ error: "Phone number is too long." }, 400);

  const salt = randomToken(16);
  const passwordHash = await derivePassword(password, salt);
  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  try {
    await env.DB.prepare(`
      INSERT INTO users (id,username,password_hash,password_salt,display_name,email,phone,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)
    `).bind(id, username, passwordHash, salt, displayName, email, phone, now, now).run();
  } catch {
    return json({ error: "That username is unavailable." }, 409);
  }
  const session = await createSession(env.DB, id);
  const user: UserRow = { id, username, display_name: displayName, email, phone, disabled_at: null };
  return json({ user: publicUser(user) }, 201, { "set-cookie": cookie(session.token, SESSION_SECONDS) });
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
  const input = await request.json() as Record<string, unknown>;
  const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (!/^[a-z0-9_]{3,24}$/.test(username) || password.length > 128 || !password) {
    return json({ error: "Invalid username or password." }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const limit = await env.DB.prepare("SELECT failed_count,window_started_at,locked_until FROM login_limits WHERE username_key=?")
    .bind(username).first<{ failed_count: number; window_started_at: number; locked_until: number | null }>();
  if (limit?.locked_until && limit.locked_until > now) {
    return json({ error: "Too many attempts. Try again later." }, 429, { "retry-after": String(limit.locked_until - now) });
  }

  const user = await env.DB.prepare(
    "SELECT id,username,display_name,email,phone,password_hash,password_salt,disabled_at FROM users WHERE username=? COLLATE NOCASE"
  ).bind(username).first<UserRow & { password_hash: string; password_salt: string }>();

  const salt = user?.password_salt ?? "00000000000000000000000000000000";
  const expected = user?.password_hash ?? "0000000000000000000000000000000000000000000000000000000000000000";
  const actual = await derivePassword(password, salt);
  if (!user || user.disabled_at || !safeEqual(actual, expected)) {
    const start = !limit || now - limit.window_started_at > 900 ? now : limit.window_started_at;
    const count = start === now ? 1 : (limit?.failed_count ?? 0) + 1;
    const lockedUntil = count >= 8 ? now + 900 : null;
    await env.DB.prepare(`
      INSERT INTO login_limits (username_key,failed_count,window_started_at,locked_until) VALUES (?,?,?,?)
      ON CONFLICT(username_key) DO UPDATE SET failed_count=excluded.failed_count,window_started_at=excluded.window_started_at,locked_until=excluded.locked_until
    `).bind(username, count, start, lockedUntil).run();
    return json({ error: "Invalid username or password." }, 401);
  }

  await env.DB.prepare("DELETE FROM login_limits WHERE username_key=?").bind(username).run();
  const session = await createSession(env.DB, user.id);
  return json({ user: publicUser(user) }, 200, { "set-cookie": cookie(session.token, SESSION_SECONDS) });
}

async function handleMe(request: Request, env: Env): Promise<Response> {
  const user = await currentUser(request, env.DB);
  return user ? json({ user: publicUser(user) }) : json({ error: "Not signed in." }, 401);
}

async function handleLogout(request: Request, env: Env): Promise<Response> {
  const token = getCookie(request, SESSION_COOKIE);
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await sha256(token)).run();
  return json({ ok: true }, 200, { "set-cookie": cookie("", 0) });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" } });
    }
    if (url.pathname === "/api/health" && request.method === "GET") return json({ ok: true, app: "Hello" });
    if (url.pathname === "/api/auth/register" && request.method === "POST") return handleRegister(request, env);
    if (url.pathname === "/api/auth/login" && request.method === "POST") return handleLogin(request, env);
    if (url.pathname === "/api/auth/me" && request.method === "GET") return handleMe(request, env);
    if (url.pathname === "/api/auth/logout" && request.method === "POST") return handleLogout(request, env);
    return json({ error: "Not found." }, 404);
  }
};
