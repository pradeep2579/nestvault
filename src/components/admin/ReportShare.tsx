"use client";

import { useState } from "react";

export default function ReportShare({ links, text }: { links: { label: string; href: string }[]; text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt("Copy this report", text); }
  }
  return <div className="admin-row" style={{ flexWrap: "wrap", gap: 10 }}>
    {links.map(link => <a key={link.href} className="admin-button" href={link.href} target="_blank" rel="noopener noreferrer">{link.label} <span aria-hidden="true">↗</span></a>)}
    <button type="button" className="admin-button admin-button-outline" onClick={copy}>{copied ? "Copied ✓" : "Copy text"}</button>
  </div>;
}
