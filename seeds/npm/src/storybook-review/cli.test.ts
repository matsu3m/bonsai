import { expect, onTestFinished, test, vi } from "vitest";
import { inbox, reviewDirectory } from "./inbox.ts";
import { join, resolve } from "node:path";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";

const setup = () => {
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
      stdio: "pipe",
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
  const respond = (revision: number, status: string, ...text: string[]) =>
    run("respond", first.id, status, "--revision", String(revision), ...text);
  return { draft, first, home, respond, run, store };
};

test("a local agent can read and respond without a server and wait for the next user message", () => {
  const { draft, first, home, respond, run, store } = setup();
  expect(JSON.parse(respond(first.revision, "open", "What title?"))).toStrictEqual({ revision: 2 });
  store.post({ ...draft, text: "Center it" });
  const waiting: unknown = JSON.parse(run("wait"));
  expect(waiting).toMatchObject([{ file: draft.file, messages: [{ text: "Center it" }] }]);
  respond(2, "resolved", "Done");
  const all: unknown = JSON.parse(run("list"));
  expect(all).toMatchObject([
    {
      messages: [{ text: draft.text }, { text: "What title?" }, { text: "Done" }],
      status: "resolved",
    },
    { status: "open" },
  ]);
  mkdirSync(join(home, "other"));
  expect(run("list", "--config-dir", "other")).toBe("[]\n");
});

test("a stale agent cannot resolve a thread after new feedback", () => {
  const { draft, first, respond, run, store } = setup();
  expect(() => run("respond", first.id, "resolved")).toThrow(/--revision/u);
  expect(JSON.parse(respond(first.revision, "in_progress"))).toStrictEqual({ revision: 2 });
  expect(() => respond(first.revision, "in_progress")).toThrow(/list/u);
  store.post({ author: "user", id: first.id, text: "Use Card" });
  expect(() => respond(2, "resolved", "Stale")).toThrow(/list/u);
  expect(JSON.parse(run("wait"))).toMatchObject([
    { id: first.id, messages: [{ text: draft.text }, { text: "Use Card" }], revision: 3, status: "open" },
  ]);
  expect(JSON.parse(respond(3, "resolved", "Done"))).toStrictEqual({ revision: 4 });
});
