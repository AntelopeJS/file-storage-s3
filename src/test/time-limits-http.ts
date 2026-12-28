import assert from "node:assert/strict";
import {
  createServer,
  type IncomingHttpHeaders,
  type RequestListener,
  type Server,
} from "node:http";
import { type AddressInfo, Socket } from "node:net";
import { after, afterEach, mock, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import {
  FileExists,
  PromoteFile,
  WriteFile,
} from "@antelopejs/interface-file-storage";

import { construct, destroy } from "../index";
import { TestCredentials } from "./moto";

const ClockSpeed = 200;
const HangTimeout = 20_000;
const SlowBody = "slow but alive";
const SlowByteDelay = 100;
const servers: Server[] = [];

interface SocketLimiter {
  setTimeout: (this: Socket, delay: number, callback?: () => void) => Socket;
}

const socketPrototype: SocketLimiter = Socket.prototype;
const startTimer = globalThis.setTimeout;
const limitSocket = socketPrototype.setTimeout;
mock.method(globalThis, "setTimeout", (callback: () => void, delay = 0) =>
  startTimer(callback, delay / ClockSpeed),
);
mock.method(
  Socket.prototype,
  "setTimeout",
  function limitSocketFaster(
    this: Socket,
    delay: number,
    callback?: () => void,
  ) {
    return limitSocket.call(this, delay / ClockSpeed, callback);
  },
);

afterEach(() => {
  destroy();
  for (const server of servers.splice(0)) {
    server.close();
    server.closeAllConnections();
  }
});
after(() => mock.restoreAll());

function isNetworkAddress(
  address: ReturnType<Server["address"]>,
): address is AddressInfo {
  return JSON.stringify(address).startsWith("{");
}

async function serve(listener: RequestListener): Promise<void> {
  const server = createServer({ keepAliveTimeout: 0 }, listener);
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(isNetworkAddress(address));
  await construct({
    default: {
      endpoint: `http://127.0.0.1:${address.port}`,
      region: "us-east-1",
      ...TestCredentials,
      bucket: "files",
      defaultVisibility: "public",
      defaultUploadExpiration: 60,
      defaultReadExpiration: 60,
    },
  });
}

void test(
  "a storage that never answers fails the call",
  { timeout: HangTimeout },
  async () => {
    await serve(() => undefined);
    const request = {
      filename: "report.txt",
      mimetype: "text/plain",
      size: SlowBody.length,
    };
    const timedOut = { name: "TimeoutError" };
    await Promise.all([
      assert.rejects(FileExists("report.txt"), timedOut),
      assert.rejects(WriteFile(request, Buffer.from(SlowBody)), timedOut),
    ]);
  },
);

void test(
  "a transfer that outlasts the limit succeeds while bytes keep moving",
  { timeout: HangTimeout },
  async () => {
    let stored: IncomingHttpHeaders | undefined;
    await serve((request, response) => {
      void (async () => {
        if (request.method === "GET") {
          response.setHeader("content-length", SlowBody.length);
          for (const byte of SlowBody) {
            response.write(byte);
            await wait(SlowByteDelay);
          }
        } else if (request.method === "PUT") {
          for await (const chunk of request) assert.ok(chunk);
          stored = request.headers;
        } else if (request.method === "HEAD") {
          const origin = stored?.["x-amz-meta-antelope-promotion-origin"];
          if (!origin) response.statusCode = 404;
          else
            response.setHeader("x-amz-meta-antelope-promotion-origin", origin);
          response.setHeader("etag", '"stored"');
          response.setHeader("content-length", SlowBody.length);
        }
        response.end();
      })();
    });
    assert.deepEqual(await PromoteFile("__staging__/report.txt"), {
      resourceKey: "report.txt",
    });
  },
);
