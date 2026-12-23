import { expect, onTestFinished, test, vi } from "vitest";
import { startPicking } from "./target.ts";

class ElementStub {
  id = "save";
  localName = "button";
  textContent = "Save";
  dataset = {};
  attachShadow = vi.fn<() => object>(() => ({ host: this }));
  getAttribute = vi.fn<() => null>(() => null);
  getBoundingClientRect = vi.fn<() => object>(() => ({ height: 20, width: 40, x: 0, y: 0 }));
}

const presses = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"];

const setup = () => {
  const page = new EventTarget();
  vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
  vi.stubGlobal("CSS", { escape: (value: string) => value });
  vi.stubGlobal("document", { createElement: () => new ElementStub() });
  vi.stubGlobal("getSelection", () => undefined);
  for (const name of ["Element", "HTMLElement", "SVGElement"]) {
    vi.stubGlobal(name, ElementStub);
  }
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const highlight = document.createElement("div");
  const pick = vi.fn<Parameters<typeof startPicking>[2]>();
  const stop = startPicking(highlight.attachShadow({ mode: "open" }), highlight, pick);
  const received: string[] = [];
  for (const name of presses) {
    page.addEventListener(name, () => received.push(name));
  }
  const press = () => {
    for (const name of presses) {
      page.dispatchEvent(Object.defineProperty(new Event(name), "target", { value: new ElementStub() }));
    }
  };
  return { pick, press, received, stop };
};

test("picking hides the whole press from the page and selects the element once", () => {
  const { pick, press, received, stop } = setup();
  press();
  expect(received).toStrictEqual([]);
  expect(pick).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ label: "button Save", path: "#save" }));
  stop();
  press();
  expect(received).toStrictEqual(presses);
  expect(pick).toHaveBeenCalledOnce();
});
