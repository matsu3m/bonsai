import type { Story, Thread } from "../protocol.ts";
import { author, status, transcript } from "./markdown.ts";
import { discardDraft, saveDraft } from "./draft.ts";
import { iconButton, setIcon } from "./icons.ts";
import { removeThreads, sendComment } from "./threads.ts";
import type { Draft } from "./draft.ts";

export const element = <K extends keyof HTMLElementTagNameMap>(tag: K, ...contents: (Node | string)[]) => {
  const node = document.createElement(tag);
  node.append(...contents);
  return node;
};

export const button = (label: string, act: () => void) => {
  const node = element("button", label);
  node.type = "button";
  node.addEventListener("click", act);
  return node;
};

const confirmClear = (panel: HTMLElement, items: Thread[], refresh: () => void) => {
  const dialog = element("dialog");
  dialog.setAttribute("closedby", "any");
  const title = element("p", `コメント ${items.length} 件を削除する。この操作は取り消せない。`);
  const cancel = button("キャンセル", () => dialog.close());
  const remove = button("削除", () => {
    remove.disabled = true;
    removeThreads(items)
      .then(() => {
        dialog.close();
        refresh();
      })
      .catch(() => {
        remove.disabled = false;
        title.textContent = "一部のコメントを削除できなかった。";
        refresh();
      });
  });
  remove.className = "danger";
  dialog.addEventListener("close", () => dialog.remove());
  dialog.append(title, cancel, remove);
  panel.append(dialog);
  dialog.showModal();
};

export const showList = (
  panel: HTMLElement,
  threads: Thread[],
  open: (thread: Thread) => void,
  refresh: () => void,
) => {
  const list = element("div");
  if (threads.length === 0) {
    list.textContent = "コメントなし";
  }
  for (const thread of threads) {
    const entry = button("", () => open(thread));
    entry.className = "entry";
    const heading = element("small", `${thread.storyId} · ${status[thread.status]}`);
    const last = element("span", thread.messages.at(-1)?.text ?? "");
    entry.append(heading, thread.target.label, last);
    list.append(entry);
  }
  const copy = iconButton("copy", "コピー", () => {
    navigator.clipboard
      .writeText(transcript(threads))
      .then(() => {
        setIcon(copy, "check", "コピー済み");
      })
      .catch(() => {
        setIcon(copy, "error", "コピー失敗");
      });
  });
  const resolved = threads.filter((thread) => thread.status === "resolved");
  const done = iconButton("clear", "対応済みを削除", () => confirmClear(panel, resolved, refresh));
  const all = iconButton("trash", "すべて削除", () => confirmClear(panel, threads, refresh));
  all.className = "danger";
  done.disabled = resolved.length === 0;
  all.disabled = threads.length === 0;
  copy.disabled = all.disabled;
  panel.replaceChildren(list, element("footer", copy, done, all));
};

const pending = new Map<string, { sent: (draft: Draft) => void; failed: () => void }>();

export const showEditor = (
  panel: HTMLElement,
  story: Story,
  value: Draft,
  cancel: () => void,
  sent: (draft: Draft) => void,
) => {
  const { target, threadId } = value;
  const label = element("strong", target.label);
  const history = element("div");
  history.hidden = threadId === undefined;
  const input = element("textarea");
  input.ariaLabel = "コメント";
  input.value = value.text;
  input.placeholder = threadId === undefined ? "コメントを入力" : "返信を入力";
  const send = iconButton("send", "送信");
  const track = (editId: string) => {
    send.disabled = true;
    pending.set(editId, {
      failed: () => {
        if (value.editId === editId) {
          input.readOnly = false;
          send.disabled = false;
          label.textContent = "送信に失敗した。";
        }
      },
      sent,
    });
  };
  send.className = "primary";
  send.disabled = value.text.trim() === "";
  if (value.editId !== undefined && pending.has(value.editId)) {
    track(value.editId);
  }
  send.addEventListener("click", () => {
    const editId = value.editId ?? saveDraft(story.storyId, value);
    if (pending.has(editId)) {
      return;
    }
    track(editId);
    input.readOnly = true;
    const draft = { ...value };
    sendComment(story, draft)
      .then(() => {
        discardDraft(story.storyId, draft);
        pending.get(editId)?.sent(draft);
      })
      .catch(() => pending.get(editId)?.failed())
      .finally(() => pending.delete(editId));
  });
  input.addEventListener("input", () => {
    value.text = input.value;
    send.disabled = value.text.trim() === "";
    saveDraft(story.storyId, value);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.shiftKey || event.altKey) {
      return;
    }
    // 変換を確定する Enter では、keydown より先に変換が終了して isComposing が false になることがある。
    // https://developer.mozilla.org/en-US/docs/Web/API/Element/keydown_event#keydown_events_with_ime
    // oxlint-disable-next-line unicorn/prefer-keyboard-event-key, typescript/no-deprecated
    if (event.isComposing || event.keyCode === 229) {
      return;
    }
    event.preventDefault();
    send.click();
  });
  panel.append(label, history, input, element("footer", iconButton("close", "キャンセル", cancel), send));
  input.focus();
  return (threads: Thread[]) => {
    const thread = threads.find(({ id }) => id === threadId);
    history.replaceChildren();
    if (thread) {
      history.append(element("small", status[thread.status]));
      for (const message of thread.messages) {
        history.append(element("article", element("small", author[message.author]), message.text));
      }
      history.scrollTop = history.scrollHeight;
    }
  };
};
