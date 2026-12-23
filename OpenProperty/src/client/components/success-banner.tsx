import { useEffect } from "react";
import { CheckCircle2, X } from "lucide-react";
import { useApp } from "../context";

const AUTO_DISMISS_MS = 3200;

export function SuccessBanner() {
  const { success, setSuccess } = useApp();

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => setSuccess(null), AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [success, setSuccess]);

  if (!success) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 z-50 flex w-[min(90vw,520px)] -translate-x-1/2 items-start gap-3 rounded-md bg-success-tint px-4 py-3 text-sm text-success shadow-float"
    >
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-solid" aria-hidden />
      <span className="flex-1">{success}</span>
      <button
        type="button"
        onClick={() => setSuccess(null)}
        className="opacity-80 hover:opacity-100"
        aria-label="Cerrar"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}