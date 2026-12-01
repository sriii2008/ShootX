import {
  BlasterHand,
  BlasterState,
  CombatEvent,
  CombatSnapshot,
  EnemyArchetype,
  EnemyState,
  GamePhase,
  PeripheralThreatArrow,
  PersistentArenaRecord,
  PortalAnchor,
  ProjectileState,
  ThreatRadarBlip,
  ThreatRadarData,
  Vec3,
  WaveConfig,
} from './types';

export const MAX_WAVES = 3;
export const MAX_SHIELDS = 5;
export const BLASTER_CAPACITY = 12;
export const RELOAD_DURATION_SEC = 0.85;
export const FIRE_COOLDOWN_SEC = 0.16;
export const CHARGE_DURATION_SEC = 0.65;
export const CHARGE_FIRE_THRESHOLD = 0.45;
export const PLAYER_HIT_RADIUS = 0.28;
export const DODGE_NEAR_MISS_RADIUS = 0.98;
export const DEFLECT_CATCH_RADIUS = 1.65;
export const COMBO_DECAY_SEC = 4.4;

export const BREACH_PREP_DURATION_SEC = 3.0;

export const WAVE_CONFIGS: WaveConfig[] = [
  {
    wave: 1,
    totalSpawns: 6,
    maxConcurrent: 3,
    maxAttackTokens: 1,
    spawnInterval: 2.1,
    speedMultiplier: 0.9,
    weights: {swarmer: 0.65, turret: 0.35},
  },
  {
    wave: 2,
    totalSpawns: 9,
    maxConcurrent: 4,
    maxAttackTokens: 3,
    spawnInterval: 1.2,
    speedMultiplier: 1.15,
    weights: {swarmer: 0.55, turret: 0.45},
  },
  {
    wave: 3,
    totalSpawns: 12,
    maxConcurrent: 5,
    maxAttackTokens: 4,
    spawnInterval: 1.0,
    speedMultiplier: 1.3,
    weights: {swarmer: 0.5, turret: 0.5},
  },
];

export const PORTAL_ANGLES_DEG = [0, 45, 90, 135, 180, 225, 270, 315] as const;

export function calibrateEyeLevelHeight(rawY: number): number {
  if (!Number.isFinite(rawY)) return 1.5;
  return Math.max(1.15, Math.min(2.25, rawY));
}

export function build360PortalAnchors(
  center: Vec3 = {x: 0, y: 1.5, z: 0},
  count = 8
): PortalAnchor[] {
  const radii = [3.4, 3.1, 3.6, 2.9, 3.5, 2.9, 3.6, 3.1];
  const heightOffsets = [0.22, 0.05, 0.28, -0.08, 0.2, -0.1, 0.26, 0.04];
  const anchors: PortalAnchor[] = [];
  for (let i = 0; i < count; i++) {
    const yaw = ((i / count) * Math.PI * 2);
    const r = radii[i % radii.length];
    const dirX = Math.sin(yaw);
    const dirZ = -Math.cos(yaw);
    const py = Math.max(1.18, Math.min(2.3, center.y + heightOffsets[i % heightOffsets.length]));
    anchors.push({
      position: {
        x: center.x + dirX * r,
        y: py,
        z: center.z + dirZ * r,
      },
      normal: {
        x: -dirX,
        y: 0,
        z: -dirZ,
      },
      wallAnchored: false,
    });
  }
  return anchors;
}

export const DEFAULT_PORTAL_ANCHORS: PortalAnchor[] = build360PortalAnchors(
  {x: 0, y: 1.5, z: 0},
  8
);

function cloneVec(v: Vec3): Vec3 {
  return {x: v.x, y: v.y, z: v.z};
}

function distSq(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

function dist(a: Vec3, b: Vec3): number {
  return Math.sqrt(distSq(a, b));
}

function segmentDistSq(a: Vec3, b: Vec3, p: Vec3): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  if (abLenSq < 1e-8) return distSq(a, p);
  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const apz = p.z - a.z;
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / abLenSq));
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const cz = a.z + abz * t;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const dz = p.z - cz;
  return dx * dx + dy * dy + dz * dz;
}

function normalize(v: Vec3): Vec3 {
  const len = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  if (len < 1e-6) return {x: 0, y: 0, z: -1};
  return {x: v.x / len, y: v.y / len, z: v.z / len};
}

export class CombatEngine {
  phase: GamePhase = 'title';
  wave = 1;
  score = 0;
  shields = MAX_SHIELDS;
  strikes = 0;
  deflects = 0;
  dodges = 0;
  shotsFired = 0;
  combo = 1;
  maxCombo = 1;
  comboTimer = 0;
  elapsedSeconds = 0;
  hitstopRemaining = 0;
  trauma = 0;
  playerInvulnTimer = 0;
  recentEventText = '';
  recentEventTimer = 0;
  wristShieldRaised = false;
  empCooldown = 0;
  empChargeProgress = 0;

  arenaCenter: Vec3 = {x: 0, y: 1.5, z: 0};
  playerPosition: Vec3 = {x: 0, y: 1.5, z: 0};
  private lastPlayerPosition: Vec3 = {x: 0, y: 1.5, z: 0};
  private recentLateralSpeed = 0;

  leftBlaster: BlasterState;
  rightBlaster: BlasterState;

  enemies: EnemyState[] = [];
  projectiles: ProjectileState[] = [];
  portalAnchors: PortalAnchor[] = DEFAULT_PORTAL_ANCHORS.map((a) => ({
    position: cloneVec(a.position),
    normal: cloneVec(a.normal),
    wallAnchored: a.wallAnchored,
  }));

  private nextId = 1;
  private spawnedThisWave = 0;
  private spawnCooldown = 0.6;
  private breachPrepTimer = 0;
  private waveClearDelay = 0;
  private rng: () => number;

  record: PersistentArenaRecord = {
    victories: 0,
    bestScore: 0,
    totalStrikes: 0,
    totalDodges: 0,
  };

  constructor(
    initialRecord?: Partial<PersistentArenaRecord>,
    rng: () => number = Math.random
  ) {
    this.rng = rng;
    if (initialRecord) {
      this.record = {
        victories: initialRecord.victories ?? 0,
        bestScore: initialRecord.bestScore ?? 0,
        totalStrikes: initialRecord.totalStrikes ?? 0,
        totalDodges: initialRecord.totalDodges ?? 0,
      };
    }
    this.leftBlaster = this.createBlaster('left');
    this.rightBlaster = this.createBlaster('right');
    this.seedShowcaseEnemies();
  }

  private createBlaster(hand: BlasterHand): BlasterState {
    return {
      hand,
      ammo: BLASTER_CAPACITY,
      maxAmmo: BLASTER_CAPACITY,
      reloading: false,
      reloadTimer: 0,
      fireCooldown: 0,
      recoil: 0,
      charging: false,
      chargeProgress: 0,
      heat: 0,
    };
  }

  calibrateArenaCenter(headPos: Vec3): void {
    const calibratedY = calibrateEyeLevelHeight(headPos.y);
    this.arenaCenter = {
      x: Number.isFinite(headPos.x) ? headPos.x : 0,
      y: calibratedY,
      z: Number.isFinite(headPos.z) ? headPos.z : 0,
    };
    const hasWallAnchors = this.portalAnchors.some((a) => a.wallAnchored);
    if (!hasWallAnchors) {
      this.portalAnchors = build360PortalAnchors(
        this.arenaCenter,
        Math.max(8, this.portalAnchors.length)
      );
    }
  }

  setPortalAnchors(anchors: PortalAnchor[]): void {
    if (anchors.length === 0) return;
    this.portalAnchors = anchors.map((a) => ({
      position: cloneVec(a.position),
      normal: normalize(a.normal),
      wallAnchored: a.wallAnchored,
    }));
  }

  setWristShieldRaised(raised: boolean): void {
    this.wristShieldRaised = raised;
  }

  setEmpChargeProgress(progress: number): void {
    this.empChargeProgress = Math.max(0, Math.min(1, progress));
  }

  /** Populates calm showcase drones on the title screen so the 3D stage feels alive. */
  seedShowcaseEnemies(): void {
    this.enemies = [
      this.buildEnemy('swarmer', 0, {
        x: this.arenaCenter.x - 1.45,
        y: this.arenaCenter.y + 0.05,
        z: this.arenaCenter.z - 3.5,
      }),
      this.buildEnemy('turret', 1, {
        x: this.arenaCenter.x + 0.25,
        y: this.arenaCenter.y + 0.12,
        z: this.arenaCenter.z - 3.9,
      }),
      this.buildEnemy('swarmer', 2, {
        x: this.arenaCenter.x + 1.75,
        y: this.arenaCenter.y - 0.02,
        z: this.arenaCenter.z - 3.3,
      }),
    ];
    for (const enemy of this.enemies) {
      enemy.aiState = 'patrol';
    }
    this.projectiles = [];
  }

  startRun(): CombatEvent[] {
    this.phase = 'playing';
    this.wave = 1;
    this.score = 0;
    this.shields = MAX_SHIELDS;
    this.strikes = 0;
    this.deflects = 0;
    this.dodges = 0;
    this.shotsFired = 0;
    this.combo = 1;
    this.maxCombo = 1;
    this.comboTimer = 0;
    this.elapsedSeconds = 0;
    this.hitstopRemaining = 0;
    this.trauma = 0;
    this.playerInvulnTimer = 0;
    this.wristShieldRaised = false;
    this.empCooldown = 0;
    this.empChargeProgress = 0;
    this.breachPrepTimer = BREACH_PREP_DURATION_SEC;
    this.recentEventText = 'WAVE 1 INCOMING: 3...';
    this.recentEventTimer = BREACH_PREP_DURATION_SEC + 0.2;

    this.leftBlaster = this.createBlaster('left');
    this.rightBlaster = this.createBlaster('right');
    this.enemies = [];
    this.projectiles = [];
    this.spawnedThisWave = 0;
    this.spawnCooldown = 1.65;
    this.waveClearDelay = 0;

    const events: CombatEvent[] = [{kind: 'waveStart', label: 'WAVE 1'}];
    this.spawnEnemy(events);
    return events;
  }

  pause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.leftBlaster.charging = false;
      this.leftBlaster.chargeProgress = 0;
      this.rightBlaster.charging = false;
      this.rightBlaster.chargeProgress = 0;
      this.wristShieldRaised = false;
    }
  }

  resume(): void {
    if (this.phase === 'paused') {
      this.phase = 'playing';
    }
  }

  toTitle(): void {
    this.phase = 'title';
    this.wristShieldRaised = false;
    this.empCooldown = 0;
    this.empChargeProgress = 0;
    this.leftBlaster.charging = false;
    this.leftBlaster.chargeProgress = 0;
    this.rightBlaster.charging = false;
    this.rightBlaster.chargeProgress = 0;
    this.seedShowcaseEnemies();
    this.recentEventText = '';
    this.recentEventTimer = 0;
  }

  setPlayerPosition(pos: Vec3, dt: number): void {
    const safeDt = Math.max(dt, 0.001);
    const dx = pos.x - this.lastPlayerPosition.x;
    const dz = pos.z - this.lastPlayerPosition.z;
    const instantSpeed = Math.sqrt(dx * dx + dz * dz) / safeDt;
    this.recentLateralSpeed = this.recentLateralSpeed * 0.75 + instantSpeed * 0.25;
    this.lastPlayerPosition = cloneVec(this.playerPosition);
    this.playerPosition = cloneVec(pos);
  }

  getBlaster(hand: BlasterHand): BlasterState {
    return hand === 'left' ? this.leftBlaster : this.rightBlaster;
  }

  reloadBlaster(hand?: BlasterHand): CombatEvent[] {
    const events: CombatEvent[] = [];
    const targets: BlasterState[] = hand
      ? [this.getBlaster(hand)]
      : [this.leftBlaster, this.rightBlaster];
    for (const blaster of targets) {
      if (!blaster.reloading && blaster.ammo < blaster.maxAmmo) {
        blaster.reloading = true;
        blaster.charging = false;
        blaster.chargeProgress = 0;
        blaster.reloadTimer = RELOAD_DURATION_SEC;
        events.push({kind: 'reloadStart', hand: blaster.hand});
      }
    }
    if (events.length > 0) {
      this.setBanner('RELOADING BLASTERS', 1.0);
    }
    return events;
  }

  startCharge(hand: BlasterHand): boolean {
    if (this.phase !== 'playing') return false;
    const blaster = this.getBlaster(hand);
    if (blaster.reloading) return false;
    if (blaster.ammo <= 0) {
      this.reloadBlaster(hand);
      return false;
    }
    blaster.charging = true;
    return true;
  }

  releaseCharge(
    hand: BlasterHand,
    origin: Vec3,
    direction: Vec3
  ): {fired: boolean; charged: boolean; events: CombatEvent[]} {
    const blaster = this.getBlaster(hand);
    const charge = blaster.chargeProgress;
    blaster.charging = false;
    blaster.chargeProgress = 0;
    const isCharged = charge >= CHARGE_FIRE_THRESHOLD;
    const res = this.fireBlaster(hand, origin, direction, isCharged);
    return {fired: res.fired, charged: isCharged && res.fired, events: res.events};
  }

  fireBlaster(
    hand: BlasterHand,
    origin: Vec3,
    direction: Vec3,
    charged = false
  ): {fired: boolean; events: CombatEvent[]} {
    if (this.phase !== 'playing') return {fired: false, events: []};
    const blaster = this.getBlaster(hand);
    blaster.charging = false;
    blaster.chargeProgress = 0;
    if (blaster.reloading || (!charged && blaster.fireCooldown > 0)) {
      return {fired: false, events: []};
    }
    if (blaster.ammo <= 0) {
      return {fired: false, events: this.reloadBlaster(hand)};
    }

    const ammoCost = charged ? Math.min(2, blaster.ammo) : 1;
    blaster.ammo -= ammoCost;
    blaster.fireCooldown = FIRE_COOLDOWN_SEC;
    blaster.recoil = charged ? 1.0 : 0.72;
    blaster.heat = Math.min(1, blaster.heat + (charged ? 0.55 : 0.22));
    this.shotsFired += 1;

    const dir = normalize(direction);
    const speed = charged ? 24 : 22;
    this.projectiles.push({
      id: this.nextId++,
      owner: 'player',
      deflected: false,
      charged,
      armorPiercing: charged,
      position: cloneVec(origin),
      velocity: {x: dir.x * speed, y: dir.y * speed, z: dir.z * speed},
      radius: charged ? 0.2 : 0.085,
      damage: charged ? 3 : 1,
      lifeRemaining: 1.9,
      nearMissChecked: true,
      minPlayerDist: 99,
    });

    const events: CombatEvent[] = [
      {
        kind: charged ? 'chargedFire' : 'fire',
        hand,
        position: cloneVec(origin),
        charged,
      },
    ];
    if (blaster.ammo === 0) {
      events.push(...this.reloadBlaster(hand));
    }
    return {fired: true, events};
  }

  /**
   * Physically deflects a specific incoming plasma orb (e.g., from wrist hex-shield collision).
   */
  deflectProjectileById(
    projectileId: number,
    aimOrigin: Vec3,
    aimDirection: Vec3
  ): {deflected: boolean; events: CombatEvent[]} {
    if (this.phase !== 'playing') return {deflected: false, events: []};
    const bolt = this.projectiles.find(
      (p) => p.id === projectileId && p.owner === 'enemy'
    );
    if (!bolt) return {deflected: false, events: []};
    return this.applyDeflection(bolt, aimOrigin, aimDirection);
  }

  /**
   * Attempts to catch and deflect an incoming enemy plasma orb within catch radius,
   * redirecting it toward the source enemy or aim direction.
   */
  tryDeflectBolt(
    aimOrigin: Vec3,
    aimDirection: Vec3
  ): {deflected: boolean; events: CombatEvent[]} {
    if (this.phase !== 'playing') return {deflected: false, events: []};

    let bestBolt: ProjectileState | null = null;
    let bestScore = Infinity;

    for (const proj of this.projectiles) {
      if (proj.owner !== 'enemy') continue;
      const d = dist(proj.position, this.playerPosition);
      if (d <= DEFLECT_CATCH_RADIUS + 1.4 && d < bestScore) {
        bestScore = d;
        bestBolt = proj;
      }
    }

    if (!bestBolt) return {deflected: false, events: []};
    return this.applyDeflection(bestBolt, aimOrigin, aimDirection);
  }

  private applyDeflection(
    bolt: ProjectileState,
    aimOrigin: Vec3,
    aimDirection: Vec3
  ): {deflected: boolean; events: CombatEvent[]} {
    const targetEnemy =
      (bolt.sourceEnemyId !== undefined
        ? this.enemies.find(
            (e) => e.id === bolt.sourceEnemyId && e.aiState !== 'ko'
          )
        : undefined) ?? this.findTargetEnemyForDeflect(aimOrigin, aimDirection);

    let dir: Vec3;
    if (targetEnemy) {
      dir = normalize({
        x: targetEnemy.position.x - bolt.position.x,
        y: targetEnemy.position.y - bolt.position.y,
        z: targetEnemy.position.z - bolt.position.z,
      });
    } else {
      dir = normalize(aimDirection);
    }

    const deflectSpeed = 22;
    bolt.owner = 'player';
    bolt.deflected = true;
    bolt.armorPiercing = true;
    bolt.damage = 3;
    bolt.radius = 0.16;
    bolt.lifeRemaining = 2.1;
    bolt.velocity = {
      x: dir.x * deflectSpeed,
      y: dir.y * deflectSpeed,
      z: dir.z * deflectSpeed,
    };

    this.deflects += 1;
    this.bumpCombo();
    this.score += 120 * this.combo;
    this.hitstopRemaining = 0.04;
    this.trauma = Math.min(1, this.trauma + 0.24);
    this.setBanner(`SHIELD DEFLECT x${this.combo}`, 1.3);

    return {
      deflected: true,
      events: [{kind: 'deflect', position: cloneVec(bolt.position)}],
    };
  }

  private findTargetEnemyForDeflect(
    aimOrigin: Vec3,
    aimDirection: Vec3
  ): EnemyState | null {
    const dir = normalize(aimDirection);
    let best: EnemyState | null = null;
    let bestScore = -Infinity;
    for (const enemy of this.enemies) {
      if (enemy.aiState === 'ko') continue;
      const toEnemy = normalize({
        x: enemy.position.x - aimOrigin.x,
        y: enemy.position.y - aimOrigin.y,
        z: enemy.position.z - aimOrigin.z,
      });
      const dot = toEnemy.x * dir.x + toEnemy.y * dir.y + toEnemy.z * dir.z;
      if (dot > bestScore) {
        bestScore = dot;
        best = enemy;
      }
    }
    return best;
  }

  /**
   * Unleashes a 360-degree EMP shockwave that vaporizes nearby enemy projectiles
   * and stuns active drones (stripping 1 point of turret armor).
   */
  triggerEmpShockwave(
    origin: Vec3,
    radius = 7.0,
    stunDuration = 2.8
  ): {
    triggered: boolean;
    vaporizedProjectiles: number;
    stunnedEnemies: number;
    events: CombatEvent[];
  } {
    if (this.phase !== 'playing' || this.empCooldown > 0) {
      return {
        triggered: false,
        vaporizedProjectiles: 0,
        stunnedEnemies: 0,
        events: [],
      };
    }

    let vaporizedProjectiles = 0;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.owner !== 'enemy') continue;
      if (dist(p.position, origin) <= radius) {
        this.projectiles.splice(i, 1);
        vaporizedProjectiles += 1;
        this.score += 35 * this.combo;
      }
    }

    let stunnedEnemies = 0;
    for (const enemy of this.enemies) {
      if (enemy.aiState === 'ko') continue;
      if (dist(enemy.position, origin) <= radius) {
        enemy.stunTimer = Math.max(enemy.stunTimer, stunDuration);
        enemy.hitFlashTimer = 0.16;
        if (enemy.hasAttackToken) {
          enemy.hasAttackToken = false;
          enemy.aiState = 'recover';
          enemy.stateTimer = 0.85;
        }
        if (enemy.armorHp > 0) {
          enemy.armorHp = Math.max(0, enemy.armorHp - 1);
          if (enemy.armorHp === 0) {
            enemy.shieldActive = false;
          }
        }
        stunnedEnemies += 1;
        this.score += 60 * this.combo;
      }
    }

    if (vaporizedProjectiles > 0 || stunnedEnemies > 0) {
      this.bumpCombo();
    }

    this.empCooldown = 4.5;
    this.empChargeProgress = 0;
    this.hitstopRemaining = 0.045;
    this.trauma = Math.min(1, this.trauma + 0.42);
    this.setBanner('EMP SHOCKWAVE BLAST', 1.5);

    return {
      triggered: true,
      vaporizedProjectiles,
      stunnedEnemies,
      events: [{kind: 'emp', position: cloneVec(origin)}],
    };
  }

  step(rawDt: number): CombatEvent[] {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    const events: CombatEvent[] = [];

    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    if (this.recentEventTimer > 0) {
      this.recentEventTimer = Math.max(0, this.recentEventTimer - dt);
      if (this.recentEventTimer === 0) this.recentEventText = '';
    }

    if (this.phase === 'title') {
      this.updateTitleShowcase(dt);
      return events;
    }
    if (this.phase !== 'playing') return events;

    this.updateBlaster(this.leftBlaster, dt, events);
    this.updateBlaster(this.rightBlaster, dt, events);

    if (this.hitstopRemaining > 0) {
      this.hitstopRemaining = Math.max(0, this.hitstopRemaining - dt);
      return events;
    }

    this.elapsedSeconds += dt;
    this.playerInvulnTimer = Math.max(0, this.playerInvulnTimer - dt);
    this.empCooldown = Math.max(0, this.empCooldown - dt);

    if (this.breachPrepTimer > 0) {
      const prevCount = Math.ceil(this.breachPrepTimer);
      this.breachPrepTimer = Math.max(0, this.breachPrepTimer - dt);
      if (this.breachPrepTimer > 0) {
        const nextCount = Math.ceil(this.breachPrepTimer);
        if (
          nextCount !== prevCount ||
          this.recentEventText === '' ||
          this.recentEventText.startsWith('WAVE 1 INCOMING:')
        ) {
          if (
            this.recentEventText === '' ||
            this.recentEventText.startsWith('WAVE 1 INCOMING:')
          ) {
            this.setBanner(`WAVE 1 INCOMING: ${nextCount}...`, 1.05);
          }
        }
      } else {
        this.setBanner('WAVE 1 — ENGAGE!', 1.5);
      }
    }

    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
      }
    }

    const waveCfg = this.getCurrentWaveConfig();

    // Wave spawning
    if (this.spawnedThisWave < waveCfg.totalSpawns) {
      this.spawnCooldown -= dt;
      const activeCount = this.enemies.filter((e) => e.aiState !== 'ko').length;
      if (this.spawnCooldown <= 0 && activeCount < waveCfg.maxConcurrent) {
        this.spawnEnemy(events);
        this.spawnCooldown = waveCfg.spawnInterval;
      }
    }

    this.updateEnemies(dt, waveCfg, events);
    this.updateProjectiles(dt, events);

    // Check wave completion / victory
    if (
      this.phase === 'playing' &&
      this.spawnedThisWave >= waveCfg.totalSpawns &&
      this.enemies.length === 0
    ) {
      if (this.wave >= MAX_WAVES) {
        this.triggerVictory(events);
      } else {
        if (this.waveClearDelay === 0) {
          this.waveClearDelay = 1.6;
          this.setBanner(`WAVE ${this.wave} CLEARED`, 1.5);
          events.push({kind: 'waveClear', label: `WAVE ${this.wave}`});
        } else {
          this.waveClearDelay -= dt;
          if (this.waveClearDelay <= 0) {
            this.waveClearDelay = 0;
            this.wave += 1;
            this.spawnedThisWave = 0;
            this.spawnCooldown = 0.4;
            this.setBanner(`WAVE ${this.wave} — INCOMING BREACH`, 2.0);
            events.push({kind: 'waveStart', label: `WAVE ${this.wave}`});
            this.spawnEnemy(events);
          }
        }
      }
    }

    return events;
  }

  private updateTitleShowcase(dt: number): void {
    for (const enemy of this.enemies) {
      enemy.orbitAngle += dt * 0.52 * enemy.orbitDir;
      enemy.weavePhase += dt * 2.8;
      enemy.position.x =
        this.arenaCenter.x +
        Math.sin(enemy.orbitAngle) * enemy.orbitRadius * 0.65 +
        Math.sin(enemy.weavePhase) * 0.22;
      enemy.position.z =
        this.arenaCenter.z - 3.4 - Math.cos(enemy.orbitAngle) * 0.5;
      enemy.position.y =
        enemy.targetHeight + Math.sin(enemy.weavePhase * 1.3) * 0.16;
      enemy.bankRoll = Math.cos(enemy.weavePhase) * 0.28;
    }
  }

  private updateBlaster(
    blaster: BlasterState,
    dt: number,
    events: CombatEvent[]
  ): void {
    blaster.fireCooldown = Math.max(0, blaster.fireCooldown - dt);
    blaster.recoil = Math.max(0, blaster.recoil - dt * 6.8);
    blaster.heat = Math.max(0, blaster.heat - dt * 0.45);
    if (blaster.charging && !blaster.reloading && blaster.ammo > 0) {
      blaster.chargeProgress = Math.min(
        1,
        blaster.chargeProgress + dt / CHARGE_DURATION_SEC
      );
      blaster.heat = Math.max(blaster.heat, blaster.chargeProgress * 0.65);
    } else {
      blaster.chargeProgress = 0;
    }
    if (blaster.reloading) {
      blaster.reloadTimer -= dt;
      if (blaster.reloadTimer <= 0) {
        blaster.reloading = false;
        blaster.reloadTimer = 0;
        blaster.ammo = blaster.maxAmmo;
        events.push({kind: 'reloadDone', hand: blaster.hand});
      }
    }
  }

  private getCurrentWaveConfig(): WaveConfig {
    return WAVE_CONFIGS[Math.min(this.wave - 1, WAVE_CONFIGS.length - 1)];
  }

  private pickArchetype(cfg: WaveConfig): EnemyArchetype {
    return this.rng() < cfg.weights.swarmer ? 'swarmer' : 'turret';
  }

  private spawnEnemy(events?: CombatEvent[]): void {
    const cfg = this.getCurrentWaveConfig();
    const archetype = this.pickArchetype(cfg);
    const portalIndex = this.spawnedThisWave % this.portalAnchors.length;
    const anchor = this.portalAnchors[portalIndex] ?? DEFAULT_PORTAL_ANCHORS[0];
    const enemy = this.buildEnemy(archetype, portalIndex, anchor.position);
    this.enemies.push(enemy);
    this.spawnedThisWave += 1;
    events?.push({
      kind: 'portalOpen',
      position: cloneVec(anchor.position),
      archetype,
    });
  }

  private buildEnemy(
    archetype: EnemyArchetype,
    portalIndex: number,
    spawnPos: Vec3
  ): EnemyState {
    const isTurret = archetype === 'turret';
    const maxHp = isTurret ? 4 : 2;
    const maxArmorHp = isTurret ? 2 : 0;
    const radius = isTurret ? 0.44 : 0.34;
    const dx = spawnPos.x - this.arenaCenter.x;
    const dz = spawnPos.z - this.arenaCenter.z;
    const orbitAngle = Math.atan2(dx, -dz) + (this.rng() - 0.5) * 0.25;
    const rawDist = Math.sqrt(dx * dx + dz * dz);
    const orbitRadius = isTurret
      ? Math.min(3.8, Math.max(2.6, rawDist * 0.85))
      : Math.min(3.3, Math.max(2.1, rawDist * 0.72));
    const baseEyeY = this.arenaCenter.y;
    const rawHeight = isTurret
      ? baseEyeY + 0.02 + (this.rng() - 0.5) * 0.28
      : baseEyeY - 0.1 + (this.rng() - 0.5) * 0.36;

    return {
      id: this.nextId++,
      archetype,
      position: cloneVec(spawnPos),
      velocity: {x: 0, y: 0, z: 0},
      hp: maxHp,
      maxHp,
      armorHp: maxArmorHp,
      maxArmorHp,
      radius,
      aiState: 'breaching',
      stateTimer: 0.65,
      windupDuration: isTurret ? 0.95 : 0.52,
      orbitAngle,
      orbitDir: portalIndex % 2 === 0 ? 1 : -1,
      orbitRadius,
      weavePhase: this.rng() * Math.PI * 2,
      bankRoll: 0,
      targetHeight: Math.max(1.08, Math.min(2.3, rawHeight)),
      telegraphTarget: cloneVec(this.playerPosition),
      hasAttackToken: false,
      hitFlashTimer: 0,
      stunTimer: 0,
      shieldActive: isTurret,
      portalIndex,
    };
  }

  private updateEnemies(
    dt: number,
    cfg: WaveConfig,
    events: CombatEvent[]
  ): void {
    let activeTokens = this.enemies.filter((e) => e.hasAttackToken).length;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      e.stunTimer = Math.max(0, e.stunTimer - dt);

      if (e.aiState === 'ko') {
        e.stateTimer -= dt;
        e.position.y -= dt * 1.4;
        e.position.x += e.velocity.x * dt;
        e.position.z += e.velocity.z * dt;
        if (e.stateTimer <= 0) {
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (e.stunTimer > 0) {
        if (e.aiState === 'windup') {
          e.hasAttackToken = false;
          activeTokens = Math.max(0, activeTokens - 1);
          e.aiState = 'recover';
          e.stateTimer = 0.85;
        }
        e.bankRoll = Math.sin(this.elapsedSeconds * 38 + e.id) * 0.32;
        continue;
      }

      if (e.aiState === 'breaching') {
        e.stateTimer -= dt;
        const targetX = this.arenaCenter.x + Math.sin(e.orbitAngle) * e.orbitRadius;
        const targetZ = this.arenaCenter.z - Math.cos(e.orbitAngle) * e.orbitRadius;
        e.position.x += (targetX - e.position.x) * Math.min(1, dt * 3.5);
        e.position.z += (targetZ - e.position.z) * Math.min(1, dt * 3.5);
        e.position.y += (e.targetHeight - e.position.y) * Math.min(1, dt * 3.5);
        if (e.stateTimer <= 0) {
          e.aiState = 'patrol';
          const waveDelay = cfg.wave === 1 ? 1.55 : 0.75;
          e.stateTimer = waveDelay + this.rng() * (cfg.wave === 1 ? 1.4 : 1.0);
        }
        continue;
      }

      if (e.aiState === 'patrol') {
        this.stepPatrolBehavior(e, dt, cfg.speedMultiplier);
        if (this.breachPrepTimer > 0) {
          // Hold enemy fire until the 3-second breach countdown finishes
          e.stateTimer = Math.max(e.stateTimer, 0.9 + this.rng() * 0.6);
          continue;
        }
        e.stateTimer -= dt;
        if (e.stateTimer <= 0 && activeTokens < cfg.maxAttackTokens) {
          e.hasAttackToken = true;
          activeTokens += 1;
          e.aiState = 'windup';
          const windupScale = cfg.wave === 1 ? 1.32 : 1.0;
          e.windupDuration = (e.archetype === 'turret' ? 0.95 : 0.56) * windupScale;
          e.stateTimer = e.windupDuration;
          e.telegraphTarget = {
            x: this.playerPosition.x,
            y: this.playerPosition.y - 0.04,
            z: this.playerPosition.z,
          };
          events.push({
            kind: 'enemyTelegraph',
            position: cloneVec(e.position),
            archetype: e.archetype,
          });
        }
        continue;
      }

      if (e.aiState === 'windup') {
        // Armored Turret locks onto player's head with a laser sight before firing slow plasma orb
        if (e.archetype === 'turret') {
          const trackAlpha = Math.min(1, dt * 4.5);
          e.telegraphTarget.x += (this.playerPosition.x - e.telegraphTarget.x) * trackAlpha;
          e.telegraphTarget.y += (this.playerPosition.y - 0.04 - e.telegraphTarget.y) * trackAlpha;
          e.telegraphTarget.z += (this.playerPosition.z - e.telegraphTarget.z) * trackAlpha;
          e.bankRoll *= 0.88;
        } else {
          // Swarmer weaves forward slightly while winding up
          this.stepPatrolBehavior(e, dt * 0.55, cfg.speedMultiplier);
          e.telegraphTarget = cloneVec(this.playerPosition);
        }

        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          this.executeEnemyAttack(e, cfg.speedMultiplier, events);
          e.hasAttackToken = false;
          activeTokens = Math.max(0, activeTokens - 1);
          e.aiState = 'recover';
          const recoverScale = cfg.wave === 1 ? 1.75 : 1.0;
          e.stateTimer = (e.archetype === 'turret' ? 1.45 : 1.05) * recoverScale;
        }
        continue;
      }

      if (e.aiState === 'recover') {
        this.stepPatrolBehavior(e, dt * 0.5, cfg.speedMultiplier);
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.aiState = 'patrol';
          const patrolBase = cfg.wave === 1 ? 1.65 : 0.9;
          e.stateTimer = patrolBase + this.rng() * (cfg.wave === 1 ? 1.35 : 1.1);
        }
      }
    }
  }

  private stepPatrolBehavior(
    e: EnemyState,
    dt: number,
    speedMultiplier: number
  ): void {
    const prevX = e.position.x;
    const prevZ = e.position.z;
    if (e.archetype === 'swarmer') {
      // Fast Zigzag Swarmer: full 360-degree orbit + tangential figure-8 weave + banking roll
      e.weavePhase += dt * 4.2 * speedMultiplier;
      e.orbitAngle += dt * 0.72 * e.orbitDir * speedMultiplier;
      if (e.orbitAngle > Math.PI) e.orbitAngle -= Math.PI * 2;
      else if (e.orbitAngle < -Math.PI) e.orbitAngle += Math.PI * 2;

      const zigzag = Math.sin(e.weavePhase) * 0.65;
      const radialBreath = Math.cos(e.weavePhase * 0.6) * 0.35;
      const effRadius = Math.max(1.9, e.orbitRadius + radialBreath);
      const tangentX = Math.cos(e.orbitAngle);
      const tangentZ = Math.sin(e.orbitAngle);
      const targetX =
        this.arenaCenter.x + Math.sin(e.orbitAngle) * effRadius + tangentX * zigzag;
      const targetZ =
        this.arenaCenter.z - Math.cos(e.orbitAngle) * effRadius + tangentZ * zigzag;
      const targetY =
        e.targetHeight + Math.sin(e.weavePhase * 1.4) * 0.26;

      e.position.x += (targetX - e.position.x) * Math.min(1, dt * 5.2);
      e.position.z += (targetZ - e.position.z) * Math.min(1, dt * 5.2);
      e.position.y += (targetY - e.position.y) * Math.min(1, dt * 4.8);

      const dx = (e.position.x - prevX) / Math.max(dt, 0.001);
      const dz = (e.position.z - prevZ) / Math.max(dt, 0.001);
      const tangentialVel = dx * tangentX + dz * tangentZ;
      const desiredBank = Math.max(-0.58, Math.min(0.58, -tangentialVel * 0.22));
      e.bankRoll += (desiredBank - e.bankRoll) * Math.min(1, dt * 10);
    } else {
      // Armored Turret: steady 360-degree hover & drift around arena center
      e.weavePhase += dt * 1.8;
      e.orbitAngle += dt * 0.26 * e.orbitDir * speedMultiplier;
      if (e.orbitAngle > Math.PI) e.orbitAngle -= Math.PI * 2;
      else if (e.orbitAngle < -Math.PI) e.orbitAngle += Math.PI * 2;

      const targetX = this.arenaCenter.x + Math.sin(e.orbitAngle) * e.orbitRadius;
      const targetZ = this.arenaCenter.z - Math.cos(e.orbitAngle) * e.orbitRadius;
      const targetY = e.targetHeight + Math.sin(e.weavePhase) * 0.12;
      e.position.x += (targetX - e.position.x) * Math.min(1, dt * 2.6);
      e.position.z += (targetZ - e.position.z) * Math.min(1, dt * 2.6);
      e.position.y += (targetY - e.position.y) * Math.min(1, dt * 3.0);

      const tangentX = Math.cos(e.orbitAngle);
      const tangentZ = Math.sin(e.orbitAngle);
      const dx = (e.position.x - prevX) / Math.max(dt, 0.001);
      const dz = (e.position.z - prevZ) / Math.max(dt, 0.001);
      const tangentialVel = dx * tangentX + dz * tangentZ;
      const desiredBank = Math.max(-0.22, Math.min(0.22, -tangentialVel * 0.12));
      e.bankRoll += (desiredBank - e.bankRoll) * Math.min(1, dt * 6);
    }
  }

  private executeEnemyAttack(
    e: EnemyState,
    speedMultiplier: number,
    events?: CombatEvent[]
  ): void {
    const aimTarget: Vec3 = cloneVec(e.telegraphTarget);
    const dir = normalize({
      x: aimTarget.x - e.position.x,
      y: aimTarget.y - e.position.y,
      z: aimTarget.z - e.position.z,
    });

    // Armored Turret fires slower, highly readable plasma orbs toward head pose; Swarmers fire moderate-speed orbs
    const boltSpeed =
      (e.archetype === 'turret' ? 3.5 : 4.7) * Math.min(1.18, speedMultiplier);

    const origin: Vec3 = {
      x: e.position.x + dir.x * 0.25,
      y: e.position.y + dir.y * 0.25,
      z: e.position.z + dir.z * 0.25,
    };

    const isCharged = e.archetype === 'turret';
    this.projectiles.push({
      id: this.nextId++,
      owner: 'enemy',
      deflected: false,
      charged: isCharged,
      armorPiercing: false,
      position: origin,
      velocity: {
        x: dir.x * boltSpeed,
        y: dir.y * boltSpeed,
        z: dir.z * boltSpeed,
      },
      radius: isCharged ? 0.14 : 0.11,
      damage: 1,
      lifeRemaining: 4.5,
      nearMissChecked: false,
      minPlayerDist: dist(origin, this.playerPosition),
      sourceEnemyId: e.id,
    });

    events?.push({
      kind: 'enemyFire',
      position: cloneVec(origin),
      charged: isCharged,
      archetype: e.archetype,
    });
  }

  private updateProjectiles(dt: number, events: CombatEvent[]): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const prevPos = {x: p.position.x, y: p.position.y, z: p.position.z};
      p.position.x += p.velocity.x * dt;
      p.position.y += p.velocity.y * dt;
      p.position.z += p.velocity.z * dt;
      p.lifeRemaining -= dt;

      if (p.lifeRemaining <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.owner === 'player') {
        let hitEnemy = false;
        for (const enemy of this.enemies) {
          if (enemy.aiState === 'ko') continue;
          const hitDist = enemy.radius + p.radius;
          if (
            segmentDistSq(prevPos, p.position, enemy.position) <=
            hitDist * hitDist
          ) {
            this.damageEnemy(enemy, p, events);
            hitEnemy = true;
            break;
          }
        }
        if (hitEnemy) {
          this.projectiles.splice(i, 1);
        }
      } else {
        // Enemy orb vs player head hitbox + 360-degree near-miss dodge detection
        const segDist = Math.sqrt(
          segmentDistSq(prevPos, p.position, this.playerPosition)
        );
        p.minPlayerDist = Math.min(p.minPlayerDist, segDist);

        if (segDist <= PLAYER_HIT_RADIUS + p.radius) {
          this.projectiles.splice(i, 1);
          this.applyPlayerHit(p.position, events);
          continue;
        }

        // Trigger near-miss dodge once orb passes closest approach and moves away from player in any 360 direction
        const movingAway =
          (p.position.x - this.playerPosition.x) * p.velocity.x +
            (p.position.y - this.playerPosition.y) * p.velocity.y +
            (p.position.z - this.playerPosition.z) * p.velocity.z >
          0;
        if (!p.nearMissChecked && movingAway && segDist > p.minPlayerDist + 0.08) {
          p.nearMissChecked = true;
          if (
            p.minPlayerDist > PLAYER_HIT_RADIUS + p.radius &&
            p.minPlayerDist <= DODGE_NEAR_MISS_RADIUS
          ) {
            this.registerDodge(p.position, events);
          }
        }
      }
    }
  }

  private damageEnemy(
    enemy: EnemyState,
    projectile: ProjectileState,
    events: CombatEvent[]
  ): void {
    this.strikes += 1;
    this.record.totalStrikes += 1;
    enemy.hitFlashTimer = 0.09;

    if (enemy.armorHp > 0) {
      if (projectile.armorPiercing) {
        // Charged plasma blasts and deflected orbs shatter armor immediately!
        enemy.armorHp = 0;
        enemy.shieldActive = false;
        enemy.hp -= projectile.damage;
        this.score += 150 * this.combo;
        this.setBanner('ARMOR SHATTERED', 1.1);
        events.push({
          kind: 'armorBreak',
          position: cloneVec(enemy.position),
          charged: projectile.charged,
        });
      } else {
        enemy.armorHp = Math.max(0, enemy.armorHp - 1);
        if (enemy.armorHp === 0) {
          enemy.shieldActive = false;
          enemy.hp -= 1;
          this.setBanner('ARMOR BROKEN', 0.9);
          events.push({
            kind: 'armorBreak',
            position: cloneVec(enemy.position),
          });
        } else {
          this.score += 25 * this.combo;
          events.push({
            kind: 'hit',
            position: cloneVec(projectile.position),
          });
          return;
        }
      }
    } else {
      enemy.hp -= projectile.damage;
    }

    if (enemy.hp <= 0) {
      enemy.aiState = 'ko';
      enemy.stateTimer = 0.08;
      enemy.hasAttackToken = false;
      enemy.velocity = {
        x: projectile.velocity.x * 0.14,
        y: 0.4,
        z: projectile.velocity.z * 0.14,
      };
      this.bumpCombo();
      const basePoints = enemy.archetype === 'turret' ? 280 : 150;
      const bonus = projectile.deflected ? 2 : projectile.charged ? 1.5 : 1;
      this.score += Math.round(basePoints * bonus * this.combo);
      this.hitstopRemaining = projectile.deflected || projectile.charged ? 0.05 : 0.03;
      this.trauma = Math.min(1, this.trauma + (projectile.charged ? 0.32 : 0.2));
      if (projectile.deflected) {
        this.setBanner(`DEFLECT KILL x${this.combo}`, 1.3);
      } else if (projectile.charged) {
        this.setBanner(`PLASMA SHATTER x${this.combo}`, 1.2);
      }
      events.push({
        kind: 'kill',
        position: cloneVec(enemy.position),
        velocity: cloneVec(projectile.velocity),
        archetype: enemy.archetype,
        charged: projectile.charged,
        label: enemy.archetype,
      });
    } else {
      this.score += 45 * this.combo;
      events.push({
        kind: 'hit',
        position: cloneVec(projectile.position),
        charged: projectile.charged,
      });
    }
  }

  registerDodge(pos: Vec3, events: CombatEvent[]): void {
    this.dodges += 1;
    this.record.totalDodges += 1;
    this.bumpCombo();
    this.score += 100;
    this.setBanner('NEAR MISS / DODGE +100', 1.35);
    events.push({
      kind: 'dodge',
      position: cloneVec(pos),
      label: 'NEAR MISS / DODGE +100',
    });
  }

  private applyPlayerHit(pos: Vec3, events: CombatEvent[]): void {
    if (this.playerInvulnTimer > 0 || this.phase !== 'playing') return;
    this.shields = Math.max(0, this.shields - 1);
    this.combo = 1;
    this.comboTimer = 0;
    this.playerInvulnTimer = 0.65;
    this.hitstopRemaining = 0.045;
    this.trauma = Math.min(1, this.trauma + 0.55);
    this.setBanner('SHIELD HIT', 1.1);
    events.push({kind: 'playerHit', position: cloneVec(pos)});

    if (this.shields <= 0) {
      this.phase = 'gameover';
      this.record.bestScore = Math.max(this.record.bestScore, this.score);
      events.push({kind: 'gameover'});
    }
  }

  private triggerVictory(events: CombatEvent[]): void {
    this.phase = 'victory';
    this.record.victories += 1;
    this.record.bestScore = Math.max(this.record.bestScore, this.score);
    this.setBanner('ARENA SECURED — VICTORY', 3.0);
    events.push({kind: 'victory'});
  }

  private bumpCombo(): void {
    this.combo = Math.min(8, this.combo + 1);
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = COMBO_DECAY_SEC;
  }

  private setBanner(text: string, duration: number): void {
    this.recentEventText = text;
    this.recentEventTimer = duration;
  }

  getDeflectableBoltCount(): number {
    let count = 0;
    for (const p of this.projectiles) {
      if (
        p.owner === 'enemy' &&
        dist(p.position, this.playerPosition) <= DEFLECT_CATCH_RADIUS + 1.4
      ) {
        count += 1;
      }
    }
    return count;
  }

  getSnapshot(): CombatSnapshot {
    const waveCfg = this.getCurrentWaveConfig();
    const unspawned = Math.max(0, waveCfg.totalSpawns - this.spawnedThisWave);
    const living = this.enemies.filter((e) => e.aiState !== 'ko').length;
    const accuracy =
      this.shotsFired > 0
        ? Math.min(100, Math.round((this.strikes / this.shotsFired) * 100))
        : 0;

    return {
      phase: this.phase,
      wave: this.wave,
      maxWaves: MAX_WAVES,
      waveEnemiesRemaining: unspawned + living,
      score: Math.round(this.score),
      bestScore: Math.round(Math.max(this.record.bestScore, this.score)),
      victories: this.record.victories,
      shields: this.shields,
      maxShields: MAX_SHIELDS,
      strikes: this.strikes,
      deflects: this.deflects,
      dodges: this.dodges,
      shotsFired: this.shotsFired,
      accuracy,
      combo: this.combo,
      maxCombo: this.maxCombo,
      elapsedSeconds: Math.round(this.elapsedSeconds),
      leftBlaster: {...this.leftBlaster},
      rightBlaster: {...this.rightBlaster},
      wristShieldRaised: this.wristShieldRaised,
      empCooldown: Math.round(this.empCooldown * 10) / 10,
      empChargeProgress: this.empChargeProgress,
      deflectableBoltCount: this.getDeflectableBoltCount(),
      recentEventText: this.recentEventText,
    };
  }
}

/**
 * Projects 360-degree portals, active enemies, and incoming plasma orbs into
 * the player's horizontal heading frame for the wrist holographic radar.
 */
export function computeThreatRadarBlips(
  enemies: ReadonlyArray<EnemyState>,
  projectiles: ReadonlyArray<ProjectileState>,
  portalAnchors: ReadonlyArray<PortalAnchor>,
  playerPos: Vec3,
  headForward: Vec3,
  maxRange = 5.5
): ThreatRadarData {
  // Flatten forward onto XZ plane; fallback to -Z if looking straight up/down
  let fx = headForward.x;
  let fz = headForward.z;
  const fLen = Math.sqrt(fx * fx + fz * fz);
  if (fLen < 1e-4) {
    fx = 0;
    fz = -1;
  } else {
    fx /= fLen;
    fz /= fLen;
  }
  // Right vector in XZ = forward x (0, 1, 0) -> (-fz, fx)
  const rightX = -fz;
  const rightZ = fx;

  const projectXZ = (pos: Vec3): {rx: number; ry: number} => {
    const dx = pos.x - playerPos.x;
    const dz = pos.z - playerPos.z;
    const rawRx = (dx * rightX + dz * rightZ) / maxRange;
    const rawRy = (dx * fx + dz * fz) / maxRange;
    const mag = Math.sqrt(rawRx * rawRx + rawRy * rawRy);
    if (mag > 0.94) {
      return {rx: (rawRx / mag) * 0.94, ry: (rawRy / mag) * 0.94};
    }
    return {rx: rawRx, ry: rawRy};
  };

  const portals: ThreatRadarBlip[] = portalAnchors.map((a, idx) => {
    const {rx, ry} = projectXZ(a.position);
    return {id: idx, kind: 'portal', rx, ry, windup: false};
  });

  const enemyBlips: ThreatRadarBlip[] = [];
  for (const e of enemies) {
    if (e.aiState === 'ko') continue;
    const {rx, ry} = projectXZ(e.position);
    enemyBlips.push({
      id: e.id,
      kind: 'enemy',
      archetype: e.archetype,
      rx,
      ry,
      windup: e.aiState === 'windup' && e.stunTimer <= 0,
    });
  }

  const orbBlips: ThreatRadarBlip[] = [];
  for (const p of projectiles) {
    if (p.owner !== 'enemy') continue;
    const {rx, ry} = projectXZ(p.position);
    orbBlips.push({
      id: p.id,
      kind: 'orb',
      rx,
      ry,
      windup: true,
      charged: p.charged,
    });
  }

  return {portals, enemies: enemyBlips, orbs: orbBlips};
}

/**
 * Computes peripheral edge-arrow indicators whenever a locking-on enemy
 * (`windup`) or close incoming enemy orb is outside the player's front cone.
 */
export function computePeripheralThreatArrows(
  enemies: ReadonlyArray<EnemyState>,
  projectiles: ReadonlyArray<ProjectileState>,
  playerPos: Vec3,
  headForward: Vec3,
  headUp: Vec3 = {x: 0, y: 1, z: 0},
  fovDotThreshold = 0.62
): PeripheralThreatArrow[] {
  const fwd = normalize(headForward);
  const upNorm = normalize(headUp);
  // right = fwd x up
  const rightRaw = {
    x: fwd.y * upNorm.z - fwd.z * upNorm.y,
    y: fwd.z * upNorm.x - fwd.x * upNorm.z,
    z: fwd.x * upNorm.y - fwd.y * upNorm.x,
  };
  const right = normalize(rightRaw);
  // trueUp = right x fwd
  const trueUp = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };

  const arrows: PeripheralThreatArrow[] = [];

  const pushIfOffscreen = (
    id: number,
    pos: Vec3,
    kind: 'windup' | 'orb',
    urgent: boolean
  ) => {
    const dir = normalize({
      x: pos.x - playerPos.x,
      y: pos.y - playerPos.y,
      z: pos.z - playerPos.z,
    });
    const dotFwd = dir.x * fwd.x + dir.y * fwd.y + dir.z * fwd.z;
    if (dotFwd >= fovDotThreshold) return;

    const projX = dir.x * right.x + dir.y * right.y + dir.z * right.z;
    const projY = dir.x * trueUp.x + dir.y * trueUp.y + dir.z * trueUp.z;
    const len2d = Math.sqrt(projX * projX + projY * projY);
    const nx = len2d > 1e-4 ? projX / len2d : dotFwd < 0 ? 1 : 0;
    const ny = len2d > 1e-4 ? projY / len2d : 0;

    let side: PeripheralThreatArrow['side'];
    if (Math.abs(nx) >= Math.abs(ny)) {
      side = nx >= 0 ? 'right' : 'left';
    } else {
      side = ny >= 0 ? 'top' : 'bottom';
    }

    const angleRad = Math.atan2(-ny, nx);
    arrows.push({
      id,
      kind,
      side,
      angleRad,
      screenXNorm: nx,
      screenYNorm: ny,
      urgent,
    });
  };

  for (const e of enemies) {
    if (e.aiState === 'windup' && e.stunTimer <= 0) {
      pushIfOffscreen(e.id, e.position, 'windup', e.stateTimer < 0.55);
    }
  }

  for (const p of projectiles) {
    if (p.owner !== 'enemy') continue;
    const d = dist(p.position, playerPos);
    if (d <= 4.0) {
      pushIfOffscreen(p.id, p.position, 'orb', d <= 2.2);
    }
  }

  return arrows;
}
