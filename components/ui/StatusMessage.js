export default function StatusMessage({ children, tone = "error", className = "" }) {
  const tones = {
    error: "border-error/20 bg-error/10 text-error",
    success: "border-success/20 bg-success/10 text-success",
    info: "border-primary/15 bg-panel text-primary",
  };

  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-xl border px-3.5 py-3 text-sm ${tones[tone]} ${className}`}>
      {children}
    </div>
  );
}
