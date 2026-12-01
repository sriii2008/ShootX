import * as THREE from 'three';
import {
  BlasterHand,
  BlasterState,
  EnemyArchetype,
  ThreatRadarData,
} from '../game/types';

function createTechGridTexture(
  accentHex: string,
  baseHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 248);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export interface SharedMaterials {
  darkChassis: THREE.MeshStandardMaterial;
  brushedAlloy: THREE.MeshStandardMaterial;
  cyanGlow: THREE.MeshStandardMaterial;
  amberGlow: THREE.MeshStandardMaterial;
  crimsonGlow: THREE.MeshStandardMaterial;
  emeraldGlow: THREE.MeshStandardMaterial;
  plasmaChargeGlow: THREE.MeshStandardMaterial;
  enemyOrbMagenta: THREE.MeshStandardMaterial;
  enemyOrbOrange: THREE.MeshStandardMaterial;
  swarmerArmor: THREE.MeshStandardMaterial;
  turretArmor: THREE.MeshStandardMaterial;
  energyShield: THREE.MeshStandardMaterial;
  coverGlass: THREE.MeshStandardMaterial;
  portalRim: THREE.MeshStandardMaterial;
  portalVortexShader: THREE.ShaderMaterial;
  hitFlash: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createSharedMaterials(maxAnisotropy = 4): SharedMaterials {
  const barrierTex = createTechGridTexture('#5ed6ff', '#0c192c');
  barrierTex.anisotropy = maxAnisotropy;

  const darkChassis = new THREE.MeshStandardMaterial({
    color: 0x151b27,
    roughness: 0.58,
    metalness: 0.64,
  });
  const brushedAlloy = new THREE.MeshStandardMaterial({
    color: 0x5c6e88,
    roughness: 0.28,
    metalness: 0.88,
  });
  const cyanGlow = new THREE.MeshStandardMaterial({
    color: 0x45d4ff,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.95,
    roughness: 0.22,
    metalness: 0.15,
  });
  const amberGlow = new THREE.MeshStandardMaterial({
    color: 0xffb838,
    emissive: 0xe66e00,
    emissiveIntensity: 1.05,
    roughness: 0.22,
    metalness: 0.15,
  });
  const crimsonGlow = new THREE.MeshStandardMaterial({
    color: 0xff3d5a,
    emissive: 0xd91432,
    emissiveIntensity: 1.05,
    roughness: 0.22,
    metalness: 0.15,
  });
  const emeraldGlow = new THREE.MeshStandardMaterial({
    color: 0x32e69c,
    emissive: 0x0ca668,
    emissiveIntensity: 0.95,
    roughness: 0.22,
    metalness: 0.15,
  });
  const plasmaChargeGlow = new THREE.MeshStandardMaterial({
    color: 0x8ef0ff,
    emissive: 0x24c4ff,
    emissiveIntensity: 1.15,
    roughness: 0.16,
    metalness: 0.1,
  });
  const enemyOrbMagenta = new THREE.MeshStandardMaterial({
    color: 0xff5ce8,
    emissive: 0xd900b8,
    emissiveIntensity: 1.15,
    roughness: 0.18,
    metalness: 0.1,
  });
  const enemyOrbOrange = new THREE.MeshStandardMaterial({
    color: 0xffa338,
    emissive: 0xe84d00,
    emissiveIntensity: 1.15,
    roughness: 0.18,
    metalness: 0.1,
  });
  const swarmerArmor = new THREE.MeshStandardMaterial({
    color: 0x201926,
    roughness: 0.38,
    metalness: 0.78,
  });
  const turretArmor = new THREE.MeshStandardMaterial({
    color: 0x18202f,
    roughness: 0.42,
    metalness: 0.8,
  });
  const energyShield = new THREE.MeshStandardMaterial({
    color: 0x38c9ff,
    emissive: 0x1680c4,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.36,
    roughness: 0.2,
    metalness: 0.1,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coverGlass = new THREE.MeshStandardMaterial({
    color: 0x9fdfff,
    map: barrierTex,
    emissive: 0x0b3048,
    emissiveIntensity: 0.32,
    transparent: true,
    opacity: 0.38,
    roughness: 0.24,
    metalness: 0.12,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const portalRim = new THREE.MeshStandardMaterial({
    color: 0x101622,
    roughness: 0.34,
    metalness: 0.85,
  });
  const portalVortexShader = new THREE.ShaderMaterial({
    uniforms: {
      uTime: {value: 0},
      uColorInner: {value: new THREE.Color(0x28e0ff)},
      uColorOuter: {value: new THREE.Color(0xff2a85)},
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColorInner;
      uniform vec3 uColorOuter;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x);
        float spiralA = pow(0.5 + 0.5 * sin(angle * 5.0 - r * 16.0 + uTime * 4.8), 1.6);
        float spiralB = pow(0.5 + 0.5 * cos(angle * 3.0 + r * 11.0 - uTime * 3.1), 1.4);
        float filaments = clamp(spiralA * 0.65 + spiralB * 0.45, 0.0, 1.0);

        float voidCore = smoothstep(0.06, 0.42, r);
        float rimBand = smoothstep(0.68, 0.94, r) * smoothstep(1.0, 0.9, r);

        vec3 darkVoid = vec3(0.025, 0.035, 0.09);
        vec3 vortexCol = mix(uColorInner, uColorOuter, smoothstep(0.22, 0.88, r));
        vec3 col = mix(darkVoid, vortexCol, filaments * (0.35 + 0.65 * voidCore));
        col += mix(uColorInner, uColorOuter, 0.35) * rimBand * 0.85;

        float alpha = smoothstep(1.0, 0.78, r) * (0.72 + 0.25 * filaments);
        gl_FragColor = vec4(clamp(col, 0.0, 0.98), clamp(alpha, 0.0, 0.95));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const hitFlash = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xd8eeff,
    emissiveIntensity: 1.1,
    roughness: 0.25,
    metalness: 0.0,
  });

  const allMaterials: THREE.Material[] = [
    darkChassis,
    brushedAlloy,
    cyanGlow,
    amberGlow,
    crimsonGlow,
    emeraldGlow,
    plasmaChargeGlow,
    enemyOrbMagenta,
    enemyOrbOrange,
    swarmerArmor,
    turretArmor,
    energyShield,
    coverGlass,
    portalRim,
    portalVortexShader,
    hitFlash,
  ];

  return {
    darkChassis,
    brushedAlloy,
    cyanGlow,
    amberGlow,
    crimsonGlow,
    emeraldGlow,
    plasmaChargeGlow,
    enemyOrbMagenta,
    enemyOrbOrange,
    swarmerArmor,
    turretArmor,
    energyShield,
    coverGlass,
    portalRim,
    portalVortexShader,
    hitFlash,
    dispose: () => {
      barrierTex.dispose();
      for (const mat of allMaterials) mat.dispose();
    },
  };
}

export interface BlasterRig {
  group: THREE.Group;
  coreCell: THREE.Mesh;
  barrelMesh: THREE.Mesh;
  barrelHeatMat: THREE.MeshStandardMaterial;
  muzzleFlashMesh: THREE.Mesh;
  chargeOrbMesh: THREE.Mesh;
  muzzlePoint: THREE.Object3D;
  laserOrigin: THREE.Object3D;
  laserBeam: THREE.Mesh;
  laserBeamMat: THREE.MeshBasicMaterial;
  laserDot: THREE.Mesh;
  ammoCanvas: HTMLCanvasElement;
  ammoCtx: CanvasRenderingContext2D | null;
  ammoTexture: THREE.CanvasTexture;
  ammoScreenMat: THREE.MeshBasicMaterial;
  lastGaugeSignature: string;
}

/**
 * Multi-part gunmetal sci-fi blaster with glowing cyan vents, crisp holographic
 * rear ammo counter, sharp laser sight, barrel heat-glow, and charge orb.
 */
export function createBlasterModel(
  hand: BlasterHand,
  mats: SharedMaterials,
  maxAnisotropy = 4
): BlasterRig {
  const group = new THREE.Group();
  group.name = `${hand}-blaster`;

  const receiver = new THREE.Mesh(
    new THREE.BoxGeometry(0.058, 0.076, 0.225),
    mats.darkChassis
  );
  receiver.position.set(0, 0, -0.042);

  // Lower gunmetal under-barrel rail housing laser emitter
  const underRail = new THREE.Mesh(
    new THREE.BoxGeometry(0.036, 0.024, 0.16),
    mats.darkChassis
  );
  underRail.position.set(0, -0.032, -0.115);

  // Brushed titanium upper slide shroud
  const shroud = new THREE.Mesh(
    new THREE.BoxGeometry(0.048, 0.036, 0.245),
    mats.brushedAlloy
  );
  shroud.position.set(0, 0.034, -0.088);

  // Glowing cyan energy vents along left and right flanks
  const ventGeo = new THREE.BoxGeometry(0.008, 0.011, 0.036);
  const ventMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const zPos = -0.04 - i * 0.048;
    const ventL = new THREE.Mesh(ventGeo, mats.cyanGlow);
    ventL.position.set(-0.031, 0.01, zPos);
    ventL.rotation.x = -0.24;
    const ventR = new THREE.Mesh(ventGeo, mats.cyanGlow);
    ventR.position.set(0.031, 0.01, zPos);
    ventR.rotation.x = -0.24;
    ventMeshes.push(ventL, ventR);
  }

  const barrelHeatMat = new THREE.MeshStandardMaterial({
    color: 0x1b2536,
    emissive: hand === 'left' ? 0x1096d6 : 0x12aa78,
    emissiveIntensity: 0.32,
    roughness: 0.28,
    metalness: 0.84,
  });
  const barrelMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.017, 0.175, 12),
    barrelHeatMat
  );
  barrelMesh.rotation.x = Math.PI / 2;
  barrelMesh.position.set(0, 0.025, -0.175);

  const grip = new THREE.Mesh(
    new THREE.BoxGeometry(0.042, 0.112, 0.056),
    mats.darkChassis
  );
  grip.position.set(0, -0.068, 0.032);
  grip.rotation.x = 0.28;

  const coreCell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.013, 0.013, 0.125, 12),
    hand === 'left' ? mats.cyanGlow : mats.emeraldGlow
  );
  coreCell.rotation.x = Math.PI / 2;
  coreCell.position.set(0, 0.042, -0.065);

  const sightFrame = new THREE.Mesh(
    new THREE.TorusGeometry(0.016, 0.003, 8, 16),
    mats.cyanGlow
  );
  sightFrame.position.set(0, 0.071, -0.105);

  const muzzleRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.024, 0.0055, 8, 18),
    mats.brushedAlloy
  );
  muzzleRing.position.set(0, 0.025, -0.248);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.025, -0.268);

  // Under-barrel laser emitter lens & sharp laser sight beam
  const laserEmitter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.007, 0.008, 0.026, 8),
    mats.cyanGlow
  );
  laserEmitter.rotation.x = Math.PI / 2;
  laserEmitter.position.set(0, -0.032, -0.2);

  const laserOrigin = new THREE.Object3D();
  laserOrigin.position.set(0, -0.032, -0.214);

  const laserGeo = new THREE.CylinderGeometry(0.0014, 0.0014, 1, 6);
  laserGeo.rotateX(Math.PI / 2);
  laserGeo.translate(0, 0, -0.5); // Points forward along -Z
  const laserBeamMat = new THREE.MeshBasicMaterial({
    color: hand === 'left' ? 0x38e2ff : 0x38f2a8,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const laserBeam = new THREE.Mesh(laserGeo, laserBeamMat);
  laserBeam.position.copy(laserOrigin.position);
  laserBeam.scale.set(1, 1, 4.2);

  const laserDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.011, 8, 8),
    new THREE.MeshBasicMaterial({
      color: hand === 'left' ? 0x7df2ff : 0x6dffbe,
    })
  );
  laserDot.position.set(0, -0.032, -4.414);

  // Crisp muzzle flash star cone
  const flashMat = new THREE.MeshBasicMaterial({
    color: hand === 'left' ? 0x7de4ff : 0x6dffbe,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const muzzleFlashMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.048, 0),
    flashMat
  );
  muzzleFlashMesh.position.copy(muzzlePoint.position);
  muzzleFlashMesh.scale.set(1, 1, 2.0);
  muzzleFlashMesh.visible = false;

  // Charge orb at muzzle
  const chargeOrbMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.038, 14, 12),
    mats.plasmaChargeGlow
  );
  chargeOrbMesh.position.copy(muzzlePoint.position);
  chargeOrbMesh.visible = false;

  // Sloped optic display housing on rear of receiver
  const opticHousing = new THREE.Mesh(
    new THREE.BoxGeometry(0.076, 0.05, 0.034),
    mats.darkChassis
  );
  opticHousing.position.set(0, 0.06, 0.046);
  opticHousing.rotation.x = -0.42;

  // Razor-sharp holographic ammo + charge counter mounted on rear optic bridge
  const ammoCanvas = document.createElement('canvas');
  ammoCanvas.width = 256;
  ammoCanvas.height = 148;
  const ammoCtx = ammoCanvas.getContext('2d');
  const ammoTexture = new THREE.CanvasTexture(ammoCanvas);
  ammoTexture.colorSpace = THREE.SRGBColorSpace;
  ammoTexture.minFilter = THREE.LinearFilter;
  ammoTexture.magFilter = THREE.LinearFilter;
  ammoTexture.generateMipmaps = false;
  ammoTexture.anisotropy = maxAnisotropy;

  const ammoScreenMat = new THREE.MeshBasicMaterial({
    map: ammoTexture,
    transparent: true,
  });
  const ammoScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.07, 0.042),
    ammoScreenMat
  );
  ammoScreen.position.set(0, 0.067, 0.065);
  ammoScreen.rotation.x = -0.42;

  group.add(
    receiver,
    underRail,
    shroud,
    ...ventMeshes,
    barrelMesh,
    grip,
    coreCell,
    sightFrame,
    muzzleRing,
    muzzlePoint,
    laserEmitter,
    laserOrigin,
    laserBeam,
    laserDot,
    muzzleFlashMesh,
    chargeOrbMesh,
    opticHousing,
    ammoScreen
  );

  const rig: BlasterRig = {
    group,
    coreCell,
    barrelMesh,
    barrelHeatMat,
    muzzleFlashMesh,
    chargeOrbMesh,
    muzzlePoint,
    laserOrigin,
    laserBeam,
    laserBeamMat,
    laserDot,
    ammoCanvas,
    ammoCtx,
    ammoTexture,
    ammoScreenMat,
    lastGaugeSignature: '',
  };
  updateBlasterGauge(rig, {
    hand,
    ammo: 12,
    maxAmmo: 12,
    reloading: false,
    reloadTimer: 0,
    fireCooldown: 0,
    recoil: 0,
    charging: false,
    chargeProgress: 0,
    heat: 0,
  });
  return rig;
}

export function updateBlasterGauge(rig: BlasterRig, blaster: BlasterState): void {
  // Update barrel heat-glow & charge orb (keep emissiveIntensity < 1.2)
  const heat = blaster.heat;
  rig.barrelHeatMat.emissive.setRGB(
    0.08 + heat * 0.85,
    blaster.hand === 'left' ? 0.55 - heat * 0.25 : 0.68 - heat * 0.32,
    blaster.hand === 'left' ? 0.9 - heat * 0.72 : 0.42 - heat * 0.32
  );
  rig.barrelHeatMat.emissiveIntensity = Math.min(1.15, 0.32 + heat * 0.8);

  // Laser sight dims slightly during reload
  rig.laserBeamMat.opacity = blaster.reloading ? 0.16 : blaster.charging ? 0.88 : 0.62;

  // Muzzle flash decays quickly with recoil peak
  if (blaster.recoil > 0.76) {
    rig.muzzleFlashMesh.visible = true;
    const flashScale = 0.65 + (blaster.recoil - 0.76) * 3.2;
    rig.muzzleFlashMesh.scale.set(flashScale, flashScale, flashScale * 2.0);
    rig.muzzleFlashMesh.rotation.z += 0.7;
  } else {
    rig.muzzleFlashMesh.visible = false;
  }

  // Charge orb scales up smoothly while holding trigger
  if (blaster.charging && blaster.chargeProgress > 0.04) {
    rig.chargeOrbMesh.visible = true;
    const s = 0.28 + blaster.chargeProgress * 1.15;
    rig.chargeOrbMesh.scale.setScalar(s);
  } else {
    rig.chargeOrbMesh.visible = false;
  }

  const chargeBucket = Math.round(blaster.chargeProgress * 12);
  const reloadBucket = blaster.reloading ? Math.round(blaster.reloadTimer * 10) : -1;
  const sig = `${blaster.ammo}:${blaster.reloading}:${reloadBucket}:${chargeBucket}`;
  if (sig === rig.lastGaugeSignature) return;
  rig.lastGaugeSignature = sig;

  const ctx = rig.ammoCtx;
  if (!ctx) return;
  const w = rig.ammoCanvas.width;
  const h = rig.ammoCanvas.height;
  ctx.clearRect(0, 0, w, h);

  // Dark tactical bezel
  ctx.fillStyle = '#070c17';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = blaster.hand === 'left' ? '#5ed6ff' : '#38e59b';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  // Ammo numeric readout
  ctx.font = 'bold 56px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = blaster.reloading
    ? '#ffb838'
    : blaster.ammo <= 3
      ? '#ff4757'
      : '#f3f7ff';
  const label = blaster.reloading ? 'RLD' : String(blaster.ammo).padStart(2, '0');
  ctx.fillText(label, 18, 48);

  ctx.font = 'bold 21px sans-serif';
  ctx.fillStyle = '#9bb2d4';
  ctx.fillText(blaster.hand === 'left' ? 'L-BLAST' : 'R-BLAST', 112, 34);

  // Pip strip
  const pipCount = blaster.maxAmmo;
  const startX = 18;
  const barY = 86;
  const step = (w - 36) / pipCount;
  for (let i = 0; i < pipCount; i++) {
    ctx.fillStyle =
      i < blaster.ammo
        ? blaster.hand === 'left'
          ? '#5ed6ff'
          : '#38e59b'
        : 'rgba(255,255,255,0.14)';
    ctx.fillRect(startX + i * step, barY, Math.max(6, step - 4), 20);
  }

  // Bottom charge / reload bar
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(18, 116, w - 36, 16);
  if (blaster.reloading) {
    const p = Math.max(0, 1 - blaster.reloadTimer / 0.85);
    ctx.fillStyle = '#ffb838';
    ctx.fillRect(18, 116, (w - 36) * p, 16);
  } else if (blaster.chargeProgress > 0.02) {
    ctx.fillStyle = blaster.chargeProgress >= 0.45 ? '#7df2ff' : '#ffb838';
    ctx.fillRect(18, 116, (w - 36) * blaster.chargeProgress, 16);
  }

  rig.ammoTexture.needsUpdate = true;
}

export interface WristHexShieldRig {
  group: THREE.Group;
  mesh: THREE.Mesh;
  rim: THREE.Mesh;
  shaderMat: THREE.ShaderMaterial;
  hitFlash: number;
}

export function createWristHexShield(): WristHexShieldRig {
  const group = new THREE.Group();
  group.name = 'wrist-hex-shield';

  const shaderMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: {value: 0},
      uOpacity: {value: 0},
      uHitFlash: {value: 0},
      uColor: {value: new THREE.Color(0x38e59b)},
      uAccent: {value: new THREE.Color(0x5ed6ff)},
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uHitFlash;
      uniform vec3 uColor;
      uniform vec3 uAccent;
      varying vec2 vUv;

      float hexDist(vec2 p) {
        p = abs(p);
        float c = dot(p, normalize(vec2(1.0, 1.7320508)));
        return max(c, p.x);
      }

      float hexGrid(vec2 uv) {
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 a = mod(uv, r) - h;
        vec2 b = mod(uv - h, r) - h;
        vec2 gv = dot(a, a) < dot(b, b) ? a : b;
        return 0.5 - hexDist(gv);
      }

      void main() {
        vec2 centered = vUv * 2.0 - 1.0;
        float radial = length(centered);
        if (radial > 1.0) discard;

        float hd = hexGrid(vUv * 8.5);
        float hexEdge = smoothstep(0.055, 0.015, hd);
        float pulse = 0.5 + 0.5 * sin(radial * 10.0 - uTime * 6.0);
        float rim = smoothstep(0.75, 0.98, radial);

        vec3 baseCol = mix(uAccent, uColor, pulse * 0.5 + rim * 0.5);
        vec3 col = baseCol * (0.45 + hexEdge * 1.45 + rim * 1.6);
        col += vec3(1.0) * uHitFlash * 1.4;

        float alpha = uOpacity * (0.22 + hexEdge * 0.55 + rim * 0.65);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.26, 6), shaderMat);
  mesh.renderOrder = 5;

  const rimMat = new THREE.MeshBasicMaterial({
    color: 0x5ed6ff,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.246, 0.268, 6), rimMat);
  rim.renderOrder = 6;

  group.add(mesh, rim);
  group.scale.setScalar(0.01);
  group.visible = false;
  return {group, mesh, rim, shaderMat, hitFlash: 0};
}

export interface WristConsoleRig {
  group: THREE.Group;
  screenMesh: THREE.Mesh;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  texture: THREE.CanvasTexture;
  screenMat: THREE.MeshBasicMaterial;
  lastSignature: string;
  dispose: () => void;
}

export interface WristConsoleTelemetry {
  wave: number;
  maxWaves: number;
  shields: number;
  maxShields: number;
  score: number;
  combo: number;
  strikes: number;
  dodges: number;
  victories: number;
  isVRMode: boolean;
  shieldRaised: boolean;
}

/**
 * Sleek curved/angled Three.js wrist tactical display backed by a 512x256
 * CanvasTexture so stats render crisply without Spatial UI flexbox overhead.
 */
export function createWristConsoleRig(
  mats: SharedMaterials,
  maxAnisotropy = 4
): WristConsoleRig {
  const group = new THREE.Group();
  group.name = 'Wrist Tactical Console';
  group.xb = {pointerEvents: 'none'};

  const width = 0.32;
  const height = 0.16;
  const screenGeo = new THREE.PlaneGeometry(width, height, 18, 1);
  const posAttr = screenGeo.attributes.position;
  const halfW = width * 0.5;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const normX = x / halfW;
    // Gentle ergonomic concave curve facing the player
    const curveZ = normX * normX * 0.016;
    posAttr.setZ(i, curveZ);
  }
  screenGeo.computeVertexNormals();

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = maxAnisotropy;

  const screenMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    side: THREE.DoubleSide,
  });

  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.rotation.x = -0.12;

  // Sleek metallic side brackets & top/bottom accent rails framing the curved screen
  const backingGeo = new THREE.PlaneGeometry(width + 0.014, height + 0.014, 18, 1);
  const backPos = backingGeo.attributes.position;
  for (let i = 0; i < backPos.count; i++) {
    const x = backPos.getX(i);
    const normX = x / (halfW + 0.007);
    backPos.setZ(i, normX * normX * 0.016 - 0.003);
  }
  backingGeo.computeVertexNormals();
  const backingMesh = new THREE.Mesh(backingGeo, mats.darkChassis);
  backingMesh.rotation.x = -0.12;

  const bracketGeo = new THREE.BoxGeometry(0.01, height + 0.018, 0.016);
  const leftBracket = new THREE.Mesh(bracketGeo, mats.brushedAlloy);
  leftBracket.position.set(-(halfW + 0.006), 0, 0.012);
  leftBracket.rotation.x = -0.12;
  leftBracket.rotation.y = 0.16;

  const rightBracket = new THREE.Mesh(bracketGeo, mats.brushedAlloy);
  rightBracket.position.set(halfW + 0.006, 0, 0.012);
  rightBracket.rotation.x = -0.12;
  rightBracket.rotation.y = -0.16;

  const railGeo = new THREE.BoxGeometry(width * 0.72, 0.004, 0.008);
  const topRail = new THREE.Mesh(railGeo, mats.cyanGlow);
  topRail.position.set(0, height * 0.5 + 0.008, -0.002);
  topRail.rotation.x = -0.12;

  group.add(backingMesh, screenMesh, leftBracket, rightBracket, topRail);

  const rig: WristConsoleRig = {
    group,
    screenMesh,
    canvas,
    ctx,
    texture,
    screenMat,
    lastSignature: '',
    dispose: () => {
      screenGeo.dispose();
      backingGeo.dispose();
      bracketGeo.dispose();
      railGeo.dispose();
      screenMat.dispose();
      texture.dispose();
    },
  };

  updateWristConsole(rig, {
    wave: 1,
    maxWaves: 3,
    shields: 5,
    maxShields: 5,
    score: 0,
    combo: 1,
    strikes: 0,
    dodges: 0,
    victories: 0,
    isVRMode: false,
    shieldRaised: false,
  });

  return rig;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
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

export function updateWristConsole(
  rig: WristConsoleRig,
  state: WristConsoleTelemetry
): void {
  const sig = `${state.wave}/${state.maxWaves}|${state.shields}/${state.maxShields}|${state.score}|${state.combo}|${state.strikes}|${state.dodges}|${state.victories}|${state.isVRMode}|${state.shieldRaised}`;
  if (sig === rig.lastSignature) return;
  rig.lastSignature = sig;

  const ctx = rig.ctx;
  if (!ctx) return;
  const w = rig.canvas.width; // 512
  const h = rig.canvas.height; // 256

  ctx.clearRect(0, 0, w, h);

  // 1. Dark navy sci-fi background panel
  drawRoundedRectPath(ctx, 6, 6, w - 12, h - 12, 18);
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, '#060d1b');
  bgGrad.addColorStop(1, '#040811');
  ctx.fillStyle = bgGrad;
  ctx.fill();

  // Subtle horizontal tactical scanlines
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(56, 210, 255, 0.045)';
  for (let y = 14; y < h - 10; y += 8) {
    ctx.fillRect(10, y, w - 20, 1);
  }
  ctx.restore();

  // 2. Glowing cyan border + corner accents
  ctx.save();
  drawRoundedRectPath(ctx, 6, 6, w - 12, h - 12, 18);
  ctx.shadowColor = '#38d2ff';
  ctx.shadowBlur = 12;
  ctx.strokeStyle = '#38d2ff';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // Inner subtle hairline frame
  drawRoundedRectPath(ctx, 13, 13, w - 26, h - 26, 12);
  ctx.strokeStyle = 'rgba(108, 229, 255, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 3. Header: Title + Wave badge
  ctx.font = 'bold 20px "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#6ce5ff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('SHOOTX // TACTICAL', 26, 38);

  // Wave badge pill
  drawRoundedRectPath(ctx, w - 166, 20, 140, 34, 8);
  ctx.fillStyle = '#0c203a';
  ctx.fill();
  ctx.strokeStyle = '#38d2ff';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = 'bold 19px monospace';
  ctx.fillStyle = '#e8f7ff';
  ctx.textAlign = 'center';
  ctx.fillText(`WAVE ${state.wave}/${state.maxWaves}`, w - 96, 38);

  // Divider line
  ctx.fillStyle = 'rgba(56, 210, 255, 0.25)';
  ctx.fillRect(24, 62, w - 48, 1.5);

  // 4. Shield Bar section
  const shieldHealthy = state.shields >= 3;
  const shieldColor =
    state.shields <= 1 ? '#ff4757' : state.shields === 2 ? '#ffb838' : '#47f2a8';

  ctx.font = 'bold 16px "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#9ddcff';
  ctx.textAlign = 'left';
  ctx.fillText(
    state.shieldRaised ? 'SHIELD INTEGRITY  [ACTIVE]' : 'SHIELD INTEGRITY',
    26,
    88
  );

  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = shieldHealthy ? '#47f2a8' : shieldColor;
  ctx.textAlign = 'right';
  ctx.fillText(`${state.shields}/${state.maxShields}`, w - 26, 88);

  const maxSegs = Math.max(1, state.maxShields);
  const barX = 26;
  const barY = 104;
  const barW = w - 52;
  const gap = 8;
  const segW = (barW - gap * (maxSegs - 1)) / maxSegs;
  const segH = 24;

  for (let i = 0; i < maxSegs; i++) {
    const sx = barX + i * (segW + gap);
    drawRoundedRectPath(ctx, sx, barY, segW, segH, 5);
    if (i < state.shields) {
      ctx.fillStyle = shieldColor;
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(108, 229, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // 5. Score + Combo row
  ctx.font = 'bold 15px "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#8cc9eb';
  ctx.textAlign = 'left';
  ctx.fillText('SCORE', 26, 154);

  ctx.font = 'bold 34px monospace';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(state.score.toLocaleString('en-US'), 26, 184);

  // Combo pill on right of score row
  drawRoundedRectPath(ctx, w - 134, 150, 108, 42, 8);
  ctx.fillStyle = state.combo > 1 ? '#122f4f' : '#091426';
  ctx.fill();
  ctx.strokeStyle = state.combo > 1 ? '#ffb838' : '#2a567a';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = 'bold 22px monospace';
  ctx.fillStyle = state.combo > 1 ? '#ffb838' : '#7ac9e8';
  ctx.textAlign = 'center';
  ctx.fillText(`x${state.combo}`, w - 80, 172);

  // 6. Bottom telemetry strip
  drawRoundedRectPath(ctx, 24, 210, w - 48, 28, 6);
  ctx.fillStyle = '#091529';
  ctx.fill();

  ctx.font = 'bold 15px monospace';
  ctx.fillStyle = '#b8e8ff';
  ctx.textAlign = 'left';
  ctx.fillText(
    `STK ${state.strikes}  |  DDG ${state.dodges}  |  VIC ${state.victories}`,
    36,
    225
  );

  ctx.fillStyle = state.isVRMode ? '#38e59b' : '#6ce5ff';
  ctx.textAlign = 'right';
  ctx.fillText(state.isVRMode ? 'VR CYBER' : 'AR ROOM', w - 36, 225);

  rig.texture.needsUpdate = true;
}

export interface WristRadarRig {
  group: THREE.Group;
  discMesh: THREE.Mesh;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  texture: THREE.CanvasTexture;
  discMat: THREE.MeshBasicMaterial;
  lastDrawMs: number;
  dispose: () => void;
}

/**
 * Circular 3D holographic 360-degree Threat Radar mounted alongside the
 * left wrist tactical console.
 */
export function createWristRadarRig(
  mats: SharedMaterials,
  maxAnisotropy = 4
): WristRadarRig {
  const group = new THREE.Group();
  group.name = 'Wrist 360 Threat Radar';
  group.xb = {pointerEvents: 'none'};

  const radius = 0.082;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = maxAnisotropy;

  const discGeo = new THREE.CircleGeometry(radius, 36);
  const discMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const discMesh = new THREE.Mesh(discGeo, discMat);
  discMesh.rotation.x = -0.14;

  const bezelGeo = new THREE.TorusGeometry(radius + 0.004, 0.0045, 8, 36);
  const bezelMesh = new THREE.Mesh(bezelGeo, mats.brushedAlloy);
  bezelMesh.rotation.x = -0.14;
  bezelMesh.position.z = -0.002;

  const rimGlowGeo = new THREE.TorusGeometry(radius + 0.001, 0.0018, 6, 36);
  const rimGlowMesh = new THREE.Mesh(rimGlowGeo, mats.cyanGlow);
  rimGlowMesh.rotation.x = -0.14;
  rimGlowMesh.position.z = 0.002;

  const backGeo = new THREE.CircleGeometry(radius + 0.003, 32);
  const backMesh = new THREE.Mesh(backGeo, mats.darkChassis);
  backMesh.rotation.x = -0.14;
  backMesh.position.z = -0.004;

  group.add(backMesh, bezelMesh, rimGlowMesh, discMesh);

  const rig: WristRadarRig = {
    group,
    discMesh,
    canvas,
    ctx,
    texture,
    discMat,
    lastDrawMs: -1000,
    dispose: () => {
      discGeo.dispose();
      bezelGeo.dispose();
      rimGlowGeo.dispose();
      backGeo.dispose();
      discMat.dispose();
      texture.dispose();
    },
  };

  updateWristRadar(rig, {portals: [], enemies: [], orbs: []}, 0, true);
  return rig;
}

export function updateWristRadar(
  rig: WristRadarRig,
  data: ThreatRadarData,
  t: number,
  force = false
): void {
  const nowMs = t * 1000;
  if (!force && nowMs - rig.lastDrawMs < 50) return;
  rig.lastDrawMs = nowMs;

  const ctx = rig.ctx;
  if (!ctx) return;

  const size = rig.canvas.width; // 256
  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = size * 0.455;

  ctx.clearRect(0, 0, size, size);

  // Dark radar background circle
  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r + 4);
  grad.addColorStop(0, 'rgba(10, 24, 46, 0.96)');
  grad.addColorStop(1, 'rgba(4, 9, 20, 0.98)');
  ctx.fillStyle = grad;
  ctx.fill();

  // Concentric range rings
  ctx.strokeStyle = 'rgba(94, 214, 255, 0.24)';
  ctx.lineWidth = 1.4;
  for (const frac of [0.34, 0.68, 1.0]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Crosshair axes
  ctx.strokeStyle = 'rgba(94, 214, 255, 0.16)';
  ctx.beginPath();
  ctx.moveTo(cx - r, cy);
  ctx.lineTo(cx + r, cy);
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx, cy + r);
  ctx.stroke();

  // Player FOV look-cone pointing upward (forward)
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
  ctx.closePath();
  ctx.fillStyle = 'rgba(94, 214, 255, 0.12)';
  ctx.fill();

  // Rotating holographic sweep line
  const sweepAngle = (t * 2.2) % (Math.PI * 2);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(sweepAngle) * r, cy + Math.sin(sweepAngle) * r);
  ctx.strokeStyle = 'rgba(94, 214, 255, 0.42)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Portal edge ticks (cyan diamonds)
  for (const p of data.portals) {
    const px = cx + p.rx * r;
    const py = cy - p.ry * r;
    ctx.fillStyle = 'rgba(94, 214, 255, 0.72)';
    ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
  }

  // Incoming plasma orbs (pulsing magenta/orange dots)
  for (const orb of data.orbs) {
    const ox = cx + orb.rx * r;
    const oy = cy - orb.ry * r;
    ctx.beginPath();
    ctx.arc(ox, oy, orb.charged ? 4.5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = orb.charged ? '#ff9f2e' : '#ff4df0';
    ctx.fill();
  }

  // Active enemies (amber normal, flashing crimson when winding up)
  const pulse = 0.5 + 0.5 * Math.sin(t * 18);
  for (const e of data.enemies) {
    const ex = cx + e.rx * r;
    const ey = cy - e.ry * r;
    if (e.windup) {
      ctx.beginPath();
      ctx.arc(ex, ey, 7.5 + pulse * 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 71, 87, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(ex, ey, e.archetype === 'turret' ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = e.windup ? '#ff4757' : '#ffb838';
    ctx.fill();
    ctx.strokeStyle = '#07101f';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // Center player chevron
  ctx.beginPath();
  ctx.moveTo(cx, cy - 6);
  ctx.lineTo(cx + 5, cy + 5);
  ctx.lineTo(cx, cy + 2);
  ctx.lineTo(cx - 5, cy + 5);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Outer radar label
  ctx.font = 'bold 14px monospace';
  ctx.fillStyle = '#8adfff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('360°', cx, size - 15);

  rig.texture.needsUpdate = true;
}


export interface EnemyRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  outerRing: THREE.Object3D;
  weakCore: THREE.Mesh;
  bodyMeshes: THREE.Mesh[];
  originalMaterials: THREE.Material[];
  shieldMesh?: THREE.Group;
  telegraphRing: THREE.Mesh;
  telegraphBeam: THREE.Mesh;
  thrusterOffsets: THREE.Vector3[];
}

export function createEnemyModel(
  archetype: EnemyArchetype,
  mats: SharedMaterials
): EnemyRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const bodyMeshes: THREE.Mesh[] = [];
  const originalMaterials: THREE.Material[] = [];

  const register = (mesh: THREE.Mesh, parent: THREE.Object3D = bodyPivot) => {
    mesh.castShadow = true;
    bodyMeshes.push(mesh);
    originalMaterials.push(mesh.material as THREE.Material);
    parent.add(mesh);
    return mesh;
  };

  const outerRing = new THREE.Group();
  bodyPivot.add(outerRing);

  let weakCore: THREE.Mesh;
  let shieldMesh: THREE.Group | undefined;
  let thrusterOffsets: THREE.Vector3[];

  if (archetype === 'swarmer') {
    // Dark armored Zigzag Swarmer Drone with glowing red/orange visor eye & spinning thruster ring
    const hull = register(
      new THREE.Mesh(new THREE.OctahedronGeometry(0.185, 1), mats.swarmerArmor)
    );
    hull.scale.set(1.18, 0.72, 1.38);

    const brow = register(
      new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.14), mats.darkChassis)
    );
    brow.position.set(0, 0.075, 0.13);
    brow.rotation.x = 0.25;

    // Menacing glowing red/orange visor slit & central optic core
    const visorHousing = register(
      new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.036, 0.07), mats.crimsonGlow)
    );
    visorHousing.position.set(0, 0.025, 0.175);

    weakCore = register(
      new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 0), mats.amberGlow)
    );
    weakCore.position.set(0, 0.025, 0.21);

    // Spinning armored gyroscope + thruster vane ring
    outerRing.rotation.x = 0.32;
    register(
      new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.032, 8, 22), mats.brushedAlloy),
      outerRing
    );
    const vaneGeo = new THREE.BoxGeometry(0.06, 0.026, 0.05);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const vane = register(
        new THREE.Mesh(vaneGeo, i % 2 === 0 ? mats.amberGlow : mats.crimsonGlow),
        outerRing
      );
      vane.position.set(Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0);
      vane.rotation.z = a;
    }

    const wingL = register(
      new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.032, 0.18), mats.darkChassis)
    );
    wingL.position.set(-0.28, 0.02, -0.05);
    wingL.rotation.z = 0.3;

    const wingR = register(
      new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.032, 0.18), mats.darkChassis)
    );
    wingR.position.set(0.28, 0.02, -0.05);
    wingR.rotation.z = -0.3;

    const nozzleL = register(
      new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.044, 0.11, 8), mats.amberGlow)
    );
    nozzleL.rotation.x = Math.PI / 2;
    nozzleL.position.set(-0.22, 0.01, -0.18);

    const nozzleR = register(
      new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.044, 0.11, 8), mats.amberGlow)
    );
    nozzleR.rotation.x = Math.PI / 2;
    nozzleR.position.set(0.22, 0.01, -0.18);

    thrusterOffsets = [
      new THREE.Vector3(-0.22, 0.01, -0.24),
      new THREE.Vector3(0.22, 0.01, -0.24),
    ];
  } else {
    // Heavy Dark Armored Turret Drone with glowing red/orange visor eye & spinning stabilizer thruster ring
    const chassis = register(
      new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.19, 0.36, 8), mats.turretArmor)
    );
    void chassis;

    const topCap = register(
      new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.08, 8), mats.brushedAlloy)
    );
    topCap.position.y = 0.2;

    // Heavy armored brow + glowing crimson/amber visor strip
    const visorFrame = register(
      new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.075, 0.12), mats.darkChassis)
    );
    visorFrame.position.set(0, 0.04, 0.17);

    const visorEye = register(
      new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.042, 0.07), mats.crimsonGlow)
    );
    visorEye.position.set(0, 0.04, 0.21);

    weakCore = register(
      new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), mats.amberGlow)
    );
    weakCore.position.set(0, 0.04, 0.24);

    // Spinning armored thruster ring
    outerRing.rotation.x = Math.PI / 2.35;
    register(
      new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.038, 8, 24), mats.brushedAlloy),
      outerRing
    );
    const podGeo = new THREE.BoxGeometry(0.072, 0.032, 0.056);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const pod = register(
        new THREE.Mesh(podGeo, i % 2 === 0 ? mats.amberGlow : mats.crimsonGlow),
        outerRing
      );
      pod.position.set(Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0);
      pod.rotation.z = a;
    }

    const cannonL = register(
      new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.32, 10), mats.darkChassis)
    );
    cannonL.rotation.x = Math.PI / 2;
    cannonL.position.set(-0.28, 0.01, 0.15);

    const cannonR = register(
      new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.32, 10), mats.darkChassis)
    );
    cannonR.rotation.x = Math.PI / 2;
    cannonR.position.set(0.28, 0.01, 0.15);

    // Armored front shield & side armor plates (hidden when shattered by charged shot)
    shieldMesh = new THREE.Group();
    const frontBarrier = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 0.48, 12, 1, true, -0.85, 1.7),
      mats.energyShield
    );
    const plateL = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.3, 0.12),
      mats.brushedAlloy
    );
    plateL.position.set(-0.34, 0.04, 0.24);
    plateL.rotation.y = -0.35;
    const plateR = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.3, 0.12),
      mats.brushedAlloy
    );
    plateR.position.set(0.34, 0.04, 0.24);
    plateR.rotation.y = 0.35;
    shieldMesh.add(frontBarrier, plateL, plateR);
    root.add(shieldMesh);

    thrusterOffsets = [
      new THREE.Vector3(-0.16, -0.18, -0.14),
      new THREE.Vector3(0.16, -0.18, -0.14),
    ];
  }

  // Telegraph ring (windup cue)
  const telegraphRing = new THREE.Mesh(
    new THREE.RingGeometry(0.35, 0.43, 24),
    new THREE.MeshBasicMaterial({
      color: 0xffb838,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  telegraphRing.position.set(0, 0, 0.32);
  telegraphRing.visible = false;
  root.add(telegraphRing);

  // Laser sight beam (for Armored Turrets telegraphing shots toward player head)
  const beamGeo = new THREE.CylinderGeometry(0.008, 0.008, 1, 6);
  beamGeo.rotateX(Math.PI / 2);
  beamGeo.translate(0, 0, 0.5);
  const telegraphBeam = new THREE.Mesh(
    beamGeo,
    new THREE.MeshBasicMaterial({
      color: 0xff3b58,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  telegraphBeam.visible = false;
  root.add(telegraphBeam);

  return {
    root,
    bodyPivot,
    outerRing,
    weakCore,
    bodyMeshes,
    originalMaterials,
    shieldMesh,
    telegraphRing,
    telegraphBeam,
    thrusterOffsets,
  };
}

/**
 * Sleek, dark-rimmed sci-fi Breach Portal with crisp swirling cyan/magenta vortex.
 */
export function createBreachPortal(mats: SharedMaterials): {
  group: THREE.Group;
  innerRing: THREE.Mesh;
  vortex: THREE.Mesh;
} {
  const group = new THREE.Group();

  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.58, 0.036, 12, 36),
    mats.portalRim
  );
  const bezelRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.51, 0.011, 8, 36),
    mats.cyanGlow
  );
  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.425, 0.46, 32, 1, 0, Math.PI * 1.45),
    mats.crimsonGlow
  );
  innerRing.position.z = 0.012;
  const vortex = new THREE.Mesh(
    new THREE.CircleGeometry(0.48, 36),
    mats.portalVortexShader
  );

  // 4 radial clamp brackets framing the dark carbon ring
  const bracketGeo = new THREE.BoxGeometry(0.14, 0.065, 0.095);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const clamp = new THREE.Mesh(bracketGeo, mats.brushedAlloy);
    clamp.position.set(Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0);
    clamp.rotation.z = a + Math.PI / 2;
    group.add(clamp);
  }

  group.add(outerRing, bezelRing, innerRing, vortex);
  return {group, innerRing, vortex};
}

export function createCoverPillar(mats: SharedMaterials): THREE.Group {
  const group = new THREE.Group();

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.12, 0.26),
    mats.darkChassis
  );
  plinth.position.y = 0.06;

  const postL = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 1.12, 0.14),
    mats.brushedAlloy
  );
  postL.position.set(-0.4, 0.62, 0);

  const postR = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 1.12, 0.14),
    mats.brushedAlloy
  );
  postR.position.set(0.4, 0.62, 0);

  const barrier = new THREE.Mesh(
    new THREE.PlaneGeometry(0.74, 1.0),
    mats.coverGlass
  );
  barrier.position.set(0, 0.62, 0);

  const topRail = new THREE.Mesh(
    new THREE.BoxGeometry(0.88, 0.05, 0.1),
    mats.cyanGlow
  );
  topRail.position.set(0, 1.17, 0);

  group.add(plinth, postL, postR, barrier, topRail);
  return group;
}

export function createProjectileMesh(
  owner: 'player' | 'enemy',
  deflected: boolean,
  charged: boolean,
  mats: SharedMaterials
): THREE.Group {
  const group = new THREE.Group();
  const mat =
    owner === 'player'
      ? deflected
        ? mats.emeraldGlow
        : charged
          ? mats.plasmaChargeGlow
          : mats.cyanGlow
      : charged
        ? mats.enemyOrbOrange
        : mats.enemyOrbMagenta;

  const coreRadius =
    owner === 'player'
      ? charged
        ? 0.13
        : deflected
          ? 0.11
          : 0.065
      : charged
        ? 0.145
        : 0.12;

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(coreRadius, 14, 12),
    mat
  );
  const trailLen =
    owner === 'player' ? (charged ? 0.55 : 0.32) : charged ? 0.68 : 0.56;
  const trail = new THREE.Mesh(
    new THREE.CylinderGeometry(coreRadius * 0.78, coreRadius * 0.16, trailLen, 10),
    mat
  );
  trail.rotation.x = Math.PI / 2;
  // Projectiles look toward their forward velocity (+Z), so place the trail behind (-Z)
  trail.position.z = -trailLen * 0.52;

  if (owner === 'enemy') {
    const auraColor = charged ? 0xff8a1f : 0xff3df0;
    const auraMat = new THREE.MeshBasicMaterial({
      color: auraColor,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const aura = new THREE.Mesh(
      new THREE.SphereGeometry(coreRadius * 1.65, 14, 12),
      auraMat
    );
    const innerHot = new THREE.Mesh(
      new THREE.SphereGeometry(coreRadius * 0.55, 10, 8),
      new THREE.MeshBasicMaterial({color: 0xfff6ea})
    );
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(coreRadius * 1.25, coreRadius * 1.62, 18),
      new THREE.MeshBasicMaterial({
        color: auraColor,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    group.add(aura, innerHot, halo);
  } else if (charged || deflected) {
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(coreRadius * 1.15, coreRadius * 1.5, 16),
      new THREE.MeshBasicMaterial({
        color: deflected ? 0x38e59b : 0x7df2ff,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    group.add(halo);
  }

  group.add(core, trail);
  return group;
}

export const GAUNTLET_TRACKED_JOINTS = [
  'wrist',
  'thumb-metacarpal',
  'thumb-phalanx-proximal',
  'thumb-phalanx-distal',
  'thumb-tip',
  'index-finger-metacarpal',
  'index-finger-phalanx-proximal',
  'index-finger-phalanx-intermediate',
  'index-finger-phalanx-distal',
  'index-finger-tip',
  'middle-finger-metacarpal',
  'middle-finger-phalanx-proximal',
  'middle-finger-phalanx-intermediate',
  'middle-finger-phalanx-distal',
  'middle-finger-tip',
  'ring-finger-metacarpal',
  'ring-finger-phalanx-proximal',
  'ring-finger-phalanx-intermediate',
  'ring-finger-phalanx-distal',
  'ring-finger-tip',
  'pinky-finger-metacarpal',
  'pinky-finger-phalanx-proximal',
  'pinky-finger-phalanx-intermediate',
  'pinky-finger-phalanx-distal',
  'pinky-finger-tip',
] as const;

export type HandJointName = (typeof GAUNTLET_TRACKED_JOINTS)[number];

export const HAND_BONE_PAIRS: ReadonlyArray<
  readonly [HandJointName, HandJointName]
> = [
  ['wrist', 'thumb-metacarpal'],
  ['thumb-metacarpal', 'thumb-phalanx-proximal'],
  ['thumb-phalanx-proximal', 'thumb-phalanx-distal'],
  ['thumb-phalanx-distal', 'thumb-tip'],
  ['wrist', 'index-finger-metacarpal'],
  ['index-finger-metacarpal', 'index-finger-phalanx-proximal'],
  ['index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate'],
  ['index-finger-phalanx-intermediate', 'index-finger-phalanx-distal'],
  ['index-finger-phalanx-distal', 'index-finger-tip'],
  ['wrist', 'middle-finger-metacarpal'],
  ['middle-finger-metacarpal', 'middle-finger-phalanx-proximal'],
  ['middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate'],
  ['middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal'],
  ['middle-finger-phalanx-distal', 'middle-finger-tip'],
  ['wrist', 'ring-finger-metacarpal'],
  ['ring-finger-metacarpal', 'ring-finger-phalanx-proximal'],
  ['ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate'],
  ['ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal'],
  ['ring-finger-phalanx-distal', 'ring-finger-tip'],
  ['wrist', 'pinky-finger-metacarpal'],
  ['pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal'],
  ['pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate'],
  ['pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal'],
  ['pinky-finger-phalanx-distal', 'pinky-finger-tip'],
];

export interface HandGauntletRig {
  hand: BlasterHand;
  group: THREE.Group;
  wristCuffGroup: THREE.Group;
  palmGroup: THREE.Group;
  palmCore: THREE.Mesh;
  palmRing: THREE.Mesh;
  pinchOrb: THREE.Mesh;
  jointHighlights: Map<
    HandJointName,
    {mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; isTip: boolean}
  >;
  boneSegments: Array<{
    from: HandJointName;
    to: HandJointName;
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
  }>;
  aimBeam: THREE.Mesh;
  aimBeamMat: THREE.MeshBasicMaterial;
  aimReticleGroup: THREE.Group;
  aimReticleOuter: THREE.Mesh;
  aimReticleInner: THREE.Mesh;
  aimReticleMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createHandGauntletRig(
  hand: BlasterHand,
  mats: SharedMaterials
): HandGauntletRig {
  const group = new THREE.Group();
  group.name = `${hand}-hand-gauntlet`;
  group.visible = false;
  group.xb = {pointerEvents: 'none'};

  const accentHex = hand === 'left' ? 0x5ed6ff : 0x38e59b;
  const accentMat = hand === 'left' ? mats.cyanGlow : mats.emeraldGlow;

  // 1. Sleek holographic wrist cuff & dorsal conduits (mapped to wrist joint)
  const wristCuffGroup = new THREE.Group();
  const cuffFrame = new THREE.Mesh(
    new THREE.TorusGeometry(0.044, 0.0055, 8, 20),
    mats.darkChassis
  );
  cuffFrame.rotation.x = Math.PI / 2;
  cuffFrame.scale.set(1.12, 0.85, 1.0);

  const cuffNeon = new THREE.Mesh(
    new THREE.TorusGeometry(0.047, 0.0024, 6, 20),
    accentMat
  );
  cuffNeon.rotation.x = Math.PI / 2;
  cuffNeon.scale.set(1.12, 0.85, 1.0);
  cuffNeon.position.z = -0.014;

  const railGeo = new THREE.BoxGeometry(0.007, 0.007, 0.095);
  const dorsalRailL = new THREE.Mesh(railGeo, accentMat);
  dorsalRailL.position.set(-0.022, 0.028, -0.032);
  const dorsalRailR = new THREE.Mesh(railGeo, accentMat);
  dorsalRailR.position.set(0.022, 0.028, -0.032);

  const dorsalPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.048, 0.008, 0.068),
    mats.brushedAlloy
  );
  dorsalPlate.position.set(0, 0.031, -0.035);

  wristCuffGroup.add(cuffFrame, cuffNeon, dorsalRailL, dorsalRailR, dorsalPlate);

  // 2. Palm repulsor emitter core + rotating holographic ring (mapped to palm center)
  const palmGroup = new THREE.Group();
  const palmCoreMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const palmCore = new THREE.Mesh(new THREE.CircleGeometry(0.021, 16), palmCoreMat);
  const palmRing = new THREE.Mesh(new THREE.RingGeometry(0.026, 0.032, 6), palmCoreMat);
  palmGroup.add(palmCore, palmRing);

  // 3. Pinch charge energy orb gathered between thumb and index fingertips
  const pinchOrbMat = new THREE.MeshBasicMaterial({
    color: 0x9cf0ff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pinchOrb = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 10), pinchOrbMat);
  pinchOrb.visible = false;

  // 4. All 25 articulated XRHandJoint nodes + 24 skeletal bone struts
  const jointHighlights = new Map<
    HandJointName,
    {mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; isTip: boolean}
  >();
  const tipGeo = new THREE.SphereGeometry(0.0062, 10, 8);
  const nodeGeo = new THREE.SphereGeometry(0.0044, 8, 8);

  for (const jointName of GAUNTLET_TRACKED_JOINTS) {
    const isTip = jointName.endsWith('-tip');
    const mat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: isTip ? 0.88 : 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(isTip ? tipGeo : nodeGeo, mat);
    mesh.renderOrder = 7;
    group.add(mesh);
    jointHighlights.set(jointName, {mesh, mat, isTip});
  }

  const boneGeo = new THREE.CylinderGeometry(0.0024, 0.0024, 1, 6);
  boneGeo.rotateX(Math.PI / 2);
  const boneSegments: HandGauntletRig['boneSegments'] = [];
  for (const [from, to] of HAND_BONE_PAIRS) {
    const mat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(boneGeo, mat);
    mesh.renderOrder = 6;
    mesh.visible = false;
    group.add(mesh);
    boneSegments.push({from, to, mesh, mat});
  }

  // 5. Sci-fi laser targeting beam + dual-ring reticle projected from index/palm
  const beamGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 1, 6);
  beamGeo.rotateX(Math.PI / 2);
  beamGeo.translate(0, 0, 0.5);
  const aimBeamMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const aimBeam = new THREE.Mesh(beamGeo, aimBeamMat);
  aimBeam.renderOrder = 6;

  const aimReticleGroup = new THREE.Group();
  const aimReticleMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const aimReticleOuter = new THREE.Mesh(
    new THREE.RingGeometry(0.044, 0.056, 20),
    aimReticleMat
  );
  const aimReticleInner = new THREE.Mesh(
    new THREE.RingGeometry(0.014, 0.022, 6),
    aimReticleMat
  );
  aimReticleGroup.add(aimReticleOuter, aimReticleInner);
  aimReticleGroup.renderOrder = 8;

  group.add(wristCuffGroup, palmGroup, pinchOrb, aimBeam, aimReticleGroup);

  const ownGeos: THREE.BufferGeometry[] = [
    cuffFrame.geometry,
    cuffNeon.geometry,
    railGeo,
    dorsalPlate.geometry,
    palmCore.geometry,
    palmRing.geometry,
    pinchOrb.geometry,
    tipGeo,
    nodeGeo,
    boneGeo,
    beamGeo,
    aimReticleOuter.geometry,
    aimReticleInner.geometry,
  ];
  const ownMats: THREE.Material[] = [palmCoreMat, pinchOrbMat, aimBeamMat, aimReticleMat];

  return {
    hand,
    group,
    wristCuffGroup,
    palmGroup,
    palmCore,
    palmRing,
    pinchOrb,
    jointHighlights,
    boneSegments,
    aimBeam,
    aimBeamMat,
    aimReticleGroup,
    aimReticleOuter,
    aimReticleInner,
    aimReticleMat,
    dispose: () => {
      for (const g of ownGeos) g.dispose();
      for (const m of ownMats) m.dispose();
      for (const entry of jointHighlights.values()) entry.mat.dispose();
      for (const seg of boneSegments) seg.mat.dispose();
    },
  };
}

export interface TwoHandChargeArcRig {
  group: THREE.Group;
  coreOrb: THREE.Mesh;
  haloRing: THREE.Mesh;
  bridgeBeam: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createTwoHandChargeArc(): TwoHandChargeArcRig {
  const group = new THREE.Group();
  group.visible = false;
  group.xb = {pointerEvents: 'none'};

  const mat = new THREE.MeshBasicMaterial({
    color: 0x7df2ff,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const coreOrb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), mat);
  const haloRing = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.105, 24), mat);
  const beamGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 8);
  beamGeo.rotateX(Math.PI / 2);
  const bridgeBeam = new THREE.Mesh(beamGeo, mat);

  group.add(coreOrb, haloRing, bridgeBeam);

  return {
    group,
    coreOrb,
    haloRing,
    bridgeBeam,
    mat,
    dispose: () => {
      coreOrb.geometry.dispose();
      haloRing.geometry.dispose();
      beamGeo.dispose();
      mat.dispose();
    },
  };
}

export interface VRCyberArenaRig {
  group: THREE.Group;
  update: (t: number) => void;
  dispose: () => void;
}

/**
 * Futuristic Cyberpunk Synthwave Virtual Stadium for VR CYBER mode:
 * - 360° synthwave twilight sky dome (opaque, occludes AR background cleanly)
 * - Retro synthwave horizon sun emblem
 * - Anti-aliased neon floor grid shader + glowing combat zone rings
 * - Distant holographic skyscrapers & perimeter light pylons in atmospheric fog
 */
export function createVRCyberArena(mats: SharedMaterials): VRCyberArenaRig {
  const group = new THREE.Group();
  group.name = 'vr-cyber-arena';
  group.xb = {pointerEvents: 'none'};

  // 1. Opaque 360° Synthwave Twilight Sky Dome
  const skyGeo = new THREE.SphereGeometry(72, 40, 24);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTopColor: {value: new THREE.Color(0x06091a)},
      uMidColor: {value: new THREE.Color(0x160d38)},
      uHorizonColor: {value: new THREE.Color(0x461568)},
      uGlowColor: {value: new THREE.Color(0xff2d95)},
      uTime: {value: 0},
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGlowColor;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      void main() {
        float h = clamp(vWorldDir.y, -0.2, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(-0.02, 0.28, h));
        col = mix(col, uTopColor, smoothstep(0.24, 0.78, h));

        // Crisp magenta-purple horizon glow band
        float horizonBand = exp(-abs(h - 0.015) * 18.0);
        col += uGlowColor * horizonBand * 0.42;

        // Subtle high-altitude pinpoint stars
        if (h > 0.14) {
          vec2 gridCoord = vec2(atan(vWorldDir.z, vWorldDir.x) * 48.0, h * 80.0);
          vec2 starCell = floor(gridCoord);
          vec2 starLocal = fract(gridCoord) - 0.5;
          float s = hash(starCell);
          if (s > 0.985) {
            float dStar = length(starLocal);
            float point = smoothstep(0.24, 0.03, dStar);
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + s * 40.0);
            col += vec3(0.55, 0.85, 1.0) * point * twinkle * smoothstep(0.14, 0.4, h);
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: true,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.renderOrder = -10;
  group.add(skyDome);

  // 2. Retro-Synthwave Horizon Sun Disc
  const sunGeo = new THREE.CircleGeometry(9.2, 48);
  const sunMat = new THREE.ShaderMaterial({
    uniforms: {
      uTopColor: {value: new THREE.Color(0xffc845)},
      uBottomColor: {value: new THREE.Color(0xff2386)},
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uBottomColor;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        if (length(p) > 1.0) discard;
        // Classic horizontal synthwave scanline cuts in lower half
        if (p.y < 0.05) {
          float stripe = fract((p.y + 1.0) * 9.5);
          float cut = smoothstep(-0.75, 0.05, p.y);
          if (stripe < mix(0.56, 0.14, cut)) discard;
        }
        vec3 col = mix(uBottomColor, uTopColor, smoothstep(-0.6, 0.85, p.y));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: false,
    fog: false,
  });
  const sunDisc = new THREE.Mesh(sunGeo, sunMat);
  sunDisc.position.set(0, 6.4, -49);
  group.add(sunDisc);

  // 3. Anti-aliased Neon Floor Grid (with FogExp2 support)
  const floorGeo = new THREE.PlaneGeometry(96, 96);
  const floorMat = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsLib.fog,
      uTime: {value: 0},
      uDeckColor: {value: new THREE.Color(0x070a18)},
      uMajorColor: {value: new THREE.Color(0x28d7ff)},
      uMinorColor: {value: new THREE.Color(0x7c3aed)},
    },
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform float uTime;
      uniform vec3 uDeckColor;
      uniform vec3 uMajorColor;
      uniform vec3 uMinorColor;
      varying vec3 vWorldPos;

      float gridLine(vec2 coord, float width) {
        vec2 grid = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
        float d = min(grid.x, grid.y);
        return 1.0 - min(d / width, 1.0);
      }

      void main() {
        float dist = length(vWorldPos.xz);
        float minor = gridLine(vWorldPos.xz * 1.0, 1.15);
        float major = gridLine(vWorldPos.xz * 0.25, 1.45);
        float pulse = 0.85 + 0.15 * sin(dist * 0.65 - uTime * 2.6);

        vec3 col = uDeckColor;
        col = mix(col, uMinorColor * 0.72, minor * 0.45);
        col = mix(col, uMajorColor * pulse, major * 0.92);

        // Subtle radial arena highlight under the player platform
        float centerPad = smoothstep(5.5, 1.0, dist) * 0.08;
        col += uMajorColor * centerPad;

        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }
    `,
    fog: true,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = 0;
  group.add(floorMesh);

  // Concentric stadium zone rings
  const innerZoneRingGeo = new THREE.RingGeometry(3.76, 3.84, 64);
  const innerZoneRing = new THREE.Mesh(innerZoneRingGeo, mats.cyanGlow);
  innerZoneRing.rotation.x = -Math.PI / 2;
  innerZoneRing.position.y = 0.015;

  const outerZoneRingGeo = new THREE.RingGeometry(6.4, 6.56, 64);
  const outerZoneRing = new THREE.Mesh(outerZoneRingGeo, mats.crimsonGlow);
  outerZoneRing.rotation.x = -Math.PI / 2;
  outerZoneRing.position.y = 0.02;
  group.add(innerZoneRing, outerZoneRing);

  // 4. Distant Holographic Skyscrapers & Light Strips (InstancedMesh for low draw calls)
  const towerCount = 34;
  const towerGeo = new THREE.BoxGeometry(1, 1, 1);
  const towerMat = new THREE.MeshStandardMaterial({
    color: 0x0b1022,
    roughness: 0.46,
    metalness: 0.78,
  });
  const towers = new THREE.InstancedMesh(towerGeo, towerMat, towerCount);
  towers.frustumCulled = false;

  const stripGeo = new THREE.BoxGeometry(0.14, 1, 0.14);
  const stripMat = new THREE.MeshBasicMaterial({color: 0xffffff});
  const strips = new THREE.InstancedMesh(stripGeo, stripMat, towerCount * 2);
  strips.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < towerCount; i++) {
    let angle = (i / towerCount) * Math.PI * 2 + (i % 3) * 0.04;
    // Frame the -Z synthwave horizon sun with an open central skyline vista
    if (Math.sin(angle) < -0.88 && Math.abs(Math.cos(angle)) < 0.28) {
      angle += Math.cos(angle) >= 0 ? 0.3 : -0.3;
    }
    const radius = 19 + (i % 4) * 5.2;
    const width = 1.6 + ((i * 7) % 5) * 0.48;
    const depth = 1.6 + ((i * 3) % 4) * 0.52;
    const height = 7.5 + ((i * 11) % 7) * 2.8;

    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    dummy.position.set(tx, height * 0.5, tz);
    dummy.rotation.set(0, -angle, 0);
    dummy.scale.set(width, height, depth);
    dummy.updateMatrix();
    towers.setMatrixAt(i, dummy.matrix);

    // Facing inner neon strip + rooftop edge accent
    const inwardX = -Math.cos(angle);
    const inwardZ = -Math.sin(angle);
    const isCyan = i % 2 === 0;
    color.setHex(isCyan ? 0x28d7ff : 0xff2e93);

    dummy.position.set(
      tx + inwardX * (depth * 0.5 + 0.05),
      height * 0.52,
      tz + inwardZ * (depth * 0.5 + 0.05)
    );
    dummy.rotation.set(0, -angle, 0);
    dummy.scale.set(1, height * 0.88, 1);
    dummy.updateMatrix();
    strips.setMatrixAt(i * 2, dummy.matrix);
    strips.setColorAt(i * 2, color);

    // Rooftop crown beacon bar
    dummy.position.set(tx, height + 0.12, tz);
    dummy.rotation.set(0, -angle, 0);
    dummy.scale.set(width * 6.5, 0.22, depth * 6.5);
    dummy.updateMatrix();
    strips.setMatrixAt(i * 2 + 1, dummy.matrix);
    strips.setColorAt(i * 2 + 1, color);
  }
  towers.instanceMatrix.needsUpdate = true;
  strips.instanceMatrix.needsUpdate = true;
  if (strips.instanceColor) strips.instanceColor.needsUpdate = true;
  towers.computeBoundingSphere();
  strips.computeBoundingSphere();
  group.add(towers, strips);

  // 5. Inner Ring of 8 Angled Holographic Stadium Pylons (grounded at y=0)
  const pylonBaseGeo = new THREE.BoxGeometry(0.46, 0.28, 0.46);
  const pylonShaftGeo = new THREE.BoxGeometry(0.24, 4.2, 0.24);
  const pylonLightGeo = new THREE.BoxGeometry(0.08, 3.8, 0.28);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const pr = 11.2;
    const pylon = new THREE.Group();
    pylon.position.set(Math.cos(a) * pr, 0, Math.sin(a) * pr);
    pylon.lookAt(0, 0, 0);

    const base = new THREE.Mesh(pylonBaseGeo, mats.brushedAlloy);
    base.position.y = 0.14;
    const shaft = new THREE.Mesh(pylonShaftGeo, mats.darkChassis);
    shaft.position.y = 2.24;
    shaft.rotation.x = 0.08;
    const light = new THREE.Mesh(
      pylonLightGeo,
      i % 2 === 0 ? mats.cyanGlow : mats.crimsonGlow
    );
    light.position.set(0, 2.24, 0.02);
    light.rotation.x = 0.08;

    pylon.add(base, shaft, light);
    group.add(pylon);
  }

  return {
    group,
    update: (t: number) => {
      skyMat.uniforms.uTime.value = t;
      floorMat.uniforms.uTime.value = t;
    },
    dispose: () => {
      skyGeo.dispose();
      skyMat.dispose();
      sunGeo.dispose();
      sunMat.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      innerZoneRingGeo.dispose();
      outerZoneRingGeo.dispose();
      towerGeo.dispose();
      towerMat.dispose();
      stripGeo.dispose();
      stripMat.dispose();
      pylonBaseGeo.dispose();
      pylonShaftGeo.dispose();
      pylonLightGeo.dispose();
    },
  };
}

export class EmpShockwaveEffect {
  readonly group = new THREE.Group();
  private dome: THREE.Mesh;
  private eqRing: THREE.Mesh;
  private tiltRing: THREE.Mesh;
  private domeMat: THREE.MeshBasicMaterial;
  private ringMat: THREE.MeshBasicMaterial;
  private active = false;
  private life = 0;
  private readonly duration = 0.68;
  private maxRadius = 7.0;

  constructor() {
    this.group.visible = false;
    this.group.xb = {pointerEvents: 'none'};

    this.domeMat = new THREE.MeshBasicMaterial({
      color: 0x5ed6ff,
      transparent: true,
      opacity: 0,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xa6f4ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), this.domeMat);
    this.eqRing = new THREE.Mesh(new THREE.RingGeometry(0.84, 1.0, 48), this.ringMat);
    this.eqRing.rotation.x = -Math.PI / 2;
    this.tiltRing = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.0, 48), this.ringMat);
    this.tiltRing.rotation.set(0.45, 0.3, 0);

    this.group.add(this.dome, this.eqRing, this.tiltRing);
  }

  trigger(origin: {x: number; y: number; z: number}, maxRadius = 7.0): void {
    this.active = true;
    this.life = 0;
    this.maxRadius = maxRadius;
    this.group.position.set(origin.x, origin.y, origin.z);
    this.group.scale.setScalar(0.15);
    this.group.visible = true;
  }

  update(dt: number): void {
    if (!this.active) return;
    this.life += dt;
    if (this.life >= this.duration) {
      this.active = false;
      this.group.visible = false;
      return;
    }
    const p = this.life / this.duration;
    const eased = 1 - Math.pow(1 - p, 2.8);
    this.group.scale.setScalar(Math.max(0.15, eased * this.maxRadius));
    this.dome.rotation.y += dt * 1.6;
    this.tiltRing.rotation.z += dt * 2.8;
    const fade = 1 - p;
    this.domeMat.opacity = fade * 0.22;
    this.ringMat.opacity = fade * 0.88;
  }

  dispose(): void {
    this.dome.geometry.dispose();
    this.eqRing.geometry.dispose();
    this.tiltRing.geometry.dispose();
    this.domeMat.dispose();
    this.ringMat.dispose();
  }
}

