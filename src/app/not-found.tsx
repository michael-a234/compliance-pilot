import Link from "next/link";

export default function NotFound() {
  return <main className="auth-shell"><div className="card empty">
    <h1>Page not found</h1><Link href="/" className="button">Return to overview</Link>
  </div></main>;
}
