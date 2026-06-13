"use strict";

const WebSocket = require("ws");

const url = process.env.RTD_WS_URL || "ws://127.0.0.1:8765";
const ws = new WebSocket(url);
let uid = 1000;

function send(payload) {
  ws.send(JSON.stringify({ uid: uid += 1, ...payload }));
}

ws.on("open", () => {
  console.log(`Подключение к ${url} выполнено`);
  send({
    cmd: "addVariables",
    data: {
      datain: [
        { type: "rtd", url: "r7.test.random", variableName: ["объект0001", "парам001"] },
        { type: "rtd", url: "r7.test.random", variableName: ["объект0001", "парам002"] },
        { type: "rtd", url: "r7.test.random", variableName: ["объект0002", "парам001"] },
      ],
    },
  });

  setInterval(() => {
    send({ cmd: "getNewValues" });
  }, 1000);
});

ws.on("message", (message) => {
  console.log(message.toString());
});

ws.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
