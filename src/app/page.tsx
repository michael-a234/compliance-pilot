import Link from "next/link";
import { ArrowRight, Check, ClipboardCheck, Cloud, FileText, ShieldAlert, ShieldCheck } from "lucide-react";

const features = [
  { icon: Cloud, title: "AWS security checks", description: "Review S3 Public Access Block findings and saved evidence in the AWS pilot." },
  { icon: ClipboardCheck, title: "Risk assessments", description: "Reuse AWS checklists, score risks, and assign mitigation owners and due dates." },
  { icon: FileText, title: "Policy templates", description: "Generate, review, and export security policies from eight editable templates." },
  { icon: ShieldAlert, title: "Vendor evidence", description: "Track missing and expiring vendor documents and upload files privately." },
];

export default function HomePage() {
  return <div className="landing">
    <header className="landing-header"><nav className="landing-inner landing-nav" aria-label="Main navigation">
      <Link href="/" className="brand" aria-label="Compliance Pilot by Avero">
        <span className="brand-icon"><ShieldCheck size={22} /></span>
        <span className="brand-text">Compliance Pilot<span className="brand-attribution">by Avero</span></span>
      </Link>
      <div className="landing-nav-links"><a href="#features">Features</a><a href="#how-it-works">How It Works</a></div>
      <div className="landing-actions"><Link href="/sign-in">Sign In</Link><Link className="button primary" href="/sign-up">Create workspace</Link></div>
    </nav></header>
    <main>
      <section className="landing-hero"><div className="landing-inner landing-hero-grid">
        <div>
          <h1>Organize your SOC 2 readiness.</h1>
          <p>Review AWS findings, assign risk mitigations, and prepare policies and vendor evidence in one workspace.</p>
          <div className="landing-actions"><Link className="button primary" href="/sign-up">Create a workspace <ArrowRight size={16} /></Link>
            <Link className="button" href="/demo">Explore demo</Link></div>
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
        <div className="landing-feature-grid">{features.map(({ icon: Icon, title, description }) => <article className="card landing-feature" key={title}>
          <Icon size={22} aria-hidden /><h3>{title}</h3><p>{description}</p>
        </article>)}</div>
      </section>
      <section id="how-it-works" className="landing-steps"><div className="landing-inner landing-section">
        <h2>How It Works</h2>
        <ol><li>Create your company workspace.</li><li>Review your AWS findings and SOC 2 controls.</li><li>Assign mitigations and collect evidence.</li></ol>
      </div></section>
    </main>
    <footer className="landing-inner landing-footer"><strong>Avero Safety</strong><span>Compliance Pilot by Avero</span></footer>
  </div>;
}
