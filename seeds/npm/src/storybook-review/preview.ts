import { SELECT_STORY, STORY_CHANGED, STORY_MISSING, STORY_RENDERED } from "storybook/internal/core-events";
import { addons, useEffect } from "storybook/preview-api";
import type { DecoratorFunction } from "storybook/internal/types";
import type { Story } from "./protocol.ts";
import { mountReview } from "./browser/review.ts";

let active: { story: Story; dispose: () => void } | undefined;

const showReview = (story: Story) => {
  if (active?.story.storyId === story.storyId && active.story.file === story.file) {
    return;
  }
  active?.dispose();
  const channel = addons.getChannel();
  const review = mountReview(story, (storyId) => channel.emit(SELECT_STORY, { storyId }));
  const dispose = () => {
    channel.off(STORY_CHANGED, dispose);
    channel.off(STORY_MISSING, dispose);
    channel.off(STORY_RENDERED, review.placePins);
    review.dispose();
    active = undefined;
  };
  active = { dispose, story };
  channel.on(STORY_CHANGED, dispose);
  channel.on(STORY_MISSING, dispose);
  channel.on(STORY_RENDERED, review.placePins);
};

export const decorators: DecoratorFunction[] = [
  (story, { id, parameters, viewMode }): unknown => {
    const file = typeof parameters.fileName === "string" ? parameters.fileName : undefined;
    useEffect(() => {
      if (viewMode === "story") {
        showReview({ file, storyId: id });
      } else {
        active?.dispose();
      }
    }, [file, id, viewMode]);
    return story();
  },
];
