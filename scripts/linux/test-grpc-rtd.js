"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const http2 = require("node:http2");
const path = require("node:path");

const protocolPath = [
  path.join(__dirname, "..", "src", "r7-grpc-protocol.js"),
  path.join(__dirname, "..", "..", "src", "r7-grpc-protocol.js"),
].find((candidate) => fs.existsSync(candidate));

if (!protocolPath) {
  throw new Error("Не найден модуль протокола Р7 RTD r7-grpc-protocol.js");
}

const { GrpcFrameDecoder, frameGrpcMessage } = require(protocolPath);

const host = process.argv[2] || "127.0.0.1";
const port = Number(process.argv[3] || 8765);
const holdSeconds = Number(process.argv[4] || 0);
const testHash = 18446744073709551000n;

function varint(value) {
  let remaining = BigInt(value);
  const bytes = [];
  while (remaining >= 0x80n) {
    bytes.push(Number((remaining & 0x7fn) | 0x80n));
    remaining >>= 7n;
  }
  bytes.push(Number(remaining));
  return Buffer.from(bytes);
}

function key(fieldNumber, wireType) {
  return varint((fieldNumber << 3) | wireType);
}

function uintField(fieldNumber, value) {
  return Buffer.concat([key(fieldNumber, 0), varint(value)]);
}

function bytesField(fieldNumber, value) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value, "utf8");
  return Buffer.concat([key(fieldNumber, 2), varint(bytes.length), bytes]);
}

function readVarint(buffer, start) {
  let value = 0n;
  let shift = 0n;
  let offset = start;
  while (offset < buffer.length) {
    const byte = buffer[offset];
    offset += 1;
    value |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value, offset };
    }
    shift += 7n;
  }
  throw new Error("Обрезано varint-поле");
}

function fields(buffer) {
  const result = [];
  let offset = 0;
  while (offset < buffer.length) {
    const decodedKey = readVarint(buffer, offset);
    offset = decodedKey.offset;
    const fieldNumber = Number(decodedKey.value >> 3n);
    const wireType = Number(decodedKey.value & 7n);
    if (wireType === 0) {
      const decoded = readVarint(buffer, offset);
      result.push({ fieldNumber, wireType, value: decoded.value });
      offset = decoded.offset;
    } else if (wireType === 2) {
      const decodedLength = readVarint(buffer, offset);
      const length = Number(decodedLength.value);
      offset = decodedLength.offset;
      result.push({ fieldNumber, wireType, value: buffer.subarray(offset, offset + length) });
      offset += length;
    } else {
      throw new Error(`Неподдерживаемый wire type в тесте: ${wireType}`);
    }
  }
  return result;
}

function makeAddRequest() {
  const control = Buffer.concat([
    uintField(1, 1),
    bytesField(2, "r7.test.random"),
    uintField(3, testHash),
    bytesField(4, "объект0001"),
    bytesField(4, "парам001"),
  ]);
  return bytesField(1, control);
}

function readStatus() {
  return new Promise((resolve, reject) => {
    http.get({ host, port, path: "/status" }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        body += chunk;
      });
      response.on("end", () => {
        try {
          resolve(JSON.parse(body));
        } catch (error) {
          reject(error);
        }
      });
    }).on("error", reject);
  });
}

async function main() {
  const client = http2.connect(`http://${host}:${port}`);
  const stream = client.request({
    ":method": "POST",
    ":path": "/EventService/UniExchange",
    "content-type": "application/grpc",
    te: "trailers",
  });
  const decoder = new GrpcFrameDecoder();
  let ackSeen = false;
  let valuesSeen = 0;

  const finished = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Тайм-аут ожидания ответов gRPC")), 7000);
    stream.on("data", (chunk) => {
      for (const message of decoder.push(chunk)) {
        const outer = fields(message);
        for (const field of outer) {
          if (field.fieldNumber === 2) {
            const responseFields = fields(field.value);
            const responseHash = responseFields.find((item) => item.fieldNumber === 3)?.value;
            assert.equal(responseHash, testHash);
            ackSeen = true;
          } else if (field.fieldNumber === 1) {
            const eventFields = fields(field.value);
            const responseHash = eventFields.find((item) => item.fieldNumber === 1)?.value;
            const value = eventFields.find((item) => item.fieldNumber === 2)?.value.toString("utf8");
            assert.equal(responseHash, testHash);
            assert.match(value, /^0\.\d{9}$/);
            valuesSeen += 1;
          }
        }
      }

      if (ackSeen && valuesSeen >= 2) {
        clearTimeout(timeout);
        resolve();
      }
    });
    stream.on("error", reject);
    client.on("error", reject);
  });

  stream.write(frameGrpcMessage(makeAddRequest()));
  await finished;
  const status = await readStatus();
  assert.equal(status.activeGrpcConnections, 1);
  assert.equal(status.grpcTrackedVariables, 1);
  assert.ok(status.grpcValuesSentTotal >= 2);

  if (holdSeconds > 0) {
    await new Promise((resolve) => setTimeout(resolve, holdSeconds * 1000));
  }

  stream.close();
  client.close();
  console.log("Проверка gRPC h2c-протокола Р7 завершена успешно.");
}

main().catch((error) => {
  console.error(`Ошибка проверки gRPC: ${error.stack || error.message}`);
  process.exit(1);
});
