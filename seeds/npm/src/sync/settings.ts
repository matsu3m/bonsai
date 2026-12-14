import { isDeepStrictEqual } from "node:util";
import { parse as toml } from "smol-toml";
import { parse as yaml } from "yaml";

type Table = Record<string, unknown>;

export const isTable = (value: unknown): value is Table =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const parse = (source: string, format: "toml" | "yaml"): Table => {
  const value: unknown = format === "toml" ? toml(source) : yaml(source) ?? {};
  if (!isTable(value)) {
    throw new Error("Expected a settings table");
  }
  return value;
};

const tableAt = (root: Table, path: string): Table => {
  let current = root;
  for (const key of path.split(".").filter(Boolean)) {
    if (!Object.hasOwn(current, key)) {
      current[key] = Object.create(null);
    }
    const child = current[key];
    if (!isTable(child)) {
      throw new Error(`Expected a table at ${path}`);
    }
    current = child;
  }
  return current;
};

const update = (lines: string[], section: string, key: string, assignment: string, separator: string) => {
  const header = `[${section}]`;
  const index = section === "" ? -1 : lines.findIndex((line) => line.split("#")[0]?.trim() === header);
  if (section !== "" && index === -1) {
    if (lines.length > 0 && lines.at(-1) !== "") {
      lines.push("");
    }
    lines.push(header, assignment);
    return;
  }
  let insert = index + 1;
  let indent = "";
  for (let i = insert; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const trimmed = line.trimStart();
    if (trimmed.startsWith("[")) {
      break;
    }
    const at = line.indexOf(separator);
    const nestedYaml = separator === ":" && line !== trimmed;
    if (at !== -1 && !trimmed.startsWith("#") && !nestedYaml) {
      const name = line.slice(0, at).trim();
      indent = line.slice(0, line.length - trimmed.length);
      if (name === key || name === `"${key}"` || name === `'${key}'`) {
        const comment = /\s*#.*$/u.exec(line)?.[0] ?? "";
        const value = assignment.slice(assignment.indexOf(separator) + 1).trimStart();
        const spaces = /^\s*/u.exec(line.slice(at + 1))?.[0] ?? "";
        lines[i] = line.slice(0, at + 1) + spaces + value + comment;
        return;
      }
    }
    if (line.trim() !== "") {
      insert = i + 1;
    }
  }
  lines.splice(insert, 0, indent + assignment);
};

export const mergeSettings = (source: string, template: string, keep: Set<string>, format: "toml" | "yaml") => {
  const expected = parse(source, format);
  const defaults = parse(template, format);
  const separator = format === "toml" ? "=" : ":";
  const lines = source === "" ? [] : source.replace(/\r?\n$/u, "").split(/\r?\n/u);
  let section = "";
  const changed: string[] = [];
  for (const line of template.split("\n")) {
    if (line.startsWith("[")) {
      section = line.slice(1, -1);
    } else if (line !== "" && !line.startsWith("#")) {
      const key = line.split(separator)[0]?.trim();
      if (key === undefined || !line.includes(separator)) {
        throw new Error(`Invalid template line: ${line}`);
      }
      const path = section === "" ? key : `${section}.${key}`;
      if (!keep.delete(path)) {
        const table = tableAt(expected, section);
        const next = tableAt(defaults, section)[key];
        if (!isDeepStrictEqual(table[key], next)) {
          update(lines, section, key, line, separator);
          table[key] = next;
          changed.push(path);
        }
      }
    }
  }
  if (changed.length === 0) {
    return source;
  }
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const result = lines.join(eol) + eol;
  const keys = changed.slice(0, 3).join(", ") + (changed.length > 3 ? ", ..." : "");
  const message = `Cannot preserve unrelated settings. Edit these keys manually: ${keys}`;
  let actual: Table;
  try {
    actual = parse(result, format);
  } catch (error) {
    throw new Error(message, { cause: error });
  }
  if (!isDeepStrictEqual(expected, actual)) {
    throw new Error(message);
  }
  return result;
};
