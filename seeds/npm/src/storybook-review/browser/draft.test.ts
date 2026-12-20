import { discardDraft, loadDraft, queueReply, saveDraft, takeReply } from "./draft.ts";
import { expect, onTestFinished, test, vi } from "vitest";
import { randomUUID } from "node:crypto";

test("opening a reply from another story preserves both the original draft and unsent replies", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => storage.get(key),
    removeItem: (key: string) => storage.delete(key),
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const story = "card--simple";
  const target = { box: { height: 10, width: 10, x: 0, y: 0 }, components: [], label: "Card", path: "h1" };
  const reply = { target, text: "Reply", threadId: randomUUID() };
  const original = { target, text: "New comment" };
  saveDraft(story, reply);
  saveDraft(story, original);
  queueReply(story, reply.threadId);
  expect(takeReply(story)).toBe(reply.threadId);
  expect(takeReply(story)).toBeUndefined();
  expect(loadDraft(story, reply.threadId)).toMatchObject(reply);
  expect(loadDraft(story)).toMatchObject(original);
  discardDraft(story, reply.threadId);
  expect(loadDraft(story)).toMatchObject(original);
  expect(loadDraft(story, reply.threadId)).toBeUndefined();
});
