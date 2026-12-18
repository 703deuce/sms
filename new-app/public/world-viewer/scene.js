import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { GLTFLoader } from "three/addons/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/addons/RoundedBoxGeometry.js";

export const CUBE_SPECS = {
  nova: {
    name: "Nova",
    color: 0x4f46e5,
    emissive: 0x6366f1,
    eyeColor: 0x67e8f9,
    accessory: "glasses",
  },
  dex: {
    name: "Dex",
    color: 0xd97706,
    emissive: 0xf59e0b,
    eyeColor: 0xfde047,
    accessory: "visor",
  },
  sage: {
    name: "Sage",
    color: 0x059669,
    emissive: 0x10b981,
    eyeColor: 0x6ee7b7,
    accessory: "leaf",
  },
  echo: {
    name: "Echo",
    color: 0xdb2777,
    emissive: 0xec4899,
    eyeColor: 0xf9a8d4,
    accessory: "antennae",
  },
  milo: {
    name: "Milo",
    color: 0x2563eb,
    emissive: 0x3b82f6,
    eyeColor: 0x93c5fd,
    accessory: "crown",
  },
};

export const CAMERA_PRESETS = {
  overview:    { pos: [0, 26, 36], target: [0, 0.5, 2] },
  town_square: { pos: [8, 9.5, 11], target: [0, 1.0, 0] },
  park:        { pos: [-16, 10, -2], target: [-8, 0.8, -10] },
  workshop:    { pos: [18, 9.5, 6], target: [10, 1.0, -2] },
  library:     { pos: [-18, 9.5, 8], target: [-10, 1.0, 0] },
};

export const ZONE_LABELS = [
  { id: "town_square", label: "Town Square", x: 0, y: 0.25, z: -2.9, major: true },
  { id: "park",        label: "Willow Park", x: -8, y: 0.25, z: -10, major: true },
  { id: "library",     label: "Library",     x: -10, y: 3.1, z: 0, major: true },
  { id: "workshop",    label: "Workshop",    x: 10, y: 3.1, z: -2, major: true },
  { id: "studio",      label: "Studio",      x: 10, y: 3.1, z: 10, major: true },
  { id: "home_nova",   label: "Nova's Cottage", x: -18, y: 2.8, z: -14, major: false },
  { id: "home_dex",    label: "Dex's Cabin",    x: 18, y: 2.8, z: -14, major: false },
  { id: "home_sage",   label: "Sage's Study",   x: -20, y: 2.8, z: 12, major: false },
  { id: "home_echo",   label: "Echo's Loft",    x: 20, y: 2.8, z: 12, major: false },
  { id: "home_milo",   label: "Milo's Hearth",  x: 0, y: 2.8, z: 22, major: false },
];

const ZONE_CENTERS = {
  town_square: [0, 0],
  library: [-10, 0],
  workshop: [10, -2],
  studio: [10, 10],
  park: [-8, -10],
  market: [4, 8],
  home_nova: [-18, -14],
  home_dex: [18, -14],
  home_sage: [-20, 12],
  home_echo: [20, 12],
  home_milo: [0, 22],
};

const FALLBACK_PALETTE = [
  0x4f46e5, 0xd97706, 0x059669, 0xdb2777, 0x2563eb, 0x7c3aed, 0x0891b2, 0xe11d48,
  0x65a30d, 0xea580c, 0x0d9488, 0x9333ea, 0x0284c7, 0xca8a04, 0x16a34a, 0xc026d3,
];
const FALLBACK_ACCESSORIES = ["glasses", "visor", "leaf", "antennae", "crown"];

function hashInhabitantId(id) {
  let h = 2166136261;
  const s = String(id || "inhabitant");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function parseHexColor(hex, fallback) {
  if (typeof hex === "string" && /^#[0-9a-f]{6}$/i.test(hex.trim())) {
    return parseInt(hex.trim().slice(1), 16);
  }
  return fallback;
}

function resolveCubeSpec(id, item) {
  if (CUBE_SPECS[id]) return CUBE_SPECS[id];
  const h = hashInhabitantId(id);
  const color = parseHexColor(item?.accent_color, FALLBACK_PALETTE[h % FALLBACK_PALETTE.length]);
  const c = new THREE.Color(color);
  const eye = c.clone().lerp(new THREE.Color(0xffffff), 0.55);
  return {
    name: item?.name || id,
    color,
    emissive: color,
    eyeColor: eye.getHex(),
    accessory: FALLBACK_ACCESSORIES[h % FALLBACK_ACCESSORIES.length],
  };
}

function resolveZoneCenter(zone, id) {
  if (zone && ZONE_CENTERS[zone]) return ZONE_CENTERS[zone];
  if (zone && zone.startsWith("home_")) {
    const h = hashInhabitantId(zone);
    const angle = ((h % 360) * Math.PI) / 180;
    const radius = 21 + (h % 4);
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  }
  if (id) {
    const h = hashInhabitantId(id);
    const angle = ((h % 360) * Math.PI) / 180;
    return [Math.cos(angle) * 5.2, Math.sin(angle) * 5.2];
  }
  return [0, 0];
}

// Shared stylized 3D Tovo Cube companion rig, dynamically instantiated for any cast size (5 to 16+ MBTI inhabitants)
function createTovoCubeCompanion(id, item) {
  const spec = resolveCubeSpec(id, item);
  const root = new THREE.Group();
  root.userData.inhabitantId = id;

  // Ground contact shadow
  const shadowGeo = new THREE.CircleGeometry(0.72, 24);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.03;
  root.add(shadowMesh);

  // Floating/bobbing character body pivot
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.92;
  root.add(bodyPivot);

  // Glossy rounded bevelled cube body
  const cubeGeo = new RoundedBoxGeometry(1.18, 1.18, 1.18, 5, 0.22);
  const cubeMat = new THREE.MeshStandardMaterial({
    color: spec.color,
    roughness: 0.22,
    metalness: 0.18,
  });
  const cubeMesh = new THREE.Mesh(cubeGeo, cubeMat);
  cubeMesh.castShadow = true;
  cubeMesh.receiveShadow = true;
  cubeMesh.userData.inhabitantId = id;
  bodyPivot.add(cubeMesh);

  // Subtle metallic collar / base trim
  const trimGeo = new RoundedBoxGeometry(1.22, 0.14, 1.22, 3, 0.05);
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
    metalness: 0.3,
  });
  const trimMesh = new THREE.Mesh(trimGeo, trimMat);
  trimMesh.position.y = -0.44;
  bodyPivot.add(trimMesh);

  // Recessed dark glass face screen
  const screenGeo = new RoundedBoxGeometry(0.86, 0.56, 0.12, 3, 0.12);
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.12,
    metalness: 0.45,
  });
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.set(0, 0.05, 0.55);
  bodyPivot.add(screenMesh);

  // Expressive glowing LED eyes
  const eyeMat = new THREE.MeshStandardMaterial({
    color: spec.eyeColor,
    emissive: spec.eyeColor,
    emissiveIntensity: 1.5,
    roughness: 0.1,
  });
  const eyeGeo = new THREE.CapsuleGeometry(0.075, 0.11, 6, 10);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.18, 0.08, 0.61);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.18, 0.08, 0.61);
  bodyPivot.add(leftEye, rightEye);

  // Little floating feet / stabilizers
  const footGeo = new THREE.SphereGeometry(0.14, 12, 10);
  const footMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.3 });
  const leftFoot = new THREE.Mesh(footGeo, footMat);
  leftFoot.position.set(-0.26, -0.72, 0);
  leftFoot.scale.set(1, 0.65, 1.3);
  const rightFoot = new THREE.Mesh(footGeo, footMat);
  rightFoot.position.set(0.26, -0.72, 0);
  rightFoot.scale.set(1, 0.65, 1.3);
  bodyPivot.add(leftFoot, rightFoot);

  // Clean geometric accessory per inhabitant
  const accGroup = new THREE.Group();
  bodyPivot.add(accGroup);

  if (spec.accessory === "glasses") {
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });
    const ringGeo = new THREE.TorusGeometry(0.15, 0.022, 10, 24);
    const lRing = new THREE.Mesh(ringGeo, rimMat);
    lRing.position.set(-0.18, 0.08, 0.64);
    const rRing = new THREE.Mesh(ringGeo, rimMat);
    rRing.position.set(0.18, 0.08, 0.64);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.024, 0.024), rimMat);
    bridge.position.set(0, 0.08, 0.64);
    accGroup.add(lRing, rRing, bridge);
  } else if (spec.accessory === "visor") {
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.5 });
    const brim = new THREE.Mesh(new RoundedBoxGeometry(1.16, 0.14, 0.52, 2, 0.04), visorMat);
    brim.position.set(0, 0.52, 0.38);
    brim.rotation.x = 0.12;
    const badge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.06, 6),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.7, roughness: 0.25 })
    );
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, 0.64, 0.58);
    accGroup.add(brim, badge);
  } else if (spec.accessory === "leaf") {
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x047857, roughness: 0.4 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x34d399, roughness: 0.3, emissive: 0x059669, emissiveIntensity: 0.2 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.28, 8), stemMat);
    stem.position.set(0, 0.70, 0);
    const leaf1 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), leafMat);
    leaf1.scale.set(1.4, 0.35, 0.7);
    leaf1.position.set(0.16, 0.80, 0);
    leaf1.rotation.z = 0.35;
    const leaf2 = leaf1.clone();
    leaf2.position.set(-0.15, 0.78, 0.04);
    leaf2.rotation.z = -0.4;
    accGroup.add(stem, leaf1, leaf2);
  } else if (spec.accessory === "antennae") {
    const rodMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.3 });
    const orbMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xec4899, emissiveIntensity: 1.3 });
    for (const side of [-1, 1]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.38, 8), rodMat);
      rod.position.set(side * 0.24, 0.74, 0);
      rod.rotation.z = -side * 0.26;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), orbMat);
      orb.position.set(side * 0.30, 0.94, 0);
      accGroup.add(rod, orb);
    }
  } else if (spec.accessory === "crown") {
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.2 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.14, 16), goldMat);
    band.position.set(0, 0.66, 0);
    accGroup.add(band);
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.20, 4), goldMat);
      spike.position.set(Math.cos(ang) * 0.22, 0.80, Math.sin(ang) * 0.22);
      accGroup.add(spike);
    }
  }

  // Working sparkle ring (visible when activity_state === 'awake_working')
  const haloGeo = new THREE.TorusGeometry(0.86, 0.028, 8, 36);
  haloGeo.rotateX(Math.PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({
    color: spec.eyeColor,
    transparent: true,
    opacity: 0.0,
  });
  const workHalo = new THREE.Mesh(haloGeo, haloMat);
  workHalo.position.y = 0.05;
  bodyPivot.add(workHalo);

  return {
    id,
    root,
    bodyPivot,
    leftEye,
    rightEye,
    leftFoot,
    rightFoot,
    workHalo,
    targetPos: new THREE.Vector3(0, 0, 0),
    currentPos: new THREE.Vector3(0, 0, 0),
    activityState: "awake_social",
    phaseOffset: Math.random() * Math.PI * 2,
    blinkTimer: 1.5 + Math.random() * 3.5,
  };
}

export class VillageScene {
  constructor(canvas, { onSelectInhabitant }) {
    this.canvas = canvas;
    this.onSelectInhabitant = onSelectInhabitant;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xdbeafe, 0.0085);

    this.camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.5, 240);
    this.camera.position.set(...CAMERA_PRESETS.overview.pos);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.465;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 68;
    this.controls.target.set(...CAMERA_PRESETS.overview.target);

    this.loader = new GLTFLoader();
    this.modelCache = new Map();
    this.companions = new Map();
    this.lanternLights = [];
    this.campfireLight = null;
    this.followId = null;
    this.cameraLerp = null;
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = { x: 0, y: 0 };

    this._setupLights();
    this._buildTerrainAndPaths();
    this._bindEvents();
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0x4d7c0f, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.55);
    this.sunLight.position.set(24, 34, 18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 110;
    const d = 36;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.scene.add(this.sunLight);

    // Subtle cool sky fill from opposite side
    this.fillLight = new THREE.DirectionalLight(0xbfdbfe, 0.42);
    this.fillLight.position.set(-22, 16, -20);
    this.scene.add(this.fillLight);

    // Subtle night star dome (visible during night hours 8 PM - 6 AM)
    const starPositions = new Float32Array(220 * 3);
    for (let i = 0; i < 220; i++) {
      const theta = (i * 2.39996) % (Math.PI * 2);
      const phi = Math.acos(0.18 + ((i * 0.6180339) % 0.8));
      const r = 82;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.75, transparent: true, opacity: 0.85, fog: false });
    this.starField = new THREE.Points(starGeo, starMat);
    this.starField.visible = false;
    this.scene.add(this.starField);
  }

  setVillageHour(hour) {
    const h = Number.isFinite(hour) ? hour : 13;
    let skyHex, fogHex, sunColor, sunInt, hemiSky, hemiInt, fillInt, lanternInt, isNight = false;

    if (h >= 6 && h < 9) {
      // Crisp golden morning
      skyHex = 0xdbeafe; fogHex = 0xfef3c7; sunColor = 0xfde68a; sunInt = 1.4; hemiSky = 0xe0f2fe; hemiInt = 0.88; fillInt = 0.36; lanternInt = 0.45;
      this.sunLight.position.set(30, 18, 12);
    } else if (h >= 9 && h < 17) {
      // Warm bright Harbor daylight
      skyHex = 0xdbeafe; fogHex = 0xe0f2fe; sunColor = 0xfffbeb; sunInt = 1.62; hemiSky = 0xf0f9ff; hemiInt = 0.96; fillInt = 0.42; lanternInt = 0.0;
      this.sunLight.position.set(22, 36, 18);
    } else if (h >= 17 && h < 20) {
      // Warm golden sunset
      skyHex = 0xfed7aa; fogHex = 0xfecaca; sunColor = 0xfb923c; sunInt = 1.28; hemiSky = 0xffedd5; hemiInt = 0.74; fillInt = 0.30; lanternInt = 1.9;
      this.sunLight.position.set(-28, 14, 16);
    } else {
      // Deep starry indigo twilight with warm glowing lanterns (night owls stand out!)
      skyHex = 0x0f172a; fogHex = 0x1e293b; sunColor = 0x93c5fd; sunInt = 0.38; hemiSky = 0x334155; hemiInt = 0.34; fillInt = 0.18; lanternInt = 3.8; isNight = true;
      this.sunLight.position.set(-18, 28, -14);
    }

    this.scene.background = new THREE.Color(skyHex);
    this.scene.fog.color.setHex(fogHex);
    this.sunLight.color.setHex(sunColor);
    this.sunLight.intensity = sunInt;
    this.hemiLight.color.setHex(hemiSky);
    this.hemiLight.intensity = hemiInt;
    if (this.fillLight) this.fillLight.intensity = fillInt;
    if (this.starField) this.starField.visible = isNight;
    for (const l of this.lanternLights) l.intensity = lanternInt;
  }

  _buildTerrainAndPaths() {
    // Lush rolling green village terrain (flat in the central village basin, gentle hills outside radius 28)
    const groundGeo = new THREE.PlaneGeometry(140, 140, 64, 64);
    groundGeo.rotateX(-Math.PI / 2);
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const dist = Math.hypot(x, z);
      if (dist > 28) {
        const edge = Math.min(1, (dist - 28) / 26);
        const h = (Math.sin(x * 0.08) * Math.cos(z * 0.08) + 0.5) * 3.8 * edge;
        pos.setY(i, Math.max(0, h));
      }
    }
    groundGeo.computeVertexNormals();
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x65a30d,
      roughness: 0.92,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Subtle meadow inner grass disc for richer Harbor contrast
    const meadowGeo = new THREE.CircleGeometry(29, 48);
    meadowGeo.rotateX(-Math.PI / 2);
    const meadowMat = new THREE.MeshStandardMaterial({ color: 0x76b832, roughness: 0.9 });
    const meadow = new THREE.Mesh(meadowGeo, meadowMat);
    meadow.position.y = 0.015;
    meadow.receiveShadow = true;
    this.scene.add(meadow);

    // Town Square circular cobblestone plaza
    const plazaGeo = new THREE.CylinderGeometry(6.6, 6.9, 0.08, 36);
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.85 });
    const plaza = new THREE.Mesh(plazaGeo, plazaMat);
    plaza.position.set(0, 0.03, 0);
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // Warm stone paths radiating from Town Square to every zone
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.88 });
    const targets = [
      [-10, 0], [10, -2], [10, 10], [-8, -10],
      [-18, -14], [18, -14], [-20, 12], [20, 12], [0, 22],
    ];
    for (const [tx, tz] of targets) {
      const len = Math.hypot(tx, tz);
      const ang = Math.atan2(tx, tz);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.05, len), pathMat);
      strip.position.set(tx / 2, 0.025, tz / 2);
      strip.rotation.y = ang;
      strip.receiveShadow = true;
      this.scene.add(strip);
    }

    // Willow Park shimmering pond
    const pondGeo = new THREE.CircleGeometry(3.2, 28);
    pondGeo.rotateX(-Math.PI / 2);
    const pondMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.15,
      metalness: 0.25,
      emissive: 0x0284c7,
      emissiveIntensity: 0.18,
    });
    const pond = new THREE.Mesh(pondGeo, pondMat);
    pond.position.set(-10.5, 0.045, -12.5);
    this.scene.add(pond);
  }

  async _loadModel(relPath) {
    if (this.modelCache.has(relPath)) {
      return this.modelCache.get(relPath).clone(true);
    }
    try {
      const gltf = await this.loader.loadAsync(`./assets/models/${relPath}.glb`);
      gltf.scene.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      this.modelCache.set(relPath, gltf.scene);
      return gltf.scene.clone(true);
    } catch {
      return new THREE.Group();
    }
  }

  async _place(relPath, x, y, z, rotY = 0, scale = 1.65) {
    const m = await this._loadModel(relPath);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    m.scale.setScalar(scale);
    this.scene.add(m);
    return m;
  }

  // Modular stylized cottage assembled from CC0 Kenney Fantasy Town pieces + subtle accent roof trim
  async _buildCottage({ x, z, rotY = 0, accentColor = 0x3b82f6, style = "stone" }) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const S = 1.65;

    const frontWall = style === "wood" ? "town/wall-wood-door" : "town/wall-door";
    const sideWall = style === "wood" ? "town/wall-wood-window-round" : "town/wall-window-shutters";
    const backWall = style === "wood" ? "town/wall-wood" : "town/wall";
    const roof = style === "tall" ? "town/roof-high-gable" : "town/roof-gable-detail";

    const parts = await Promise.all([
      this._loadModel(frontWall),
      this._loadModel(sideWall),
      this._loadModel(sideWall),
      this._loadModel(backWall),
      this._loadModel(roof),
      this._loadModel("town/chimney"),
      this._loadModel("town/lantern"),
    ]);

    const [fw, lw, rw, bw, rf, ch, lt] = parts;
    fw.scale.setScalar(S); fw.position.set(0, 0, S * 0.5);
    bw.scale.setScalar(S); bw.position.set(0, 0, -S * 0.5); bw.rotation.y = Math.PI;
    lw.scale.setScalar(S); lw.position.set(-S * 0.5, 0, 0); lw.rotation.y = -Math.PI / 2;
    rw.scale.setScalar(S); rw.position.set(S * 0.5, 0, 0); rw.rotation.y = Math.PI / 2;
    rf.scale.setScalar(S * 1.1); rf.position.set(0, S * 0.96, 0);
    ch.scale.setScalar(S); ch.position.set(S * 0.35, S * 1.45, -S * 0.25);
    lt.scale.setScalar(S * 0.85); lt.position.set(S * 0.8, 0, S * 0.85);

    // Subtle colored welcome mat / porch accent so each inhabitant's home feels unmistakably theirs
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.06, 0.65),
      new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.6 })
    );
    matMesh.position.set(0, 0.04, S * 0.95);

    const lamp = new THREE.PointLight(0xfde68a, 0, 9, 1.8);
    lamp.position.set(S * 0.8, 1.9, S * 0.85);
    this.lanternLights.push(lamp);

    g.add(fw, lw, rw, bw, rf, ch, lt, matMesh, lamp);
    this.scene.add(g);
  }

  async populateVillage() {
    // 1. Town Square centerpiece: fountain, market stalls, benches, cart, notice board, lanterns
    await Promise.all([
      this._place("town/fountain-round-detail", 0, 0.05, 0, 0, 1.9),
      this._place("town/stall-red", -4.3, 0.05, -2.5, Math.PI * 0.22, 1.55),
      this._place("town/stall-green", 4.3, 0.05, -2.5, -Math.PI * 0.22, 1.55),
      this._place("town/stall-bench", -3.8, 0.05, 3.2, Math.PI * 0.72, 1.5),
      this._place("town/cart", 4.4, 0.05, 3.1, -Math.PI * 0.65, 1.5),
      this._place("nature/sign", 2.8, 0.05, 4.6, -0.35, 1.6),
      this._place("town/lantern", -5.2, 0.05, 0.2, 0, 1.55),
      this._place("town/lantern", 5.2, 0.05, 0.2, 0, 1.55),
      this._place("town/lantern", 0.2, 0.05, -5.2, 0, 1.55),
      this._place("town/lantern", 0.2, 0.05, 5.2, 0, 1.55),
    ]);

    for (const [lx, lz] of [[-5.2, 0.2], [5.2, 0.2], [0.2, -5.2], [0.2, 5.2]]) {
      const pt = new THREE.PointLight(0xfef08a, 0, 11, 1.7);
      pt.position.set(lx, 2.3, lz);
      this.scene.add(pt);
      this.lanternLights.push(pt);
    }

    // 2. Five distinct perimeter homes (facing inward toward Town Square!)
    await Promise.all([
      this._buildCottage({ x: -19, z: -15.5, rotY: Math.atan2(19, 15.5), accentColor: 0x6366f1, style: "stone" }), // Nova
      this._buildCottage({ x: 19, z: -15.5, rotY: Math.atan2(-19, 15.5), accentColor: 0xf59e0b, style: "wood" }),  // Dex
      this._buildCottage({ x: -21.5, z: 13, rotY: Math.atan2(21.5, -13), accentColor: 0x10b981, style: "tall" }),  // Sage
      this._buildCottage({ x: 21.5, z: 13, rotY: Math.atan2(-21.5, -13), accentColor: 0xec4899, style: "stone" }), // Echo
      this._buildCottage({ x: 0, z: 24, rotY: Math.PI, accentColor: 0x2563eb, style: "tall" }),                    // Milo
    ]);

    // 3. Public village buildings: Library, Workshop, Studio + Windmill landmark
    await Promise.all([
      this._buildCottage({ x: -12.5, z: -1.8, rotY: Math.PI * 0.45, accentColor: 0x0ea5e9, style: "tall" }), // Library
      this._place("town/banner-green", -10.8, 0, 0.2, Math.PI * 0.45, 1.5),
      this._buildCottage({ x: 12.5, z: -3.5, rotY: -Math.PI * 0.45, accentColor: 0xf97316, style: "wood" }), // Workshop
      this._place("nature/log_stack", 12.2, 0, -0.4, 0.5, 1.6),
      this._place("town/planks", 9.4, 0, -4.4, 0.2, 1.5),
      this._buildCottage({ x: 12.5, z: 11.5, rotY: -Math.PI * 0.75, accentColor: 0xa855f7, style: "stone" }), // Studio
      this._place("town/banner-red", 10.6, 0, 12.5, -Math.PI * 0.75, 1.5),
      this._place("town/windmill", 22, 0, -2, -0.4, 1.9),
    ]);

    // 4. Willow Park & surrounding nature ring (trees, bridge, rocks, campfire, bushes, flowers)
    const naturePlacements = [
      ["nature/bridge_wood", -9.2, 0.05, -11.4, 0.65, 1.6],
      ["nature/campfire_logs", -6.2, 0.05, -9.2, 0, 1.7],
      ["nature/rock_largeA", -13.2, 0, -13.2, 0.4, 1.7],
      ["nature/rock_smallA", -8.0, 0, -14.2, 1.1, 1.5],
      ["nature/rock_smallA", -12.6, 0, -10.2, 2.2, 1.4],
      // Trees around park & village perimeter
      ["nature/tree_oak", -5.5, 0, -15.5, 0.4, 2.0],
      ["nature/tree_detailed", -14.5, 0, -8.5, 1.2, 1.9],
      ["nature/tree_oak", -14.8, 0, -16.8, 2.1, 2.1],
      ["nature/tree_pineTallA", -25, 0, -6, 0.3, 2.2],
      ["nature/tree_pineRoundA", -24, 0, 4, 0.8, 2.0],
      ["nature/tree_oak", -16, 0, 20, 1.5, 2.1],
      ["nature/tree_pineTallA", -9, 0, 25, 0.2, 2.2],
      ["nature/tree_oak", 10, 0, 23, 2.4, 2.0],
      ["nature/tree_pineRoundA", 16, 0, 20, 0.9, 2.0],
      ["nature/tree_pineTallA", 26, 0, 6, 1.1, 2.3],
      ["nature/tree_oak", 25, 0, -9, 1.9, 2.1],
      ["nature/tree_pineTallA", 11, 0, -21, 0.4, 2.2],
      ["nature/tree_detailed", 2, 0, -19, 1.6, 2.0],
      ["nature/tree_pineRoundA", -24, 0, -19, 0.7, 2.1],
      // Bushes & flowers
      ["nature/plant_bushDetailed", -6.2, 0, -6.5, 0.3, 1.5],
      ["nature/plant_bush", 6.8, 0, -6.8, 1.1, 1.4],
      ["nature/plant_bushDetailed", 6.5, 0, 7.2, 2.0, 1.5],
      ["nature/plant_bush", -6.8, 0, 7.5, 0.7, 1.4],
      ["nature/flower_redA", -5.2, 0, -7.8, 0, 1.6],
      ["nature/flower_yellowA", -4.4, 0, -8.4, 0.8, 1.6],
      ["nature/flower_purpleA", -6.9, 0, -11.4, 0.3, 1.6],
      ["nature/flower_yellowA", 5.8, 0, 5.4, 0.4, 1.5],
      ["nature/flower_redA", -5.6, 0, 5.8, 1.2, 1.5],
      ["nature/flower_purpleA", 1.8, 0, 15.2, 0.5, 1.5],
    ];
    await Promise.all(naturePlacements.map(([p, x, y, z, r, s]) => this._place(p, x, y, z, r, s)));

    // Warm flickering campfire light in Willow Park
    this.campfireLight = new THREE.PointLight(0xf97316, 2.2, 10, 1.8);
    this.campfireLight.position.set(-6.2, 0.9, -9.2);
    this.scene.add(this.campfireLight);
  }

  syncInhabitants(list) {
    const order = ["nova", "dex", "sage", "echo", "milo"];
    const FOUNTAIN_CLEAR_RADIUS = 4.35; // Central fountain basin is at (0, 0), scale 1.9
    const MIN_SEPARATION = 2.4;         // Minimum 3D world-unit gap between any two inhabitants

    // 1. Compute initial target coordinates per inhabitant
    const targets = list.map((item, rawIdx) => {
      const loc = item.location || {};
      const fallback = ZONE_CENTERS[loc.zone] || [0, 0];
      let tx = Number.isFinite(loc.x) ? loc.x : fallback[0];
      let tz = Number.isFinite(loc.z) ? loc.z : fallback[1];
      const idx = order.indexOf(item.id) >= 0 ? order.indexOf(item.id) : rawIdx;

      // Keep Town Square inhabitants on a clean ring AROUND the central fountain (never inside!)
      const distCenter = Math.hypot(tx, tz);
      if (distCenter < FOUNTAIN_CLEAR_RADIUS) {
        const ang = distCenter > 0.15
          ? Math.atan2(tz, tx)
          : (idx / Math.max(5, list.length)) * Math.PI * 2 + 0.45;
        tx = Math.cos(ang) * (FOUNTAIN_CLEAR_RADIUS + 0.35);
        tz = Math.sin(ang) * (FOUNTAIN_CLEAR_RADIUS + 0.35);
      }
      return { item, idx, x: tx, z: tz };
    });

    // 2. Iterative 3D separation relaxation so no two cubes ever clip at any landmark
    for (let iter = 0; iter < 16; iter++) {
      let moved = false;
      for (let i = 0; i < targets.length; i++) {
        for (let j = i + 1; j < targets.length; j++) {
          const a = targets[i];
          const b = targets[j];
          let dx = b.x - a.x;
          let dz = b.z - a.z;
          let d = Math.hypot(dx, dz);
          if (d < MIN_SEPARATION) {
            moved = true;
            if (d < 0.001) {
              const ang = ((a.idx + b.idx + 1) * 1.2566) % (Math.PI * 2);
              dx = Math.cos(ang);
              dz = Math.sin(ang);
              d = 1;
            }
            const push = (MIN_SEPARATION - d) * 0.52;
            const nx = dx / d;
            const nz = dz / d;
            a.x -= nx * push;
            a.z -= nz * push;
            b.x += nx * push;
            b.z += nz * push;
          }
        }
      }
      // Re-enforce fountain clearance after every relaxation pass
      for (const t of targets) {
        const dc = Math.hypot(t.x, t.z);
        if (dc < FOUNTAIN_CLEAR_RADIUS) {
          const ang = dc > 0.05 ? Math.atan2(t.z, t.x) : (t.idx / Math.max(5, targets.length)) * Math.PI * 2 + 0.45;
          t.x = Math.cos(ang) * (FOUNTAIN_CLEAR_RADIUS + 0.25);
          t.z = Math.sin(ang) * (FOUNTAIN_CLEAR_RADIUS + 0.25);
          moved = true;
        }
      }
      if (!moved) break;
    }

    // 3. Apply relaxed positions to 3D companion rigs
    for (const { item, x: tx, z: tz } of targets) {
      let comp = this.companions.get(item.id);
      if (!comp) {
        comp = createTovoCubeCompanion(item.id, item);
        comp.currentPos.set(tx, 0, tz);
        comp.targetPos.set(tx, 0, tz);
        comp.root.position.set(tx, 0, tz);
        this.scene.add(comp.root);
        this.companions.set(item.id, comp);
      } else {
        comp.targetPos.set(tx, 0, tz);
      }
      comp.activityState = item.alive === 0 ? "sleeping" : (item.activity_state || "awake_social");
      if (comp.root) comp.root.scale.setScalar(item.alive === 0 ? 0.82 : 1);
    }
  }

  focusPreset(key) {
    const preset = CAMERA_PRESETS[key] || CAMERA_PRESETS.overview;
    this.followId = null;
    this.cameraLerp = {
      pos: new THREE.Vector3(...preset.pos),
      target: new THREE.Vector3(...preset.target),
    };
  }

  focusInhabitant(id) {
    const comp = this.companions.get(id);
    if (!comp) return;
    this.followId = id;
    this.cameraLerp = null;
    const p = comp.currentPos;
    this.cameraLerp = {
      pos: new THREE.Vector3(p.x + 6.5, 6.2, p.z + 8.5),
      target: new THREE.Vector3(p.x, 1.1, p.z),
    };
  }

  getScreenPosition(id) {
    const comp = this.companions.get(id);
    if (!comp) return null;
    const v = new THREE.Vector3(comp.currentPos.x, 2.25, comp.currentPos.z);
    v.project(this.camera);
    if (v.z > 1) return null;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
    };
  }

  getZoneScreenPosition(zoneObj) {
    const v = new THREE.Vector3(zoneObj.x, zoneObj.y ?? 2.4, zoneObj.z);
    v.project(this.camera);
    if (v.z > 1) return null;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
    };
  }

  _bindEvents() {
    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    this.canvas.addEventListener("pointerdown", (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.cameraLerp = null; // Hand control back to user immediately on drag
    });

    this.canvas.addEventListener("pointerup", (e) => {
      const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (moved > 6) return;
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const targets = [];
      for (const comp of this.companions.values()) targets.push(comp.root);
      const hits = this.raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        let obj = hits[0].object;
        while (obj && !obj.userData.inhabitantId) obj = obj.parent;
        if (obj?.userData?.inhabitantId && this.onSelectInhabitant) {
          this.onSelectInhabitant(obj.userData.inhabitantId);
        }
      }
    });
  }

  start(onFrame) {
    const animate = () => {
      requestAnimationFrame(animate);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;

      // Update 5 animated Tovo Cube companions deterministically at 60fps ($0 tokens!)
      for (const comp of this.companions.values()) {
        const dx = comp.targetPos.x - comp.currentPos.x;
        const dz = comp.targetPos.z - comp.currentPos.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 0.04) {
          const step = Math.min(dist, dt * 3.8);
          comp.currentPos.x += (dx / dist) * step;
          comp.currentPos.z += (dz / dist) * step;
          const desiredYaw = Math.atan2(dx, dz);
          let diff = desiredYaw - comp.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          comp.root.rotation.y += diff * Math.min(1, dt * 8);
        }
        comp.root.position.copy(comp.currentPos);

        const isSleeping = comp.activityState === "sleeping";
        const isWorking = comp.activityState === "awake_working";
        const isMoving = dist > 0.12;

        if (isSleeping) {
          comp.bodyPivot.position.y = 0.68 + Math.sin(elapsed * 1.4 + comp.phaseOffset) * 0.03;
          comp.bodyPivot.rotation.z = 0.22;
          comp.bodyPivot.rotation.x = 0.15;
          comp.leftEye.scale.y = 0.18;
          comp.rightEye.scale.y = 0.18;
          comp.workHalo.material.opacity = 0;
        } else {
          const bobFreq = isMoving ? 9.5 : 2.6;
          const bobAmp = isMoving ? 0.11 : 0.065;
          comp.bodyPivot.position.y = 0.92 + Math.sin(elapsed * bobFreq + comp.phaseOffset) * bobAmp;
          comp.bodyPivot.rotation.z = isMoving ? Math.sin(elapsed * 9.5 + comp.phaseOffset) * 0.07 : 0;
          comp.bodyPivot.rotation.x = isMoving ? 0.08 : 0;

          // Natural blinking
          comp.blinkTimer -= dt;
          if (comp.blinkTimer <= 0) {
            comp.leftEye.scale.y = 0.15;
            comp.rightEye.scale.y = 0.15;
            if (comp.blinkTimer <= -0.13) comp.blinkTimer = 2.4 + Math.random() * 3.8;
          } else {
            comp.leftEye.scale.y = 1;
            comp.rightEye.scale.y = 1;
          }

          // Working pulse/sparkle halo
          if (isWorking) {
            comp.workHalo.rotation.z = elapsed * 1.8;
            comp.workHalo.material.opacity = 0.42 + Math.sin(elapsed * 4.5 + comp.phaseOffset) * 0.22;
          } else {
            comp.workHalo.material.opacity = 0;
          }
        }
      }

      // Gentle campfire flicker
      if (this.campfireLight) {
        this.campfireLight.intensity = 1.9 + Math.sin(elapsed * 11) * 0.35 + Math.cos(elapsed * 17) * 0.2;
      }

      // Smooth camera transition or follow
      if (this.cameraLerp) {
        this.camera.position.lerp(this.cameraLerp.pos, Math.min(1, dt * 4.5));
        this.controls.target.lerp(this.cameraLerp.target, Math.min(1, dt * 4.5));
        if (this.camera.position.distanceTo(this.cameraLerp.pos) < 0.25) {
          this.cameraLerp = null;
        }
      } else if (this.followId) {
        const comp = this.companions.get(this.followId);
        if (comp) {
          this.controls.target.lerp(new THREE.Vector3(comp.currentPos.x, 1.1, comp.currentPos.z), Math.min(1, dt * 4));
        }
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      if (onFrame) onFrame();
    };
    animate();
  }
}
