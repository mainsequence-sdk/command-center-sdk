// Exercise optional documentation paths that a default static build skips.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import test from "node:test";

import { DOCUMENTATION_OVERRIDES } from "../command-center-sdk/cli/application-docs.mjs";

const docs = createRequire(new URL("../docs-site/package.json", import.meta.url));

test("the documentation build uses the same scoped pins as the application initializer", () => {
  const pkg = docs("./package.json");
  const lock = docs("./package-lock.json");
  for (const [parent, pins] of Object.entries(DOCUMENTATION_OVERRIDES)) {
    assert.deepEqual(pkg.overrides[parent], pins);
    const fromParent = createRequire(docs.resolve(parent + "/package.json"));
    for (const [child, version] of Object.entries(pins)) {
      const file = fromParent.resolve(child);
      const key = Object.keys(lock.packages).find((key) =>
        key.endsWith("/" + child) && file.startsWith(docs.resolve("./package.json").replace(/package\.json$/, key + "/")),
      );
      assert.equal(lock.packages[key]?.version, version, child);
    }
  }
});

test("the documentation server can exchange a SockJS WebSocket message", { timeout: 10000 }, async (t) => {
  const server = createServer();
  const socketServer = docs("sockjs").createServer({ log() {} });
  socketServer.on("connection", (peer) => peer.on("data", (message) => peer.write(message)));
  socketServer.installHandlers(server, { prefix: "/docs" });
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/docs/websocket`);
  t.after(() => socket.close());
  await once(socket, "open");
  const received = once(socket, "message");
  socket.send("documentation check");
  const [event] = await received;
  assert.equal(event.data, "documentation check");
});
