import { robotsConfig } from "@/lib/seo";

// Public pages are open; session, checkout, preview and overlay routes are not (PRIVATE_PATHS in lib/seo).
export default function robots() {
  return robotsConfig();
}
