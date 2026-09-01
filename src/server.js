"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { WebSocketServer } = require("ws");
const { createR7GrpcServer } = require("./r7-grpc-protocol");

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
  console.log(`Тестовый сервис Р7 RTD: gRPC h2c и WebSocket

Использование:
  node src/server.js [--config config.rtd.json] [--host 127.0.0.1] [--port 8765] [--interval-ms 2000] [--max-variables 100000]

Переменные окружения:
  RTD_HOST          Адрес привязки, по умолчанию 127.0.0.1
  RTD_PORT          Порт, по умолчанию 8765
  RTD_UPDATE_MS     Период обновления случайных значений, по умолчанию 2000
  RTD_LOG_LEVEL     Уровень логирования: error | warn | info | debug
  RTD_MAX_VARIABLES Максимум переменных на клиентскую сессию, по умолчанию 100000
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

function createProtocolMultiplexer(http1Server, http2Server, logger, telemetry) {
  const sockets = new Set();
  const upstreamSockets = new Set();
  const http2Preface = Buffer.from("PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n", "ascii");
  const server = net.createServer({ pauseOnConnect: true }, (socket) => {
    sockets.add(socket);
    telemetry.tcpConnectionsTotal += 1;
    telemetry.lastTcpConnectionAt = nowTimestamp();

    socket.once("data", (chunk) => {
      socket.pause();
      const isHttp2 = chunk.length >= http2Preface.length
        && chunk.subarray(0, http2Preface.length).equals(http2Preface);
      const targetServer = isHttp2 ? http2Server : http1Server;
      if (isHttp2) {
        telemetry.http2ConnectionsTotal += 1;
      } else {
        telemetry.http1ConnectionsTotal += 1;
      }

      const targetAddress = targetServer.address();
      const upstream = net.connect({ host: "127.0.0.1", port: targetAddress.port });
      upstreamSockets.add(upstream);
      upstream.once("connect", () => {
        upstream.write(chunk);
        socket.pipe(upstream);
        upstream.pipe(socket);
        socket.resume();
      });
      upstream.on("close", () => upstreamSockets.delete(upstream));
      upstream.on("error", (error) => {
        logger.warn("Ошибка внутреннего соединения RTD-сервиса:", error.message);
        socket.destroy();
      });
    });
    socket.resume();

    socket.on("close", () => {
      sockets.delete(socket);
      telemetry.tcpDisconnectionsTotal += 1;
    });
    socket.on("error", (error) => {
      logger.debug("TCP-соединение закрыто с ошибкой:", error.message);
    });
  });

  return {
    server,
    destroySockets() {
      for (const socket of sockets) {
        socket.destroy();
      }
      for (const socket of upstreamSockets) {
        socket.destroy();
      }
      sockets.clear();
      upstreamSockets.clear();
    },
  };
}

function startServer(options) {
  const logger = createLogger(options.logLevel);
  const sessions = new Set();
  const telemetry = {
    startedAt: nowTimestamp(),
    tcpConnectionsTotal: 0,
    tcpDisconnectionsTotal: 0,
    http1ConnectionsTotal: 0,
    http2ConnectionsTotal: 0,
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
    grpcConnectionsTotal: 0,
    grpcDisconnectionsTotal: 0,
    grpcRequestsTotal: 0,
    grpcControlRequestsTotal: 0,
    grpcGetNewDataTotal: 0,
    grpcGetStateTotal: 0,
    grpcAddedVariablesTotal: 0,
    grpcRemovedVariablesTotal: 0,
    grpcValuesSentTotal: 0,
    grpcProtocolErrorsTotal: 0,
    lastGrpcConnectionAt: null,
    lastGrpcRequestAt: null,
    lastGrpcValueAt: null,
  };
  const http1Server = http.createServer((req, res) => {
    telemetry.httpRequestsTotal += 1;
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, time: nowTimestamp() }));
      return;
    }

    if (req.url === "/status") {
      let websocketTrackedVariables = 0;
      for (const session of sessions) {
        websocketTrackedVariables += session.variables.size;
      }

      const grpcTrackedVariables = grpcServer.trackedVariables();

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          time: nowTimestamp(),
          ...telemetry,
          activeConnections: sessions.size,
          activeGrpcConnections: grpcServer.sessions.size,
          websocketTrackedVariables,
          grpcTrackedVariables,
          trackedVariables: websocketTrackedVariables + grpcTrackedVariables,
        }),
      );
      return;
    }

    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "not_found" }));
  });

  const wss = new WebSocketServer({ server: http1Server });
  const grpcServer = createR7GrpcServer(logger, options, telemetry);
  const multiplexer = createProtocolMultiplexer(http1Server, grpcServer.server, logger, telemetry);
  const server = multiplexer.server;

  http1Server.on("upgrade", (request) => {
    telemetry.upgradeRequestsTotal += 1;
    telemetry.lastUpgradeAt = nowTimestamp();
    logger.info("Получен запрос WebSocket Upgrade:", request.url || "/", request.headers["user-agent"] || "без User-Agent");
  });

  http1Server.on("clientError", (error, socket) => {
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
    grpcServer.tick();
  }, options.updateMs);

  function listenPublicServer() {
    server.listen(options.port, options.host, () => {
      logger.info(`Сервис Р7 RTD слушает ${options.host}:${options.port}`);
      logger.info("Доступны внешний gRPC h2c-канал Р7, HTTP-проверки и тестовый WebSocket");
      logger.info(`Случайные значения обновляются каждые ${options.updateMs} мс`);
      logger.info(`Максимум переменных на сессию: ${options.maxVariables}`);
      logger.info(`Файл конфигурации: ${options.configPath}`);
    });
  }

  let internalServersReady = 0;
  function internalServerReady() {
    internalServersReady += 1;
    if (internalServersReady === 2) {
      listenPublicServer();
    }
  }

  http1Server.listen(0, "127.0.0.1", internalServerReady);
  grpcServer.server.listen(0, "127.0.0.1", internalServerReady);

  function shutdown() {
    logger.info("Остановка сервиса");
    clearInterval(timer);
    grpcServer.close();
    wss.close();
    http1Server.close();
    multiplexer.destroySockets();
    server.close(() => process.exit(0));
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
