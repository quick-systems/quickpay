/**
 * Full-page / auth spinner. Content that is being fetched should use the
 * Skeleton components instead, so the layout stays visible while it loads.
 */
export default function Loader({ className = "" }) {
  return <div className={`qp-loader ${className}`} aria-label="Loading" role="status" />;
}
