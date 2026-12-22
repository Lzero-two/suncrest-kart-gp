// 2.5D super-scaler road & environment renderer using strict back-to-front
// Painter's ordering: sunlit coastal bay & beach shoreline, atmospheric
// mountains, seamless curbing and road segments, elevated shortcut boardwalks,
// glowing boost pads, checkered start/finish gantry, roadside landmarks,
// readable items/hazards with trails, and depth-sorted rival karts.

import {
  CAMERA_FOV,
  CAMERA_HEIGHT,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DRAW_DISTANCE,
  ROAD_WIDTH,
  SEGMENT_LENGTH,
} from './config.js';
import { drawKartSprite } from './kart-renderer.js';
import { findSegment, wrapZ } from './track-builder.js';

function drawQuad(ctx, x1, y1, w1, x2, y2, w2, fillStyle) {
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(x1 - w1, y1);
  ctx.lineTo(x2 - w2, y2);
  ctx.lineTo(x2 + w2, y2);
  ctx.lineTo(x1 + w1, y1);
  ctx.closePath();
  ctx.fill();
}

function drawPolygon(ctx, pts, fillStyle) {
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
  ctx.fill();
}

function projectPoint(point, camX, camY, camZ, cameraDepth, width, height) {
  point.camera.x = point.world.x - camX;
  point.camera.y = point.world.y - camY;
  point.camera.z = Math.max(1, point.world.z - camZ);
  const scale = cameraDepth / point.camera.z;
  point.screen.scale = scale;
  point.screen.x = width * 0.5 + scale * point.camera.x * width * 0.5;
  point.screen.y = height * 0.47 - scale * point.camera.y * height * 0.5;
  point.screen.w = scale * ROAD_WIDTH * width * 0.5;
}

function drawParallaxBackdrop(ctx, state, horizonY) {
  const { theme } = state.track.preset;
  const skyH = Math.max(240, Math.min(CANVAS_HEIGHT * 0.56, horizonY + 8));

  // Vivid multi-stop sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, skyH);
  skyGrad.addColorStop(0, theme.skyTop);
  skyGrad.addColorStop(0.56, theme.skyMid);
  skyGrad.addColorStop(1, theme.skyHorizon);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, skyH + 16);

  // Sun disk positioned gracefully clear of the centered top item box
  const sunX = 945 - (state.skyOffset * 260) % 240;
  const sunY = skyH * 0.34;
  const halo = ctx.createRadialGradient(sunX, sunY, 18, sunX, sunY, 165);
  halo.addColorStop(0, theme.sunColor);
  halo.addColorStop(0.32, theme.sunGlow);
  halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 165, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = theme.sunColor;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 42, 0, Math.PI * 2);
  ctx.fill();

  // Layered sunlit clouds
  const cloudScroll = -(state.skyOffset * 240);
  ctx.fillStyle = theme.propStyle === 'harbor' ? 'rgba(255, 190, 220, 0.22)' : 'rgba(255, 255, 255, 0.88)';
  for (let i = 0; i < 6; i++) {
    const cx = (((i * 270 + 80 + cloudScroll) % 1580) + 1580) % 1580 - 150;
    const cy = 68 + (i % 3) * 34;
    const r = 24 + (i % 2) * 10;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.9, cy - 7, r * 1.15, 0, Math.PI * 2);
    ctx.arc(cx + r * 1.95, cy + 2, r * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stylized striped Grand Prix hot-air balloons positioned clear of the sun disk
  const balloonColors = [
    ['#FF3B30', '#FFE066'],
    ['#00B4FF', '#FFFFFF'],
    ['#A855F7', '#F472B6'],
  ];
  const baseBalloons = [180, 465, 1145];
  for (let i = 0; i < 3; i++) {
    let bx = (((baseBalloons[i] - state.skyOffset * 260) % 1380) + 1380) % 1380 - 50;
    if (Math.abs(bx - sunX) < 115) bx += bx < sunX ? -130 : 130;
    const by = skyH * 0.34 + (i % 2) * 32 + Math.sin(state.raceTime * 1.2 + i) * 4;
    const [c1, c2] = balloonColors[i];
    ctx.save();
    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.ellipse(bx, by, 18, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.ellipse(bx, by, 7, 21.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(bx - 5, by + 20);
    ctx.lineTo(bx - 4, by + 27);
    ctx.moveTo(bx + 5, by + 20);
    ctx.lineTo(bx + 4, by + 27);
    ctx.stroke();
    ctx.fillStyle = '#92400E';
    ctx.fillRect(bx - 5, by + 27, 10, 7);
    ctx.restore();
  }

  // Atmospheric far mountain silhouette with sunlit ridge gradient
  const farScroll = -(state.skyOffset * 460);
  const farGrad = ctx.createLinearGradient(0, skyH - 140, 0, skyH);
  farGrad.addColorStop(0, theme.mountainFar);
  farGrad.addColorStop(1, theme.seaColor);
  ctx.fillStyle = farGrad;
  ctx.beginPath();
  ctx.moveTo(0, skyH + 6);
  for (let x = -120; x <= CANVAS_WIDTH + 180; x += 84) {
    const idx = Math.floor((x - farScroll) / 84);
    const peak = 48 + Math.abs(Math.sin(idx * 1.65)) * 78 + Math.abs(Math.cos(idx * 0.85)) * 28;
    ctx.lineTo(x, skyH - peak);
  }
  ctx.lineTo(CANVAS_WIDTH + 180, skyH + 6);
  ctx.closePath();
  ctx.fill();

  // Mid-ground verdant coastal headlands
  const nearScroll = -(state.skyOffset * 680);
  ctx.fillStyle = theme.mountainNear;
  ctx.beginPath();
  ctx.moveTo(0, skyH + 6);
  for (let x = -100; x <= CANVAS_WIDTH + 160; x += 68) {
    const idx = Math.floor((x - nearScroll) / 68);
    const h = 22 + Math.abs(Math.sin(idx * 2.1 + 1.1)) * 42;
    ctx.lineTo(x, skyH - h);
  }
  ctx.lineTo(CANVAS_WIDTH + 160, skyH + 6);
  ctx.closePath();
  ctx.fill();

  // Sparkling coastal bay ocean band along horizon with distant sailboats
  ctx.fillStyle = theme.seaColor;
  ctx.fillRect(0, skyH - 26, CANVAS_WIDTH, 36);
  ctx.fillStyle = theme.seaHighlight;
  for (let i = 0; i < 18; i++) {
    const sx = (((i * 88 - state.skyOffset * 620) % 1420) + 1420) % 1420 - 60;
    ctx.fillRect(sx, skyH - 18 + (i % 3) * 6, 38 + (i % 2) * 24, 2.5);
  }
  if (theme.propStyle === 'coastal') {
    for (let b = 0; b < 2; b++) {
      const bx = (((890 + b * 230 - state.skyOffset * 520) % 1360) + 1360) % 1360;
      const by = skyH - 8;
      // Clear curved hull + wide bright twin sails
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(bx, by - 22);
      ctx.lineTo(bx + 16, by - 4);
      ctx.lineTo(bx, by - 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFE066';
      ctx.beginPath();
      ctx.moveTo(bx - 2, by - 17);
      ctx.lineTo(bx - 12, by - 4);
      ctx.lineTo(bx - 2, by - 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.moveTo(bx - 14, by - 4);
      ctx.lineTo(bx + 18, by - 4);
      ctx.lineTo(bx + 13, by + 3);
      ctx.lineTo(bx - 10, by + 3);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawRoadsideProp(ctx, prop, x, y, spriteScale, roadHalfW, state) {
  const s = spriteScale;
  if (s < 0.04) return;
  const time = state.raceTime;

  if (prop.type === 'start_gantry') {
    // True perspective aspect ratio tied directly to projected roadHalfW so pillars always anchor cleanly on road edges
    const gs = roadHalfW / 460;
    if (gs < 0.08) return;
    const pillarW = Math.max(10, 30 * gs);
    const gantryH = 245 * gs;
    const topY = y - gantryH;
    const beamH = 54 * gs;
    const leftX = x - roadHalfW * 1.16;
    const rightX = x + roadHalfW * 1.16;
    const span = rightX - leftX + pillarW;

    // Steel truss support towers with red/white racing stripes anchored onto both road shoulders
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(leftX - pillarW * 0.5, topY, pillarW, gantryH);
    ctx.fillRect(rightX - pillarW * 0.5, topY, pillarW, gantryH);
    ctx.fillStyle = '#FF342E';
    ctx.fillRect(leftX - pillarW * 0.5, topY + gantryH * 0.56, pillarW, gantryH * 0.44);
    ctx.fillRect(rightX - pillarW * 0.5, topY + gantryH * 0.56, pillarW, gantryH * 0.44);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = Math.max(1.5, 2.5 * gs);
    ctx.strokeRect(leftX - pillarW * 0.5, topY, pillarW, gantryH);
    ctx.strokeRect(rightX - pillarW * 0.5, topY, pillarW, gantryH);

    // Main overhead checkered banner beam
    ctx.fillStyle = '#0B172A';
    ctx.fillRect(leftX - pillarW * 0.5, topY, span, beamH);
    ctx.strokeStyle = '#FFE066';
    ctx.lineWidth = Math.max(1.8, 3.2 * gs);
    ctx.strokeRect(leftX - pillarW * 0.5, topY, span, beamH);

    // Top & bottom checkered racing strips
    const sq = Math.max(6, 13 * gs);
    const cols = Math.floor(span / sq);
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = c % 2 === 0 ? '#FFFFFF' : '#0F172A';
      ctx.fillRect(leftX - pillarW * 0.5 + c * sq, topY, sq + 0.6, sq * 0.72);
      ctx.fillStyle = c % 2 === 1 ? '#FFFFFF' : '#0F172A';
      ctx.fillRect(leftX - pillarW * 0.5 + c * sq, topY + beamH - sq * 0.72, sq + 0.6, sq * 0.72);
    }

    // Crisp Grand Prix title lettering on overhead gantry
    if (gs > 0.16) {
      ctx.fillStyle = '#FFE066';
      ctx.font = `900 ${Math.max(12, Math.round(25 * gs))}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const gantryLabel = state.player.lap >= 3 || state.mode === 'finished'
        ? 'SUNCREST GP  ·  FINISH'
        : 'SUNCREST GP  ·  START / FINISH';
      ctx.fillText(gantryLabel, x, topY + beamH * 0.52);
    }

    // Hanging live 3-lamp starting signal light housing beneath beam
    const podW = 136 * gs;
    const podH = 38 * gs;
    const podY = topY + beamH + 4 * gs;
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(x - podW * 0.5, podY, podW, podH);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = Math.max(1.5, 2.4 * gs);
    ctx.strokeRect(x - podW * 0.5, podY, podW, podH);

    for (let lamp = 0; lamp < 3; lamp++) {
      const lx = x + (lamp - 1) * 38 * gs;
      const ly = podY + podH * 0.5;
      let lampColor = '#334155';
      let glowColor = null;
      if (state.mode === 'countdown') {
        if (state.countdownStage <= 3 - lamp) {
          lampColor = lamp === 2 && state.countdownStage === 1 ? '#FFD60A' : '#FF2A2A';
          glowColor = lampColor;
        }
      } else if (state.mode === 'racing' || state.mode === 'finished') {
        lampColor = '#00F59B';
        glowColor = '#00F59B';
      }
      if (glowColor) {
        ctx.fillStyle = glowColor;
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        ctx.arc(lx, ly, 17 * gs, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = lampColor;
      ctx.beginPath();
      ctx.arc(lx, ly, 11.5 * gs, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (prop.type === 'grandstand') {
    const w = 240 * s;
    const h = 114 * s;
    const left = x - w * 0.5;
    // Angled grandstand bleachers with white safety rails & sponsor fascia
    ctx.fillStyle = '#243247';
    ctx.fillRect(left, y - h, w, h);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = Math.max(1.2, 2.2 * s);
    ctx.strokeRect(left, y - h, w, h);

    // Slanted red-and-white striped Grand Prix canopy awning
    ctx.fillStyle = '#FF3B30';
    ctx.beginPath();
    ctx.moveTo(left - 14 * s, y - h - 22 * s);
    ctx.lineTo(left + w + 14 * s, y - h - 22 * s);
    ctx.lineTo(left + w + 6 * s, y - h);
    ctx.lineTo(left - 6 * s, y - h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < 6; i += 2) {
      const sx0 = left - 10 * s + i * ((w + 20 * s) / 6);
      ctx.fillRect(sx0, y - h - 20 * s, (w + 20 * s) / 6, 18 * s);
    }

    // Tiered spectator benches with organic crowd silhouettes
    const crowdColors = ['#FFD60A', '#00E5FF', '#FF2E93', '#FFFFFF', '#00D68F', '#FF7A00'];
    for (let row = 0; row < 3; row++) {
      const ry = y - h + 24 * s + row * 24 * s;
      for (let c = 0; c < 10; c++) {
        const cx = left + 18 * s + c * ((w - 36 * s) / 9) + ((row + c) % 2) * 3 * s;
        ctx.fillStyle = crowdColors[(row * 5 + c) % crowdColors.length];
        ctx.fillRect(cx - 6 * s, ry + 1 * s, 12 * s, 11 * s);
        ctx.fillStyle = '#FDE68A';
        ctx.beginPath();
        ctx.arc(cx, ry - 2 * s, Math.max(2, 4.5 * s), 0, Math.PI * 2);
        ctx.fill();
      }
      // Crisp horizontal stadium guardrail bar
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(left + 4 * s, ry + 11 * s, w - 8 * s, Math.max(1.5, 3.5 * s));
    }

    // Bottom fascia track banner
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(left, y - 20 * s, w, 20 * s);
    if (s > 0.24) {
      ctx.fillStyle = '#FFE066';
      ctx.font = `900 ${Math.max(8, Math.round(12 * s))}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SUNCREST BAY GRAND PRIX', x, y - 10 * s);
    }
    return;
  }

  if (prop.type === 'palm') {
    const trunkH = 158 * s;
    const sway = Math.sin(time * 2.1 + prop.variant * 2) * 9 * s;
    // Trunk shadow
    ctx.fillStyle = 'rgba(7, 20, 36, 0.26)';
    ctx.beginPath();
    ctx.ellipse(x + 12 * s, y, 28 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#9A6332';
    ctx.lineWidth = Math.max(2.5, 14 * s);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + sway * 0.45, y - trunkH * 0.55, x + sway, y - trunkH);
    ctx.stroke();

    const topX = x + sway;
    const topY = y - trunkH;
    const frondAngles = [-2.55, -1.9, -1.1, -0.35, 0.3, 0.95];
    for (let i = 0; i < frondAngles.length; i++) {
      const ang = frondAngles[i];
      const len = (58 + (i % 2) * 16) * s;
      ctx.strokeStyle = i % 2 === 0 ? '#15803D' : '#22C55E';
      ctx.lineWidth = Math.max(2.5, 10 * s);
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(
        topX + Math.cos(ang) * len * 0.65,
        topY + Math.sin(ang) * len * 0.55 - 14 * s,
        topX + Math.cos(ang) * len,
        topY + Math.sin(ang) * len + 20 * s,
      );
      ctx.stroke();
    }
    return;
  }

  if (prop.type === 'lighthouse') {
    const w = 56 * s;
    const h = 240 * s;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.6, y);
    ctx.lineTo(x + w * 0.6, y);
    ctx.lineTo(x + w * 0.34, y - h);
    ctx.lineTo(x - w * 0.34, y - h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = Math.max(1, 2 * s);
    ctx.stroke();

    ctx.fillStyle = '#EF4444';
    ctx.fillRect(x - w * 0.47, y - h * 0.38, w * 0.94, h * 0.16);
    ctx.fillRect(x - w * 0.40, y - h * 0.74, w * 0.80, h * 0.16);

    ctx.fillStyle = '#1E293B';
    ctx.fillRect(x - w * 0.42, y - h - 22 * s, w * 0.84, 24 * s);
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(x - w * 0.28, y - h - 18 * s, w * 0.56, 16 * s);
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.48, y - h - 22 * s);
    ctx.lineTo(x + w * 0.48, y - h - 22 * s);
    ctx.lineTo(x, y - h - 48 * s);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (prop.type === 'flag') {
    const colors = ['#FF342E', '#00E5FF', '#FFD60A', '#00D68F'];
    const poleH = 98 * s;
    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = Math.max(2, 4.5 * s);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - poleH);
    ctx.stroke();

    const wave = Math.sin(time * 8 + prop.colorIndex) * 7 * s;
    ctx.fillStyle = colors[prop.colorIndex % colors.length];
    ctx.beginPath();
    ctx.moveTo(x, y - poleH);
    ctx.lineTo(x + 44 * s, y - poleH + 10 * s + wave);
    ctx.lineTo(x, y - poleH + 28 * s);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (prop.type === 'chevron') {
    const bw = 48 * s;
    const bh = 38 * s;
    ctx.fillStyle = '#475569';
    ctx.fillRect(x - 4 * s, y - bh - 28 * s, 8 * s, bh + 28 * s);
    ctx.fillStyle = '#FFD60A';
    ctx.fillRect(x - bw * 0.5, y - bh - 28 * s, bw, bh);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = Math.max(1.5, 3 * s);
    ctx.strokeRect(x - bw * 0.5, y - bh - 28 * s, bw, bh);

    ctx.strokeStyle = '#111827';
    ctx.lineWidth = Math.max(2, 6.5 * s);
    ctx.beginPath();
    const d = prop.dir;
    ctx.moveTo(x - d * 9 * s, y - bh - 19 * s);
    ctx.lineTo(x + d * 10 * s, y - bh * 0.5 - 28 * s);
    ctx.lineTo(x - d * 9 * s, y - 36 * s);
    ctx.stroke();
    return;
  }

  if (prop.type === 'shortcut_gate') {
    const w = 190 * s;
    const h = 128 * s;
    ctx.fillStyle = '#92400E';
    ctx.fillRect(x - w * 0.5, y - h, 14 * s, h);
    ctx.fillRect(x + w * 0.5 - 14 * s, y - h, 14 * s, h);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(x - w * 0.56, y - h - 30 * s, w * 1.12, 36 * s);
    ctx.strokeStyle = '#FFE066';
    ctx.lineWidth = Math.max(2, 3.5 * s);
    ctx.strokeRect(x - w * 0.56, y - h - 30 * s, w * 1.12, 36 * s);
    if (s > 0.14) {
      ctx.fillStyle = '#FFE066';
      ctx.font = `900 ${Math.max(10, Math.round(17 * s))}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('» BOARDWALK »', x, y - h - 12 * s);
    }
    return;
  }

  if (prop.type === 'shortcut_post') {
    ctx.fillStyle = '#78350F';
    ctx.fillRect(x - 6 * s, y - 48 * s, 12 * s, 48 * s);
    ctx.fillStyle = '#FFE066';
    ctx.beginPath();
    ctx.arc(x, y - 52 * s, 10 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = Math.max(1, 2 * s);
    ctx.stroke();
    return;
  }

  if (prop.type === 'tires') {
    for (let stack = 0; stack < 2; stack++) {
      ctx.fillStyle = stack % 2 === 0 ? '#FF3B30' : '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(x, y - (8 + stack * 13) * s, 20 * s, 9 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = Math.max(1, 2 * s);
      ctx.stroke();
    }
    return;
  }

  if (prop.type === 'spire' || prop.type === 'mesa_tower') {
    const w = prop.type === 'mesa_tower' ? 92 * s : 46 * s;
    const h = prop.type === 'mesa_tower' ? 195 * s : 128 * s;
    ctx.fillStyle = '#B45309';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.55, y);
    ctx.lineTo(x + w * 0.55, y);
    ctx.lineTo(x + w * 0.25, y - h);
    ctx.lineTo(x - w * 0.25, y - h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(x - w * 0.35, y - h * 0.62, w * 0.7, h * 0.1);
    return;
  }

  if (prop.type === 'cactus') {
    ctx.fillStyle = '#15803D';
    ctx.fillRect(x - 8 * s, y - 66 * s, 16 * s, 66 * s);
    ctx.fillRect(x - 24 * s, y - 46 * s, 16 * s, 10 * s);
    ctx.fillRect(x - 24 * s, y - 60 * s, 9 * s, 20 * s);
    ctx.fillRect(x + 8 * s, y - 38 * s, 16 * s, 10 * s);
    ctx.fillRect(x + 15 * s, y - 54 * s, 9 * s, 22 * s);
    return;
  }

  if (prop.type === 'neon_lamp' || prop.type === 'harbor_crane') {
    const h = prop.type === 'harbor_crane' ? 210 * s : 138 * s;
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = Math.max(2, 6 * s);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - h);
    ctx.lineTo(x + (x < CANVAS_WIDTH * 0.5 ? 36 : -36) * s, y - h + 10 * s);
    ctx.stroke();
    ctx.fillStyle = '#00F5D4';
    ctx.beginPath();
    ctx.arc(x + (x < CANVAS_WIDTH * 0.5 ? 36 : -36) * s, y - h + 12 * s, 11 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawItemCrate(ctx, x, y, spriteScale, bobPhase) {
  const s = spriteScale;
  if (s < 0.05) return;
  const bob = Math.sin(bobPhase) * 11 * s;
  const size = 44 * s;
  const cy = y - 42 * s + bob;

  // Ground holographic shadow ring
  ctx.fillStyle = 'rgba(0, 229, 255, 0.42)';
  ctx.beginPath();
  ctx.ellipse(x, y - 2 * s, 28 * s, 8 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(x, cy);
  ctx.rotate(Math.sin(bobPhase * 0.7) * 0.14);

  // Outer glow halo
  const halo = ctx.createRadialGradient(0, 0, size * 0.2, 0, 0, size * 0.92);
  halo.addColorStop(0, 'rgba(255, 224, 102, 0.55)');
  halo.addColorStop(1, 'rgba(0, 229, 255, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.92, 0, Math.PI * 2);
  ctx.fill();

  // Vivid multi-facet neon prism box
  const grad = ctx.createLinearGradient(-size * 0.5, -size * 0.5, size * 0.5, size * 0.5);
  grad.addColorStop(0, '#FF2E93');
  grad.addColorStop(0.5, '#FFD60A');
  grad.addColorStop(1, '#00E5FF');
  ctx.fillStyle = grad;
  ctx.fillRect(-size * 0.5, -size * 0.5, size, size);

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1.8, 3.6 * s);
  ctx.strokeRect(-size * 0.5, -size * 0.5, size, size);

  ctx.fillStyle = '#0F172A';
  ctx.font = `900 ${Math.max(12, Math.round(30 * s))}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 2 * s, 2.5 * s);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('?', 0, 0.5 * s);
  ctx.restore();
}

function drawSlimeHazard(ctx, x, y, spriteScale, age) {
  const s = spriteScale;
  if (s < 0.05) return;
  const pulse = 1 + Math.sin(age * 11) * 0.12;

  // Flat perspective lime-green hazard puddle with glossy highlight & warning rim
  ctx.fillStyle = 'rgba(163, 230, 53, 0.28)';
  ctx.beginPath();
  ctx.ellipse(x, y - 3 * s, 44 * s * pulse, 13 * s * pulse, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#FEF08A';
  ctx.lineWidth = Math.max(1.8, 3.4 * s);
  ctx.beginPath();
  ctx.ellipse(x, y - 3 * s, 44 * s * pulse, 13 * s * pulse, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Organic multi-lobe slime splat hugging the asphalt surface
  ctx.fillStyle = '#4D7C0F';
  ctx.beginPath();
  ctx.ellipse(x, y - 5 * s, 32 * s, 10 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#A3E635';
  ctx.beginPath();
  ctx.ellipse(x - 10 * s, y - 6 * s, 18 * s, 7.5 * s, -0.1, 0, Math.PI * 2);
  ctx.ellipse(x + 11 * s, y - 5 * s, 16 * s, 6.8 * s, 0.12, 0, Math.PI * 2);
  ctx.ellipse(x, y - 8 * s, 21 * s, 8.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bubbling glossy slime dome center
  const bubbleY = Math.abs(Math.sin(age * 6)) * 4 * s;
  ctx.fillStyle = '#D9F99D';
  ctx.beginPath();
  ctx.ellipse(x - 4 * s, y - 11 * s - bubbleY, 9 * s, 4.5 * s, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.ellipse(x - 6 * s, y - 12 * s - bubbleY, 4 * s, 2 * s, -0.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawSeekerBolt(ctx, x, y, spriteScale, age) {
  const s = spriteScale * 0.84;
  if (s < 0.05) return;
  const cy = y - 34 * s;

  // Sweeping directional homing energy ribbon streaking forward from behind
  ctx.save();
  const trailGrad = ctx.createLinearGradient(x, cy, x + 28 * s, cy + 72 * s);
  trailGrad.addColorStop(0, 'rgba(255, 46, 147, 0.95)');
  trailGrad.addColorStop(0.5, 'rgba(255, 214, 10, 0.65)');
  trailGrad.addColorStop(1, 'rgba(255, 46, 147, 0)');
  ctx.fillStyle = trailGrad;
  ctx.beginPath();
  ctx.moveTo(x - 13 * s, cy);
  ctx.lineTo(x + 13 * s, cy);
  ctx.lineTo(x + 34 * s, cy + 72 * s);
  ctx.lineTo(x + 14 * s, cy + 72 * s);
  ctx.closePath();
  ctx.fill();

  // Outer magenta energy aura
  const glow = ctx.createRadialGradient(x, cy, 4 * s, x, cy, 38 * s);
  glow.addColorStop(0, '#FFFFFF');
  glow.addColorStop(0.36, '#FF2E93');
  glow.addColorStop(1, 'rgba(255, 46, 147, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, cy, 38 * s, 0, Math.PI * 2);
  ctx.fill();

  // Sleek forward-pointing plasma dart head
  ctx.translate(x, cy);
  ctx.fillStyle = '#FF2E93';
  ctx.strokeStyle = '#FFD60A';
  ctx.lineWidth = Math.max(1.8, 3.2 * s);
  ctx.beginPath();
  ctx.moveTo(-6 * s, -22 * s);
  ctx.lineTo(16 * s, 10 * s);
  ctx.lineTo(0, 4 * s);
  ctx.lineTo(-16 * s, 12 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-2 * s, -4 * s, 5.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSpeedLines(ctx, intensity, time) {
  if (intensity <= 0.05) return;
  ctx.save();
  const cx = CANVAS_WIDTH * 0.5;
  const cy = CANVAS_HEIGHT * 0.48;

  // Dynamic peripheral speed vignette tint
  const vig = ctx.createRadialGradient(cx, cy, 330, cx, cy, 780);
  vig.addColorStop(0, 'rgba(0, 229, 255, 0)');
  vig.addColorStop(1, `rgba(0, 170, 255, ${0.26 * intensity})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Tapered outer-thick / inner-sharp radial speed streaks for punchy velocity readability
  for (let i = 0; i < 38; i++) {
    const ang = (i / 38) * Math.PI * 2 + Math.sin(time * 9 + i) * 0.02;
    const innerR = 300 + ((i * 53) % 125);
    const outerR = 800;
    const perpX = -Math.sin(ang);
    const perpY = Math.cos(ang);
    const halfTip = (i % 3 === 0 ? 5.2 : 3.2) * intensity;
    ctx.fillStyle = i % 2 === 0
      ? `rgba(255, 255, 255, ${0.78 * intensity})`
      : `rgba(0, 229, 255, ${0.68 * intensity})`;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * innerR, cy + Math.sin(ang) * innerR);
    ctx.lineTo(cx + Math.cos(ang) * outerR + perpX * halfTip, cy + Math.sin(ang) * outerR + perpY * halfTip);
    ctx.lineTo(cx + Math.cos(ang) * outerR - perpX * halfTip, cy + Math.sin(ang) * outerR - perpY * halfTip);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawRoadSegmentSurface(ctx, seg, theme, raceTime) {
  const x1 = seg.p1.screen.x;
  const y1 = seg.p1.screen.y + 2.4; // Extend downward cleanly to eliminate any 1px subpixel hairline seam!
  const w1 = seg.p1.screen.w;
  const x2 = seg.p2.screen.x;
  const y2 = seg.p2.screen.y;
  const w2 = seg.p2.screen.w;

  // 1. Left & right off-road terrain: inland tropical grass + coastal golden beach & turquoise bay!
  ctx.fillStyle = seg.bandDark ? theme.grassDark : theme.grassLight;
  ctx.fillRect(0, y2, CANVAS_WIDTH, Math.max(1, y1 - y2));

  if (theme.propStyle === 'coastal') {
    // Golden sandy shore on the right (bay) side of the circuit
    const beachStart1 = x1 + w1 * 1.26;
    const beachStart2 = x2 + w2 * 1.26;
    const waterStart1 = x1 + w1 * 1.88;
    const waterStart2 = x2 + w2 * 1.88;
    drawPolygon(
      ctx,
      [
        [beachStart1, y1],
        [beachStart2, y2],
        [CANVAS_WIDTH + 40, y2],
        [CANVAS_WIDTH + 40, y1],
      ],
      seg.bandDark ? '#E7BE6D' : '#F4D489',
    );
    // Crisp white surf foam edge + vivid turquoise ocean bay
    drawPolygon(
      ctx,
      [
        [waterStart1 - w1 * 0.08, y1],
        [waterStart2 - w2 * 0.08, y2],
        [CANVAS_WIDTH + 40, y2],
        [CANVAS_WIDTH + 40, y1],
      ],
      'rgba(235, 252, 255, 0.85)',
    );
    drawPolygon(
      ctx,
      [
        [waterStart1, y1],
        [waterStart2, y2],
        [CANVAS_WIDTH + 40, y2],
        [CANVAS_WIDTH + 40, y1],
      ],
      seg.bandDark ? '#0284C7' : '#0EA5E9',
    );
  }

  // 2. Elevated Shortcut Boardwalk / Dune Lane next to main road
  if (seg.shortcut) {
    const sc = seg.shortcut;
    const scColor = seg.bandDark ? theme.shortcutDark : theme.shortcutLight;
    const scX1L = x1 + w1 * sc.laneMin;
    const scX1R = x1 + w1 * sc.laneMax;
    const scX2L = x2 + w2 * sc.laneMin;
    const scX2R = x2 + w2 * sc.laneMax;

    // Dark timber shadow beneath elevated coastal boardwalk
    drawPolygon(
      ctx,
      [[scX1L - w1 * 0.04, y1 + 4], [scX2L - w2 * 0.04, y2 + 2], [scX2R + w2 * 0.05, y2 + 2], [scX1R + w1 * 0.05, y1 + 4]],
      'rgba(15, 23, 42, 0.45)',
    );

    drawPolygon(
      ctx,
      [[scX1L, y1], [scX2L, y2], [scX2R, y2], [scX1R, y1]],
      scColor,
    );

    // Distinct wooden plank seams across boardwalk
    if (seg.index % 2 === 0) {
      ctx.strokeStyle = 'rgba(92, 52, 16, 0.45)';
      ctx.lineWidth = Math.max(1, w1 * 0.008);
      ctx.beginPath();
      ctx.moveTo(scX1L, y1);
      ctx.lineTo(scX1R, y1);
      ctx.stroke();
    }

    // Glowing gold shortcut border rails
    const railW1 = w1 * 0.055;
    const railW2 = w2 * 0.055;
    drawPolygon(
      ctx,
      [[scX1L, y1], [scX2L, y2], [scX2L + railW2, y2], [scX1L + railW1, y1]],
      theme.shortcutTrim,
    );
    drawPolygon(
      ctx,
      [[scX1R - railW1, y1], [scX2R - railW2, y2], [scX2R, y2], [scX1R, y1]],
      theme.shortcutTrim,
    );

    // Glowing golden chevrons pointing down the shortcut lane
    if (seg.index % 3 === 0) {
      const midLane = (sc.laneMin + sc.laneMax) * 0.5;
      drawQuad(ctx, x1 + w1 * midLane, y1, w1 * 0.16, x2 + w2 * midLane, y2, w2 * 0.04, '#FFF3B0');
    }
  }

  // 3. Outer crisp dark outline + high-contrast red/white curbing ("tracks with clear edges")
  drawQuad(ctx, x1, y1, w1 * 1.20, x2, y2, w2 * 1.20, '#0F172A');
  drawQuad(ctx, x1, y1, w1 * 1.15, x2, y2, w2 * 1.15, seg.bandDark ? theme.rumbleA : theme.rumbleB);

  // 4. Main asphalt road surface
  drawQuad(ctx, x1, y1, w1, x2, y2, w2, seg.bandDark ? theme.roadDark : theme.roadLight);

  // 5. Crisp solid white edge lines
  drawQuad(ctx, x1 - w1 * 0.94, y1, w1 * 0.032, x2 - w2 * 0.94, y2, w2 * 0.032, '#FFFFFF');
  drawQuad(ctx, x1 + w1 * 0.94, y1, w1 * 0.032, x2 + w2 * 0.94, y2, w2 * 0.032, '#FFFFFF');

  // 6. Subtle rubberized optimal racing line along corner apexes
  if (Math.abs(seg.curve) > 0.8) {
    const apexLane = Math.sign(seg.curve) * 0.56;
    drawQuad(
      ctx,
      x1 + w1 * apexLane,
      y1,
      w1 * 0.18,
      x2 + w2 * apexLane,
      y2,
      w2 * 0.18,
      'rgba(14, 18, 28, 0.28)',
    );
  }

  // 7. Dashed center dividers
  if (!seg.bandDark) {
    drawQuad(ctx, x1, y1, w1 * 0.022, x2, y2, w2 * 0.022, theme.laneColor);
  }

  // 8. Bold two-row Checkered Start / Finish Line across road
  if (seg.isStartLine || seg.index === 15) {
    const checks = 10;
    const rowParity = seg.isStartLine ? 0 : 1;
    for (let c = 0; c < checks; c++) {
      const l0 = -1 + (c * 2) / checks;
      const l1 = -1 + ((c + 1) * 2) / checks;
      drawPolygon(
        ctx,
        [
          [x1 + w1 * l0, y1],
          [x2 + w2 * l0, y2],
          [x2 + w2 * l1, y2],
          [x1 + w1 * l1, y1],
        ],
        (c + rowParity) % 2 === 0 ? '#FFFFFF' : '#0F172A',
      );
    }
  }

  // 9. Starting Grid Box U-markings on the straight behind the start line
  if (seg.isGridZone && (seg.index === 5 || seg.index === 7 || seg.index === 9 || seg.index === 11 || seg.index === 13)) {
    for (const gridCol of [-0.42, 0.42]) {
      const gx1 = x1 + w1 * gridCol;
      const gx2 = x2 + w2 * gridCol;
      drawQuad(ctx, gx1, y1, w1 * 0.25, gx2, y2, w2 * 0.25, 'rgba(255, 255, 255, 0.90)');
      drawQuad(ctx, gx1, y1, w1 * 0.20, gx2, y2, w2 * 0.20, seg.bandDark ? theme.roadDark : theme.roadLight);
    }
  }

  // 10. Glowing cyan/gold Boost Pads embedded on racing lines & shortcuts
  if (seg.boostPad) {
    const pad = seg.boostPad;
    const pulse = (Math.floor(raceTime * 14 + seg.index) % 2) === 0;
    const padColor = pulse ? '#00F5D4' : '#FFE066';
    drawQuad(
      ctx,
      x1 + w1 * pad.x,
      y1,
      w1 * pad.halfW,
      x2 + w2 * pad.x,
      y2,
      w2 * pad.halfW,
      padColor,
    );
    drawQuad(
      ctx,
      x1 + w1 * pad.x,
      y1,
      w1 * pad.halfW * 0.52,
      x2 + w2 * pad.x,
      y2,
      w2 * pad.halfW * 0.52,
      '#FFFFFF',
    );
  }
}

export function renderRaceWorld(ctx, state) {
  const { track, player } = state;
  const { theme } = track.preset;

  const cameraDepth = 1 / Math.tan(((CAMERA_FOV + state.cameraZoom * 13) * 0.5 * Math.PI) / 180);
  const cameraZOffset = 660 + state.cameraZoom * 95;
  const camZ = wrapZ(player.z - cameraZOffset, track.trackLength);
  const baseSegment = findSegment(track, camZ);
  const basePercent = (camZ % SEGMENT_LENGTH) / SEGMENT_LENGTH;

  const playerSegment = findSegment(track, player.z);
  const playerPercent = (player.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  const playerY = playerSegment.p1.world.y + (playerSegment.p2.world.y - playerSegment.p1.world.y) * playerPercent;
  player.y = playerY;

  const shakeX = state.cameraShake > 0 ? Math.sin(state.raceTime * 65) * state.cameraShake : 0;
  const shakeY = state.cameraShake > 0 ? Math.cos(state.raceTime * 53) * state.cameraShake * 0.6 : 0;
  // Center camera smoothly on grid for full 6-kart framing; align strictly to player lane during active racing
  const camFollowRatio = state.mode === 'countdown' || state.mode === 'title' ? 0.35 : 1.0;
  const camX = player.x * ROAD_WIDTH * camFollowRatio + shakeX * 8;
  const camY = playerY + CAMERA_HEIGHT + shakeY * 4;

  // PASS 1: Project segments front-to-back and determine exact visible horizon & clipY
  let maxY = CANVAS_HEIGHT;
  let xOffset = 0;
  let dx = -(baseSegment.curve * basePercent);
  const visibleSegments = [];

  for (let n = 0; n < DRAW_DISTANCE; n++) {
    const segIndex = (baseSegment.index + n) % track.segmentCount;
    const seg = track.segments[segIndex];
    const looped = segIndex < baseSegment.index;
    const worldZOffset = looped ? track.trackLength : 0;

    seg.p1.world.x = 0;
    seg.p2.world.x = 0;
    const origZ1 = seg.p1.world.z;
    const origZ2 = seg.p2.world.z;
    seg.p1.world.z = origZ1 + worldZOffset;
    seg.p2.world.z = origZ2 + worldZOffset;

    projectPoint(seg.p1, camX - xOffset, camY, camZ, cameraDepth, CANVAS_WIDTH, CANVAS_HEIGHT);
    projectPoint(seg.p2, camX - xOffset - dx, camY, camZ, cameraDepth, CANVAS_WIDTH, CANVAS_HEIGHT);

    seg.p1.world.z = origZ1;
    seg.p2.world.z = origZ2;

    xOffset += dx;
    dx += seg.curve;

    seg.clipY = maxY;

    if (
      seg.p1.camera.z <= cameraDepth ||
      seg.p2.screen.y >= seg.p1.screen.y ||
      seg.p2.screen.y >= maxY
    ) {
      continue;
    }

    maxY = seg.p2.screen.y;
    visibleSegments.push(seg);
  }

  // Draw sky, sun, clouds, atmospheric mountains, coastal bay aligned seamlessly to top visible road horizon
  const horizonY = visibleSegments.length > 0
    ? Math.min(CANVAS_HEIGHT * 0.54, visibleSegments[visibleSegments.length - 1].p2.screen.y + 4)
    : CANVAS_HEIGHT * 0.47;
  drawParallaxBackdrop(ctx, state, horizonY);

  // Solid terrain base below horizon so no gap ever appears
  ctx.fillStyle = theme.grassDark;
  ctx.fillRect(0, horizonY, CANVAS_WIDTH, CANVAS_HEIGHT - horizonY + 2);

  // Bucket dynamic track entities by segment index
  const entitiesBySeg = new Map();
  const pushEntity = (segIdx, item) => {
    let bucket = entitiesBySeg.get(segIdx);
    if (!bucket) {
      bucket = [];
      entitiesBySeg.set(segIdx, bucket);
    }
    bucket.push(item);
  };

  for (const box of track.itemBoxes) {
    if (box.respawnTimer <= 0) {
      pushEntity(box.segmentIndex, { kind: 'itemBox', data: box, z: box.z });
    }
  }
  for (const haz of state.itemWorld.hazards) {
    const seg = findSegment(track, haz.z);
    pushEntity(seg.index, { kind: 'hazard', data: haz, z: haz.z });
  }
  for (const proj of state.itemWorld.projectiles) {
    const seg = findSegment(track, proj.z);
    pushEntity(seg.index, { kind: 'projectile', data: proj, z: proj.z });
  }
  for (const kart of state.karts) {
    if (kart.driver.isPlayer) continue;
    const seg = findSegment(track, kart.z);
    pushEntity(seg.index, { kind: 'kart', data: kart, z: kart.z });
  }
  for (const p of state.particles.list) {
    const seg = findSegment(track, p.z);
    pushEntity(seg.index, { kind: 'particle', data: p, z: p.z });
  }

  // PASS 2: Strict back-to-front Painter's draw of road surfaces -> roadside props -> dynamic entities
  for (let i = visibleSegments.length - 1; i >= 0; i--) {
    const seg = visibleSegments[i];
    drawRoadSegmentSurface(ctx, seg, theme, state.raceTime);
  }

  for (let i = visibleSegments.length - 1; i >= 0; i--) {
    const seg = visibleSegments[i];
    const sx = seg.p1.screen.x;
    const sy = seg.p1.screen.y;
    const sw = seg.p1.screen.w;
    // Perspective scale calibrated directly against true near-road half-width (~1650px at player Z)
    const segSpriteScale = Math.min(1.65, (sw / 720) * 1.12);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, CANVAS_WIDTH, seg.clipY);
    ctx.clip();

    // Roadside landmarks, grandstands, palms, flags, chevrons, gantry
    for (const prop of seg.props) {
      const px = sx + prop.x * sw;
      drawRoadsideProp(ctx, prop, px, sy, segSpriteScale, sw, state);
    }

    // Track dynamic entities (sorted far-to-near inside segment)
    const bucket = entitiesBySeg.get(seg.index);
    if (bucket) {
      bucket.sort((a, b) => b.z - a.z);
      for (const ent of bucket) {
        const frac = (ent.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
        const exBase = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * frac;
        const eyBase = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * frac;
        const ewBase = seg.p1.screen.w + (seg.p2.screen.w - seg.p1.screen.w) * frac;
        // Strict true near-large / far-small projection relative to foreground player kart (scale 1.88)
        const kartScale = Math.min(1.52, (ewBase / 1080) * 1.62);
        const itemScale = Math.min(1.38, (ewBase / 820) * 1.25);
        const ex = exBase + ent.data.x * ewBase;

        if (ent.kind === 'itemBox') {
          drawItemCrate(ctx, ex, eyBase, itemScale, ent.data.bobPhase);
        } else if (ent.kind === 'hazard') {
          drawSlimeHazard(ctx, ex, eyBase, itemScale, ent.data.age);
        } else if (ent.kind === 'projectile') {
          drawSeekerBolt(ctx, ex, eyBase, itemScale, ent.data.age);
        } else if (ent.kind === 'kart') {
          drawKartSprite(ctx, ent.data, ex, eyBase, kartScale, state.raceTime, { isPlayerView: false });
        } else if (ent.kind === 'particle') {
          const p = ent.data;
          const py = eyBase - p.y * itemScale * 0.55;
          const pr = Math.min(6.5, Math.max(1.8, p.size * itemScale * 0.45));
          ctx.fillStyle = p.color;
          ctx.globalAlpha = Math.max(0.22, p.life / p.maxLife);
          ctx.beginPath();
          ctx.arc(ex, py, pr, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    }

    ctx.restore();
  }

  // Draw the player kart prominently in the foreground chase perspective (largest & crispest!)
  const gridShiftX = (state.mode === 'countdown' || state.mode === 'title') ? player.x * 230 : 0;
  const playerScreenX = CANVAS_WIDTH * 0.5 + gridShiftX + player.visualYaw * 42 + shakeX * 1.6;
  const playerScreenY = CANVAS_HEIGHT - 54 + shakeY * 1.2;
  drawKartSprite(ctx, player, playerScreenX, playerScreenY, 1.88, state.raceTime, { isPlayerView: true });

  // Peripheral boost speed lines only when truly boosting / speeding (never at 0 KM/H!)
  const boostIntensity = player.speed < 2500
    ? 0
    : player.overdriveTimer > 0
      ? 1.0
      : player.boostTimer > 0
        ? 0.92
        : Math.max(0, (player.speed - 9600) / 3600);
  drawSpeedLines(ctx, boostIntensity, state.raceTime);
}
