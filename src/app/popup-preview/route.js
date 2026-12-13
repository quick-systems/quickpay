import { sandboxPage, sandboxOptions } from "@/lib/embed-sandbox";

export function GET(request) {
  const options = sandboxOptions(request.nextUrl?.searchParams, { full: false });
  return new Response(sandboxPage({ title: "Your product", options, mode: "preview" }), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
