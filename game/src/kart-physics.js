// Kart kinematics, racing-line apex geometry bonus, intentional two-tier drift
// with mini/super turbo sparks, shortcut off-road traversal, kart-to-kart bumps,
// and exact single-rotation spin-out hit recovery.

import { PHYSICS, TOTAL_LAPS } from './config.js';
import { findSegment, signedTrackDelta, wrapZ } from './track-builder.js';

export function createKart(driver, gridIndex, track) {
  // Staggered 2x3 starting grid nicely spaced behind the twin-pillar start/finish gantry
  const row = Math.floor(gridIndex / 2);
  const col = gridIndex % 2;
  const startX = col === 0 ? -0.44 : 0.44;
  const startZ = wrapZ(track.finishZ - 540 - row * 720 - col * 340, track.trackLength);

  return {
    id: driver.id,
    driver,
    gridIndex,
    x: startX,
    z: startZ,
    y: 0,
    speed: 0,
    steer: 0,
    visualYaw: 0,

    // Lap & race progress tracking
    lap: 1,
    maxCheckpoint: 0,
    progress: -540 - row * 720 - col * 340,
    rank: gridIndex + 1,
    finished: false,
    finishTime: null,
    lapStartTime: 0,
    bestLapTime: null,
    lastLapTime: null,

    // Intentional drift & boost state
    drifting: false,
    driftDir: 0,
    driftCharge: 0,
    driftTier: 0,
    hopTimer: 0,
    hopHeight: 0,
    boostTimer: 0,
    boostTier: 0,
    overdriveTimer: 0,
    shieldTimer: 0,
    shortcutBannerTimer: 0,
    lastShortcutName: '',
    onShortcut: false,
    onOffRoad: false,

    // Single-rotation hit spin state ("hits that spin you exactly once")
    spinTimer: 0,
    spinDuration: PHYSICS.spinDuration,
    spinAngle: 0,
    invulnTimer: 0,
    incomingWarning: 0,

    // Held item & roulette state
    heldItem: null,
    rouletteTimer: 0,
    pendingItem: null,

    // Stats for podium screen
    perfectDrifts: 0,
    shortcutsUsed: 0,
    itemsHit: 0,
    _shortcutCooldown: 0,
    _padCooldown: 0,
    wheelPhase: 0,
  };
}

export function triggerSingleSpinHit(kart, sourceLabel, audio, particles) {
  if (kart.invulnTimer > 0 || kart.overdriveTimer > 0 || kart.finished) {
    return false;
  }
  if (kart.shieldTimer > 0) {
    kart.shieldTimer = 0;
    kart.invulnTimer = 0.7;
    if (audio && kart.driver.isPlayer) audio.playShieldBlock();
    if (particles) particles.spawnShieldBurst(kart);
    return false;
  }

  // Exact single 360-degree spin out, resetting drift state cleanly
  kart.spinTimer = PHYSICS.spinDuration;
  kart.spinDuration = PHYSICS.spinDuration;
  kart.spinAngle = 0;
  kart.invulnTimer = PHYSICS.spinDuration + PHYSICS.invulnDuration;
  kart.drifting = false;
  kart.driftDir = 0;
  kart.driftCharge = 0;
  kart.driftTier = 0;
  kart.boostTimer = 0;
  kart.speed = Math.min(kart.speed, PHYSICS.maxSpeed * 0.42);
  if (audio && kart.driver.isPlayer) audio.playSpinHit();
  if (particles) particles.spawnHitStars(kart, sourceLabel);
  return true;
}

export function updateSingleSpinRecovery(kart, dt) {
  if (kart.spinTimer <= 0) {
    kart.spinAngle = 0;
    return false;
  }
  kart.spinTimer = Math.max(0, kart.spinTimer - dt);
  const t = 1 - kart.spinTimer / kart.spinDuration;
  // Smooth ease-out curve completing exactly 1 full rotation (2 * Math.PI)
  const eased = 1 - Math.pow(1 - t, 2.3);
  kart.spinAngle = kart.spinTimer > 0 ? eased * Math.PI * 2 : 0;
  kart.speed = Math.max(PHYSICS.maxSpeed * 0.25, kart.speed - PHYSICS.coastDecel * 1.4 * dt);
  return true;
}

export function grantBoost(kart, duration, tier, audio) {
  kart.boostTimer = Math.max(kart.boostTimer, duration);
  kart.boostTier = Math.max(kart.boostTier, tier);
  kart.speed = Math.max(kart.speed, tier >= 2 ? PHYSICS.boostSpeed * 0.94 : PHYSICS.maxSpeed * 1.12);
  if (audio && kart.driver.isPlayer) {
    audio.playBoost(tier);
  }
}

export function computeRacingLineFactor(segment, lateralX) {
  // Inner apex of a curve has shorter arc length -> rewards tight cornering lines
  const curve = segment.curve;
  if (Math.abs(curve) < 0.25) return 1.0;
  const insideProduct = Math.sign(curve) * lateralX;
  // Positive insideProduct means kart is hugging the inside apex of the bend
  const bonus = Math.max(-0.08, Math.min(0.14, insideProduct * Math.min(1, Math.abs(curve) / 3.2) * 0.14));
  return 1 + bonus;
}

export function isKartInShortcut(segment, lateralX) {
  if (!segment.shortcut) return false;
  return lateralX >= segment.shortcut.laneMin && lateralX <= segment.shortcut.laneMax;
}

export function stepKartPhysics(kart, controls, track, raceTime, dt, audio, particles) {
  const segment = findSegment(track, kart.z);
  kart.invulnTimer = Math.max(0, kart.invulnTimer - dt);
  kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  kart.overdriveTimer = Math.max(0, kart.overdriveTimer - dt);
  kart.boostTimer = Math.max(0, kart.boostTimer - dt);
  kart.shortcutBannerTimer = Math.max(0, kart.shortcutBannerTimer - dt);
  kart.incomingWarning = Math.max(0, kart.incomingWarning - dt);
  kart._shortcutCooldown = Math.max(0, kart._shortcutCooldown - dt);
  kart._padCooldown = Math.max(0, kart._padCooldown - dt);

  if (kart.boostTimer <= 0) kart.boostTier = 0;

  // Drift hop vertical spring animation
  if (kart.hopTimer > 0) {
    kart.hopTimer = Math.max(0, kart.hopTimer - dt);
    const p = 1 - kart.hopTimer / PHYSICS.driftHopDuration;
    kart.hopHeight = Math.sin(p * Math.PI) * 34;
  } else {
    kart.hopHeight = 0;
  }

  // Handle single-spin hit recovery first
  const isSpinning = updateSingleSpinRecovery(kart, dt);
  const inShortcut = isKartInShortcut(segment, kart.x);
  kart.onShortcut = inShortcut;
  const offRoad = Math.abs(kart.x) > PHYSICS.roadEdge && !inShortcut;
  kart.onOffRoad = offRoad;

  if (inShortcut && kart._shortcutCooldown <= 0 && kart.speed > PHYSICS.maxSpeed * 0.45) {
    kart._shortcutCooldown = 4.2;
    kart.shortcutsUsed += 1;
    kart.shortcutBannerTimer = 1.9;
    kart.lastShortcutName = segment.shortcut.name;
    if (audio && kart.driver.isPlayer) audio.playShortcut();
    if (particles) particles.spawnShortcutSparkles(kart);
  }

  // Determine active top speed target
  const paceMult = kart.driver.isPlayer ? 1.0 : kart.driver.aiPace;
  let targetMax = PHYSICS.maxSpeed * paceMult;
  if (kart.overdriveTimer > 0) {
    targetMax = PHYSICS.overdriveSpeed;
  } else if (kart.boostTimer > 0) {
    targetMax = PHYSICS.boostSpeed * (kart.boostTier >= 2 ? 1.03 : 0.96);
  } else if (offRoad) {
    targetMax = PHYSICS.offRoadMaxSpeed;
  }

  // Throttle & braking
  if (!isSpinning) {
    if (controls.throttle > 0) {
      const boostAccel = kart.boostTimer > 0 || kart.overdriveTimer > 0 ? 2.1 : 1.0;
      if (kart.speed < targetMax) {
        kart.speed = Math.min(targetMax, kart.speed + PHYSICS.accelRate * boostAccel * controls.throttle * dt);
      } else {
        const bleed = offRoad && kart.boostTimer <= 0 && kart.overdriveTimer <= 0
          ? PHYSICS.offRoadDecel
          : PHYSICS.coastDecel * 1.45;
        kart.speed = Math.max(targetMax, kart.speed - bleed * dt);
      }
    } else if (controls.brake > 0) {
      kart.speed = Math.max(0, kart.speed - PHYSICS.brakeRate * controls.brake * dt);
    } else {
      kart.speed = Math.max(0, kart.speed - PHYSICS.coastDecel * dt);
    }
  }

  // Intentional Drift entry, steering modulation, charge tiers & turbo release
  const speedRatio = Math.min(1, kart.speed / PHYSICS.maxSpeed);
  if (!isSpinning && controls.drift && speedRatio > 0.46 && !offRoad) {
    if (!kart.drifting) {
      const steerSign = Math.abs(controls.steer) > 0.14 ? Math.sign(controls.steer) : Math.sign(segment.curve);
      if (steerSign !== 0) {
        kart.drifting = true;
        kart.driftDir = steerSign;
        kart.driftCharge = 0;
        kart.driftTier = 0;
        kart.hopTimer = PHYSICS.driftHopDuration;
        if (audio && kart.driver.isPlayer) audio.playDriftHop();
      }
    } else {
      // Charge builds faster when carving into the turn
      const align = controls.steer * kart.driftDir > 0 ? 1.25 : 0.72;
      kart.driftCharge += dt * align;
      const prevTier = kart.driftTier;
      if (kart.driftCharge >= PHYSICS.driftTier2Time) {
        kart.driftTier = 2;
      } else if (kart.driftCharge >= PHYSICS.driftTier1Time) {
        kart.driftTier = 1;
      }
      if (kart.driftTier > prevTier && audio && kart.driver.isPlayer) {
        audio.playDriftTier(kart.driftTier);
      }
      if (particles && kart.driftTier > 0) {
        particles.spawnDriftSparks(kart, kart.driftTier);
      }
    }
  } else if (kart.drifting) {
    // Release drift -> trigger earned mini-turbo or super-turbo boost!
    if (!isSpinning && kart.driftTier >= 2) {
      grantBoost(kart, PHYSICS.superTurboDuration, 2, audio);
      kart.perfectDrifts += 1;
      if (particles) particles.spawnBoostFlame(kart, 2);
    } else if (!isSpinning && kart.driftTier === 1) {
      grantBoost(kart, PHYSICS.miniTurboDuration, 1, audio);
      kart.perfectDrifts += 1;
      if (particles) particles.spawnBoostFlame(kart, 1);
    }
    kart.drifting = false;
    kart.driftDir = 0;
    kart.driftCharge = 0;
    kart.driftTier = 0;
  }

  // Lateral steering + centrifugal corner pull
  let steerDelta = 0;
  if (!isSpinning) {
    if (kart.drifting) {
      // Committed drift arc with tight inner cut or wide outer counter-steer
      const baseTurn = kart.driftDir * 0.72 + controls.steer * 0.62;
      steerDelta = baseTurn * (PHYSICS.steerRate + PHYSICS.driftSteerBonus) * (0.45 + 0.55 * speedRatio);
    } else {
      steerDelta = controls.steer * PHYSICS.steerRate * (0.35 + 0.65 * speedRatio);
    }
  }

  const centrifugal = segment.curve * speedRatio * speedRatio * PHYSICS.centrifugalForce;
  kart.x += (steerDelta - centrifugal) * dt;
  kart.x = Math.max(-PHYSICS.maxLateral, Math.min(PHYSICS.maxLateral, kart.x));

  // Smooth visual yaw for kart body perspective & wheel angle
  const targetYaw = kart.drifting
    ? kart.driftDir * 0.62 + controls.steer * 0.24
    : controls.steer * 0.34;
  kart.visualYaw += (targetYaw - kart.visualYaw) * Math.min(1, dt * 11);
  kart.steer = controls.steer;

  // Embedded track boost pads
  if (segment.boostPad && kart._padCooldown <= 0 && !isSpinning) {
    if (Math.abs(kart.x - segment.boostPad.x) <= segment.boostPad.halfW + 0.12) {
      kart._padCooldown = 0.65;
      grantBoost(kart, PHYSICS.padBoostDuration, segment.boostPad.isShortcutPad ? 2 : 1, audio);
      if (particles) particles.spawnBoostFlame(kart, 2);
    }
  }

  // Advance longitudinal track position with racing line & shortcut gains
  const lineGain = computeRacingLineFactor(segment, kart.x);
  const shortcutGain = inShortcut ? segment.shortcut.gain : 1.0;
  const dz = kart.speed * dt * lineGain * shortcutGain;

  const prevZ = kart.z;
  kart.z = wrapZ(kart.z + dz, track.trackLength);
  kart.progress += dz;
  kart.wheelPhase = (kart.wheelPhase + dz * 0.014) % (Math.PI * 2);

  // Off-road dust particles
  if (offRoad && kart.speed > 2600 && particles) {
    particles.spawnDust(kart);
  }
  if ((kart.boostTimer > 0 || kart.overdriveTimer > 0) && particles) {
    particles.spawnBoostFlame(kart, kart.overdriveTimer > 0 ? 3 : kart.boostTier);
  }

  // Update checkpoints and detect valid lap completion across finishZ
  const normPos = wrapZ(kart.z - track.finishZ, track.trackLength) / track.trackLength;
  if (normPos > 0.22 && normPos < 0.45 && kart.maxCheckpoint === 0) kart.maxCheckpoint = 1;
  if (normPos > 0.48 && normPos < 0.72 && kart.maxCheckpoint === 1) kart.maxCheckpoint = 2;
  if (normPos > 0.74 && normPos < 0.96 && kart.maxCheckpoint === 2) kart.maxCheckpoint = 3;

  const prevRel = signedTrackDelta(track.finishZ, prevZ, track.trackLength);
  const currRel = signedTrackDelta(track.finishZ, kart.z, track.trackLength);
  if (prevRel < 0 && currRel >= 0 && kart.maxCheckpoint >= 3 && !kart.finished) {
    const lapDuration = Math.max(5, raceTime - kart.lapStartTime);
    kart.lastLapTime = lapDuration;
    if (kart.bestLapTime === null || lapDuration < kart.bestLapTime) {
      kart.bestLapTime = lapDuration;
    }
    kart.lapStartTime = raceTime;
    kart.maxCheckpoint = 0;
    if (kart.lap >= TOTAL_LAPS) {
      kart.finished = true;
      kart.finishTime = raceTime;
      if (audio && kart.driver.isPlayer) audio.playFinishFanfare(kart.rank === 1);
    } else {
      kart.lap += 1;
      if (audio && kart.driver.isPlayer) audio.playLapChime(kart.lap === TOTAL_LAPS);
    }
  }
}

export function resolveKartCollisions(karts, track, audio) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      const dz = signedTrackDelta(a.z, b.z, track.trackLength);
      if (Math.abs(dz) > 210) continue;
      const dx = b.x - a.x;
      if (Math.abs(dx) > 0.34) continue;

      const pushDir = dx === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dx);
      const overlap = (0.34 - Math.abs(dx)) * 0.52;
      a.x = Math.max(-PHYSICS.maxLateral, Math.min(PHYSICS.maxLateral, a.x - pushDir * overlap));
      b.x = Math.max(-PHYSICS.maxLateral, Math.min(PHYSICS.maxLateral, b.x + pushDir * overlap));

      // Overdrive or shield bumps push rival harder
      if (a.overdriveTimer > 0 || a.shieldTimer > 0) {
        b.x = Math.max(-PHYSICS.maxLateral, Math.min(PHYSICS.maxLateral, b.x + pushDir * 0.16));
        b.speed *= 0.92;
      } else if (b.overdriveTimer > 0 || b.shieldTimer > 0) {
        a.x = Math.max(-PHYSICS.maxLateral, Math.min(PHYSICS.maxLateral, a.x - pushDir * 0.16));
        a.speed *= 0.92;
      } else {
        const avg = (a.speed + b.speed) * 0.5;
        a.speed = a.speed * 0.85 + avg * 0.15;
        b.speed = b.speed * 0.85 + avg * 0.15;
      }

      if (audio && (a.driver.isPlayer || b.driver.isPlayer)) {
        audio.playBump();
      }
    }
  }
}
