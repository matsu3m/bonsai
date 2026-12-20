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

const loadThreads = async (signal: AbortSignal): Promise<Thread[]> => {
  const response = await request("", { cache: "no-store", signal });
  const data: unknown = await response.json();
  if (!Array.isArray(data) || !data.every((item) => isThread(item))) {
    throw new TypeError("Invalid review data");
  }
  return data;
};

export const sendComment = (story: Story, { target, threadId, text }: Draft) =>
  request(threadId === undefined ? "" : `/${threadId}`, {
    body: JSON.stringify(threadId === undefined ? { ...story, target, text: text.trim() } : { text: text.trim() }),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });

export const removeThreads = (threads: readonly Thread[]) =>
  Promise.all(threads.map(({ id }) => request(`/${id}`, { method: "DELETE" })));

export const pollThreads = (signal: AbortSignal, receive: (items: Thread[] | undefined) => void) => {
  let sequence = 0;
  let timer: ReturnType<typeof globalThis.setTimeout>;
  const refresh = () => {
    if (signal.aborted) {
      return;
    }
    globalThis.clearTimeout(timer);
    sequence += 1;
    const current = sequence;
    loadThreads(signal)
      .then((next) => {
        if (signal.aborted || current !== sequence) {
          return;
        }
        receive(next);
      })
      .catch(() => {
        if (current === sequence) {
          receive(undefined);
        }
      })
      .finally(() => {
        if (!signal.aborted && current === sequence) {
          timer = globalThis.setTimeout(refresh, 2000);
        }
      });
  };
  signal.addEventListener("abort", () => globalThis.clearTimeout(timer), { once: true });
  return refresh;
};
