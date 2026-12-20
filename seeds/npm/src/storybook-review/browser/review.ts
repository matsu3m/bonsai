import type { Story, Thread } from "../protocol.ts";
import { button, element, showEditor, showList } from "./panels.ts";
import { loadDraft, saveDraft } from "./draft.ts";
import { locate, startPicking } from "./target.ts";
import type { Draft } from "./draft.ts";
import { pollThreads } from "./threads.ts";
import { style } from "./style.ts";

type View =
  | { kind: "closed" }
  | { kind: "picking"; stop: () => void }
  | { kind: "list" | "editing"; update: (threads: Thread[]) => void };

const pinFor = (thread: Thread, index: number, open: (item: Thread) => void) => {
  const pin = button(String(index + 1), () => open(thread));
  pin.className = "pin";
  pin.dataset.status = thread.status;
  pin.title = thread.target.label;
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
  const pins = element("div");
  let markers: ReturnType<typeof pinFor>[] = [];
  const placePins = () => {
    for (const marker of markers) {
      marker.place();
    }
  };

  let threads: Thread[] = [];
  let view: View = { kind: "closed" };
  const add = element("button");
  const list = element("button", "コメント一覧 (0)");
  root.append(element("style", style), pins, panel, element("nav", warning, add, list));

  const updatePanel = () => {
    if ("update" in view) {
      view.update(threads);
    }
  };
  const review = {
    open: ({ id, storyId: destination, target }: Thread) => {
      const reply = { target, text: "", threadId: id };
      if (destination === storyId) {
        review.show(reply);
      } else {
        saveDraft(destination, reply);
        selectStory(destination);
      }
    },
    refresh: pollThreads(signal, (next) => {
      warning.textContent = next ? "" : "コメントを取得できなかった。";
      if (!next) {
        return;
      }
      threads = next;
      const active = threads.filter((thread) => thread.status !== "resolved");
      list.textContent = `コメント一覧 (${active.length})`;
      markers = threads
        .filter((item) => item.storyId === storyId)
        .map((item, index) => pinFor(item, index, review.open));
      pins.replaceChildren(...markers.map(({ pin }) => pin));
      placePins();
      updatePanel();
    }),
    show: (next: "closed" | "list" | "picking" | Draft) => {
      if (view.kind === "picking") {
        view.stop();
      } else if (view.kind === "editing") {
        saveDraft(storyId);
      }
      panel.replaceChildren();
      list.ariaPressed = String(next === "list");
      add.ariaPressed = String(next === "picking");
      add.textContent = next === "picking" ? "選択を中止" : "コメントを追加";
      if (next === "closed") {
        view = { kind: next };
      } else if (next === "picking") {
        const stop = startPicking(root, (target) => review.show({ target, text: "" }));
        view = { kind: next, stop };
      } else if (next === "list") {
        view = { kind: next, update: (items) => showList(panel, items, review.open, review.refresh) };
      } else {
        const update = showEditor(panel, story, next, () => review.show("closed"), review.refresh);
        view = { kind: "editing", update };
      }
      updatePanel();
    },
  };

  add.addEventListener("click", () => review.show(view.kind === "picking" ? "closed" : "picking"));
  list.addEventListener("click", () => review.show(view.kind === "list" ? "closed" : "list"));
  globalThis.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && !panel.querySelector("dialog[open]")) {
        review.show("closed");
      }
    },
    { signal },
  );
  globalThis.addEventListener("resize", placePins, { signal });
  globalThis.addEventListener("scroll", placePins, { capture: true, signal });
  review.show(loadDraft(storyId) ?? "closed");
  review.refresh();
  return () => {
    controller.abort();
    if (view.kind === "picking") {
      view.stop();
    }
    host.remove();
  };
};
