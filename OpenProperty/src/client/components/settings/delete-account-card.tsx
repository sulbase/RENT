import { useEffect, useState } from "react";
import { api } from "@/api";
import { useAuth } from "@/hooks/use-auth";
import { formatDate, formatMoney } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type DeletionStatus = {
  pending: {
    user_id: string;
    kind: "staff" | "portal_tenant";
    requested_at: string;
    scheduled_for: string;
  } | null;
  blocking_orgs: Array<{ id: string; name: string }>;
  debt_amount: number;
  kind: "staff" | "portal_tenant" | null;
};

export function DeleteAccountCard({ currency = "USD" }: { currency?: string }) {
  const auth = useAuth();
  const [status, setStatus] = useState<DeletionStatus | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadStatus() {
    try {
      const data = await api<DeletionStatus>("GET", "/api/account/deletion-status");
      setStatus(data);
    } catch {
      /* ignore if dev_bypass or unavailable */
    }
  }

  useEffect(() => {
    void loadStatus();
  }, []);

  if (!auth.user) return null;

  const isPending = Boolean(status?.pending);
  const hasBlocking = (status?.blocking_orgs.length ?? 0) > 0;
  const isTenant = status?.kind === "portal_tenant";
  const debtAmount = status?.debt_amount ?? 0;

  async function requestDeletion() {
    if (confirmText.trim().toUpperCase() !== "ELIMINAR") return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api("POST", "/api/account/delete-request");
      setDialogOpen(false);
      setConfirmText("");
      await loadStatus();
      setNotice("Solicitud registrada. Tu cuenta se eliminará en 30 días.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo solicitar la eliminación.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelDeletion() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api("POST", "/api/account/cancel-deletion");
      await loadStatus();
      setNotice("Eliminación cancelada. Tu cuenta sigue activa.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cancelar la eliminación.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-destructive/40 p-6">
      <h2 className="mb-1 text-sm font-semibold text-destructive">Eliminar cuenta</h2>
      {isPending && status?.pending ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Tu cuenta está programada para eliminarse definitivamente el{" "}
            <span className="font-medium text-foreground">
              {formatDate(status.pending.scheduled_for.slice(0, 10))}
            </span>
            . Puedes cancelar antes de esa fecha.
          </p>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void cancelDeletion()}>
            {busy ? "Cancelando…" : "Cancelar eliminación y recuperar cuenta"}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            {isTenant
              ? "La eliminación cierra tu acceso al portal en 30 días. Tu arrendador conservará el historial de contratos y pagos requerido por ley."
              : "La eliminación tiene un periodo de gracia de 30 días antes de borrarse definitivamente. Si eres único miembro de tu organización, también se eliminará."}
          </p>
          {hasBlocking ? (
            <p className="text-xs text-warning">
              Antes de eliminar tu cuenta, transfiere la propiedad de:{" "}
              {status?.blocking_orgs.map((o) => o.name).join(", ")} (en Ajustes → Equipo).
            </p>
          ) : null}
          {isTenant && debtAmount > 0 ? (
            <p className="text-xs text-warning">
              Tienes un saldo pendiente de {formatMoney(debtAmount, currency)}. Puedes eliminar tu
              cuenta, pero tu deuda, contrato e historial siguen vigentes con tu arrendador.
            </p>
          ) : null}
          <Button
            type="button"
            variant="destructive"
            disabled={hasBlocking || busy}
            onClick={() => {
              setError(null);
              setConfirmText("");
              setDialogOpen(true);
            }}
          >
            Solicitar eliminación de cuenta
          </Button>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      {notice && <p className="mt-3 text-sm text-muted-foreground">{notice}</p>}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Eliminar tu cuenta en 30 días?</DialogTitle>
            <DialogDescription>
              {isTenant
                ? debtAmount > 0
                  ? `Tienes un saldo pendiente de ${formatMoney(debtAmount, currency)}. Esta acción solo desactivará tu acceso al portal en 30 días; tu contrato y deuda siguen vigentes con tu arrendador.`
                  : "Tu acceso al portal se desactivará en 30 días. Tu arrendador conservará el historial de contratos y pagos requerido por ley."
                : "Tendrás 30 días para cancelar antes del borrado definitivo de tu cuenta y de cualquier organización donde seas el único miembro."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="delete-confirm-word">Escribe ELIMINAR para confirmar</Label>
            <Input
              id="delete-confirm-word"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="ELIMINAR"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy || confirmText.trim().toUpperCase() !== "ELIMINAR"}
              onClick={() => void requestDeletion()}
            >
              {busy ? "Procesando…" : "Confirmar eliminación"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
