import { isId, isRecord, isTarget } from "../protocol.ts";
import type { Target } from "../protocol.ts";

export type Draft = { editId?: string; target: Target; text: string; threadId?: string };

const draftKey = (story: string) => `bonsai:review:${story}`;
const replyKey = (story: string) => `bonsai:review:reply:${story}`;

const isDraft = (value: unknown): value is Draft =>
  isRecord(value) &&
  (value.editId === undefined || isId(value.editId)) &&
  isTarget(value.target) &&
  typeof value.text === "string" &&
  (value.threadId === undefined || isId(value.threadId));

const drafts = (story: string): Draft[] => {
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(draftKey(story)) ?? "null");
    return (Array.isArray(data) ? data : [data]).filter((item) => isDraft(item));
  } catch {
    return [];
  }
};

const store = (key: string, value?: string) => {
  try {
    if (value === undefined) {
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, value);
    }
  } catch {
    // ストレージの利用を制限したブラウザーでも投稿は可能とする。
  }
};

export const loadDraft = (story: string, threadId?: string) =>
  drafts(story).find((draft) => threadId === undefined || draft.threadId === threadId);

export const sameDraft = (a: Draft, b: Draft) =>
  a.threadId === b.threadId &&
  a.editId === b.editId &&
  (a.editId !== undefined || (a.text === b.text && a.target.path === b.target.path));

export const saveDraft = (story: string, draft: Draft) => {
  draft.editId = crypto.randomUUID();
  const others = drafts(story).filter((item) => item.threadId !== draft.threadId);
  store(draftKey(story), JSON.stringify([draft, ...others]));
  return draft.editId;
};

export const discardDraft = (story: string, draft: Draft) => {
  const remaining = drafts(story).filter((item) => !sameDraft(item, draft));
  store(draftKey(story), remaining.length > 0 ? JSON.stringify(remaining) : undefined);
};

export const queueReply = (story: string, id: string) => store(replyKey(story), id);

export const takeReply = (story: string) => {
  try {
    const key = replyKey(story);
    const id = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    return isId(id) ? id : undefined;
  } catch {
    return undefined;
  }
};
