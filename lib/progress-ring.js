/** Circle that fills up: { el, set(share) }. width: of the line, as a part of the size. */
export function progressRing(width) {
  const svg = (name, attributes) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    return el;
  };
  const size = 200;
  const circle = { cx: size / 2, cy: size / 2, r: (size * (1 - width)) / 2, pathLength: 1, 'stroke-width': size * width };
  const el = svg('svg', { viewBox: `0 0 ${size} ${size}`, class: 'progress-ring', 'aria-hidden': 'true' });
  const done = svg('circle', { ...circle, class: 'done' });
  el.append(svg('circle', circle), done);
  return {
    el,
    set(share) {
      done.style.strokeDashoffset = 1 - share;
      done.style.visibility = share > 0 ? '' : 'hidden'; // the round end would leave a dot
    },
  };
}
