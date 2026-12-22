// Race lifecycle state machine: title track selector, 3-2-1-GO starting grid
// countdown with launch boost timing, 3-lap racing, live standings, banners,
// and checkered-flag podium finish results.

import { DRIVER_ROSTER, PHYSICS, TOTAL_LAPS, TRACK_PRESETS } from './config.js';
import { computeAiControls } from './ai-drivers.js';
import { activateHeldItem, createItemWorld, createParticleSystem, updateItemSystem } from './item-system.js';
import { createKart, grantBoost, resolveKartCollisions, stepKartPhysics } from './kart-physics.js';
import { createSeededRng } from './random.js';
import { buildTrack } from './track-builder.js';

export function formatRaceTime(seconds) {
  if (seconds === null || !Number.isFinite(seconds)) return '--:--.--';
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const hundredths = Math.floor((clamped - Math.floor(clamped)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function formatOrdinal(rank) {
  if (rank === 1) return '1ST';
  if (rank === 2) return '2ND';
  if (rank === 3) return '3RD';
  return `${rank}TH`;
}

export function createRaceState(trackIndex = 0, seed = 101) {
  const state = {
    mode: 'title', // 'title' | 'countdown' | 'racing' | 'paused' | 'finished'
    trackIndex,
    seed,
    track: null,
    rng: null,
    karts: [],
    player: null,
    itemWorld: null,
    particles: createParticleSystem(),
    raceTime: 0,
    countdownTimer: 3.4,
    countdownStage: 3,
    goBannerTimer: 0,
    launchBoostTriggered: false,
    cameraZoom: 0,
    cameraShake: 0,
    skyOffset: 0,
    finishConfetti: [],
    bannerText: '',
    bannerSubtext: '',
    bannerColor: '#FFE066',
    bannerTimer: 0,
    lastPlayerLap: 1,
    uiHitBoxes: [],
  };

  resetRace(state, trackIndex, seed, 'title');
  return state;
}

export function resetRace(state, trackIndex = state.trackIndex, seed = state.seed, targetMode = 'countdown') {
  state.trackIndex = ((trackIndex % TRACK_PRESETS.length) + TRACK_PRESETS.length) % TRACK_PRESETS.length;
  state.seed = seed;
  state.track = buildTrack(state.trackIndex);
  state.rng = createSeededRng(seed);
  state.itemWorld = createItemWorld();
  state.particles.clear();
  state.finishConfetti = [];

  // Place player in grid slot 4 (row 3 left, P5) for exciting starting grid view
  const gridOrder = [
    DRIVER_ROSTER[1],
    DRIVER_ROSTER[2],
    DRIVER_ROSTER[3],
    DRIVER_ROSTER[4],
    DRIVER_ROSTER[0],
    DRIVER_ROSTER[5],
  ];
  state.karts = gridOrder.map((driver, idx) => createKart(driver, idx, state.track));
  state.player = state.karts.find((k) => k.driver.isPlayer);

  state.mode = targetMode;
  state.raceTime = 0;
  state.countdownTimer = 3.2;
  state.countdownStage = 3;
  state.goBannerTimer = 0;
  state.launchBoostTriggered = false;
  state.cameraZoom = 0;
  state.cameraShake = 0;
  state.skyOffset = 0;
  state.bannerText = '';
  state.bannerSubtext = '';
  state.bannerTimer = 0;
  state.lastPlayerLap = 1;
  updateRankings(state);
}

export function showBanner(state, text, subtext = '', color = '#FFE066', duration = 1.8) {
  state.bannerText = text;
  state.bannerSubtext = subtext;
  state.bannerColor = color;
  state.bannerTimer = duration;
}

export function updateRankings(state) {
  const sorted = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((kart, index) => {
    kart.rank = index + 1;
  });
}

function spawnConfettiBurst(state) {
  const palette = ['#FF342E', '#FFD60A', '#00E5FF', '#00D68F', '#FF2E93', '#FFFFFF'];
  state.finishConfetti = [];
  for (let i = 0; i < 85; i++) {
    state.finishConfetti.push({
      x: state.rng.range(40, 1240),
      y: state.rng.range(-260, 420),
      vx: state.rng.range(-48, 48),
      vy: state.rng.range(75, 195),
      size: state.rng.range(7, 14),
      rot: state.rng.range(0, Math.PI * 2),
      vrot: state.rng.range(-6, 6),
      color: palette[i % palette.length],
    });
  }
}

export function stepRaceSimulation(state, playerInput, dt, audio) {
  if (state.mode === 'paused') return;

  // Idle animated title screen keeps engines revving & banners fluttering
  if (state.mode === 'title') {
    state.skyOffset += dt * 0.015;
    for (const box of state.track.itemBoxes) {
      box.bobPhase = (box.bobPhase + dt * 3.0) % (Math.PI * 2);
    }
    return;
  }

  // Countdown sequence on the starting grid (3 -> 2 -> 1 -> GO!)
  if (state.mode === 'countdown') {
    const prevStage = state.countdownStage;
    state.countdownTimer -= dt;
    const nextStage = Math.ceil(state.countdownTimer);

    if (nextStage !== prevStage && nextStage >= 1 && nextStage <= 3) {
      state.countdownStage = nextStage;
      if (audio) audio.playCountdownBeep(false);
    }

    // Rev exhaust sparks when holding throttle during countdown
    state.player.revving = playerInput.throttle > 0;
    if (playerInput.throttle > 0 && state.countdownTimer < 1.1) {
      state.particles.spawnDriftSparks({ ...state.player, driftDir: 1 }, 1);
    }

    if (state.countdownTimer <= 0) {
      state.mode = 'racing';
      state.player.revving = false;
      state.countdownStage = 0;
      state.goBannerTimer = 1.25;
      if (audio) {
        audio.playCountdownBeep(true);
        audio.startMusic();
      }
      if (playerInput.throttle > 0) {
        state.launchBoostTriggered = true;
        grantBoost(state.player, PHYSICS.launchBoostDuration, 2, audio);
        showBanner(state, 'LAUNCH BOOST!', 'PERFECT START', '#00E5FF', 1.45);
      } else {
        showBanner(state, 'GO!', 'LAP 1 OF 3', '#00F59B', 1.15);
      }
    }
    state.particles.update(dt, state.track.trackLength);
    return;
  }

  // Active racing or finish victory coasting
  state.raceTime += dt;
  state.goBannerTimer = Math.max(0, state.goBannerTimer - dt);
  state.bannerTimer = Math.max(0, state.bannerTimer - dt);

  if (state.mode === 'racing' && playerInput.useItemPressed) {
    activateHeldItem(state.player, state.itemWorld, state.karts, state.track, audio, state.particles);
  }

  // Step all 6 karts
  for (const kart of state.karts) {
    let controls;
    if (kart.driver.isPlayer && state.mode === 'racing' && !kart.finished) {
      controls = playerInput;
    } else {
      controls = computeAiControls(kart, state.karts, state.track, state.itemWorld, state.rng, dt);
      if (kart.finished) {
        controls.throttle = 0.52;
        controls.drift = false;
      }
    }
    stepKartPhysics(kart, controls, state.track, state.raceTime, dt, audio, state.particles);
  }

  resolveKartCollisions(state.karts, state.track, audio);
  updateItemSystem(state.itemWorld, state.karts, state.track, state.rng, dt, audio, state.particles);
  state.particles.update(dt, state.track.trackLength);
  updateRankings(state);

  // Detect player lap change & shortcut announcements
  if (state.player.lap > state.lastPlayerLap) {
    state.lastPlayerLap = state.player.lap;
    if (state.player.lap === TOTAL_LAPS) {
      showBanner(state, 'FINAL LAP!', 'LAP 3 / 3 · PUSH FOR THE WIN', '#FF4D6D', 2.0);
    } else {
      showBanner(state, `LAP ${state.player.lap} / ${TOTAL_LAPS}`, `BEST ${formatRaceTime(state.player.bestLapTime)}`, '#00E5FF', 1.6);
    }
  } else if (state.player.shortcutBannerTimer > 1.75) {
    showBanner(state, 'SHORTCUT!', state.player.lastShortcutName, '#FFE066', 1.5);
  }

  // Camera dynamic FOV feel & subtle boost shake
  const targetZoom = state.player.overdriveTimer > 0
    ? 1.0
    : state.player.boostTimer > 0
      ? 0.72
      : state.player.drifting
        ? 0.25
        : 0;
  state.cameraZoom += (targetZoom - state.cameraZoom) * Math.min(1, dt * 6);
  state.cameraShake = state.player.spinTimer > 0
    ? 7
    : state.player.boostTimer > 0
      ? 2.2
      : state.player.onOffRoad
        ? 2.8
        : 0;

  // Parallax horizon scroll proportional to corner curve & speed
  const playerSeg = state.track.segments[Math.floor(state.player.z / 200) % state.track.segmentCount];
  state.skyOffset += playerSeg.curve * (state.player.speed / PHYSICS.maxSpeed) * dt * 0.12;

  // Update engine sound pitch
  if (audio && state.mode === 'racing') {
    audio.updateEngine(
      state.player.speed / PHYSICS.maxSpeed,
      state.player.drifting,
      state.player.boostTimer > 0 || state.player.overdriveTimer > 0,
    );
  }

  // Transition to finish celebration when player crosses final line
  if (state.mode === 'racing' && state.player.finished) {
    state.mode = 'finished';
    // Estimate finish times for rivals still behind so full podium board populates cleanly
    for (const kart of state.karts) {
      if (!kart.finished) {
        const remaining = Math.max(200, state.player.progress - kart.progress);
        const estGap = remaining / Math.max(7000, kart.speed || 10000);
        kart.finishTime = state.player.finishTime + estGap;
      }
    }
    updateRankings(state);
    spawnConfettiBurst(state);
    if (audio) audio.stopEngine();
  }

  // Animate victory confetti
  if (state.mode === 'finished') {
    for (const c of state.finishConfetti) {
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vrot * dt;
      if (c.y > 830) {
        c.y = -20;
        c.x = state.rng.range(40, 1240);
      }
    }
  }
}
