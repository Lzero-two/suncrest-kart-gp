// Item box pickup & respawn, rank-weighted comeback loot table, readable
// projectiles & hazards with pre-impact warnings, and visual particle bursts.

import { COMEBACK_LOOT_TABLE, ITEM_TYPES, PHYSICS } from './config.js';
import { grantBoost, triggerSingleSpinHit } from './kart-physics.js';
import { findSegment, signedTrackDelta, wrapZ } from './track-builder.js';

export function createParticleSystem() {
  const list = [];
  return {
    list,
    clear() {
      list.length = 0;
    },
    spawnDriftSparks(kart, tier) {
      const color = tier >= 2 ? '#FF8C00' : '#00E5FF';
      const core = tier >= 2 ? '#FFF3B0' : '#E0FBFF';
      for (let i = 0; i < 2; i++) {
        list.push({
          kind: 'spark',
          x: kart.x - kart.driftDir * 0.14 + (Math.random() - 0.5) * 0.08,
          z: kart.z - 28,
          y: 12,
          vx: -kart.driftDir * (0.45 + Math.random() * 0.5),
          vy: 70 + Math.random() * 90,
          vz: -800,
          life: 0.24 + Math.random() * 0.14,
          maxLife: 0.38,
          size: tier >= 2 ? 7 : 5,
          color: i === 0 ? color : core,
        });
      }
    },
    spawnBoostFlame(kart, tier) {
      const colors = tier >= 3
        ? ['#FACC15', '#FFF7AD']
        : tier >= 2
          ? ['#00E5FF', '#A5F3FC']
          : ['#FF6B00', '#FFE066'];
      for (const side of [-0.09, 0.09]) {
        list.push({
          kind: 'flame',
          x: kart.x + side,
          z: kart.z - 42,
          y: 22,
          vx: (Math.random() - 0.5) * 0.15,
          vy: 25 + Math.random() * 35,
          vz: -1800,
          life: 0.18 + Math.random() * 0.1,
          maxLife: 0.28,
          size: tier >= 2 ? 12 : 9,
          color: colors[Math.floor(Math.random() * colors.length)],
        });
      }
    },
    spawnDust(kart) {
      list.push({
        kind: 'dust',
        x: kart.x + (Math.random() - 0.5) * 0.22,
        z: kart.z - 30,
        y: 10,
        vx: (Math.random() - 0.5) * 0.35,
        vy: 50 + Math.random() * 40,
        vz: -500,
        life: 0.32,
        maxLife: 0.32,
        size: 11,
        color: '#D6B889',
      });
    },
    spawnHitStars(kart) {
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        list.push({
          kind: 'star',
          x: kart.x + Math.cos(ang) * 0.12,
          z: kart.z,
          y: 72,
          vx: Math.cos(ang) * 0.9,
          vy: 120 + Math.random() * 90,
          vz: Math.sin(ang) * 600,
          life: 0.55,
          maxLife: 0.55,
          size: 9,
          color: i % 2 === 0 ? '#FFE600' : '#FF4D6D',
        });
      }
    },
    spawnShieldBurst(kart) {
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        list.push({
          kind: 'spark',
          x: kart.x + Math.cos(ang) * 0.16,
          z: kart.z,
          y: 55,
          vx: Math.cos(ang) * 1.1,
          vy: 80 + Math.random() * 110,
          vz: Math.sin(ang) * 700,
          life: 0.45,
          maxLife: 0.45,
          size: 8,
          color: '#38BDF8',
        });
      }
    },
    spawnShortcutSparkles(kart) {
      for (let i = 0; i < 14; i++) {
        list.push({
          kind: 'star',
          x: kart.x + (Math.random() - 0.5) * 0.4,
          z: kart.z + (Math.random() - 0.5) * 120,
          y: 45 + Math.random() * 45,
          vx: (Math.random() - 0.5) * 0.8,
          vy: 140 + Math.random() * 100,
          vz: -400,
          life: 0.65,
          maxLife: 0.65,
          size: 9,
          color: i % 2 === 0 ? '#FFE066' : '#00F5D4',
        });
      }
    },
    spawnCrateBurst(box) {
      for (let i = 0; i < 10; i++) {
        list.push({
          kind: 'spark',
          x: box.x + (Math.random() - 0.5) * 0.16,
          z: box.z,
          y: 58,
          vx: (Math.random() - 0.5) * 1.1,
          vy: 110 + Math.random() * 120,
          vz: (Math.random() - 0.5) * 500,
          life: 0.4,
          maxLife: 0.4,
          size: 8,
          color: i % 2 === 0 ? '#FFD60A' : '#FF2E93',
        });
      }
    },
    update(dt, trackLength) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life -= dt;
        if (p.life <= 0) {
          list.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y = Math.max(0, p.y + p.vy * dt);
        p.vy -= 260 * dt;
        p.z = wrapZ(p.z + p.vz * dt, trackLength);
      }
      if (list.length > 180) {
        list.splice(0, list.length - 180);
      }
    },
  };
}

export function rollComebackItem(rank, rng) {
  const rowIndex = Math.max(0, Math.min(COMEBACK_LOOT_TABLE.length - 1, rank - 1));
  const weights = COMEBACK_LOOT_TABLE[rowIndex];
  let total = 0;
  for (const val of Object.values(weights)) total += val;
  let roll = rng.next() * total;
  for (const [itemId, weight] of Object.entries(weights)) {
    roll -= weight;
    if (roll <= 0) return itemId;
  }
  return 'TURBO_CELL';
}

export function createItemWorld() {
  return {
    projectiles: [],
    hazards: [],
    nextUid: 1,
  };
}

export function activateHeldItem(kart, itemWorld, karts, track, audio, particles) {
  if (!kart.heldItem || kart.rouletteTimer > 0 || kart.spinTimer > 0 || kart.finished) {
    return false;
  }
  const itemId = kart.heldItem;
  kart.heldItem = null;

  if (itemId === 'TURBO_CELL') {
    grantBoost(kart, 1.8, 2, audio);
    if (particles) particles.spawnBoostFlame(kart, 2);
    return true;
  }

  if (itemId === 'OVERDRIVE_SURGE') {
    kart.overdriveTimer = 2.6;
    kart.boostTimer = Math.max(kart.boostTimer, 2.6);
    kart.boostTier = 3;
    kart.speed = Math.max(kart.speed, PHYSICS.overdriveSpeed * 0.96);
    if (audio && kart.driver.isPlayer) audio.playOverdrive();
    if (particles) particles.spawnShortcutSparkles(kart);
    return true;
  }

  if (itemId === 'AEGIS_DOME') {
    kart.shieldTimer = 5.2;
    if (audio && kart.driver.isPlayer) audio.playShieldActivate();
    return true;
  }

  if (itemId === 'SLIME_POD') {
    const dropZ = wrapZ(kart.z - 250, track.trackLength);
    itemWorld.hazards.push({
      id: itemWorld.nextUid++,
      kind: 'SLIME_POD',
      ownerId: kart.id,
      x: Math.max(-0.92, Math.min(0.92, kart.x)),
      z: dropZ,
      age: 0,
      ttl: 18,
      armDelay: 0.25,
    });
    if (audio && kart.driver.isPlayer) audio.playItemLaunch('drop');
    return true;
  }

  if (itemId === 'SEEKER_BOLT') {
    // Pick nearest rival directly ahead on track (or closest ahead by rank)
    let bestTarget = null;
    let bestAhead = Infinity;
    for (const rival of karts) {
      if (rival.id === kart.id || rival.finished) continue;
      const ahead = signedTrackDelta(kart.z, rival.z, track.trackLength);
      if (ahead > 120 && ahead < bestAhead) {
        bestAhead = ahead;
        bestTarget = rival;
      }
    }
    itemWorld.projectiles.push({
      id: itemWorld.nextUid++,
      kind: 'SEEKER_BOLT',
      ownerId: kart.id,
      targetId: bestTarget ? bestTarget.id : null,
      x: kart.x,
      z: wrapZ(kart.z + 240, track.trackLength),
      speed: Math.max(PHYSICS.boostSpeed * 1.18, kart.speed + 5800),
      age: 0,
      ttl: 4.8,
      trail: [],
    });
    if (audio && kart.driver.isPlayer) audio.playItemLaunch('seeker');
    return true;
  }

  return false;
}

export function updateItemSystem(itemWorld, karts, track, rng, dt, audio, particles) {
  // 1. Update item boxes & pickups
  for (const box of track.itemBoxes) {
    box.bobPhase = (box.bobPhase + dt * 3.4) % (Math.PI * 2);
    if (box.respawnTimer > 0) {
      box.respawnTimer = Math.max(0, box.respawnTimer - dt);
      continue;
    }
    for (const kart of karts) {
      if (kart.finished) continue;
      const dz = Math.abs(signedTrackDelta(kart.z, box.z, track.trackLength));
      if (dz < 185 && Math.abs(kart.x - box.x) < 0.30) {
        box.respawnTimer = 4.5;
        if (particles) particles.spawnCrateBurst(box);
        if (!kart.heldItem && kart.rouletteTimer <= 0) {
          kart.pendingItem = rollComebackItem(kart.rank, rng);
          kart.rouletteTimer = kart.driver.isPlayer ? 0.65 : 0.35;
          if (audio && kart.driver.isPlayer) audio.playItemPickup();
        }
        break;
      }
    }
  }

  // 2. Finish item roulette spins
  for (const kart of karts) {
    if (kart.rouletteTimer > 0) {
      kart.rouletteTimer = Math.max(0, kart.rouletteTimer - dt);
      if (kart.rouletteTimer <= 0 && kart.pendingItem) {
        kart.heldItem = kart.pendingItem;
        kart.pendingItem = null;
        if (audio && kart.driver.isPlayer) audio.playItemReady();
      }
    }
  }

  // 3. Update active SEEKER_BOLT projectiles with readable pre-impact warning
  for (let i = itemWorld.projectiles.length - 1; i >= 0; i--) {
    const proj = itemWorld.projectiles[i];
    proj.age += dt;
    if (proj.age >= proj.ttl) {
      itemWorld.projectiles.splice(i, 1);
      continue;
    }
    proj.trail.push({ x: proj.x, z: proj.z });
    if (proj.trail.length > 8) proj.trail.shift();

    const target = proj.targetId ? karts.find((k) => k.id === proj.targetId && !k.finished) : null;
    if (target) {
      const ahead = signedTrackDelta(proj.z, target.z, track.trackLength);
      if (ahead > 0 && ahead < 6800) {
        // Trigger clear readable pre-impact warning indicator on locked target
        target.incomingWarning = Math.max(target.incomingWarning, 0.32);
        const steerToTarget = Math.max(-1, Math.min(1, (target.x - proj.x) * 3.8));
        proj.x += steerToTarget * 2.8 * dt;
      } else {
        proj.x *= Math.max(0, 1 - dt * 1.5);
      }
    } else {
      const seg = findSegment(track, proj.z);
      proj.x -= seg.curve * 0.08 * dt;
    }
    proj.x = Math.max(-1.05, Math.min(1.05, proj.x));
    proj.z = wrapZ(proj.z + proj.speed * dt, track.trackLength);

    let hitSomething = false;
    for (const kart of karts) {
      if (kart.id === proj.ownerId && proj.age < 0.45) continue;
      if (kart.finished) continue;
      const dz = Math.abs(signedTrackDelta(proj.z, kart.z, track.trackLength));
      if (dz < 190 && Math.abs(proj.x - kart.x) < 0.34) {
        const spun = triggerSingleSpinHit(kart, 'SEEKER_BOLT', audio, particles);
        if (spun) {
          const owner = karts.find((k) => k.id === proj.ownerId);
          if (owner) owner.itemsHit += 1;
        }
        hitSomething = true;
        break;
      }
    }
    if (hitSomething) {
      itemWorld.projectiles.splice(i, 1);
    }
  }

  // 4. Update deployed SLIME_POD ground hazards
  for (let i = itemWorld.hazards.length - 1; i >= 0; i--) {
    const haz = itemWorld.hazards[i];
    haz.age += dt;
    if (haz.age >= haz.ttl) {
      itemWorld.hazards.splice(i, 1);
      continue;
    }
    if (haz.age < haz.armDelay) continue;
    for (const kart of karts) {
      if (kart.finished) continue;
      const dz = Math.abs(signedTrackDelta(haz.z, kart.z, track.trackLength));
      if (dz < 165 && Math.abs(haz.x - kart.x) < 0.30) {
        const spun = triggerSingleSpinHit(kart, 'SLIME_POD', audio, particles);
        if (spun) {
          const owner = karts.find((k) => k.id === haz.ownerId);
          if (owner && owner.id !== kart.id) owner.itemsHit += 1;
        }
        itemWorld.hazards.splice(i, 1);
        break;
      }
    }
  }
}

export function getItemMeta(itemId) {
  return ITEM_TYPES[itemId] ?? null;
}
