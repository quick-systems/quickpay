import { jsonLdString } from "@/lib/seo";

// Structured data for search engines, rendered on the server with the page. One object, or several in one @graph.
// Empty entries are dropped, so a builder that has nothing to say (a pay what you want product) can return null.
export default function JsonLd({ data }) {
  const items = (Array.isArray(data) ? data : [data]).filter(Boolean);
  if (items.length === 0) return null;
  const graph =
    items.length === 1
      ? items[0]
      : { "@context": "https://schema.org", "@graph": items.map(({ "@context": _context, ...rest }) => rest) };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(graph) }} />;
}
