import { useEffect, useState } from "react";
import { ArrowLeft, Building2, MapPin, Pencil, Plus } from "lucide-react";
import { useApp } from "@/context";
import { useAuth } from "@/hooks/use-auth";
import { api } from "@/api";
import { formatArea } from "@/lib/format-prefs";
import { cn, colorClasses, formatMoney } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DocumentsPanel } from "@/components/documents/documents-panel";
import { propertyTypeLabel, unitStatusLabel } from "@/lib/labels";
import { unitTypeLabel } from "../../../shared/unit-types";
import type { Property, Unit } from "@/types";
import { PageShell } from "@/components/page-shell";

const STATUS_TONE: Record<string, string> = {
  vacant: "bg-warning-tint text-warning",
  occupied: "bg-success-tint text-success",
  turnover: "bg-info-tint text-info",
  unavailable: "bg-muted text-muted-foreground",
};

export function PropertyPage({ id, navigate }: { id: string; navigate: (to: string) => void }) {
  const app = useApp();
  const { role } = useAuth();
  const canEdit = role !== "viewer";
  const [property, setProperty] = useState<Property | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [loading, setLoading] = useState(true);
  async function load() {
    try {
      setLoading(true);
      const [{ property: p }, ulist] = await Promise.all([
        api<{ property: Property }>("GET", `/api/properties/${id}`),
        app.listUnits(id),
      ]);
      setProperty(p);
      setUnits(ulist);
    } catch (err) {
      app.setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        Cargando propiedad…
      </div>
    );
  }
  if (!property) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2">
        <p className="text-sm text-muted-foreground">Propiedad no encontrada.</p>
        <Button variant="outline" onClick={() => navigate("/properties")}>Volver a propiedades</Button>
      </div>
    );
  }

  const palette = colorClasses(property.color);
  const occupied = units.filter((u) => u.status === "occupied").length;
  const totalRent = units.reduce((sum, u) => sum + (u.market_rent ?? 0), 0);
  return (
    <PageShell
      title={
        <button
          type="button"
          onClick={() => navigate("/properties")}
          className="inline-flex items-center gap-1.5 text-[1.375rem] font-semibold leading-tight tracking-[-0.01em] transition-colors duration-150 hover:text-muted-foreground"
        >
          <ArrowLeft className="size-4 text-muted-foreground" aria-hidden />
          Propiedades
        </button>
      }
      width="max-w-7xl"
    >
        <header className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className={cn("flex size-12 items-center justify-center rounded-md", palette.bg, palette.text)}>
              <Building2 className="size-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-[1.375rem] font-semibold leading-tight tracking-[-0.01em]">{property.name}</h1>
                <span className="rounded-full border bg-muted/30 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {propertyTypeLabel(property.type)}
                </span>
              </div>
              {(property.address || property.city) && (
                <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="h-3 w-3" />
                  {[property.address, property.city, property.state, property.zip].filter(Boolean).join(", ")}
                </p>
              )}
            </div>
          </div>
          {canEdit && (
            <Button variant="outline" onClick={() => navigate(`/properties/${property.id}/edit`)}>
              <Pencil className="mr-1 h-4 w-4" /> Editar propiedad
            </Button>
          )}
        </header>

        <section className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <SummaryCard label="Unidades" value={String(units.length)} />
          <SummaryCard label="Ocupadas" value={`${occupied}/${units.length}`} />
          <SummaryCard label="Renta de mercado" value={formatMoney(totalRent, app.settings.currency)} />
        </section>

        <Tabs defaultValue="general">
          <TabsList>
            <TabsTrigger value="general">General</TabsTrigger>
            <TabsTrigger value="documents">Documentos</TabsTrigger>
          </TabsList>
          <TabsContent value="general" className="space-y-6">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[1.0625rem] font-semibold leading-tight">Unidades</h2>
            {canEdit && (
              <Button size="sm" onClick={() => navigate(`/properties/${property.id}/units/new`)}>
                <Plus className="mr-1 h-4 w-4" /> Nueva unidad
              </Button>
            )}
          </div>
          {units.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              Aún no hay unidades. Agrega una para llevar contratos y rentas.
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {units.map((u) => (
                <Card key={u.id} className="cursor-pointer p-4 transition-colors duration-150 hover:bg-muted" onClick={() => navigate(`/properties/${property.id}/units/${u.id}/edit`)}>
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-semibold">{u.name}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {unitTypeLabel(u.unit_type ?? "departamento")}
                        {u.floor != null ? ` · piso ${u.floor}` : ""}
                        {u.furnished ? " · amoblado" : ""}
                        {" · "}
                        {u.bedrooms} rec. · {u.bathrooms} baños{u.sqft ? ` · ${formatArea(u.sqft)}` : ""}
                      </p>
                    </div>
                    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold", STATUS_TONE[u.status])}>
                      {unitStatusLabel(u.status)}
                    </span>
                  </div>
                  <div className="mt-3 flex items-end justify-between border-t pt-3">
                    <div>
                      <div className="stat-label">Renta de mercado</div>
                      <div className="text-sm font-semibold tabular-nums">{formatMoney(u.market_rent, app.settings.currency)}</div>
                      {(u.aliquot_price ?? 0) > 0 && (
                        <div className="text-xs text-muted-foreground">
                          Alícuota {formatMoney(u.aliquot_price, app.settings.currency)}
                        </div>
                      )}
                    </div>
                    {u.active_tenant_name && (
                      <div className="text-right text-xs text-muted-foreground">{u.active_tenant_name}</div>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
          </TabsContent>
          <TabsContent value="documents">
            <DocumentsPanel entityType="property" entityId={property.id} />
          </TabsContent>
        </Tabs>

    </PageShell>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-4">
      <div className="stat-label">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
    </Card>
  );
}
