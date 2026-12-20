import type { Message, Status, Story, Target, Thread } from "./protocol.ts";
import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { hash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { homedir } from "node:os";
import { isThread } from "./protocol.ts";
import { join } from "node:path";

export const reviewDirectory = (configDir: string) =>
  join(homedir(), ".bonsai", "storybook-review", hash("sha256", realpathSync(configDir)));

export type Post =
  | (Story & { target: Target; text: string })
  | { id: string; author: "user"; text: string }
  | { id: string; author: "agent"; status: Status; text?: string };

const decode = ({ thread }: Record<string, unknown>): Thread => {
  const value: unknown = typeof thread === "string" ? JSON.parse(thread) : undefined;
  if (!isThread(value)) {
    throw new Error("Invalid review thread");
  }
  return value;
};

const post = (db: DatabaseSync, entry: Post): boolean => {
  const createdAt = new Date().toISOString();
  if ("storyId" in entry) {
    const thread: Thread = {
      createdAt,
      file: entry.file,
      id: randomUUID(),
      messages: [{ author: "user", createdAt, text: entry.text }],
      status: "open",
      storyId: entry.storyId,
      target: entry.target,
    };
    db.prepare("INSERT INTO threads (id, thread) VALUES (?, ?)").run(thread.id, JSON.stringify(thread));
    return true;
  }

  const status = entry.author === "user" ? "open" : entry.status;
  if (entry.text === undefined) {
    return (
      db.prepare("UPDATE threads SET thread = json_set(thread, '$.status', ?) WHERE id = ?").run(status, entry.id)
        .changes === 1
    );
  }

  const message: Message = { author: entry.author, createdAt, text: entry.text };
  return (
    db
      .prepare("UPDATE threads SET thread = json_set(thread, '$.status', ?, '$.messages[#]', json(?)) WHERE id = ?")
      .run(status, JSON.stringify(message), entry.id).changes === 1
  );
};

export const inbox = (directory: string) => {
  const path = join(directory, "review.sqlite");
  const write = (operation: (db: DatabaseSync) => boolean) => {
    mkdirSync(directory, { mode: 0o700, recursive: true });
    using db = new DatabaseSync(path);
    db.exec(
      "PRAGMA busy_timeout = 1000; CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, thread TEXT NOT NULL)",
    );
    return operation(db);
  };

  return {
    list: () => {
      if (!existsSync(path)) {
        return [];
      }
      using db = new DatabaseSync(path, { readOnly: true });
      db.exec("PRAGMA busy_timeout = 1000");
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'threads'").get() === undefined) {
        return [];
      }
      return db
        .prepare("SELECT thread FROM threads ORDER BY rowid")
        .all()
        .map((row) => decode(row));
    },
    post: (entry: Post) => write((db) => post(db, entry)),
    remove: (id: string) => write((db) => db.prepare("DELETE FROM threads WHERE id = ?").run(id).changes === 1),
  };
};
