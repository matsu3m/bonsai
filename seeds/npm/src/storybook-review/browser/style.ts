export const style = `
:host { all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647;
  color: #1c2a2a; font: 13px/1.5 system-ui, sans-serif; color-scheme: light; }
* { box-sizing: border-box }
button, textarea { font: inherit; color: inherit; border: 0; padding: 7px 10px; border-radius: 8px; background: none }
button { cursor: pointer; font-weight: 600 }
button:hover { background: #e7f3ef }
button:focus-visible, textarea:focus-visible { outline: 2px solid #009573 }
button:disabled { opacity: .45; cursor: default }
button[aria-pressed=true], .primary, .pin { background: #006b54; color: white }
.primary:hover, .pin:hover { background: #004737 }
.danger, [role=alert] { color: #b13526 }
nav, section, dialog, .pin { pointer-events: auto; background-color: white; border: 1px solid #d9e2df;
  box-shadow: 0 4px 24px #12262224; border-radius: 14px }
.tools { position: absolute; inset: 12px; --gap: 8px }
nav, section { position: absolute; max-width: 100%; padding: 5px }
nav { touch-action: none; user-select: none }
nav:active, nav button:active { cursor: grabbing }
nav svg, nav span { pointer-events: none }
nav, footer { display: flex; align-items: center; justify-content: space-between; gap: 4px }
:where(nav, footer) button[aria-label] { position: relative; display: grid; place-items: center; width: 36px; height: 36px; padding: 0 }
button svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8;
  stroke-linecap: round; stroke-linejoin: round }
nav button span:not(:empty) { position: absolute; top: -4px; right: -4px; min-width: 16px; padding: 0 4px;
  color: white; background: #006b54; border-radius: 12px; font: 600 10px/16px system-ui, sans-serif; box-shadow: 0 0 0 2px white }
section { display: flex; flex-direction: column; bottom: calc(var(--offset) + var(--gap));
  left: var(--x); translate: calc(-1 * var(--x)) 0;
  width: 344px; padding: 14px; max-height: calc(100% - var(--offset) - var(--gap));
  overflow: auto; overflow-wrap: anywhere }
.below section { top: calc(var(--offset) + var(--gap)); bottom: auto }
section > div { overflow: auto; min-height: 36px }
section > strong { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; flex-shrink: 0 }
section:empty, output:empty, nav button span:empty { display: none }
output { display: block; padding: 6px; max-width: 200px }
dialog { color: inherit; padding: 16px }
textarea { width: 100%; min-height: 80px; resize: vertical; border: 1px solid #c0d0cb; margin: 12px 0 6px }
article { margin: 8px 0; padding: 8px; white-space: pre-wrap; border-radius: 8px; background: #f2f5f5 }
small { color: #55706b; display: block; margin-bottom: 4px }
.entry { text-align: left; width: 100%; border-bottom: 1px solid #e7eeec; margin-bottom: 4px }
.entry span { font-weight: 400; display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis }
.pin { position: absolute; height: 25px; min-width: 25px; padding: 0 4px; transform: translate(-50%, -50%);
  background: #006b54; border: 2px solid white; border-bottom-left-radius: 3px }
.pin[data-status=resolved] { background: #647473 }
.pin[data-status=in_progress] { background: #a54b05 }
.highlight { position: absolute; outline: 2px solid #00896a; background: #0b96; opacity: .55 }
@media (max-height: 360px) {
  nav button[aria-label] { width: 32px; height: 32px }
  .tools { inset: 6px; --gap: 6px }
  nav { padding: 2px }
  section { padding: 8px }
  section > strong { font-size: 11px }
  textarea { height: 44px; min-height: 38px; margin: 3px 0 }
  button { padding: 5px 8px }
}
@media (max-height: 270px) {
  .tools section:has(textarea) { top: auto; bottom: 0; max-height: 100% }
  section:has(textarea) + nav { display: none }
}
@media (max-width: 360px) {
  footer { flex-wrap: wrap }
  button { padding: 5px 7px }
}
`;
