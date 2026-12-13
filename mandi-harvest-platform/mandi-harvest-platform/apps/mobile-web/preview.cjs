const http = require("node:http");
const serve = require("serve-static");
const demoProxy = require("./demo-proxy.cjs");
const files = serve(__dirname + "/dist", { cacheControl: false });
http.createServer(demoProxy((req, res) => {
  res.setHeader("Cache-Control", "no-cache");
  files(req, res, () => res.writeHead(404).end());
})).listen(8081, "127.0.0.1");
