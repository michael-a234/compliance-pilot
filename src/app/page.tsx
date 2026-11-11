import Link from "next/link";
import { ArrowRight, Check, ClipboardCheck, Cloud, FileText, ShieldAlert, ShieldCheck } from "lucide-react";

const features = [
  { icon: Cloud, title: "Automated Evidence Collection", description: "Connect AWS and collect security configurations automatically.", upcoming: true },
  { icon: ClipboardCheck, title: "SOC 2 Readiness", description: "Assess controls and track compliance gaps.", upcoming: false },
  { icon: FileText, title: "Policy Management", description: "Create and manage security policies.", upcoming: true },
  { icon: ShieldAlert, title: "Risk & Vendor Management", description: "Track risks and third-party compliance.", upcoming: true },
];

export default function HomePage() {
  return <div className="landing">
    <header className="landing-header"><nav className="landing-inner landing-nav" aria-label="Main navigation">
      <Link href="/" className="brand" aria-label="Compliance Pilot by Avero">
        <span className="brand-icon"><ShieldCheck size={22} /></span>
        <span className="brand-text">Compliance Pilot<span className="brand-attribution">by Avero</span></span>
      </Link>
      <div className="landing-nav-links"><a href="#features">Features</a><a href="#how-it-works">How It Works</a></div>
      <div className="landing-actions"><Link href="/sign-in">Sign In</Link><Link className="button primary" href="/sign-up">Get Started</Link></div>
    </nav></header>
    <main>
      <section className="landing-hero"><div className="landing-inner landing-hero-grid">
        <div>
          <h1>SOC 2 Readiness,<br />Made Simple.</h1>
          <p>Connect your systems, automate security evidence collection, manage policies, and track your compliance readiness—all in one place.</p>
          <div className="landing-actions"><Link className="button primary" href="/sign-up">Get Started Free <ArrowRight size={16} /></Link>
            <Link className="button" href="/demo">View Demo</Link></div>
          <p className="landing-availability">SOC 2 assessments are available now. Automated AWS evidence collection is coming soon.</p>
        </div>
        <div className="landing-preview">
          <div className="landing-preview-header"><span className="icon-tile blue"><ClipboardCheck size={19} /></span><div>
            <strong>SOC 2 Security assessment</strong><p>Starter control catalog</p>
          </div></div>
          {["Code of conduct", "Risk identification", "Privileged authentication", "Security monitoring"].map((label) => <div className="landing-preview-row" key={label}><Check size={16} aria-hidden />{label}</div>)}
          <Link className="landing-preview-link" href="/demo/assessments">Explore the assessment demo <ArrowRight size={15} /></Link>
        </div>
      </div></section>
      <section id="features" className="landing-inner landing-section">
        <h2>Features</h2>
        <div className="landing-feature-grid">{features.map(({ icon: Icon, title, description, upcoming }) => <article className="card landing-feature" key={title}>
          <Icon size={22} aria-hidden /><h3>{title}</h3><p>{description}</p>{upcoming && <span className="badge">Coming soon</span>}
        </article>)}</div>
      </section>
      <section id="how-it-works" className="landing-steps"><div className="landing-inner landing-section">
        <h2>How It Works</h2>
        <ol><li>Create your company workspace.</li><li>Connect your systems and assess your controls.</li><li>Track readiness and resolve gaps.</li></ol>
      </div></section>
    </main>
    <footer className="landing-inner landing-footer"><strong>Avero Safety</strong><span>Compliance Pilot by Avero</span></footer>
  </div>;
}
