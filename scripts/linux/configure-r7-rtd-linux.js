"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const host = process.env.R7_RTD_HOST || "127.0.0.1";
const serverPort = Number(process.env.R7_RTD_SERVER_PORT || 8765);
const listenPort = Number(process.env.R7_RTD_LISTEN_PORT || 8766);
const readTimeMs = Number(process.env.R7_RTD_READ_TIME_MS || 2000);
const explicitPath = process.env.R7_RTD_SETTINGS_FILE;
const home = os.homedir();
const legacyConfigHome = path.join(home, ".R7");
const xdgConfigHome = process.env.XDG_CONFIG_HOME || path.join(home, ".config");
const xdgDataHome = process.env.XDG_DATA_HOME || path.join(home, ".local", "share");

const defaultCandidates = [
  path.join(legacyConfigHome, "editor", "R7RTD_settings.json"),
  path.join(xdgConfigHome, "R7", "editor", "R7RTD_settings.json"),
  path.join(xdgConfigHome, "r7", "editor", "R7RTD_settings.json"),
  path.join(xdgConfigHome, "r7-office", "desktopeditors", "R7RTD_settings.json"),
  path.join(xdgConfigHome, "R7-Office", "DesktopEditors", "R7RTD_settings.json"),
  path.join(xdgDataHome, "r7-office", "editors", "R7RTD_settings.json"),
  path.join(xdgDataHome, "r7-office", "editors", "data", "R7RTD_settings.json"),
  path.join(xdgDataHome, "r7-office", "desktopeditors", "R7RTD_settings.json"),
  path.join(xdgDataHome, "r7-office", "desktopeditors", "data", "R7RTD_settings.json"),
];

const fallbackCandidates = [
  defaultCandidates[0],
  defaultCandidates[1],
  defaultCandidates[3],
  defaultCandidates[6],
  defaultCandidates[8],
];

function discoverSettingsFiles(root, maxDepth = 7) {
  const found = [];

  function visit(directory, depth) {
    if (depth > maxDepth || !fs.existsSync(directory)) {
      return;
    }

    let entries;
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const entryPath = path.join(directory, entry.name);
      if (entry.isFile() && entry.name.toLowerCase() === "r7rtd_settings.json") {
        found.push(entryPath);
      } else if (entry.isDirectory() && !entry.isSymbolicLink()) {
        visit(entryPath, depth + 1);
      }
    }
  }

  visit(root, 0);
  return found;
}

function timestamp() {
  return new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
}

function readSettings(filePath) {
  if (!fs.existsSync(filePath)) {
    return {};
  }

  const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Файл настроек содержит некорректный JSON: ${filePath}. ${error.message}`);
  }
}

function updateSettings(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  let backupPath = null;
  if (fs.existsSync(filePath)) {
    backupPath = `${filePath}.bak-linux-${timestamp()}`;
    fs.copyFileSync(filePath, backupPath);
  }

  const settings = readSettings(filePath);
  Object.assign(settings, {
    RTDserverHost: host,
    RTDserverPort: serverPort,
    ReadTime_ms: readTimeMs,
    listenHost: host,
    listenPort,
    logLevel: "info",
    useJSONtoRTD: true,
  });

  fs.writeFileSync(filePath, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
  console.log(`Настройки Р7 записаны: ${filePath}`);
  if (backupPath) {
    console.log(`Резервная копия старых настроек: ${backupPath}`);
  } else {
    console.log("Старого файла настроек не было, резервная копия не создавалась.");
  }
}

function main() {
  let targets;

  if (explicitPath) {
    targets = [path.resolve(explicitPath)];
    console.log(`Используется путь из R7_RTD_SETTINGS_FILE: ${targets[0]}`);
  } else {
    const discovered = [
      ...discoverSettingsFiles(legacyConfigHome),
      ...discoverSettingsFiles(xdgConfigHome),
      ...discoverSettingsFiles(xdgDataHome),
    ];
    const existing = [...new Set([...defaultCandidates, ...discovered])].filter((candidate) =>
      fs.existsSync(candidate),
    );
    if (existing.length > 0) {
      targets = existing;
      console.log(`Найдено файлов настроек Р7: ${targets.length}`);
    } else {
      targets = fallbackCandidates;
      console.log("Файл R7RTD_settings.json не найден.");
      console.log("Будут созданы пользовательские варианты пути для разных Linux-сборок Р7.");
    }
  }

  for (const target of [...new Set(targets)]) {
    updateSettings(target);
    console.log(`R7_RTD_TARGET=${target}`);
  }

  console.log(`RTD-сервис: ${host}:${serverPort} (gRPC h2c)`);
  console.log(`Локальный WebSocket-прокси Р7: ws://${host}:${listenPort}`);
  console.log(`Интервал опроса Р7: ${readTimeMs} мс`);
}

try {
  main();
} catch (error) {
  console.error(`[ошибка] ${error.message}`);
  process.exit(1);
}
