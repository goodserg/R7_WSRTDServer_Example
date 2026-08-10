"use strict";

const http = require("node:http");

const host = process.argv[2] || "127.0.0.1";
const port = Number(process.argv[3] || 8765);

const request = http.get(
  {
    host,
    port,
    path: "/health",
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
        process.exit(1);
      }

      try {
        const parsed = JSON.parse(body);
        process.exit(parsed.ok === true ? 0 : 1);
      } catch {
        process.exit(1);
      }
    });
  },
);

request.on("timeout", () => request.destroy());
request.on("error", () => process.exit(1));

