import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";

export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return <main className="auth-shell"><Card className="auth-card">
    <Link href="/" className="brand" aria-label="Compliance Pilot by Avero">
      <span className="brand-icon"><ShieldCheck size={23} /></span>
      <span className="brand-text">Compliance Pilot<span className="brand-attribution">by Avero</span></span>
    </Link>
    <h1>{title}</h1>
    {children}
  </Card></main>;
}
