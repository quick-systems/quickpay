"use client";

// Catches errors in the root layout itself, so it must render its own document.
export default function GlobalError({ reset }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#090013", color: "#fff", fontFamily: "system-ui, sans-serif" }}>
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            padding: "1.5rem",
          }}
        >
          <h1 style={{ fontSize: "1.75rem", fontWeight: 800 }}>Something went wrong</h1>
          <p style={{ marginTop: "0.75rem", color: "rgba(255,255,255,0.4)" }}>
            Please try again in a moment.
          </p>
          <button
            onClick={() => reset()}
            style={{
              marginTop: "2rem",
              cursor: "pointer",
              borderRadius: "0.75rem",
              border: "none",
              background: "#611aa8",
              color: "#fff",
              fontWeight: 700,
              padding: "0.75rem 1.5rem",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
