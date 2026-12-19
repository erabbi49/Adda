import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, LockKeyhole, MessageCircle, Search, ShieldCheck, Users } from "lucide-react";

type User = { id: string; username: string; displayName: string; email: string | null; phone: string | null };
type Mode = "login" | "register";

const starters = [
  { icon: MessageCircle, title: "Private chats", detail: "Conversations between you and your contacts." },
  { icon: Users, title: "Groups", detail: "Bring people together in one conversation." },
  { icon: ShieldCheck, title: "Privacy first", detail: "Message requests help you control who can reach you." }
];

export default function App() {
  const [mode, setMode] = useState<Mode>("register");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [apiReady, setApiReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/health", { credentials: "same-origin" })
      .then((r) => { if (!r.ok) throw new Error("API unavailable"); return r.json(); })
      .then(() => {
        if (!active) return;
        setApiReady(true);
        return fetch("/api/auth/me", { credentials: "same-origin" });
      })
      .then(async (r) => {
        if (!active || !r) return;
        if (r.ok) {
          const data = await r.json() as { user: User };
          setUser(data.user);
        }
      })
      .catch(() => { if (active) setApiReady(false); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch(mode === "register" ? "/api/auth/register" : "/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password, ...(mode === "register" ? { displayName, email, phone } : {}) })
      });
      const data = await response.json() as { user?: User; error?: string };
      if (!response.ok || !data.user) throw new Error(data.error || "Something went wrong. Please try again.");
      setUser(data.user);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
    setUser(null);
    setPassword("");
    setMode("login");
  }

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Hello home"><span className="brand-mark">h</span><span>Hello</span></a>
        <button className="icon-button" aria-label="Search" disabled><Search size={19} /></button>
      </header>
      <section className="hero">
        <div className="eyebrow"><span className="pulse" /> YOUR SPACE TO CONNECT</div>
        <h1>Say hello to<br /><span>better conversations.</span></h1>
        <p className="intro">A calmer place for your messages, people, and groups. Your conversations start here.</p>
        <section className="auth-card" aria-label="Account access">
          {user ? (
            <div className="signed-in">
              <div className="feature-icon"><ShieldCheck size={20} /></div>
              <h2>Welcome, {user.displayName}</h2>
              <p className="auth-subtitle">Signed in as @{user.username}</p>
              <p className="api-note">Your Hello account is ready. Messaging features are being built next.</p>
              <button className="primary" onClick={logout}>Sign out <ArrowRight size={16} /></button>
            </div>
          ) : (
            <>
              <div className="auth-heading">
                <div><div className="auth-kicker"><LockKeyhole size={13} /> HELLO ACCOUNT</div><h2>{mode === "register" ? "Create your account" : "Welcome back"}</h2></div>
                <div className="mode-switch">
                  <button className={mode === "login" ? "selected" : ""} onClick={() => { setMode("login"); setError(""); }}>Log in</button>
                  <button className={mode === "register" ? "selected" : ""} onClick={() => { setMode("register"); setError(""); }}>Sign up</button>
                </div>
              </div>
              {!apiReady && !loading && <p className="api-warning">Account service is not deployed yet. You can preview the interface; sign-in will become available after backend deployment.</p>}
              <form onSubmit={submit}>
                {mode === "register" && <label>Display name<input autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your name" maxLength={48} required /></label>}
                <label>Username<input autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Choose a username" minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]+" required /></label>
                <label>Password<input autoComplete={mode === "register" ? "new-password" : "current-password"} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "register" ? "At least 10 characters" : "Your password"} minLength={mode === "register" ? 10 : 1} maxLength={128} required /></label>
                {mode === "register" && <div className="optional-fields"><label>Email <span>OPTIONAL</span><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label><label>Phone <span>OPTIONAL</span><input type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+880..." /></label></div>}
                {error && <p className="form-error" role="alert">{error}</p>}
                <button className="primary submit" type="submit" disabled={!apiReady || loading || submitting}>{submitting ? "Please wait…" : mode === "register" ? "Create account" : "Log in"} <ArrowRight size={16} /></button>
              </form>
              <p className="auth-foot">By continuing, you agree to use Hello respectfully and keep your account secure.</p>
            </>
          )}
        </section>
      </section>
      <section className="features" aria-label="Hello features">
        {starters.map(({ icon: Icon, title, detail }) => (
          <article className="feature" key={title}>
            <div className="feature-icon"><Icon size={20} strokeWidth={1.8} /></div>
            <h2>{title}</h2><p>{detail}</p>
          </article>
        ))}
      </section>
      <footer>HELLO <span>·</span> A NEW WAY TO STAY CLOSE</footer>
    </main>
  );
}
