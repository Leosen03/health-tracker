import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `npm run dev` schriebe sonst jede Eingabe ins Terminal, auch Passwörter und den Schlüssel für Garmin.
  logging: { serverFunctions: false },
  // Alte Adressen. Nur vorläufig umgeleitet, damit kein Browser sich das für immer merkt. Was hinter dem Fragezeichen steht, geht mit.
  redirects: async () => [
    { source: "/eintragen", destination: "/tagebuch", permanent: false },
    { source: "/eintragen/training", has: [{ type: "query", key: "plan" }], destination: "/eintragen/training/workout", permanent: false },
  ],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Die App ist nur für uns beide und soll in keiner Suche auftauchen.
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          // Fremde Seiten dürfen die App nicht einbetten und so zu Klicks verleiten.
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
