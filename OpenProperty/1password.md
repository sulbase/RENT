# 1Password + `op` (RENT)

Vault **`RENT`**, ítem **`rent-worker (local)`**. Como **tecnoquito**: no editás secretos en archivos commiteables.

## Flujo local (sin `.env`)

| Archivo | Rol |
|---------|-----|
| **`.env.op`** | Referencias `op://…` para **`op run`** (Vite + Drizzle en memoria) |
| **`.dev.vars.op`** | Plantilla **`op inject`** → `.dev.vars` (Wrangler), como tecnoquito |

```powershell
cd OpenProperty
pnpm dev:auth
```

Eso hace: `op run --env-file=.env.op` → secretos en el proceso → genera **solo** `.dev.vars` → `pnpm dev`.

**No hace falta `.env`.** Podés borrarlo si quedó de antes; Vite usa variables que inyecta `op run`.

Solo Worker (sin levantar Vite):

```powershell
pnpm run env:pull    # op inject → .dev.vars
```

Migraciones contra la URL de 1Password:

```powershell
pnpm db:pg:migrate
pnpm run db:local:migrate
```

## 1Password

- **`rent-worker (local)`**: campos como `DATABASE_POOLED_URL` (`postgresql://postgres:rent@127.0.0.1:5433/rent`), `VITE_SUPABASE_*`, `SUPABASE_JWT_SECRET`, etc.
- **`rent-worker (production)`** y **`ci`**: para prod (más adelante).

## Respaldo

`pnpm run env:pull:legacy` escribe `.env` con `op read` (flujo anterior).