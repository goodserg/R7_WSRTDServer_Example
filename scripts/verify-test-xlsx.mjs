import fs from "node:fs/promises";
import path from "node:path";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const inputPath = path.resolve(process.argv[2] || "r7-rtd-test-1000x100.xlsx");
const previewPath = path.resolve(process.argv[3] || "artifacts/r7-rtd-test-preview.png");

const input = await FileBlob.load(inputPath);
const workbook = await SpreadsheetFile.importXlsx(input);
const sheet = workbook.worksheets.getItemAt(0);

const errors = await workbook.inspect({
  kind: "match",
  searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A",
  options: { useRegex: true, maxResults: 100 },
  summary: "Проверка ошибок формул",
  maxChars: 3000,
});

console.log(`Первый лист: ${sheet.name}`);
console.log("Верхняя часть листа:");
console.log(JSON.stringify({
  values: sheet.getRange("A1:H12").values,
  formulas: sheet.getRange("A1:H12").formulas,
}));
console.log("Ошибки формул:");
console.log(errors.ndjson);

try {
  const preview = await workbook.render({
    sheetName: sheet.name,
    range: "A1:H12",
    scale: 1.5,
    format: "png",
  });
  await fs.mkdir(path.dirname(previewPath), { recursive: true });
  await fs.writeFile(previewPath, new Uint8Array(await preview.arrayBuffer()));
  console.log(`Предпросмотр: ${previewPath}`);
} catch (error) {
  console.warn(`Предпросмотр artifact-tool недоступен: ${error.message}`);
}
