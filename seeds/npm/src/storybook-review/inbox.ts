import type { Message, Status, Story, Target, Thread } from "./protocol.ts";
import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { hash, randomUUID } from "node:crypto";
import { isRevision, isThread } from "./protocol.ts";
import { DatabaseSync } from "node:sqlite";
import { homedir } from "node:os";
import { join } from "node:path";

export const reviewDirectory = (configDir: string) =>
  join(homedir(), ".bonsai", "storybook-review", hash("sha256", realpathSync(configDir)));

export type Post =
  | (Story & { target: Target; text: string })
  | { id: string; author: "user"; text: string }
  | { id: string; author: "agent"; revision: number; status: Status; text?: string };

const currentRevision = "coalesce(json_extract(thread, '$.revision'), 0)";

const decode = ({ thread }: Record<string, unknown>): Thread => {
  const value: unknown = typeof thread === "string" ? JSON.parse(thread) : undefined;
  if (!isThread(value)) {
    throw new Error("Invalid review thread");
  }
  return value;
};

const post = (db: DatabaseSync, entry: Post): number | undefined => {
  const createdAt = new Date().toISOString();
  if ("storyId" in entry) {
    const thread: Thread = {
      createdAt,
      file: entry.file,
      id: randomUUID(),
      messages: [{ author: "user", createdAt, text: entry.text }],
      revision: 1,
      status: "open",
      storyId: entry.storyId,
      target: entry.target,
    };
    db.prepare("INSERT INTO threads (id, thread) VALUES (?, ?)").run(thread.id, JSON.stringify(thread));
    return thread.revision;
  }

  const status = entry.author === "user" ? "open" : entry.status;
  const expected = entry.author === "user" ? null : entry.revision;
  const message: Message | undefined =
    entry.text === undefined ? undefined : { author: entry.author, createdAt, text: entry.text };
  const append = message ? ", '$.messages[#]', json(?)" : "";
  const revision = db
    .prepare(
      `UPDATE threads SET thread = json_set(thread, '$.status', ?, '$.revision', ${currentRevision} + 1${append})
       WHERE id = ? AND (? IS NULL OR ${currentRevision} = ?)
       RETURNING json_extract(thread, '$.revision') AS revision`,
    )
    .get(status, ...(message ? [JSON.stringify(message)] : []), entry.id, expected, expected)?.revision;
  return isRevision(revision) ? revision : undefined;
};

export const inbox = (directory: string) => {
  const path = join(directory, "review.sqlite");
  const write = <T>(operation: (db: DatabaseSync) => T) => {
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
        .prepare("SELECT json_insert(thread, '$.revision', 0) AS thread FROM threads ORDER BY rowid")
        .all()
        .map((row) => decode(row));
    },
    post: (entry: Post) => write((db) => post(db, entry)),
    remove: ({ id, status, revision }: Pick<Thread, "id" | "status" | "revision">) =>
      write(
        (db) =>
          db
            .prepare(
              `DELETE FROM threads WHERE id = ? AND json_extract(thread, '$.status') = ? AND ${currentRevision} = ?`,
            )
            .run(id, status, revision).changes === 1,
      ),
  };
};
