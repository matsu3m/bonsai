import { createServer, request } from "node:http";
import { expect, onTestFinished, test } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { createMiddleware } from "./server.ts";
import { inbox } from "./inbox.ts";
import { isThread } from "./protocol.ts";
import { join } from "node:path";
import { once } from "node:events";
import { tmpdir } from "node:os";

const draft = {
  storyId: "button--primary",
  target: { box: { height: 40, width: 80, x: 20, y: 20 }, components: ["Button"], label: "Save", path: "#save" },
  text: "Change the label",
};

const start = async (dir: string) => {
  const server = createServer(createMiddleware(dir));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  onTestFinished(async () => {
    await server[Symbol.asyncDispose]();
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Expected a TCP listener");
  }
  return `http://127.0.0.1:${address.port}/`;
};

const directory = () => {
  const dir = mkdtempSync(join(tmpdir(), "bonsai-review-"));
  onTestFinished(() => {
    rmSync(dir, { force: true, recursive: true });
  });
  return dir;
};

const post = (url: string, body: unknown) =>
  fetch(url, { body: JSON.stringify(body), headers: { "Content-Type": "application/json" }, method: "POST" });

const remove = (url: string, version: string) =>
  fetch(url, { headers: { "If-Match": `"${version}"` }, method: "DELETE" });

const list = async (url: string) => {
  const response = await fetch(url);
  const threads: unknown = await response.json();
  if (!Array.isArray(threads) || !threads.every((item) => isThread(item))) {
    throw new Error("Invalid review threads");
  }
  return threads;
};

const create = async (url: string) => {
  await post(url, draft);
  const [first] = await list(url);
  if (first === undefined) {
    throw new Error("No review thread");
  }
  return first.id;
};

test("tracks agent replies, reopens after user feedback and persists across server instances", async () => {
  const dir = directory();
  const url = await start(dir);
  const id = await create(url);
  inbox(dir).post({ author: "agent", id, revision: 1, status: "in_progress" });
  await expect(list(url)).resolves.toMatchObject([
    { messages: [{ author: "user", text: draft.text }], status: "in_progress" },
  ]);
  inbox(dir).post({ author: "agent", id, revision: 2, status: "resolved", text: "Updated" });
  const next = await start(dir);
  await expect(list(next)).resolves.toMatchObject([
    { id, status: "resolved", storyId: draft.storyId, target: draft.target },
  ]);
  await post(next + id, { text: "Try again" });
  await expect(list(url)).resolves.toMatchObject([
    {
      messages: [{ text: draft.text }, { author: "agent", text: "Updated" }, { author: "user", text: "Try again" }],
      status: "open",
    },
  ]);
  await expect(remove(next + id, "open:4")).resolves.toMatchObject({ status: 204 });
  await expect(list(url)).resolves.toStrictEqual([]);
  await expect(post(url + id, { text: "Late" })).resolves.toMatchObject({ status: 404 });
});

test("deletion requires the status and revision seen before confirmation", async () => {
  const dir = directory();
  const url = await start(dir);
  const id = await create(url);
  const store = inbox(dir);
  store.post({ author: "agent", id, revision: 1, status: "resolved" });
  await post(url + id, { text: "One more change" });
  await expect(fetch(url + id, { method: "DELETE" })).resolves.toMatchObject({ status: 428 });
  await expect(remove(url + id, "resolved:2")).resolves.toMatchObject({ status: 412 });
  await expect(remove(url + id, "resolved:3")).resolves.toMatchObject({ status: 412 });
  await expect(list(url)).resolves.toMatchObject([
    { messages: [{ text: draft.text }, { text: "One more change" }], revision: 3, status: "open" },
  ]);
  store.post({ author: "agent", id, revision: 3, status: "resolved" });
  await expect(remove(url + id, "resolved:2")).resolves.toMatchObject({ status: 412 });
  await expect(remove(url + id, "resolved:4")).resolves.toMatchObject({ status: 204 });
});

test("parallel replies from two instances preserve both messages", async () => {
  const dir = directory();
  const a = await start(dir);
  const b = await start(dir);
  const id = await create(a);
  await Promise.all([post(a + id, { text: "A" }), post(b + id, { text: "B" })]);
  const [thread] = await list(a);
  expect(thread?.messages.map(({ text }) => text).toSorted()).toStrictEqual(["A", "B", draft.text]);
});

test("rejects malformed requests before changing the thread", async () => {
  const url = await start(directory());
  const id = await create(url);
  const original = await list(url);
  await expect(post(url, { ...draft, target: {} })).resolves.toMatchObject({ status: 400 });
  await expect(post(url + id, { text: " " })).resolves.toMatchObject({ status: 400 });
  await expect(post(url + id, { author: "agent", status: "resolved", text: "Spoofed" })).resolves.toMatchObject({
    status: 400,
  });
  await expect(post(url + id, { text: "X".repeat(1024 * 1024) })).resolves.toMatchObject({ status: 413 });
  await expect(post(`${url}..%2Fother`, { text: "hidden" })).resolves.toMatchObject({ status: 404 });
  await expect(fetch(url, { body: "{}", method: "POST" })).resolves.toMatchObject({ status: 415 });
  await expect(list(url)).resolves.toStrictEqual(original);
});

test("rejects foreign origins and hosts even through loopback", async () => {
  const url = await start(directory());
  const origin = await fetch(url, { headers: { Origin: "https://example.com" } });
  expect(origin.status).toBe(403);
  const status = await new Promise<number | undefined>((resolve, reject) => {
    request(url, { headers: { Host: "example.com" } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    })
      .on("error", reject)
      .end();
  });
  expect(status).toBe(403);
});
