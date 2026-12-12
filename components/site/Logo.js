import Link from "next/link";

// PackForge logo: a small folded-box mark + the name.
export function LogoMark({ className = "h-8 w-8" }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="pf-logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6D4BFF" />
          <stop offset="0.55" stopColor="#9B3FE0" />
          <stop offset="1" stopColor="#E0457F" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#pf-logo-g)" />
      <path d="M16 7.5l7.5 4.2v8.6L16 24.5l-7.5-4.2v-8.6L16 7.5z" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M8.5 11.7L16 16l7.5-4.3M16 16v8.5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export default function Logo({ dark = false, className = "" }) {
  return (
    <Link href="/" className={`inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${className}`} aria-label="PackForge AI home">
      <LogoMark />
      <span className={`text-lg font-extrabold tracking-tight ${dark ? "text-white" : "text-ink"}`}>
        PackForge<span className={dark ? "text-fuchsia-300" : "text-primary"}> AI</span>
      </span>
    </Link>
  );
}
