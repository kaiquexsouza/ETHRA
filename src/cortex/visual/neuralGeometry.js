// Procedural, deterministic visual metaphor. Not an anatomical atlas or a neural activity measurement.
import { CORTEX_DOMAINS } from '../config/domains';

export const NEURAL_QUALITY = {
  eco: {
    neurons: 64,
    dust: 1400,
    folds: 30,
    segments: 72,
    branches: 4,
    branchSteps: 5,
    dpr: 1,
    fps: 30,
  },
  balanced: {
    neurons: 116,
    dust: 2700,
    folds: 46,
    segments: 104,
    branches: 5,
    branchSteps: 6,
    dpr: 1.4,
    fps: 45,
  },
  high: {
    neurons: 184,
    dust: 4300,
    folds: 62,
    segments: 128,
    branches: 6,
    branchSteps: 7,
    dpr: 1.7,
    fps: 60,
  },
};
export function resolveNeuralQuality(requested = 'auto', environment = {}) {
  if (NEURAL_QUALITY[requested]) return requested;
  if (
    environment.reducedMotion ||
    environment.width < 680 ||
    (environment.memory && environment.memory <= 4)
  )
    return 'eco';
  if ((environment.memory && environment.memory <= 8) || environment.width < 1400)
    return 'balanced';
  return 'high';
}
export function seededRandom(seed = 32771) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const add = (a, b) => a.map((value, i) => value + b[i]);
const scale = (a, value) => a.map((n) => n * value);
const subtract = (a, b) => a.map((value, i) => value - b[i]);
const length = (a) => Math.hypot(...a);
const normalize = (a) => scale(a, 1 / (length(a) || 1));
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export function cortexSurface(theta, phi, side, lift = 0) {
  const sin = Math.sin(theta);
  const folds =
    1 +
    0.045 *
      Math.sin(13 * phi + 2.2 * Math.sin(5.2 * theta)) *
      Math.sin(14 * theta + 1.4 * Math.sin(phi * 4)) +
    0.013 * Math.cos(27 * phi - 18 * theta);
  // Two flattened medial walls form a longitudinal fissure. Inferior/front indentation defines the temporal silhouette.
  const inferior = Math.max(0, -Math.cos(theta));
  const frontal = Math.max(0, Math.sin(phi));
  return [
    side * (0.075 + (1.43 + lift) * sin * Math.cos(phi) * folds),
    0.3 +
      (1.27 + lift) * Math.cos(theta) * folds +
      0.075 * Math.sin(phi) +
      0.16 * inferior * frontal,
    (1.84 + lift) * sin * Math.sin(phi) * folds - 0.08 * inferior,
  ];
}
const LOCATIONS = {
  clinical: [1.03, 0.92, -1],
  regulation: [1.78, 0.92, -1],
  contracts: [0.62, 0.2, -1],
  finance: [2.17, 0.34, -1],
  governance: [1.18, -0.81, -1],
  inventory: [0.61, 0.35, 1],
  purchasing: [1.13, 0.77, 1],
  suppliers: [2.13, 0.51, 1],
  billing: [1.64, 1.0, 1],
  privacy: [1.04, -0.73, 1],
  integrations: [1.94, -0.8, 1],
};
export const getNeuralAnchor = (id) =>
  id === 'core' ? [0, 0.1, 0] : LOCATIONS[id] ? cortexSurface(...LOCATIONS[id], 0.045) : null;
export const validNeuralConnection = (connection) =>
  Boolean(
    connection &&
      connection.from !== connection.to &&
      getNeuralAnchor(connection.from) &&
      getNeuralAnchor(connection.to),
  );
const nearestDomain = (position) => {
  let best = 0,
    distance = Infinity;
  CORTEX_DOMAINS.forEach((domain, index) => {
    const value = length(subtract(position, getNeuralAnchor(domain.id)));
    if (value < distance) {
      distance = value;
      best = index;
    }
  });
  return best;
};
function attributeArrays() {
  return { positions: [], domains: [], phases: [], progress: [], strengths: [] };
}
function vertex(target, point, domain, phase, progress, strength) {
  target.positions.push(...point);
  target.domains.push(domain);
  target.phases.push(phase);
  target.progress.push(progress);
  target.strengths.push(strength);
}
function linePath(target, points, domain, phase, strength) {
  for (let i = 0; i < points.length - 1; i++) {
    vertex(target, points[i], domain, phase, i / (points.length - 1), strength);
    vertex(target, points[i + 1], domain, phase, (i + 1) / (points.length - 1), strength);
  }
}
function ribbonPath(target, points, domain, phase, width, strength) {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1],
      tangent = normalize(subtract(b, a));
    const normal = normalize([a[0], a[1] - 0.3, a[2] * 0.65]);
    let perpendicular = normalize(cross(tangent, normal));
    if (length(perpendicular) < 0.1) perpendicular = [0, 1, 0];
    const t0 = i / (points.length - 1),
      t1 = (i + 1) / (points.length - 1);
    const ra = scale(perpendicular, width * (1 - 0.87 * t0)),
      rb = scale(perpendicular, width * (1 - 0.87 * t1));
    const corners = [
      add(a, ra),
      subtract(a, ra),
      add(b, rb),
      subtract(a, ra),
      subtract(b, rb),
      add(b, rb),
    ];
    corners.forEach((point, j) =>
      vertex(target, point, domain, phase, j === 0 || j === 1 || j === 3 ? t0 : t1, strength),
    );
  }
}
function freezeArrays(values) {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, new Float32Array(value)]),
  );
}

export function buildNeuralModel(quality = 'balanced') {
  const settings = NEURAL_QUALITY[quality] || NEURAL_QUALITY.balanced;
  const random = seededRandom();
  const fibres = attributeArrays(),
    dendrites = attributeArrays();
  const points = {
    positions: [],
    domains: [],
    phases: [],
    sizes: [],
    kinds: [],
  };
  const neurons = [];
  let branchCount = 0;
  const point = (position, domain, size, kind) => {
    points.positions.push(...position);
    points.domains.push(domain);
    points.phases.push(random() * Math.PI * 2);
    points.sizes.push(size);
    points.kinds.push(kind);
  };
  // A dense but faint cortical scaffold. The visible cells below are separate soma + branching dendrites.
  for (let i = 0; i < settings.dust; i++) {
    const theta = Math.acos(2 * random() - 1),
      phi = (random() - 0.5) * Math.PI;
    const pos = cortexSurface(theta, phi, i % 2 ? 1 : -1, -0.018 + random() * 0.05);
    point(pos, nearestDomain(pos), 0.01 + random() * 0.012, 0);
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k < settings.folds; k++) {
      const path = [],
        base = 0.12 + (k / (settings.folds - 1)) * (Math.PI - 0.24),
        phase = random() * Math.PI * 2;
      for (let j = 0; j <= settings.segments; j++) {
        const phi = -1.53 + (j / settings.segments) * 3.06;
        const theta = clamp(
          base + 0.075 * Math.sin(phi * 8.4 + base * 9) + 0.025 * Math.sin(phi * 19 + phase),
          0.04,
          Math.PI - 0.04,
        );
        path.push(cortexSurface(theta, phi, side, 0.01));
      }
      linePath(
        fibres,
        path,
        nearestDomain(path[Math.floor(path.length / 2)]),
        phase,
        0.26 + random() * 0.3,
      );
    }
    // Cerebellum: finer transverse folia, distinct from the larger hemispheres.
    for (let k = 0; k < 20; k++) {
      const path = [],
        y = -1.77 + k * 0.037,
        t = (k / 19 - 0.5) * Math.PI,
        breadth = Math.cos(t);
      for (let j = 0; j <= 60; j++) {
        const angle = (j / 60) * Math.PI * 2;
        path.push([
          side * 0.46 + 0.49 * breadth * Math.cos(angle),
          y + 0.016 * Math.sin(angle * 11),
          -1.02 + 0.67 * breadth * Math.sin(angle),
        ]);
      }
      linePath(fibres, path, 10, random() * 6, 0.42);
    }
  }
  // Stem and descending fibres, curved rather than a rigid cylindrical icon.
  for (let k = 0; k < 34; k++) {
    const path = [],
      angle = (k / 34) * Math.PI * 2;
    for (let j = 0; j <= 30; j++) {
      const t = j / 30,
        radius = 0.22 * (1 - t * 0.52);
      path.push([
        Math.cos(angle) * radius + 0.1 * t,
        -0.74 - 1.29 * t,
        -0.32 + Math.sin(angle) * radius + 0.22 * Math.sin(t * Math.PI),
      ]);
    }
    linePath(fibres, path, 10, random() * 6, 0.35);
  }
  function makeNeuron(theta, phi, side, index, isHub = false) {
    const pos = cortexSurface(theta, phi, side, isHub ? 0.047 : 0.036);
    const domain = isHub ? index : nearestDomain(pos);
    const somaRadius = isHub ? 0.145 : 0.072 + random() * 0.026;
    point(pos, domain, somaRadius, isHub ? 3 : 2);
    neurons.push({ position: pos, domain, isHub });
    const arms = isHub ? 7 : settings.branches;
    const baseAngle = random() * Math.PI * 2;
    function branch(t0, p0, angle, extent, depth, width, phase) {
      const path = [];
      const bend = (random() - 0.5) * 0.45;
      for (let j = 0; j <= settings.branchSteps; j++) {
        const t = j / settings.branchSteps;
        path.push(
          cortexSurface(
            clamp(t0 + Math.cos(angle + bend * t) * extent * t, 0.035, Math.PI - 0.035),
            clamp(
              p0 + (Math.sin(angle + bend * t) * extent * t) / Math.max(0.52, Math.sin(t0)),
              -1.535,
              1.535,
            ),
            side,
            0.039,
          ),
        );
      }
      ribbonPath(dendrites, path, domain, phase, width, isHub ? 1 : 0.72);
      branchCount++;
      const endT = clamp(t0 + Math.cos(angle + bend) * extent, 0.04, Math.PI - 0.04);
      const endP = clamp(
        p0 + (Math.sin(angle + bend) * extent) / Math.max(0.52, Math.sin(t0)),
        -1.53,
        1.53,
      );
      if (depth > 0) {
        branch(
          endT,
          endP,
          angle + bend - 0.48,
          extent * 0.61,
          depth - 1,
          width * 0.52,
          phase + 0.12,
        );
        branch(
          endT,
          endP,
          angle + bend + 0.57,
          extent * 0.52,
          depth - 1,
          width * 0.48,
          phase + 0.2,
        );
      } else point(path.at(-1), domain, 0.014 + random() * 0.012, 1);
    }
    for (let arm = 0; arm < arms; arm++)
      branch(
        theta,
        phi,
        baseAngle + (arm / arms) * Math.PI * 2 + random() * 0.22,
        (isHub ? 0.13 : 0.09) + random() * 0.065,
        isHub ? 2 : 1,
        isHub ? 0.022 : 0.012,
        random() * 6,
      );
  }
  for (let i = 0; i < settings.neurons; i++)
    makeNeuron(
      Math.acos(0.92 - 1.84 * ((i * 0.6180339887) % 1)),
      -1.47 + ((i * 0.754877666) % 1) * 2.94,
      i % 2 ? 1 : -1,
      i,
    );
  CORTEX_DOMAINS.forEach((domain, index) => makeNeuron(...LOCATIONS[domain.id], index, true));
  // Long axons link nearby soma: connections follow lifted curves rather than random straight chords.
  neurons
    .filter((n) => !n.isHub)
    .forEach((neuron, index, list) => {
      const candidates = list
        .map((other, j) => ({
          other,
          j,
          distance: length(subtract(other.position, neuron.position)),
        }))
        .filter((entry) => entry.j > index && entry.distance > 0.28 && entry.distance < 0.84)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 2);
      for (const { other } of candidates) {
        const path = [],
          mid = scale(add(neuron.position, other.position), 0.5),
          lift = normalize([mid[0], mid[1] - 0.3, mid[2]]);
        for (let j = 0; j <= 18; j++) {
          const t = j / 18;
          path.push(
            add(
              add(scale(neuron.position, 1 - t), scale(other.position, t)),
              scale(lift, Math.sin(t * Math.PI) * 0.11),
            ),
          );
        }
        linePath(fibres, path, neuron.domain, random() * 6, 0.5);
      }
    });
  return {
    fibres: freezeArrays(fibres),
    dendrites: freezeArrays(dendrites),
    points: freezeArrays(points),
    anchors: CORTEX_DOMAINS.map((domain) => ({
      id: domain.id,
      position: getNeuralAnchor(domain.id),
    })),
    stats: {
      neurons: neurons.length,
      synapticTerminals: points.kinds.filter((value) => value === 1).length,
      branches: branchCount,
      domains: CORTEX_DOMAINS.length,
    },
    quality,
  };
}
