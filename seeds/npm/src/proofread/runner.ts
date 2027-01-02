import { field, schema } from "./review.ts";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

type Reviewer = "claude" | "codex";

const commandArgs = (reviewer: Reviewer, cwd: string) => {
  if (reviewer === "claude") {
    return [
      "-p",
      "--model",
      "fable",
      "--tools",
      "",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--setting-sources",
      "",
      "--no-session-persistence",
      "--output-format",
      "json",
      "--json-schema",
      schema,
    ];
  }
  const path = join(cwd, "schema.json");
  writeFileSync(path, schema);
  return [
    "exec",
    "--sandbox",
    "read-only",
    "--disable",
    "shell_tool",
    "--ignore-user-config",
    "--ephemeral",
    "--skip-git-repo-check",
    "--output-schema",
    path,
    "-",
  ];
};

export const runReviewer = (reviewer: Reviewer, input: string): unknown => {
  const cwd = mkdtempSync(join(tmpdir(), "bonsai-proofread-"));
  try {
    const result = spawnSync(reviewer, commandArgs(reviewer, cwd), {
      cwd,
      encoding: "utf8",
      env: Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
      ),
      input,
      killSignal: "SIGKILL",
      timeout: 120_000,
    });
    if (result.error) {
      throw result.error;
    }
    if (result.status !== 0) {
      throw new Error(`${reviewer} failed. Check login, network and sandbox permissions.`);
    }
    let response: unknown;
    try {
      response = JSON.parse(result.stdout);
    } catch {
      throw new Error(`Invalid JSON from ${reviewer}`);
    }
    if (reviewer === "codex") {
      return response;
    }
    if (field(response, "is_error") !== false) {
      throw new Error("Claude failed to complete the review");
    }
    return field(response, "structured_output");
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
};
