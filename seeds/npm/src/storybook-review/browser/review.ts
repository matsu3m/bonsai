import type { Story, Thread } from "../protocol.ts";
import { button, historyOf, showEditor, showList } from "./panels.ts";
import { loadDraft, saveDraft } from "./draft.ts";
import { locate, startPicking } from "./target.ts";
import type { Draft } from "./draft.ts";
import { pollThreads } from "./threads.ts";
import { style } from "./style.ts";

export const mountReview = (story: Story, selectStory: (id: string) => void) => {
  const { storyId } = story;
  const host = document.createElement("div");
  host.dataset.bonsaiReview = "";
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  const css = document.createElement("style");
  css.textContent = style;
  const panel = document.createElement("section");
  panel.ariaLabel = "レビュー";
  const toolbar = document.createElement("nav");
  const warning = document.createElement("output");
  warning.role = "alert";
  const pins = document.createElement("div");
  root.append(css, pins, panel, toolbar);

  const controller = new AbortController();
  const { signal } = controller;
  let threads: Thread[] = [];
  let draft: Draft | undefined;
  let stopPicking: (() => void) | undefined;
  const add = document.createElement("button");
  add.type = "button";
  const list = document.createElement("button");
  list.type = "button";
  toolbar.append(warning, add, list);

  const close = () => {
    stopPicking?.();
    stopPicking = undefined;
    list.ariaPressed = "false";
    add.ariaPressed = "false";
    add.textContent = "コメントを追加";
    panel.replaceChildren();
    if (draft) {
      draft = undefined;
      saveDraft(storyId);
    }
  };

  const history = document.createElement("div");
  const renderHistory = () => {
    history.replaceChildren(historyOf(threads.find(({ id }) => id === draft?.threadId)));
    history.hidden = draft?.threadId === undefined;
    history.scrollTop = history.scrollHeight;
  };
  const review = {
    compose: (value: Draft) => {
      close();
      draft = value;
      saveDraft(storyId, value);
      showEditor(panel, history, story, value, close, () => {
        if (!signal.aborted && draft === value) {
          close();
          review.refresh();
        }
      });
      renderHistory();
    },
    open: ({ id, storyId: destination, target }: Thread) => {
      const reply = { target, text: "", threadId: id };
      if (destination !== storyId) {
        saveDraft(destination, reply);
        selectStory(destination);
        return;
      }
      review.compose(reply);
    },
    placePins: () => {
      const items = threads.filter((thread) => thread.storyId === storyId);
      pins.replaceChildren(
        ...items.map((thread, index) => {
          const pin = button(String(index + 1), () => review.open(thread));
          pin.className = "pin";
          pin.dataset.status = thread.status;
          pin.title = thread.target.label;
          const { bottom, left, right, top } = locate(thread.target);
          pin.hidden = bottom < 0 || left > globalThis.innerWidth;
          pin.style.left = `${Math.min(right, globalThis.innerWidth - 14)}px`;
          pin.style.top = `${Math.max(top, 14)}px`;
          return pin;
        }),
      );
    },
    refresh: pollThreads(signal, (next) => {
      if (!next) {
        warning.textContent = "コメントを取得できなかった。";
        return;
      }
      warning.textContent = "";
      if (JSON.stringify(threads) === JSON.stringify(next)) {
        return;
      }
      threads = next;
      const active = threads.filter((thread) => thread.status !== "resolved");
      list.textContent = `コメント一覧 (${active.length})`;
      review.placePins();
      if (list.ariaPressed === "true") {
        showList(panel, threads, review.open, review.refresh);
      } else if (draft) {
        renderHistory();
      }
    }),
  };

  add.addEventListener("click", () => {
    const picking = stopPicking !== undefined;
    close();
    if (!picking) {
      add.ariaPressed = "true";
      add.textContent = "選択を中止";
      stopPicking = startPicking(root, (target) => review.compose({ target, text: "" }));
    }
  });
  list.textContent = "コメント一覧 (0)";
  list.addEventListener("click", () => {
    const visible = list.ariaPressed === "true";
    close();
    if (!visible) {
      list.ariaPressed = "true";
      showList(panel, threads, review.open, review.refresh);
    }
  });
  globalThis.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && !panel.querySelector("dialog[open]")) {
        close();
      }
    },
    { signal },
  );
  globalThis.addEventListener("resize", review.placePins, { signal });
  globalThis.addEventListener("scroll", review.placePins, { capture: true, signal });
  const saved = loadDraft(storyId);
  if (saved) {
    review.compose(saved);
  } else {
    close();
  }
  review.refresh();
  return () => {
    controller.abort();
    stopPicking?.();
    host.remove();
  };
};
