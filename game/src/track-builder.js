// Closed Catmull-Rom circuit builder generating synchronized 2D minimap geometry
// and 2.5D projected road segments with elevation, banking curves, shortcuts,
// boost pads, item box rows, and coastal/canyon/harbor roadside landmarks.

import { SEGMENT_LENGTH, TRACK_PRESETS } from './config.js';

const TOTAL_SEGMENTS = 1080;
const FINISH_SEGMENT = 16;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function wrapAngleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function sampleClosedSpline(points, count) {
  const n = points.length;
  const sampled = [];
  for (let i = 0; i < count; i++) {
    const u = (i / count) * n;
    const seg = Math.floor(u);
    const localT = u - seg;
    const p0 = points[(seg - 1 + n) % n];
    const p1 = points[seg % n];
    const p2 = points[(seg + 1) % n];
    const p3 = points[(seg + 2) % n];
    sampled.push({
      x: catmullRom(p0[0], p1[0], p2[0], p3[0], localT),
      z: catmullRom(p0[1], p1[1], p2[1], p3[1], localT),
    });
  }
  return sampled;
}

export function getTrackPreset(trackIndex = 0) {
  const safeIndex = ((trackIndex % TRACK_PRESETS.length) + TRACK_PRESETS.length) % TRACK_PRESETS.length;
  return TRACK_PRESETS[safeIndex];
}

export function buildTrack(trackIndex = 0) {
  const preset = getTrackPreset(trackIndex);
  const rawPts = sampleClosedSpline(preset.controlPoints, TOTAL_SEGMENTS);

  // Normalize 2D minimap coordinates into [0, 1] bounding square with padding
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const pt of rawPts) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.z < minZ) minZ = pt.z;
    if (pt.z > maxZ) maxZ = pt.z;
  }
  const span = Math.max(maxX - minX, maxZ - minZ) || 1;
  const mapPoints = rawPts.map((pt) => ({
    x: (pt.x - minX) / span,
    y: (pt.z - minZ) / span,
  }));

  // Compute headings and smoothed curvature from true 2D spline
  const headings = rawPts.map((pt, i) => {
    const next = rawPts[(i + 1) % TOTAL_SEGMENTS];
    return Math.atan2(next.x - pt.x, -(next.z - pt.z));
  });

  const rawCurves = headings.map((h, i) => {
    const nextH = headings[(i + 1) % TOTAL_SEGMENTS];
    return wrapAngleDiff(h, nextH) * 145;
  });

  // Smooth curves cleanly and keep the starting grid straight flat and aligned
  const curves = rawCurves.map((_, i) => {
    let sum = 0;
    for (let k = -6; k <= 6; k++) {
      sum += rawCurves[(i + k + TOTAL_SEGMENTS) % TOTAL_SEGMENTS];
    }
    let val = sum / 13;
    if (i < 34 || i > TOTAL_SEGMENTS - 24) {
      val *= 0.06;
    }
    return Math.max(-4.6, Math.min(4.6, val));
  });

  // Smooth closed elevation profile (flat near start/finish straight)
  const elevations = [];
  for (let i = 0; i < TOTAL_SEGMENTS; i++) {
    const theta = (i / TOTAL_SEGMENTS) * Math.PI * 2;
    let y = 0;
    for (const h of preset.elevationProfile) {
      y += Math.sin(theta * h.freq + h.phase) * h.amp;
    }
    const distFromFinish = Math.min(i, TOTAL_SEGMENTS - i);
    const flatBlend = Math.min(1, Math.max(0, (distFromFinish - 24) / 48));
    elevations.push(y * flatBlend);
  }

  // Resolve shortcut index spans
  const shortcuts = preset.shortcuts.map((sc) => {
    const startIndex = Math.floor(sc.startRatio * TOTAL_SEGMENTS);
    const endIndex = Math.floor(sc.endRatio * TOTAL_SEGMENTS);
    return {
      ...sc,
      startIndex,
      endIndex,
    };
  });

  // Boost pad locations along racing lines + inside shortcuts
  const boostPads = new Map();
  const mainPadSpecs = [
    { idx: 88, x: 0.0, w: 0.34 },
    { idx: 220, x: -0.46, w: 0.30 },
    { idx: 390, x: 0.44, w: 0.32 },
    { idx: 525, x: -0.35, w: 0.32 },
    { idx: 660, x: 0.42, w: 0.32 },
    { idx: 830, x: -0.28, w: 0.32 },
    { idx: 945, x: 0.25, w: 0.34 },
    { idx: 1035, x: 0.0, w: 0.36 },
  ];
  for (const pad of mainPadSpecs) {
    for (let d = 0; d < 7; d++) {
      const segIdx = (pad.idx + d) % TOTAL_SEGMENTS;
      boostPads.set(segIdx, { x: pad.x, halfW: pad.w, isShortcutPad: false });
    }
  }
  for (const sc of shortcuts) {
    const centerLane = (sc.laneMin + sc.laneMax) * 0.5;
    const entryPad = sc.startIndex + 6;
    const midPad = Math.floor((sc.startIndex + sc.endIndex) * 0.52);
    for (const base of [entryPad, midPad]) {
      for (let d = 0; d < 8; d++) {
        boostPads.set((base + d) % TOTAL_SEGMENTS, {
          x: centerLane,
          halfW: 0.29,
          isShortcutPad: true,
        });
      }
    }
  }

  // Item box rows placed at exciting strategic spots around the lap
  const itemBoxRows = [68, 196, 336, 476, 616, 756, 892, 1004];
  const itemBoxes = [];
  let boxUid = 1;
  for (const rowIdx of itemBoxRows) {
    const lanes = [-0.66, -0.22, 0.22, 0.66];
    for (const lane of lanes) {
      itemBoxes.push({
        id: boxUid++,
        segmentIndex: rowIdx,
        z: rowIdx * SEGMENT_LENGTH + SEGMENT_LENGTH * 0.5,
        x: lane,
        respawnTimer: 0,
        bobPhase: (boxUid * 1.15) % (Math.PI * 2),
      });
    }
  }

  // Build segments with synchronized visuals, props, signs, and shortcut metadata
  const segments = [];
  for (let i = 0; i < TOTAL_SEGMENTS; i++) {
    const nextIdx = (i + 1) % TOTAL_SEGMENTS;
    const shortcut = shortcuts.find((sc) => i >= sc.startIndex && i <= sc.endIndex) ?? null;
    const props = [];

    // Start/finish gantry, grandstands, banners and checkered arches
    if (i === FINISH_SEGMENT) {
      props.push({ type: 'start_gantry', x: 0, scale: 1 });
    }
    if (i === 9 || i === 26 || i === TOTAL_SEGMENTS - 10) {
      props.push({ type: 'grandstand', x: -2.45, side: -1 });
      props.push({ type: 'grandstand', x: 2.55, side: 1 });
    }

    // Racing flags lining the straight and key corners
    if ((i < 42 || i > TOTAL_SEGMENTS - 26) && i % 7 === 0) {
      props.push({ type: 'flag', x: -1.42, colorIndex: i % 4 });
      props.push({ type: 'flag', x: 1.42, colorIndex: (i + 2) % 4 });
    }

    // Sharp curve chevron warning signs on outside of turn
    if (Math.abs(curves[i]) > 1.35 && i % 9 === 0) {
      const outside = curves[i] > 0 ? -1.36 : 1.36;
      props.push({ type: 'chevron', x: outside, dir: curves[i] > 0 ? 1 : -1 });
    }

    // Shortcut visual entrance arches and glowing guide posts
    if (shortcut) {
      const centerLane = (shortcut.laneMin + shortcut.laneMax) * 0.5;
      if (i === shortcut.startIndex) {
        props.push({ type: 'shortcut_gate', x: centerLane, side: shortcut.side, label: shortcut.name });
      } else if (i % 7 === 0) {
        const outerEdge = shortcut.side > 0 ? shortcut.laneMax + 0.22 : shortcut.laneMin - 0.22;
        props.push({ type: 'shortcut_post', x: outerEdge, side: shortcut.side });
      }
    }

    // Scenic themed landmarks (palm trees, lighthouse, red rock spires, neon cranes)
    if (i % 11 === 4) {
      const leftBlocked = shortcut && shortcut.side < 0;
      const rightBlocked = shortcut && shortcut.side > 0;
      if (!leftBlocked && !(i < 28 || i > TOTAL_SEGMENTS - 18)) {
        props.push({
          type: preset.theme.propStyle === 'coastal'
            ? 'palm'
            : preset.theme.propStyle === 'canyon'
              ? 'spire'
              : 'neon_lamp',
          x: -1.62 - ((i * 17) % 10) * 0.09,
          variant: i % 3,
        });
      }
      if (!rightBlocked && !(i < 28 || i > TOTAL_SEGMENTS - 18)) {
        props.push({
          type: preset.theme.propStyle === 'coastal'
            ? 'palm'
            : preset.theme.propStyle === 'canyon'
              ? 'cactus'
              : 'neon_lamp',
          x: 1.62 + ((i * 23) % 10) * 0.09,
          variant: (i + 1) % 3,
        });
      }
    }

    // Signature lighthouse / canyon arch / harbor crane landmarks
    if (i === 48 || i === 295 || i === 710) {
      props.push({
        type: preset.theme.propStyle === 'coastal'
          ? 'lighthouse'
          : preset.theme.propStyle === 'canyon'
            ? 'mesa_tower'
            : 'harbor_crane',
        x: i === 295 ? -2.65 : 2.55,
      });
    }

    // Tire stacks on outer hairpins for visual road clarity
    if (Math.abs(curves[i]) > 2.0 && i % 6 === 0) {
      const tireSide = curves[i] > 0 ? -1.24 : 1.24;
      props.push({ type: 'tires', x: tireSide });
    }

    segments.push({
      index: i,
      p1: {
        world: { x: 0, y: elevations[i], z: i * SEGMENT_LENGTH },
        camera: { x: 0, y: 0, z: 0 },
        screen: { x: 0, y: 0, w: 0, scale: 0 },
      },
      p2: {
        world: { x: 0, y: elevations[nextIdx], z: (i + 1) * SEGMENT_LENGTH },
        camera: { x: 0, y: 0, z: 0 },
        screen: { x: 0, y: 0, w: 0, scale: 0 },
      },
      curve: curves[i],
      shortcut,
      boostPad: boostPads.get(i) ?? null,
      props,
      isStartLine: i === FINISH_SEGMENT,
      isGridZone: i >= 4 && i <= 15,
      bandDark: Math.floor(i / 3) % 2 === 1,
      mapPoint: mapPoints[i],
      heading: headings[i],
    });
  }

  return {
    preset,
    index: trackIndex,
    segments,
    segmentCount: TOTAL_SEGMENTS,
    trackLength: TOTAL_SEGMENTS * SEGMENT_LENGTH,
    finishSegment: FINISH_SEGMENT,
    finishZ: FINISH_SEGMENT * SEGMENT_LENGTH,
    shortcuts,
    itemBoxes,
    mapPoints,
  };
}

export function wrapZ(z, trackLength) {
  let wrapped = z % trackLength;
  if (wrapped < 0) wrapped += trackLength;
  return wrapped;
}

export function findSegment(track, z) {
  const wrapped = wrapZ(z, track.trackLength);
  const idx = Math.floor(wrapped / SEGMENT_LENGTH) % track.segmentCount;
  return track.segments[idx];
}

export function signedTrackDelta(fromZ, toZ, trackLength) {
  let diff = toZ - fromZ;
  if (diff > trackLength * 0.5) diff -= trackLength;
  if (diff < -trackLength * 0.5) diff += trackLength;
  return diff;
}
