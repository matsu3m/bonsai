import { HooksContext, addons, composeStory } from "storybook/preview-api";
import { STORY_CHANGED, STORY_MISSING, STORY_RENDERED } from "storybook/internal/core-events";
import { assert, expect, test, vi } from "vitest";
import { decorators } from "./preview.ts";
import { mountReview } from "./browser/review.ts";

vi.mock(import("./browser/review.ts"), () => ({ mountReview: vi.fn<typeof mountReview>() }));

test("replacing the story render preserves the editor until the preview changes or disappears", () => {
  const channel = addons.getChannel();
  const dispose = vi.fn<() => void>();
  const placePins = vi.fn<() => void>();
  vi.mocked(mountReview).mockReturnValue({ dispose, placePins });
  const render = (name: string) => {
    const story = composeStory(
      { render: (_args, context) => context.hooks },
      { title: "Card" },
      { decorators },
      {},
      name,
    );
    const hooks: unknown = story();
    channel.emit(STORY_RENDERED, story.id);
    assert.instanceOf(hooks, HooksContext);
    hooks.clean();
  };
  render("Simple");
  render("Simple");
  expect(mountReview).toHaveBeenCalledOnce();
  expect(dispose).not.toHaveBeenCalled();
  expect(placePins).toHaveBeenCalledWith("card--simple");

  channel.emit(STORY_CHANGED, "card--other");
  expect(dispose).toHaveBeenCalledOnce();
  render("Other");
  expect(mountReview).toHaveBeenCalledTimes(2);
  channel.emit(STORY_MISSING);
  expect(dispose).toHaveBeenCalledTimes(2);
});
