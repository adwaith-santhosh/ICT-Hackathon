const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Opt in only for the isolated presentation server, never a real SMS backend.
if (process.env.EXPO_PUBLIC_DEMO_PROXY === "1") {
  const enhance = config.server.enhanceMiddleware;
  config.server.enhanceMiddleware = (middleware, server) => {
    const metro = enhance ? enhance(middleware, server) : middleware;
    return require("./demo-proxy.cjs")(metro);
  };
}

module.exports = config;
