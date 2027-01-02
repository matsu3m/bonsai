#!/usr/bin/env node
import { dirname, join } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { plan, read } from "../sync/plan.ts";

const main = async () => {
  const [command, ...targets] = process.argv.slice(2);
  if (command === "ja-style") {
    const { jaStyle } = await import("../ja-style/cli.ts");
    return jaStyle(targets);
  }
  if (command === "proofread") {
    const { proofread } = await import("../proofread/cli.ts");
    return proofread(targets);
  }
  if (command === "storybook-review") {
    const { review } = await import("../storybook-review/cli.ts");
    return review(targets);
  }
  if (command === "yomiyasu") {
    const { yomiyasu } = await import("../yomiyasu/cli.ts");
    return yomiyasu(targets);
  }
  if (command === "init") {
    const config = { targets: targets.length === 0 ? ["editorconfig"] : targets };
    plan(process.cwd(), config);
    writeFileSync("bonsai.json", `${JSON.stringify(config, undefined, 2)  }\n`, { flag: "wx" });
    process.stdout.write("Created bonsai.json. Review targets, then run bonsai sync.\n");
    return 0;
  }
  if ((command !== "check" && command !== "sync") || targets.length > 0) {
    console.error("Usage: bonsai init [editorconfig mise pnpm rust] | check | sync | ja-style | proofread | storybook-review | yomiyasu");
    return 2;
  }
  const source = read("bonsai.json");
  if (source === "") {
    throw new Error("Missing or empty bonsai.json. Run bonsai init first.");
  }
  const config: unknown = JSON.parse(source);
  const changes = plan(process.cwd(), config);
  for (const { content, file } of changes) {
    process.stdout.write(`${file}\n`);
    if (command === "sync") {
      const path = join(process.cwd(), file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
  }
  return command === "check" && changes.length > 0 ? 1 : 0;
};

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
}
