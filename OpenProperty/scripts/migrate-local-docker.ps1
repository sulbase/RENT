# Aplica drizzle/*.sql contra Postgres Docker (ver docker-compose.yml, puerto 5433) de forma idempotente.
$ErrorActionPreference = "Stop"
$dir = Join-Path $PSScriptRoot "..\drizzle"
$createMeta = "CREATE TABLE IF NOT EXISTS _local_sql_migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());"
$createMeta | docker exec -i -e PGPASSWORD=rent rent-pg psql -U postgres -d rent -v ON_ERROR_STOP=1 | Out-Null

Get-ChildItem "$dir\*.sql" | Sort-Object Name | ForEach-Object {
  $name = $_.Name
  $escaped = $name.Replace("'", "''")
  $check = "SELECT 1 FROM _local_sql_migrations WHERE filename = '$escaped' LIMIT 1;"
  $already = (docker exec -e PGPASSWORD=rent rent-pg psql -U postgres -d rent -tAc "$check").Trim()
  if ($already -eq "1") {
    Write-Host "== $name (ya aplicada)"
    return
  }
  Write-Host ">> $name"
  Get-Content $_.FullName -Raw | docker exec -i -e PGPASSWORD=rent rent-pg psql -U postgres -d rent -v ON_ERROR_STOP=1
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  "INSERT INTO _local_sql_migrations (filename) VALUES ('$escaped');" | docker exec -i -e PGPASSWORD=rent rent-pg psql -U postgres -d rent -v ON_ERROR_STOP=1 | Out-Null
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
Write-Host "Listo."