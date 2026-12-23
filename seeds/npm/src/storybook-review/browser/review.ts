import type { Story, Target, Thread } from "../protocol.ts";
import { button, element, showEditor, showList } from "./panels.ts";
import { discardDraft, loadDraft, queueReply, sameDraft, takeReply } from "./draft.ts";
import { iconButton, setIcon } from "./icons.ts";
import { listenForContextMenu, locate, placeHighlight, startPicking } from "./target.ts";
import type { Draft } from "./draft.ts";
import { pollThreads } from "./threads.ts";
import { style } from "./style.ts";
import { toolbar } from "./toolbar.ts";

type View =
  | { kind: "closed" | "loading" }
  | { kind: "picking"; stop: () => void }
  | { kind: "list"; update: (threads: Thread[]) => void }
  | { kind: "editing"; draft: Draft; update: (threads: Thread[]) => void };

const pinFor = (thread: Thread, index: number, open: (item: Thread) => void) => {
  const pin = button(String(index + 1), () => open(thread));
  pin.className = "pin";
  pin.dataset.status = thread.status;
  pin.ariaLabel = `${index + 1} ${thread.target.label}`;
  const place = () => {
    const { bottom, left, right, top } = locate(thread.target);
    pin.hidden = bottom < 0 || left > globalThis.innerWidth;
    pin.style.left = `${Math.min(right, globalThis.innerWidth - 14)}px`;
    pin.style.top = `${Math.max(top, 14)}px`;
  };
  return { pin, place };
};

export const mountReview = (story: Story, selectStory: (id: string) => void) => {
  const { storyId } = story;
  const replyId = takeReply(storyId);
  const controller = new AbortController();
  const { signal } = controller;
  const host = element("div");
  host.dataset.bonsaiReview = "";
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  const panel = element("section");
  panel.ariaLabel = "レビュー";
  const warning = element("output");
  warning.role = "alert";
  const highlight = element("div");
  highlight.className = "highlight";
  highlight.hidden = true;
  const pins = element("div");
  let view: View = { kind: "loading" };
  const highlightDraft = () => placeHighlight(highlight, view.kind === "editing" ? locate(view.draft.target) : undefined);
  let markers: ReturnType<typeof pinFor>[] = [];
  const placePins = () => {
    if (view.kind === "editing") {
      highlightDraft();
    }
    for (const marker of markers) {
      marker.place();
    }
  };

  let threads: Thread[] = [];
  const add = iconButton("add", "コメントを追加");
  const list = iconButton("list", "コメント一覧 (0)");
  const badge = element("span");
  list.append(badge);
  root.append(element("style", style), highlight, pins, toolbar(panel, element("nav", warning, add, list), signal));

  const updatePanel = () => {
    if ("update" in view) {
      view.update(threads);
    }
  };
  const review = {
    cancel: () => {
      if (view.kind === "editing") {
        discardDraft(storyId, view.draft);
      }
      review.show("closed");
    },
    open: ({ id, storyId: destination, target }: Thread) => {
      if (destination === storyId) {
        review.show(loadDraft(storyId, id) ?? { target, text: "", threadId: id });
      } else {
        queueReply(destination, id);
        selectStory(destination);
      }
    },
    pick: (target: Target) => {
      if (view.kind === "editing" && view.draft.text !== "") {
        return false;
      }
      review.show({ target, text: "" });
      return true;
    },
    refresh: pollThreads(signal, (next) => {
      warning.textContent = next ? "" : "コメントを取得できなかった。";
      if (!next) {
        return;
      }
      threads = next;
      const active = threads.filter((thread) => thread.status !== "resolved");
      list.ariaLabel = `コメント一覧 (${active.length})`;
      badge.textContent = active.length > 0 ? String(active.length) : "";
      markers = threads
        .filter((item) => item.storyId === storyId)
        .map((item, index) => pinFor(item, index, review.open));
      pins.replaceChildren(...markers.map(({ pin }) => pin));
      placePins();
      if (view.kind === "loading") {
        const reply = threads.find((item) => item.storyId === storyId && item.id === replyId);
        if (reply) {
          review.open(reply);
        } else {
          review.show(loadDraft(storyId) ?? "closed");
        }
      } else {
        updatePanel();
      }
    }),
    sent: (draft: Draft) => {
      if (signal.aborted) {
        return;
      }
      if (view.kind === "editing" && sameDraft(view.draft, draft)) {
        review.show("closed");
      }
      review.refresh();
    },
    show: (next: "closed" | "list" | "picking" | Draft) => {
      if (view.kind === "picking") {
        view.stop();
      }
      panel.replaceChildren();
      list.ariaPressed = String(next === "list");
      add.ariaPressed = String(next === "picking");
      if (next === "picking") {
        setIcon(add, "close", "選択を中止");
      } else if (view.kind === "picking") {
        setIcon(add, "add", "コメントを追加");
      }
      if (next === "closed") {
        view = { kind: next };
      } else if (next === "picking") {
        const stop = startPicking(root, highlight, review.pick);
        view = { kind: next, stop };
      } else if (next === "list") {
        view = { kind: next, update: (items) => showList(panel, items, review.open, review.refresh) };
      } else {
        const update = showEditor(panel, story, next, review.cancel, review.sent);
        view = { draft: next, kind: "editing", update };
      }
      highlightDraft();
      updatePanel();
    },
  };

  listenForContextMenu(root, signal, review.pick);
  add.addEventListener("click", () => review.show(view.kind === "picking" ? "closed" : "picking"));
  list.addEventListener("click", () => review.show(view.kind === "list" ? "closed" : "list"));
  globalThis.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && !panel.querySelector("dialog[open]")) {
        review.cancel();
      }
    },
    { signal },
  );
  globalThis.addEventListener(
    "pointerdown",
    (event) => {
      const dismissible = view.kind === "list" || (view.kind === "editing" && view.draft.text === "");
      // Story の play 関数が発火するイベントでは閉じないように、利用者の操作に限定する。
      if (dismissible && event.isTrusted && event.target !== host) {
        review.cancel();
      }
    },
    { capture: true, signal },
  );
  globalThis.addEventListener("resize", placePins, { signal });
  globalThis.addEventListener("scroll", placePins, { capture: true, signal });
  if (replyId === undefined) {
    review.show(loadDraft(storyId) ?? "closed");
  }
  review.refresh();
  const dispose = () => {
    controller.abort();
    if (view.kind === "picking") {
      view.stop();
    }
    host.remove();
  };
  return { dispose, placePins };
};
