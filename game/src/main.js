// Main entry point for Suncrest Kart GP: wires the canvas, fixed-timestep
// simulation loop, keyboard/mouse controls, audio synthesizer, and shot mode.

import { CANVAS_HEIGHT, CANVAS_WIDTH, FIXED_DT, TRACK_PRESETS } from './config.js';
import { createAudioSynth } from './audio-synth.js';
import { renderHudOverlay } from './hud-renderer.js';
import { createInputController } from './input-controller.js';
import { createRaceState, resetRace, stepRaceSimulation } from './race-state.js';
import { applyShotPresetIfRequested } from './shot-presets.js';
import { renderRaceWorld } from './world-renderer.js';

function bootSuncrestKartGp() {
  const canvas = document.getElementById('race-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) return;
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const audio = createAudioSynth();
  const state = createRaceState(0, 101);
  const activeShot = applyShotPresetIfRequested(state, window.location.search);

  let input = null;

  function startSelectedTrack(trackIdx = state.trackIndex) {
    resetRace(state, trackIdx, state.seed + 7, 'countdown');
    audio.unlock();
    audio.playCountdownBeep(false);
  }

  function handleUiAction(actionId) {
    if (actionId === 'start_race') {
      startSelectedTrack(state.trackIndex);
      return true;
    }
    if (actionId.startsWith('select_track_')) {
      const idx = Number(actionId.replace('select_track_', ''));
      if (Number.isInteger(idx)) {
        resetRace(state, idx, state.seed, 'title');
      }
      return true;
    }
    if (actionId === 'use_item' && state.mode === 'racing') {
      input.queueItemUse();
      return true;
    }
    if (actionId === 'toggle_mute') {
      audio.toggleMute();
      return true;
    }
    if (actionId === 'toggle_pause') {
      if (state.mode === 'racing') {
        state.mode = 'paused';
        audio.stopEngine();
      } else if (state.mode === 'paused') {
        state.mode = 'racing';
      }
      return true;
    }
    if (actionId === 'resume_race') {
      state.mode = 'racing';
      return true;
    }
    if (actionId === 'restart_race') {
      startSelectedTrack(state.trackIndex);
      return true;
    }
    if (actionId === 'next_track') {
      startSelectedTrack((state.trackIndex + 1) % TRACK_PRESETS.length);
      return true;
    }
    if (actionId === 'back_title') {
      audio.stopEngine();
      audio.stopMusic();
      resetRace(state, state.trackIndex, state.seed, 'title');
      return true;
    }
    return false;
  }

  input = createInputController(canvas, {
    onAnyGesture() {
      audio.unlock();
    },
    onConfirm() {
      if (state.mode === 'title') startSelectedTrack(state.trackIndex);
      else if (state.mode === 'finished') startSelectedTrack(state.trackIndex);
      else if (state.mode === 'paused') state.mode = 'racing';
    },
    onRestart() {
      if (state.mode !== 'title') startSelectedTrack(state.trackIndex);
    },
    onToggleMute() {
      audio.toggleMute();
    },
    onTogglePause() {
      if (state.mode === 'racing') {
        state.mode = 'paused';
        audio.stopEngine();
      } else if (state.mode === 'paused') {
        state.mode = 'racing';
      }
    },
    onSelectTrack(idx) {
      if (state.mode === 'title') {
        resetRace(state, idx, state.seed, 'title');
      }
    },
    onCanvasClick(x, y) {
      for (let i = state.uiHitBoxes.length - 1; i >= 0; i--) {
        const box = state.uiHitBoxes[i];
        if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
          return handleUiAction(box.id);
        }
      }
      return false;
    },
  });

  function drawFrame() {
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    renderRaceWorld(ctx, state);
    renderHudOverlay(ctx, state, audio);
  }

  // Expose read-only test handle for local browser playtest verification
  window.__SUNCREST_GP__ = {
    getStateSummary() {
      return {
        mode: state.mode,
        track: state.track.preset.id,
        lap: state.player.lap,
        rank: state.player.rank,
        speed: Math.round(state.player.speed),
        heldItem: state.player.heldItem,
        drifting: state.player.drifting,
        driftTier: state.player.driftTier,
        onShortcut: state.player.onShortcut,
        finished: state.player.finished,
      };
    },
  };

  if (activeShot) {
    // Render crisp deterministic showcase frame immediately without advancing away
    drawFrame();
    return;
  }

  let lastTimestamp = performance.now();
  let accumulator = 0;

  function frameLoop(now) {
    const elapsed = Math.min(0.1, Math.max(0, (now - lastTimestamp) / 1000));
    lastTimestamp = now;
    accumulator += elapsed;

    while (accumulator >= FIXED_DT) {
      const sampled = input.sample();
      stepRaceSimulation(state, sampled, FIXED_DT, audio);
      accumulator -= FIXED_DT;
    }

    drawFrame();
    requestAnimationFrame(frameLoop);
  }

  drawFrame();
  requestAnimationFrame(frameLoop);
}

bootSuncrestKartGp();
