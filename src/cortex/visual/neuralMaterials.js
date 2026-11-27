import * as THREE from 'three';
import { CORTEX_DOMAINS } from '../config/domains';

export function neuralUniforms() {
  return {
    uTime: { value: 0 },
    uPixelScale: { value: 500 },
    uActivity: { value: new Float32Array(CORTEX_DOMAINS.length) },
    uPalette: {
      value: CORTEX_DOMAINS.map((domain) => new THREE.Color(domain.color)),
    },
    uSignal: { value: 0 },
  };
}
const uniformsGLSL = `
  uniform float uTime;
  uniform float uActivity[11];
  uniform vec3 uPalette[11];
  attribute float aDomain;
  attribute float aPhase;
`;
export function makeNeuronMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `${uniformsGLSL}
      uniform float uPixelScale;
      attribute float aSize;
      attribute float aKind;
      varying vec3 vColor;
      varying float vLevel;
      varying float vKind;
      varying float vPhase;
      void main() {
        int region = int(aDomain + 0.5);
        vLevel = uActivity[region]; vKind = aKind; vPhase = aPhase;
        vec3 resting = mix(vec3(0.10, 0.51, 0.68), vec3(0.16, 0.72, 0.64), 0.5 + 0.5 * sin(aPhase));
        vColor = mix(resting, uPalette[region], clamp(vLevel, 0.0, 1.0));
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * 3.5 * uPixelScale / max(0.5, -mv.z) * (1.0 + vLevel * 0.19), 1.0, 96.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vColor; varying float vLevel; varying float vKind; varying float vPhase;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float r = length(uv) * 2.0;
        if (r > 1.0) discard;
        float theta = atan(uv.y, uv.x);
        float organic = r * (1.0 + 0.09 * sin(theta * 5.0 + vPhase) + 0.065 * cos(theta * 3.0));
        float nucleus = exp(-organic * organic * 150.0);
        float soma = exp(-organic * organic * 31.0);
        float halo = pow(max(0.0, 1.0 - r), 3.6);
        float membrane = exp(-pow((organic - 0.27) * 23.0, 2.0));
        float cell = step(1.5, vKind);
        float light = nucleus * 0.9 + soma * 0.4 + halo * 0.26 + membrane * 0.13 * cell;
        float breath = 0.88 + 0.12 * sin(uTime * 1.55 + vPhase);
        float opacity = (vKind < 0.5 ? 0.24 : vKind < 1.5 ? 0.58 : 1.0) * (0.72 + vLevel * 0.6);
        vec3 color = mix(vColor, vec3(0.87, 0.99, 1.0), nucleus * cell * 0.9);
        gl_FragColor = vec4(color * (0.9 + vLevel * 0.9), light * opacity * breath);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
export function makeFibreMaterial(uniforms, ribbon = false) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uRibbon: { value: ribbon ? 1 : 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `${uniformsGLSL}
      attribute float aProgress; attribute float aStrength;
      varying vec3 vColor; varying float vLevel; varying float vProgress; varying float vPhase; varying float vStrength;
      void main() {
        int region = int(aDomain + 0.5); vLevel = uActivity[region];
        vColor = mix(vec3(0.065, 0.40, 0.58), uPalette[region], clamp(vLevel, 0.0, 1.0));
        vProgress = aProgress; vPhase = aPhase; vStrength = aStrength;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime; uniform float uRibbon;
      varying vec3 vColor; varying float vLevel; varying float vProgress; varying float vPhase; varying float vStrength;
      void main() {
        float wave = fract(vProgress * 0.78 - uTime * (0.15 + vLevel * 0.18) + vPhase);
        float pulse = pow(max(0.0, 1.0 - abs(wave - 0.5) * 15.0), 2.5);
        float base = mix(0.28, 0.59, uRibbon);
        float opacity = vStrength * (base + vLevel * 0.42 + pulse * (0.10 + vLevel * 0.72));
        vec3 color = mix(vColor, vec3(0.75, 0.98, 1.0), pulse * vLevel * 0.7);
        gl_FragColor = vec4(color * (0.90 + vLevel * 0.62), min(0.95, opacity));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
export function makeCortexMembrane(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vNormal; varying vec3 vView;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vNormal = normalize(normalMatrix * normal); vView = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }
    `,
    fragmentShader: `varying vec3 vNormal; varying vec3 vView;
      void main() { float edge = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.8); gl_FragColor = vec4(0.13, 0.48, 0.64, 0.011 + edge * 0.075);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
export function makeSignalMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      uSignalColor: { value: new THREE.Color('#b7f9e4') },
      uStarted: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aProgress; varying float vProgress; void main() { vProgress = aProgress; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime; uniform float uStarted; uniform vec3 uSignalColor; uniform float uSignal; varying float vProgress;
      void main() { float lead = fract(vProgress - (uTime - uStarted) * 0.48); float head = pow(max(0.0, 1.0 - abs(lead - 0.5) * 21.0), 3.0); float trail = pow(max(0.0, 1.0 - lead), 9.0); gl_FragColor = vec4(mix(uSignalColor, vec3(1.0), head), uSignal * (0.18 + head * 0.8 + trail * 0.45));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
