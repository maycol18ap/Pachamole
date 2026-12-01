import demo from "./seed-data/catalogo-demo.json" with { type: "json" };

export const demoProducts = demo.products;
export const demoCategories = [
  { slug: "snacks", name: "Snacks" },
  { slug: "combos", name: "Combos" },
  { slug: "refrescos", name: "Refrescos" },
];

export const officialCategories = [...demoCategories, { slug: "extras", name: "Extras" }];
const officialCategorySlugs = new Set(officialCategories.map(({ slug }) => slug));
const productIds = new Map(demoProducts.map(({ id, name }) => [
  name === "Nachos Pacha (Combo)" ? "Burrito al paso" : name,
  id,
]));
productIds.set("Guacamole", "2f5ab19a-73c2-4e72-addf-2ab820186b3d");
productIds.set("Crema Agria", "c01b2658-c58d-4324-8c22-229db5a7bbd4");
productIds.set("Ají Pacha", "ae3938e6-cf26-4783-bb83-0213455deb6a");

export class CatalogError extends Error {}

function toPriceMinor(price) {
  // Separa los decimales para evitar artefactos de la multiplicación en coma flotante.
  const match = typeof price === "number" && /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(price));
  if (!match) return null;

  const [, whole, fraction = ""] = match;
  const priceMinor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return priceMinor <= 2147483647 ? priceMinor : null;
}

export function validateOfficialCatalog(source) {
  if (!Array.isArray(source?.productos)) {
    throw new CatalogError("El catálogo oficial debe contener un arreglo productos.");
  }

  const seen = new Set();
  const products = source.productos.map((row, index) => {
    const id = productIds.get(row?.nombre);
    const field = `productos[${index}]`;
    if (!id) throw new CatalogError(`${field}.nombre no tiene un UUID asignado.`);
    if (seen.has(id)) throw new CatalogError(`Producto duplicado en ${field} (${row.nombre}).`);
    if (!officialCategorySlugs.has(row.categoria)) {
      throw new CatalogError(`Categoría inválida en ${field} (${row.nombre}).`);
    }
    if (row.precioConfirmado !== true) {
      throw new CatalogError(`Falta confirmar el precio en ${field} (${row.nombre}).`);
    }
    const priceMinor = toPriceMinor(row.precioBs);
    if (priceMinor === null) {
      throw new CatalogError(`precioBs inválido en ${field} (${row.nombre}).`);
    }
    if (typeof row.enMenuInicial !== "boolean" || typeof row.disponible !== "boolean") {
      throw new CatalogError(`enMenuInicial y disponible deben ser booleanos en ${field} (${row.nombre}).`);
    }

    seen.add(id);
    return {
      id,
      categorySlug: row.categoria,
      name: row.nombre,
      priceMinor,
      active: row.enMenuInicial,
      available: row.disponible,
    };
  });

  const missing = [...productIds].filter(([, id]) => !seen.has(id));
  if (missing.length) {
    throw new CatalogError(`Faltan productos en el catálogo oficial: ${missing.map(([name]) => name).join(", ")}.`);
  }
  return products;
}
