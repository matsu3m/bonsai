import { expect, onTestFinished, test, vi } from "vitest";
import { inbox, reviewDirectory } from "./inbox.ts";
import { join, resolve } from "node:path";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";

test("a local agent can read and respond without a server and wait for the next user message", () => {
  const home = mkdtempSync(join(tmpdir(), "review-home-"));
  vi.stubEnv("HOME", home);
  onTestFinished(() => {
    vi.unstubAllEnvs();
    rmSync(home, { force: true, recursive: true });
  });
  const config = join(home, ".storybook");
  mkdirSync(config);
  const store = inbox(reviewDirectory(config));
  const run = (...args: string[]) =>
    execFileSync(process.execPath, [resolve("src/cli/index.ts"), "storybook-review", ...args], {
      cwd: home,
      encoding: "utf8",
      env: { ...process.env, HOME: home },
      timeout: 4000,
    });
  const draft = {
    file: "./src/Card.stories.ts",
    storyId: "card--simple",
    target: { box: { height: 20, width: 30, x: 10, y: 0 }, components: [], label: "Title", path: "h1" },
    text: "New title",
  };
  store.post(draft);
  const [first] = store.list();
  assert.ok(first);
  run("respond", first.id, "open", "What title?");
  store.post({ ...draft, text: "Center it" });
  const waiting: unknown = JSON.parse(run("wait"));
  expect(waiting).toMatchObject([{ file: draft.file, messages: [{ text: "Center it" }] }]);
  run("respond", first.id, "resolved", "Done");
  const all: unknown = JSON.parse(run("list"));
  expect(all).toMatchObject([
    { messages: [{ text: draft.text }, { text: "What title?" }, { text: "Done" }], status: "resolved" },
    { status: "open" },
  ]);
  mkdirSync(join(home, "other"));
  expect(run("list", "--config-dir", "other")).toBe("[]\n");
});
