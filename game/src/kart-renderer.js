// Multi-angle procedural arcade kart renderer with steering yaw, drift tilt,
// exact 360-degree spin-out visuals, two-tier drift sparks, boost exhaust
// plumes, Aegis shield dome, rival color tags, and pre-impact warning badges.

import { formatOrdinal } from './race-state.js';

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawStar(ctx, cx, cy, outerR, innerR, points = 5) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawDriftTireMarksAndSparks(ctx, s, kart, time) {
  const dir = kart.driftDir || 1;
  const tier = kart.driftTier;

  // Dual dark skid mark wedges + tire smoke puffs trailing behind rear tires
  ctx.save();
  ctx.fillStyle = 'rgba(15, 18, 26, 0.56)';
  for (const wx of [-42, 42]) {
    ctx.beginPath();
    ctx.moveTo(wx * s - 9 * s, 4 * s);
    ctx.lineTo(wx * s + 9 * s, 4 * s);
    ctx.lineTo(wx * s - dir * 56 * s + 15 * s, 38 * s);
    ctx.lineTo(wx * s - dir * 56 * s - 15 * s, 38 * s);
    ctx.closePath();
    ctx.fill();
  }
  // Light drift smoke puffs
  ctx.fillStyle = 'rgba(241, 245, 249, 0.36)';
  for (const wx of [-44, 44]) {
    ctx.beginPath();
    ctx.arc((wx - dir * 18) * s, -4 * s, 14 * s, 0, Math.PI * 2);
    ctx.arc((wx - dir * 32) * s, -11 * s, 10 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Electric blue (Tier 1) or blazing orange-gold (Tier 2) sparks from rear tires
  if (tier <= 0) return;
  const outerColor = tier >= 2 ? '#FF5500' : '#00D9FF';
  const midColor = tier >= 2 ? '#FFE066' : '#A5F3FC';
  const sparkCount = tier >= 2 ? 10 : 7;
  for (const wheelX of [-44, 44]) {
    ctx.save();
    ctx.translate(wheelX * s, -4 * s);
    // Glowing spark base flare
    const flare = ctx.createRadialGradient(0, 0, 2 * s, 0, 0, (tier >= 2 ? 32 : 22) * s);
    flare.addColorStop(0, '#FFFFFF');
    flare.addColorStop(0.45, midColor);
    flare.addColorStop(1, 'rgba(255, 120, 0, 0)');
    ctx.fillStyle = flare;
    ctx.beginPath();
    ctx.arc(0, 0, (tier >= 2 ? 32 : 22) * s, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < sparkCount; i++) {
      const phase = time * 24 + i * 1.15 + wheelX;
      const spreadX = -dir * (16 + ((Math.sin(phase) * 0.5 + 0.5) * 48));
      const spreadY = -(8 + ((Math.cos(phase * 1.3) * 0.5 + 0.5) * 38));
      const len = (tier >= 2 ? 22 : 15) * s;
      ctx.strokeStyle = i % 2 === 0 ? outerColor : midColor;
      ctx.lineWidth = (tier >= 2 ? 5.2 : 3.6) * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(spreadX * s, spreadY * s);
      ctx.stroke();

      if (i % 2 === 0) {
        ctx.fillStyle = '#FFFFFF';
        drawStar(ctx, spreadX * s, spreadY * s, len * 0.48, len * 0.2, 4);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function drawExhaustBoostPlumes(ctx, s, kart, time) {
  const isOverdrive = kart.overdriveTimer > 0;
  const tier = isOverdrive ? 3 : kart.boostTier;
  const outer = tier >= 3 ? '#FACC15' : tier >= 2 ? '#00E5FF' : '#FF7A00';
  const inner = tier >= 3 ? '#FFFBEB' : tier >= 2 ? '#E0FBFF' : '#FFF3B0';
  const flicker = 0.85 + Math.sin(time * 52) * 0.18;
  const flameLen = (tier >= 3 ? 52 : tier >= 2 ? 42 : 30) * s * flicker;

  for (const px of [-20, 20]) {
    ctx.save();
    ctx.translate(px * s, -20 * s);
    // Outer bright glow plume
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.moveTo(-9 * s, 0);
    ctx.lineTo(9 * s, 0);
    ctx.lineTo(0, flameLen);
    ctx.closePath();
    ctx.fill();

    // Inner white-hot core
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.moveTo(-4.5 * s, 0);
    ctx.lineTo(4.5 * s, 0);
    ctx.lineTo(0, flameLen * 0.68);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export function drawKartSprite(ctx, kart, screenX, screenY, scale, time, options = {}) {
  const s = scale;
  if (s < 0.04) return;

  const { driver } = kart;
  const isPlayerView = Boolean(options.isPlayerView);

  // Brief blink during post-hit invulnerability
  const blinkAlpha = kart.invulnTimer > 0 && kart.spinTimer <= 0 && Math.floor(time * 18) % 2 === 0
    ? 0.58
    : 1.0;

  ctx.save();
  ctx.translate(screenX, screenY);
  ctx.globalAlpha = blinkAlpha;

  // Ground contact shadow (shrinks slightly during drift hop)
  const hopOffset = (kart.hopHeight || 0) * s * 0.72;
  const shadowScale = Math.max(0.72, 1 - (kart.hopHeight || 0) / 140);
  ctx.fillStyle = 'rgba(7, 15, 28, 0.42)';
  ctx.beginPath();
  ctx.ellipse(0, 2 * s, 60 * s * shadowScale, 15 * s * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Compute combined visual yaw (steering/drift + exact single-spin 0..2PI rotation)
  const spinSin = Math.sin(kart.spinAngle || 0);
  const spinCos = Math.cos(kart.spinAngle || 0);
  const effectiveYaw = kart.spinTimer > 0
    ? spinSin * 0.95
    : Math.max(-0.85, Math.min(0.85, kart.visualYaw || 0));
  const facingFront = kart.spinTimer > 0 && spinCos < -0.15;

  // Drift sparks behind wheels before drawing main chassis
  if (kart.drifting && kart.spinTimer <= 0) {
    drawDriftTireMarksAndSparks(ctx, s, kart, time);
  }

  // Apply hop elevation and slight engine vibration / drift body roll
  const vibeY = kart.speed > 500 ? Math.sin(time * 42 + kart.gridIndex) * 1.1 * s : 0;
  ctx.translate(0, -hopOffset + vibeY);
  ctx.rotate(effectiveYaw * 0.14);

  const shiftX = effectiveYaw * 16 * s;

  // Front wheels (slightly narrower & peeking out during yaw)
  ctx.fillStyle = '#141923';
  drawRoundedRect(ctx, -46 * s + shiftX * 0.9, -40 * s, 18 * s, 24 * s, 5 * s);
  ctx.fill();
  drawRoundedRect(ctx, 28 * s + shiftX * 0.9, -40 * s, 18 * s, 24 * s, 5 * s);
  ctx.fill();

  // Underbody chassis plate
  ctx.fillStyle = '#1E2533';
  drawRoundedRect(ctx, -46 * s, -22 * s, 92 * s, 20 * s, 7 * s);
  ctx.fill();

  // Wide rear racing slick tires with rolling tread band
  const treadShift = ((Math.sin(kart.wheelPhase || 0) * 0.5 + 0.5) * 10 - 5) * s;
  for (const wx of [-54, 30]) {
    ctx.fillStyle = '#111620';
    drawRoundedRect(ctx, wx * s, -32 * s, 24 * s, 32 * s, 6 * s);
    ctx.fill();
    ctx.strokeStyle = '#2B3548';
    ctx.lineWidth = Math.max(1, 2 * s);
    ctx.stroke();

    // Rolling tire highlight stripes
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect((wx + 3) * s, (-20 * s) + treadShift * 0.45, 18 * s, 3.2 * s);

    // Metallic rim lip on outer side
    ctx.fillStyle = driver.accentColor;
    const rimX = wx < 0 ? (wx + 2) * s : (wx + 18) * s;
    ctx.fillRect(rimX, -22 * s, 4 * s, 12 * s);
  }

  // Side pods & sculpted body shell in vivid driver colour
  ctx.fillStyle = driver.trimColor;
  drawRoundedRect(ctx, -40 * s + shiftX * 0.25, -42 * s, 80 * s, 29 * s, 10 * s);
  ctx.fill();

  ctx.fillStyle = driver.bodyColor;
  drawRoundedRect(ctx, -37 * s + shiftX * 0.35, -49 * s, 74 * s, 31 * s, 11 * s);
  ctx.fill();

  // Center double racing stripes for crisp colour identity
  ctx.fillStyle = driver.accentColor;
  ctx.fillRect(-9 * s + shiftX * 0.4, -49 * s, 6 * s, 30 * s);
  ctx.fillRect(3 * s + shiftX * 0.4, -49 * s, 6 * s, 30 * s);

  // Gloss specular highlight across upper cowling
  ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
  drawRoundedRect(ctx, -30 * s + shiftX * 0.4, -47 * s, 60 * s, 8 * s, 4 * s);
  ctx.fill();

  // Nose cone (visible peeking above cowl or facing camera when spinning front-on)
  ctx.fillStyle = driver.bodyColor;
  ctx.beginPath();
  ctx.moveTo(-24 * s + shiftX * 0.75, -47 * s);
  ctx.lineTo(24 * s + shiftX * 0.75, -47 * s);
  ctx.lineTo(15 * s + shiftX * 1.05, -60 * s);
  ctx.lineTo(-15 * s + shiftX * 1.05, -60 * s);
  ctx.closePath();
  ctx.fill();

  // Driver torso & racing jacket
  ctx.fillStyle = '#1B2434';
  drawRoundedRect(ctx, -18 * s + shiftX * 0.25, -68 * s, 36 * s, 24 * s, 9 * s);
  ctx.fill();
  ctx.fillStyle = driver.bodyColor;
  drawRoundedRect(ctx, -15 * s + shiftX * 0.25, -66 * s, 30 * s, 14 * s, 6 * s);
  ctx.fill();

  // Driver helmet leaning slightly into turns
  const headX = shiftX * 0.48;
  const headY = -80 * s;
  ctx.fillStyle = driver.helmetColor;
  ctx.beginPath();
  ctx.arc(headX, headY, 17 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = Math.max(1, 2.2 * s);
  ctx.stroke();

  // Helmet racing stripe or visor depending on spin orientation
  if (facingFront) {
    ctx.fillStyle = driver.visorColor;
    drawRoundedRect(ctx, headX - 13 * s, headY - 5 * s, 26 * s, 10 * s, 5 * s);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fillRect(headX - 9 * s, headY - 3 * s, 9 * s, 3 * s);
  } else {
    // Rear helmet vent + side visor wrap
    ctx.fillStyle = driver.visorColor;
    ctx.beginPath();
    ctx.arc(headX + effectiveYaw * 9 * s, headY - 1 * s, 11 * s, -0.45, 0.45);
    ctx.lineWidth = 6 * s;
    ctx.strokeStyle = driver.visorColor;
    ctx.stroke();

    ctx.fillStyle = driver.bodyColor;
    ctx.fillRect(headX - 3 * s, headY - 16 * s, 6 * s, 26 * s);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.beginPath();
    ctx.ellipse(headX - 5 * s, headY - 8 * s, 5 * s, 3 * s, -0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rear chrome twin exhaust pipes (when facing away)
  if (!facingFront) {
    for (const ex of [-20, 20]) {
      ctx.fillStyle = '#94A3B8';
      ctx.beginPath();
      ctx.arc(ex * s, -22 * s, 7 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(ex * s, -22 * s, 4.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Elevated rear aero spoiler wing with number badge
  if (!facingFront) {
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(-26 * s, -54 * s, 5 * s, 15 * s);
    ctx.fillRect(21 * s, -54 * s, 5 * s, 15 * s);

    ctx.fillStyle = driver.bodyColor;
    drawRoundedRect(ctx, -38 * s, -61 * s, 76 * s, 13 * s, 4 * s);
    ctx.fill();
    ctx.strokeStyle = driver.accentColor;
    ctx.lineWidth = Math.max(1, 2 * s);
    ctx.stroke();

    // Wing endplates
    ctx.fillStyle = driver.accentColor;
    ctx.fillRect(-41 * s, -63 * s, 5 * s, 17 * s);
    ctx.fillRect(36 * s, -63 * s, 5 * s, 17 * s);

    // High-contrast racing number plate in center of rear wing
    if (s >= 0.35) {
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, -14 * s, -60 * s, 28 * s, 11 * s, 3 * s);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.font = `900 ${Math.max(8, Math.round(10.5 * s))}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(driver.number, 0, -54 * s);
    }
  }

  // Active boost / overdrive exhaust flames, or small launch rev sparks on starting grid
  if ((kart.boostTimer > 0 || kart.overdriveTimer > 0) && !facingFront) {
    drawExhaustBoostPlumes(ctx, s, kart, time);
  } else if (kart.revving && !facingFront) {
    for (const px of [-20, 20]) {
      ctx.fillStyle = '#FFD60A';
      ctx.beginPath();
      ctx.arc(px * s, -16 * s, 5.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(px * s, -16 * s, 2.8 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Overdrive golden speed aura ring
  if (kart.overdriveTimer > 0) {
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.ellipse(0, -42 * s, 64 * s, 52 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Aegis Dome hexagonal shield barrier
  if (kart.shieldTimer > 0) {
    const pulse = 0.94 + Math.sin(time * 12) * 0.06;
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = Math.max(1.5, 3.2 * s);
    ctx.beginPath();
    ctx.arc(0, -44 * s, 62 * s * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Spinning star halo when hit ("hits that spin you exactly once")
  if (kart.spinTimer > 0) {
    ctx.save();
    // Motion swirl ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = Math.max(1.5, 3 * s);
    ctx.beginPath();
    ctx.ellipse(0, -42 * s, 58 * s, 16 * s, 0, 0, Math.PI * 1.45);
    ctx.stroke();

    // 4 orbiting dizzy stars above helmet
    for (let i = 0; i < 4; i++) {
      const ang = time * 11 + (i * Math.PI) / 2;
      const sx = Math.cos(ang) * 32 * s;
      const sy = -106 * s + Math.sin(ang) * 9 * s;
      ctx.fillStyle = i % 2 === 0 ? '#FFE600' : '#FF4D6D';
      drawStar(ctx, sx, sy, 9 * s, 4 * s, 5);
      ctx.fill();
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = Math.max(0.8, 1.4 * s);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Readable pre-impact warning indicator above locked target
  if (kart.incomingWarning > 0 && s >= 0.22) {
    const pulse = 1 + Math.sin(time * 24) * 0.14;
    ctx.save();
    ctx.translate(0, -126 * s);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = '#FF1744';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.5, 2.5 * s);
    ctx.beginPath();
    ctx.moveTo(0, -18 * s);
    ctx.lineTo(18 * s, 14 * s);
    ctx.lineTo(-18 * s, 14 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.max(10, Math.round(18 * s))}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, 2 * s);
    ctx.restore();
  }

  // Compact colour-coded driver pill above rival karts so they read clearly at a glance
  if (!isPlayerView && s >= 0.24 && s <= 1.25 && kart.incomingWarning <= 0) {
    const pillY = -114 * s;
    const pillW = Math.max(54, 78 * s);
    const pillH = Math.max(16, 20 * s);
    ctx.save();
    ctx.fillStyle = 'rgba(11, 22, 40, 0.82)';
    drawRoundedRect(ctx, -pillW * 0.5, pillY - pillH * 0.5, pillW, pillH, pillH * 0.5);
    ctx.fill();
    ctx.strokeStyle = driver.bodyColor;
    ctx.lineWidth = Math.max(1.5, 2.2 * s);
    ctx.stroke();

    ctx.fillStyle = driver.bodyColor;
    ctx.beginPath();
    ctx.arc(-pillW * 0.5 + pillH * 0.5, pillY, pillH * 0.28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = `800 ${Math.max(9, Math.round(11 * s))}px "Segoe UI", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${formatOrdinal(kart.rank)} ${driver.name}`, -pillW * 0.5 + pillH * 0.92, pillY + 0.5);
    ctx.restore();
  }

  ctx.restore();
}
