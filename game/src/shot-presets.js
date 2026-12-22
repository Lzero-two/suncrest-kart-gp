// Deterministic in-engine showcase presets (?shot=grid|action|shortcut|finish)
// driving the real simulation and renderer for verified, reproducible gameplay views.

import { PHYSICS, SEGMENT_LENGTH, TOTAL_LAPS } from './config.js';
import { resetRace, showBanner, updateRankings } from './race-state.js';
import { wrapZ } from './track-builder.js';

export function applyShotPresetIfRequested(state, searchString) {
  const params = new URLSearchParams(searchString || '');
  const shot = params.get('shot');
  if (!shot) return null;

  const seed = Number(params.get('seed')) || 101;
  const trackIdx = Number(params.get('track')) || 0;
  resetRace(state, trackIdx, seed, shot === 'grid' ? 'countdown' : 'racing');
  const { track, player, karts, itemWorld } = state;

  if (shot === 'grid') {
    // Cover shot: all 6 distinct karts staggered 2x3 in the golden center zone clear of bottom HUD,
    // beneath the full twin-pillar Start/Finish gantry, palms, grandstands, lighthouse & turquoise bay!
    state.countdownTimer = 0.85;
    state.countdownStage = 1;
    state.raceTime = 0;

    // Place player at finishZ - 2650 so the twin-pillar gantry at finishZ (3200) fits cleanly in mid-frame
    const gridSlots = [
      { id: 'sora', zOff: -540, x: 0.44 },
      { id: 'zed', zOff: -900, x: -0.44 },
      { id: 'mira', zOff: -1280, x: 0.44 },
      { id: 'vex', zOff: -1640, x: -0.44 },
      { id: 'tori', zOff: -2020, x: 0.34 },
      { id: 'kai', zOff: -2650, x: -0.26 },
    ];
    for (const slot of gridSlots) {
      const k = karts.find((it) => it.id === slot.id);
      if (!k) continue;
      k.z = wrapZ(track.finishZ + slot.zOff, track.trackLength);
      k.x = slot.x;
      k.progress = slot.zOff;
      k.speed = 0;
      k.visualYaw = 0;
      k.boostTimer = 0;
      k.revving = true;
    }
    updateRankings(state);
    return shot;
  }

  if (shot === 'action') {
    // Sweeping high-curvature coastal right-hand bend (seg 600 -> item crate row at seg 616):
    // dominant red player drifting with Tier-2 sparks, glowing ? crates, homing seeker bolt + warning,
    // flat glossy slime puddle, shielded rival, and single-spin rival cleanly framed clear of the minimap!
    const baseSeg = 600;
    const baseZ = baseSeg * SEGMENT_LENGTH;
    state.mode = 'racing';
    state.raceTime = 38.64;
    state.skyOffset = 0.42;

    player.z = baseZ;
    player.x = -0.18;
    player.lap = 2;
    player.maxCheckpoint = 2;
    player.progress = track.trackLength + baseZ;
    player.speed = PHYSICS.maxSpeed * 1.02;
    player.drifting = true;
    player.driftDir = 1;
    player.driftCharge = 1.24;
    player.driftTier = 2;
    player.visualYaw = 0.72;
    player.heldItem = 'TURBO_CELL';
    player.bestLapTime = 22.84;
    player.perfectDrifts = 7;

    const placements = [
      { id: 'sora', dz: 1750, x: -0.44, speed: 9400, warning: 0.35 },
      { id: 'zed', dz: 1220, x: 0.34, speed: 5200, spin: 0.44 },
      { id: 'mira', dz: 2550, x: -0.10, speed: 9300, shield: 3.8 },
      { id: 'vex', dz: 6200, x: 0.16, speed: 9100 },
      { id: 'tori', dz: -7800, x: 0.35, speed: 8900 },
    ];
    for (const p of placements) {
      const k = karts.find((it) => it.id === p.id);
      if (!k) continue;
      k.z = wrapZ(baseZ + p.dz, track.trackLength);
      k.x = p.x;
      k.lap = 2;
      k.progress = track.trackLength + baseZ + p.dz;
      k.speed = p.speed;
      k.visualYaw = 0.42;
      if (p.warning) k.incomingWarning = p.warning;
      if (p.shield) k.shieldTimer = p.shield;
      if (p.spin) {
        k.spinTimer = p.spin;
        k.spinDuration = PHYSICS.spinDuration;
        k.spinAngle = Math.PI * 0.78;
      }
    }

    // Active magenta Seeker Bolt streaking cleanly toward Sora + flat lime Slime Pod hazard ahead
    itemWorld.projectiles.push({
      id: 901,
      kind: 'SEEKER_BOLT',
      ownerId: 'kai',
      targetId: 'sora',
      x: -0.22,
      z: wrapZ(baseZ + 960, track.trackLength),
      speed: 14800,
      age: 0.55,
      ttl: 4.0,
      trail: [],
    });
    itemWorld.hazards.push({
      id: 902,
      kind: 'SLIME_POD',
      ownerId: 'zed',
      x: 0.18,
      z: wrapZ(baseZ + 1480, track.trackLength),
      age: 1.4,
      ttl: 15,
      armDelay: 0.2,
    });
    updateRankings(state);
    return shot;
  }

  if (shot === 'shortcut') {
    // Final lap: player kart centered squarely on the Cape Boardwalk Shortcut boost pad passing right
    // through the glowing » BOARDWALK » gate while 3 staggered rivals battle on the main road to the left!
    const sc = track.shortcuts[0];
    const baseZ = (sc.startIndex - 4) * SEGMENT_LENGTH;
    state.mode = 'racing';
    state.raceTime = 56.18;
    state.skyOffset = 0.74;
    state.cameraZoom = 0.85;

    player.z = baseZ;
    player.x = (sc.laneMin + sc.laneMax) * 0.5;
    player.lap = TOTAL_LAPS;
    player.maxCheckpoint = 1;
    player.progress = track.trackLength * 2 + baseZ + 380;
    player.speed = PHYSICS.boostSpeed * 1.04;
    player.boostTimer = 1.42;
    player.boostTier = 2;
    player.onShortcut = true;
    player.heldItem = 'AEGIS_DOME';
    player.bestLapTime = 22.14;
    player.shortcutsUsed = 3;
    player.perfectDrifts = 10;
    showBanner(state, 'SHORTCUT!', sc.name, '#FFE066', 1.5);

    const rivals = [
      { id: 'sora', dz: 1050, x: -0.45 },
      { id: 'mira', dz: 1950, x: 0.32 },
      { id: 'zed', dz: 2950, x: -0.28 },
      { id: 'vex', dz: -11500, x: -0.20 },
      { id: 'tori', dz: -24500, x: 0.36 },
    ];
    for (const r of rivals) {
      const k = karts.find((it) => it.id === r.id);
      if (!k) continue;
      k.z = wrapZ(baseZ + r.dz, track.trackLength);
      k.x = r.x;
      k.lap = TOTAL_LAPS;
      k.progress = track.trackLength * 2 + baseZ - 160 + r.dz * 0.08;
      k.speed = 9400;
      k.visualYaw = 0.22;
    }
    updateRankings(state);
    return shot;
  }

  if (shot === 'finish') {
    // Checkered-flag 1st place finish: player kart decisively leading alone right onto the bold checkered
    // finish line (fully visible under the kart!) with the twin-pillar gantry elevated cleanly behind the
    // opaque podium scoreboard so zero lamps ever clip behind the helmet!
    state.mode = 'finished';
    state.raceTime = 69.46;
    state.skyOffset = 0.06;

    // Player sits just ahead of the two-row checkered band (seg 15..16) -> full checkered line frames cleanly at y≈640..720!
    player.z = wrapZ(track.finishZ - 540, track.trackLength);
    player.x = 0;
    player.lap = TOTAL_LAPS;
    player.progress = track.trackLength * 3 + 320;
    player.speed = 9200;
    player.finished = true;
    player.finishTime = 69.46;
    player.bestLapTime = 22.08;
    player.perfectDrifts = 12;
    player.shortcutsUsed = 4;
    player.boostTimer = 0.75;
    player.boostTier = 2;

    const finishTimes = [
      { id: 'sora', time: 70.24, dz: -6800, x: -0.45 },
      { id: 'zed', time: 71.12, dz: -15200, x: 0.45 },
      { id: 'mira', time: 72.05, dz: -26500, x: -0.26 },
      { id: 'vex', time: 73.41, dz: -38500, x: 0.32 },
      { id: 'tori', time: 74.88, dz: -52000, x: -0.40 },
    ];
    for (const f of finishTimes) {
      const k = karts.find((it) => it.id === f.id);
      if (!k) continue;
      k.z = wrapZ(track.finishZ + f.dz, track.trackLength);
      k.x = f.x;
      k.lap = TOTAL_LAPS;
      k.finished = true;
      k.finishTime = f.time;
      k.progress = track.trackLength * 3 + f.dz;
      k.speed = 7600;
    }

    // Seed festive confetti framing left/right sides & lower area so podium text stays ultra-crisp
    const palette = ['#FF342E', '#FFD60A', '#00E5FF', '#00D68F', '#FF2E93', '#FFFFFF'];
    state.finishConfetti = [];
    for (let i = 0; i < 84; i++) {
      const side = i % 2 === 0 ? state.rng.range(24, 280) : state.rng.range(1000, 1256);
      state.finishConfetti.push({
        x: i < 64 ? side : state.rng.range(250, 1030),
        y: i < 64 ? state.rng.range(20, 760) : state.rng.range(438, 760),
        vx: state.rng.range(-25, 25),
        vy: state.rng.range(55, 145),
        size: state.rng.range(8, 15),
        rot: state.rng.range(0, Math.PI * 2),
        vrot: state.rng.range(-4, 4),
        color: palette[i % palette.length],
      });
    }
    updateRankings(state);
    return shot;
  }

  return null;
}
