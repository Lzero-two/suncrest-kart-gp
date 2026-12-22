// Unified keyboard and mouse controller supporting full arcade keyboard driving,
// mouse click UI navigation, and optional mouse-assisted racing controls.

import { CANVAS_HEIGHT, CANVAS_WIDTH } from './config.js';

export function createInputController(canvas, callbacks) {
  const keys = new Set();
  const pointer = {
    active: false,
    leftDown: false,
    rightDown: false,
    x: CANVAS_WIDTH * 0.5,
    y: CANVAS_HEIGHT * 0.5,
  };
  let useItemQueued = false;

  function toCanvasCoords(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_WIDTH / Math.max(1, rect.width);
    const scaleY = CANVAS_HEIGHT / Math.max(1, rect.height);
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  window.addEventListener('keydown', (event) => {
    const code = event.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      event.preventDefault();
    }
    if (callbacks.onAnyGesture) callbacks.onAnyGesture();

    if (!keys.has(code)) {
      if (code === 'KeyE' || code === 'KeyF' || code === 'KeyX') {
        useItemQueued = true;
      }
      if (code === 'Enter') {
        if (callbacks.onConfirm) callbacks.onConfirm();
      }
      if (code === 'KeyR') {
        if (callbacks.onRestart) callbacks.onRestart();
      }
      if (code === 'KeyM') {
        if (callbacks.onToggleMute) callbacks.onToggleMute();
      }
      if (code === 'KeyP' || code === 'Escape') {
        if (callbacks.onTogglePause) callbacks.onTogglePause();
      }
      if (code === 'Digit1' && callbacks.onSelectTrack) callbacks.onSelectTrack(0);
      if (code === 'Digit2' && callbacks.onSelectTrack) callbacks.onSelectTrack(1);
      if (code === 'Digit3' && callbacks.onSelectTrack) callbacks.onSelectTrack(2);
    }
    keys.add(code);
  });

  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (callbacks.onAnyGesture) callbacks.onAnyGesture();
    const pos = toCanvasCoords(event);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.active = true;

    if (event.button === 2) {
      pointer.rightDown = true;
      return;
    }
    if (event.button === 1) {
      useItemQueued = true;
      return;
    }

    // Check clickable HUD / menu / podium hitboxes first
    if (callbacks.onCanvasClick && callbacks.onCanvasClick(pos.x, pos.y)) {
      return;
    }
    pointer.leftDown = true;
  });

  window.addEventListener('pointermove', (event) => {
    const pos = toCanvasCoords(event);
    pointer.x = pos.x;
    pointer.y = pos.y;
  });

  window.addEventListener('pointerup', (event) => {
    if (event.button === 2) pointer.rightDown = false;
    else pointer.leftDown = false;
  });

  canvas.addEventListener('contextmenu', (event) => {
    event.preventDefault();
  });

  return {
    pointer,
    queueItemUse() {
      useItemQueued = true;
    },
    sample() {
      const accelKey = keys.has('KeyW') || keys.has('ArrowUp');
      const brakeKey = keys.has('KeyS') || keys.has('ArrowDown');
      const leftKey = keys.has('KeyA') || keys.has('ArrowLeft');
      const rightKey = keys.has('KeyD') || keys.has('ArrowRight');
      const driftKey = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Space');

      let steer = 0;
      if (leftKey) steer -= 1;
      if (rightKey) steer += 1;

      // Mouse-assisted driving when holding left mouse button on the track
      if (steer === 0 && pointer.leftDown) {
        const normalized = (pointer.x - CANVAS_WIDTH * 0.5) / (CANVAS_WIDTH * 0.34);
        steer = Math.max(-1, Math.min(1, normalized));
      }

      const useItemPressed = useItemQueued;
      useItemQueued = false;

      return {
        throttle: accelKey || pointer.leftDown ? 1 : 0,
        brake: brakeKey ? 1 : 0,
        steer,
        drift: driftKey || pointer.rightDown,
        useItemPressed,
      };
    },
  };
}
