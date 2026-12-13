const http = require("node:http");
const paths = new Set([
  "/otp/send", "/otp/verify", "/logout", "/me", "/read", "/ack",
  "/profile", "/logs", "/weather", "/requests", "/requests/close",
  "/slots", "/cancel", "/api/bff/dashboard", "/api/bff/bookings",
  "/api/bff/simulate-event",
]);

module.exports = function demoProxy(metro) {
  return (req, res, next) => {
    if (!req.url.startsWith("/demo-api/")) return metro(req, res, next);
    const path = req.url.slice("/demo-api".length);
    if (!paths.has(path.split("?")[0]) || !["GET", "POST"].includes(req.method)) {
      res.writeHead(404).end();
      return;
    }
    const headers = {};
    for (const key of ["authorization", "content-type", "idempotency-key"]) {
      if (req.headers[key]) headers[key] = req.headers[key];
    }
    const upstream = http.request({
      hostname: "127.0.0.1", port: 4000, path, method: req.method, headers,
    }, (response) => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    upstream.setTimeout(15000, () => upstream.destroy());
    upstream.on("error", () => {
      if (res.headersSent) return res.destroy();
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Demo server unavailable." }));
    });
    req.pipe(upstream);
  };
};
