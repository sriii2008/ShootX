import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLASTER_CAPACITY,
  build360PortalAnchors,
  calibrateEyeLevelHeight,
  CHARGE_DURATION_SEC,
  CombatEngine,
  computePeripheralThreatArrows,
  computeThreatRadarBlips,
  DEFAULT_PORTAL_ANCHORS,
  MAX_SHIELDS,
  MAX_WAVES,
  RELOAD_DURATION_SEC,
} from './combatEngine';

function advance(engine: CombatEngine, totalSeconds: number, dt = 0.025): void {
  const steps = Math.ceil(totalSeconds / dt);
  for (let i = 0; i < steps; i++) {
    engine.step(dt);
  }
}

test('SHOOTX starts in title phase with showcase drones and transitions to playing', () => {
  const engine = new CombatEngine();
  assert.equal(engine.phase, 'title');
  assert.equal(engine.enemies.length, 3);

  const events = engine.startRun();
  assert.equal(engine.phase, 'playing');
  assert.equal(engine.wave, 1);
  assert.equal(engine.shields, MAX_SHIELDS);
  assert.equal(events[0]?.kind, 'waveStart');
  assert.equal(engine.enemies.length, 1);
});

test('blaster fire decrements ammo, adds heat, and auto-reloads when empty', () => {
  const engine = new CombatEngine();
  engine.startRun();

  for (let i = 0; i < BLASTER_CAPACITY; i++) {
    const res = engine.fireBlaster(
      'right',
      {x: 0.2, y: 1.4, z: -0.3},
      {x: 0, y: 0, z: -1}
    );
    assert.equal(res.fired, true);
    assert.ok(engine.rightBlaster.heat > 0);
    advance(engine, 0.2);
  }

  assert.equal(engine.shotsFired, BLASTER_CAPACITY);
  assert.equal(engine.rightBlaster.reloading, true);
  assert.equal(engine.rightBlaster.ammo, 0);

  const blocked = engine.fireBlaster(
    'right',
    {x: 0.2, y: 1.4, z: -0.3},
    {x: 0, y: 0, z: -1}
  );
  assert.equal(blocked.fired, false);

  advance(engine, RELOAD_DURATION_SEC + 0.1);
  assert.equal(engine.rightBlaster.reloading, false);
  assert.equal(engine.rightBlaster.ammo, BLASTER_CAPACITY);
});

test('charging and releasing a plasma blast shatters armored turret plating immediately', () => {
  const engine = new CombatEngine(undefined, () => 0.9); // picks turret (4 hp, 2 armor)
  engine.startRun();
  const turret = engine.enemies[0];
  assert.equal(turret.archetype, 'turret');
  assert.equal(turret.armorHp, 2);
  assert.equal(turret.shieldActive, true);
  turret.aiState = 'windup';
  turret.stateTimer = 5.0;
  turret.position = {x: 0, y: 1.5, z: -2.2};

  // Hold trigger to charge
  assert.equal(engine.startCharge('right'), true);
  advance(engine, CHARGE_DURATION_SEC + 0.05);
  assert.equal(engine.rightBlaster.chargeProgress, 1);

  const rel = engine.releaseCharge(
    'right',
    {x: 0, y: 1.5, z: -0.2},
    {x: 0, y: 0, z: -1}
  );
  assert.equal(rel.fired, true);
  assert.equal(rel.charged, true);
  assert.equal(rel.events[0]?.kind, 'chargedFire');

  advance(engine, 0.15);
  assert.equal(turret.armorHp, 0);
  assert.equal(turret.shieldActive, false);
  assert.equal(turret.hp, 1); // 4 - 3 charged blast damage

  // Follow-up pulse destroys turret
  engine.fireBlaster('left', {x: 0, y: 1.5, z: -0.2}, {x: 0, y: 0, z: -1});
  advance(engine, 0.15);
  assert.equal(turret.aiState, 'ko');
  assert.ok(engine.score > 0);
});

test('wrist shield deflects incoming plasma orb back toward enemy and shatters armor', () => {
  const engine = new CombatEngine(undefined, () => 0.9);
  engine.startRun();
  const enemy = engine.enemies[0];
  enemy.aiState = 'windup';
  enemy.stateTimer = 5.0;
  enemy.position = {x: 0, y: 1.5, z: -3.0};
  enemy.armorHp = 2;
  enemy.hp = 3;

  engine.projectiles.push({
    id: 999,
    owner: 'enemy',
    deflected: false,
    charged: true,
    armorPiercing: false,
    position: {x: 0, y: 1.5, z: -0.9},
    velocity: {x: 0, y: 0, z: 4.0},
    radius: 0.14,
    damage: 1,
    lifeRemaining: 3.0,
    nearMissChecked: false,
    minPlayerDist: 0.9,
    sourceEnemyId: enemy.id,
  });

  engine.setWristShieldRaised(true);
  assert.equal(engine.getDeflectableBoltCount(), 1);
  const res = engine.deflectProjectileById(
    999,
    {x: 0, y: 1.5, z: 0},
    {x: 0, y: 0, z: -1}
  );
  assert.equal(res.deflected, true);
  assert.equal(engine.deflects, 1);
  assert.equal(engine.projectiles[0].owner, 'player');
  assert.equal(engine.projectiles[0].deflected, true);

  advance(engine, 0.28);
  assert.equal(enemy.armorHp, 0);
  assert.equal(enemy.aiState, 'ko');
});

test('ducking or leaning out of an orb path triggers NEAR MISS / DODGE +100 and standing still reaches gameover', () => {
  const engine = new CombatEngine();
  engine.startRun();
  engine.enemies = [];

  engine.projectiles.push({
    id: 500,
    owner: 'enemy',
    deflected: false,
    charged: true,
    armorPiercing: false,
    position: {x: 0.58, y: 1.5, z: -0.3},
    velocity: {x: 0, y: 0, z: 5.0},
    radius: 0.14,
    damage: 1,
    lifeRemaining: 3.0,
    nearMissChecked: false,
    minPlayerDist: 0.65,
  });

  advance(engine, 0.25);
  assert.equal(engine.dodges, 1);
  assert.equal(engine.score, 100);
  assert.equal(engine.recentEventText, 'NEAR MISS / DODGE +100');
  assert.equal(engine.shields, MAX_SHIELDS);

  for (let hit = 0; hit < MAX_SHIELDS; hit++) {
    engine.playerInvulnTimer = 0;
    engine.hitstopRemaining = 0;
    engine.projectiles.push({
      id: 600 + hit,
      owner: 'enemy',
      deflected: false,
      charged: false,
      armorPiercing: false,
      position: {x: 0, y: 1.5, z: -0.05},
      velocity: {x: 0, y: 0, z: 5.0},
      radius: 0.11,
      damage: 1,
      lifeRemaining: 2.0,
      nearMissChecked: false,
      minPlayerDist: 0.05,
    });
    engine.step(0.02);
  }
  assert.equal(engine.shields, 0);
  assert.equal(engine.phase, 'gameover');
});

test('clearing wave 3 reaches victory and increments persistent victories counter', () => {
  const engine = new CombatEngine({victories: 2, bestScore: 500});
  engine.startRun();
  engine.wave = MAX_WAVES;
  (engine as unknown as {spawnedThisWave: number}).spawnedThisWave = 12;
  engine.enemies = [];
  engine.score = 4200;

  const events = engine.step(0.016);
  assert.equal(engine.phase, 'victory');
  assert.equal(events.some((e) => e.kind === 'victory'), true);
  assert.equal(engine.record.victories, 3);
  assert.equal(engine.record.bestScore, 4200);
});

test('room-sensed portal anchors update spawn coordinates dynamically', () => {
  const engine = new CombatEngine();
  engine.setPortalAnchors([
    {position: {x: -1.8, y: 1.6, z: -2.9}, normal: {x: 0.5, y: 0, z: 0.86}, wallAnchored: true},
  ]);
  engine.startRun();
  assert.equal(engine.portalAnchors[0].wallAnchored, true);
  assert.equal(engine.enemies[0].position.x, -1.8);
  assert.equal(engine.enemies[0].position.z, -2.9);
});

test('two-handed EMP shockwave vaporizes nearby enemy orbs, stuns drones, strips turret armor, and enforces cooldown', () => {
  const engine = new CombatEngine(undefined, () => 0.9); // turret
  engine.startRun();
  const turret = engine.enemies[0];
  turret.aiState = 'windup';
  turret.hasAttackToken = true;
  turret.stateTimer = 0.5;
  turret.position = {x: 0, y: 1.5, z: -2.8};
  const startArmor = turret.armorHp;

  engine.projectiles.push(
    {
      id: 700,
      owner: 'enemy',
      deflected: false,
      charged: true,
      armorPiercing: false,
      position: {x: 0, y: 1.5, z: -1.2},
      velocity: {x: 0, y: 0, z: 4.0},
      radius: 0.14,
      damage: 1,
      lifeRemaining: 3.0,
      nearMissChecked: false,
      minPlayerDist: 1.2,
    },
    {
      id: 701,
      owner: 'player',
      deflected: false,
      charged: false,
      armorPiercing: false,
      position: {x: 0.2, y: 1.5, z: -1.0},
      velocity: {x: 0, y: 0, z: -20.0},
      radius: 0.085,
      damage: 1,
      lifeRemaining: 1.5,
      nearMissChecked: true,
      minPlayerDist: 99,
    }
  );

  const res = engine.triggerEmpShockwave({x: 0, y: 1.4, z: -0.4});
  assert.equal(res.triggered, true);
  assert.equal(res.vaporizedProjectiles, 1);
  assert.equal(res.stunnedEnemies, 1);
  assert.equal(res.events[0]?.kind, 'emp');
  // Enemy projectile vaporized while player bolt stays intact
  assert.equal(engine.projectiles.length, 1);
  assert.equal(engine.projectiles[0].owner, 'player');
  // Turret is stunned, windup cancelled, armor stripped by 1
  assert.ok(turret.stunTimer > 2.0);
  assert.equal(turret.aiState, 'recover');
  assert.equal(turret.hasAttackToken, false);
  assert.equal(turret.armorHp, startArmor - 1);

  // Cooldown prevents immediate re-trigger
  const blocked = engine.triggerEmpShockwave({x: 0, y: 1.4, z: -0.4});
  assert.equal(blocked.triggered, false);

  // Advance slightly: stunned enemy stays paused at its position
  const posBefore = {...turret.position};
  advance(engine, 0.2);
  assert.equal(turret.position.x, posBefore.x);
  assert.equal(turret.position.z, posBefore.z);
});

test('accuracy returns 0 when no shots have been fired and calculates percentage after firing', () => {
  const engine = new CombatEngine(undefined, () => 0.9);
  engine.startRun();
  assert.equal(engine.shotsFired, 0);
  assert.equal(engine.getSnapshot().accuracy, 0);

  engine.enemies[0].aiState = 'windup';
  engine.enemies[0].stateTimer = 5.0;
  engine.enemies[0].position = {x: 0, y: 1.5, z: -2.0};
  engine.fireBlaster('right', {x: 0, y: 1.5, z: 0}, {x: 0, y: 0, z: -1});
  advance(engine, 0.15);
  assert.equal(engine.shotsFired, 1);
  assert.equal(engine.strikes, 1);
  assert.equal(engine.getSnapshot().accuracy, 100);

  // Miss a second shot
  engine.fireBlaster('left', {x: 0, y: 1.5, z: 0}, {x: 1, y: 0, z: 0});
  advance(engine, 0.15);
  assert.equal(engine.shotsFired, 2);
  assert.equal(engine.strikes, 1);
  assert.equal(engine.getSnapshot().accuracy, 50);
});

test('wave 1 runs a 3-second WAVE 1 INCOMING countdown and holds enemy fire until countdown finishes', () => {
  const engine = new CombatEngine(undefined, () => 0.1);
  engine.startRun();
  assert.equal(engine.recentEventText, 'WAVE 1 INCOMING: 3...');

  // Advance 1.2s -> 2...
  advance(engine, 1.2);
  assert.equal(engine.recentEventText, 'WAVE 1 INCOMING: 2...');
  assert.equal(engine.projectiles.length, 0);

  // Advance to 2.2s -> 1...
  advance(engine, 1.0);
  assert.equal(engine.recentEventText, 'WAVE 1 INCOMING: 1...');
  assert.equal(engine.projectiles.length, 0);

  // Finish countdown at 3.05s -> WAVE 1 — ENGAGE!
  advance(engine, 0.9);
  assert.equal(engine.recentEventText, 'WAVE 1 — ENGAGE!');

  // Advance 2.5s past countdown so Wave 1 enemy winds up and fires a mid-flight orb
  advance(engine, 2.5);
  const enemyOrbs = engine.projectiles.filter((p) => p.owner === 'enemy');
  assert.ok(enemyOrbs.length >= 1, 'Enemy should fire after countdown + wave 1 delay');
});

test('360-degree portals surround the arena and calibrateArenaCenter adapts to head height', () => {
  assert.equal(DEFAULT_PORTAL_ANCHORS.length, 8);
  const hasFront = DEFAULT_PORTAL_ANCHORS.some((a) => a.position.z < -2.0);
  const hasBack = DEFAULT_PORTAL_ANCHORS.some((a) => a.position.z > 2.0);
  const hasLeft = DEFAULT_PORTAL_ANCHORS.some((a) => a.position.x < -2.0);
  const hasRight = DEFAULT_PORTAL_ANCHORS.some((a) => a.position.x > 2.0);
  assert.ok(hasFront && hasBack && hasLeft && hasRight);

  assert.equal(calibrateEyeLevelHeight(Number.NaN), 1.5);
  assert.equal(calibrateEyeLevelHeight(0.4), 1.15);
  assert.equal(calibrateEyeLevelHeight(3.2), 2.25);
  assert.equal(calibrateEyeLevelHeight(1.78), 1.78);

  const engine = new CombatEngine();
  engine.calibrateArenaCenter({x: 0.2, y: 1.78, z: -0.1});
  assert.deepEqual(engine.arenaCenter, {x: 0.2, y: 1.78, z: -0.1});
  const shifted = build360PortalAnchors({x: 0.2, y: 1.78, z: -0.1}, 8);
  assert.equal(engine.portalAnchors.length, 8);
  assert.ok(Math.abs(engine.portalAnchors[0].position.x - shifted[0].position.x) < 1e-6);
  assert.ok(Math.abs(engine.portalAnchors[0].position.y - shifted[0].position.y) < 1e-6);
});

test('360-degree near-miss dodge detection works for rear-approaching orbs without false hits', () => {
  const engine = new CombatEngine();
  engine.startRun();
  engine.enemies = [];

  // Orb approaches from behind (+Z moving toward -Z), grazing past player's right shoulder
  engine.projectiles.push({
    id: 801,
    owner: 'enemy',
    deflected: false,
    charged: true,
    armorPiercing: false,
    position: {x: 0.56, y: 1.5, z: 0.35},
    velocity: {x: 0, y: 0, z: -5.0},
    radius: 0.14,
    damage: 1,
    lifeRemaining: 3.0,
    nearMissChecked: false,
    minPlayerDist: 0.66,
  });

  advance(engine, 0.25);
  assert.equal(engine.dodges, 1);
  assert.equal(engine.shields, MAX_SHIELDS);
  assert.equal(engine.recentEventText, 'NEAR MISS / DODGE +100');
});

test('computeThreatRadarBlips projects front, right, rear, and left enemies relative to rotated headForward', () => {
  const mkEnemy = (id: number, x: number, z: number, windup: boolean) => ({
    id,
    archetype: 'turret' as const,
    position: {x, y: 1.5, z},
    velocity: {x: 0, y: 0, z: 0},
    hp: 3,
    maxHp: 3,
    armorHp: 2,
    maxArmorHp: 2,
    radius: 0.4,
    aiState: windup ? ('windup' as const) : ('patrol' as const),
    stateTimer: 0.5,
    windupDuration: 0.9,
    orbitAngle: 0,
    orbitDir: 1 as const,
    orbitRadius: 3,
    weavePhase: 0,
    bankRoll: 0,
    targetHeight: 1.5,
    telegraphTarget: {x: 0, y: 1.5, z: 0},
    hasAttackToken: windup,
    hitFlashTimer: 0,
    stunTimer: 0,
    shieldActive: true,
    portalIndex: 0,
  });

  // Player faces +X (turned 90° clockwise from default -Z)
  const enemies = [
    mkEnemy(1, 3.0, 0, true),   // in front (+X)
    mkEnemy(2, 0, 3.0, false),  // to player's right (+Z when facing +X)
    mkEnemy(3, -3.0, 0, false), // behind (-X)
    mkEnemy(4, 0, -3.0, false), // to player's left (-Z)
  ];

  const radar = computeThreatRadarBlips(
    enemies,
    [],
    DEFAULT_PORTAL_ANCHORS,
    {x: 0, y: 1.5, z: 0},
    {x: 1, y: 0, z: 0}
  );
  assert.equal(radar.portals.length, 8);
  assert.equal(radar.enemies.length, 4);

  const byId = new Map(radar.enemies.map((b) => [b.id, b]));
  assert.ok(byId.get(1)!.ry > 0.4 && Math.abs(byId.get(1)!.rx) < 0.05);
  assert.equal(byId.get(1)!.windup, true);
  assert.ok(byId.get(2)!.rx > 0.4 && Math.abs(byId.get(2)!.ry) < 0.05);
  assert.ok(byId.get(3)!.ry < -0.4 && Math.abs(byId.get(3)!.rx) < 0.05);
  assert.ok(byId.get(4)!.rx < -0.4 && Math.abs(byId.get(4)!.ry) < 0.05);
});

test('computePeripheralThreatArrows flags off-screen windup enemies and close orbs while omitting forward targets', () => {
  const mkEnemy = (id: number, x: number, z: number, state: 'windup' | 'patrol') => ({
    id,
    archetype: 'turret' as const,
    position: {x, y: 1.5, z},
    velocity: {x: 0, y: 0, z: 0},
    hp: 3,
    maxHp: 3,
    armorHp: 2,
    maxArmorHp: 2,
    radius: 0.4,
    aiState: state,
    stateTimer: 0.4,
    windupDuration: 0.9,
    orbitAngle: 0,
    orbitDir: 1 as const,
    orbitRadius: 3,
    weavePhase: 0,
    bankRoll: 0,
    targetHeight: 1.5,
    telegraphTarget: {x: 0, y: 1.5, z: 0},
    hasAttackToken: state === 'windup',
    hitFlashTimer: 0,
    stunTimer: 0,
    shieldActive: true,
    portalIndex: 0,
  });

  const enemies = [
    mkEnemy(10, 0, -3.0, 'windup'), // directly in front -> omitted
    mkEnemy(11, 3.0, 0.2, 'windup'), // off-screen right -> included
    mkEnemy(12, -3.0, 0, 'patrol'), // not winding up -> omitted
  ];

  const projectiles = [
    {
      id: 20,
      owner: 'enemy' as const,
      deflected: false,
      charged: true,
      armorPiercing: false,
      position: {x: -2.0, y: 1.5, z: 1.8}, // behind-left within 4m -> included
      velocity: {x: 1, y: 0, z: -1},
      radius: 0.14,
      damage: 1,
      lifeRemaining: 2,
      nearMissChecked: false,
      minPlayerDist: 2.7,
    },
    {
      id: 21,
      owner: 'enemy' as const,
      deflected: false,
      charged: false,
      armorPiercing: false,
      position: {x: 0, y: 1.5, z: -2.0}, // directly ahead -> omitted
      velocity: {x: 0, y: 0, z: 2},
      radius: 0.11,
      damage: 1,
      lifeRemaining: 2,
      nearMissChecked: false,
      minPlayerDist: 2,
    },
  ];

  const arrows = computePeripheralThreatArrows(
    enemies,
    projectiles,
    {x: 0, y: 1.5, z: 0},
    {x: 0, y: 0, z: -1}
  );
  assert.equal(arrows.length, 2);
  const windupArrow = arrows.find((a) => a.id === 11);
  const orbArrow = arrows.find((a) => a.id === 20);
  assert.ok(windupArrow && windupArrow.kind === 'windup' && windupArrow.side === 'right');
  assert.ok(orbArrow && orbArrow.kind === 'orb' && orbArrow.side === 'left');
});

test('combat engine emits spatialized portalOpen, enemyTelegraph, and enemyFire events with world positions', () => {
  const engine = new CombatEngine(undefined, () => 0.9);
  const startEvents = engine.startRun();
  const portalEvent = startEvents.find((e) => e.kind === 'portalOpen');
  assert.ok(portalEvent?.position);

  // Skip countdown and watch telegraph -> fire events
  const seenKinds = new Set<string>();
  const collectedPositions: Array<{x: number; y: number; z: number}> = [];
  for (let i = 0; i < 320; i++) {
    const evs = engine.step(0.025);
    for (const ev of evs) {
      if (ev.kind === 'enemyTelegraph' || ev.kind === 'enemyFire') {
        seenKinds.add(ev.kind);
        if (ev.position) collectedPositions.push(ev.position);
      }
    }
  }
  assert.equal(seenKinds.has('enemyTelegraph'), true);
  assert.equal(seenKinds.has('enemyFire'), true);
  assert.ok(collectedPositions.length >= 2);
  for (const pos of collectedPositions) {
    assert.ok(Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z));
  }
});



