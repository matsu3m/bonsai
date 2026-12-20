import type { Story, Thread } from "../protocol.ts";
import { removeThreads, sendComment } from "./threads.ts";
import type { Draft } from "./draft.ts";
import { saveDraft } from "./draft.ts";

const status = { in_progress: "対応中", open: "未対応", resolved: "対応済み" };

const author = { agent: "エージェント", user: "自分" };

const transcript = (threads: readonly Thread[]) =>
  threads
    .map((thread) =>
      [
        `## ${thread.storyId} · ${status[thread.status]}`,
        thread.target.label,
        thread.target.components.join(" / ") || undefined,
        thread.target.path,
        thread.target.selectedText,
        ...thread.messages.map((message) => `${author[message.author]}: ${message.text}`),
      ]
        .filter((line) => line !== undefined)
        .join("\n"),
    )
    .join("\n\n");

export const button = (label: string, act: () => void) => {
  const node = document.createElement("button");
  node.type = "button";
  node.textContent = label;
  node.addEventListener("click", act);
  return node;
};

export const historyOf = (thread?: Thread) => {
  const history = document.createElement("div");
  if (thread) {
    const state = document.createElement("small");
    state.textContent = status[thread.status];
    history.append(state);
    for (const message of thread.messages) {
      const line = document.createElement("article");
      const name = document.createElement("small");
      name.textContent = author[message.author];
      line.append(name, message.text);
      history.append(line);
    }
  }
  return history;
};

const confirmClear = (panel: HTMLElement, items: Thread[], refresh: () => void) => {
  const dialog = document.createElement("dialog");
  const title = document.createElement("p");
  title.textContent = `コメント ${items.length} 件を削除する。この操作は取り消せない。`;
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
  const list = document.createElement("div");
  if (threads.length === 0) {
    list.textContent = "コメントなし";
  }
  for (const thread of threads) {
    const entry = button("", () => open(thread));
    entry.className = "entry";
    const heading = document.createElement("small");
    heading.textContent = `${thread.storyId} · ${status[thread.status]}`;
    const last = document.createElement("span");
    last.textContent = thread.messages.at(-1)?.text ?? "";
    entry.append(heading, thread.target.label, last);
    list.append(entry);
  }
  const actions = document.createElement("footer");
  const copy = button("コピー", () => {
    navigator.clipboard
      .writeText(transcript(threads))
      .then(() => {
        copy.textContent = "コピー済み";
      })
      .catch(() => {
        copy.textContent = "コピー失敗";
      });
  });
  const resolved = threads.filter((thread) => thread.status === "resolved");
  const done = button("対応済みを削除", () => confirmClear(panel, resolved, refresh));
  const all = button("すべて削除", () => confirmClear(panel, threads, refresh));
  all.className = "danger";
  done.disabled = resolved.length === 0;
  all.disabled = threads.length === 0;
  copy.disabled = all.disabled;
  actions.append(copy, done, all);
  panel.replaceChildren(list, actions);
};

export const showEditor = (
  panel: HTMLElement,
  history: HTMLElement,
  story: Story,
  value: Draft,
  close: () => void,
  sent: () => void,
) => {
  const { target, threadId } = value;
  const label = document.createElement("strong");
  label.textContent = target.label;
  const input = document.createElement("textarea");
  input.ariaLabel = "コメント";
  input.value = value.text;
  input.placeholder = threadId === undefined ? "コメントを入力" : "返信を入力";
  const send = button("送信", () => {
    send.disabled = true;
    input.readOnly = true;
    sendComment(story, value)
      .then(sent)
      .catch(() => {
        input.readOnly = false;
        send.disabled = false;
        label.textContent = "送信に失敗した。";
      });
  });
  send.className = "primary";
  send.disabled = value.text.trim() === "";
  input.addEventListener("input", () => {
    value.text = input.value;
    send.disabled = value.text.trim() === "";
    saveDraft(story.storyId, value);
  });
  input.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && !event.isComposing) {
      send.click();
    }
  });
  const footer = document.createElement("footer");
  footer.append(button("キャンセル", close), send);
  panel.append(label, history, input, footer);
  input.focus();
};
