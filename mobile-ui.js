(function (global, document) {
  'use strict';

  const layers = [];
  const motion = global.matchMedia('(prefers-reduced-motion: reduce)');
  let sequence = 0;
  const runId = Date.now().toString(36);

  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const use = document.createElementNS(ns, 'use');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    use.setAttribute('href', '#i-' + name);
    svg.append(use);
    return svg;
  }

  function closeLayer() {
    const layer = layers.pop();
    if (!layer) return;
    layer.dialog.close();
    document.documentElement.classList.toggle('overlay-open', Boolean(layers.length));
    layer.onClose?.();
    if (layer.focus?.isConnected && layer.focus.getClientRects().length) {
      layer.focus.focus({ preventScroll: true });
    }
    if (layer.after) global.setTimeout(layer.after, 0);
  }

  function openDialog(dialog, onClose) {
    if (dialog.open) return;
    const layer = {
      id: runId + '-' + (++sequence), dialog, onClose, focus: document.activeElement, tracked: false
    };
    dialog.showModal();
    layers.push(layer);
    document.documentElement.classList.add('overlay-open');
    try {
      global.history.pushState({ ...global.history.state, manhajLayer: layer.id }, '');
      layer.tracked = true;
    } catch {
    }
  }

  function closeDialog(dialog, after) {
    const layer = layers[layers.length - 1];
    if (layer?.dialog !== dialog || layer.closing) return;
    layer.after = after;
    layer.closing = true;
    if (layer.tracked && global.history.state?.manhajLayer === layer.id) {
      global.history.back();
    } else {
      closeLayer();
    }
  }

  global.addEventListener('popstate', event => {
    const activeId = event.state?.manhajLayer;
    while (layers.length && layers[layers.length - 1].id !== activeId) closeLayer();
    if (activeId && !layers.length) {
      const state = { ...global.history.state };
      delete state.manhajLayer;
      global.history.replaceState(state, '');
    }
  });

  document.addEventListener('cancel', event => {
    if (event.target !== layers[layers.length - 1]?.dialog) return;
    event.preventDefault();
    closeDialog(event.target);
  }, true);

  let backdropPress = null;
  document.addEventListener('pointerdown', event => {
    const top = layers[layers.length - 1]?.dialog;
    backdropPress = top && event.target === top ? top : null;
  }, true);

  document.addEventListener('click', event => {
    const close = event.target.closest?.('[data-close-dialog]');
    if (close) {
      closeDialog(close.closest('dialog'));
      return;
    }
    const top = layers[layers.length - 1]?.dialog;
    if (event.target !== top || !top.classList.contains('sheet')) return;
    if (backdropPress !== top) return;
    const rect = top.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) closeDialog(top);
  });

  let sheetDrag = null;
  document.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) { sheetDrag = null; return; }
    const top = layers[layers.length - 1]?.dialog;
    if (!top || !top.classList.contains('sheet')) return;
    if (event.target.closest?.('input, textarea, select')) return;
    const scroll = event.target.closest?.('.sheet-scroll');
    if (scroll && scroll.scrollTop > 0) return;
    const rect = top.getBoundingClientRect();
    const touch = event.touches[0];
    if (touch.clientY < rect.top || touch.clientY > rect.bottom) return;
    if (!scroll && !event.target.closest?.('.sheet-header') && (touch.clientY - rect.top) > 48) return;
    sheetDrag = { sheet: top, scroll, startX: touch.clientX, startY: touch.clientY, dy: 0, active: false };
  }, { passive: true });

  document.addEventListener('touchmove', event => {
    if (!sheetDrag || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dy = touch.clientY - sheetDrag.startY;
    const dx = Math.abs(touch.clientX - sheetDrag.startX);
    if (!sheetDrag.active) {
      if (dy <= 10 || dy <= dx * 1.2) return;
      if (sheetDrag.scroll && sheetDrag.scroll.scrollTop > 0) { sheetDrag = null; return; }
      sheetDrag.active = true;
      sheetDrag.sheet.style.transition = 'none';
    }
    if (dy > 0) {
      sheetDrag.dy = dy;
      sheetDrag.sheet.style.transform = 'translateY(' + dy + 'px)';
      if (event.cancelable) event.preventDefault();
    }
  }, { passive: false });

  function endSheetDrag() {
    if (!sheetDrag) return;
    const { sheet, dy, active } = sheetDrag;
    sheetDrag = null;
    if (!active) return;
    const threshold = Math.min(110, sheet.offsetHeight * 0.25);
    if (dy > threshold) {
      sheet.style.transition = '';
      sheet.style.transform = '';
      closeDialog(sheet);
    } else {
      sheet.style.transition = 'transform 180ms var(--ease)';
      sheet.style.transform = '';
      global.setTimeout(() => { sheet.style.transition = ''; }, 190);
    }
  }
  document.addEventListener('touchend', endSheetDrag, { passive: true });
  document.addEventListener('touchcancel', endSheetDrag, { passive: true });

  let lastTouchRipple = false;
  function ripple(event) {
    if (motion.matches) return;
    const button = event.target.closest?.('button:not(:disabled)');
    if (!button) return;
    const cx = event.clientX;
    const cy = event.clientY;
    const keyboard = event.detail === 0 && event.type === 'click';
    global.requestAnimationFrame(() => {
      if (!button.isConnected) return;
      const rect = button.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      button.querySelector('.touch-ripple')?.remove();
      const x = keyboard ? rect.width / 2 : cx - rect.left;
      const y = keyboard ? rect.height / 2 : cy - rect.top;
      const diameter = Math.ceil(2 * Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y)));
      const wave = document.createElement('span');
      wave.className = 'touch-ripple';
      wave.setAttribute('aria-hidden', 'true');
      wave.style.width = wave.style.height = diameter + 'px';
      wave.style.left = (x - diameter / 2) + 'px';
      wave.style.top = (y - diameter / 2) + 'px';
      button.append(wave);
      const cleanup = () => {
        global.clearTimeout(timer);
        wave.remove();
      };
      const timer = global.setTimeout(cleanup, 480);
      wave.addEventListener('animationend', cleanup, { once: true });
    });
  }

  document.addEventListener('pointerdown', event => {
    lastTouchRipple = event.pointerType === 'touch';
    if (event.isPrimary && event.button === 0 && !lastTouchRipple) ripple(event);
  }, { passive: true });
  document.addEventListener('click', event => {
    if (event.detail === 0 || lastTouchRipple) {
      lastTouchRipple = false;
      ripple(event);
    }
  }, true);

  global.ManhajUI = { closeDialog, icon, openDialog, reducedMotion: () => motion.matches };
})(window, document);
