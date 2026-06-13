"use strict";

const fs = require("node:fs");
const path = require("node:path");

const DEFAULTS = {
  rows: 1000,
  cols: 100,
  out: path.resolve(process.cwd(), "r7-rtd-grid-1000x100.csv"),
  fn: "ДРВ",
  url: "r7.test.random",
  delimiter: ",",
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
    } else if (arg === "--out" && next) {
      options.out = path.resolve(process.cwd(), next);
      i += 1;
    } else if (arg === "--fn" && next) {
      options.fn = next;
      i += 1;
    } else if (arg === "--url" && next) {
      options.url = next;
      i += 1;
    } else if (arg === "--delimiter" && next) {
      options.delimiter = next;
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
  if (![",", ";", "\t"].includes(options.delimiter)) {
    throw new Error('Разделитель --delimiter должен быть одним из значений: ",", ";" или "\\t"');
  }

  return options;
}

function printHelp() {
  console.log(`Создать CSV-сетку Р7 RTD.

Использование:
  node scripts/generate-grid-csv.js --rows 1000 --cols 100 --out r7-rtd-grid.csv

Параметры:
  --rows       Строки данных, 1..1000, по умолчанию 1000
  --cols       Столбцы параметров, 1..100, по умолчанию 100
  --out        Путь CSV-файла, по умолчанию ./r7-rtd-grid-1000x100.csv
  --fn         Имя функции, по умолчанию ДРВ
  --url        Первый аргумент RTD-формулы, по умолчанию r7.test.random
  --delimiter  Разделитель CSV: "," ";" или "\\t", по умолчанию ","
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

function csvCell(value, delimiter) {
  const text = String(value);
  const mustQuote = text.includes(delimiter) || text.includes('"') || text.includes("\n") || text.includes("\r");

  if (!mustQuote) {
    return text;
  }

  return `"${text.replaceAll('"', '""')}"`;
}

function makeGrid(options) {
  const lines = [];
  const header = ["Объект"];

  for (let col = 1; col <= options.cols; col += 1) {
    header.push(`парам${String(col).padStart(3, "0")}`);
  }

  lines.push(header.map((cell) => csvCell(cell, options.delimiter)).join(options.delimiter));

  for (let row = 1; row <= options.rows; row += 1) {
    const sheetRow = row + 1;
    const values = [`объект${String(row).padStart(4, "0")}`];

    for (let col = 1; col <= options.cols; col += 1) {
      const sheetCol = columnName(col + 1);
      values.push(`=${options.fn}("${options.url}";;$A${sheetRow};${sheetCol}$1)`);
    }

    lines.push(values.map((cell) => csvCell(cell, options.delimiter)).join(options.delimiter));
  }

  return `${lines.join("\r\n")}\r\n`;
}

try {
  const options = parseArgs(process.argv);
  fs.writeFileSync(options.out, "\uFEFF" + makeGrid(options), "utf8");
  console.log(`Создана RTD-сетка ${options.rows} x ${options.cols}: ${options.out}`);
  console.log(`Шаблон формулы: =${options.fn}("${options.url}";;$A2;B$1)`);
} catch (error) {
  console.error(`[ошибка] ${error.message}`);
  process.exit(1);
}
