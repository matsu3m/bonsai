import { discardDraft, loadDraft, queueReply, saveDraft, takeReply } from "./draft.ts";
import { element, showEditor } from "./panels.ts";
import { expect, onTestFinished, test, vi } from "vitest";
import { randomUUID } from "node:crypto";

const setup = () => {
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
  return { original, reply, story };
};

test("opening a reply from another story preserves both the original draft and unsent replies", () => {
  const { original, reply, story } = setup();
  saveDraft(story, original);
  queueReply(story, reply.threadId);
  expect(takeReply(story)).toBe(reply.threadId);
  expect(takeReply(story)).toBeUndefined();
  expect(loadDraft(story, reply.threadId)).toMatchObject(reply);
  expect(loadDraft(story)).toMatchObject(original);
  discardDraft(story, reply);
  expect(loadDraft(story)).toMatchObject(original);
  expect(loadDraft(story, reply.threadId)).toBeUndefined();
});

const sendAndLeave = () => {
  const { reply, story } = setup();
  vi.stubGlobal("fetch", () => Promise.resolve(new Response(null, { status: 204 })));
  const buttons = new Map<string, EventTarget>();
  class NodeStub extends EventTarget {
    focus = vi.fn<() => void>();
    isConnected = true;
    append(label: string) {
      buttons.set(label, this);
    }
  }
  const input = new NodeStub();
  vi.stubGlobal("document", { createElement: (tag: string) => (tag === "textarea" ? input : new NodeStub()) });
  const sent = vi.fn<() => void>();
  showEditor(element("section"), { storyId: story }, reply, vi.fn<() => void>(), sent);
  buttons.get("送信")?.dispatchEvent(new Event("click"));
  input.isConnected = false;
  return { reply, sent, story };
};

test("a successful reply clears its draft even after leaving the editor", async () => {
  expect.hasAssertions();
  const { reply, sent, story } = sendAndLeave();
  expect(loadDraft(story, reply.threadId)).toMatchObject(reply);
  await vi.waitFor(() => expect(sent).toHaveBeenCalledOnce());
  expect(loadDraft(story, reply.threadId)).toBeUndefined();
});

test("a delayed response preserves a new edit even when the text is identical", async () => {
  expect.hasAssertions();
  const { reply, sent, story } = sendAndLeave();
  const next = { ...reply };
  saveDraft(story, next);
  await vi.waitFor(() => expect(sent).toHaveBeenCalledOnce());
  expect(loadDraft(story, reply.threadId)).toStrictEqual(next);
});
