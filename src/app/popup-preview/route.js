const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Checkout preview</title>
<style>
  html,body{margin:0;min-height:100%;background:#eceaf1;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1d1a24}
  main{max-width:720px;margin:0 auto;padding:40px 24px}
  .site{display:flex;flex-direction:column;gap:14px;padding:24px;border-radius:16px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.06)}
  .bar{height:12px;border-radius:6px;background:#e3e0ea}
  .bar.short{width:55%}
  h1{margin:0;font-size:20px}
</style>
</head>
<body>
<main>
  <div class="site">
    <h1>Your store page</h1>
    <div class="bar"></div>
    <div class="bar short"></div>
    <quickpay-checkout-button></quickpay-checkout-button>
  </div>
</main>
<script src="/quickpay.v1.js" data-quickpay-preview></script>
</body>
</html>`;

export function GET() {
  return new Response(PAGE, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
