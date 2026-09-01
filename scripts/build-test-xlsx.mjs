import fs from "node:fs/promises";
import path from "node:path";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const DEFAULTS = {
  rows: 1000,
  cols: 100,
  activeRows: 50,
  activeCols: 10,
  out: path.resolve(process.cwd(), "r7-rtd-test-1000x100.xlsx"),
  fn: "RTD",
  url: "r7.test.random",
};

function parseArgs(argv) {
  const options = { ...DEFAULTS };

  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];

    if (arg === "--rows" && next) {
      options.rows = Number(next);
      i += 1;
    } else if (arg === "--cols" && next) {
      options.cols = Number(next);
      i += 1;
    } else if (arg === "--active-rows" && next) {
      options.activeRows = Number(next);
      i += 1;
    } else if (arg === "--active-cols" && next) {
      options.activeCols = Number(next);
      i += 1;
    } else if (arg === "--out" && next) {
      options.out = path.resolve(process.cwd(), next);
      i += 1;
    } else if (arg === "--fn" && next) {
      options.fn = next;
      i += 1;
    } else if (arg === "--url" && next) {
      options.url = next;
      i += 1;
    } else if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Неизвестный или неполный аргумент: ${arg}`);
    }
  }

  if (!Number.isInteger(options.rows) || options.rows < 1 || options.rows > 1000) {
    throw new Error("--rows должен быть целым числом от 1 до 1000");
  }
  if (!Number.isInteger(options.cols) || options.cols < 1 || options.cols > 100) {
    throw new Error("--cols должен быть целым числом от 1 до 100");
  }
  if (!Number.isInteger(options.activeRows) || options.activeRows < 1 || options.activeRows > 1000) {
    throw new Error("--active-rows должен быть целым числом от 1 до 1000");
  }
  if (!Number.isInteger(options.activeCols) || options.activeCols < 1 || options.activeCols > 100) {
    throw new Error("--active-cols должен быть целым числом от 1 до 100");
  }

  options.activeRows = Math.min(options.activeRows, options.rows);
  options.activeCols = Math.min(options.activeCols, options.cols);

  return options;
}

function printHelp() {
  console.log(`Создать тестовый XLSX-файл Р7 RTD.

Использование:
  node scripts/build-test-xlsx.mjs --rows 1000 --cols 100 --active-rows 50 --active-cols 10 --out r7-rtd-test-1000x100.xlsx
`);
}

function columnName(index) {
  let name = "";
  let current = index;

  while (current > 0) {
    current -= 1;
    name = String.fromCharCode(65 + (current % 26)) + name;
    current = Math.floor(current / 26);
  }

  return name;
}

function makeGrid(options) {
  const values = [];
  const formulas = [];

  const warning = [
    `ВНИМАНИЕ: данные появляются примерно через 2 минуты. Активны ${options.activeRows * options.activeCols} тестовых ячеек; диапазон расширяйте постепенно.`,
    ...Array(options.cols).fill(null),
  ];
  const warningFormulas = Array(options.cols + 1).fill(null);
  values.push(warning);
  formulas.push(warningFormulas);

  const header = ["Объект"];
  const formulaHeader = [null];

  for (let col = 1; col <= options.cols; col += 1) {
    header.push(`парам${String(col).padStart(3, "0")}`);
    formulaHeader.push(null);
  }

  values.push(header);
  formulas.push(formulaHeader);

  for (let row = 1; row <= options.rows; row += 1) {
    const sheetRow = row + 2;
    const valueRow = [`объект${String(row).padStart(4, "0")}`];
    const formulaRow = [null];

    for (let col = 1; col <= options.cols; col += 1) {
      const sheetCol = columnName(col + 1);
      valueRow.push(null);
      formulaRow.push(
        row <= options.activeRows && col <= options.activeCols
          ? `=${options.fn}("${options.url}";;$A${sheetRow};${sheetCol}$2)`
          : null,
      );
    }

    values.push(valueRow);
    formulas.push(formulaRow);
  }

  return { values, formulas };
}

async function main() {
  const options = parseArgs(process.argv);
  const workbook = Workbook.create();
  const grid = workbook.worksheets.add("Данные_RTD");

  const { values, formulas } = makeGrid(options);
  const lastCol = columnName(options.cols + 1);
  const warningLastCol = columnName(Math.min(options.cols + 1, 11));
  const activeLastCol = columnName(options.activeCols + 1);
  const activeLastRow = options.activeRows + 2;
  const lastRow = options.rows + 2;
  const dataRange = `A1:${lastCol}${lastRow}`;

  grid.getRange(dataRange).values = values;
  grid.getRange(dataRange).formulas = formulas;
  grid.getRange(`A1:${warningLastCol}1`).merge();
  grid.getRange(`A1:${warningLastCol}1`).format.font = { bold: true, size: 14, color: "#C00000" };
  grid.getRange(`A1:${warningLastCol}1`).format.rowHeightPx = 34;
  grid.getRange(`A1:${lastCol}1`).format.fill = "#FFF2CC";
  grid.getRange(`A2:${lastCol}2`).format.font.bold = true;
  grid.getRange(`A2:${lastCol}2`).format.fill = "#E8F0FE";
  grid.getRange(`A2:A${lastRow}`).format.font.bold = true;
  grid.getRange(`A2:A${lastRow}`).format.fill = "#F3F4F6";
  grid.getRange(`B3:${activeLastCol}${activeLastRow}`).format.fill = "#EAF7EE";
  grid.getRange("A:A").format.columnWidthPx = 110;
  grid.getRange(`B:${lastCol}`).format.columnWidthPx = 95;
  grid.freezePanes.freezeRows(2);
  grid.freezePanes.freezeColumns(1);

  await fs.mkdir(path.dirname(options.out), { recursive: true });
  const output = await SpreadsheetFile.exportXlsx(workbook);
  await output.save(options.out);
  console.log(`Создан файл: ${options.out}`);
  console.log(`Активных формул: ${options.activeRows * options.activeCols} (${options.activeRows} строк × ${options.activeCols} столбцов)`);
}

main().catch((error) => {
  console.error(`[ошибка] ${error.stack || error.message}`);
  process.exit(1);
});
