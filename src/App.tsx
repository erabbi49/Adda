import { MessageCircle, Search, ShieldCheck, Users } from "lucide-react";

const starters = [
  { icon: MessageCircle, title: "Private chats", detail: "Conversations between you and your contacts." },
  { icon: Users, title: "Groups", detail: "Bring people together in one conversation." },
  { icon: ShieldCheck, title: "Privacy first", detail: "Message requests help you control who can reach you." }
];

export default function App() {
  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Hello home"><span className="brand-mark">h</span><span>Hello</span></a>
        <button className="icon-button" aria-label="Search"><Search size={19} /></button>
      </header>
      <section className="hero">
        <div className="eyebrow"><span className="pulse" /> YOUR SPACE TO CONNECT</div>
        <h1>Say hello to<br /><span>better conversations.</span></h1>
        <p className="intro">A calmer place for your messages, people, and groups. Your conversations start here.</p>
        <div className="actions">
          <button className="primary" disabled>Get started <span aria-hidden="true">→</span></button>
          <span className="coming">Account setup is coming next</span>
        </div>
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
