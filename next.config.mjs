/** @type {import('next').NextConfig} */
const nextConfig = {
  // Don't advertise the framework/version to attackers.
  poweredByHeader: false,

  // Prisma's client is generated into node_modules and changes whenever the
  // schema does. Bundling it lets Turbopack serve a stale copy after a
  // regenerate, which shows up as "Cannot read properties of undefined" on a
  // model that plainly exists. Loading it externally at runtime avoids that.
  serverExternalPackages: ["@prisma/client", ".prisma/client"],

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // The dashboard should never be framed; clickjacking a payout page is
          // a real risk. The embed does not frame us, it calls the API.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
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
