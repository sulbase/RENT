import { useEffect, useMemo, useState } from "react";
import { Mail, Phone, Plus, Search, User } from "lucide-react";
import { useApp } from "@/context";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TenantDialog } from "./tenant-dialog";
import type { Tenant } from "@/types";
import { PageShell } from "@/components/page-shell";

export function TenantsList({ navigate }: { navigate: (to: string) => void }) {
  const app = useApp();
  const { role } = useAuth();
  const canEdit = role !== "viewer";
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);

  async function load() {
    try {
      setLoading(true);
      const list = await app.listTenants();
      setTenants(list);
    } catch (err) {
      app.setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const filtered = useMemo(() => {
    if (!q.trim()) return tenants;
    const needle = q.toLowerCase();
    return tenants.filter((t) =>
      `${t.first_name} ${t.last_name} ${t.email ?? ""} ${t.phone ?? ""} ${t.active_property_name ?? ""} ${t.active_unit_name ?? ""}`.toLowerCase().includes(needle),
    );
  }, [tenants, q]);

  return (
    <PageShell
      title="Inquilinos"
      meta={`${tenants.length} ${tenants.length === 1 ? "registro" : "registros"}`}
      actions={
        tenants.length > 0 && canEdit ? (
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" /> Nuevo inquilino
          </Button>
        ) : null
      }
      width="max-w-6xl"
    >

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por nombre, correo, teléfono, propiedad o unidad"
            className="pl-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        {loading ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">Cargando…</Card>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-20 text-center">
            <User className="size-7 text-faint" aria-hidden />
            <p className="font-medium">{tenants.length === 0 ? "Aún no hay inquilinos" : "Sin resultados"}</p>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{tenants.length === 0 ? "Agrega un inquilino para firmar contratos." : "Prueba otra búsqueda."}</p>
            {tenants.length === 0 && canEdit && (
              <Button className="mt-2" onClick={() => setDialogOpen(true)}>
                <Plus className="mr-1 h-4 w-4" /> Nuevo inquilino
              </Button>
            )}
          </div>
        ) : (
          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Unidad activa</TableHead>
                  <TableHead>Correo</TableHead>
                  <TableHead>Teléfono</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((t) => (
                  <TableRow key={t.id} className="cursor-pointer" onClick={() => navigate(`/tenants/${t.id}`)}>
                    <TableCell className="font-medium">
                      {t.first_name} {t.last_name}
                    </TableCell>
                    <TableCell>
                      {t.active_unit_name ? (
                        <span className="text-sm">
                          {t.active_property_name && <span className="text-muted-foreground">{t.active_property_name} · </span>}
                          {t.active_unit_name}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {t.email ? (
                        <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                          <Mail className="h-3 w-3" /> {t.email}
                        </span>
                      ) : <span className="text-xs text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell>
                      {t.phone ? (
                        <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                          <Phone className="h-3 w-3" /> {t.phone}
                        </span>
                      ) : <span className="text-xs text-muted-foreground">—</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}

      <TenantDialog open={dialogOpen} onOpenChange={(o) => { setDialogOpen(o); if (!o) load(); }} />
    </PageShell>
  );
}
