import ExcelJS from "exceljs";
import { formulaVersion, resultFields } from "../../../../shared/production-costs.mjs";
import { prepareCostVersion } from "./costs.service.js";

export const referenceSheets = [
  ["quesadilla andina", "Quesadillas", 10],
  ["burrito loco boliviano", "Burrito Loco", 15],
  ["nacho pacha", "Nachos Pacha", 11],
  ["taco de charque", "El Originario", 14],
  ["pico de gallo", null, 13],
  ["guacamole", "Guacamole", 12],
  ["crema agria", "Crema Agria", 11],
];

const firstIngredientRow = 7;
const ratioRows = [
  ["variation", 1], ["variableBase", 2], ["laborRatio", 3], ["cisRatio", 4], ["optimalTotal", 9],
  ["vatFactor", 11], ["netFactor", 14], ["vatRatio", 15],
];
const priceRows = [["invoicedPrice", 12], ["menuPrice", 13], ["finalPrice", 17]];

function inspectSheet(sheet, summary) {
  const location = (address) => `${sheet.name}!${address}`;
  const numeric = (address) => {
    const cell = sheet.getCell(address);
    const value = cell.formula ? cell.result : cell.value;
    if (!Number.isFinite(value)) throw new Error(`Se esperaba un número en ${location(address)}.`);
    return value;
  };
  const header = (address, label) => {
    const match = sheet.getCell(address).text.trim().match(label);
    if (!match) throw new Error(`Encabezado incompatible en ${location(address)}.`);
    return match[1].trim().replace(/\s+/g, " ");
  };
  const raw = sheet.getCell(`F${summary}`).formula;
  const sum = /^SUM\(F7:F(\d+)\)$/.exec(raw ?? "");
  if (!sum || Number(sum[1]) >= summary) throw new Error(`Rango de materia prima incompatible en ${sheet.name}.`);

  const ingredients = [];
  for (let row = firstIngredientRow; row < summary; row++) {
    const name = sheet.getCell(`C${row}`).text.trim();
    if (!name && row > Number(sum[1]) && !sheet.getCell(`F${row}`).value) continue;
    const formula = sheet.getCell(`F${row}`).formula;
    if (formula && formula !== `D${row}/E${row}*A${row}`) {
      throw new Error(`Fórmula de ingrediente incompatible en ${location(`F${row}`)}.`);
    }
    ingredients.push({
      name, quantity: numeric(`A${row}`), unit: sheet.getCell(`B${row}`).text.trim(),
      unitCost: numeric(`D${row}`), yield: numeric(`E${row}`), included: row <= Number(sum[1]),
      mode: formula ? "calculated" : "manual", manualCost: formula ? null : numeric(`F${row}`),
    });
  }

  const parameters = Object.fromEntries([
    ...ratioRows.map(([field, offset]) => [field, numeric(`E${summary + offset}`)]),
    ...priceRows.map(([field, offset]) => [field, numeric(`F${summary + offset}`)]),
  ]);
  const prepared = prepareCostVersion({
    name: header("A2", /^PLATO\/BEBIDA:\s*(.+)$/i),
    code: header("A3", /^CODIGO:\s*(.+)$/i),
    portions: Number(header("A5", /^PORCIONES:\s*(\d+)/i)),
    ingredients, parameters,
  });

  // The server computes independently. Cached values only verify this private source matches the model.
  for (const [offset, [field]] of resultFields.entries()) {
    const original = numeric(`F${summary + offset}`);
    if (Math.abs(original - prepared.results[field]) > 1e-10 * Math.max(1, Math.abs(original))) {
      throw new Error(`El cálculo difiere del libro en ${location(`F${summary + offset}`)}.`);
    }
  }
  return prepared;
}

export async function readCostReferences(file) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  return referenceSheets.map(([sheetName, catalogName, summary]) => {
    const sheet = workbook.getWorksheet(sheetName);
    if (!sheet) throw new Error(`Falta la hoja ${sheetName}.`);
    return { sheetName, catalogName, prepared: inspectSheet(sheet, summary) };
  });
}

function resultFormulas(row) {
  const f = (offset) => `F${row + offset}`;
  const e = (offset) => `E${row + offset}`;
  return [
    `SUMIF(G7:G${row - 1},1,F7:F${row - 1})`,
    `${f(0)}*${e(1)}`,
    `SUM(${f(0)}:${f(1)})`,
    `${f(2)}*${e(3)}/${e(2)}`,
    `${f(2)}*${e(4)}/${e(2)}`,
    `SUM(${f(2)}:${f(4)})`,
    `${f(2)}/$E$5`,
    `${f(5)}/$E$5`,
    `${f(6)}/${e(2)}`,
    `${f(7)}/${e(9)}`,
    f(8),
    `${f(10)}*${e(11)}`,
    null,
    null,
    `${f(12)}*${e(14)}`,
    `${f(13)}*${e(15)}`,
    `${f(6)}/${f(14)}*100`,
    null,
  ];
}

async function loadTemplate(path, sourceSheet) {
  const reference = referenceSheets.find(([name]) => name === sourceSheet);
  if (!path || !reference) return {};
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(path);
  const template = workbook.getWorksheet(sourceSheet);
  if (!template) throw new Error("No existe la hoja de la plantilla de costos.");
  return { template, summaryRow: reference[2] };
}

export async function exportCostVersion(version, path = process.env.COSTS_WORKBOOK_PATH) {
  if (version.formulaVersion !== formulaVersion) throw new Error("Versión de fórmula no compatible con la exportación.");
  const { template, summaryRow } = await loadTemplate(path, version.sourceSheet);
  const book = new ExcelJS.Workbook();
  if (template) book.model.themes = template.workbook.model.themes;
  book.calcProperties.fullCalcOnLoad = true;
  const sheet = book.addWorksheet(template?.name ?? "Costos de producción");
  const { inputs, results } = version;
  const widths = [15, 14, 52, 18, 22, 18, 18, 16];
  sheet.columns = widths.map((width, i) => ({ width: Math.max(template?.getColumn(i + 1).width ?? 0, width) }));

  function styleRow(row, templateRow) {
    if (!template) return;
    const original = template.getRow(templateRow);
    if (original.height) sheet.getRow(row).height = original.height;
    for (let column = 1; column <= 6; column++) {
      sheet.getCell(row, column).style = structuredClone(original.getCell(column).style);
    }
  }
  for (let row = 1; row <= 6; row++) styleRow(row, row);
  sheet.getCell("A1").value = template?.getCell("A1").text || "HOJA DE CÁLCULO DE COSTO";
  sheet.getCell("A2").value = `PLATO/BEBIDA: ${inputs.name}`;
  sheet.getCell("A3").value = `CÓDIGO: ${inputs.code}`;
  sheet.getCell("A4").value = `FECHA: ${new Date(version.createdAt).toISOString().slice(0, 10)}`;
  const portionNote = template?.getCell("A5").text.match(/^PORCIONES:\s*\d+\s*(.*)/i)?.[1].trim().replace(/\s+/g, " ");
  sheet.getCell("A5").value = portionNote ? `PORCIONES (${portionNote})` : "PORCIONES";
  sheet.getCell("E5").value = inputs.portions;
  sheet.getCell("E5").numFmt = "0";
  const columns = ["Cantidad", "Unidad", "Ingrediente", "Costo unitario", "Rendimiento", "Costo total", "Incluido (1/0)", "Modo"];
  columns.forEach((name, index) => {
    const cell = sheet.getCell(6, index + 1);
    cell.value = template?.getCell(6, index + 1).text || name;
    cell.font = { ...cell.font, bold: true };
    cell.alignment = { ...cell.alignment, wrapText: true };
  });
  sheet.getRow(6).height = Math.max(sheet.getRow(6).height ?? 0, 30);

  inputs.ingredients.forEach((item, index) => {
    const row = firstIngredientRow + index;
    styleRow(row, Math.min(row, summaryRow - 1));
    const cost = item.mode === "manual" ? item.manualCost
      : { formula: `D${row}/E${row}*A${row}`, result: results.ingredientCosts[index] };
    [item.quantity, item.unit, item.name, item.unitCost, item.yield, cost,
      Number(item.included), item.mode === "manual" ? "Manual" : "Calculado"].forEach((value, column) => {
      sheet.getCell(row, column + 1).value = value;
    });
    sheet.getCell(`E${row}`).numFmt = "0.00%";
    sheet.getCell(`F${row}`).numFmt = "0.00";
  });

  const row = firstIngredientRow + inputs.ingredients.length;
  const formulas = resultFormulas(row);
  resultFields.forEach(([field, label], offset) => {
    styleRow(row + offset, summaryRow + offset);
    const caption = sheet.getCell(`C${row + offset}`);
    caption.value = template?.getCell(`C${summaryRow + offset}`).text || label;
    caption.alignment = { ...caption.alignment, wrapText: true };
    if (caption.value.includes("\n")) {
      sheet.getRow(row + offset).height = Math.max(sheet.getRow(row + offset).height ?? 0, 30);
    }
    // Preserve the merged summary labels in the formatted original and give long labels room in other sheets.
    sheet.mergeCells(`C${row + offset}:D${row + offset}`);
    const result = sheet.getCell(`F${row + offset}`);
    result.value = formulas[offset] ? { formula: formulas[offset], result: results[field] } : results[field];
    result.numFmt = field === "realRawMaterialPercent" ? '0.00"%"' : "0.00";
  });
  for (const [field, offset] of [...ratioRows, ["variableBase", 8]]) {
    const cell = sheet.getCell(`E${row + offset}`);
    cell.value = offset === 8 ? { formula: `E${row + 2}`, result: inputs.parameters[field] } : inputs.parameters[field];
    cell.numFmt = field === "vatFactor" ? "0.0000" : "0.00%";
  }
  return book.xlsx.writeBuffer();
}
