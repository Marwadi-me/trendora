const config = require("./config");
const { createApp } = require("./app");

const { app, db } = createApp();

const server = app.listen(config.PORT, () => {
  console.log(`TRENDORA full-stack server running on http://localhost:${config.PORT} (${config.NODE_ENV})`);
});

function shutdown() {
  server.close(() => {
    try {
      db.close();
    } catch {
      // Ignore close error
    }
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
