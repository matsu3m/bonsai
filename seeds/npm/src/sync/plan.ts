import { dirname, join } from "node:path";
import { isTable, mergeSettings } from "./settings.ts";
import { lstatSync, readFileSync } from "node:fs";
import { parse } from "smol-toml";

const templates = {
  editorconfig: [[".editorconfig", ".editorconfig"]],
  mise: [["mise.toml", "mise.toml"]],
  pnpm: [["pnpm-workspace.yaml", "pnpm.yaml"]],
  rust: [
    ["Cargo.toml", "rust/lints.toml"],
    [".cargo/config.toml", "rust/cargo.toml"],
    ["clippy.toml", "rust/clippy.toml"],
  ],
} as const;

type Target = keyof typeof templates;

const isTarget = (key: unknown): key is Target => typeof key === "string" && Object.hasOwn(templates, key);

export const read = (path: string) => {
  const parent = lstatSync(dirname(path), { throwIfNoEntry: false });
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (parent?.isSymbolicLink() === true || (stat !== undefined && (!stat.isFile() || stat.nlink > 1))) {
    throw new Error(`Refusing to edit a linked or special file: ${path}`);
  }
  return stat === undefined ? "" : readFileSync(path, "utf8");
};

export const plan = (root: string, config: unknown) => {
  if (!isTable(config) || Object.keys(config).some((key) => key !== "targets" && key !== "keep")) {
    throw new Error("Expected an object with targets and optional keep");
  }
  const { targets, keep = [] } = config;
  if (!Array.isArray(targets) || !targets.every((target) => isTarget(target)) || targets.length === 0 || new Set(targets).size !== targets.length) {
    throw new Error("Choose unique targets from editorconfig, mise, pnpm, rust");
  }
  if (!Array.isArray(keep) || !keep.every((item): item is string => typeof item === "string")) {
    throw new Error("Expected a list of setting names in keep");
  }
  const remaining = new Set(keep);
  const changes: { file: string; content: string }[] = [];
  for (const target of targets) {
    for (const [file, name] of templates[target]) {
      const source = read(join(root, file));
      const template = readFileSync(new URL(`../../configs/${name}`, import.meta.url), "utf8");
      if (file === "Cargo.toml" && !isTable(parse(source).workspace)) {
        throw new Error("Run from an existing Cargo workspace root");
      }
      if (file === ".editorconfig" && source !== "" && source !== template && !source.startsWith("# Managed by Bonsai\n")) {
        throw new Error("Review the existing .editorconfig before enabling this target");
      }
      const content = file === ".editorconfig" ? template : mergeSettings(source, template, remaining, file.endsWith(".yaml") ? "yaml" : "toml");
      if (content !== source) {
        changes.push({ content, file });
      }
    }
  }
  if (remaining.size > 0) {
    throw new Error(`Unknown or inactive settings: ${[...remaining].join(", ")}`);
  }
  return changes;
};
