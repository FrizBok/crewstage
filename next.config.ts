import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // Wird zur Laufzeit gelesen, deshalb muss der Ordner mit ins fertige Paket.
  outputFileTracingIncludes: { '/**': ['./emails/**/*'] },
  // Beide lesen eigene Dateien neben ihrem Code und lassen sich nicht zusammenpacken.
  serverExternalPackages: ['pdfkit', 'fontkit'],
  experimental: {
    // Etwas mehr als das größte erlaubte Bild (src/server/files.ts).
    serverActions: { bodySizeLimit: '6mb' },
  },
  // So steht die Adresse in den QR-Codes, siehe labelAddress in src/server/stock/label-model.ts.
  rewrites: async () => [{ source: '/E/:code', destination: '/e/:code' }],
  headers: async () => [
    {
      source: '/(.*)',
      headers: [
        {
          key: 'Content-Security-Policy',
          value:
            "base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' blob: data:",
        },
        // Browser beachten das nur über HTTPS, lokal stört es also nicht.
        { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    },
  ],
};

export default config;
