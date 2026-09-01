"use strict";

const http2 = require("node:http2");

const GRPC_PATH = "/EventService/UniExchange";
const MAX_GRPC_MESSAGE_BYTES = 16 * 1024 * 1024;
const ADD_VARIABLE_COMMAND = 1;
const REMOVE_VARIABLE_COMMAND = 2;

function nowTimestamp() {
  return (Date.now() / 1000).toFixed(6);
}

function randomValue() {
  return Math.random().toFixed(9);
}

function encodeVarint(value) {
  let remaining = BigInt(value);
  if (remaining < 0n) {
    throw new Error("Отрицательное значение нельзя записать как uint64");
  }

  const bytes = [];
  while (remaining >= 0x80n) {
    bytes.push(Number((remaining & 0x7fn) | 0x80n));
    remaining >>= 7n;
  }
  bytes.push(Number(remaining));
  return Buffer.from(bytes);
}

function encodeFieldKey(fieldNumber, wireType) {
  return encodeVarint(BigInt((fieldNumber << 3) | wireType));
}

function encodeUIntField(fieldNumber, value) {
  return Buffer.concat([encodeFieldKey(fieldNumber, 0), encodeVarint(value)]);
}

function encodeBytesField(fieldNumber, value) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(String(value), "utf8");
  return Buffer.concat([encodeFieldKey(fieldNumber, 2), encodeVarint(bytes.length), bytes]);
}

function encodeMessageField(fieldNumber, value) {
  return encodeBytesField(fieldNumber, value);
}

function readVarint(buffer, startOffset) {
  let value = 0n;
  let shift = 0n;
  let offset = startOffset;

  while (offset < buffer.length && shift <= 63n) {
    const byte = buffer[offset];
    offset += 1;
    value |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value, offset };
    }
    shift += 7n;
  }

  throw new Error("Некорректное varint-поле protobuf");
}

function readFields(buffer) {
  const fields = [];
  let offset = 0;

  while (offset < buffer.length) {
    const key = readVarint(buffer, offset);
    offset = key.offset;
    const fieldNumber = Number(key.value >> 3n);
    const wireType = Number(key.value & 0x07n);

    if (fieldNumber <= 0) {
      throw new Error("Некорректный номер поля protobuf");
    }

    if (wireType === 0) {
      const decoded = readVarint(buffer, offset);
      fields.push({ fieldNumber, wireType, value: decoded.value });
      offset = decoded.offset;
      continue;
    }

    if (wireType === 1) {
      if (offset + 8 > buffer.length) {
        throw new Error("Обрезано 64-битное поле protobuf");
      }
      fields.push({ fieldNumber, wireType, value: buffer.subarray(offset, offset + 8) });
      offset += 8;
      continue;
    }

    if (wireType === 2) {
      const decodedLength = readVarint(buffer, offset);
      const length = Number(decodedLength.value);
      offset = decodedLength.offset;
      if (!Number.isSafeInteger(length) || length < 0 || offset + length > buffer.length) {
        throw new Error("Некорректная длина поля protobuf");
      }
      fields.push({ fieldNumber, wireType, value: buffer.subarray(offset, offset + length) });
      offset += length;
      continue;
    }

    if (wireType === 5) {
      if (offset + 4 > buffer.length) {
        throw new Error("Обрезано 32-битное поле protobuf");
      }
      fields.push({ fieldNumber, wireType, value: buffer.subarray(offset, offset + 4) });
      offset += 4;
      continue;
    }

    throw new Error(`Неподдерживаемый wire type protobuf: ${wireType}`);
  }

  return fields;
}

function parseVariableControlRequest(buffer) {
  const request = {
    cmd: 0,
    progID: "",
    hashSumm: 0n,
    data: [],
  };

  for (const field of readFields(buffer)) {
    if (field.fieldNumber === 1 && field.wireType === 0) {
      request.cmd = Number(field.value);
    } else if (field.fieldNumber === 2 && field.wireType === 2) {
      request.progID = field.value.toString("utf8");
    } else if (field.fieldNumber === 3 && field.wireType === 0) {
      request.hashSumm = field.value;
    } else if (field.fieldNumber === 4 && field.wireType === 2) {
      request.data.push(field.value.toString("utf8"));
    }
  }

  return request;
}

function parseRequest(buffer) {
  for (const field of readFields(buffer)) {
    if (field.wireType !== 2) {
      continue;
    }
    if (field.fieldNumber === 1) {
      return { type: "variableControl", value: parseVariableControlRequest(field.value) };
    }
    if (field.fieldNumber === 2) {
      return { type: "getNewData" };
    }
    if (field.fieldNumber === 3) {
      return { type: "getState" };
    }
  }

  return { type: "unknown" };
}

function encodeVariableControlResponse(request, errCode = 0) {
  const parts = [
    encodeUIntField(1, request.cmd),
    encodeBytesField(2, request.progID),
    encodeUIntField(3, request.hashSumm),
  ];
  for (const value of request.data) {
    parts.push(encodeBytesField(4, value));
  }
  parts.push(encodeUIntField(5, errCode));
  return encodeMessageField(2, Buffer.concat(parts));
}

function encodeEventResponse(variable) {
  const event = Buffer.concat([
    encodeUIntField(1, variable.hashSumm),
    encodeBytesField(2, variable.value),
    encodeBytesField(3, variable.timestamp),
  ]);
  return encodeMessageField(1, event);
}

function encodeStateResponse(error = 0) {
  return encodeMessageField(3, encodeUIntField(1, error));
}

function frameGrpcMessage(message) {
  const header = Buffer.allocUnsafe(5);
  header[0] = 0;
  header.writeUInt32BE(message.length, 1);
  return Buffer.concat([header, message]);
}

class GrpcFrameDecoder {
  constructor() {
    this.buffer = Buffer.alloc(0);
  }

  push(chunk) {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);
    const messages = [];

    while (this.buffer.length >= 5) {
      const compressed = this.buffer[0];
      const length = this.buffer.readUInt32BE(1);
      if (compressed !== 0) {
        throw new Error("Сжатые gRPC-сообщения не поддерживаются");
      }
      if (length > MAX_GRPC_MESSAGE_BYTES) {
        throw new Error(`Слишком большое gRPC-сообщение: ${length} байт`);
      }
      if (this.buffer.length < 5 + length) {
        break;
      }

      messages.push(this.buffer.subarray(5, 5 + length));
      this.buffer = this.buffer.subarray(5 + length);
    }

    return messages;
  }
}

class R7GrpcSession {
  constructor(stream, logger, options, telemetry) {
    this.stream = stream;
    this.logger = logger;
    this.options = options;
    this.telemetry = telemetry;
    this.decoder = new GrpcFrameDecoder();
    this.variables = new Map();
    this.closed = false;
  }

  handleChunk(chunk) {
    for (const message of this.decoder.push(chunk)) {
      const request = parseRequest(message);
      this.telemetry.grpcRequestsTotal += 1;
      this.telemetry.lastGrpcRequestAt = nowTimestamp();

      if (request.type === "variableControl") {
        this.handleVariableControl(request.value);
      } else if (request.type === "getNewData") {
        this.telemetry.grpcGetNewDataTotal += 1;
        this.sendAllValues();
      } else if (request.type === "getState") {
        this.telemetry.grpcGetStateTotal += 1;
        this.sendMessage(encodeStateResponse(0));
      } else {
        this.logger.warn("Получен неизвестный тип protobuf-запроса Р7");
      }
    }
  }

  handleVariableControl(request) {
    this.telemetry.grpcControlRequestsTotal += 1;
    const key = request.hashSumm.toString();
    const existing = this.variables.get(key);

    if (request.cmd === REMOVE_VARIABLE_COMMAND) {
      this.variables.delete(key);
      this.telemetry.grpcRemovedVariablesTotal += 1;
      this.sendMessage(encodeVariableControlResponse(request, 0));
      return;
    }

    if (request.cmd !== ADD_VARIABLE_COMMAND) {
      this.logger.warn(`Получен неизвестный gRPC-код управления переменной: ${request.cmd}`);
      this.sendMessage(encodeVariableControlResponse(request, 400));
      return;
    }

    if (!existing && this.variables.size >= this.options.maxVariables) {
      this.sendMessage(encodeVariableControlResponse(request, 413));
      return;
    }

    const variable = existing || {
      hashSumm: request.hashSumm,
      progID: request.progID,
      data: request.data,
      value: randomValue(),
      timestamp: nowTimestamp(),
    };
    variable.progID = request.progID;
    variable.data = request.data;
    this.variables.set(key, variable);

    if (!existing) {
      this.telemetry.grpcAddedVariablesTotal += 1;
      const count = this.variables.size;
      if (count === 1 || count % 100 === 0) {
        this.logger.info(`Через gRPC зарегистрировано переменных: ${count}`);
      }
    }

    this.sendMessage(encodeVariableControlResponse(request, 0));
    this.sendValue(variable);
  }

  sendAllValues() {
    for (const variable of this.variables.values()) {
      this.sendValue(variable);
    }
  }

  tick() {
    for (const variable of this.variables.values()) {
      variable.value = randomValue();
      variable.timestamp = nowTimestamp();
      this.sendValue(variable);
    }
  }

  sendValue(variable) {
    this.sendMessage(encodeEventResponse(variable));
    this.telemetry.grpcValuesSentTotal += 1;
    this.telemetry.lastGrpcValueAt = nowTimestamp();
  }

  sendMessage(message) {
    if (!this.closed && !this.stream.destroyed && this.stream.writable) {
      this.stream.write(frameGrpcMessage(message));
    }
  }

  close() {
    this.closed = true;
  }
}

function createR7GrpcServer(logger, options, telemetry) {
  const sessions = new Set();
  const server = http2.createServer();

  server.on("stream", (stream, headers) => {
    const requestPath = headers[":path"];
    const method = headers[":method"];
    const contentType = String(headers["content-type"] || "");

    if (method !== "POST" || requestPath !== GRPC_PATH || !contentType.startsWith("application/grpc")) {
      stream.respond({
        ":status": 200,
        "content-type": "application/grpc",
        "grpc-status": "12",
        "grpc-message": "Неподдерживаемый gRPC-метод",
      });
      stream.end();
      return;
    }

    stream.respond(
      {
        ":status": 200,
        "content-type": "application/grpc",
        "grpc-accept-encoding": "identity",
      },
      { waitForTrailers: true },
    );

    const session = new R7GrpcSession(stream, logger, options, telemetry);
    sessions.add(session);
    telemetry.grpcConnectionsTotal += 1;
    telemetry.lastGrpcConnectionAt = nowTimestamp();
    logger.info(`Подключен внешний gRPC-клиент Р7: ${GRPC_PATH}`);

    stream.on("data", (chunk) => {
      try {
        session.handleChunk(chunk);
      } catch (error) {
        telemetry.grpcProtocolErrorsTotal += 1;
        logger.warn("Ошибка обработки gRPC-запроса Р7:", error.message);
        stream.close(http2.constants.NGHTTP2_PROTOCOL_ERROR);
      }
    });

    stream.on("end", () => {
      if (!stream.destroyed && stream.writable) {
        stream.end();
      }
    });

    stream.on("wantTrailers", () => {
      if (!stream.destroyed) {
        stream.sendTrailers({ "grpc-status": "0" });
      }
    });

    stream.on("close", () => {
      if (sessions.delete(session)) {
        telemetry.grpcDisconnectionsTotal += 1;
        logger.info(`gRPC-клиент Р7 отключен; было зарегистрировано переменных: ${session.variables.size}`);
      }
      session.close();
    });

    stream.on("error", (error) => {
      logger.warn("Ошибка gRPC-потока Р7:", error.message);
    });
  });

  server.on("sessionError", (error) => {
    telemetry.grpcProtocolErrorsTotal += 1;
    logger.warn("Ошибка HTTP/2-сессии Р7:", error.message);
  });

  server.on("error", (error) => {
    logger.error("Ошибка gRPC-сервера Р7:", error.message);
  });

  return {
    server,
    sessions,
    tick() {
      for (const session of sessions) {
        session.tick();
      }
    },
    trackedVariables() {
      let count = 0;
      for (const session of sessions) {
        count += session.variables.size;
      }
      return count;
    },
    close() {
      for (const session of sessions) {
        session.close();
        session.stream.destroy();
      }
      sessions.clear();
      server.close();
    },
  };
}

module.exports = {
  GRPC_PATH,
  GrpcFrameDecoder,
  createR7GrpcServer,
  encodeEventResponse,
  encodeStateResponse,
  encodeVariableControlResponse,
  frameGrpcMessage,
  parseRequest,
};
