// Tactical AI racer controller: apex cornering, intentional corner drifts,
// item box hunting, hazard dodging, shortcut opportunistic cuts, and mild
// pack rubber-banding to keep races close and rewarding.

import { SEGMENT_LENGTH } from './config.js';
import { activateHeldItem } from './item-system.js';
import { findSegment, signedTrackDelta } from './track-builder.js';

export function computeAiControls(kart, karts, track, itemWorld, rng, dt) {
  const seg = findSegment(track, kart.z);
  const lookAheadSeg = findSegment(track, kart.z + SEGMENT_LENGTH * 10);
  const farAheadSeg = findSegment(track, kart.z + SEGMENT_LENGTH * 20);
  const player = karts.find((k) => k.driver.isPlayer);

  // Ideal racing line hugs the inside apex of upcoming corners
  const upcomingCurve = lookAheadSeg.curve * 0.65 + farAheadSeg.curve * 0.35;
  let targetX = kart.driver.aiLineBias * 0.65;
  if (Math.abs(upcomingCurve) > 0.65) {
    targetX = Math.sign(upcomingCurve) * 0.66;
  }

  // Only aggressive boosted AI occasionally attempts shortcuts, rewarding players who discover them!
  if (lookAheadSeg.shortcut && kart.boostTimer > 0.6 && kart.driver.aiAggression > 0.8) {
    const sc = lookAheadSeg.shortcut;
    targetX = (sc.laneMin + sc.laneMax) * 0.5;
  } else if (seg.shortcut && kart.onShortcut) {
    targetX = (seg.shortcut.laneMin + seg.shortcut.laneMax) * 0.5;
  }

  // Aim for nearby boost pads if close to current lane
  if (lookAheadSeg.boostPad && !lookAheadSeg.boostPad.isShortcutPad) {
    if (Math.abs(lookAheadSeg.boostPad.x - kart.x) < 0.75) {
      targetX = lookAheadSeg.boostPad.x;
    }
  }

  // Steer toward active item boxes when empty-handed
  if (!kart.heldItem && kart.rouletteTimer <= 0) {
    let bestBox = null;
    let bestDist = 3200;
    for (const box of track.itemBoxes) {
      if (box.respawnTimer > 0) continue;
      const ahead = signedTrackDelta(kart.z, box.z, track.trackLength);
      if (ahead > 250 && ahead < bestDist) {
        bestDist = ahead;
        bestBox = box;
      }
    }
    if (bestBox && Math.abs(bestBox.x - kart.x) < 0.8) {
      targetX = bestBox.x;
    }
  }

  // Dodge visible ground hazards ahead
  for (const haz of itemWorld.hazards) {
    const ahead = signedTrackDelta(kart.z, haz.z, track.trackLength);
    if (ahead > 120 && ahead < 2600 && Math.abs(haz.x - kart.x) < 0.42) {
      targetX = haz.x > 0 ? Math.max(-0.78, haz.x - 0.65) : Math.min(0.78, haz.x + 0.65);
      break;
    }
  }

  // Mild rubber-banding relative to player so pack stays exciting while rewarding skilled lines
  let throttle = 0.96;
  if (player && !player.finished && !kart.finished) {
    const delta = kart.progress - player.progress;
    if (delta > 9000) {
      throttle = 0.84;
    } else if (delta < -16000) {
      throttle = 1.01;
    }
  }

  const dx = targetX - kart.x;
  const steer = Math.max(-1, Math.min(1, dx * 2.1 + upcomingCurve * 0.14));
  const shouldDrift = Math.abs(seg.curve) > 1.25 && Math.abs(kart.x) < 0.92 && kart.driftCharge < 1.28;

  // Smart item firing decisions
  if (kart.heldItem && kart.rouletteTimer <= 0 && rng.next() < dt * 1.45) {
    const item = kart.heldItem;
    if (item === 'AEGIS_DOME' && (kart.incomingWarning > 0 || kart.rank <= 2)) {
      activateHeldItem(kart, itemWorld, karts, track, null, null);
    } else if (item === 'TURBO_CELL' || item === 'OVERDRIVE_SURGE') {
      if (Math.abs(seg.curve) < 1.5 || lookAheadSeg.shortcut) {
        activateHeldItem(kart, itemWorld, karts, track, null, null);
      }
    } else if (item === 'SEEKER_BOLT' && kart.rank > 1) {
      activateHeldItem(kart, itemWorld, karts, track, null, null);
    } else if (item === 'SLIME_POD') {
      const rivalBehind = karts.some((other) => {
        if (other.id === kart.id) return false;
        const behind = signedTrackDelta(other.z, kart.z, track.trackLength);
        return behind > 280 && behind < 2600;
      });
      if (rivalBehind) {
        activateHeldItem(kart, itemWorld, karts, track, null, null);
      }
    }
  }

  return {
    throttle,
    brake: 0,
    steer,
    drift: shouldDrift,
  };
}
