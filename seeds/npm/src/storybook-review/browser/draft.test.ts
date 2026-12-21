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

const setupEditor = (status = 204) => {
  const { reply, story } = setup();
  const post = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status }))
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", post);
  class NodeStub extends EventTarget {
    click() {
      this.dispatchEvent(new Event("click"));
    }
    focus = vi.fn<() => void>();
    isConnected = true;
    append = vi.fn<() => void>();
    replaceChildren = vi.fn<() => void>();
    setAttribute = vi.fn<() => void>();
    ariaLabel = "";
  }
  const sent = vi.fn<() => void>();
  const open = () => {
    const input = new NodeStub();
    const buttons: NodeStub[] = [];
    vi.stubGlobal("document", {
      createElement: (tag: string) => {
        const node = tag === "textarea" ? input : new NodeStub();
        if (tag === "button") {
          buttons.push(node);
        }
        return node;
      },
      createElementNS: () => new NodeStub(),
    });
    const saved = loadDraft(story, reply.threadId);
    if (!saved) {
      throw new Error("Expected a saved reply");
    }
    showEditor(element("section"), { storyId: story }, saved, vi.fn<() => void>(), sent);
    return { input, send: buttons.find((node) => node.ariaLabel === "送信") };
  };
  return { open, post, reply, sent, story };
};

const sendAndLeave = (status = 204) => {
  const editor = setupEditor(status);
  const { input, send } = editor.open();
  send?.click();
  input.isConnected = false;
  return editor;
};

test("Enter sends a reply while Shift+Enter and IME confirmation stay in the editor", async () => {
  expect.hasAssertions();
  const { open, post, sent } = setupEditor();
  const { input } = open();
  const enter = (options: { shiftKey?: boolean; isComposing?: boolean; keyCode?: number } = {}) => {
    const event = Object.assign(new Event("keydown", { cancelable: true }), { key: "Enter", ...options });
    input.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(enter({ shiftKey: true })).toBe(false);
  expect(enter({ isComposing: true })).toBe(false);
  expect(enter({ keyCode: 229 })).toBe(false);
  expect(post).not.toHaveBeenCalled();
  expect(enter()).toBe(true);
  await vi.waitFor(() => expect(sent).toHaveBeenCalledOnce());
  expect(post).toHaveBeenCalledOnce();
});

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

test("reopening an in-flight reply cannot send the same edit twice", async () => {
  expect.hasAssertions();
  const { open, post, sent } = sendAndLeave();
  const { send } = open();
  expect(send).toMatchObject({ disabled: true });
  send?.dispatchEvent(new Event("click"));
  await vi.waitFor(() => expect(sent).toHaveBeenCalledOnce());
  expect(post).toHaveBeenCalledOnce();
});

test("a reopened reply can be retried after a failed request", async () => {
  expect.hasAssertions();
  const { open, post, sent } = sendAndLeave(500);
  const { send } = open();
  expect(send).toMatchObject({ disabled: true });
  await vi.waitFor(() => expect(send).toMatchObject({ disabled: false }));
  send?.dispatchEvent(new Event("click"));
  await vi.waitFor(() => expect(sent).toHaveBeenCalledOnce());
  expect(post).toHaveBeenCalledTimes(2);
});
