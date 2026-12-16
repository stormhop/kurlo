const DEAD_ZONE = 8;
const DRAG_THRESHOLD = 6;
const SPEED = 0.18;
const MAX_STEP = 120;

export function autoscrollStep(distance: number) {
  const beyond = Math.abs(distance) - DEAD_ZONE;
  if (beyond <= 0) return 0;
  return Math.sign(distance) * Math.min(MAX_STEP, beyond * SPEED + (beyond * beyond) / 900);
}

export function middleAutoscroll(node: HTMLElement) {
  let active = false;
  let anchorX = 0;
  let anchorY = 0;
  let pointerX = 0;
  let pointerY = 0;
  let dragged = false;
  let frame = 0;
  let last = 0;
  let marker: HTMLDivElement | undefined;

  function tick(time: number) {
    if (!active) return;
    const elapsed = last ? Math.min(64, time - last) : 16;
    last = time;
    const scale = elapsed / 16;
    const dy = autoscrollStep(pointerY - anchorY) * scale;
    const dx = node.scrollWidth > node.clientWidth ? autoscrollStep(pointerX - anchorX) * scale : 0;
    if (dy) node.scrollTop += dy;
    if (dx) node.scrollLeft += dx;
    marker?.setAttribute('data-direction', `${dy < 0 ? 'up' : dy > 0 ? 'down' : ''}${dx < 0 ? 'left' : dx > 0 ? 'right' : ''}`);
    frame = requestAnimationFrame(tick);
  }

  function stop() {
    if (!active) return;
    active = false;
    cancelAnimationFrame(frame);
    marker?.remove();
    marker = undefined;
    document.documentElement.classList.remove('middle-autoscrolling');
    window.removeEventListener('mousemove', onMove, true);
    window.removeEventListener('mousedown', onAnyDown, true);
    window.removeEventListener('mouseup', onUp, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('wheel', stop, true);
    window.removeEventListener('blur', stop);
  }

  function onMove(event: MouseEvent) {
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (Math.hypot(pointerX - anchorX, pointerY - anchorY) > DRAG_THRESHOLD) dragged = true;
  }

  function onAnyDown(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    stop();
  }

  function onUp(event: MouseEvent) {
    if (event.button !== 1) return;
    event.preventDefault();
    if (dragged) stop();
  }

  function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
    }
    stop();
  }

  function start(event: MouseEvent) {
    active = true;
    dragged = false;
    anchorX = pointerX = event.clientX;
    anchorY = pointerY = event.clientY;
    last = 0;
    marker = document.createElement('div');
    marker.className = 'middle-autoscroll-anchor';
    marker.setAttribute('aria-hidden', 'true');
    marker.style.left = `${anchorX}px`;
    marker.style.top = `${anchorY}px`;
    document.body.appendChild(marker);
    document.documentElement.classList.add('middle-autoscrolling');
    window.addEventListener('mousemove', onMove, true);
    window.addEventListener('mousedown', onAnyDown, true);
    window.addEventListener('mouseup', onUp, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('wheel', stop, true);
    window.addEventListener('blur', stop);
    frame = requestAnimationFrame(tick);
  }

  function onMousedown(event: MouseEvent) {
    if (event.button !== 1 || active) return;
    if (node.scrollHeight <= node.clientHeight && node.scrollWidth <= node.clientWidth) return;
    event.preventDefault();
    start(event);
  }

  function onAuxclick(event: MouseEvent) {
    if (event.button === 1) event.preventDefault();
  }

  node.addEventListener('mousedown', onMousedown);
  node.addEventListener('auxclick', onAuxclick);

  return {
    destroy() {
      stop();
      node.removeEventListener('mousedown', onMousedown);
      node.removeEventListener('auxclick', onAuxclick);
    },
  };
}
