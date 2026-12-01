/*
 * The Network prototype's 3D globe, built directly on `three` (already a dependency; this is the only prototype file that
 * imports it, and it is loaded on demand). The app's own globe (src/features/globe/createGlobeScene.ts) is closed: it can be
 * paused and disposed, but not selected, zoomed or picked, so it cannot be used here. This one reuses the app's Earth textures
 * (public/textures) and its pure helpers (latLonToVec3, arcPoints, clampTilt) read-only.
 *
 * It draws only what it is given: places (a name and a latitude and longitude) and corridors (two places). It has no
 * liquidity, availability or status to show. The travelling signals are an illustration of direction, not data.
 */
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Points,
  Quaternion,
  Raycaster,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TextureLoader,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
} from "three";
import { clampTilt } from "../../features/globe/dragRotation";
import { angleBetween, arcPoints, latLonToVec3, slerp } from "../../features/globe/geo";

export type GlobePlace = { id: string; name: string; lat: number; lon: number };
export type GlobeCorridor = { id: string; from: string; to: string; color: number };
export type Selection = { kind: "corridor"; id: string } | { kind: "country"; id: string } | null;
export type LabelPos = { id: string; x: number; y: number; visible: boolean };

export type NetworkGlobeOptions = {
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  places: GlobePlace[];
  corridors: GlobeCorridor[];
  lightsUrl: string;
  landUrl: string;
  /** Still globe: no auto-rotation, no inertia, no easing. Selecting jumps straight to the view. */
  reducedMotion: boolean;
  paused: boolean;
  onPick: (selection: Selection) => void;
  onHover: (selection: Selection) => void;
  /** Where each place's label belongs, every frame. Written straight to the DOM by the caller, never to React state. */
  onLabels: (labels: LabelPos[]) => void;
  onContextLost: () => void;
};

export type NetworkGlobe = {
  select: (selection: Selection) => void;
  setPaused: (paused: boolean) => void;
  zoomBy: (factor: number) => void;
  rotateBy: (dYaw: number, dPitch: number) => void;
  reset: () => void;
  dispose: () => void;
};

const FOV = 36;
const ZOOM_MIN = 0.6;
const ZOOM_MAX = 1.9;
const AUTO_TURN_S = 110; // one turn
const SIGNALS = 3;
const TRAIL = 5;
const SIGNAL_SPEED = 0.11; // fraction of the arc per second

const EARTH_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  void main() {
    vUv = uv;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const EARTH_FRAG = /* glsl */ `
  uniform sampler2D uLights;
  uniform sampler2D uLand;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalView;
  float gridLine(float v, float n) {
    float x = fract(v * n);
    float d = min(x, 1.0 - x);
    float w = fwidth(v * n);
    return 1.0 - smoothstep(0.0, w * 1.3, d);
  }
  void main() {
    vec3 n = normalize(vNormalView);
    float land = texture2D(uLand, vUv).r;
    float lights = texture2D(uLights, vUv).r;
    vec3 ocean = vec3(0.027, 0.055, 0.115);
    vec3 ground = vec3(0.082, 0.130, 0.235);
    vec3 col = mix(ocean, ground, land);
    vec3 sun = normalize(vec3(-0.45, 0.5, 0.75));
    col *= 0.34 + 0.66 * clamp(dot(n, sun), 0.0, 1.0);
    float facing = clamp(n.z, 0.0, 1.0);
    col += vec3(0.85, 0.72, 0.48) * pow(lights, 0.9) * (0.25 + 0.75 * facing) * 0.9;
    float grat = max(gridLine(vUv.x, 24.0), gridLine(vUv.y, 12.0));
    col += vec3(0.21, 0.81, 1.0) * grat * 0.085 * (0.35 + 0.65 * facing);
    col += vec3(0.6, 0.6, 0.62) * pow(1.0 - facing, 3.2) * 0.26;
    gl_FragColor = vec4(col, uOpacity);
  }
`;

const ATMOS_VERT = /* glsl */ `
  varying vec3 vNormalView;
  void main() {
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const ATMOS_FRAG = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vNormalView;
  void main() {
    float f = clamp(-normalize(vNormalView).z * 2.0, 0.0, 1.0);
    gl_FragColor = vec4(vec3(0.62, 0.62, 0.64), pow(f, 2.4) * 0.55 * uOpacity);
  }
`;

const SIGNAL_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  uniform float uScale;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const SIGNAL_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(uColor, a * a * vAlpha);
  }
`;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const wrapPi = (x: number) => ((((x + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;

/** The view (a yaw and a pitch) that brings a latitude and longitude to the middle of the globe. */
function viewFor(lat: number, lon: number) {
  return { yaw: -Math.PI / 2 - (lon * Math.PI) / 180, pitch: clampTilt((lat * Math.PI) / 180) };
}

export async function createNetworkGlobe(options: NetworkGlobeOptions): Promise<NetworkGlobe> {
  const { canvas, container, places, corridors } = options;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true }); // throws when WebGL is unavailable
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  let lights: Texture;
  let land: Texture;
  try {
    const loader = new TextureLoader();
    [lights, land] = await Promise.all([loader.loadAsync(options.lightsUrl), loader.loadAsync(options.landUrl)]);
  } catch (error) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }
  lights.anisotropy = land.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 50);
  const pitchGroup = new Group();
  const yawGroup = new Group();
  pitchGroup.add(yawGroup);
  scene.add(pitchGroup);

  const uOpacity = { value: 0 };
  const earth = new Mesh(
    new SphereGeometry(1, 128, 96),
    new ShaderMaterial({ vertexShader: EARTH_VERT, fragmentShader: EARTH_FRAG, transparent: true, uniforms: { uLights: { value: lights }, uLand: { value: land }, uOpacity } }),
  );
  yawGroup.add(earth);
  const atmosphere = new Mesh(
    new SphereGeometry(1.12, 64, 48),
    new ShaderMaterial({ vertexShader: ATMOS_VERT, fragmentShader: ATMOS_FRAG, transparent: true, side: BackSide, blending: AdditiveBlending, depthWrite: false, uniforms: { uOpacity } }),
  );
  pitchGroup.add(atmosphere);

  // ----- places
  const placeById = new Map(places.map((p) => [p.id, p]));
  const colorOfPlace = new Map<string, number>();
  for (const c of corridors) {
    colorOfPlace.set(c.from, c.color);
    colorOfPlace.set(c.to, c.color);
  }
  const Z = new Vector3(0, 0, 1);
  const pickables: Mesh[] = [];
  const markers = places.map((p) => {
    const normal = new Vector3(...latLonToVec3(p.lat, p.lon));
    const color = new Color(colorOfPlace.get(p.id) ?? 0xffffff);
    const core = new Mesh(new SphereGeometry(0.017, 20, 14), new MeshBasicMaterial({ color }));
    core.position.copy(normal).multiplyScalar(1.006);
    const ring = new Mesh(new RingGeometry(0.04, 0.046, 48), new MeshBasicMaterial({ color, transparent: true, opacity: 0.0, depthWrite: false, blending: AdditiveBlending }));
    ring.position.copy(normal).multiplyScalar(1.008);
    ring.quaternion.copy(new Quaternion().setFromUnitVectors(Z, normal));
    const hit = new Mesh(new SphereGeometry(0.06, 12, 8), new MeshBasicMaterial({ visible: false }));
    hit.position.copy(normal).multiplyScalar(1.006);
    hit.userData = { kind: "country", id: p.id };
    yawGroup.add(core, ring, hit);
    pickables.push(hit);
    return { id: p.id, normal, core, ring };
  });

  // ----- corridors: a thin lit arc, a glow, a thick arc for the selected one, and a fat invisible one to click
  const arcs = corridors.map((c) => {
    const a = placeById.get(c.from);
    const b = placeById.get(c.to);
    if (!a || !b) throw new Error(`The corridor ${c.id} names a place that is not in the list.`);
    const curve = new CatmullRomCurve3(arcPoints([a.lat, a.lon], [b.lat, b.lon], 96, 1.006).map((p) => new Vector3(...p)));
    const color = new Color(c.color);
    const make = (radius: number, opacity: number, additive: boolean) => {
      const material = new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
      if (additive) material.blending = AdditiveBlending;
      const mesh = new Mesh(new TubeGeometry(curve, 160, radius, 8, false), material);
      yawGroup.add(mesh);
      return mesh;
    };
    const line = make(0.0042, 0.8, false);
    const glow = make(0.012, 0.12, true);
    const thick = make(0.0085, 0.0, false);
    const hit = new Mesh(new TubeGeometry(curve, 96, 0.03, 6, false), new MeshBasicMaterial({ visible: false }));
    hit.userData = { kind: "corridor", id: c.id };
    yawGroup.add(hit);
    pickables.push(hit);

    // The travelling signals: a head and a fading trail, each its own point, drawn on this arc only.
    const count = SIGNALS * TRAIL;
    const geometry = new BufferGeometry();
    const pos = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const alpha = new Float32Array(count);
    geometry.setAttribute("position", new BufferAttribute(pos, 3));
    geometry.setAttribute("aSize", new BufferAttribute(size, 1));
    geometry.setAttribute("aAlpha", new BufferAttribute(alpha, 1));
    const signalMaterial = new ShaderMaterial({ vertexShader: SIGNAL_VERT, fragmentShader: SIGNAL_FRAG, transparent: true, blending: AdditiveBlending, depthWrite: false, uniforms: { uColor: { value: color }, uScale: { value: 600 } } });
    const points = new Points(geometry, signalMaterial);
    points.frustumCulled = false;
    points.visible = false;
    yawGroup.add(points);

    const va = latLonToVec3(a.lat, a.lon);
    const vb = latLonToVec3(b.lat, b.lon);
    const mid = slerp(va, vb, 0.5);
    const midLat = (Math.asin(Math.max(-1, Math.min(1, mid[1]))) * 180) / Math.PI;
    const midLon = (Math.atan2(-mid[2], mid[0]) * 180) / Math.PI;
    return { id: c.id, curve, line, glow, thick, points, geometry, signalMaterial, midLat, midLon, angle: angleBetween(va, vb) };
  });

  // ----- state
  let selection: Selection = null;
  let hover: Selection = null;
  let paused = options.paused;
  let yaw = viewFor(35, -30).yaw;
  let pitch = clampTilt(0.5);
  let targetYaw = yaw;
  let targetPitch = pitch;
  let focusing = false;
  let zoom = 1;
  let targetZoom = 1;
  let fit = 3.9;
  let yawVel = 0;
  let pitchVel = 0;
  let animTime = 0;
  let fade = options.reducedMotion ? 1 : 0;
  let raf = 0;
  let last = performance.now();
  let disposed = false;

  // ----- selection looks
  const applySelection = () => {
    const country = selection?.kind === "country" ? selection.id : null;
    for (const a of arcs) {
      const on = selection?.kind === "corridor" && selection.id === a.id;
      const hovered = hover?.kind === "corridor" && hover.id === a.id;
      const anySelected = selection?.kind === "corridor";
      (a.line.material as MeshBasicMaterial).opacity = on ? 1 : hovered ? 0.95 : anySelected ? 0.34 : 0.82;
      (a.glow.material as MeshBasicMaterial).opacity = on ? 0.3 : hovered ? 0.2 : anySelected ? 0.04 : 0.12;
      (a.thick.material as MeshBasicMaterial).opacity = on ? 0.95 : 0;
      // Paused, the signals stay where they are; they are only hidden when the corridor is not the selected one.
      a.points.visible = on;
    }
    for (const m of markers) {
      const isSel = country === m.id || (selection?.kind === "corridor" && corridors.some((c) => c.id === selection?.id && (c.from === m.id || c.to === m.id)));
      const isHover = hover?.kind === "country" && hover.id === m.id;
      m.core.scale.setScalar(isSel ? 1.7 : isHover ? 1.4 : 1);
    }
  };

  const focusOn = (lat: number, lon: number, z: number) => {
    const v = viewFor(lat, lon);
    targetZoom = z;
    if (options.reducedMotion) {
      yaw = targetYaw = v.yaw;
      pitch = targetPitch = v.pitch;
      zoom = z;
      focusing = false;
    } else {
      targetYaw = yaw + wrapPi(v.yaw - yaw);
      targetPitch = v.pitch;
      focusing = true;
    }
  };

  // ----- size
  const size2 = new Vector2(1, 1);
  const resize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    size2.set(w, h);
    // The sphere fills about 82% of the smaller side at zoom 1.
    fit = 1 / (0.82 * Math.tan((FOV * Math.PI) / 360)) * Math.max(1, h / w);
    const scale = (h * renderer.getPixelRatio()) / (2 * Math.tan((FOV * Math.PI) / 360));
    for (const a of arcs) a.signalMaterial.uniforms.uScale!.value = scale;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  // ----- the frame
  const wp = new Vector3();
  const camDir = new Vector3();
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const frame = (now: number) => {
    if (disposed) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!paused) animTime += dt;
    if (fade < 1) fade = Math.min(1, fade + dt / 1.1);
    uOpacity.value = fade;

    // rotation: easing toward a focus, inertia after a drag, a slow turn when nothing is selected
    if (focusing) {
      const k = 1 - Math.exp(-dt * 3.2);
      yaw += (targetYaw - yaw) * k;
      pitch += (targetPitch - pitch) * k;
      zoom += (targetZoom - zoom) * k;
      if (Math.abs(targetYaw - yaw) < 0.002 && Math.abs(targetPitch - pitch) < 0.002) focusing = false;
    } else {
      if (!options.reducedMotion) {
        yaw += yawVel * dt;
        pitch = clampTilt(pitch + pitchVel * dt);
        const decay = Math.exp(-dt * 3);
        yawVel *= decay;
        pitchVel *= decay;
        if (!paused && selection === null && Math.abs(yawVel) < 0.05) yaw += dt * ((2 * Math.PI) / AUTO_TURN_S);
        zoom += (targetZoom - zoom) * (1 - Math.exp(-dt * 8));
      } else {
        zoom = targetZoom;
      }
    }
    yawGroup.rotation.y = yaw;
    pitchGroup.rotation.x = pitch;
    camera.position.set(0, 0, fit * zoom);
    camera.lookAt(0, 0, 0);

    // markers and signals
    const selId = selection?.kind === "country" ? selection.id : null;
    for (const m of markers) {
      const on = selId === m.id;
      const ringMat = m.ring.material as MeshBasicMaterial;
      if (on) {
        const t = options.reducedMotion || paused ? 0.4 : (animTime * 0.9) % 1;
        m.ring.scale.setScalar(1 + t * 1.6);
        ringMat.opacity = 0.75 * (1 - t);
      } else ringMat.opacity = 0;
    }
    for (const a of arcs) {
      if (!a.points.visible) continue;
      const pos = a.geometry.getAttribute("position") as BufferAttribute;
      const sz = a.geometry.getAttribute("aSize") as BufferAttribute;
      const al = a.geometry.getAttribute("aAlpha") as BufferAttribute;
      for (let s = 0; s < SIGNALS; s += 1) {
        const head = (animTime * SIGNAL_SPEED + s / SIGNALS) % 1;
        for (let k = 0; k < TRAIL; k += 1) {
          const t = Math.max(0, head - k * 0.011);
          const p = a.curve.getPointAt(t);
          const i = s * TRAIL + k;
          pos.setXYZ(i, p.x, p.y, p.z);
          sz.setX(i, k === 0 ? 0.062 : 0.045 - k * 0.0055);
          al.setX(i, (k === 0 ? 1 : 0.62 - k * 0.11) * smoothstep(0, 0.05, head) * smoothstep(1, 0.95, head));
        }
      }
      pos.needsUpdate = true;
      sz.needsUpdate = true;
      al.needsUpdate = true;
    }

    scene.updateMatrixWorld(true);
    renderer.render(scene, camera);

    // where each label belongs
    camDir.copy(camera.position).normalize();
    options.onLabels(
      markers.map((m) => {
        wp.copy(m.normal).multiplyScalar(1.03).applyMatrix4(yawGroup.matrixWorld);
        const facing = wp.clone().normalize().dot(camDir);
        wp.project(camera);
        return { id: m.id, x: (wp.x * 0.5 + 0.5) * size2.x, y: (-wp.y * 0.5 + 0.5) * size2.y, visible: facing > 0.16 };
      }),
    );
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame((t) => {
    last = t;
    frame(t);
  });

  // ----- pointer: drag to turn, click to pick, hover to preview
  const pick = (clientX: number, clientY: number): Selection => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1));
    raycaster.setFromCamera(ndc, camera);
    const earthHit = raycaster.intersectObject(earth, false)[0]?.distance ?? Number.POSITIVE_INFINITY;
    const hits = raycaster.intersectObjects(pickables, false).filter((h) => h.distance < earthHit + 0.04);
    const markerHit = hits.find((h) => h.object.userData.kind === "country");
    const hit = markerHit ?? hits[0];
    if (!hit) return null;
    const { kind, id } = hit.object.userData as { kind: "country" | "corridor"; id: string };
    return { kind, id };
  };
  let down: { id: number; x: number; y: number; moved: number } | null = null;
  let lastX = 0;
  let lastY = 0;
  const sensitivity = () => 2.6 / Math.max(1, Math.min(size2.x, size2.y));
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    focusing = false;
    yawVel = pitchVel = 0;
  };
  const onMove = (e: PointerEvent) => {
    if (down && e.pointerId === down.id) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      down.moved += Math.abs(dx) + Math.abs(dy);
      const s = sensitivity() / Math.max(0.5, zoom);
      yaw += dx * s;
      pitch = clampTilt(pitch + dy * s);
      yawVel = (dx * s) / 0.016;
      pitchVel = (dy * s) / 0.016;
      canvas.style.cursor = "grabbing";
      return;
    }
    const h = pick(e.clientX, e.clientY);
    const same = h?.kind === hover?.kind && h?.id === hover?.id;
    if (!same) {
      hover = h;
      canvas.style.cursor = h ? "pointer" : "grab";
      applySelection();
      options.onHover(h);
    }
  };
  const onUp = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    const wasClick = down.moved < 5;
    down = null;
    canvas.style.cursor = "grab";
    if (wasClick) {
      const h = pick(e.clientX, e.clientY);
      if (h) options.onPick(h);
    }
  };
  const onLeave = () => {
    if (hover) {
      hover = null;
      applySelection();
      options.onHover(null);
    }
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    targetZoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, targetZoom * Math.exp(e.deltaY * 0.0012)));
  };
  canvas.style.touchAction = "none";
  canvas.style.cursor = "grab";
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  const onLost = (e: Event) => {
    e.preventDefault();
    options.onContextLost();
  };
  canvas.addEventListener("webglcontextlost", onLost);

  applySelection();

  return {
    select(next) {
      selection = next;
      applySelection();
      if (!next) return;
      if (next.kind === "corridor") {
        const a = arcs.find((x) => x.id === next.id);
        if (a) focusOn(a.midLat, a.midLon, 1.08 + 0.28 * clamp01((a.angle - 1.5) / 0.9));
      } else {
        const p = placeById.get(next.id);
        if (p) focusOn(p.lat, p.lon, 0.82);
      }
    },
    setPaused(next) {
      paused = next;
      if (paused) yawVel = pitchVel = 0;
      applySelection();
    },
    zoomBy(factor) {
      targetZoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, targetZoom * factor));
    },
    rotateBy(dYaw, dPitch) {
      focusing = false;
      yaw += dYaw;
      pitch = clampTilt(pitch + dPitch);
    },
    reset() {
      selection = null;
      applySelection();
      const v = viewFor(35, -30);
      targetZoom = 1;
      if (options.reducedMotion) {
        yaw = targetYaw = v.yaw;
        pitch = targetPitch = clampTilt(0.5);
        zoom = 1;
      } else {
        targetYaw = yaw + wrapPi(v.yaw - yaw);
        targetPitch = clampTilt(0.5);
        focusing = true;
      }
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("webglcontextlost", onLost);
      scene.traverse((o) => {
        if (o instanceof Mesh || o instanceof Points) {
          o.geometry.dispose();
          const m = o.material;
          (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
        }
      });
      lights.dispose();
      land.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
