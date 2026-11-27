import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CORTEX_DOMAINS, DOMAIN_MAP } from '../config/domains';
import {
  buildNeuralModel,
  cortexSurface,
  getNeuralAnchor,
  NEURAL_QUALITY,
  seededRandom,
  validNeuralConnection,
} from './neuralGeometry';
import {
  neuralUniforms,
  makeNeuronMaterial,
  makeFibreMaterial,
  makeCortexMembrane,
  makeSignalMaterial,
} from './neuralMaterials';

function geometryFrom(data) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  const keys = {
    domains: 'aDomain',
    phases: 'aPhase',
    sizes: 'aSize',
    kinds: 'aKind',
    progress: 'aProgress',
    strengths: 'aStrength',
  };
  Object.entries(keys).forEach(([key, name]) => {
    if (data[key]) geometry.setAttribute(name, new THREE.BufferAttribute(data[key], 1));
  });
  geometry.computeBoundingSphere();
  return geometry;
}
function hemisphere(side) {
  const vertices = [],
    indices = [],
    latitude = 54,
    longitude = 62;
  for (let i = 0; i <= latitude; i++)
    for (let j = 0; j <= longitude; j++)
      vertices.push(
        ...cortexSurface(
          0.01 + (i / latitude) * (Math.PI - 0.02),
          -Math.PI / 2 + (j / longitude) * Math.PI,
          side,
          -0.028,
        ),
      );
  for (let i = 0; i < latitude; i++)
    for (let j = 0; j < longitude; j++) {
      const a = i * (longitude + 1) + j,
        b = a + longitude + 1;
      indices.push(...(side > 0 ? [a, b, a + 1, b, b + 1, a + 1] : [a, a + 1, b, b, a + 1, b + 1]));
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
function floorRing(radius, start = 0, arc = Math.PI * 2, color = '#438d9e', opacity = 0.22) {
  const points = [];
  for (let i = 0; i <= 160; i++) {
    const angle = start + (arc * i) / 160;
    points.push(new THREE.Vector3(Math.cos(angle) * radius, -2.15, Math.sin(angle) * radius));
  }
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
}
function routeCurve(connection) {
  const a = new THREE.Vector3(...getNeuralAnchor(connection.from)),
    b = new THREE.Vector3(...getNeuralAnchor(connection.to));
  const first = a.clone().lerp(b, 0.32),
    second = a.clone().lerp(b, 0.68);
  first.y += 0.15;
  first.z += 0.19;
  second.y -= 0.06;
  second.z += 0.19;
  return new THREE.CubicBezierCurve3(a, first, second, b);
}

export function createNeuralScene({
  mount,
  quality,
  getState,
  onSelect,
  onStatus,
  onStats,
  initialCamera,
}) {
  const settings = NEURAL_QUALITY[quality];
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: quality !== 'eco',
    powerPreference: quality === 'eco' ? 'low-power' : 'high-performance',
  });
  renderer.setClearColor(0x020a13, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.dpr));
  renderer.domElement.setAttribute(
    'aria-label',
    'Cérebro neural tridimensional. Use os controles ou arraste para girar; a roda aproxima e afasta.',
  );
  renderer.domElement.tabIndex = 0;
  mount.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 70);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = false;
  controls.minDistance = 3;
  controls.maxDistance = 17;
  controls.autoRotateSpeed = 0.24;
  controls.rotateSpeed = 0.65;
  controls.zoomSpeed = 0.7;
  const uniforms = neuralUniforms(),
    model = buildNeuralModel(quality);
  const brain = new THREE.Group();
  scene.add(brain);
  brain.add(new THREE.Points(geometryFrom(model.points), makeNeuronMaterial(uniforms)));
  brain.add(new THREE.LineSegments(geometryFrom(model.fibres), makeFibreMaterial(uniforms)));
  brain.add(new THREE.Mesh(geometryFrom(model.dendrites), makeFibreMaterial(uniforms, true)));
  const membrane = makeCortexMembrane(uniforms);
  brain.add(new THREE.Mesh(hemisphere(-1), membrane), new THREE.Mesh(hemisphere(1), membrane));
  const coreGeometry = geometryFrom({
    positions: new Float32Array([0, 0.1, 0]),
    domains: new Float32Array([0]),
    phases: new Float32Array([0]),
    sizes: new Float32Array([0.18]),
    kinds: new Float32Array([3]),
  });
  brain.add(new THREE.Points(coreGeometry, makeNeuronMaterial(uniforms)));
  const hitGeometry = new THREE.SphereGeometry(0.145, 12, 10);
  const hitMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const hitTargets = model.anchors.map((anchor) => {
    const mesh = new THREE.Mesh(hitGeometry, hitMaterial);
    mesh.position.fromArray(anchor.position);
    mesh.userData.domainId = anchor.id;
    brain.add(mesh);
    return mesh;
  });
  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(0.185, 0.19, 64),
    new THREE.MeshBasicMaterial({
      color: '#c5fff0',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  selectionRing.visible = false;
  scene.add(selectionRing);
  const floor = new THREE.Group();
  floor.add(
    floorRing(2.3),
    floorRing(2.43, 0.2, 4.9, '#70cdd0', 0.34),
    floorRing(2.67, 2.55, 2.0, '#69b84d', 0.27),
    floorRing(1.88, 0, Math.PI * 2, '#285d79', 0.2),
  );
  const ticks = [];
  for (let i = 0; i < 96; i++) {
    const angle = (i / 96) * Math.PI * 2,
      inner = i % 8 ? 2.75 : 2.69;
    ticks.push(
      Math.cos(angle) * inner,
      -2.15,
      Math.sin(angle) * inner,
      Math.cos(angle) * 2.79,
      -2.15,
      Math.sin(angle) * 2.79,
    );
  }
  const ticksGeometry = new THREE.BufferGeometry();
  ticksGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ticks, 3));
  floor.add(
    new THREE.LineSegments(
      ticksGeometry,
      new THREE.LineBasicMaterial({
        color: '#5eabb7',
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
      }),
    ),
  );
  scene.add(floor);
  const random = seededRandom(419),
    background = [];
  for (let i = 0; i < (quality === 'eco' ? 80 : 180); i++)
    background.push((random() - 0.5) * 15, (random() - 0.4) * 11, -3 - random() * 7);
  const bgGeometry = new THREE.BufferGeometry();
  bgGeometry.setAttribute('position', new THREE.Float32BufferAttribute(background, 3));
  scene.add(
    new THREE.Points(
      bgGeometry,
      new THREE.PointsMaterial({
        color: '#3e8296',
        size: 0.018,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      }),
    ),
  );
  const signalMaterial = makeSignalMaterial(uniforms);
  const signalLine = new THREE.Line(new THREE.BufferGeometry(), signalMaterial);
  signalLine.visible = false;
  scene.add(signalLine);
  const pulseData = {
    positions: new Float32Array(3 * 4),
    domains: new Float32Array(4),
    phases: new Float32Array([0, 1, 2, 3]),
    sizes: new Float32Array([0.085, 0.046, 0.032, 0.024]),
    kinds: new Float32Array([3, 3, 3, 3]),
  };
  const pulseGeometry = geometryFrom(pulseData),
    pulse = new THREE.Points(pulseGeometry, makeNeuronMaterial(uniforms));
  pulse.frustumCulled = false;
  pulse.visible = false;
  scene.add(pulse);
  const tooltip = document.createElement('div');
  tooltip.className = 'neural-tooltip';
  tooltip.hidden = true;
  mount.appendChild(tooltip);
  const raycaster = new THREE.Raycaster(),
    pointer = new THREE.Vector2(),
    projected = new THREE.Vector3(),
    destination = new THREE.Vector3();
  let destroyed = false,
    rendering = false,
    frame = 0,
    lastFrame = 0,
    elapsed = 0,
    wakeFrames = 45,
    manualUntil = 0,
    focusTarget = null,
    hovered = '',
    lastConnection = '',
    curve = null,
    previousFocus = '',
    visible = !document.hidden,
    contextLost = false,
    cameraIsHome = true;
  const initialDirection = new THREE.Vector3(7.8, 2.6, 4.8).normalize();
  const homeTarget = new THREE.Vector3(0, -0.2, 0);
  const homeDistance = () => 6.1 * Math.max(1, 0.98 / Math.max(0.3, camera.aspect));
  const reset = () => {
    cameraIsHome = true;
    focusTarget = null;
    controls.target.copy(homeTarget);
    camera.position.copy(initialDirection).multiplyScalar(homeDistance()).add(homeTarget);
    manualUntil = performance.now() + 3500;
    wake(45);
  };
  const resize = () => {
    const width = Math.max(1, mount.clientWidth),
      height = Math.max(1, mount.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    uniforms.uPixelScale.value =
      (height * renderer.getPixelRatio()) /
      (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    if (cameraIsHome) {
      camera.position
        .copy(initialDirection)
        .multiplyScalar(Math.min(16, homeDistance()))
        .add(homeTarget);
      controls.target.copy(homeTarget);
    }
    wake(30);
  };
  function focus(id, direct = false) {
    const anchor = getNeuralAnchor(id);
    if (!anchor) return;
    cameraIsHome = false;
    const target = new THREE.Vector3(...anchor);
    const direction = camera.position.clone().sub(controls.target).normalize();
    focusTarget = {
      target,
      position: target.clone().add(direction.multiplyScalar(direct ? 4.1 : 5.2)),
    };
    manualUntil = performance.now() + 7000;
    wake(100);
  }
  function wake(frames = 30) {
    wakeFrames = Math.max(wakeFrames, frames);
    if (!frame && !rendering && !destroyed && visible && !contextLost)
      frame = requestAnimationFrame(animate);
  }
  function animate(now) {
    frame = 0;
    if (destroyed || !visible || contextLost) return;
    const state = getState(),
      moving = !state.paused && !state.reducedMotion;
    const delta = lastFrame ? Math.min(0.08, (now - lastFrame) / 1000) : 0.016;
    const framePeriod = 1000 / (moving ? settings.fps : 30);
    if (lastFrame && now - lastFrame < framePeriod - 1) {
      frame = requestAnimationFrame(animate);
      return;
    }
    lastFrame = now;
    rendering = true;
    if (moving) elapsed += delta;
    uniforms.uTime.value = elapsed;
    const active = state.activeDomains || [];
    CORTEX_DOMAINS.forEach((domain, i) => {
      const target =
        domain.id === state.selectedDomain || domain.id === hovered
          ? 1.1
          : domain.id === state.speakingDomain
            ? 1
            : active.includes(domain.id)
              ? 0.48
              : 0;
      uniforms.uActivity.value[i] = THREE.MathUtils.damp(
        uniforms.uActivity.value[i],
        target,
        5.4,
        delta,
      );
    });
    const connection = state.activeConnection;
    const connectionKey = validNeuralConnection(connection)
      ? `${connection.from}>${connection.to}:${connection.id || ''}`
      : '';
    if (connectionKey !== lastConnection) {
      lastConnection = connectionKey;
      signalLine.visible = Boolean(connectionKey);
      if (connectionKey) {
        curve = routeCurve(connection);
        const points = curve.getPoints(92),
          geometry = new THREE.BufferGeometry().setFromPoints(points);
        geometry.setAttribute(
          'aProgress',
          new THREE.Float32BufferAttribute(
            points.map((_, i) => i / (points.length - 1)),
            1,
          ),
        );
        signalLine.geometry.dispose();
        signalLine.geometry = geometry;
        signalMaterial.uniforms.uSignalColor.value.set(
          DOMAIN_MAP[connection.to]?.color || '#b7fff0',
        );
        signalMaterial.uniforms.uStarted.value = elapsed;
        const index = CORTEX_DOMAINS.findIndex((domain) => domain.id === connection.to);
        pulseGeometry.getAttribute('aDomain').array.fill(Math.max(0, index));
        pulseGeometry.getAttribute('aDomain').needsUpdate = true;
      } else curve = null;
    }
    uniforms.uSignal.value = THREE.MathUtils.damp(
      uniforms.uSignal.value,
      state.processing && curve ? 1 : 0,
      3,
      delta,
    );
    pulse.visible = Boolean(curve && uniforms.uSignal.value > 0.08);
    if (pulse.visible) {
      const lead = ((elapsed - signalMaterial.uniforms.uStarted.value) * 0.48) % 1;
      for (let i = 0; i < 4; i++) {
        curve.getPoint((lead - i * 0.025 + 1) % 1, destination);
        pulseGeometry
          .getAttribute('position')
          .setXYZ(i, destination.x, destination.y, destination.z);
      }
      pulseGeometry.getAttribute('position').needsUpdate = true;
    }
    if (state.speakingDomain !== previousFocus) {
      previousFocus = state.speakingDomain;
      if (previousFocus && state.autoFocus && moving && now > manualUntil) focus(previousFocus);
    }
    if (focusTarget) {
      const factor = 1 - Math.exp(-delta * 3.8);
      controls.target.lerp(focusTarget.target, factor);
      camera.position.lerp(focusTarget.position, factor);
      if (
        controls.target.distanceTo(focusTarget.target) < 0.018 &&
        camera.position.distanceTo(focusTarget.position) < 0.03
      )
        focusTarget = null;
    }
    controls.autoRotate = Boolean(state.autoRotate && moving && !focusTarget && now > manualUntil);
    controls.update(delta);
    if (moving) floor.rotation.y = Math.sin(elapsed * 0.045) * 0.035;
    const labelId = hovered || state.selectedDomain || state.speakingDomain;
    const labelPos = getNeuralAnchor(labelId);
    const showLabel = state.labels && labelPos && DOMAIN_MAP[labelId];
    tooltip.hidden = !showLabel;
    selectionRing.visible = Boolean(labelPos);
    if (labelPos) {
      selectionRing.position.fromArray(labelPos);
      selectionRing.quaternion.copy(camera.quaternion);
      selectionRing.material.color.set(DOMAIN_MAP[labelId]?.color || '#c6fff5');
      if (showLabel) {
        projected.fromArray(labelPos).project(camera);
        tooltip.textContent = DOMAIN_MAP[labelId].label;
        tooltip.style.left = `${Math.max(65, Math.min(mount.clientWidth - 65, (projected.x * 0.5 + 0.5) * mount.clientWidth))}px`;
        tooltip.style.top = `${Math.max(18, Math.min(mount.clientHeight - 24, (-projected.y * 0.5 + 0.5) * mount.clientHeight - 34))}px`;
        tooltip.style.setProperty('--domain-color', DOMAIN_MAP[labelId].color);
        tooltip.hidden = projected.z > 1;
      }
    }
    renderer.render(scene, camera);
    mount.dataset.cameraDistance = camera.position.distanceTo(controls.target).toFixed(2);
    mount.dataset.activeDomains = active.join(',');
    mount.dataset.signal = connectionKey;
    mount.dataset.motion = moving ? 'running' : 'paused';
    mount.dataset.visualTime = elapsed.toFixed(3);
    wakeFrames = Math.max(0, wakeFrames - 1);
    rendering = false;
    if (!frame && (moving || wakeFrames || focusTarget)) frame = requestAnimationFrame(animate);
  }
  const hitAt = (event) => {
    const bounds = renderer.domElement.getBoundingClientRect();
    pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      (-(event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects(hitTargets, false)[0]?.object?.userData?.domainId || '';
  };
  const pointerMove = (event) => {
    if (event.buttons) return;
    const id = hitAt(event);
    if (id !== hovered) {
      hovered = id;
      renderer.domElement.style.cursor = id ? 'pointer' : 'grab';
      wake(25);
    }
  };
  const pointerLeave = () => {
    hovered = '';
    wake(25);
  };
  const doubleClick = (event) => {
    const id = hitAt(event);
    if (id) {
      onSelect(id);
      focus(id, true);
    }
  };
  const interactionStart = () => {
    manualUntil = performance.now() + 9000;
    focusTarget = null;
    cameraIsHome = false;
    wake(50);
  };
  const interactionChange = () => wake(20);
  const keyboard = (event) => {
    if (['+', '=', '-', '_', 'Home'].includes(event.key)) {
      event.preventDefault();
      if (event.key === 'Home') reset();
      else zoom(event.key === '-' || event.key === '_' ? 1.18 : 0.84);
    }
  };
  const zoom = (factor) => {
    interactionStart();
    const offset = camera.position.clone().sub(controls.target);
    const distance = THREE.MathUtils.clamp(
      offset.length() * factor,
      controls.minDistance,
      controls.maxDistance,
    );
    camera.position.copy(controls.target).add(offset.normalize().multiplyScalar(distance));
    wake(40);
  };
  const visibility = () => {
    visible = !document.hidden;
    if (!visible && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    lastFrame = 0;
    if (visible) wake(40);
  };
  const lost = (event) => {
    event.preventDefault();
    contextLost = true;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    onStatus('lost');
  };
  const restored = () => {
    contextLost = false;
    onStatus('ready');
    lastFrame = 0;
    wake(60);
  };
  renderer.domElement.addEventListener('pointermove', pointerMove);
  renderer.domElement.addEventListener('pointerleave', pointerLeave);
  renderer.domElement.addEventListener('dblclick', doubleClick);
  renderer.domElement.addEventListener('keydown', keyboard);
  renderer.domElement.addEventListener('webglcontextlost', lost);
  renderer.domElement.addEventListener('webglcontextrestored', restored);
  controls.addEventListener('start', interactionStart);
  controls.addEventListener('change', interactionChange);
  document.addEventListener('visibilitychange', visibility);
  const observer = new ResizeObserver(resize);
  observer.observe(mount);
  resize();
  if (initialCamera) {
    camera.position.fromArray(initialCamera.position);
    controls.target.fromArray(initialCamera.target);
    cameraIsHome = false;
  } else reset();
  mount.dataset.quality = quality;
  mount.dataset.renderMode = 'webgl-neural';
  mount.dataset.neurons = String(model.stats.neurons);
  onStats({ ...model.stats, quality });
  onStatus('ready');
  wake(45);
  return {
    reset,
    zoomIn: () => zoom(0.82),
    zoomOut: () => zoom(1.22),
    focus: (id) => focus(id, true),
    invalidate: () => wake(45),
    getCamera: () => ({
      position: camera.position.toArray(),
      target: controls.target.toArray(),
    }),
    dispose() {
      destroyed = true;
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', visibility);
      renderer.domElement.removeEventListener('pointermove', pointerMove);
      renderer.domElement.removeEventListener('pointerleave', pointerLeave);
      renderer.domElement.removeEventListener('dblclick', doubleClick);
      renderer.domElement.removeEventListener('keydown', keyboard);
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      renderer.domElement.removeEventListener('webglcontextrestored', restored);
      controls.removeEventListener('start', interactionStart);
      controls.removeEventListener('change', interactionChange);
      controls.dispose();
      const geometries = new Set(),
        materials = new Set();
      scene.traverse((node) => {
        const object = /** @type {THREE.Mesh} */ (node);
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) {
          if (Array.isArray(object.material))
            object.material.forEach((material) => materials.add(material));
          else materials.add(object.material);
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      tooltip.remove();
      delete mount.dataset.renderMode;
    },
  };
}
