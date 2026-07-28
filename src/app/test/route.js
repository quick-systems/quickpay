// A plain-HTML sandbox for the checkout embed, served at /test. Kept as raw HTML
// (not a React page) so the widget script is parser-inserted exactly like on a
// customer's site - document.currentScript and DOMContentLoaded both behave, so
// the API base resolves to this origin instead of production.
export const dynamic = "force-dynamic";

export function GET() {
  // Development only: the ids below are real, and a public sandbox that mints
  // Stripe sessions against a live button has no place in production.
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>quickpay checkout test</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;background:#0a0710;color:#fff;font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:24px}
    h1{margin:0;font-size:24px;font-weight:800}
    p{margin:0;color:#8a8a90;font-size:14px;max-width:420px}
    code{color:#b66dff;font-family:ui-monospace,monospace;font-size:12px}
  </style>
</head>
<body>
  <h1>Checkout button test</h1>
  <p>Embedded exactly as a customer would. Website <code>web_1817085d95795103</code>, button <code>btn_35e92d2ff71a6b88</code>.</p>
  <quickpay-checkout-button
    website-id="web_1817085d95795103"
    checkout-button-id="btn_35e92d2ff71a6b88"
  ></quickpay-checkout-button>
  <script src="/quickpay.v1.js"></script>
</body>
</html>`;

  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
