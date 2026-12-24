import { useEffect, useState } from "react";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type TotpFactor = {
  id: string;
  friendly_name?: string;
  status: string;
};

type EnrollState = {
  factorId: string;
  qrCode: string;
  secret: string;
};

export function MfaCard() {
  const { user } = useAuth();
  const supabase = getSupabase();
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [loading, setLoading] = useState(true);
  const [enroll, setEnroll] = useState<EnrollState | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadFactors() {
    if (!supabase) {
      setLoading(false);
      return;
    }
    try {
      const { data, error: err } = await supabase.auth.mfa.listFactors();
      if (err) throw err;
      setFactors((data?.totp ?? []) as TotpFactor[]);
    } catch {
      /* ignore if MFA unavailable */
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadFactors();
  }, []);

  if (!user || !supabase) return null;

  const verifiedFactor = factors.find((f) => f.status === "verified") ?? null;

  async function startEnroll() {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { data, error: err } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "RENT Authenticator",
      });
      if (err) throw err;
      setEnroll({
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      });
      setCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar la configuración de 2FA.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyEnroll() {
    if (!supabase || !enroll || code.trim().length !== 6) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: err } = await supabase.auth.mfa.challengeAndVerify({
        factorId: enroll.factorId,
        code: code.trim(),
      });
      if (err) throw err;
      setEnroll(null);
      setCode("");
      await loadFactors();
      setNotice("Verificación en dos pasos activada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Código inválido. Intenta nuevamente.");
    } finally {
      setBusy(false);
    }
  }

  async function disableFactor(factorId: string) {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: err } = await supabase.auth.mfa.unenroll({ factorId });
      if (err) throw err;
      await loadFactors();
      setNotice("Verificación en dos pasos desactivada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo desactivar 2FA.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-6">
      <div className="mb-1 flex items-center gap-2">
        {verifiedFactor ? (
          <ShieldCheck className="size-4 text-success" aria-hidden />
        ) : (
          <ShieldOff className="size-4 text-muted-foreground" aria-hidden />
        )}
        <h2 className="text-sm font-semibold">Verificación en dos pasos (opcional)</h2>
      </div>
      <p className="mb-4 text-xs text-muted-foreground">
        Protege tu cuenta con un código temporal de Google Authenticator, 1Password o Authy.
      </p>

      {loading ? (
        <p className="text-xs text-muted-foreground">Cargando estado…</p>
      ) : verifiedFactor ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-success">Activada</span>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void disableFactor(verifiedFactor.id)}
          >
            {busy ? "Desactivando…" : "Desactivar 2FA"}
          </Button>
        </div>
      ) : enroll ? (
        <div className="space-y-4">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <img
              src={enroll.qrCode}
              alt="Código QR para configurar 2FA"
              className="size-36 rounded-md border border-border bg-white p-2"
            />
            <div className="space-y-2 text-xs text-muted-foreground">
              <p>1. Escanea este QR con tu app de autenticación.</p>
              <p>
                2. O ingresa esta clave manualmente:{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
                  {enroll.secret}
                </code>
              </p>
              <p>3. Escribe el código de 6 dígitos que genera la app.</p>
            </div>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="max-w-xs flex-1">
              <Label htmlFor="mfa-code">Código de 6 dígitos</Label>
              <Input
                id="mfa-code"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </div>
            <Button
              type="button"
              disabled={busy || code.trim().length !== 6}
              onClick={() => void verifyEnroll()}
            >
              {busy ? "Verificando…" : "Confirmar y activar"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setEnroll(null);
                setCode("");
              }}
            >
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" disabled={busy} onClick={() => void startEnroll()}>
          {busy ? "Preparando…" : "Activar verificación en dos pasos"}
        </Button>
      )}

      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      {notice && <p className="mt-3 text-sm text-muted-foreground">{notice}</p>}
    </Card>
  );
}
