export const endpoint = "/__bonsai/review";

export type Target = {
  readonly box: { readonly height: number; readonly width: number; readonly x: number; readonly y: number };
  readonly components: readonly string[];
  readonly label: string;
  readonly path: string;
  readonly selectedText?: string;
};

export type Status = "open" | "in_progress" | "resolved";

export type Message = {
  readonly author: "user" | "agent";
  readonly createdAt: string;
  readonly text: string;
};

export type Story = { readonly file?: string; readonly storyId: string };

export type Thread = Story & {
  readonly createdAt: string;
  readonly id: string;
  readonly messages: readonly Message[];
  readonly revision: number;
  readonly status: Status;
  readonly target: Target;
};

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

export const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u.test(value);

export const isStatus = (value: unknown): value is Status =>
  value === "open" || value === "in_progress" || value === "resolved";

export const isRevision = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export const parseRevision = (value: string | undefined) => {
  const revision = Number(value);
  return isRevision(revision) && String(revision) === value ? revision : undefined;
};

export const isTarget = (value: unknown): value is Target => {
  if (!isRecord(value)) {
    return false;
  }
  const { box, components, label, path, selectedText } = value;
  return (
    isText(label) &&
    isText(path) &&
    (selectedText === undefined || typeof selectedText === "string") &&
    Array.isArray(components) &&
    components.every((name) => isText(name)) &&
    isRecord(box) &&
    [box.x, box.y, box.width, box.height].every((n) => Number.isFinite(n))
  );
};

const isMessage = (value: unknown): value is Message =>
  isRecord(value) &&
  (value.author === "user" || value.author === "agent") &&
  isText(value.createdAt) &&
  isText(value.text);

export const isThread = (value: unknown): value is Thread =>
  isRecord(value) &&
  (value.file === undefined || isText(value.file)) &&
  isId(value.id) &&
  isText(value.storyId) &&
  isTarget(value.target) &&
  isText(value.createdAt) &&
  isRevision(value.revision) &&
  isStatus(value.status) &&
  Array.isArray(value.messages) &&
  value.messages.length > 0 &&
  value.messages.every((message) => isMessage(message));
