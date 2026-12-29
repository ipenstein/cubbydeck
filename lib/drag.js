/*
 * Dragging with pointer events. The browser's own drag and drop ignores the mouse wheel until the button is
 * released, here the page can be scrolled meanwhile.
 */

const DISTANCE = 5; // px the mouse has to move, less is a click
const HOLD = 400; // ms a finger has to rest, as moving it at once scrolls the page
const EDGE = 48; // px from the edge in which the page scrolls by itself
const EDGE_DELAY = 250; // ms
let active = false;

/** Copy that follows the pointer. list: element whose styles the copy needs around it */
function makeGhost(el, list) {
  const copy = el.cloneNode(true);
  const fields = el.querySelectorAll('textarea, input, select');
  copy.querySelectorAll('textarea, input, select').forEach((field, i) => {
    if (field.type !== 'file') field.value = fields[i].value;
  });
  // Without names, the copy of a radio button can't switch off the original.
  for (const x of [copy, ...copy.querySelectorAll('[id], [name]')]) ['id', 'name', 'data-id'].forEach((name) => x.removeAttribute(name));
  const ghost = list ? list.cloneNode(false) : copy;
  if (list) ghost.append(copy);
  ghost.classList.add('ghost');
  ghost.inert = true;
  const box = el.getBoundingClientRect();
  Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px` });
  return ghost;
}

/** Scrolls what is under the pointer if that is close to its edge. inside: also widgets, not only the page */
function scrollAtEdge(x, y, inside) {
  const speed = (top, bottom) => {
    const depth = y < top + EDGE ? y - top - EDGE : Math.max(0, y - bottom + EDGE);
    return Math.max(-1, Math.min(1, depth / EDGE)) * 14;
  };
  for (let el = inside && document.elementFromPoint(x, y); el && el !== document.body; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    const box = el.getBoundingClientRect();
    const before = el.scrollTop;
    el.scrollTop += speed(box.top, box.bottom);
    if (el.scrollTop !== before) return;
  }
  const by = speed(0, window.innerHeight);
  if (by) window.scrollBy(0, by);
}

/**
 * Lets an element be dragged by a handle, which may be the element itself. begin(event) returns
 * { parent, list, inside, move(x, y, target), end(dropped) }: parent takes the copy that follows the pointer.
 */
export function draggable(handle, begin, el = handle) {
  let holding = false; // by a finger
  handle.addEventListener('touchmove', (event) => { if (holding) event.preventDefault(); }, { passive: false });

  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary || active || event.target.closest('input, textarea, select')) return;
    const touch = event.pointerType === 'touch';
    const start = { x: event.clientX, y: event.clientY };
    let { x, y } = start;
    let drag = null;
    let ghost;
    let frame;
    let edgeSince = 0;
    let timer;
    let blocked = false; // a drag must not end in a click, also after Escape

    const update = () => drag?.move(x, y, document.elementFromPoint(x, y));
    const tick = (now) => {
      if (y >= EDGE && y <= window.innerHeight - EDGE && !drag.inside) edgeSince = now;
      else if (now - edgeSince > EDGE_DELAY) scrollAtEdge(x, y, drag.inside);
      frame = requestAnimationFrame(tick);
    };
    const run = () => {
      clearTimeout(timer);
      if (!el.isConnected) return finish(false);
      active = true;
      holding = touch;
      drag = begin(event);
      ghost = makeGhost(el, drag.list);
      drag.parent.append(ghost);
      el.classList.add('dragging');
      document.documentElement.classList.add('grabbing');
      // The root, as elements that are moved within the page lose the pointer.
      document.documentElement.setPointerCapture(event.pointerId);
      edgeSince = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const onMove = (e) => {
      if (e.pointerId !== event.pointerId) return;
      ({ clientX: x, clientY: y } = e);
      const far = Math.hypot(x - start.x, y - start.y) >= DISTANCE;
      if (!drag && far) {
        if (touch) return finish(false);
        run();
      }
      if (!drag) return;
      ghost.style.translate = `${x - start.x}px ${y - start.y}px`;
      update();
    };
    const onUp = (e) => {
      if (e.pointerId !== event.pointerId) return;
      const inWindow = x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight;
      finish(e.type === 'pointerup' && inWindow);
      setTimeout(release);
    };
    const onKey = (e) => {
      if (!drag || e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      finish(false);
    };
    const block = (e) => {
      if (!drag && !blocked) return;
      e.preventDefault();
      e.stopPropagation();
    };
    function finish(dropped) {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('scroll', update, true);
      if (!drag) return;
      blocked = true;
      ghost.remove();
      el.classList.remove('dragging');
      document.documentElement.classList.remove('grabbing');
      const { end } = drag;
      drag = null;
      active = false;
      end(dropped);
    }
    function release() {
      holding = false;
      for (const type of ['pointerup', 'pointercancel']) document.removeEventListener(type, onUp);
      for (const type of ['click', 'contextmenu']) document.removeEventListener(type, block, true);
    }

    document.addEventListener('pointermove', onMove);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('scroll', update, true);
    for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, onUp);
    for (const type of ['click', 'contextmenu']) document.addEventListener(type, block, true);
    if (touch) timer = setTimeout(run, HOLD);
  });
}
