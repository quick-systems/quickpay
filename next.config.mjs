const isDev = process.env.NODE_ENV === "development";

export const contentSecurityPolicy = [
  "default-src 'self'",
  // Stripe.js and Embedded Checkout (the popup and embed previews load the same checkout sellers embed), as Stripe's
  // security guide lists them.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://js.stripe.com https://*.js.stripe.com https://checkout.stripe.com https://va.vercel-scripts.com`,
  "style-src 'self' 'unsafe-inline'",
  // Product pages show the seller's own logo and product image, which may be hosted anywhere over HTTPS.
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' https://api.stripe.com https://checkout.stripe.com https://va.vercel-scripts.com${isDev ? " ws: wss:" : ""}`,
  "frame-src 'self' https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://checkout.stripe.com",
  "form-action 'self' https://discord.com https://checkout.stripe.com",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  // Report-only needs somewhere to send violations: report-to for Chromium (named in Reporting-Endpoints below),
  // report-uri for Safari and Firefox. Both point at /api/csp-report, which logs a short summary.
  "report-uri /api/csp-report",
  "report-to csp",
].join("; ");

export const REPORTING_ENDPOINTS = 'csp="/api/csp-report"';

// Public legal pages. The drafts used to be served at /legal/preview/<slug>; those links now lead to the published page.
export const LEGAL_SLUGS = ["terms", "privacy", "cookies", "seller-terms", "dpa"];

export function legalRedirects() {
  return [
    ...LEGAL_SLUGS.map((slug) => ({ source: `/legal/preview/${slug}`, destination: `/${slug}`, permanent: true })),
    { source: "/legal/preview", destination: "/terms", permanent: true },
    { source: "/legal", destination: "/terms", permanent: true },
    // An old address search engines still know. Next strips a trailing slash first, so /privacy-policy/ gets here too.
    { source: "/privacy-policy", destination: "/privacy", permanent: true },
  ];
}

// The homepage used to link a payment links page that was never built. Product pages are what it meant.
export const PAGE_REDIRECTS = Object.freeze([{ source: "/payment-links", destination: "/sell-digital-products", permanent: true }]);

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Don't advertise the framework/version to attackers.
  poweredByHeader: false,

  serverExternalPackages: ["@prisma/client", ".prisma/client"],

  async redirects() {
    return [...legalRedirects(), ...PAGE_REDIRECTS];
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
          { key: "Reporting-Endpoints", value: REPORTING_ENDPOINTS },
          // Only sent over HTTPS in production; ignored on http://localhost.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        ],
      },
      {
        // The embed script is meant to be loaded from customers' domains.
        source: "/quickpay.v1.js",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Cache-Control", value: "public, max-age=300" },
        ],
      },
    ];
  },
};

export default nextConfig;
