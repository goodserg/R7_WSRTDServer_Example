"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { WebSocketServer } = require("ws");

const DEFAULTS = {
  host: process.env.RTD_HOST || "127.0.0.1",
  port: Number(process.env.RTD_PORT || 8765),
  updateMs: Number(process.env.RTD_UPDATE_MS || 2000),
  logLevel: process.env.RTD_LOG_LEVEL || "info",
  maxVariables: Number(process.env.RTD_MAX_VARIABLES || 100000),
};

const LOG_LEVELS = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

function parseArgs(argv) {
  const cliOptions = {};
  let configPath = process.env.RTD_CONFIG || path.resolve(process.cwd(), "config.rtd.json");

  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];

    if (arg === "--host" && next) {
      cliOptions.host = next;
      i += 1;
    } else if (arg === "--port" && next) {
      cliOptions.port = Number(next);
      i += 1;
    } else if (arg === "--interval-ms" && next) {
      cliOptions.updateMs = Number(next);
      i += 1;
    } else if (arg === "--log-level" && next) {
      cliOptions.logLevel = next;
      i += 1;
    } else if (arg === "--max-variables" && next) {
      cliOptions.maxVariables = Number(next);
      i += 1;
    } else if (arg === "--config" && next) {
      configPath = path.resolve(process.cwd(), next);
      i += 1;
    } else if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Неизвестный или неполный аргумент: ${arg}`);
    }
  }

  const fileOptions = readConfig(configPath);
  const options = {
    ...DEFAULTS,
    ...fileOptions,
    ...cliOptions,
    configPath,
  };

  if (!Number.isInteger(options.port) || options.port <= 0) {
    throw new Error(`Некорректный порт: ${options.port}`);
  }
  if (!Number.isInteger(options.updateMs) || options.updateMs <= 0) {
    throw new Error(`Некорректный интервал обновления: ${options.updateMs}`);
  }
  if (!(options.logLevel in LOG_LEVELS)) {
    throw new Error(`Некорректный уровень логирования: ${options.logLevel}`);
  }
  if (!Number.isInteger(options.maxVariables) || options.maxVariables <= 0) {
    throw new Error(`Некорректное максимальное количество переменных: ${options.maxVariables}`);
  }

  return options;
}

function readConfig(configPath) {
  if (!fs.existsSync(configPath)) {
    return {};
  }

  const raw = fs.readFileSync(configPath, "utf8");
  const parsed = JSON.parse(raw);

  return {
    host: parsed.host,
    port: parsed.port === undefined ? undefined : Number(parsed.port),
    updateMs: parsed.updateMs === undefined ? undefined : Number(parsed.updateMs),
    logLevel: parsed.logLevel,
    maxVariables: parsed.maxVariables === undefined ? undefined : Number(parsed.maxVariables),
  };
}

function printHelp() {
  console.log(`Тестовый WebSocket-сервис Р7 RTD

Использование:
  node src/server.js [--config config.rtd.json] [--host 127.0.0.1] [--port 8765] [--interval-ms 2000] [--max-variables 100000]

Переменные окружения:
  RTD_HOST          Адрес привязки, по умолчанию 127.0.0.1
  RTD_PORT          Порт, по умолчанию 8765
  RTD_UPDATE_MS     Период обновления случайных значений, по умолчанию 2000
  RTD_LOG_LEVEL     Уровень логирования: error | warn | info | debug
  RTD_MAX_VARIABLES Максимум переменных на WebSocket-сессию, по умолчанию 100000
  RTD_CONFIG        Путь к файлу конфигурации, по умолчанию ./config.rtd.json
`);
}

function createLogger(level) {
  const activeLevel = LOG_LEVELS[level];

  return {
    error: (...args) => activeLevel >= LOG_LEVELS.error && console.error("[ошибка]", ...args),
    warn: (...args) => activeLevel >= LOG_LEVELS.warn && console.warn("[предупреждение]", ...args),
    info: (...args) => activeLevel >= LOG_LEVELS.info && console.log("[инфо]", ...args),
    debug: (...args) => activeLevel >= LOG_LEVELS.debug && console.log("[отладка]", ...args),
  };
}

function nowTimestamp() {
  return (Date.now() / 1000).toFixed(6);
}

function randomValue() {
  return Math.random().toFixed(9);
}

function variableKey(url, variableName) {
  return JSON.stringify([String(url), variableName.map(String)]);
}

function makeSafeNumericHash(key, usedHashes) {
  let salt = 0;

  while (true) {
    const hash = crypto
      .createHash("sha256")
      .update(salt === 0 ? key : `${key}:${salt}`)
      .digest()
      .readUIntBE(0, 6);

    if (!usedHashes.has(hash)) {
      return hash;
    }

    salt += 1;
  }
}

function normalizeVariableName(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item));
  }

  if (value === undefined || value === null) {
    return [];
  }

  return [String(value)];
}

function makeError(uid, errCode, errParam = 0) {
  return {
    uid,
    errCode,
    errParam,
  };
}

class ClientSession {
  constructor(ws, logger, options, telemetry) {
    this.ws = ws;
    this.logger = logger;
    this.options = options;
    this.telemetry = telemetry;
    this.variables = new Map();
    this.hashes = new Set();
    this.dirtyHashes = new Set();
  }

  handle(rawMessage) {
    let request;

    try {
      request = JSON.parse(rawMessage.toString("utf8"));
    } catch (error) {
      return makeError(null, 400, "invalid_json");
    }

    if (!request || typeof request !== "object") {
      return makeError(null, 400, "invalid_request");
    }

    this.telemetry.commandsTotal += 1;
    this.telemetry.lastCommandAt = nowTimestamp();
    if (Object.prototype.hasOwnProperty.call(this.telemetry.commandCounts, request.cmd)) {
      this.telemetry.commandCounts[request.cmd] += 1;
    }

    switch (request.cmd) {
      case "addVariables":
        return this.addVariables(request);
      case "removeVariables":
        return this.removeVariables(request);
      case "getNewValues":
        return this.getNewValues(request);
      case "ping":
        return {
          uid: request.uid,
          errCode: 0,
          errParam: 0,
          data: {
            trackedVariables: this.variables.size,
            serverTime: nowTimestamp(),
          },
        };
      default:
        return makeError(request.uid, 404, `unknown_cmd:${request.cmd}`);
    }
  }

  addVariables(request) {
    const rows = this.readDatain(request);
    const responseRows = [];

    for (const row of rows) {
      const normalized = this.normalizeRow(row);
      const key = variableKey(normalized.url, normalized.variableName);
      let current = this.variables.get(key);

      if (!current) {
        if (this.variables.size >= this.options.maxVariables) {
          responseRows.push({
            url: normalized.url,
            variableName: normalized.variableName,
            errcode: 413,
            hash: 0,
          });
          continue;
        }

        current = {
          type: normalized.type,
          url: normalized.url,
          variableName: normalized.variableName,
          hash: makeSafeNumericHash(key, this.hashes),
          value: randomValue(),
          tstamp: nowTimestamp(),
        };
        this.variables.set(key, current);
        this.hashes.add(current.hash);
      }

      this.dirtyHashes.add(current.hash);
      responseRows.push({
        url: current.url,
        variableName: current.variableName,
        errcode: 0,
        hash: current.hash,
      });
    }

    this.logger.info(
      "addVariables",
      responseRows.length,
      "элементов; зарегистрировано",
      this.variables.size,
      "из",
      this.options.maxVariables,
    );
    return {
      uid: request.uid,
      errCode: 0,
      errParam: 0,
      data: responseRows,
    };
  }

  removeVariables(request) {
    const rows = this.readDatain(request);
    const responseRows = [];

    for (const row of rows) {
      const normalized = this.normalizeRow(row);
      const key = variableKey(normalized.url, normalized.variableName);
      const current = this.variables.get(key);

      if (current) {
        this.variables.delete(key);
        this.hashes.delete(current.hash);
        this.dirtyHashes.delete(current.hash);
        responseRows.push({
          url: current.url,
          variableName: current.variableName,
          errcode: 0,
          hash: current.hash,
        });
      } else {
        responseRows.push({
          url: normalized.url,
          variableName: normalized.variableName,
          errcode: 404,
          hash: 0,
        });
      }
    }

    this.logger.info("removeVariables", responseRows.length, "элементов; зарегистрировано", this.variables.size);
    return {
      uid: request.uid,
      errCode: 0,
      errParam: 0,
      data: responseRows,
    };
  }

  getNewValues(request) {
    const data = [];

    for (const variable of this.variables.values()) {
      if (this.dirtyHashes.has(variable.hash)) {
        data.push({
          hash: variable.hash,
          value: variable.value,
          tstamp: variable.tstamp,
        });
      }
    }

    this.dirtyHashes.clear();
    this.logger.info("getNewValues", data.length, "элементов; зарегистрировано", this.variables.size);
    return {
      uid: request.uid,
      errCode: 0,
      errParam: 0,
      data,
    };
  }

  tick() {
    for (const variable of this.variables.values()) {
      variable.value = randomValue();
      variable.tstamp = nowTimestamp();
      this.dirtyHashes.add(variable.hash);
    }
  }

  readDatain(request) {
    const datain = request?.data?.datain;

    if (!Array.isArray(datain)) {
      throw new Error("Поле data.datain должно быть массивом");
    }

    return datain;
  }

  normalizeRow(row) {
    return {
      type: String(row?.type || "rtd"),
      url: String(row?.url || ""),
      variableName: normalizeVariableName(row?.variableName),
    };
  }
}

function startServer(options) {
  const logger = createLogger(options.logLevel);
  const sessions = new Set();
  const telemetry = {
    startedAt: nowTimestamp(),
    tcpConnectionsTotal: 0,
    tcpDisconnectionsTotal: 0,
    httpRequestsTotal: 0,
    upgradeRequestsTotal: 0,
    connectionsTotal: 0,
    disconnectionsTotal: 0,
    commandsTotal: 0,
    commandCounts: {
      addVariables: 0,
      removeVariables: 0,
      getNewValues: 0,
      ping: 0,
    },
    lastConnectionAt: null,
    lastTcpConnectionAt: null,
    lastUpgradeAt: null,
    lastCommandAt: null,
  };
  const server = http.createServer((req, res) => {
    telemetry.httpRequestsTotal += 1;
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, time: nowTimestamp() }));
      return;
    }

    if (req.url === "/status") {
      let trackedVariables = 0;
      for (const session of sessions) {
        trackedVariables += session.variables.size;
      }

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          time: nowTimestamp(),
          ...telemetry,
          activeConnections: sessions.size,
          trackedVariables,
        }),
      );
      return;
    }

    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "not_found" }));
  });

  const wss = new WebSocketServer({ server });

  server.on("connection", (socket) => {
    telemetry.tcpConnectionsTotal += 1;
    telemetry.lastTcpConnectionAt = nowTimestamp();
    logger.debug("Открыто TCP-соединение:", `${socket.remoteAddress}:${socket.remotePort}`);

    socket.once("data", (chunk) => {
      const preview = chunk.subarray(0, 160).toString("utf8").replace(/[\r\n]+/g, " ");
      logger.debug("Первые байты TCP:", JSON.stringify(preview));
    });
    socket.on("close", () => {
      telemetry.tcpDisconnectionsTotal += 1;
      logger.debug("TCP-соединение закрыто:", `${socket.remoteAddress}:${socket.remotePort}`);
    });
  });

  server.on("upgrade", (request) => {
    telemetry.upgradeRequestsTotal += 1;
    telemetry.lastUpgradeAt = nowTimestamp();
    logger.info("Получен запрос WebSocket Upgrade:", request.url || "/", request.headers["user-agent"] || "без User-Agent");
  });

  server.on("clientError", (error, socket) => {
    logger.warn("Ошибка входящего TCP/HTTP-соединения:", error.message);
    if (socket.writable) {
      socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
    }
  });

  server.on("error", (error) => {
    logger.error(`Не удалось открыть порт ${options.host}:${options.port}`, error.message);
    process.exit(1);
  });

  wss.on("error", (error) => {
    logger.error("Ошибка WebSocket-сервера", error.message);
    process.exit(1);
  });

  wss.on("connection", (ws, req) => {
    const session = new ClientSession(ws, logger, options, telemetry);
    sessions.add(session);
    telemetry.connectionsTotal += 1;
    telemetry.lastConnectionAt = nowTimestamp();
    logger.info("Клиент подключен:", req.socket.remoteAddress);

    ws.on("message", (message) => {
      try {
        const response = session.handle(message);
        ws.send(JSON.stringify(response));
      } catch (error) {
        logger.warn("Ошибка обработки запроса", error.message);
        ws.send(JSON.stringify(makeError(null, 500, error.message)));
      }
    });

    ws.on("close", () => {
      sessions.delete(session);
      telemetry.disconnectionsTotal += 1;
      logger.info("Клиент отключен");
    });

    ws.on("error", (error) => {
      logger.warn("Ошибка WebSocket:", error.message);
    });
  });

  const timer = setInterval(() => {
    for (const session of sessions) {
      session.tick();
    }
    logger.debug("Обновление значений, сессий:", sessions.size);
  }, options.updateMs);

  server.listen(options.port, options.host, () => {
    logger.info(`Сервис Р7 RTD слушает ws://${options.host}:${options.port}`);
    logger.info(`Случайные значения обновляются каждые ${options.updateMs} мс`);
    logger.info(`Максимум переменных на сессию: ${options.maxVariables}`);
    logger.info(`Файл конфигурации: ${options.configPath}`);
  });

  function shutdown() {
    logger.info("Остановка сервиса");
    clearInterval(timer);
    wss.close(() => server.close(() => process.exit(0)));
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

try {
  startServer(parseArgs(process.argv));
} catch (error) {
  console.error(`[ошибка] ${error.message}`);
  process.exit(1);
}
