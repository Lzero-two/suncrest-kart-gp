// High-contrast racing HUD, synchronized closed-loop minimap with golden
// shortcut indicators, countdown gantry overlay, item box slot, speed/drift
// cluster, title track picker, pause card, and checkered-flag podium scoreboard.

import { CANVAS_HEIGHT, CANVAS_WIDTH, PHYSICS, TOTAL_LAPS, TRACK_PRESETS } from './config.js';
import { getItemMeta } from './item-system.js';
import { formatOrdinal, formatRaceTime } from './race-state.js';

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawGlassPanel(ctx, x, y, w, h, r = 14, borderColor = 'rgba(255,255,255,0.22)', alpha = 0.82) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = `rgba(10, 20, 38, ${alpha})`;
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();
}

function drawItemIcon(ctx, itemId, cx, cy, size) {
  const meta = getItemMeta(itemId);
  if (!meta) return;
  ctx.save();
  ctx.translate(cx, cy);

  if (itemId === 'TURBO_CELL') {
    ctx.fillStyle = '#00E5FF';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(4, -size * 0.56);
    ctx.lineTo(-size * 0.36, size * 0.06);
    ctx.lineTo(-2, size * 0.06);
    ctx.lineTo(-8, size * 0.56);
    ctx.lineTo(size * 0.38, -size * 0.08);
    ctx.lineTo(3, -size * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (itemId === 'SEEKER_BOLT') {
    ctx.fillStyle = '#FF2E93';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFD60A';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemId === 'SLIME_POD') {
    ctx.fillStyle = '#A3E635';
    ctx.strokeStyle = '#ECFCCB';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 4, size * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-8, -4, size * 0.12, 0, Math.PI * 2);
    ctx.fill();
  } else if (itemId === 'AEGIS_DOME') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6;
      const px = Math.cos(a) * size * 0.48;
      const py = Math.sin(a) * size * 0.48;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (itemId === 'OVERDRIVE_SURGE') {
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? size * 0.52 : size * 0.24;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawCircuitMinimap(ctx, state, x, y, boxSize) {
  const { track, karts } = state;
  drawGlassPanel(ctx, x, y, boxSize, boxSize, 18, 'rgba(255, 255, 255, 0.28)');

  const pad = 26;
  const inner = boxSize - pad * 2;
  const mapX = (pt) => x + pad + pt.x * inner;
  const mapY = (pt) => y + pad + pt.y * inner;

  // Main track outer outline & asphalt fill
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  track.mapPoints.forEach((pt, idx) => {
    const px = mapX(pt);
    const py = mapY(pt);
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 11;
  ctx.stroke();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 7;
  ctx.stroke();

  // Golden dashed shortcut arcs on the minimap with bright outer glow so shortcuts read even when shrunk
  for (const sc of track.shortcuts) {
    const pStart = track.mapPoints[sc.startIndex];
    const pEnd = track.mapPoints[sc.endIndex % track.segmentCount];
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 224, 102, 0.35)';
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(mapX(pStart), mapY(pStart));
    ctx.lineTo(mapX(pEnd), mapY(pEnd));
    ctx.stroke();

    ctx.strokeStyle = '#FFE066';
    ctx.lineWidth = 4.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(mapX(pStart), mapY(pStart));
    ctx.lineTo(mapX(pEnd), mapY(pEnd));
    ctx.stroke();
    ctx.restore();
  }

  // Checkered start/finish marker on minimap
  const fin = track.mapPoints[track.finishSegment ?? 16];
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(mapX(fin) - 7, mapY(fin) - 4, 14, 8);
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(mapX(fin) - 7, mapY(fin) - 4, 7, 4);
  ctx.fillRect(mapX(fin), mapY(fin), 7, 4);

  // Plot all 6 karts in their vivid distinct colours with clean pack fan-out so every dot stays visible
  const ordered = [...karts].sort((a, b) => (a.driver.isPlayer ? 1 : b.driver.isPlayer ? -1 : 0));
  for (const kart of ordered) {
    const segIdx = Math.floor(kart.z / 200) % track.segmentCount;
    const pt = track.mapPoints[segIdx];
    const nextPt = track.mapPoints[(segIdx + 4) % track.segmentCount];
    const tx = nextPt.x - pt.x;
    const ty = nextPt.y - pt.y;
    const len = Math.hypot(tx, ty) || 1;
    const ux = tx / len;
    const uy = ty / len;
    const nx = -uy;
    const ny = ux;
    // Fan out closely bunched starting grid dots slightly along both track tangent & normal
    const gridSpread = state.mode === 'countdown' || state.mode === 'title'
      ? (2.5 - kart.rank) * 5.2
      : 0;
    const lateralPx = kart.x * (state.mode === 'countdown' ? 11.5 : 7.0);
    const px = mapX(pt) + nx * lateralPx + ux * gridSpread;
    const py = mapY(pt) + ny * lateralPx + uy * gridSpread;
    const r = kart.driver.isPlayer ? 6.2 : 4.9;

    ctx.fillStyle = kart.driver.bodyColor;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = kart.driver.isPlayer ? '#FFE066' : '#FFFFFF';
    ctx.lineWidth = kart.driver.isPlayer ? 2.4 : 1.6;
    ctx.stroke();
  }

  // Subtle minimap caption
  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.font = '800 11px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CIRCUIT · GOLD = SHORTCUT', x + boxSize * 0.5, y + boxSize - 10);
  ctx.restore();
}

function registerButton(state, id, x, y, w, h) {
  state.uiHitBoxes.push({ id, x, y, w, h });
}

function drawButton(ctx, state, id, x, y, w, h, label, bgColor, textColor = '#0F172A', sublabel = '') {
  registerButton(state, id, x, y, w, h);
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 14);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = '900 20px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w * 0.5, y + (sublabel ? h * 0.4 : h * 0.52));

  if (sublabel) {
    ctx.font = '700 12px "Segoe UI", sans-serif';
    ctx.fillStyle = textColor === '#0F172A' ? 'rgba(15, 23, 42, 0.75)' : 'rgba(255, 255, 255, 0.85)';
    ctx.fillText(sublabel, x + w * 0.5, y + h * 0.72);
  }
  ctx.restore();
}

export function renderHudOverlay(ctx, state, audio) {
  state.uiHitBoxes = [];
  const { player } = state;

  // Title screen track selector overlay over live animated starting grid
  if (state.mode === 'title') {
    renderTitleOverlay(ctx, state);
    return;
  }

  // Clean celebration finish view without cluttered racing HUD boxes
  if (state.mode === 'finished') {
    renderFinishPodium(ctx, state);
    return;
  }

  // --- TOP-LEFT: Bold Race Rank & Circuit Name ---
  drawGlassPanel(ctx, 22, 18, 198, 96, 16, 'rgba(255, 224, 102, 0.55)');
  const rankColor = player.rank === 1
    ? '#FFD60A'
    : player.rank === 2
      ? '#7DD3FC'
      : player.rank === 3
        ? '#FB923C'
        : '#FFFFFF';
  ctx.fillStyle = rankColor;
  ctx.font = '900 46px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(formatOrdinal(player.rank), 38, 70);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '800 22px "Segoe UI", sans-serif';
  ctx.fillText(`/ ${state.karts.length}`, 136, 70);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '800 13px "Segoe UI", sans-serif';
  ctx.fillText(state.track.preset.name, 38, 98);

  // --- TOP-CENTER: Clickable Item Slot ---
  const slotW = 132;
  const slotH = 104;
  const slotX = CANVAS_WIDTH * 0.5 - slotW * 0.5;
  const slotY = 16;
  const displayItem = player.rouletteTimer > 0
    ? ['TURBO_CELL', 'SEEKER_BOLT', 'SLIME_POD', 'AEGIS_DOME', 'OVERDRIVE_SURGE'][
      Math.floor(state.raceTime * 18) % 5
    ]
    : player.heldItem;
  const itemMeta = getItemMeta(displayItem);
  drawGlassPanel(ctx, slotX, slotY, slotW, slotH, 18, itemMeta ? itemMeta.color : 'rgba(255,255,255,0.28)');
  registerButton(state, 'use_item', slotX, slotY, slotW, slotH);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '800 11px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ITEM [E]', CANVAS_WIDTH * 0.5, slotY + 17);

  if (displayItem) {
    drawItemIcon(ctx, displayItem, CANVAS_WIDTH * 0.5, slotY + 52, 48);
    ctx.fillStyle = itemMeta.color;
    ctx.font = '900 13px "Segoe UI", sans-serif';
    ctx.fillText(itemMeta.shortLabel, CANVAS_WIDTH * 0.5, slotY + 93);
  } else {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.font = '900 28px "Segoe UI", sans-serif';
    ctx.fillText('?', CANVAS_WIDTH * 0.5, slotY + 64);
    ctx.font = '700 11px "Segoe UI", sans-serif';
    ctx.fillText('GRAB CRATE', CANVAS_WIDTH * 0.5, slotY + 92);
  }

  // --- TOP-RIGHT: Lap Counter, Race Timer, Audio & Pause Buttons ---
  drawGlassPanel(ctx, CANVAS_WIDTH - 266, 18, 244, 96, 16, 'rgba(0, 229, 255, 0.45)');
  ctx.fillStyle = player.lap === TOTAL_LAPS ? '#FF4D6D' : '#00E5FF';
  ctx.font = '900 32px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)} / ${TOTAL_LAPS}`, CANVAS_WIDTH - 248, 56);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 20px "Consolas", "Segoe UI", monospace';
  ctx.fillText(formatRaceTime(state.raceTime), CANVAS_WIDTH - 248, 84);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 12px "Segoe UI", sans-serif';
  ctx.fillText(
    player.bestLapTime ? `BEST ${formatRaceTime(player.bestLapTime)}` : '3 LAPS · GRAND PRIX',
    CANVAS_WIDTH - 248,
    104,
  );

  // Small clickable Mute [M] and Pause [P] icon pills
  drawGlassPanel(ctx, CANVAS_WIDTH - 96, 122, 74, 30, 9, 'rgba(255,255,255,0.22)');
  registerButton(state, 'toggle_mute', CANVAS_WIDTH - 96, 122, 74, 30);
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '800 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(audio && audio.muted ? 'SFX OFF' : 'SFX ON', CANVAS_WIDTH - 59, 141);

  drawGlassPanel(ctx, CANVAS_WIDTH - 178, 122, 74, 30, 9, 'rgba(255,255,255,0.22)');
  registerButton(state, 'toggle_pause', CANVAS_WIDTH - 178, 122, 74, 30);
  ctx.fillStyle = '#E2E8F0';
  ctx.fillText('PAUSE', CANVAS_WIDTH - 141, 141);

  // --- BOTTOM-LEFT: Speedometer & Intentional Drift / Boost Charge Gauge (zero overlap!) ---
  const spW = 296;
  const spH = 122;
  const spX = 22;
  const spY = CANVAS_HEIGHT - spH - 18;
  drawGlassPanel(ctx, spX, spY, spW, spH, 16, 'rgba(255,255,255,0.26)');

  const kmh = Math.round((player.speed / PHYSICS.maxSpeed) * 165);
  const speedColor = player.overdriveTimer > 0
    ? '#FACC15'
    : player.boostTimer > 0 && player.speed > 500
      ? '#00E5FF'
      : '#FFFFFF';
  ctx.fillStyle = speedColor;
  ctx.font = '900 44px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(String(kmh).padStart(3, '0'), spX + 16, spY + 56);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '800 15px "Segoe UI", sans-serif';
  ctx.fillText('KM/H', spX + 106, spY + 56);

  // Separate status badge pill cleanly positioned on the upper-right of the speed card
  let statusChip = 'GRIP LINE';
  let chipColor = '#94A3B8';
  if (state.mode === 'countdown') {
    statusChip = player.revving ? 'REV READY' : 'ON GRID';
    chipColor = '#FFD60A';
  } else if (player.overdriveTimer > 0) {
    statusChip = 'OVERDRIVE!';
    chipColor = '#FACC15';
  } else if (player.boostTimer > 0) {
    statusChip = player.boostTier >= 2 ? 'SUPER BOOST' : 'TURBO BOOST';
    chipColor = '#00E5FF';
  } else if (player.drifting) {
    statusChip = player.driftTier >= 2 ? 'SUPER DRIFT' : player.driftTier === 1 ? 'BLUE DRIFT' : 'DRIFTING';
    chipColor = player.driftTier >= 2 ? '#FF8C00' : '#00E5FF';
  } else if (player.onShortcut) {
    statusChip = 'SHORTCUT!';
    chipColor = '#FFE066';
  }

  ctx.save();
  roundRectPath(ctx, spX + 166, spY + 14, 116, 26, 8);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.fill();
  ctx.strokeStyle = chipColor;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = chipColor;
  ctx.font = '900 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(statusChip, spX + 224, spY + 28);
  ctx.restore();

  // Drift / Boost / Rev charge bar
  const barX = spX + 16;
  const barY = spY + 72;
  const barW = spW - 32;
  const barH = 16;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  roundRectPath(ctx, barX, barY, barW, barH, 8);
  ctx.fill();

  const fillFrac = state.mode === 'countdown'
    ? (player.revving ? 0.72 : 0.12)
    : player.boostTimer > 0
      ? Math.min(1, player.boostTimer / 1.65)
      : player.drifting
        ? Math.min(1, player.driftCharge / PHYSICS.driftTier2Time)
        : Math.min(1, player.speed / PHYSICS.maxSpeed) * 0.45;
  const fillCol = state.mode === 'countdown'
    ? '#FFD60A'
    : player.boostTimer > 0
      ? '#00E5FF'
      : player.driftTier >= 2
        ? '#FF7A00'
        : player.driftTier === 1
          ? '#00D9FF'
          : '#38BDF8';
  if (fillFrac > 0.01) {
    ctx.fillStyle = fillCol;
    roundRectPath(ctx, barX + 2, barY + 2, (barW - 4) * fillFrac, barH - 4, 6);
    ctx.fill();
  }

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '700 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('WASD/↑↓←→ Drive · SHIFT Drift · E Item', spX + 16, spY + 108);

  // --- BOTTOM-RIGHT: Live Closed-Loop Circuit Minimap ---
  drawCircuitMinimap(ctx, state, CANVAS_WIDTH - 210, CANVAS_HEIGHT - 210, 188);

  // --- PRE-IMPACT WARNING BANNER FOR PLAYER ---
  if (player.incomingWarning > 0 && state.mode === 'racing') {
    const warnX = CANVAS_WIDTH * 0.5 - 170;
    const warnY = 132;
    drawGlassPanel(ctx, warnX, warnY, 340, 42, 12, '#FF1744');
    ctx.fillStyle = '#FF4D6D';
    ctx.font = '900 18px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ INCOMING SEEKER BOLT! ⚠', CANVAS_WIDTH * 0.5, warnY + 27);
  }

  // --- STARTING GRID COUNTDOWN CALLOUT (cleanly perched in open sky above the gantry!) ---
  if (state.mode === 'countdown') {
    const stageText = String(Math.max(1, Math.min(3, state.countdownStage)));
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 76px "Segoe UI", sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#0F172A';
    ctx.strokeText(stageText, CANVAS_WIDTH * 0.5, 166);
    ctx.fillStyle = state.countdownStage === 1 ? '#FFE066' : '#FF3B30';
    ctx.fillText(stageText, CANVAS_WIDTH * 0.5, 166);

    drawGlassPanel(ctx, CANVAS_WIDTH * 0.5 - 196, 212, 392, 30, 10, 'rgba(255, 224, 102, 0.7)', 0.90);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '800 13px "Segoe UI", sans-serif';
    ctx.fillText('HOLD W / ↑ AT "1" FOR LAUNCH BOOST!', CANVAS_WIDTH * 0.5, 228);
    ctx.restore();
  }

  // --- EVENT BANNER (GO! / FINAL LAP! / SHORTCUT!) ---
  if (state.bannerTimer > 0 && state.bannerText && state.mode === 'racing') {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 54px "Segoe UI", sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#0F172A';
    ctx.strokeText(state.bannerText, CANVAS_WIDTH * 0.5, 194);
    ctx.fillStyle = state.bannerColor;
    ctx.fillText(state.bannerText, CANVAS_WIDTH * 0.5, 194);
    if (state.bannerSubtext) {
      ctx.font = '900 18px "Segoe UI", sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeText(state.bannerSubtext, CANVAS_WIDTH * 0.5, 236);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(state.bannerSubtext, CANVAS_WIDTH * 0.5, 236);
    }
    ctx.restore();
  }

  // --- PAUSE OVERLAY ---
  if (state.mode === 'paused') {
    ctx.fillStyle = 'rgba(6, 12, 24, 0.62)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    drawGlassPanel(ctx, CANVAS_WIDTH * 0.5 - 220, 240, 440, 290, 22, '#00E5FF');
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 38px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RACE PAUSED', CANVAS_WIDTH * 0.5, 305);
    drawButton(ctx, state, 'resume_race', CANVAS_WIDTH * 0.5 - 140, 345, 280, 52, 'RESUME RACE', '#00F59B');
    drawButton(ctx, state, 'restart_race', CANVAS_WIDTH * 0.5 - 140, 412, 280, 48, 'RESTART', '#FFD60A');
    drawButton(ctx, state, 'back_title', CANVAS_WIDTH * 0.5 - 140, 472, 280, 42, 'TRACK SELECT', '#334155', '#FFFFFF');
  }

  // --- VICTORY / FINISH PODIUM OVERLAY ---
  if (state.mode === 'finished') {
    renderFinishPodium(ctx, state);
  }
}

function renderTitleOverlay(ctx, state) {
  // Subtle top vignette so live coastal starting grid remains vibrant underneath
  const shade = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
  shade.addColorStop(0, 'rgba(7, 17, 34, 0.78)');
  shade.addColorStop(0.45, 'rgba(7, 17, 34, 0.35)');
  shade.addColorStop(1, 'rgba(7, 17, 34, 0.72)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '900 66px "Segoe UI", sans-serif';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#0F172A';
  ctx.strokeText('SUNCREST KART GP', CANVAS_WIDTH * 0.5, 118);
  const titleGrad = ctx.createLinearGradient(0, 62, 0, 128);
  titleGrad.addColorStop(0, '#FFF8B8');
  titleGrad.addColorStop(0.55, '#FFD60A');
  titleGrad.addColorStop(1, '#FF6B00');
  ctx.fillStyle = titleGrad;
  ctx.fillText('SUNCREST KART GP', CANVAS_WIDTH * 0.5, 118);

  ctx.fillStyle = '#E0F2FE';
  ctx.font = '800 18px "Segoe UI", sans-serif';
  ctx.fillText('DRIFT FOR BOOST · HIT SHORTCUTS · USE COMEBACK ITEMS · WIN 3 LAPS', CANVAS_WIDTH * 0.5, 156);
  ctx.restore();

  // 3 Selectable Original Circuit Cards
  const cardW = 310;
  const cardH = 148;
  const gap = 26;
  const startX = CANVAS_WIDTH * 0.5 - (cardW * 3 + gap * 2) * 0.5;
  const cardY = 212;

  TRACK_PRESETS.forEach((preset, idx) => {
    const cx = startX + idx * (cardW + gap);
    const selected = state.trackIndex === idx;
    drawGlassPanel(
      ctx,
      cx,
      cardY,
      cardW,
      cardH,
      18,
      selected ? '#FFD60A' : 'rgba(255,255,255,0.25)',
    );
    registerButton(state, `select_track_${idx}`, cx, cardY, cardW, cardH);

    // Theme preview color bar
    ctx.fillStyle = preset.theme.skyMid;
    roundRectPath(ctx, cx + 14, cardY + 14, cardW - 28, 22, 8);
    ctx.fill();
    ctx.fillStyle = preset.theme.rumbleA;
    ctx.fillRect(cx + 22, cardY + 21, 56, 8);
    ctx.fillStyle = preset.theme.rumbleB;
    ctx.fillRect(cx + 78, cardY + 21, 56, 8);

    ctx.fillStyle = selected ? '#FFD60A' : '#FFFFFF';
    ctx.font = '900 22px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${idx + 1}. ${preset.name}`, cx + 18, cardY + 68);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '700 13px "Segoe UI", sans-serif';
    ctx.fillText(preset.subtitle, cx + 18, cardY + 94);

    ctx.fillStyle = '#00F5D4';
    ctx.font = '800 12px "Segoe UI", sans-serif';
    ctx.fillText(`2 SHORTCUTS · ${preset.difficulty}`, cx + 18, cardY + 124);
  });

  // Prominent START RACE CTA button
  drawButton(
    ctx,
    state,
    'start_race',
    CANVAS_WIDTH * 0.5 - 165,
    404,
    330,
    68,
    'START GRAND PRIX',
    '#00F59B',
    '#071426',
    'PRESS ENTER OR CLICK TO RACE',
  );

  // Compact controls legend bar at bottom
  drawGlassPanel(ctx, CANVAS_WIDTH * 0.5 - 430, CANVAS_HEIGHT - 86, 860, 56, 14, 'rgba(255,255,255,0.22)');
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '800 14px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'KEYBOARD: W/↑ Gas · A/D Steer · SHIFT/SPACE Drift Hop · E/F Use Item    |    MOUSE: Hold Track to Steer · Right-Click Drift · Click Item Slot',
    CANVAS_WIDTH * 0.5,
    CANVAS_HEIGHT - 53,
  );
}

function renderFinishPodium(ctx, state) {
  const { player } = state;
  const won = player.rank === 1;
  const panelW = 688;
  const panelH = 408;
  const px = CANVAS_WIDTH * 0.5 - panelW * 0.5;
  const py = 22;

  // Festive falling confetti framing the sides & sky (drawn behind scoreboard so text stays ultra-crisp)
  for (const c of state.finishConfetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size * 0.5, -c.size * 0.28, c.size, c.size * 0.56);
    ctx.restore();
  }

  // Compact top-left finish lap pill + bottom-right live circuit minimap
  drawGlassPanel(ctx, 22, 22, 224, 72, 14, '#FFD60A');
  ctx.fillStyle = '#FFD60A';
  ctx.font = '900 26px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('FINISH · 3 / 3', 38, 56);
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '800 13px "Segoe UI", sans-serif';
  ctx.fillText(state.track.preset.name, 38, 80);

  drawCircuitMinimap(ctx, state, CANVAS_WIDTH - 208, CANVAS_HEIGHT - 208, 186);

  // Elevated, opaque podium leaderboard leaving the lower screen clear for the victorious kart crossing first!
  drawGlassPanel(ctx, px, py, panelW, panelH, 22, won ? '#FFD60A' : '#38BDF8', 0.96);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#FFD60A' : '#7DD3FC';
  ctx.font = '900 40px "Segoe UI", sans-serif';
  ctx.fillText(
    won ? '1ST PLACE · VICTORY!' : `${formatOrdinal(player.rank)} PLACE · FINISH!`,
    CANVAS_WIDTH * 0.5,
    py + 48,
  );

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '800 14px "Segoe UI", sans-serif';
  ctx.fillText(
    `TOTAL ${formatRaceTime(player.finishTime)}  ·  BEST LAP ${formatRaceTime(player.bestLapTime)}  ·  DRIFTS ${player.perfectDrifts}  ·  SHORTCUTS ${player.shortcutsUsed}`,
    CANVAS_WIDTH * 0.5,
    py + 76,
  );

  // Full 6-driver classification table
  const sorted = [...state.karts].sort((a, b) => a.rank - b.rank);
  const tableTop = py + 94;
  const rowH = 36;

  sorted.forEach((kart, idx) => {
    const ry = tableTop + idx * (rowH + 4);
    const isMe = kart.driver.isPlayer;
    roundRectPath(ctx, px + 30, ry, panelW - 60, rowH, 9);
    ctx.fillStyle = isMe ? 'rgba(255, 214, 10, 0.24)' : 'rgba(15, 23, 42, 0.68)';
    ctx.fill();
    ctx.strokeStyle = isMe ? '#FFD60A' : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = isMe ? 2.2 : 1.1;
    ctx.stroke();

    ctx.fillStyle = idx === 0 ? '#FFD60A' : idx === 1 ? '#CBD5E1' : idx === 2 ? '#FB923C' : '#94A3B8';
    ctx.font = '900 18px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(formatOrdinal(kart.rank), px + 46, ry + 24);

    ctx.fillStyle = kart.driver.bodyColor;
    roundRectPath(ctx, px + 106, ry + 8, 22, 20, 5);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = isMe ? '#FFFBEB' : '#F1F5F9';
    ctx.font = '900 16px "Segoe UI", sans-serif';
    ctx.fillText(
      `#${kart.driver.number} ${kart.driver.name}${isMe ? ' (YOU)' : ''}`,
      px + 142,
      ry + 24,
    );

    const leaderTime = sorted[0].finishTime ?? player.finishTime;
    const gap = idx === 0 ? formatRaceTime(kart.finishTime) : `+${(kart.finishTime - leaderTime).toFixed(2)}s`;
    ctx.fillStyle = idx === 0 ? '#00F59B' : '#CBD5E1';
    ctx.font = '800 16px "Consolas", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(gap, px + panelW - 46, ry + 24);
  });
  ctx.restore();

  // Interactive Post-Race Action Buttons
  const btnY = py + panelH - 58;
  drawButton(ctx, state, 'restart_race', px + 42, btnY, 190, 44, 'PLAY AGAIN', '#00F59B');
  drawButton(ctx, state, 'next_track', px + 249, btnY, 190, 44, 'NEXT TRACK', '#FFD60A');
  drawButton(ctx, state, 'back_title', px + 456, btnY, 190, 44, 'TRACKS', '#38BDF8');
}
