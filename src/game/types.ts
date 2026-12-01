export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type EnemyArchetype = 'swarmer' | 'turret';

export type EnemyAiState = 'breaching' | 'patrol' | 'windup' | 'recover' | 'ko';

export type BlasterHand = 'left' | 'right';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PortalAnchor {
  position: Vec3;
  normal: Vec3;
  wallAnchored: boolean;
}

export interface EnemyState {
  id: number;
  archetype: EnemyArchetype;
  position: Vec3;
  velocity: Vec3;
  hp: number;
  maxHp: number;
  armorHp: number;
  maxArmorHp: number;
  radius: number;
  aiState: EnemyAiState;
  stateTimer: number;
  windupDuration: number;
  orbitAngle: number;
  orbitDir: number;
  orbitRadius: number;
  weavePhase: number;
  bankRoll: number;
  targetHeight: number;
  telegraphTarget: Vec3;
  hasAttackToken: boolean;
  hitFlashTimer: number;
  stunTimer: number;
  shieldActive: boolean;
  portalIndex: number;
}

export interface ProjectileState {
  id: number;
  owner: 'player' | 'enemy';
  deflected: boolean;
  charged: boolean;
  armorPiercing: boolean;
  position: Vec3;
  velocity: Vec3;
  radius: number;
  damage: number;
  lifeRemaining: number;
  nearMissChecked: boolean;
  minPlayerDist: number;
  sourceEnemyId?: number;
}

export interface BlasterState {
  hand: BlasterHand;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadTimer: number;
  fireCooldown: number;
  recoil: number;
  charging: boolean;
  chargeProgress: number;
  heat: number;
}

export interface PersistentArenaRecord {
  victories: number;
  bestScore: number;
  totalStrikes: number;
  totalDodges: number;
}

export interface CombatSnapshot {
  phase: GamePhase;
  wave: number;
  maxWaves: number;
  waveEnemiesRemaining: number;
  score: number;
  bestScore: number;
  victories: number;
  shields: number;
  maxShields: number;
  strikes: number;
  deflects: number;
  dodges: number;
  shotsFired: number;
  accuracy: number;
  combo: number;
  maxCombo: number;
  elapsedSeconds: number;
  leftBlaster: BlasterState;
  rightBlaster: BlasterState;
  wristShieldRaised: boolean;
  empCooldown: number;
  empChargeProgress: number;
  deflectableBoltCount: number;
  recentEventText: string;
}

export type CombatEventKind =
  | 'fire'
  | 'chargedFire'
  | 'hit'
  | 'armorBreak'
  | 'kill'
  | 'deflect'
  | 'dodge'
  | 'emp'
  | 'reloadStart'
  | 'reloadDone'
  | 'playerHit'
  | 'portalOpen'
  | 'enemyTelegraph'
  | 'enemyFire'
  | 'waveStart'
  | 'waveClear'
  | 'victory'
  | 'gameover';

export interface CombatEvent {
  kind: CombatEventKind;
  position?: Vec3;
  velocity?: Vec3;
  hand?: BlasterHand;
  archetype?: EnemyArchetype;
  charged?: boolean;
  label?: string;
}

export interface ThreatRadarBlip {
  id: number;
  kind: 'portal' | 'enemy' | 'orb';
  archetype?: EnemyArchetype;
  rx: number; // -1 (left) to +1 (right) in player heading space
  ry: number; // -1 (behind) to +1 (front) in player heading space
  windup: boolean;
  charged?: boolean;
}

export interface ThreatRadarData {
  portals: ThreatRadarBlip[];
  enemies: ThreatRadarBlip[];
  orbs: ThreatRadarBlip[];
}

export interface PeripheralThreatArrow {
  id: number;
  kind: 'windup' | 'orb';
  side: 'left' | 'right' | 'top' | 'bottom';
  angleRad: number;
  screenXNorm: number; // -1..1
  screenYNorm: number; // -1..1
  urgent: boolean;
}

export interface WaveConfig {
  wave: number;
  totalSpawns: number;
  maxConcurrent: number;
  maxAttackTokens: number;
  spawnInterval: number;
  speedMultiplier: number;
  weights: Record<EnemyArchetype, number>;
}

export const GAME_COPY = {
  title: 'SHOOTX',
  tagline: 'Your room is the battlefield. Watch all 360 degrees.',
  hook: 'Eight dimensional breach portals tear open all around your space—front, flanks, and behind. Pinch-fire 25-joint holographic gauntlets or dual blasters, track surround threats on your 3D wrist radar, turn your left palm forward to deflect incoming orbs, and push both palms for a 360° EMP shockwave.',
  features: [
    {
      title: '360° Room Portals',
      desc: 'Eight swirling breach rifts anchor onto surrounding walls with positional 3D audio and weaving Swarmers & Turrets.',
    },
    {
      title: '25-Joint Hand Gauntlets',
      desc: 'Automatic bare-hand skeleton & index laser sight on launch; pinch-fire pulse bolts or hold to pierce heavy armor.',
    },
    {
      title: 'Palm Shield & EMP Blast',
      desc: 'Turn your left palm forward to reflect orbs, or bring both hands together and push forward for a 360° EMP shockwave.',
    },
    {
      title: '3D Threat Radar & Dodge',
      desc: 'Live 360° holographic wrist radar, peripheral lock-on arrows, and physical near-miss dodge detection.',
    },
  ],
  cta: 'Enter Arena',
} as const;
