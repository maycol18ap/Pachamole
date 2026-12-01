import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";

async function getUniversities(findMany, check) {
  const server = createApp(undefined, { university: { findMany } }).listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/universities`, {
      signal: AbortSignal.timeout(5000),
    });
    await check(response);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("universidades devuelve los slugs públicos y los nombres de los tres destinos", async () => {
  const findMany = async (query) => {
    assert.deepEqual(query, { orderBy: { slug: "asc" }, select: { slug: true, name: true } });
    return [
      { slug: "udi", name: "UDI", id: "uuid-interno" },
      { slug: "univalle", name: "Univalle" },
      { slug: "ucebol", name: "UCEBOL" },
    ];
  };
  await getUniversities(findMany, async (response) => {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      universities: [
        { universityId: "udi", name: "UDI" },
        { universityId: "univalle", name: "Univalle" },
        { universityId: "ucebol", name: "UCEBOL" },
      ],
    });
  });
});

test("universidades refleja datos parciales o vacíos de PostgreSQL", async () => {
  for (const rows of [[{ slug: "udi", name: "UDI" }], []]) {
    await getUniversities(async () => rows, async (response) => {
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        universities: rows.map(({ slug, name }) => ({ universityId: slug, name })),
      });
    });
  }
});

test("universidades oculta detalles internos cuando falla la consulta", async () => {
  await getUniversities(async () => {
    throw new Error("Detalle interno de Prisma");
  }, async (response) => {
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), {
      error: { code: "INTERNAL_ERROR", message: "Ocurrió un error interno." },
    });
  });
});
