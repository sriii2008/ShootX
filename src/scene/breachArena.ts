import * as THREE from 'three';
import * as xb from 'xrblocks';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import type {XbPhysics} from './physicsDebris';
import {
  build360PortalAnchors,
  CombatEngine,
  computePeripheralThreatArrows,
  computeThreatRadarBlips,
  DEFAULT_PORTAL_ANCHORS,
  PORTAL_ANGLES_DEG,
} from '../game/combatEngine';
import {
  computeFingerPinchRatio,
  computePalmFacingForwardScore,
  computePalmNormal,
  isLeftPalmShieldActive,
  TwoHandShockwaveDetector,
} from '../game/handGestures';
import {PersistentArenaRecord, PortalAnchor, Vec3} from '../game/types';
import {SoundEffects} from '../audio/soundEffects';
import {
  BlasterRig,
  createBlasterModel,
  createBreachPortal,
  createCoverPillar,
  createEnemyModel,
  createHandGauntletRig,
  createProjectileMesh,
  createSharedMaterials,
  createTwoHandChargeArc,
  createVRCyberArena,
  createWristConsoleRig,
  createWristHexShield,
  createWristRadarRig,
  EmpShockwaveEffect,
  EnemyRig,
  GAUNTLET_TRACKED_JOINTS,
  HAND_BONE_PAIRS,
  HandGauntletRig,
  SharedMaterials,
  TwoHandChargeArcRig,
  updateBlasterGauge,
  updateWristConsole,
  updateWristRadar,
  VRCyberArenaRig,
  WristConsoleRig,
  WristHexShieldRig,
  WristRadarRig,
} from './meshFactory';
import {ParticlePool} from './particlePool';
import {PhysicsDebrisSystem} from './physicsDebris';
import {GameShell} from '../ui/gameShell';

const STORAGE_KEY = 'shootx_record_v1';

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _vec3D = new THREE.Vector3();
const _vec3E = new THREE.Vector3();
const _vec3F = new THREE.Vector3();
const _vec3G = new THREE.Vector3();
const _vec3H = new THREE.Vector3();
const _vec3I = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _quatB = new THREE.Quaternion();
const _mat3A = new THREE.Matrix3();
const _mat4A = new THREE.Matrix4();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

function loadPersistentRecord(): PersistentArenaRecord {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {victories: 0, bestScore: 0, totalStrikes: 0, totalDodges: 0};
    const parsed = JSON.parse(raw) as Partial<PersistentArenaRecord>;
    return {
      victories: Number(parsed.victories) || 0,
      bestScore: Number(parsed.bestScore) || 0,
      totalStrikes: Number(parsed.totalStrikes) || 0,
      totalDodges: Number(parsed.totalDodges) || 0,
    };
  } catch {
    return {victories: 0, bestScore: 0, totalStrikes: 0, totalDodges: 0};
  }
}

function savePersistentRecord(record: PersistentArenaRecord): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

export class BreachArenaScript extends xb.Script {
  private engine: CombatEngine;
  private sound = new SoundEffects();
  private shell!: GameShell;
  private materials!: SharedMaterials;
  private particles!: ParticlePool;
  private physicsDebris = new PhysicsDebrisSystem();

  // Balanced 3-point lighting rig (zero bloom post-processing glare)
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private accentLight!: THREE.DirectionalLight;

  private enemyRigs = new Map<number, EnemyRig>();
  private projectileMeshes = new Map<number, {mesh: THREE.Group; charged: boolean; deflected: boolean}>();
  private portals: Array<{
    group: THREE.Group;
    innerRing: THREE.Mesh;
    vortex: THREE.Mesh;
  }> = [];
  private coverPillars: THREE.Group[] = [];

  private leftBlasterRig!: BlasterRig;
  private rightBlasterRig!: BlasterRig;
  private leftGauntletRig!: HandGauntletRig;
  private rightGauntletRig!: HandGauntletRig;
  private twoHandChargeArc!: TwoHandChargeArcRig;
  private empShockwaveEffect = new EmpShockwaveEffect();
  private twoHandShockwave = new TwoHandShockwaveDetector();
  private handPinchHeld = {left: false, right: false};
  private handAimOrigin = {
    left: new THREE.Vector3(-0.2, 1.4, -0.3),
    right: new THREE.Vector3(0.2, 1.4, -0.3),
  };
  private handAimDir = {
    left: new THREE.Vector3(0, 0, -1),
    right: new THREE.Vector3(0, 0, -1),
  };
  private handStabilizedAim = {
    left: new THREE.Vector3(0, 0, -1),
    right: new THREE.Vector3(0, 0, -1),
  };
  private prevShieldRaised = false;
  private stunSparkTimer = 0;

  private alternateHand: 'left' | 'right' = 'right';
  private activeDesktopChargeHand: 'left' | 'right' | null = null;
  private activeXrChargeHands = new Set<'left' | 'right'>();
  private mobileShieldHeld = false;
  private mobileTouchPointerId: number | null = null;
  private mobileTouchLastX = 0;
  private mobileTouchLastY = 0;
  private mobileLookYaw = 0;
  private mobileLookPitch = 0;
  private gyroEnabled = false;
  private gyroQuaternion = new THREE.Quaternion();
  private readonly gyroEuler = new THREE.Euler();
  private readonly gyroOffset = new THREE.Quaternion();
  private readonly gyroScreenRotation = new THREE.Quaternion();
  private readonly gyroScreenAxis = new THREE.Vector3(0, 0, 1);
  private readonly gyroDeviceAxis = new THREE.Vector3(1, 0, 0);
  private readonly isMobileDevice =
    window.matchMedia('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints ?? 0) > 0;

  // Left Wrist Tactical Console + 3D 360 Radar + Hexagonal Energy Shield
  private wristGroup = new THREE.Group();
  private wristConsole!: WristConsoleRig;
  private wristRadar!: WristRadarRig;
  private wristHexShield!: WristHexShieldRig;
  private wristShieldRaiseAlpha = 0;

  // Room-sensed portals
  private roomPortalsAnchored = false;
  private portalScanTimer = 0.25;
  private portalParticleTimer = 0;
  private thrusterParticleTimer = 0;
  private orbTrailTimer = 0;

  // VR cyber-arena stadium & calibration
  private vrArena!: VRCyberArenaRig;
  private isVRMode = false;
  private xrHeightCalibrated = false;

  // Desktop simulator dodge & aim tracking
  private heldKeys = new Set<string>();
  private rightMouseHeld = false;
  private leftSqueezeHeld = false;
  private pointerNdc = new THREE.Vector2(0, 0);
  private dodgeOffset = new THREE.Vector3();
  private baseCameraPos = new THREE.Vector3(0, 1.5, 0);
  private basePosCaptured = false;
  private lastTickMs = 0;

  // Software-WebGL pacing
  private isSoftwareGl: boolean;
  private paceTimerId = 0;
  private autoStartOnReady: boolean;

  constructor(options: {isSoftwareGl: boolean; autoStart: boolean}) {
    super();
    this.isSoftwareGl = options.isSoftwareGl;
    this.autoStartOnReady = options.autoStart;
    this.engine = new CombatEngine(loadPersistentRecord());
  }

  initPhysics(physics: XbPhysics): void {
    if (physics?.RAPIER && physics?.blendedWorld) {
      this.physicsDebris.initPhysics(physics.RAPIER, physics.blendedWorld);
    }
  }

  init(): void {
    const renderer = xb.core.renderer;
    const scene = xb.core.scene;
    xb.core.camera.position.set(0, 1.5, 0);

    // Studio PBR environment reflection + crisp ACESFilmic tone mapping (zero bloom washout)
    xb.core.renderSceneOverride = undefined;
    if (renderer && 'toneMapping' in renderer) {
      const glRenderer = renderer as THREE.WebGLRenderer;
      glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      glRenderer.toneMappingExposure = 1.02;
      glRenderer.outputColorSpace = THREE.SRGBColorSpace;
      glRenderer.setPixelRatio(
        this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
      );
      if (glRenderer.shadowMap) {
        glRenderer.shadowMap.enabled = !this.isSoftwareGl;
        glRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }

      try {
        const pmrem = new THREE.PMREMGenerator(glRenderer);
        scene.environment = pmrem.fromScene(
          new RoomEnvironment(),
          0.04
        ).texture;
        scene.environmentIntensity = 0.65;
        pmrem.dispose();
      } catch {
        // Fallback if PMREM unsupported
      }
    }

    // Crisp 3-point + cyber-rim lighting rig for deep, high-contrast materials
    this.hemiLight = new THREE.HemisphereLight(0xb8dcff, 0x22163b, 1.0);
    this.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff4e6, 1.55);
    this.keyLight.position.set(3.5, 6.0, 2.5);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.camera.left = -6;
      this.keyLight.shadow.camera.right = 6;
      this.keyLight.shadow.camera.top = 6;
      this.keyLight.shadow.camera.bottom = -6;
      this.keyLight.shadow.bias = -0.0005;
    }
    this.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x3bd2ff, 0.9);
    this.rimLight.position.set(-4, 3.2, -5.5);
    this.add(this.rimLight);

    this.accentLight = new THREE.DirectionalLight(0xd946ef, 0.45);
    this.accentLight.position.set(4, 2.4, -5.0);
    this.add(this.accentLight);

    const maxAniso =
      renderer && 'capabilities' in renderer
        ? (renderer as THREE.WebGLRenderer).capabilities.getMaxAnisotropy()
        : 4;
    this.materials = createSharedMaterials(maxAniso);
    this.buildWristConsoleAndShield(maxAniso);

    // Pooled InstancedMesh particles & shockwave rings + Rapier debris
    this.particles = new ParticlePool();
    this.add(this.particles.mesh);
    this.add(this.particles.shockwaveGroup);
    this.add(this.physicsDebris.group);

    // 8 Full 360-Degree Spatial Breach Portals (dynamically anchored to room walls when sensed)
    for (const anchor of DEFAULT_PORTAL_ANCHORS) {
      const portal = createBreachPortal(this.materials);
      portal.group.position.set(anchor.position.x, anchor.position.y, anchor.position.z);
      portal.group.lookAt(
        anchor.position.x + anchor.normal.x,
        anchor.position.y + anchor.normal.y,
        anchor.position.z + anchor.normal.z
      );
      portal.group.xb = {pointerEvents: 'none'};
      this.add(portal.group);
      this.portals.push(portal);
    }

    // 4 Symmetrical Grounded Holographic Cover Pillars framing the 360 arena
    for (let i = 0; i < 4; i++) {
      const pillar = createCoverPillar(this.materials);
      pillar.scale.setScalar(0.78);
      pillar.xb = {pointerEvents: 'none'};
      this.add(pillar);
      this.coverPillars.push(pillar);
    }
    this.repositionCoverPillarsAndFallbackPortals();

    // Dual Modular Blasters + Sleek Holographic Hand Gauntlets + Two-Hand EMP Visuals
    this.leftBlasterRig = createBlasterModel('left', this.materials, maxAniso);
    this.rightBlasterRig = createBlasterModel('right', this.materials, maxAniso);
    this.leftBlasterRig.group.xb = {pointerEvents: 'none'};
    this.rightBlasterRig.group.xb = {pointerEvents: 'none'};

    this.leftGauntletRig = createHandGauntletRig('left', this.materials);
    this.rightGauntletRig = createHandGauntletRig('right', this.materials);
    this.twoHandChargeArc = createTwoHandChargeArc();

    this.add(
      this.leftBlasterRig.group,
      this.rightBlasterRig.group,
      this.leftGauntletRig.group,
      this.rightGauntletRig.group,
      this.twoHandChargeArc.group,
      this.empShockwaveEffect.group
    );

    // Optional VR Cyber Stadium (opaque twilight sky dome + neon floor grid + skyscrapers + fog)
    this.vrArena = createVRCyberArena(this.materials);
    this.add(this.vrArena.group);

    // Minimal Game Shell Overlay (Title + Reticle + Dodge Popup + Peripheral Arrows + Modals)
    this.shell = new GameShell({
      onStart: () => this.handleUserStartClick(),
      onEnterXR: () => this.handleEnterXRClick(),
      onToggleGyro: () => this.toggleGyroscope(),
      onShieldChange: (held) => {
        this.mobileShieldHeld = held;
      },
      onEmp: () => this.triggerEmpFromCamera(),
      onPauseToggle: () => this.togglePause(),
      onRestart: () => this.restartGame(),
      onToTitle: () => this.returnToTitle(),
      onToggleMute: () => this.toggleMute(),
      onToggleEnvironmentMode: () => this.toggleEnvironmentMode(),
    });
    this.shell.setXRSupported(
      xb.core.webXRSessionManager?.isXRSupported() === true
    );
    this.applyEnvironmentMode();

    // Window listeners
    window.addEventListener('keydown', this.handleWindowKeyDown);
    window.addEventListener('keyup', this.handleWindowKeyUp);
    window.addEventListener('pointermove', this.handleWindowPointerMove);
    window.addEventListener('pointerdown', this.handleTouchPointerDown);
    window.addEventListener('pointerup', this.handleTouchPointerUp);
    window.addEventListener('pointercancel', this.handleTouchPointerUp);
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('mousedown', this.handleWindowMouseDown);
    window.addEventListener('mouseup', this.handleWindowMouseUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    if (this.autoStartOnReady) {
      this.startGame();
    } else {
      this.syncVisuals(0);
    }

    if (this.isSoftwareGl && !xb.core.renderer.xr.isPresenting) {
      this.startSoftwareWebGLPacing();
    }
  }


  private buildWristConsoleAndShield(maxAnisotropy: number): void {
    this.wristConsole = createWristConsoleRig(this.materials, maxAnisotropy);
    this.wristConsole.group.position.set(0, 0, 0);

    this.wristRadar = createWristRadarRig(this.materials, maxAnisotropy);
    this.wristRadar.group.position.set(0.265, 0.0, 0.024);
    this.wristRadar.group.rotation.y = -0.22;

    this.wristGroup.add(this.wristConsole.group, this.wristRadar.group);
    this.add(this.wristGroup);

    this.wristHexShield = createWristHexShield();
    this.wristHexShield.group.xb = {pointerEvents: 'none'};
    this.add(this.wristHexShield.group);
  }

  private repositionCoverPillarsAndFallbackPortals(): void {
    const center = this.engine.arenaCenter;
    const coverAngles = [45, 135, 225, 315];
    for (let i = 0; i < this.coverPillars.length; i++) {
      const yaw = THREE.MathUtils.degToRad(coverAngles[i % coverAngles.length]);
      const r = 2.35;
      const pillar = this.coverPillars[i];
      pillar.position.set(
        center.x + Math.sin(yaw) * r,
        0,
        center.z - Math.cos(yaw) * r
      );
      pillar.lookAt(center.x, 0, center.z);
    }

    for (let i = 0; i < this.portals.length; i++) {
      const anchor = this.engine.portalAnchors[i];
      if (!anchor || anchor.wallAnchored) continue;
      const portal = this.portals[i];
      portal.group.position.set(
        anchor.position.x,
        anchor.position.y,
        anchor.position.z
      );
      portal.group.lookAt(
        anchor.position.x + anchor.normal.x,
        anchor.position.y + anchor.normal.y,
        anchor.position.z + anchor.normal.z
      );
      portal.group.scale.setScalar(1);
    }
  }

  private calibrateFromActiveCamera(): void {
    const cam = this.getActiveCamera();
    cam.getWorldPosition(_vec3A);
    if (_vec3A.lengthSq() > 0.01) {
      this.engine.calibrateArenaCenter({
        x: _vec3A.x,
        y: _vec3A.y,
        z: _vec3A.z,
      });
      this.repositionCoverPillarsAndFallbackPortals();
    }
  }

  private tryAnchorPortalsToRoomMeshes(): void {
    const meshesMap = xb.core.world?.meshes?.xrMeshToThreeMesh;
    const meshTargets: THREE.Object3D[] = meshesMap
      ? Array.from(meshesMap.values())
      : [];
    const planeTargets: THREE.Object3D[] = xb.core.world?.planes?.get?.() ?? [];
    const candidates = meshTargets.length > 0 ? meshTargets : planeTargets;
    if (candidates.length === 0) return;

    const center = this.engine.arenaCenter;
    const fallbackAnchors = build360PortalAnchors(center, this.portals.length);
    const origin = new THREE.Vector3(center.x, center.y, center.z);
    const dir = new THREE.Vector3();
    const anchoredList: PortalAnchor[] = [];
    let anchoredCount = 0;

    for (let i = 0; i < this.portals.length; i++) {
      const yaw = THREE.MathUtils.degToRad(
        PORTAL_ANGLES_DEG[i % PORTAL_ANGLES_DEG.length]
      );
      dir.set(Math.sin(yaw), 0.04, -Math.cos(yaw)).normalize();
      _raycaster.set(origin, dir);
      _raycaster.near = 1.4;
      _raycaster.far = 7.5;

      const hits = _raycaster.intersectObjects(candidates, false);
      const wallHit = hits.find((h) => {
        if (!h.face) return true;
        _mat3A.getNormalMatrix(h.object.matrixWorld);
        _vec3D.copy(h.face.normal).applyMatrix3(_mat3A).normalize();
        return Math.abs(_vec3D.y) < 0.6;
      }) ?? hits[0];

      if (wallHit && wallHit.distance >= 1.5) {
        if (wallHit.face) {
          _mat3A.getNormalMatrix(wallHit.object.matrixWorld);
          _vec3D.copy(wallHit.face.normal).applyMatrix3(_mat3A).normalize();
        } else {
          _vec3D.copy(dir).negate();
        }
        // Ensure normal points back toward room center
        if (_vec3D.dot(dir) > 0) _vec3D.negate();

        const px = wallHit.point.x + _vec3D.x * 0.09;
        const py = THREE.MathUtils.clamp(
          wallHit.point.y,
          Math.max(1.1, center.y - 0.35),
          Math.min(2.3, center.y + 0.65)
        );
        const pz = wallHit.point.z + _vec3D.z * 0.09;

        const portal = this.portals[i];
        portal.group.position.set(px, py, pz);
        portal.group.lookAt(px + _vec3D.x, py + _vec3D.y, pz + _vec3D.z);
        const portalScale = THREE.MathUtils.clamp(
          wallHit.distance / 4.0,
          0.56,
          0.95
        );
        portal.group.scale.setScalar(portalScale);

        anchoredList.push({
          position: {x: px, y: py, z: pz},
          normal: {x: _vec3D.x, y: _vec3D.y, z: _vec3D.z},
          wallAnchored: true,
        });
        anchoredCount += 1;
      } else {
        anchoredList.push(fallbackAnchors[i] ?? DEFAULT_PORTAL_ANCHORS[i]);
      }
    }

    if (anchoredCount > 0) {
      this.engine.setPortalAnchors(anchoredList);
      this.roomPortalsAnchored = true;
    }
  }

  private startSoftwareWebGLPacing(): void {
    xb.core.pause();
    const gl = (xb.core.renderer as THREE.WebGLRenderer).getContext() as WebGL2RenderingContext;
    const afterDraw = (cb: () => void) => {
      if (typeof gl?.fenceSync !== 'function') {
        this.paceTimerId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.paceTimerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.paceTimerId = window.setTimeout(cb, 80);
        }
      };
      this.paceTimerId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (xb.core.lifecycle === 'disposed' || xb.core.lifecycle === 'disposing') {
        return;
      }
      if (xb.core.renderer.xr.isPresenting) {
        xb.core.resume();
        return;
      }
      xb.core.stepFrame(33.3);
      afterDraw(tick);
    };
    this.paceTimerId = window.setTimeout(tick, 40);
  }

  onSimulatorStarted(): void {
    this.roomPortalsAnchored = false;
    this.basePosCaptured = false;
    this.calibrateFromActiveCamera();
    this.tryAnchorPortalsToRoomMeshes();
  }

  private getActiveCamera(): THREE.Camera {
    return xb.core.simulatorRunning && xb.core.simulator
      ? xb.core.simulator.getRenderCamera() ?? xb.core.camera
      : xb.core.camera;
  }

  onXRSessionStarted(): void {
    this.shell?.setXRSessionActive(true);
    this.roomPortalsAnchored = false;
    this.xrHeightCalibrated = false;
    this.portalScanTimer = 0.15;
    this.calibrateFromActiveCamera();
    this.tryAnchorPortalsToRoomMeshes();
    xb.core.resume();
    if (this.paceTimerId) {
      clearTimeout(this.paceTimerId);
      this.paceTimerId = 0;
    }
    if (this.engine.phase === 'title') {
      this.startGame();
    }
  }

  onXRSessionEnded(): void {
    this.shell?.setXRSessionActive(false);
  }

  private handleEnterXRClick(): void {
    const manager = xb.core.webXRSessionManager;
    if (!manager || manager.isXRSupported() !== true) {
      this.shell.setXRSupported(false);
      return;
    }

    if (manager.currentSession) {
      void manager.endSession().catch((error: unknown) => {
        console.error('Could not end the WebXR session.', error);
      });
      return;
    }

    try {
      manager.startSession();
    } catch (error) {
      console.error('Could not start the WebXR session.', error);
    }
  }

  private handleUserStartClick(): void {
    this.startGame();
    if (this.isMobileDevice && !this.gyroEnabled) {
      void this.enableGyroscope();
    }
  }

  private async enableGyroscope(): Promise<void> {
    if (typeof DeviceOrientationEvent === 'undefined') {
      this.gyroEnabled = false;
      this.shell.setGyroEnabled(false);
      return;
    }

    const orientationApi = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (orientationApi.requestPermission) {
      let permission: 'granted' | 'denied';
      try {
        permission = await orientationApi.requestPermission();
      } catch (error) {
        console.warn('Device orientation permission could not be requested.', error);
        this.gyroEnabled = false;
        this.shell.setGyroEnabled(false);
        return;
      }
      if (permission !== 'granted') {
        this.gyroEnabled = false;
        this.shell.setGyroEnabled(false);
        return;
      }
    }

    window.removeEventListener('deviceorientation', this.handleDeviceOrientation);
    window.addEventListener('deviceorientation', this.handleDeviceOrientation);
    this.gyroEnabled = true;
    this.shell.setGyroEnabled(true);
  }

  private toggleGyroscope(): void {
    if (this.gyroEnabled) {
      window.removeEventListener('deviceorientation', this.handleDeviceOrientation);
      this.gyroEnabled = false;
      this.shell.setGyroEnabled(false);
      return;
    }
    void this.enableGyroscope();
  }

  private handleDeviceOrientation = (event: DeviceOrientationEvent): void => {
    if (event.alpha === null || event.beta === null || event.gamma === null) {
      return;
    }
    this.gyroEuler.set(
      THREE.MathUtils.degToRad(event.beta),
      THREE.MathUtils.degToRad(event.alpha),
      -THREE.MathUtils.degToRad(event.gamma),
      'YXZ'
    );
    this.gyroQuaternion.setFromEuler(this.gyroEuler);
    this.gyroQuaternion.multiply(
      new THREE.Quaternion().setFromAxisAngle(this.gyroDeviceAxis, -Math.PI / 2)
    );
    const screenAngle = window.screen.orientation?.angle ?? 0;
    this.gyroScreenRotation.setFromAxisAngle(
      this.gyroScreenAxis,
      -THREE.MathUtils.degToRad(screenAngle)
    );
    this.gyroQuaternion.multiply(this.gyroScreenRotation);
  };

  private handleTouchPointerDown = (event: PointerEvent): void => {
    if (
      event.pointerType !== 'touch' ||
      this.engine.phase !== 'playing' ||
      event.target !== xb.core.renderer?.domElement ||
      this.mobileTouchPointerId !== null
    ) {
      return;
    }
    this.mobileTouchPointerId = event.pointerId;
    this.mobileTouchLastX = event.clientX;
    this.mobileTouchLastY = event.clientY;
    xb.core.renderer?.domElement.setPointerCapture(event.pointerId);
    this.pointerNdc.set(0, 0);
    const hand = this.alternateHand;
    this.alternateHand = hand === 'right' ? 'left' : 'right';
    this.activeDesktopChargeHand = hand;
    if (this.engine.startCharge(hand)) {
      this.sound.startChargeHum();
    }
    event.preventDefault();
  };

  private handleTouchPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.mobileTouchPointerId) return;
    this.mobileTouchPointerId = null;
    const hand = this.activeDesktopChargeHand;
    this.activeDesktopChargeHand = null;
    this.sound.stopChargeHum();
    if (hand && this.engine.phase === 'playing') {
      this.releaseDesktopPointerShot(hand);
    }
  };

  private triggerEmpFromCamera(): void {
    if (this.engine.phase !== 'playing') return;
    const cam = this.getActiveCamera();
    cam.getWorldPosition(_vec3A);
    cam.getWorldDirection(_vec3B);
    _vec3A.addScaledVector(_vec3B, 0.55);
    this.triggerEmpBlast({x: _vec3A.x, y: _vec3A.y, z: _vec3A.z});
  }

  startGame(): void {
    this.calibrateFromActiveCamera();
    this.heldKeys.clear();
    this.rightMouseHeld = false;
    this.leftSqueezeHeld = false;
    this.mobileShieldHeld = false;
    this.handPinchHeld = {left: false, right: false};
    this.twoHandShockwave.reset();
    this.activeDesktopChargeHand = null;
    this.activeXrChargeHands.clear();
    this.physicsDebris.clearAll();
    const events = this.engine.startRun();
    this.handleCombatEvents(events);
    this.syncVisuals(0);
  }

  restartGame(): void {
    this.startGame();
  }

  togglePause(): void {
    if (this.engine.phase === 'playing') {
      this.engine.pause();
      this.sound.stopChargeHum();
      this.sound.stopEmpChargeHum();
      this.heldKeys.clear();
      this.rightMouseHeld = false;
      this.handPinchHeld = {left: false, right: false};
      this.twoHandShockwave.reset();
      this.activeDesktopChargeHand = null;
      this.activeXrChargeHands.clear();
    } else if (this.engine.phase === 'paused') {
      this.engine.resume();
      this.heldKeys.clear();
    }
    this.syncVisuals(0);
  }

  returnToTitle(): void {
    this.heldKeys.clear();
    this.rightMouseHeld = false;
    this.handPinchHeld = {left: false, right: false};
    this.twoHandShockwave.reset();
    this.sound.stopChargeHum();
    this.sound.stopEmpChargeHum();
    this.activeDesktopChargeHand = null;
    this.activeXrChargeHands.clear();
    this.physicsDebris.clearAll();
    this.engine.toTitle();
    this.syncVisuals(0);
  }

  toggleMute(): void {
    const muted = this.sound.toggleMute();
    this.shell.setMutedState(muted);
  }

  triggerReload(): void {
    const events = this.engine.reloadBlaster();
    this.handleCombatEvents(events);
  }

  toggleEnvironmentMode(): void {
    this.isVRMode = !this.isVRMode;
    this.applyEnvironmentMode();
  }

  private applyEnvironmentMode(): void {
    if (this.vrArena) {
      this.vrArena.group.visible = this.isVRMode;
    }
    this.shell?.setEnvironmentModeLabel(this.isVRMode);

    const scene = xb.core.scene;
    if (scene) {
      scene.fog = this.isVRMode ? new THREE.FogExp2(0x1b0f35, 0.022) : null;
    }

    if (this.hemiLight && this.keyLight && this.rimLight && this.accentLight) {
      this.hemiLight.intensity = this.isVRMode ? 1.15 : 1.0;
      this.keyLight.intensity = this.isVRMode ? 1.45 : 1.55;
      this.rimLight.intensity = this.isVRMode ? 1.15 : 0.9;
      this.accentLight.intensity = this.isVRMode ? 0.85 : 0.45;
    }

    // Keep XRTransition in AR mode so its depthTest:false overlay never overwrites our opaque VR stadium
    if (xb.core.transition && xb.core.transition.currentMode !== 'AR') {
      xb.core.transition.toAR();
    }
  }

  private handleWindowBlur = (): void => {
    this.heldKeys.clear();
    this.rightMouseHeld = false;
    this.leftSqueezeHeld = false;
    this.activeDesktopChargeHand = null;
    this.mobileTouchPointerId = null;
    this.mobileShieldHeld = false;
    this.sound.stopChargeHum();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.handleWindowBlur();
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.engine.phase === 'playing') {
      e.preventDefault();
    }
  };

  private handleWindowPointerMove = (e: PointerEvent): void => {
    if (
      e.pointerType === 'touch' &&
      e.pointerId === this.mobileTouchPointerId
    ) {
      const dx = e.clientX - this.mobileTouchLastX;
      const dy = e.clientY - this.mobileTouchLastY;
      this.mobileTouchLastX = e.clientX;
      this.mobileTouchLastY = e.clientY;
      this.mobileLookYaw -= dx * 0.0045;
      this.mobileLookPitch = THREE.MathUtils.clamp(
        this.mobileLookPitch - dy * 0.0045,
        -Math.PI / 2,
        Math.PI / 2
      );
      this.pointerNdc.set(0, 0);
      return;
    }
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    this.pointerNdc.set((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1);
  };

  private handleWindowMouseDown = (e: MouseEvent): void => {
    if (this.engine.phase !== 'playing') return;
    if (e.button === 2) {
      this.rightMouseHeld = true;
      this.triggerDeflect();
      return;
    }
    if (e.button === 0 && e.target === xb.core.renderer?.domElement) {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      this.pointerNdc.set((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1);

      const hand = this.alternateHand;
      this.alternateHand = hand === 'right' ? 'left' : 'right';
      this.activeDesktopChargeHand = hand;
      if (this.engine.startCharge(hand)) {
        this.sound.startChargeHum();
      }
    }
  };

  private handleWindowMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) {
      this.rightMouseHeld = false;
      return;
    }
    if (e.button === 0 && this.activeDesktopChargeHand) {
      const hand = this.activeDesktopChargeHand;
      this.activeDesktopChargeHand = null;
      this.sound.stopChargeHum();
      if (this.engine.phase === 'playing') {
        this.releaseDesktopPointerShot(hand);
      }
    }
  };

  private handleWindowKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    this.heldKeys.add(code);

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (code === 'KeyG') {
      e.preventDefault();
      this.toggleEnvironmentMode();
      return;
    }

    if (this.engine.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.startGame();
      }
      return;
    }

    if (code === 'KeyP' || code === 'Escape') {
      if (this.engine.phase === 'playing' || this.engine.phase === 'paused') {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }

    if (this.engine.phase !== 'playing') return;

    if (code === 'KeyR') {
      this.triggerReload();
    } else if (code === 'KeyE') {
      this.triggerDeflect();
    } else if (code === 'KeyF') {
      const cam = this.getActiveCamera();
      cam.getWorldPosition(_vec3A);
      cam.getWorldDirection(_vec3B);
      _vec3A.addScaledVector(_vec3B, 0.55);
      this.triggerEmpBlast({x: _vec3A.x, y: _vec3A.y, z: _vec3A.z});
    }
  };

  private handleWindowKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private computeDesktopAim(hand: 'left' | 'right'): {
    origin: THREE.Vector3;
    dir: THREE.Vector3;
  } {
    const rig = hand === 'left' ? this.leftBlasterRig : this.rightBlasterRig;
    rig.muzzlePoint.getWorldPosition(_vec3A);

    const cam = this.getActiveCamera();
    _ndc.copy(this.pointerNdc);
    _raycaster.setFromCamera(_ndc, cam);

    let converged = false;
    const enemyRoots = Array.from(this.enemyRigs.values()).map((r) => r.root);
    if (enemyRoots.length > 0) {
      const hits = _raycaster.intersectObjects(enemyRoots, true);
      if (hits.length > 0) {
        _vec3B.copy(hits[0].point);
        converged = true;
      }
    }
    if (!converged) {
      _vec3B.copy(_raycaster.ray.origin).addScaledVector(_raycaster.ray.direction, 3.8);
    }
    _vec3C.copy(_vec3B).sub(_vec3A).normalize();
    return {origin: _vec3A, dir: _vec3C};
  }

  private releaseDesktopPointerShot(hand: 'left' | 'right'): void {
    const {origin, dir} = this.computeDesktopAim(hand);
    const res = this.engine.releaseCharge(
      hand,
      {x: origin.x, y: origin.y, z: origin.z},
      {x: dir.x, y: dir.y, z: dir.z}
    );
    if (res.fired) {
      this.particles.emitBurst(
        {x: origin.x, y: origin.y, z: origin.z},
        res.charged ? 14 : 6,
        res.charged ? 0x7df2ff : hand === 'left' ? 0x5ed6ff : 0x38e59b,
        res.charged ? 3.8 : 2.4,
        res.charged ? 1.15 : 0.7
      );
      if (res.charged) {
        this.particles.emitShockwave(
          {x: origin.x, y: origin.y, z: origin.z},
          0x7df2ff,
          0.42,
          0.22
        );
      }
    }
    this.handleCombatEvents(res.events);
  }

  private getControllerForHand(hand: 'left' | 'right'): xb.Controller | undefined {
    const input = xb.core.input;
    const direct = hand === 'left' ? input.leftController : input.rightController;
    if (direct) return direct;
    const bySource = input.controllers.find(
      (c) => c.inputSource?.handedness === hand
    );
    if (bySource) return bySource;
    if (xb.core.renderer.xr.isPresenting) {
      return hand === 'left' ? input.controllers[0] : input.controllers[1];
    }
    return undefined;
  }

  private resolveHandedness(source: xb.SelectEvent['source']): 'left' | 'right' {
    if (source.handedness === 'left' || source.handedness === 'right') {
      return source.handedness;
    }
    const ctrl = source.controller;
    if (ctrl === xb.core.input.leftController || ctrl === xb.core.input.controllers[0]) {
      return 'left';
    }
    if (ctrl === xb.core.input.rightController || ctrl === xb.core.input.controllers[1]) {
      return 'right';
    }
    const picked = this.alternateHand;
    this.alternateHand = this.alternateHand === 'right' ? 'left' : 'right';
    return picked;
  }

  private getHandSpace(hand: 'left' | 'right'): THREE.XRHandSpace | undefined {
    const hands = xb.core.input.hands;
    if (!hands || hands.length === 0) return undefined;
    const byHandedness = hands.find(
      (h) => (h as unknown as {handedness?: string})?.handedness === hand
    );
    if (byHandedness) return byHandedness;
    return hands[hand === 'left' ? 0 : 1];
  }

  private isHandTracked(hand: 'left' | 'right'): boolean {
    const handSpace = this.getHandSpace(hand);
    const ctrl = this.getControllerForHand(hand);
    return Boolean(
      handSpace &&
        (handSpace.visible || Boolean(ctrl?.inputSource?.hand)) &&
        handSpace.joints?.['wrist']?.visible &&
        handSpace.joints?.['index-finger-tip']?.visible
    );
  }

  private beginHandPinchCharge(hand: 'left' | 'right'): void {
    if (this.engine.phase !== 'playing' || this.activeXrChargeHands.has(hand)) {
      return;
    }
    this.activeXrChargeHands.add(hand);
    if (this.engine.startCharge(hand)) {
      this.sound.startChargeHum();
      this.sound.playGestureLock();
    }
  }

  private releaseHandPinchShot(
    hand: 'left' | 'right',
    controller?: xb.Controller
  ): void {
    if (!this.activeXrChargeHands.has(hand)) return;
    this.activeXrChargeHands.delete(hand);
    this.sound.stopChargeHum();
    if (this.engine.phase !== 'playing') return;

    if (this.isHandTracked(hand)) {
      _vec3A.copy(this.handAimOrigin[hand]);
      _vec3C.copy(this.handAimDir[hand]).normalize();
    } else {
      const rig = hand === 'left' ? this.leftBlasterRig : this.rightBlasterRig;
      rig.muzzlePoint.getWorldPosition(_vec3A);
      if (controller) {
        controller.getWorldDirection(_vec3C).negate();
      } else {
        _vec3C.set(0, 0, -1);
      }
    }

    const res = this.engine.releaseCharge(
      hand,
      {x: _vec3A.x, y: _vec3A.y, z: _vec3A.z},
      {x: _vec3C.x, y: _vec3C.y, z: _vec3C.z}
    );
    if (res.fired) {
      this.particles.emitBurst(
        {x: _vec3A.x, y: _vec3A.y, z: _vec3A.z},
        res.charged ? 14 : 6,
        res.charged ? 0x7df2ff : hand === 'left' ? 0x5ed6ff : 0x38e59b,
        res.charged ? 3.8 : 2.4,
        res.charged ? 1.15 : 0.7
      );
      if (res.charged) {
        this.particles.emitShockwave(
          {x: _vec3A.x, y: _vec3A.y, z: _vec3A.z},
          0x7df2ff,
          0.42,
          0.22
        );
      }
    }
    this.handleCombatEvents(res.events);
  }

  private triggerEmpBlast(origin: Vec3): void {
    const res = this.engine.triggerEmpShockwave(origin, 7.0, 2.8);
    if (res.triggered) {
      this.handleCombatEvents(res.events);
    }
  }

  onSelectStart(event: xb.SelectEvent): void {
    if (this.engine.phase !== 'playing') return;
    if (event.source.type === 'mouse') return;

    const hand = this.resolveHandedness(event.source);
    this.beginHandPinchCharge(hand);
  }

  onSelectEnd(event: xb.SelectEvent): void {
    if (event.source.type === 'mouse') return;

    const hand = this.resolveHandedness(event.source);
    this.releaseHandPinchShot(hand, event.source.controller);
  }

  onSqueezeStart(event: xb.SelectEvent): void {
    if (this.engine.phase !== 'playing') return;
    const hand = this.resolveHandedness(event.source);
    if (hand === 'left') {
      this.leftSqueezeHeld = true;
    }
    const deflected = this.triggerDeflect();
    if (!deflected && hand === 'right') {
      this.triggerReload();
    }
  }

  onSqueezeEnd(event: xb.SelectEvent): void {
    const hand = this.resolveHandedness(event.source);
    if (hand === 'left') {
      this.leftSqueezeHeld = false;
    }
  }

  private triggerDeflect(): boolean {
    const cam = this.getActiveCamera();
    cam.getWorldPosition(_vec3A);
    _ndc.copy(this.pointerNdc);
    _raycaster.setFromCamera(_ndc, cam);
    _vec3B.copy(_raycaster.ray.direction);

    const res = this.engine.tryDeflectBolt(
      {x: _vec3A.x, y: _vec3A.y, z: _vec3A.z},
      {x: _vec3B.x, y: _vec3B.y, z: _vec3B.z}
    );
    if (res.deflected) {
      this.wristHexShield.hitFlash = 1.0;
    }
    this.handleCombatEvents(res.events);
    return res.deflected;
  }

  update(): void {
    const now = performance.now();
    const rawDt = this.lastTickMs > 0 ? (now - this.lastTickMs) / 1000 : 0.016;
    this.lastTickMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    // Try anchoring portals onto room-sensed meshes if not anchored yet
    if (!this.roomPortalsAnchored) {
      this.portalScanTimer -= dt;
      if (this.portalScanTimer <= 0) {
        this.portalScanTimer = 0.5;
        this.tryAnchorPortalsToRoomMeshes();
      }
    }

    const cam = this.getActiveCamera();
    if (
      this.isMobileDevice &&
      this.engine.phase === 'playing' &&
      !xb.core.renderer.xr.isPresenting
    ) {
      this.gyroOffset.setFromEuler(
        new THREE.Euler(this.mobileLookPitch, this.mobileLookYaw, 0, 'YXZ')
      );
      if (this.gyroEnabled) {
        cam.quaternion.copy(this.gyroQuaternion).multiply(this.gyroOffset);
      } else {
        cam.quaternion.setFromEuler(
          new THREE.Euler(this.mobileLookPitch, this.mobileLookYaw, 0, 'YXZ')
        );
      }
    }
    if (!this.basePosCaptured && cam.position.lengthSq() > 0.01) {
      this.baseCameraPos.copy(cam.position);
      this.basePosCaptured = true;
    }

    // Physical duck / lean dodge movement in desktop simulator
    if (
      this.engine.phase === 'playing' &&
      !xb.core.renderer.xr.isPresenting &&
      this.basePosCaptured
    ) {
      let targetX = 0;
      let targetY = 0;
      if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) {
        targetX -= 0.78;
      }
      if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) {
        targetX += 0.78;
      }
      if (this.heldKeys.has('KeyC') || this.heldKeys.has('ControlLeft')) {
        targetY -= 0.38;
      } else if (this.heldKeys.has('Space')) {
        targetY += 0.22;
      }

      const dampAlpha = 1 - Math.exp(-12 * dt);
      this.dodgeOffset.x += (targetX - this.dodgeOffset.x) * dampAlpha;
      this.dodgeOffset.y += (targetY - this.dodgeOffset.y) * dampAlpha;
      cam.position.set(
        this.baseCameraPos.x + this.dodgeOffset.x,
        this.baseCameraPos.y + this.dodgeOffset.y,
        this.baseCameraPos.z
      );
    }

    if (xb.core.renderer.xr.isPresenting && !this.xrHeightCalibrated) {
      cam.getWorldPosition(_vec3A);
      if (_vec3A.lengthSq() > 0.01) {
        this.xrHeightCalibrated = true;
        this.calibrateFromActiveCamera();
      }
    }

    cam.getWorldPosition(_vec3A);
    this.engine.setPlayerPosition(
      {x: _vec3A.x, y: _vec3A.y, z: _vec3A.z},
      dt
    );

    cam.getWorldDirection(_vec3B);
    _vec3C.set(0, 1, 0).applyQuaternion(cam.quaternion).normalize();
    this.sound.updateListenerPose(
      {x: _vec3A.x, y: _vec3A.y, z: _vec3A.z},
      {x: _vec3B.x, y: _vec3B.y, z: _vec3B.z},
      {x: _vec3C.x, y: _vec3C.y, z: _vec3C.z}
    );
    this.sound.syncSpatialDroneHums(
      this.engine.enemies,
      {x: _vec3A.x, y: _vec3A.y, z: _vec3A.z},
      this.engine.phase === 'playing'
    );

    // Detect Left Hand Palm Energy Shield + Pinch-Fire + Two-Hand EMP Shockwave
    const leftCtrl = this.getControllerForHand('left');
    const leftHandTracked = this.isHandTracked('left');
    const rightHandTracked = this.isHandTracked('right');

    const camFwdVec: Vec3 = {x: _vec3B.x, y: _vec3B.y, z: _vec3B.z};

    // Joint-based pinch detection for both Simulator Hands mode and real WebXR hands
    (['left', 'right'] as const).forEach((hand) => {
      if (!this.isHandTracked(hand) || this.engine.phase !== 'playing') {
        if (this.handPinchHeld[hand]) {
          this.handPinchHeld[hand] = false;
          this.releaseHandPinchShot(hand);
        }
        return;
      }
      const handSpace = this.getHandSpace(hand);
      if (!handSpace) return;
      const thumbTip = handSpace.joints['thumb-tip'];
      const indexTip = handSpace.joints['index-finger-tip'];
      const indexMcp = handSpace.joints['index-finger-metacarpal'];
      const pinkyMcp = handSpace.joints['pinky-finger-metacarpal'];
      if (!thumbTip || !indexTip) return;

      thumbTip.getWorldPosition(_vec3C);
      indexTip.getWorldPosition(_vec3D);
      let palmWidth = 0.085;
      if (indexMcp && pinkyMcp) {
        indexMcp.getWorldPosition(_vec3E);
        pinkyMcp.getWorldPosition(_vec3F);
        palmWidth = Math.max(0.055, _vec3E.distanceTo(_vec3F));
      }
      const pinchRatio = computeFingerPinchRatio(
        {x: _vec3C.x, y: _vec3C.y, z: _vec3C.z},
        {x: _vec3D.x, y: _vec3D.y, z: _vec3D.z},
        palmWidth
      );
      if (!this.handPinchHeld[hand] && pinchRatio >= 0.78) {
        this.handPinchHeld[hand] = true;
        this.beginHandPinchCharge(hand);
      } else if (this.handPinchHeld[hand] && pinchRatio <= 0.52) {
        this.handPinchHeld[hand] = false;
        this.releaseHandPinchShot(hand);
      }
    });

    // Left Palm Forward -> Auto-project Hexagonal Energy Barrier
    let leftPalmShield = false;
    let leftPalmVec: Vec3 = {x: 0, y: 0, z: 0};
    let leftPalmForwardScore = 0;
    if (leftHandTracked) {
      const leftSpace = this.getHandSpace('left');
      const wrist = leftSpace?.joints['wrist'];
      const indexMcp = leftSpace?.joints['index-finger-metacarpal'];
      const pinkyMcp = leftSpace?.joints['pinky-finger-metacarpal'];
      const middleMcp = leftSpace?.joints['middle-finger-metacarpal'];
      const middleTip = leftSpace?.joints['middle-finger-tip'];
      if (wrist && indexMcp && pinkyMcp) {
        wrist.getWorldPosition(_vec3C);
        indexMcp.getWorldPosition(_vec3D);
        pinkyMcp.getWorldPosition(_vec3E);
        if (middleTip) middleTip.getWorldPosition(_vec3F);
        if (middleMcp) middleMcp.getWorldPosition(_vec3G);
        else _vec3G.copy(_vec3D);

        leftPalmVec = {
          x: (_vec3C.x + _vec3G.x) * 0.5,
          y: (_vec3C.y + _vec3G.y) * 0.5,
          z: (_vec3C.z + _vec3G.z) * 0.5,
        };
        leftPalmForwardScore = computePalmFacingForwardScore(
          {x: _vec3C.x, y: _vec3C.y, z: _vec3C.z},
          {x: _vec3D.x, y: _vec3D.y, z: _vec3D.z},
          {x: _vec3E.x, y: _vec3E.y, z: _vec3E.z},
          'left',
          camFwdVec
        );
        leftPalmShield = isLeftPalmShieldActive({
          wrist: {x: _vec3C.x, y: _vec3C.y, z: _vec3C.z},
          indexMcp: {x: _vec3D.x, y: _vec3D.y, z: _vec3D.z},
          pinkyMcp: {x: _vec3E.x, y: _vec3E.y, z: _vec3E.z},
          middleTip: middleTip ? {x: _vec3F.x, y: _vec3F.y, z: _vec3F.z} : undefined,
          forwardDir: camFwdVec,
          pinching: this.handPinchHeld.left,
        });
      }
    }

    const xrWristRaised =
      xb.core.renderer.xr.isPresenting &&
      Boolean(leftCtrl) &&
      (leftCtrl!.position.y > _vec3A.y - 0.36 || this.leftSqueezeHeld);
    const shieldRaised =
      this.engine.phase === 'playing' &&
      (this.heldKeys.has('KeyQ') ||
        this.rightMouseHeld ||
        this.mobileShieldHeld ||
        xrWristRaised ||
        leftPalmShield);
    if (shieldRaised && !this.prevShieldRaised) {
      this.sound.playGestureLock();
    }
    this.prevShieldRaised = shieldRaised;
    this.engine.setWristShieldRaised(shieldRaised);

    // Two-Handed Shockwave Detector (Hands together -> push forward)
    let rightPalmVec: Vec3 = {x: 0, y: 0, z: 0};
    let rightPalmForwardScore = 0;
    if (rightHandTracked) {
      const rightSpace = this.getHandSpace('right');
      const wrist = rightSpace?.joints['wrist'];
      const indexMcp = rightSpace?.joints['index-finger-metacarpal'];
      const pinkyMcp = rightSpace?.joints['pinky-finger-metacarpal'];
      const middleMcp = rightSpace?.joints['middle-finger-metacarpal'];
      if (wrist && indexMcp && pinkyMcp) {
        wrist.getWorldPosition(_vec3C);
        indexMcp.getWorldPosition(_vec3D);
        pinkyMcp.getWorldPosition(_vec3E);
        if (middleMcp) middleMcp.getWorldPosition(_vec3G);
        else _vec3G.copy(_vec3D);
        rightPalmVec = {
          x: (_vec3C.x + _vec3G.x) * 0.5,
          y: (_vec3C.y + _vec3G.y) * 0.5,
          z: (_vec3C.z + _vec3G.z) * 0.5,
        };
        rightPalmForwardScore = computePalmFacingForwardScore(
          {x: _vec3C.x, y: _vec3C.y, z: _vec3C.z},
          {x: _vec3D.x, y: _vec3D.y, z: _vec3D.z},
          {x: _vec3E.x, y: _vec3E.y, z: _vec3E.z},
          'right',
          camFwdVec
        );
      }
    }

    const empUpdate = this.twoHandShockwave.update({
      bothTracked:
        this.engine.phase === 'playing' && leftHandTracked && rightHandTracked,
      leftPalm: leftPalmVec,
      rightPalm: rightPalmVec,
      headPosition: {x: _vec3A.x, y: _vec3A.y, z: _vec3A.z},
      headForward: camFwdVec,
      leftPalmFacingForward: leftPalmForwardScore >= 0.45,
      rightPalmFacingForward: rightPalmForwardScore >= 0.45,
      cooldownRemaining: this.engine.empCooldown,
      dt,
    });
    this.engine.setEmpChargeProgress(empUpdate.chargeProgress);

    if (empUpdate.charging) {
      this.sound.startEmpChargeHum();
      this.sound.updateEmpChargeHum(empUpdate.chargeProgress);
      this.syncTwoHandChargeArc(leftPalmVec, rightPalmVec, empUpdate.chargeProgress);
    } else {
      this.sound.stopEmpChargeHum();
      this.twoHandChargeArc.group.visible = false;
    }

    if (empUpdate.triggered) {
      this.triggerEmpBlast(empUpdate.origin);
    }

    // Advance pinch/blaster charge hum frequency
    const maxCharge = Math.max(
      this.engine.leftBlaster.chargeProgress,
      this.engine.rightBlaster.chargeProgress
    );
    if (maxCharge > 0) {
      this.sound.updateChargeHum(maxCharge);
    } else {
      this.sound.stopChargeHum();
    }

    const events = this.engine.step(dt);
    this.handleCombatEvents(events);

    // Sync Wrist Console + Hex Shield & test Rapier-backed shield orb deflection
    this.syncWristConsoleAndShield(dt);
    if (this.engine.phase === 'playing' && this.engine.wristShieldRaised) {
      _ndc.copy(this.pointerNdc);
      _raycaster.setFromCamera(_ndc, cam);
      for (const proj of [...this.engine.projectiles]) {
        if (proj.owner !== 'enemy') continue;
        if (this.physicsDebris.intersectsRaisedShield(proj.position, proj.radius)) {
          const defRes = this.engine.deflectProjectileById(
            proj.id,
            {x: _vec3A.x, y: _vec3A.y, z: _vec3A.z},
            {
              x: _raycaster.ray.direction.x,
              y: _raycaster.ray.direction.y,
              z: _raycaster.ray.direction.z,
            }
          );
          if (defRes.deflected) {
            this.wristHexShield.hitFlash = 1.0;
          }
          this.handleCombatEvents(defRes.events);
        }
      }
    }

    this.physicsDebris.update(dt);
    this.particles.update(dt);
    this.empShockwaveEffect.update(dt);
    this.syncVisuals(dt);
  }

  private handleCombatEvents(events: ReturnType<CombatEngine['step']>): void {
    for (const ev of events) {
      switch (ev.kind) {
        case 'fire':
          this.sound.playShot(ev.hand ?? 'right');
          break;
        case 'chargedFire':
          this.sound.playChargedBlast();
          break;
        case 'portalOpen':
          this.sound.playPortalOpen(ev.position);
          if (ev.position) {
            this.particles.emitBurst(ev.position, 10, 0x5ed6ff, 2.2, 0.9);
            this.particles.emitShockwave(ev.position, 0x5ed6ff, 0.72, 0.32);
          }
          break;
        case 'enemyTelegraph':
          this.sound.playEnemyTelegraph(ev.position);
          break;
        case 'enemyFire':
          this.sound.playEnemyShot(ev.position, ev.charged);
          break;
        case 'hit':
          this.sound.playHit(ev.position);
          if (ev.position) {
            this.particles.emitBurst(ev.position, 9, 0xffb838, 3.4, 0.85);
            this.particles.emitShockwave(ev.position, 0xffb838, 0.55, 0.24);
          }
          break;
        case 'armorBreak':
          this.sound.playArmorShatter(ev.position);
          if (ev.position) {
            this.particles.emitBurst(ev.position, 18, 0x5ed6ff, 4.4, 1.1);
            this.particles.emitShockwave(ev.position, 0x5ed6ff, 1.05, 0.34);
          }
          break;
        case 'kill':
          this.sound.playExplosionBoom(ev.position);
          if (ev.position) {
            this.particles.emitBurst(ev.position, 26, 0xff4757, 4.8, 1.35);
            this.particles.emitShockwave(ev.position, 0xff4757, 1.35, 0.38);
            this.physicsDebris.spawnDroneDebris(
              ev.position,
              ev.archetype ?? 'swarmer',
              ev.velocity
            );
          }
          break;
        case 'deflect':
          this.sound.playShieldPing(ev.position);
          if (ev.position) {
            this.particles.emitBurst(ev.position, 16, 0x38e59b, 4.2, 1.15);
            this.particles.emitShockwave(ev.position, 0x38e59b, 0.85, 0.28);
          }
          break;
        case 'dodge':
          this.sound.playDodge();
          break;
        case 'emp':
          this.sound.playEmpShockwaveBoom();
          if (ev.position) {
            this.empShockwaveEffect.trigger(ev.position, 7.0);
            this.particles.emitBurst(ev.position, 32, 0x7df2ff, 5.4, 1.4);
            this.particles.emitShockwave(ev.position, 0x7df2ff, 3.2, 0.45);
          }
          break;
        case 'reloadStart':
        case 'reloadDone':
          this.sound.playReload();
          break;
        case 'playerHit':
          this.sound.playPlayerHit();
          this.shell.triggerDamageFlash();
          break;
        case 'victory':
          this.sound.playVictory();
          savePersistentRecord(this.engine.record);
          break;
        case 'gameover':
          this.sound.playDefeat();
          savePersistentRecord(this.engine.record);
          break;
      }
    }
  }

  private syncTwoHandChargeArc(
    leftPalm: Vec3,
    rightPalm: Vec3,
    progress: number
  ): void {
    const t = performance.now() * 0.001;
    const midX = (leftPalm.x + rightPalm.x) * 0.5;
    const midY = (leftPalm.y + rightPalm.y) * 0.5;
    const midZ = (leftPalm.z + rightPalm.z) * 0.5;

    this.twoHandChargeArc.group.visible = true;
    this.twoHandChargeArc.group.position.set(midX, midY, midZ);
    this.twoHandChargeArc.coreOrb.scale.setScalar(0.45 + progress * 1.35);
    this.twoHandChargeArc.haloRing.scale.setScalar(0.6 + progress * 1.4);
    this.twoHandChargeArc.haloRing.rotation.z = t * 5.0;
    this.twoHandChargeArc.haloRing.lookAt(this.getActiveCamera().position);

    _vec3B.set(leftPalm.x - midX, leftPalm.y - midY, leftPalm.z - midZ);
    const span = Math.max(0.02, _vec3B.length() * 2);
    this.twoHandChargeArc.bridgeBeam.scale.set(
      0.7 + progress * 0.8,
      0.7 + progress * 0.8,
      span
    );
    this.twoHandChargeArc.bridgeBeam.lookAt(leftPalm.x, leftPalm.y, leftPalm.z);
  }

  private syncWristConsoleAndShield(dt: number): void {
    const cam = this.getActiveCamera();
    const xrPresenting = xb.core.renderer.xr.isPresenting;
    const leftCtrl = this.getControllerForHand('left');
    const leftHandTracked = this.isHandTracked('left');

    const targetAlpha = this.engine.wristShieldRaised ? 1 : 0;
    const damp = 1 - Math.exp(-16 * dt);
    this.wristShieldRaiseAlpha += (targetAlpha - this.wristShieldRaiseAlpha) * damp;

    if (leftHandTracked) {
      const leftSpace = this.getHandSpace('left');
      const wrist = leftSpace?.joints['wrist'];
      const indexMcp = leftSpace?.joints['index-finger-metacarpal'];
      const pinkyMcp = leftSpace?.joints['pinky-finger-metacarpal'];
      const middleMcp = leftSpace?.joints['middle-finger-metacarpal'];
      if (wrist && indexMcp && pinkyMcp) {
        wrist.getWorldPosition(_vec3B);
        indexMcp.getWorldPosition(_vec3C);
        pinkyMcp.getWorldPosition(_vec3D);
        if (middleMcp) middleMcp.getWorldPosition(_vec3E);
        else _vec3E.copy(_vec3C);

        const normal = computePalmNormal(
          {x: _vec3B.x, y: _vec3B.y, z: _vec3B.z},
          {x: _vec3C.x, y: _vec3C.y, z: _vec3C.z},
          {x: _vec3D.x, y: _vec3D.y, z: _vec3D.z},
          'left'
        );

        // Anchor tactical wrist console + 360 radar cleanly above left wrist facing player
        _vec3G.set(1, 0, 0).applyQuaternion(cam.quaternion); // camRight
        _vec3H.set(0, 1, 0).applyQuaternion(cam.quaternion); // camUp
        this.wristGroup.position
          .copy(_vec3B)
          .addScaledVector(_vec3G, 0.02)
          .addScaledVector(_vec3H, 0.145);
        this.wristGroup.lookAt(cam.position);
        this.wristGroup.scale.setScalar(0.68);

        // Project hexagonal energy barrier cleanly ahead of the left palm
        const palmMidX = (_vec3B.x + _vec3E.x) * 0.5;
        const palmMidY = (_vec3B.y + _vec3E.y) * 0.5;
        const palmMidZ = (_vec3B.z + _vec3E.z) * 0.5;
        const nx = normal?.x ?? 0;
        const ny = normal?.y ?? 0;
        const nz = normal?.z ?? -1;
        this.wristHexShield.group.position.set(
          palmMidX + nx * 0.21,
          palmMidY + ny * 0.21,
          palmMidZ + nz * 0.21
        );
        this.wristHexShield.group.lookAt(
          palmMidX + nx * 1.4,
          palmMidY + ny * 1.4,
          palmMidZ + nz * 1.4
        );
      }
    } else if (xrPresenting && leftCtrl) {
      this.wristGroup.position
        .set(0, 0.1, 0.02)
        .applyQuaternion(leftCtrl.quaternion)
        .add(leftCtrl.position);
      this.wristGroup.quaternion.copy(leftCtrl.quaternion);
      this.wristGroup.scale.setScalar(0.95);

      _vec3B.set(0.02, 0.02, -0.16);
      _vec3B.applyQuaternion(leftCtrl.quaternion).add(leftCtrl.position);
      this.wristHexShield.group.position.copy(_vec3B);
      this.wristHexShield.group.quaternion.copy(leftCtrl.quaternion);
    } else {
      // Keep Left Wrist Tactical Console + 360 Radar anchored in upper-left cockpit facing player
      const consoleX = THREE.MathUtils.lerp(-0.39, -0.43, this.wristShieldRaiseAlpha);
      const consoleY = THREE.MathUtils.lerp(0.14, 0.17, this.wristShieldRaiseAlpha);
      const consoleZ = -0.74;

      _vec3B.set(consoleX, consoleY, consoleZ);
      _vec3B.applyQuaternion(cam.quaternion).add(cam.position);
      this.wristGroup.position.copy(_vec3B);
      this.wristGroup.lookAt(cam.position);
      this.wristGroup.scale.setScalar(0.92);

      // Deploy Hexagonal Energy Barrier independently to center-left forward guard
      const shieldX = THREE.MathUtils.lerp(-0.32, -0.09, this.wristShieldRaiseAlpha);
      const shieldY = THREE.MathUtils.lerp(-0.15, -0.045, this.wristShieldRaiseAlpha);
      const shieldZ = THREE.MathUtils.lerp(-0.56, -0.48, this.wristShieldRaiseAlpha);

      _vec3C.set(shieldX, shieldY, shieldZ);
      _vec3C.applyQuaternion(cam.quaternion).add(cam.position);
      this.wristHexShield.group.position.copy(_vec3C);

      this.wristHexShield.group.quaternion.copy(cam.quaternion);
      const shieldYaw = THREE.MathUtils.lerp(0.32, 0.06, this.wristShieldRaiseAlpha);
      _quatA.setFromEuler(new THREE.Euler(0, shieldYaw, 0, 'YXZ'));
      this.wristHexShield.group.quaternion.multiply(_quatA);
    }

    // Animate hexagonal energy barrier scale, shader time, and hit flash
    const t = performance.now() * 0.001;
    const shieldScale = Math.max(0.01, this.wristShieldRaiseAlpha);
    this.wristHexShield.group.visible = this.wristShieldRaiseAlpha > 0.04;
    this.wristHexShield.group.scale.setScalar(shieldScale);
    this.wristHexShield.shaderMat.uniforms.uTime.value = t;
    this.wristHexShield.shaderMat.uniforms.uOpacity.value =
      this.wristShieldRaiseAlpha * 0.92;
    this.wristHexShield.hitFlash = Math.max(0, this.wristHexShield.hitFlash - dt * 5);
    this.wristHexShield.shaderMat.uniforms.uHitFlash.value =
      this.wristHexShield.hitFlash;

    // Sync Rapier kinematic collider with wrist hex shield world pose
    this.wristHexShield.group.getWorldPosition(_vec3D);
    this.wristHexShield.group.getWorldQuaternion(_quatB);
    this.physicsDebris.syncWristShield(
      this.engine.wristShieldRaised,
      _vec3D,
      _quatB
    );
  }

  private syncVisuals(dt: number): void {
    const t = performance.now() * 0.001;

    if (this.isVRMode) {
      this.vrArena.update(t);
    }

    // Animate portal shader & continuous portal particle emitters
    this.materials.portalVortexShader.uniforms.uTime.value = t;
    this.portalParticleTimer -= dt;
    const emitPortalSparks = this.portalParticleTimer <= 0;
    if (emitPortalSparks) this.portalParticleTimer = 0.09;

    for (let i = 0; i < this.portals.length; i++) {
      const p = this.portals[i];
      p.innerRing.rotation.z = t * (1.4 + i * 0.15);
      p.vortex.rotation.z = -t * 0.65;
      if (emitPortalSparks && this.engine.phase === 'playing') {
        const angle = t * 3 + i * 1.4;
        const rimRadius = 0.47;
        _vec3B.set(Math.cos(angle) * rimRadius, Math.sin(angle) * rimRadius, 0.04);
        p.group.localToWorld(_vec3B);
        p.group.getWorldDirection(_vec3C);
        this.particles.emitDirectional(
          {x: _vec3B.x, y: _vec3B.y, z: _vec3B.z},
          {x: _vec3C.x * 0.5, y: _vec3C.y * 0.5 + 0.1, z: _vec3C.z * 0.5},
          1,
          i % 2 === 0 ? 0xff4757 : 0x5ed6ff,
          1.1,
          0.42,
          0.32,
          0.1
        );
      }
    }

    // Position & aim either Hand Gauntlets (when bare-hand tracking active) or Dual Blasters
    const leftHandTracked = this.isHandTracked('left');
    const rightHandTracked = this.isHandTracked('right');

    // Hide bulky XR Blocks controller grips/rays whenever bare hands are active
    const anyHandTracked = leftHandTracked || rightHandTracked;
    for (const grip of xb.core.input.controllerGrips ?? []) {
      grip.visible = !anyHandTracked;
    }

    if (leftHandTracked) {
      this.leftBlasterRig.group.visible = false;
      this.leftGauntletRig.group.visible = true;
      this.syncHandGauntlet('left', this.leftGauntletRig, dt, t);
    } else {
      this.leftGauntletRig.group.visible = false;
      this.leftBlasterRig.group.visible = true;
      this.syncBlasterRig('left', this.leftBlasterRig, dt);
      updateBlasterGauge(this.leftBlasterRig, this.engine.leftBlaster);
    }

    if (rightHandTracked) {
      this.rightBlasterRig.group.visible = false;
      this.rightGauntletRig.group.visible = true;
      this.syncHandGauntlet('right', this.rightGauntletRig, dt, t);
    } else {
      this.rightGauntletRig.group.visible = false;
      this.rightBlasterRig.group.visible = true;
      this.syncBlasterRig('right', this.rightBlasterRig, dt);
      updateBlasterGauge(this.rightBlasterRig, this.engine.rightBlaster);
    }

    // Sync Enemies
    this.thrusterParticleTimer -= dt;
    const emitThrusters = this.thrusterParticleTimer <= 0;
    if (emitThrusters) this.thrusterParticleTimer = 0.055;

    this.stunSparkTimer -= dt;
    const emitStunSparks = this.stunSparkTimer <= 0;
    if (emitStunSparks) this.stunSparkTimer = 0.11;

    const activeEnemyIds = new Set<number>();
    for (const e of this.engine.enemies) {
      activeEnemyIds.add(e.id);
      let rig = this.enemyRigs.get(e.id);
      if (!rig) {
        rig = createEnemyModel(e.archetype, this.materials);
        this.enemyRigs.set(e.id, rig);
        this.add(rig.root);
      }

      rig.root.position.set(e.position.x, e.position.y, e.position.z);
      rig.root.lookAt(
        this.engine.playerPosition.x,
        e.position.y,
        this.engine.playerPosition.z
      );

      // Bank drone body dynamically during lateral weave (or stun shudder)
      rig.bodyPivot.rotation.z = e.bankRoll;
      // Spin outer armored ring continuously (slowed while stunned)
      const ringSpeed = e.stunTimer > 0 ? 0.5 : e.archetype === 'swarmer' ? 4.2 : 2.2;
      rig.outerRing.rotation.z = t * ringSpeed;
      rig.outerRing.rotation.y = Math.sin(t * 1.4 + e.id) * 0.25;

      // EMP electric stun crackle
      if (e.stunTimer > 0 && emitStunSparks && e.aiState !== 'ko') {
        this.particles.emitBurst(e.position, 4, 0x7df2ff, 2.2, 0.75);
      }

      // Thruster particle trails
      if (emitThrusters && e.aiState !== 'ko' && e.stunTimer <= 0) {
        rig.root.getWorldDirection(_vec3C).negate();
        for (const offset of rig.thrusterOffsets) {
          _vec3B.copy(offset);
          rig.bodyPivot.localToWorld(_vec3B);
          this.particles.emitDirectional(
            {x: _vec3B.x, y: _vec3B.y, z: _vec3B.z},
            {x: _vec3C.x, y: _vec3C.y, z: _vec3C.z},
            1,
            e.archetype === 'swarmer' ? 0xffb838 : 0x5ed6ff,
            1.4,
            0.38,
            0.22,
            0.0
          );
        }
      }

      if (e.aiState === 'ko') {
        rig.root.scale.setScalar(0.05);
      } else {
        rig.root.scale.setScalar(1);
      }

      // Hit flash
      const isFlashing = e.hitFlashTimer > 0;
      for (let m = 0; m < rig.bodyMeshes.length; m++) {
        rig.bodyMeshes[m].material = isFlashing
          ? this.materials.hitFlash
          : rig.originalMaterials[m];
      }

      // Armor / Shield plating visibility (Turret)
      if (rig.shieldMesh) {
        rig.shieldMesh.visible = e.shieldActive && e.aiState !== 'ko';
      }

      // Windup telegraph ring + laser sight beam (Armored Turrets telegraph shots)
      rig.telegraphRing.visible = e.aiState === 'windup' && e.stunTimer <= 0;
      if (rig.telegraphRing.visible) {
        const pulse = 0.72 + Math.sin(t * 26) * 0.28;
        rig.telegraphRing.scale.setScalar(pulse);
      }

      if (e.aiState === 'windup' && e.archetype === 'turret') {
        rig.telegraphBeam.visible = true;
        rig.telegraphBeam.position.set(0, 0.02, 0.22);
        _vec3D.set(e.telegraphTarget.x, e.telegraphTarget.y, e.telegraphTarget.z);
        rig.telegraphBeam.lookAt(_vec3D);
        rig.telegraphBeam.getWorldPosition(_vec3B);
        const beamLen = Math.max(0.4, _vec3B.distanceTo(_vec3D));
        rig.telegraphBeam.scale.set(1, 1, beamLen);
      } else {
        rig.telegraphBeam.visible = false;
      }
    }

    for (const [id, rig] of this.enemyRigs.entries()) {
      if (!activeEnemyIds.has(id)) {
        rig.root.removeFromParent();
        this.enemyRigs.delete(id);
      }
    }

    // Sync Projectiles (recreate if deflected/charged state changed)
    this.orbTrailTimer -= dt;
    const emitOrbTrails = this.orbTrailTimer <= 0;
    if (emitOrbTrails) this.orbTrailTimer = 0.045;

    const activeProjIds = new Set<number>();
    for (const proj of this.engine.projectiles) {
      activeProjIds.add(proj.id);
      let entry = this.projectileMeshes.get(proj.id);
      if (
        !entry ||
        entry.deflected !== proj.deflected ||
        entry.charged !== proj.charged
      ) {
        if (entry) entry.mesh.removeFromParent();
        const mesh = createProjectileMesh(
          proj.owner,
          proj.deflected,
          proj.charged,
          this.materials
        );
        entry = {mesh, charged: proj.charged, deflected: proj.deflected};
        this.projectileMeshes.set(proj.id, entry);
        this.add(mesh);
      }
      entry.mesh.position.set(proj.position.x, proj.position.y, proj.position.z);
      _vec3B.set(
        proj.position.x + proj.velocity.x,
        proj.position.y + proj.velocity.y,
        proj.position.z + proj.velocity.z
      );
      entry.mesh.lookAt(_vec3B);

      if (proj.owner === 'enemy' && emitOrbTrails) {
        const trailColor = proj.charged ? 0xff8c1a : 0xff3df0;
        this.particles.emitDirectional(
          proj.position,
          {
            x: -proj.velocity.x,
            y: -proj.velocity.y,
            z: -proj.velocity.z,
          },
          2,
          trailColor,
          0.95,
          0.32,
          0.34,
          0.0
        );
      }
    }

    for (const [id, entry] of this.projectileMeshes.entries()) {
      if (!activeProjIds.has(id)) {
        entry.mesh.removeFromParent();
        this.projectileMeshes.delete(id);
      }
    }

    // Update GameShell + 3D Left Wrist Tactical Console + 360 Radar + Peripheral Edge Arrows
    const snapshot = this.engine.getSnapshot();
    this.shell.update(snapshot, this.engine.record, dt);

    const cam = this.getActiveCamera();
    cam.getWorldDirection(_vec3B);
    _vec3C.set(0, 1, 0).applyQuaternion(cam.quaternion).normalize();
    const camFwd: Vec3 = {x: _vec3B.x, y: _vec3B.y, z: _vec3B.z};
    const camUp: Vec3 = {x: _vec3C.x, y: _vec3C.y, z: _vec3C.z};

    const radarData = computeThreatRadarBlips(
      this.engine.enemies,
      this.engine.projectiles,
      this.engine.portalAnchors,
      this.engine.playerPosition,
      camFwd
    );
    updateWristRadar(this.wristRadar, radarData, t);

    const peripheralArrows =
      this.engine.phase === 'playing'
        ? computePeripheralThreatArrows(
            this.engine.enemies,
            this.engine.projectiles,
            this.engine.playerPosition,
            camFwd,
            camUp
          )
        : [];
    this.shell.updatePeripheralThreats(peripheralArrows);

    updateWristConsole(this.wristConsole, {
      wave: snapshot.wave,
      maxWaves: snapshot.maxWaves,
      shields: snapshot.shields,
      maxShields: snapshot.maxShields,
      score: snapshot.score,
      combo: snapshot.combo,
      strikes: snapshot.strikes,
      dodges: snapshot.dodges,
      victories: snapshot.victories,
      isVRMode: this.isVRMode,
      shieldRaised: snapshot.wristShieldRaised,
    });
  }

  private syncBlasterRig(
    hand: 'left' | 'right',
    rig: BlasterRig,
    dt: number
  ): void {
    const blasterState = this.engine.getBlaster(hand);
    const xrPresenting = xb.core.renderer.xr.isPresenting;
    const controllers = xb.core.input.controllers;
    const controller = this.getControllerForHand(hand);

    if (xrPresenting && controller) {
      rig.group.position.copy(controller.position);
      rig.group.quaternion.copy(controller.quaternion);
    } else {
      const cam = this.getActiveCamera();
      const sideX = hand === 'left' ? -0.26 : 0.26;
      const recoilKick = blasterState.recoil * 0.055;
      const reloadDip = blasterState.reloading ? -0.14 : 0;

      _vec3A.set(sideX, -0.145 + reloadDip, -0.46 + recoilKick);
      _vec3A.applyQuaternion(cam.quaternion).add(cam.position);
      rig.group.position.copy(_vec3A);

      _ndc.copy(this.pointerNdc);
      _raycaster.setFromCamera(_ndc, cam);
      _vec3B
        .copy(_raycaster.ray.origin)
        .addScaledVector(_raycaster.ray.direction, 5.0);
      // Object3D.lookAt aims +Z toward target; point +Z opposite the aim point so -Z (barrel) faces target and +Z (ammoScreen) faces player.
      _vec3C.copy(rig.group.position).multiplyScalar(2).sub(_vec3B);
      rig.group.lookAt(_vec3C);

      // Recoil muzzle pitch kick + reload dip
      if (blasterState.recoil > 0.01) {
        rig.group.rotateX(blasterState.recoil * 0.14);
      }
      if (blasterState.reloading) {
        rig.group.rotateX(-0.55);
      }
    }

    // Update sharp laser sight beam & target dot
    rig.laserOrigin.getWorldPosition(_vec3D);
    _vec3E.set(0, 0, -1).applyQuaternion(rig.group.quaternion).normalize();
    _raycaster.set(_vec3D, _vec3E);
    _raycaster.near = 0.05;
    _raycaster.far = 6.5;

    let beamLen = 4.2;
    let hitEnemy = false;
    const enemyRoots = Array.from(this.enemyRigs.values()).map((r) => r.root);
    if (enemyRoots.length > 0) {
      const hits = _raycaster.intersectObjects(enemyRoots, true);
      if (hits.length > 0) {
        beamLen = Math.max(0.25, hits[0].distance);
        hitEnemy = true;
      }
    }

    rig.laserBeam.scale.set(1, 1, beamLen);
    rig.laserDot.position.set(0, -0.032, -0.214 - beamLen);
    rig.laserDot.scale.setScalar(hitEnemy ? 1.45 : 0.85);
    void dt;
  }

  private syncHandGauntlet(
    hand: 'left' | 'right',
    rig: HandGauntletRig,
    dt: number,
    t: number
  ): void {
    const handSpace = this.getHandSpace(hand);
    if (!handSpace) return;
    const blasterState = this.engine.getBlaster(hand);
    const cam = this.getActiveCamera();

    const wrist = handSpace.joints['wrist'];
    const thumbTip = handSpace.joints['thumb-tip'];
    const indexMcp = handSpace.joints['index-finger-metacarpal'];
    const indexProx = handSpace.joints['index-finger-phalanx-proximal'];
    const indexDist = handSpace.joints['index-finger-phalanx-distal'];
    const indexTip = handSpace.joints['index-finger-tip'];
    const middleMcp = handSpace.joints['middle-finger-metacarpal'];
    const pinkyMcp = handSpace.joints['pinky-finger-metacarpal'];
    if (!wrist || !indexMcp || !indexTip || !pinkyMcp) return;

    wrist.getWorldPosition(_vec3A); // wrist
    indexMcp.getWorldPosition(_vec3B); // indexMcp
    pinkyMcp.getWorldPosition(_vec3C); // pinkyMcp
    indexTip.getWorldPosition(_vec3D); // indexTip
    if (thumbTip) thumbTip.getWorldPosition(_vec3E);
    else _vec3E.copy(_vec3D);
    if (middleMcp) middleMcp.getWorldPosition(_vec3F);
    else _vec3F.copy(_vec3B);

    const palmWidth = Math.max(0.055, _vec3B.distanceTo(_vec3C));
    const pinchRatio = computeFingerPinchRatio(
      {x: _vec3E.x, y: _vec3E.y, z: _vec3E.z},
      {x: _vec3D.x, y: _vec3D.y, z: _vec3D.z},
      palmWidth
    );
    const shieldGlowActive = hand === 'left' && this.engine.wristShieldRaised;
    const empCharging = this.engine.empChargeProgress > 0.05;
    const baseHex = hand === 'left' ? 0x5ed6ff : 0x38e59b;

    // 1. Outward palm normal & hand-forward basis (stable even when fingers curl to pinch)
    const normal = computePalmNormal(
      {x: _vec3A.x, y: _vec3A.y, z: _vec3A.z},
      {x: _vec3B.x, y: _vec3B.y, z: _vec3B.z},
      {x: _vec3C.x, y: _vec3C.y, z: _vec3C.z},
      hand
    );
    if (normal) {
      _vec3G.set(normal.x, normal.y, normal.z); // palmNormal
    } else {
      _vec3G.set(0, -1, 0);
    }

    // Forward along wrist -> metacarpals (does not droop when pinching)
    _vec3H.copy(_vec3F).sub(_vec3A).normalize();
    // Side vector = forward x dorsalNormal (where dorsalNormal = -palmNormal)
    _vec3I.copy(_vec3G).negate(); // dorsal up
    const rightVec = _vec3C.copy(_vec3H).cross(_vec3I).normalize();
    _vec3I.copy(rightVec).cross(_vec3H).normalize(); // re-orthogonalized dorsal up

    // Wrist cuff mapped directly to wrist joint
    rig.wristCuffGroup.position.copy(_vec3A);
    _mat4A.makeBasis(rightVec, _vec3I, _vec3C.copy(_vec3H).negate());
    rig.wristCuffGroup.quaternion.setFromRotationMatrix(_mat4A);

    // Palm repulsor mapped to palm center + outward palm offset
    const palmX = (_vec3A.x + _vec3F.x) * 0.5 + _vec3G.x * 0.022;
    const palmY = (_vec3A.y + _vec3F.y) * 0.5 + _vec3G.y * 0.022;
    const palmZ = (_vec3A.z + _vec3F.z) * 0.5 + _vec3G.z * 0.022;
    rig.palmGroup.position.set(palmX, palmY, palmZ);
    rig.palmGroup.lookAt(palmX + _vec3G.x, palmY + _vec3G.y, palmZ + _vec3G.z);
    const palmPulse =
      shieldGlowActive || empCharging ? 1.25 + Math.sin(t * 14) * 0.15 : 0.95;
    rig.palmGroup.scale.setScalar(palmPulse);
    rig.palmRing.rotation.z = t * (shieldGlowActive ? 6.0 : 2.2);

    // Pinch plasma orb gathered between thumb and index fingertips
    const pinchActive =
      blasterState.charging || pinchRatio > 0.72 || this.handPinchHeld[hand];
    if (pinchActive) {
      rig.pinchOrb.visible = true;
      rig.pinchOrb.position.set(
        (_vec3D.x + _vec3E.x) * 0.5,
        (_vec3D.y + _vec3E.y) * 0.5,
        (_vec3D.z + _vec3E.z) * 0.5
      );
      const s = 0.42 + blasterState.chargeProgress * 1.45 + pinchRatio * 0.25;
      rig.pinchOrb.scale.setScalar(s);
    } else {
      rig.pinchOrb.visible = false;
    }

    // 2. Map all 25 glowing WebXR hand joints & highlight pinch / palm / EMP feedback
    for (const jointName of GAUNTLET_TRACKED_JOINTS) {
      const entry = rig.jointHighlights.get(jointName);
      const joint = handSpace.joints[jointName];
      if (!entry || !joint || !joint.visible) {
        if (entry) entry.mesh.visible = false;
        continue;
      }
      entry.mesh.visible = true;
      joint.getWorldPosition(_vec3C);
      entry.mesh.position.copy(_vec3C);

      const isPinchJoint =
        jointName === 'thumb-tip' || jointName === 'index-finger-tip';
      if (empCharging) {
        entry.mat.color.setHex(0x9cf0ff);
        entry.mat.opacity = 0.95;
        entry.mesh.scale.setScalar(1.35 + this.engine.empChargeProgress * 0.65);
      } else if (shieldGlowActive && entry.isTip) {
        entry.mat.color.setHex(0x38e59b);
        entry.mat.opacity = 0.92;
        entry.mesh.scale.setScalar(1.32);
      } else if (isPinchJoint && pinchRatio > 0.55) {
        entry.mat.color.setHex(
          blasterState.chargeProgress >= 0.45 ? 0xffb838 : 0xa6f4ff
        );
        entry.mat.opacity = 0.96;
        entry.mesh.scale.setScalar(
          1.15 + pinchRatio * 0.75 + blasterState.chargeProgress * 0.6
        );
      } else {
        entry.mat.color.setHex(baseHex);
        entry.mat.opacity = entry.isTip ? 0.8 : 0.48;
        entry.mesh.scale.setScalar(1.0);
      }
    }

    // Update 24 glowing skeletal bone struts connecting joints
    const boneHex = empCharging
      ? 0x9cf0ff
      : shieldGlowActive
        ? 0x38e59b
        : baseHex;
    const boneOpacity = empCharging || shieldGlowActive || pinchActive ? 0.68 : 0.42;
    for (const seg of rig.boneSegments) {
      const fromJ = handSpace.joints[seg.from];
      const toJ = handSpace.joints[seg.to];
      if (!fromJ || !toJ || !fromJ.visible || !toJ.visible) {
        seg.mesh.visible = false;
        continue;
      }
      fromJ.getWorldPosition(_vec3C);
      toJ.getWorldPosition(_vec3E);
      const len = _vec3C.distanceTo(_vec3E);
      if (len < 0.004) {
        seg.mesh.visible = false;
        continue;
      }
      seg.mesh.visible = true;
      seg.mesh.position.copy(_vec3C).add(_vec3E).multiplyScalar(0.5);
      seg.mesh.lookAt(_vec3E);
      seg.mesh.scale.set(1, 1, len);
      seg.mat.color.setHex(boneHex);
      seg.mat.opacity = boneOpacity;
    }

    // 3. Stabilized index-finger / palm laser targeting reticle
    const aimOrigin = this.handAimOrigin[hand];
    aimOrigin.copy(_vec3D);

    // Stabilized proximal->distal finger axis reduces vertical dip when thumb-index pinch closes
    if (indexProx && indexDist && indexProx.visible && indexDist.visible) {
      indexProx.getWorldPosition(_vec3E);
      indexDist.getWorldPosition(_vec3C);
      _vec3C.sub(_vec3E).normalize();
    } else {
      _vec3C.copy(_vec3D).sub(_vec3B).normalize();
    }
    cam.getWorldDirection(_vec3I); // camForward
    const aimDir = this.handAimDir[hand];

    if (!xb.core.renderer.xr.isPresenting) {
      // Desktop Simulator Hands hold hands upright: blend palm repulsor normal with cursor/camera aim
      _ndc.copy(this.pointerNdc);
      _raycaster.setFromCamera(_ndc, cam);
      _vec3E
        .copy(_raycaster.ray.origin)
        .addScaledVector(_raycaster.ray.direction, 4.0)
        .sub(aimOrigin)
        .normalize();
      aimDir
        .copy(_vec3G)
        .multiplyScalar(0.35)
        .addScaledVector(_vec3E, 0.65)
        .normalize();
    } else {
      // Real WebXR hand tracking: blend stable finger axis when pointing, or palm repulsor when upright
      const fingerFwd = _vec3C.dot(_vec3I);
      const palmFwd = _vec3G.dot(_vec3I);
      if (fingerFwd > 0.45) {
        const openWeight = THREE.MathUtils.clamp(1 - pinchRatio * 1.15, 0.2, 0.65);
        aimDir
          .copy(_vec3H)
          .multiplyScalar(1 - openWeight)
          .addScaledVector(_vec3C, openWeight)
          .normalize();
      } else if (palmFwd > 0.35) {
        aimDir.copy(_vec3G).lerp(_vec3I, 0.3).normalize();
      } else {
        aimDir.copy(_vec3H).lerp(_vec3I, 0.45).normalize();
      }
    }

    // Gentle exponential smoothing on hand aim ray for rock-solid aiming
    const smoothAlpha = 1 - Math.exp(-22 * Math.max(dt, 0.001));
    this.handStabilizedAim[hand].lerp(aimDir, smoothAlpha).normalize();
    aimDir.copy(this.handStabilizedAim[hand]);

    // Gentle magnetic snap toward drone within 10 deg cone for effortless pinpoint bare-hand aiming
    let bestEnemyDist = 3.8;
    let lockedOnEnemy = false;
    let bestDot = 0.985; // cos(~10 deg)
    for (const enemy of this.engine.enemies) {
      if (enemy.aiState === 'ko') continue;
      _vec3C
        .set(enemy.position.x, enemy.position.y, enemy.position.z)
        .sub(aimOrigin);
      const d = _vec3C.length();
      if (d < 0.4 || d > 8.0) continue;
      _vec3C.divideScalar(d);
      const align = _vec3C.dot(aimDir);
      if (align > bestDot) {
        bestDot = align;
        bestEnemyDist = d;
        lockedOnEnemy = true;
        aimDir.lerp(_vec3C, 0.65).normalize();
      }
    }

    _raycaster.set(aimOrigin, aimDir);
    _raycaster.near = 0.15;
    _raycaster.far = 7.5;
    const enemyRoots = Array.from(this.enemyRigs.values()).map((r) => r.root);
    let beamLength = lockedOnEnemy ? bestEnemyDist : 3.6;
    if (enemyRoots.length > 0) {
      const hits = _raycaster.intersectObjects(enemyRoots, true);
      if (hits.length > 0) {
        beamLength = hits[0].distance;
        lockedOnEnemy = true;
      }
    }

    const reticleHex = lockedOnEnemy
      ? 0xffb838
      : blasterState.chargeProgress >= 0.45
        ? 0x9cf0ff
        : baseHex;
    rig.aimBeamMat.color.setHex(reticleHex);
    rig.aimBeamMat.opacity =
      blasterState.reloading ? 0.12 : lockedOnEnemy || pinchActive ? 0.72 : 0.42;
    rig.aimBeam.position.copy(aimOrigin);
    _vec3C.copy(aimOrigin).addScaledVector(aimDir, beamLength);
    rig.aimBeam.lookAt(_vec3C);
    rig.aimBeam.scale.set(
      1 + blasterState.chargeProgress * 1.1,
      1 + blasterState.chargeProgress * 1.1,
      Math.max(0.2, beamLength)
    );

    rig.aimReticleMat.color.setHex(reticleHex);
    rig.aimReticleGroup.position.copy(_vec3C);
    rig.aimReticleGroup.lookAt(cam.position);
    const retScale = lockedOnEnemy
      ? 1.28 + Math.sin(t * 16) * 0.12
      : 0.92 + blasterState.chargeProgress * 0.45;
    rig.aimReticleGroup.scale.setScalar(retScale);
    rig.aimReticleInner.rotation.z = t * (lockedOnEnemy ? 5.0 : 2.0);
  }

  dispose(): void {
    if (this.paceTimerId) clearTimeout(this.paceTimerId);
    xb.core.renderSceneOverride = undefined;
    if (xb.core.scene) {
      xb.core.scene.fog = null;
    }
    this.sound.stopChargeHum();
    this.sound.stopEmpChargeHum();
    window.removeEventListener('keydown', this.handleWindowKeyDown);
    window.removeEventListener('keyup', this.handleWindowKeyUp);
    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerdown', this.handleTouchPointerDown);
    window.removeEventListener('pointerup', this.handleTouchPointerUp);
    window.removeEventListener('pointercancel', this.handleTouchPointerUp);
    window.removeEventListener(
      'deviceorientation',
      this.handleDeviceOrientation
    );
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('mousedown', this.handleWindowMouseDown);
    window.removeEventListener('mouseup', this.handleWindowMouseUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener(
      'visibilitychange',
      this.handleVisibilityChange
    );
    this.vrArena?.dispose();
    this.wristConsole?.dispose();
    this.wristRadar?.dispose();
    this.leftGauntletRig?.dispose();
    this.rightGauntletRig?.dispose();
    this.twoHandChargeArc?.dispose();
    this.empShockwaveEffect.dispose();
    this.shell?.dispose();
    this.sound.dispose();
    this.physicsDebris.dispose();
    this.particles?.dispose();
    this.materials?.dispose();
    super.dispose();
  }
}
