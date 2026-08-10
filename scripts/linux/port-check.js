"use strict";

const net = require("node:net");

const host = process.argv[2] || "127.0.0.1";
const port = Number(process.argv[3] || 8765);
const server = net.createServer();

server.once("error", (error) => {
  console.error(`[ошибка] Не удалось проверить порт ${host}:${port}: ${error.message}`);
  process.exit(error.code === "EADDRINUSE" ? 10 : 11);
});

server.listen(port, host, () => {
  server.close(() => process.exit(0));
});

