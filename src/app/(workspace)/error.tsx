"use client";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return <div className="card empty" role="alert">
    <h2>Unable to load this page</h2>
    <p>Try loading the workspace again.</p>
    <button className="button" onClick={reset}>Try again</button>
  </div>;
}
