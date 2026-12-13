/** @type {import('next').NextConfig} */
// Next.js dev mode (React Refresh / hot reload) needs eval and a websocket.
// Without these the page never hydrates and nothing is clickable locally.
// Production builds do not get these extra permissions.
const isDev = process.env.NODE_ENV === "development";
const devScript = isDev ? " 'unsafe-eval'" : "";
const devConnect = isDev ? " ws://localhost:* ws://127.0.0.1:*" : "";

// The browser only talks to this site and Supabase. OpenAI, Gemini, Facebook and
// the die-cut service are called by the server, so they are not listed here.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
  { key: "Content-Security-Policy", value: `default-src 'self'; script-src 'self' 'unsafe-inline'${devScript}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://*.supabase.co${devConnect}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` },
];

const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
