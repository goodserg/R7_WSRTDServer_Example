"use strict";

const http = require("node:http");

const host = process.argv[2] || "127.0.0.1";
const port = Number(process.argv[3] || 8765);
const waitSeconds = Number(process.argv[4] || 120);
const deadline = Date.now() + waitSeconds * 1000;
let lastStatus = null;
let statusErrors = 0;

function readStatus() {
  return new Promise((resolve, reject) => {
    const request = http.get(
      {
        host,
        port,
        path: "/status",
        timeout: 1500,
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => {
          if (response.statusCode !== 200) {
            reject(new Error(`HTTP ${response.statusCode}`));
            return;
          }

          try {
            resolve(JSON.parse(body));
          } catch (error) {
            reject(new Error(`Некорректный JSON: ${error.message}`));
          }
        });
      },
    );

    request.on("timeout", () => request.destroy(new Error("тайм-аут HTTP")));
    request.on("error", reject);
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  console.log(`Ожидание подключения Р7 к RTD-сервису: до ${waitSeconds} секунд.`);

  while (Date.now() <= deadline) {
    try {
      lastStatus = await readStatus();
      const grpcRegistrations = Number(lastStatus?.grpcAddedVariablesTotal || 0);
      const activeGrpcConnections = Number(lastStatus?.activeGrpcConnections || 0);
      const grpcTrackedVariables = Number(lastStatus?.grpcTrackedVariables || 0);
      const grpcValuesSent = Number(lastStatus?.grpcValuesSentTotal || 0);
      if (
        lastStatus.grpcConnectionsTotal > 0
        && activeGrpcConnections > 0
        && grpcRegistrations > 0
        && grpcTrackedVariables > 0
        && grpcValuesSent > 0
      ) {
        console.log(
          `Р7 подключился по gRPC: соединений ${lastStatus.grpcConnectionsTotal}, активных потоков ${activeGrpcConnections}, зарегистрировано переменных ${grpcTrackedVariables}, отправлено значений ${grpcValuesSent}.`,
        );
        process.exit(0);
      }

      const addCalls = Number(lastStatus?.commandCounts?.addVariables || 0);
      if (lastStatus.connectionsTotal > 0 && addCalls > 0) {
        console.log(
          `Р7 подключился: соединений ${lastStatus.connectionsTotal}, вызовов addVariables ${addCalls}, переменных ${lastStatus.trackedVariables}.`,
        );
        process.exit(0);
      }
    } catch (error) {
      statusErrors += 1;
      if (statusErrors === 1) {
        console.log(`Пока не удалось прочитать /status: ${error.message}`);
      }
    }

    await sleep(1000);
  }

  if (!lastStatus) {
    console.error("Не удалось получить состояние RTD-сервиса через /status.");
    process.exit(22);
  }

  if (lastStatus.grpcConnectionsTotal === 0 && lastStatus.connectionsTotal === 0) {
    console.error("Редактор Р7 ни разу не открыл gRPC/WebSocket-соединение с RTD-сервисом.");
    process.exit(20);
  }

  if (lastStatus.grpcConnectionsTotal > 0) {
    console.error(
      `gRPC-клиент Р7 подключался, но активный поток с зарегистрированными переменными не сохранился. Активных потоков: ${lastStatus.activeGrpcConnections}; переменных: ${lastStatus.grpcTrackedVariables}; protobuf-запросов: ${lastStatus.grpcRequestsTotal}.`,
    );
    process.exit(21);
  }

  console.error(
    `WebSocket-соединение было, но команда addVariables не поступила. Всего команд: ${lastStatus.commandsTotal}.`,
  );
  process.exit(21);
}

main().catch((error) => {
  console.error(`Ошибка проверки подключения Р7: ${error.message}`);
  process.exit(22);
});
