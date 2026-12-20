import { addons, useEffect } from "storybook/preview-api";
import type { DecoratorFunction } from "storybook/internal/types";
import { SELECT_STORY } from "storybook/internal/core-events";
import { mountReview } from "./browser/review.ts";

const selectStory = (storyId: string) => {
  addons.getChannel().emit(SELECT_STORY, { storyId });
};

export const decorators: DecoratorFunction[] = [
  (story, { id, parameters, viewMode }): unknown => {
    const file = typeof parameters.fileName === "string" ? parameters.fileName : undefined;
    useEffect(
      () => (viewMode === "story" ? mountReview({ file, storyId: id }, selectStory) : undefined),
      [file, id, viewMode],
    );
    return story();
  },
];
