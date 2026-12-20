import type { IncomingMessage, ServerResponse } from "node:http";
import { isId, isRecord, isStatus, isTarget, isText, parseRevision } from "./protocol.ts";
import type { Post } from "./inbox.ts";
import type { Thread } from "./protocol.ts";
import { inbox } from "./inbox.ts";

const loopback = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const isLocal = (req: IncomingMessage): boolean => {
  const { host = "", origin } = req.headers;
  const scheme = "encrypted" in req.socket && req.socket.encrypted === true ? "https" : "http";
  return (
    loopback.has(req.socket.remoteAddress ?? "") &&
    /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/u.test(host) &&
    (origin === undefined || origin === `${scheme}://${host}`)
  );
};

const parse = (id: string, body: unknown): Post | undefined => {
  if (!isRecord(body)) {
    return undefined;
  }
  const { author, file, status, storyId, target, text } = body;
  if (author !== undefined || status !== undefined || !isText(text)) {
    return undefined;
  }
  if (id !== "") {
    return { author: "user", id, text };
  }
  if (!isText(storyId) || !isTarget(target) || (file !== undefined && !isText(file))) {
    return undefined;
  }
  return { file, storyId, target, text };
};

const receive = async (req: IncomingMessage, id: string): Promise<Post | number> => {
  if (!/^application\/json(?:\s*;|$)/iu.test(req.headers["content-type"] ?? "")) {
    return 415;
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    if (!Buffer.isBuffer(chunk)) {
      return 400;
    }
    size += chunk.length;
    if (size > 1024 * 1024) {
      req.resume();
      return 413;
    }
    chunks.push(chunk);
  }
  try {
    return parse(id, JSON.parse(Buffer.concat(chunks).toString("utf8"))) ?? 400;
  } catch {
    return 400;
  }
};

export const createMiddleware = (directory: string) => {
  const store = inbox(directory);
  const handle = async (req: IncomingMessage): Promise<number | Thread[]> => {
    if (!isLocal(req)) {
      return 403;
    }
    const id = req.url?.slice(1) ?? "";
    if (id !== "" && !isId(id)) {
      return 404;
    }
    if (req.method === "GET" && id === "") {
      return store.list();
    }
    if (req.method === "DELETE" && id !== "") {
      const tag = req.headers["if-match"];
      if (tag === undefined) {
        return 428;
      }
      const fields = /^"(?<status>[a-z_]+):(?<revision>\d+)"$/u.exec(tag)?.groups;
      const revision = parseRevision(fields?.revision);
      if (!isStatus(fields?.status) || revision === undefined) {
        return 412;
      }
      return store.remove({ id, revision, status: fields.status }) ? 204 : 412;
    }
    if (req.method !== "POST") {
      return 405;
    }
    const entry = await receive(req, id);
    if (typeof entry === "number") {
      return entry;
    }
    return store.post(entry) === undefined ? 404 : 204;
  };

  return (req: IncomingMessage, res: ServerResponse): void => {
    res.setHeader("Cache-Control", "no-store");
    handle(req)
      .then((result) => {
        if (typeof result === "number") {
          res.writeHead(result).end();
        } else {
          res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(result));
        }
      })
      .catch((error: unknown) => {
        console.error(error);
        res.writeHead(500).end();
      });
  };
};
