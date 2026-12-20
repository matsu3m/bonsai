import type { Thread } from "../protocol.ts";

export const status = { in_progress: "対応中", open: "未対応", resolved: "対応済み" };

export const author = { agent: "エージェント", user: "自分" };

export const transcript = (threads: readonly Thread[]) =>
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
