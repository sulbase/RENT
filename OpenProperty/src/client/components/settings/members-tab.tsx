import { useCallback, useEffect, useState } from "react";
import { api } from "@/api";
import { useApp } from "@/context";
import { useAuth } from "@/hooks/use-auth";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Role = "owner" | "manager" | "staff" | "viewer";

type Member = {
  user_id: string;
  role: Role;
  email: string | null;
  created_at: string;
};

type Invitation = {
  id: string;
  email: string;
  role: Role;
  expires_at: string;
};

const ROLE_LABEL: Record<Role, string> = {
  owner: "Propietario",
  manager: "Administrador",
  staff: "Equipo",
  viewer: "Lectura",
};

export function MembersTab() {
  const app = useApp();
  const { role, user } = useAuth();
  const canManage = role === "owner" || role === "manager";
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [assignTarget, setAssignTarget] = useState<Member | null>(null);
  const [assignedIds, setAssignedIds] = useState<string[]>([]);
  const [assignSaving, setAssignSaving] = useState(false);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("viewer");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!canManage) return;
    const res = await api<{ members: Member[]; invitations: Invitation[] }>("GET", "/api/settings/members");
    setMembers(res.members);
    setInvitations(res.invitations);
  }, [canManage]);

  useEffect(() => {
    void load().catch((err: Error) => app.setError(err.message));
  }, [load, app.setError]);

  if (!canManage) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Solo el propietario o un administrador puede ver e invitar miembros.
      </Card>
    );
  }

  const offered: Role[] =
    role === "owner" ? ["owner", "manager", "staff", "viewer"] : ["staff", "viewer"];
  function roleOptions(current: Role | null): Role[] {
    if (current && !offered.includes(current)) return [current, ...offered];
    return offered;
  }

  async function invite() {
    setBusy(true);
    try {
      await api("POST", "/api/settings/members", { email: email.trim(), role: inviteRole });
      setEmail("");
      await load();
    } catch (err) {
      app.setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(member: Member, next: Role) {
    try {
      await api("PATCH", `/api/settings/members/${member.user_id}`, { role: next });
      await load();
    } catch (err) {
      app.setError((err as Error).message);
    }
  }

  async function removeMember(member: Member) {
    try {
      await api("DELETE", `/api/settings/members/${member.user_id}`);
      await load();
    } catch (err) {
      app.setError((err as Error).message);
    }
  }

  async function transferOwnership(member: Member) {
    if (
      !window.confirm(
        `¿Transferir la propiedad de la organización a ${member.email ?? member.user_id}? Pasarás a ser Administrador.`,
      )
    ) {
      return;
    }
    try {
      await api("POST", `/api/settings/members/${member.user_id}/transfer-ownership`);
      await load();
      window.location.reload();
    } catch (err) {
      app.setError((err as Error).message);
    }
  }

  async function openAssignProperties(member: Member) {
    setAssignTarget(member);
    setAssignedIds([]);
    try {
      const res = await api<{ property_ids: string[] }>(
        "GET",
        `/api/settings/members/${member.user_id}/properties`,
      );
      setAssignedIds(res.property_ids);
    } catch (err) {
      app.setError((err as Error).message);
      setAssignTarget(null);
    }
  }

  async function saveAssignedProperties() {
    if (!assignTarget) return;
    setAssignSaving(true);
    try {
      await api("PUT", `/api/settings/members/${assignTarget.user_id}/properties`, {
        property_ids: assignedIds,
      });
      setAssignTarget(null);
    } catch (err) {
      app.setError((err as Error).message);
    } finally {
      setAssignSaving(false);
    }
  }

  async function cancelInvite(id: string) {
    try {
      await api("DELETE", `/api/settings/invitations/${id}`);
      await load();
    } catch (err) {
      app.setError((err as Error).message);
    }
  }

  return (
    <div className="grid gap-4">
      <Card className="p-6">
        <h2 className="mb-1 text-sm font-semibold">Invitar por correo</h2>
        <p className="mb-4 text-xs text-muted-foreground">
          Si esa persona ya tiene cuenta, entra enseguida. Si no, el acceso se activa cuando se registre con el mismo correo.
        </p>
        <div className="grid gap-3 md:grid-cols-[1fr_180px_auto] md:items-end">
          <div>
            <Label htmlFor="invite-email">Correo</Label>
            <Input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <Label>Rol</Label>
            <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as Role)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {roleOptions(null).map((value) => (
                  <SelectItem key={value} value={value}>{ROLE_LABEL[value]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="button" disabled={busy || !email.trim()} onClick={() => void invite()}>
            Invitar
          </Button>
        </div>
      </Card>

      <Card>
        <div className="border-b p-4">
          <h2 className="text-sm font-semibold">Miembros</h2>
        </div>
        <ul className="divide-y">
          {members.map((member) => {
            const locked = role !== "owner" && member.role === "owner";
            const isSelf = member.user_id === user?.id;
            return (
              <li key={member.user_id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="font-medium">{member.email ?? member.user_id}</div>
                  <div className="text-xs text-muted-foreground">{isSelf ? "Tú" : ROLE_LABEL[member.role]}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={member.role}
                    disabled={locked}
                    onValueChange={(v) => void changeRole(member, v as Role)}
                  >
                    <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(locked ? (["owner"] as Role[]) : roleOptions(member.role)).map((value) => (
                        <SelectItem key={value} value={value}>{ROLE_LABEL[value]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {(member.role === "staff" || member.role === "viewer") && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void openAssignProperties(member)}
                    >
                      Propiedades
                    </Button>
                  )}
                  {role === "owner" && !isSelf && member.role !== "owner" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void transferOwnership(member)}
                    >
                      Transferir propiedad
                    </Button>
                  )}
                  <Button type="button" variant="ghost" disabled={locked} onClick={() => void removeMember(member)}>
                    Quitar
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      {invitations.length > 0 && (
        <Card>
          <div className="border-b p-4">
            <h2 className="text-sm font-semibold">Invitaciones pendientes</h2>
          </div>
          <ul className="divide-y">
            {invitations.map((invite) => (
              <li key={invite.id} className="flex items-center justify-between gap-3 p-4">
                <div>
                  <div className="font-medium">{invite.email}</div>
                  <div className="text-xs text-muted-foreground">
                    {ROLE_LABEL[invite.role]} · vence {invite.expires_at.slice(0, 10)}
                  </div>
                </div>
                <Button type="button" variant="ghost" onClick={() => void cancelInvite(invite.id)}>
                  Cancelar
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Dialog open={assignTarget !== null} onOpenChange={(open) => { if (!open) setAssignTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Propiedades asignadas</DialogTitle>
            <DialogDescription>
              Elige qué inmuebles puede gestionar {assignTarget?.email ?? assignTarget?.user_id}.
              Si no seleccionas ninguno, no verá propiedades hasta asignar al menos una.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-64 space-y-2 overflow-y-auto py-1">
            {app.properties.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay propiedades registradas.</p>
            ) : (
              app.properties.map((property) => {
                const checked = assignedIds.includes(property.id);
                return (
                  <label
                    key={property.id}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md border border-border px-3 py-2 text-sm hover:bg-muted/40"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setAssignedIds((prev) =>
                          checked ? prev.filter((id) => id !== property.id) : [...prev, property.id],
                        )
                      }
                      className="size-4 rounded border-border"
                    />
                    <span className="truncate font-medium">{property.name}</span>
                  </label>
                );
              })
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAssignTarget(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={assignSaving}
              onClick={() => void saveAssignedProperties()}
            >
              {assignSaving ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
