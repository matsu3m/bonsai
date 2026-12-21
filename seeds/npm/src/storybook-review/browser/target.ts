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

export const startPicking = (root: ShadowRoot, pick: (target: Target) => void) => {
  const highlight = document.createElement("div");
  highlight.className = "highlight";
  root.append(highlight);
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  globalThis.addEventListener(
    "pointermove",
    (event) => {
      const element = storyElement(root, event);
      highlight.hidden = !element;
      if (element) {
        const { height, width, x, y } = element.getBoundingClientRect();
        Object.assign(highlight.style, {
          height: `${height}px`,
          left: `${x}px`,
          top: `${y}px`,
          width: `${width}px`,
        });
      }
    },
    options,
  );
  globalThis.addEventListener(
    "click",
    (event) => {
      const element = storyElement(root, event);
      if (element) {
        event.preventDefault();
        event.stopImmediatePropagation();
        pick(describe(element));
      }
    },
    options,
  );
  return () => {
    controller.abort();
    highlight.remove();
  };
};
