const localHosts = ["localhost", "127.0.0.1", "[::1]"];

export function getLocalDatabaseName(connectionString, nodeEnv) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    return null;
  }

  const databaseName = url.pathname.slice(1);
  if (
    ![undefined, "development", "test"].includes(nodeEnv) ||
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !localHosts.includes(url.hostname) ||
    !/^pachamole_(dev|test)(_[a-z0-9]+)*$/.test(databaseName) ||
    url.hash ||
    url.searchParams.size !== 1 ||
    url.searchParams.get("schema") !== "pachamole"
  ) {
    return null;
  }

  return databaseName;
}

export async function assertLocalDatabase(db, databaseName) {
  // Comprueba el servidor y la base en la conexión que hará las escrituras.
  const [target] = await db.$queryRaw`
    SELECT current_database() AS name, host(inet_server_addr()) AS address
  `;
  if (target.name !== databaseName || !["127.0.0.1", "::1"].includes(target.address)) {
    throw new Error("El destino de PostgreSQL debe ser local.");
  }
}
