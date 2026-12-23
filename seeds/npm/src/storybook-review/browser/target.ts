import type { Target } from "../protocol.ts";

const selector = (element: Element) => {
  const steps: string[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.id !== "" && !/^(?:react-aria|_r_|:)/u.test(node.id)) {
      steps.unshift(`#${CSS.escape(node.id)}`);
      break;
    }
    let index = 1;
    for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
      if (sibling.localName === node.localName) {
        index += 1;
      }
    }
    steps.unshift(`${CSS.escape(node.localName)}:nth-of-type(${String(index)})`);
  }
  return steps.join(" > ");
};

const describe = (element: Element): Target => {
  const components: string[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    const label = node instanceof HTMLElement || node instanceof SVGElement ? node.dataset.component : undefined;
    const name = label?.trim() ?? (node.localName.includes("-") ? node.localName : "");
    if (name !== "") {
      components.push(name);
    }
  }
  const selection = globalThis.getSelection();
  const selectedText = selection?.containsNode(element, true) === true ? selection.toString().trim() : "";
  const name = element.getAttribute("aria-label") ?? element.textContent;
  const { height, width, x, y } = element.getBoundingClientRect();
  return {
    box: { height, width, x: x + globalThis.scrollX, y: y + globalThis.scrollY },
    components,
    label: `${element.localName} ${name.replaceAll(/\s+/gu, " ").trim().slice(0, 64)}`.trim(),
    path: selector(element),
    ...(selectedText === "" ? {} : { selectedText }),
  };
};

export const locate = ({ box, path }: Target) => {
  try {
    const element = document.querySelector(path);
    if (element) {
      return element.getBoundingClientRect();
    }
  } catch {
    // ブラウザーが解釈できないセレクターの場合も、投稿時の位置にピンを表示する。
  }
  return new DOMRect(box.x - globalThis.scrollX, box.y - globalThis.scrollY, box.width, box.height);
};

const storyElement = (root: ShadowRoot, { target }: MouseEvent) =>
  target instanceof Element && target !== root.host && target !== document.documentElement ? target : undefined;

export const listenForContextMenu = (root: ShadowRoot, signal: AbortSignal, pick: (target: Target) => boolean) => {
  globalThis.addEventListener(
    "contextmenu",
    (event) => {
      const element = storyElement(root, event);
      if (element && !event.shiftKey && !event.defaultPrevented && pick(describe(element))) {
        event.preventDefault();
      }
    },
    { signal },
  );
};

export const placeHighlight = (highlight: HTMLElement, rect?: DOMRect) => {
  highlight.hidden = !rect;
  if (rect) {
    Object.assign(highlight.style, {
      height: `${rect.height}px`,
      left: `${rect.x}px`,
      top: `${rect.y}px`,
      width: `${rect.width}px`,
    });
  }
};

export const startPicking = (root: ShadowRoot, highlight: HTMLElement, pick: (target: Target) => void) => {
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  globalThis.addEventListener(
    "pointermove",
    (event) => {
      placeHighlight(highlight, storyElement(root, event)?.getBoundingClientRect());
    },
    options,
  );
  // クリックの成立前に開くメニューや選択欄が、入力欄のフォーカスを奪うことを防ぐため、押下と解放も止める。
  for (const name of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"] as const) {
    globalThis.addEventListener(
      name,
      (event) => {
        const element = storyElement(root, event);
        if (!element) {
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        if (name === "click") {
          pick(describe(element));
        }
      },
      options,
    );
  }
  return () => controller.abort();
};
