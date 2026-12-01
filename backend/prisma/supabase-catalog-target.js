import { CatalogError } from "./catalog-data.js";

const poolerHost = /^[a-z][a-z0-9]*-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/;
const allowedParameters = new Set([
  "schema", "sslmode", "sslaccept", "sslcert", "pgbouncer", "connection_limit", "connect_timeout", "pool_timeout",
]);

export function getSupabaseCatalogTarget(connectionString, projectRef, nodeEnv) {
  if (!/^[a-z0-9]{20}$/.test(projectRef) || ![undefined, "development"].includes(nodeEnv)) {
    return null;
  }

  let url;
  let username;
  try {
    url = new URL(connectionString);
    username = decodeURIComponent(url.username);
  } catch {
    return null;
  }

  const parameters = url.searchParams;
  const keys = [...parameters.keys()];
  const port = url.port || "5432";
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !["5432", "6543"].includes(port) ||
    url.pathname !== "/postgres" || url.hash || !url.password ||
    keys.some((key) => !allowedParameters.has(key)) || new Set(keys).size !== keys.length ||
    parameters.get("schema") !== "pachamole" ||
    parameters.get("sslmode") !== "require" ||
    (parameters.has("sslaccept") && parameters.get("sslaccept") !== "strict") ||
    (parameters.has("pgbouncer") && !["true", "false"].includes(parameters.get("pgbouncer")))
  ) {
    return null;
  }

  // Supabase usa el host para la conexión directa y el sufijo del usuario para el pooler compartido.
  const tenantSuffix = `.${projectRef}`;
  const direct = url.hostname === `db.${projectRef}.supabase.co`;
  const pooled = poolerHost.test(url.hostname) && username.endsWith(tenantSuffix);
  const role = pooled ? username.slice(0, -tenantSuffix.length) : username;
  if ((!direct && !pooled) || !/^[a-zA-Z0-9_-]+$/.test(role)) {
    return null;
  }

  parameters.set("sslaccept", "strict");
  if (port === "6543") parameters.set("pgbouncer", "true");
  return { datasourceUrl: url.href, role };
}

export async function assertSupabaseCatalogSession(db, role) {
  const [session] = await db.$queryRaw`
    SELECT current_database()::text AS name, session_user::text AS role
  `;
  if (session?.name !== "postgres" || session.role !== role) {
    throw new CatalogError("La sesión de PostgreSQL no coincide con la base y el rol de Supabase configurados.");
  }
}
