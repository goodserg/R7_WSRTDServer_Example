import fs from "node:fs/promises";
import path from "node:path";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const inputPath = path.resolve(process.argv[2] || "r7-rtd-test-1000x100.xlsx");
const previewPath = path.resolve(process.argv[3] || "artifacts/r7-rtd-test-preview.png");

const input = await FileBlob.load(inputPath);
const workbook = await SpreadsheetFile.importXlsx(input);
const sheet = workbook.worksheets.getItemAt(0);
const formulaMatrix = sheet.getRange("B3:CW1002").formulas;
const formulaCount = formulaMatrix.flat().filter((formula) => Boolean(formula)).length;

const errors = await workbook.inspect({
  kind: "match",
  searchTerm: "#REF!|#DIV/0!|#VALUE!|#N/A",
  options: { useRegex: true, maxResults: 100 },
  summary: "Проверка ошибок формул",
  maxChars: 3000,
});

console.log(`Первый лист: ${sheet.name}`);
console.log("Верхняя часть листа:");
console.log(JSON.stringify({
  values: sheet.getRange("A1:K12").values,
  formulas: sheet.getRange("A1:K12").formulas,
}));
console.log("Контроль активного диапазона:");
console.log(JSON.stringify({
  formulaCount,
  lastActive: sheet.getRange("K52").formulas,
  firstInactiveColumn: sheet.getRange("L3").formulas,
  firstInactiveRow: sheet.getRange("B53").formulas,
}));
if (formulaCount !== 500 || !sheet.getRange("K52").formulas[0][0] || sheet.getRange("L3").formulas[0][0] || sheet.getRange("B53").formulas[0][0]) {
  throw new Error("Активный диапазон тестовых формул не соответствует ожидаемому блоку B3:K52");
}
console.log("Ошибки формул:");
console.log(errors.ndjson);

try {
  const preview = await workbook.render({
    sheetName: sheet.name,
    range: "A1:K12",
    scale: 1.5,
    format: "png",
  });
  await fs.mkdir(path.dirname(previewPath), { recursive: true });
  await fs.writeFile(previewPath, new Uint8Array(await preview.arrayBuffer()));
  console.log(`Предпросмотр: ${previewPath}`);
} catch (error) {
  console.warn(`Предпросмотр artifact-tool недоступен: ${error.message}`);
}
