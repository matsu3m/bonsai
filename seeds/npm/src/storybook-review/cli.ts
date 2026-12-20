import { inbox, reviewDirectory } from "./inbox.ts";
import { isId, isStatus, isText } from "./protocol.ts";
import { parseArgs } from "node:util";
import { setInterval } from "node:timers/promises";

const usage =
  "Usage: bonsai storybook-review [--config-dir .storybook] (list | wait | respond <id> <open|in_progress|resolved> [text])";

export const review = async (args: string[]) => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    args,
    options: { "config-dir": { default: ".storybook", type: "string" } },
  });
  const [command, id, status, text] = positionals;
  const directory = values["config-dir"];
  if (
    command === "respond" &&
    isId(id) &&
    isStatus(status) &&
    (text === undefined || isText(text)) &&
    positionals.length <= 4
  ) {
    const store = inbox(reviewDirectory(directory));
    if (!store.post({ author: "agent", id, status, text })) {
      throw new Error(`Unknown review thread: ${id}`);
    }
    return 0;
  }
  if ((command !== "list" && command !== "wait") || positionals.length !== 1) {
    throw new Error(usage);
  }
  const store = inbox(reviewDirectory(directory));
  if (command === "list") {
    process.stdout.write(`${JSON.stringify(store.list())}\n`);
    return 0;
  }
  for await (const source of setInterval(1000, store)) {
    const pending = source
      .list()
      .filter((thread) => thread.status === "open" && thread.messages.at(-1)?.author === "user");
    if (pending.length > 0) {
      process.stdout.write(`${JSON.stringify(pending)}\n`);
      break;
    }
  }
  return 0;
};
