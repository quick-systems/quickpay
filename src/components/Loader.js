export default function Loader({ className = "" }) {
  return <div className={`qp-loader ${className}`} aria-label="Loading" role="status" />;
}
