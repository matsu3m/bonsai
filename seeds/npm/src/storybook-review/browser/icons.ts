const paths = {
  add: "M12 4v16M4 12h16",
  check: "m4 12 5 5L20 6",
  clear: "M3 6h18M9 6V3h6v3M5 6l1 13a2 2 0 0 0 2 2h4M19 6l-.4 5M10 10v6m4-6v3m0 5 2.5 2.5L22 15",
  close: "M6 6l12 12M18 6 6 18",
  copy: "M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM4 16a2 2 0 0 1-1-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2",
  error: "M12 8v5m0 3v.2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z",
  list: "M7 4h10a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-6l-6 3v-3.5A4 4 0 0 1 3 14V8a4 4 0 0 1 4-4ZM8 9h8m-8 4h5",
  send: "M21 3 3 10l7 3 3 8 8-18ZM10 13 21 3",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7",
};

export const setIcon = (button: HTMLButtonElement, name: keyof typeof paths, label: string) => {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(namespace, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  button.ariaLabel = label;
  button.replaceChildren(svg);
};

export const iconButton = (name: keyof typeof paths, label: string, act?: () => void) => {
  const button = document.createElement("button");
  button.type = "button";
  setIcon(button, name, label);
  if (act) {
    button.addEventListener("click", act);
  }
  return button;
};
