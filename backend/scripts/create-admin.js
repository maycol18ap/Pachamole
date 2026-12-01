import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { parseArgs } from "node:util";
import dotenv from "dotenv";
import { prisma } from "../src/config/prisma.js";
import {
  hashAdminPassword, isAdminPassword, normalizeAdminUsername,
} from "../src/modules/admin/admin-credentials.js";

function readOptions() {
  try {
    const { values } = parseArgs({ options: { username: { type: "string" }, "admin-id": { type: "string" } } });
    const username = normalizeAdminUsername(values.username);
    const adminId = values["admin-id"];
    const validId = adminId === undefined ||
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(adminId);
    return username && validId ? { username, adminId } : null;
  } catch {
    return null;
  }
}

async function readPassword() {
  const input = createInterface({
    input: process.stdin,
    output: new Writable({ write(_chunk, _encoding, done) { done(); } }),
    terminal: true,
    historySize: 0,
  });
  const controller = new AbortController();
  input.on("SIGINT", () => input.close());
  input.on("close", () => controller.abort());
  const question = async (prompt) => {
    process.stdout.write(prompt);
    const answer = await input.question("", { signal: controller.signal });
    process.stdout.write("\n");
    return answer;
  };

  try {
    const password = await question("Contraseña: ");
    if (!isAdminPassword(password) || [...password].length < 15) {
      console.error("La contraseña debe tener al menos 15 caracteres y ocupar hasta 1024 bytes.");
      return null;
    }
    if (password !== await question("Repite la contraseña: ")) {
      console.error("Las contraseñas deben coincidir.");
      return null;
    }
    return password;
  } finally {
    input.close();
  }
}

async function main() {
  const options = readOptions();
  if (!options || !process.stdin.isTTY || !process.stdout.isTTY) {
    console.error("Desde una terminal privada, ejecuta pnpm --dir backend admin:create --username USUARIO [--admin-id UUID].");
    process.exitCode = 1;
    return;
  }

  const password = await readPassword();
  if (password === null) {
    process.exitCode = 1;
    return;
  }

  dotenv.config({ quiet: true });
  const { username, adminId } = options;
  const passwordHash = await hashAdminPassword(password);
  if (adminId === undefined) {
    await prisma.admin.create({ data: { username, passwordHash, active: true }, select: { id: true } });
  } else {
    const { count } = await prisma.admin.updateMany({
      where: { id: adminId, username: null, passwordHash: null },
      data: { username, passwordHash },
    });
    if (count === 0) {
      console.error("El administrador indicado debe existir y estar sin credenciales.");
      process.exitCode = 1;
      return;
    }
  }
  console.log("Credenciales administrativas registradas.");
}

try {
  await main();
} catch (error) {
  if (error.name === "AbortError") console.error("\nAlta cancelada.");
  else if (error.code === "P2002") console.error("El nombre de usuario ya está registrado.");
  else console.error("No se pudieron registrar las credenciales administrativas.");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
