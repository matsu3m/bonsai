export type Kind = "comment" | "markdown";

export type Profile = {
  matches: (path: string) => boolean;
  hint: RegExp | undefined;
  template: string;
  classes: { judged: string; skipped: string };
};

const MARKDOWN = /\.(?:md|markdown|mdx)$/iu;
// コメントの記法は言語ごとに違うため、候補を広く拾う。取りこぼしより、余分に渡すほうを選ぶ。
const COMMENT_HINT =
  /(?:^|\s)(?:\/\/|\/\*|\*\/?(?:\s|$)|#|--(?:\s|$)|<!--|;;?(?:\s|$))|"""|'''|[぀-ヿ㐀-鿿]/u;

export const KINDS: Kind[] = ["comment", "markdown"];

export const PROFILES: Record<Kind, Profile> = {
  comment: {
    classes: { judged: "comment", skipped: "code" },
    hint: COMMENT_HINT,
    matches: (path) => !MARKDOWN.test(path),
    template: "reviewer-comment.md",
  },
  markdown: {
    classes: { judged: "text", skipped: "other" },
    hint: undefined,
    matches: (path) => MARKDOWN.test(path),
    template: "reviewer-markdown.md",
  },
};
