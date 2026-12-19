const palette = ['#7c4dff', '#087bd1', '#00835e', '#c52c72', '#bf4e13', '#aa6300'];
const rectangle = [[0, 0], [1, 0], [1, 1], [0, 1]];
const surface = '.site-header, main, .portfolio-footer';
const items = 'a, button, input, select, textarea, img, video, h1, h2, h3, h4, p, li, time, strong, article, .hero-art, .art-note, .intro-video, .skill-visual, .marquee, .footer-inquiry > span, .footer-colophon > span, .footer-contact > span';
const textItem = 'p, h1, h2, h3, h4, time, .footer-colophon > span, .footer-contact > span';
const artwork = '.footer-box-stage, .footer-observer, .selected-work-image, .more-project-thumbnail, .intro-video, .skill-visual';
const controls = 'a, button, label, input, select, textarea, summary, [contenteditable], [role="button"]';

function bounds(points) {
  const x = points.map(point => point[0]);
  const y = points.map(point => point[1]);
  const left = Math.min(...x), top = Math.min(...y);
  return { left, top, width: Math.max(...x) - left, height: Math.max(...y) - top };
}

function validOutline(points) {
  return points.every(([x, y], index) => {
    const [nx, ny] = points[(index + 1) % 4], [fx, fy] = points[(index + 2) % 4];
    return (nx - x) * (fy - ny) - (ny - y) * (fx - nx) > .04;
  });
}

// Project the live border box onto the four points of the editable vector outline.
export function outlineTransform([[x0, y0], [x1, y1], [x2, y2], [x3, y3]], width, height) {
  const dx = x0 - x1 + x2 - x3, dy = y0 - y1 + y2 - y3;
  const ax = x1 - x2, ay = y1 - y2, bx = x3 - x2, by = y3 - y2;
  const determinant = ax * by - bx * ay;
  const g = (dx * by - bx * dy) / determinant;
  const h = (ax * dy - dx * ay) / determinant;
  return [x1 - x0 + g * x1, (y1 - y0 + g * y1) * height / width, 0, g / width,
    (x3 - x0 + h * x3) * width / height, y3 - y0 + h * y3, 0, h / height,
    0, 0, 1, 0, x0 * width, y0 * height, 0, 1];
}

export function createPageDesign({ document, window }) {
  const ui = document.querySelector('.page-design');
  const outline = ui?.querySelector('.page-design-outline');
  if (!outline) return null;
  const root = document.documentElement;
  const shape = outline.querySelector('polygon');
  const corners = [...outline.querySelectorAll('circle')];
  const hint = ui.querySelector('.page-design-hint');
  const status = document.querySelector('.page-design-status');
  const edits = new Map();
  const listeners = [];
  let close, selected, drag, frame = 0, colorIndex = -1;
  let hintTimer = 0, hintWidth, hintHeight;
  let vector = false, suppressClick = false;

  function editableAt(event) {
    const target = event.target;
    if (!target.closest?.(surface) || target.closest('[hidden], [inert], .footer-motion-toggle')) return null;
    const item = target.closest(artwork) || target.closest(items);
    if (!item) return null;
    if (item.matches(textItem) && !edits.has(item)) {
      const range = document.createRange();
      range.selectNodeContents(item);
      if (![...range.getClientRects()].some(rect => event.clientX >= rect.left && event.clientX <= rect.right
        && event.clientY >= rect.top && event.clientY <= rect.bottom)) return item.parentElement.closest('a, button');
    }
    return item;
  }

  function isEmptySpace(event) {
    const target = event.target;
    return Boolean(target.closest?.('body')
      && !target.closest(`${controls}, .page-design, .presence-panel, .skill-modal, [role="dialog"], [popover]`)
      && !editableAt(event));
  }

  function render() {
    outline.classList.toggle('is-vector', vector);
    const rect = selected?.getBoundingClientRect();
    outline.toggleAttribute('hidden', !rect?.width || !rect.height);
    if (outline.hasAttribute('hidden')) return;
    const points = edits.get(selected)?.points || rectangle;
    const box = bounds(points);
    shape.setAttribute('points', points.map(([x, y], index) => {
      const px = rect.left + (x - box.left) * rect.width / box.width;
      const py = rect.top + (y - box.top) * rect.height / box.height;
      corners[index].setAttribute('cx', px);
      corners[index].setAttribute('cy', py);
      return `${px},${py}`;
    }).join(' '));
  }

  function scheduleRender() {
    if (!frame && selected) frame = window.requestAnimationFrame(() => { frame = 0; render(); });
  }

  function select(item, editingOutline = false) {
    selected = item;
    vector = editingOutline;
    render();
  }

  function updateItem(item, edit) {
    if (!edits.has(item) && window.getComputedStyle(item).display === 'inline') item.dataset.designInline = '';
    edits.set(item, edit);
    item.dataset.designMoved = '';
    item.style.setProperty('--design-translate', `${edit.x}px ${edit.y}px`);
    if (edit.points) {
      if (!item.hasAttribute('data-design-warp')) {
        const style = window.getComputedStyle(item);
        if (style.transform !== 'none') {
          const [x, y] = style.transformOrigin.split(' ').map(parseFloat);
          item.style.setProperty('--design-base', `translate(${x}px, ${y}px) ${style.transform} translate(${-x}px, ${-y}px)`);
        }
      }
      const matrix = outlineTransform(edit.points, item.offsetWidth || 1, item.offsetHeight || 1);
      item.style.setProperty('--design-warp', `matrix3d(${matrix.join(',')})`);
      item.dataset.designWarp = '';
    }
    scheduleRender();
  }

  function pointerDown(event) {
    suppressClick = false;
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const handle = corners.indexOf(event.target);
    if (event.target.closest?.('.footer-motion-toggle')) return;
    const item = handle === -1 ? editableAt(event) : selected;
    if (!item) { select(null); return; }
    event.preventDefault();
    select(item, item === selected && vector);
    const edit = edits.get(item) || { x: 0, y: 0 };
    const rect = item.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const box = bounds(edit.points || rectangle);
    drag = { item, handle, edit, id: event.pointerId, x: event.clientX, y: event.clientY,
      width: rect.width / box.width, height: rect.height / box.height, moved: false };
  }

  function pointerMove(event) {
    if (hintTimer && event.pointerType === 'mouse') placeHint(event);
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    const { item, edit, handle, width, height } = drag;
    if (handle === -1) {
      updateItem(item, { ...edit, x: edit.x + dx, y: edit.y + dy });
      return;
    }
    const points = (edit.points || rectangle).map(([x, y], index) => index === handle
      ? [Math.max(-1, Math.min(2, x + dx / width)), Math.max(-1, Math.min(2, y + dy / height))] : [x, y]);
    if (validOutline(points)) updateItem(item, { ...edit, points });
  }

  function endDrag(event) {
    if (!drag || (event?.pointerId !== undefined && event.pointerId !== drag.id)) return;
    suppressClick = drag.moved;
    drag = null;
  }

  function interceptClick(event) {
    if (!event.detail || event.target.closest?.('.footer-motion-toggle')) return;
    if (!suppressClick && !editableAt(event) && !outline.contains(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function doubleClick(event) {
    if (suppressClick) return;
    const item = editableAt(event);
    if (!item) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    select(item, true);
    status.textContent = 'Drag the corner points to reshape. Press Escape to reset or E to exit.';
  }

  function reset() {
    endDrag();
    for (const item of edits.keys()) {
      item.style.removeProperty('--design-translate');
      item.style.removeProperty('--design-warp');
      item.style.removeProperty('--design-base');
      delete item.dataset.designMoved;
      delete item.dataset.designInline;
      delete item.dataset.designWarp;
    }
    edits.clear();
    select(null);
  }

  function placeHint({ clientX, clientY }) {
    const dx = 20, dy = 24, margin = 8;
    const x = clientX + dx + hintWidth + margin < window.innerWidth ? clientX + dx : clientX - hintWidth - dx;
    const y = clientY + dy + hintHeight + margin < window.innerHeight ? clientY + dy : clientY - hintHeight - dy;
    hint.style.transform = `translate(${Math.max(margin, x)}px, ${Math.max(margin, y)}px)`;
  }

  function hideHint() {
    window.clearTimeout(hintTimer);
    hintTimer = 0;
    if (hint) hint.hidden = true;
  }

  function handleKey(event) {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey
      || event.target.closest?.('[role="dialog"], [popover]')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      reset();
      status.textContent = 'Design edits reset. Press E to exit.';
    } else if (event.key.toLowerCase() === 'e' && !event.target.closest?.('input, textarea, select, [contenteditable]')) {
      event.preventDefault();
      exit();
    }
  }

  function exit() {
    if (!close) return;
    const onExit = close;
    close = null;
    listeners.splice(0).forEach(remove => remove());
    hideHint();
    window.cancelAnimationFrame(frame);
    frame = 0;
    reset();
    delete root.dataset.pageDesign;
    root.style.removeProperty('--design-color');
    root.style.removeProperty('--design-cursor');
    status.textContent = '';
    ui.hidden = true;
    onExit();
  }

  function enter(onExit, event) {
    colorIndex = (colorIndex + 1 + Math.floor(Math.random() * (palette.length - 1))) % palette.length;
    const color = palette[colorIndex];
    const arrow = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M3 3l17 7-7.2 2.8L10 20Z" fill="${color}" stroke="white" stroke-width="2" stroke-linejoin="round"/></svg>`;
    root.style.setProperty('--design-color', color);
    root.style.setProperty('--design-cursor', `url("data:image/svg+xml,${encodeURIComponent(arrow)}") 3 3, auto`);
    root.dataset.pageDesign = '';
    close = onExit;
    ui.hidden = false;
    suppressClick = false;
    select(null);
    status.textContent = 'Design mode. Drag items or double-click to edit an outline. Press Escape to reset or E to exit.';
    if (hint && event) {
      hint.hidden = false;
      hintWidth = hint.offsetWidth;
      hintHeight = hint.offsetHeight;
      placeHint(event);
      hintTimer = window.setTimeout(hideHint, 5000);
    }

    function listen(target, event, callback, options) {
      target.addEventListener(event, callback, options);
      listeners.push(() => target.removeEventListener(event, callback, options));
    }
    listen(document, 'pointerdown', pointerDown, true);
    listen(window, 'pointermove', pointerMove, true);
    listen(window, 'pointerup', endDrag, true);
    listen(window, 'pointercancel', endDrag, true);
    listen(window, 'blur', () => endDrag());
    listen(document, 'click', interceptClick, true);
    listen(document, 'dragstart', event => { if (drag) event.preventDefault(); }, true);
    listen(document, 'dblclick', doubleClick, true);
    listen(document, 'keydown', handleKey, true);
    listen(document, 'scroll', scheduleRender, { capture: true, passive: true });
    listen(window, 'resize', scheduleRender);
  }

  return { enter, exit, isEmptySpace, get active() { return Boolean(close); } };
}
