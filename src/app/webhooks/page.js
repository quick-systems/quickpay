import { FinalCta } from "@/components/home/Sections";
import MarketingPage from "@/components/seo/MarketingPage";
import { CheckList, CodeBlock, FaqList, FeatureGrid, LandingHero, LandingSection, RelatedLinks } from "@/components/seo/Landing";
import { intlLocale } from "@/lib/i18n";
import { getT } from "@/lib/i18n-server";
import { planCatalog } from "@/lib/plans";
import { breadcrumbJsonLd, landingMetadata, softwareApplicationJsonLd } from "@/lib/seo";
import { MAX_AUTO_ATTEMPTS, RETRY_DELAYS_MS } from "@/lib/webhook-deliveries";
import { quickpayLimits } from "@/lib/plan-features";
import { API_RATE_LIMIT } from "@/lib/api-keys";

const PATH = "/webhooks";

// Search intent: developers checking how quickpay's payment webhooks are signed, retried and deduplicated. The
// headers, events and signing scheme are the ones lib/deliver-webhook.js and the Stripe webhook route send, and
// the three verification examples were run against that signing code.
export async function generateMetadata({ searchParams }) {
  const [t, query] = await Promise.all([getT(), searchParams]);
  return landingMetadata({
    path: PATH,
    lang: t.lang,
    query,
    title: t("Payment webhooks with HMAC-SHA256 signatures"),
    description: t("Signed JSON events for completed, refunded and disputed payments. Verify the HMAC-SHA256 signature in Node.js, PHP or Python and handle retries by event id."),
  });
}

const HEADERS = `Content-Type: application/json
User-Agent: quickpay-webhooks/1
X-Quickpay-Event: payment.completed
X-Quickpay-Event-Id: evt_...
X-Quickpay-Attempt: 2
X-Quickpay-Timestamp: 1758000000
X-Quickpay-Signature: sha256=<hex>`;

const PAYLOAD = `{
  "id": "evt_...",
  "event": "payment.completed",
  "created": 1758000000,
  "data": {
    "sale_id": "...",
    "website_id": "web_...",
    "button_id": "btn_...",
    "product": "VIP rank",
    "amount": 9.99,
    "currency": "USD",
    "customer_email": "buyer@example.com",
    "payment_intent": "pi_...",
    "receipt_url": "https://pay.stripe.com/receipts/...",
    "invoice_url": null,
    "invoice_pdf": null,
    "created_at": "2026-01-01T12:00:00.000Z"
  }
}`;

const NODE = `import crypto from "node:crypto";
import http from "node:http";

const SECRET = process.env.QUICKPAY_WEBHOOK_SECRET; // whsec_...
const handled = new Set(); // Keep this in your database.

function verify(rawBody, timestamp, signature, secret) {
  if (!secret || !/^\\d+$/.test(timestamp ?? "") || typeof signature !== "string") return false;
  // Reject old timestamps, so a captured request cannot be replayed later.
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const expected = Buffer.from(
    "sha256=" + crypto.createHmac("sha256", secret).update(\`\${timestamp}.\`).update(rawBody).digest("hex")
  );
  const given = Buffer.from(signature);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

http
  .createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const rawBody = Buffer.concat(chunks);
      if (!verify(rawBody, req.headers["x-quickpay-timestamp"], req.headers["x-quickpay-signature"], SECRET)) {
        res.writeHead(400).end("invalid signature");
        return;
      }
      const event = JSON.parse(rawBody);
      if (!handled.has(event.id)) {
        handled.add(event.id);
        // Act on event.event and event.data here: grant on payment.completed, revoke on payment.refunded.
      }
      res.writeHead(200).end("ok");
    });
  })
  .listen(3000);`;

const PHP = `<?php
function quickpay_verify(string $rawBody, ?string $timestamp, ?string $signature, string $secret): bool
{
    if ($secret === '' || $timestamp === null || $signature === null || !ctype_digit($timestamp)) {
        return false;
    }
    // Reject old timestamps, so a captured request cannot be replayed later.
    if (abs(time() - (int) $timestamp) > 300) {
        return false;
    }
    $expected = 'sha256=' . hash_hmac('sha256', $timestamp . '.' . $rawBody, $secret);
    return hash_equals($expected, $signature);
}

$rawBody = file_get_contents('php://input');
$valid = quickpay_verify(
    $rawBody,
    $_SERVER['HTTP_X_QUICKPAY_TIMESTAMP'] ?? null,
    $_SERVER['HTTP_X_QUICKPAY_SIGNATURE'] ?? null,
    (string) getenv('QUICKPAY_WEBHOOK_SECRET') // whsec_...
);
if (!$valid) {
    http_response_code(400);
    exit('invalid signature');
}

$event = json_decode($rawBody, true);
// Skip $event['id'] if you handled it before (keep the ids in your database),
// then act on $event['event'] and $event['data'].
http_response_code(200);
echo 'ok';`;

const PYTHON = `import hashlib
import hmac
import json
import os
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

SECRET = os.environ["QUICKPAY_WEBHOOK_SECRET"]  # whsec_...
handled = set()  # Keep this in your database.


def verify(raw_body: bytes, timestamp, signature, secret: str) -> bool:
    if not secret or not timestamp or not signature:
        return False
    if not (timestamp.isascii() and timestamp.isdigit()):
        return False
    # Reject old timestamps, so a captured request cannot be replayed later.
    if abs(time.time() - int(timestamp)) > 300:
        return False
    digest = hmac.new(secret.encode(), timestamp.encode() + b"." + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(("sha256=" + digest).encode(), signature.encode())


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        raw_body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        timestamp = self.headers.get("X-Quickpay-Timestamp")
        signature = self.headers.get("X-Quickpay-Signature")
        if not verify(raw_body, timestamp, signature, SECRET):
            self.send_response(400)
            self.end_headers()
            return
        event = json.loads(raw_body)
        if event["id"] not in handled:
            handled.add(event["id"])
            # Act on event["event"] and event["data"] here.
        self.send_response(200)
        self.end_headers()


HTTPServer(("", 8000), Handler).serve_forever()`;

const CURL = `curl https://quickpay.kotelek.dev/api/v1/sales?limit=2 \\
  -H "Authorization: Bearer $QUICKPAY_API_KEY"`;

const API_ANSWER = `{
  "object": "list",
  "data": [
    {
      "id": "sale_...",
      "object": "sale",
      "created_at": "2026-12-01T12:00:00.000Z",
      "source": "website",
      "item": "VIP rank",
      "amount": 9.99,
      "currency": "USD",
      "status": "paid"
    }
  ],
  "has_more": true,
  "next_cursor": "eyJ0Ijoi..."
}`;

// "1 minute, 5 minutes, 30 minutes, 2 hours ..." in the page's language, straight from the retry schedule.
function retryDelays(lang) {
  const locale = intlLocale(lang);
  const unit = (value, name) => new Intl.NumberFormat(locale, { style: "unit", unit: name, unitDisplay: "long" }).format(value);
  const parts = RETRY_DELAYS_MS.map((ms) => (ms < 3_600_000 ? unit(Math.round(ms / 60_000), "minute") : unit(Math.round(ms / 3_600_000), "hour")));
  return new Intl.ListFormat(locale, { type: "conjunction" }).format(parts);
}

export default async function WebhooksPage() {
  const t = await getT();
  const crumbs = [
    { name: t("Home"), path: "/" },
    { name: t("Payment webhooks"), path: PATH },
  ];

  return (
    <MarketingPage jsonLd={[breadcrumbJsonLd(crumbs), softwareApplicationJsonLd()]}>
      <LandingHero
        crumbs={crumbs}
        eyebrow={t("For developers")}
        title={t("Signed payment webhooks your backend can trust")}
        lead={t("When a payment completes, is refunded or is disputed, quickpay POSTs a signed JSON event to your endpoint. Verify the signature, remember the event id, and grant or revoke the purchase.")}
        secondary={{ href: "/docs#payment-webhooks", label: t("Read the webhook reference") }}
      />

      <LandingSection id="events" eyebrow={t("Events")} title={t("Payments and subscriptions, one format")}>
        <FeatureGrid
          items={[
            { title: "payment.completed", text: t("A payment succeeded. For delayed payment methods, once the money arrived.") },
            { title: "payment.refunded", text: t("The payment was fully refunded, from quickpay or from Stripe. A partial refund sends nothing.") },
            { title: "payment.refund_failed", text: t("A full refund failed or was canceled in Stripe, so the buyer was not paid back and the sale counts as paid again.") },
            { title: "payment.disputed", text: t("The buyer opened a dispute, or Stripe updated it. The event carries the dispute id, status and reason.") },
            { title: "payment.dispute_closed", text: t("The dispute closed, with its outcome: won, lost or other.") },
            { title: "subscription.created", text: t("A buyer subscribed to a recurring product, with or without a free trial.") },
            { title: "subscription.renewed", text: t("A renewal was paid and access runs for another period.") },
            { title: "subscription.payment_failed", text: t("A renewal failed. Stripe retries it and access continues for the grace period.") },
            { title: "subscription.updated", text: t("A cancellation was scheduled or withdrawn, or the price or billing changed.") },
            { title: "subscription.canceled", text: t("The subscription was canceled in Stripe and bills nothing more.") },
            { title: "subscription.ended", text: t("The buyer's access ended: after a cancellation, a refund, or a grace period that ran out.") },
            { title: "test", text: t("You clicked Send test event in the dashboard.") },
          ]}
        />
      </LandingSection>

      <LandingSection id="endpoints" eyebrow={t("Endpoints")} title={t("Several endpoints, each with the events it needs")}>
        <CheckList
          className="max-w-3xl"
          items={[
            t("Every website has a primary endpoint on every plan. Network adds up to {count} more per website.", { count: quickpayLimits("NETWORK").webhookEndpoints - 1 }),
            t("Each extra endpoint has its own signing secret, shown once, and receives every event or only the ones it subscribes to."),
            t("A new endpoint gets a signed test event at once, and the dashboard shows each endpoint's success rate, average answer time and last problem over 7 days."),
            t("Any past delivery can be replayed to its endpoint, on every plan: same body and event id, a fresh signature."),
          ]}
        />
      </LandingSection>

      <LandingSection id="format" eyebrow={t("Format")} title={t("Headers and body")}>
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <CodeBlock label={t("Request headers")} language="HTTP" code={HEADERS} />
          <CodeBlock label={t("Request body")} language="JSON" code={PAYLOAD} />
        </div>
        <CheckList
          className="mt-10 max-w-3xl"
          items={[
            t("amount is what the buyer paid in major units (9.99, not 999), after any discount."),
            t("The body's id stays the same on every retry. Recorded deliveries also send it as X-Quickpay-Event-Id."),
            t("X-Quickpay-Attempt is only sent on a retry. Each attempt is signed again with its own timestamp."),
          ]}
        />
      </LandingSection>

      <LandingSection
        id="verify"
        eyebrow={t("Verify")}
        title={t("Check the signature before you trust the request")}
        lead={t("The signature is HMAC-SHA256 of the timestamp, a dot and the raw request body, keyed with the website's signing secret (it starts with whsec_), sent as sha256= followed by the hex digest.")}
      >
        <div className="grid grid-cols-1 gap-6">
          <CodeBlock label="Node.js" language="JavaScript" code={NODE} />
          <CodeBlock label="PHP" language="PHP" code={PHP} />
          <CodeBlock label="Python" language="Python" code={PYTHON} />
        </div>
        <CheckList
          className="mt-10 max-w-3xl"
          items={[
            t("Read the raw request body for the check. Parsing the JSON and serializing it again can change the bytes."),
            t("Compare in constant time, and reject timestamps older than a few minutes to stop replays."),
            t("Rotate replaces the secret in the dashboard, and the old one stops working at once."),
          ]}
        />
      </LandingSection>

      <LandingSection id="replay-protection" eyebrow={t("Replay protection")} title={t("Refuse old and repeated requests")}>
        <CheckList
          className="max-w-3xl"
          items={[
            t("Reject a request whose X-Quickpay-Timestamp is more than 5 minutes away from your clock. Every attempt is signed with the time it is sent, so honest retries pass."),
            t("Store X-Quickpay-Event-Id (the body's id) once you handled an event, and answer 2xx without acting when the same id comes again."),
            t("Retries and replays keep the id, so this one check also covers them."),
          ]}
        />
      </LandingSection>

      <LandingSection
        id="api"
        eyebrow={t("REST API")}
        title={t("Read your sales from your own systems")}
        lead={t("On Network, API keys with scopes read sales, products, subscriptions and usage as JSON, {rate} requests a minute per key.", { rate: API_RATE_LIMIT })}
      >
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <CodeBlock label={t("Request")} language="Shell" code={CURL} />
          <CodeBlock label={t("Answer")} language="JSON" code={API_ANSWER} />
        </div>
      </LandingSection>

      <LandingSection id="retries" eyebrow={t("Retries and idempotency")} title={t("At least once, so handle each id once")}>
        <CheckList
          className="max-w-3xl"
          items={[
            t("Answer with a 2xx status within 5 seconds. Any other answer, a timeout or a connection error counts as a failure."),
            t("quickpay then tries again after {delays}: {count} attempts in all, then the delivery is marked failed.", { delays: retryDelays(t.lang), count: MAX_AUTO_ATTEMPTS }),
            t("Store the event id and skip ids you already handled: a retry sends the same event again."),
            t("Retries go to the current webhook address with the current signing secret, so a fix applies to the next attempt."),
            t("Test events and addresses that can never work are not retried. Failed deliveries can be sent again from the delivery history."),
          ]}
        />
      </LandingSection>

      <LandingSection id="refunds-disputes" eyebrow={t("Refunds and disputes")} title={t("Revoke access when the money goes back")}>
        <CheckList
          className="max-w-3xl"
          items={[
            t("payment.refunded comes after a full refund made in quickpay or in your Stripe Dashboard: take the purchase back."),
            t("payment.refund_failed means that refund did not go through: the sale counts as paid again."),
            t("payment.disputed comes when a buyer disputes a payment with their bank; payment.dispute_closed with the outcome lost means the money went back to the buyer."),
          ]}
        />
      </LandingSection>

      <LandingSection id="questions" eyebrow={t("Questions")} title={t("Before you ship the endpoint")}>
        <FaqList
          items={[
            { q: t("Which addresses can receive webhooks?"), a: t("An https address on a public host. Private, loopback and link-local addresses are refused.") },
            { q: t("Can I test without a real payment?"), a: t("Yes. Send test event in the Webhook tab posts an event named test and shows your endpoint's answer.") },
            { q: t("Does a retry repeat the payment?"), a: t("No. A retry never repeats a payment, a refund or a role grant: only the message to your server is sent again.") },
            { q: t("Where do I see failed deliveries?"), a: t("The delivery history in the Webhook tab lists every delivery with its status and each attempt's HTTP status.") },
          ]}
        />
      </LandingSection>

      <LandingSection id="related" eyebrow={t("Keep reading")} title={t("Where the events come from")}>
        <RelatedLinks
          links={[
            { href: "/website-checkout", label: t("Website checkout"), text: t("A payment button for a site you already have.") },
            { href: "/sell-digital-products", label: t("Sell digital products"), text: t("A product page with a link and a QR code.") },
            { href: "/docs#payment-webhooks", label: t("Payment webhooks"), text: t("The full reference in the docs.") },
            { href: "/docs#api", label: t("REST API"), text: t("Keys, scopes, pagination and every endpoint.") },
            { href: "/docs#refunds-disputes", label: t("Refunds and disputes"), text: t("What a refund or a chargeback does.") },
          ]}
        />
      </LandingSection>

      <FinalCta feePercent={planCatalog().BASIC.feePercent} />
    </MarketingPage>
  );
}
