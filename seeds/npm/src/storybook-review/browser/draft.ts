import { isId, isRecord, isTarget } from "../protocol.ts";
import type { Target } from "../protocol.ts";

export type Draft = { target: Target; text: string; threadId?: string };

const draftKey = (story: string) => `bonsai:review:${story}`;

export const loadDraft = (story: string): Draft | undefined => {
  try {
    const draft: unknown = JSON.parse(sessionStorage.getItem(draftKey(story)) ?? "null");
    if (
      isRecord(draft) &&
      isTarget(draft.target) &&
      typeof draft.text === "string" &&
      (draft.threadId === undefined || isId(draft.threadId))
    ) {
      return { target: draft.target, text: draft.text, threadId: draft.threadId };
    }
  } catch {
    return undefined;
  }
  return undefined;
};

export const saveDraft = (story: string, draft?: Draft) => {
  try {
    if (draft) {
      sessionStorage.setItem(draftKey(story), JSON.stringify(draft));
    } else {
      sessionStorage.removeItem(draftKey(story));
    }
  } catch {
    // ストレージの利用を制限したブラウザーでも投稿は可能とする。
  }
};
