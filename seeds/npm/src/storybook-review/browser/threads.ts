import type { Story, Thread } from "../protocol.ts";
import { endpoint, isThread } from "../protocol.ts";
import type { Draft } from "./draft.ts";

const request = async (path: string, options: RequestInit) => {
  const response = await fetch(endpoint + path, options);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response;
};

export const sendComment = (story: Story, { target, threadId, text }: Draft) =>
  request(threadId === undefined ? "" : `/${threadId}`, {
    body: JSON.stringify(threadId === undefined ? { ...story, target, text: text.trim() } : { text: text.trim() }),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });

export const removeThreads = (threads: readonly Thread[]) =>
  Promise.all(
    threads.map(({ id, revision, status }) =>
      request(`/${id}`, { headers: { "If-Match": `"${status}:${revision}"` }, method: "DELETE" }),
    ),
  );

export const pollThreads = (signal: AbortSignal, receive: (items: Thread[] | undefined) => void) => {
  let snapshot = "";
  let timer: ReturnType<typeof globalThis.setTimeout>;
  let pending: AbortController | undefined;
  const read = async (active: AbortSignal) => {
    const response = await request("", { cache: "no-store", signal: active });
    const text = await response.text();
    if (active.aborted || text === snapshot) {
      return;
    }
    const data: unknown = JSON.parse(text);
    if (!Array.isArray(data) || !data.every((item) => isThread(item))) {
      throw new TypeError("Invalid review data");
    }
    snapshot = text;
    receive(data);
  };
  const refresh = () => {
    globalThis.clearTimeout(timer);
    pending?.abort();
    pending = new AbortController();
    const active = AbortSignal.any([signal, pending.signal]);
    read(active)
      .catch(() => {
        if (!active.aborted) {
          snapshot = "";
          receive(undefined);
        }
      })
      .finally(() => {
        if (!active.aborted) {
          timer = globalThis.setTimeout(refresh, 2000);
        }
      });
  };
  signal.addEventListener("abort", () => globalThis.clearTimeout(timer), { once: true });
  return refresh;
};
