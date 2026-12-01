import * as THREE from 'three';
import * as xb from 'xrblocks';
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import {EnemyArchetype, Vec3} from '../game/types';

export type XbPhysics = Parameters<xb.Script['initPhysics']>[0];
export type RapierModule = typeof RAPIER;

const MAX_DEBRIS = 30;
const DEBRIS_LIFETIME_SEC = 5.5;

interface DebrisPiece {
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  age: number;
}

export class PhysicsDebrisSystem {
  readonly group = new THREE.Group();
  private RAPIER?: RapierModule;
  private world?: RAPIER.World;
  private pieces: DebrisPiece[] = [];

  // Safety floor plane so shards still bounce cleanly even before room mesh arrives
  private safetyFloorBody?: RAPIER.RigidBody;
  private safetyFloorCollider?: RAPIER.Collider;

  // Kinematic wrist shield collider synced to the left wrist hex barrier
  private shieldBody?: RAPIER.RigidBody;
  private shieldCollider?: RAPIER.Collider;
  private shieldActive = false;
  private shieldCenter = new THREE.Vector3();
  private shieldNormal = new THREE.Vector3(0, 0, -1);

  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.MeshStandardMaterial[] = [];

  constructor() {
    this.sharedGeos = [
      new THREE.BoxGeometry(0.14, 0.06, 0.16),
      new THREE.TetrahedronGeometry(0.095, 0),
      new THREE.BoxGeometry(0.18, 0.05, 0.08),
    ];
    this.sharedMats = [
      new THREE.MeshStandardMaterial({color: 0x161d2b, roughness: 0.44, metalness: 0.78}),
      new THREE.MeshStandardMaterial({color: 0x261722, roughness: 0.4, metalness: 0.74}),
      new THREE.MeshStandardMaterial({
        color: 0xffa834,
        emissive: 0xe65c00,
        emissiveIntensity: 1.05,
        roughness: 0.25,
      }),
    ];
  }

  initPhysics(
    RAPIERModule: NonNullable<XbPhysics['RAPIER']>,
    blendedWorld: NonNullable<XbPhysics['blendedWorld']>
  ): void {
    const rapier = RAPIERModule as unknown as RapierModule;
    const world = blendedWorld as unknown as RAPIER.World;
    this.RAPIER = rapier;
    this.world = world;

    // Backup floor plane slightly below y=0 (sensed room floor/tables sit above or at y=0)
    const floorDesc = rapier.RigidBodyDesc.fixed().setTranslation(0, -0.04, 0);
    this.safetyFloorBody = world.createRigidBody(floorDesc);
    const floorCol = rapier.ColliderDesc.cuboid(14, 0.04, 14)
      .setRestitution(0.42)
      .setFriction(0.7);
    this.safetyFloorCollider = world.createCollider(
      floorCol,
      this.safetyFloorBody
    );

    // Kinematic wrist shield rigid body
    const shieldDesc = rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(
      0,
      -20,
      0
    );
    this.shieldBody = world.createRigidBody(shieldDesc);
    const shieldCol = rapier.ColliderDesc.cuboid(0.28, 0.24, 0.04)
      .setRestitution(0.95)
      .setSensor(true);
    this.shieldCollider = world.createCollider(
      shieldCol,
      this.shieldBody
    );
  }

  syncWristShield(
    raised: boolean,
    worldPosition: THREE.Vector3,
    worldQuaternion: THREE.Quaternion
  ): void {
    this.shieldActive = raised;
    this.shieldCenter.copy(worldPosition);
    this.shieldNormal.set(0, 0, -1).applyQuaternion(worldQuaternion).normalize();

    if (!this.shieldBody) return;
    if (raised) {
      this.shieldBody.setNextKinematicTranslation(worldPosition);
      this.shieldBody.setNextKinematicRotation(worldQuaternion);
    } else {
      this.shieldBody.setNextKinematicTranslation({x: 0, y: -25, z: 0});
    }
  }

  /**
   * Checks whether an incoming orb intersects the physical wrist hex shield plane/radius.
   */
  intersectsRaisedShield(orbPos: Vec3, orbRadius: number): boolean {
    if (!this.shieldActive) return false;
    const dx = orbPos.x - this.shieldCenter.x;
    const dy = orbPos.y - this.shieldCenter.y;
    const dz = orbPos.z - this.shieldCenter.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const reach = 0.44 + orbRadius;
    return distSq <= reach * reach;
  }

  spawnDroneDebris(
    origin: Vec3,
    archetype: EnemyArchetype,
    impactVel?: Vec3
  ): void {
    if (!this.RAPIER || !this.world) return;

    const pieceCount = 5;
    const impulseBaseX = impactVel ? impactVel.x * 0.16 : 0;
    const impulseBaseZ = impactVel ? impactVel.z * 0.16 : 0;

    for (let i = 0; i < pieceCount; i++) {
      if (this.pieces.length >= MAX_DEBRIS) {
        const oldest = this.pieces.shift();
        if (oldest) this.removePiece(oldest);
      }

      const geo = this.sharedGeos[i % this.sharedGeos.length];
      const mat =
        i === 4
          ? this.sharedMats[2]
          : archetype === 'turret'
            ? this.sharedMats[0]
            : this.sharedMats[1];
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;

      const angle = (i / pieceCount) * Math.PI * 2 + Math.random() * 0.5;
      const offsetX = Math.cos(angle) * 0.14;
      const offsetY = (Math.random() - 0.2) * 0.15;
      const offsetZ = Math.sin(angle) * 0.14;

      const px = origin.x + offsetX;
      const py = Math.max(0.18, origin.y + offsetY);
      const pz = origin.z + offsetZ;

      const bodyDesc = this.RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(px, py, pz)
        .setLinvel(
          Math.cos(angle) * (2.0 + Math.random() * 2.2) + impulseBaseX,
          1.8 + Math.random() * 2.4,
          Math.sin(angle) * (2.0 + Math.random() * 2.2) + impulseBaseZ
        )
        .setAngvel({
          x: (Math.random() - 0.5) * 14,
          y: (Math.random() - 0.5) * 14,
          z: (Math.random() - 0.5) * 14,
        });

      const body = this.world.createRigidBody(bodyDesc);
      const colliderDesc = this.RAPIER.ColliderDesc.cuboid(0.07, 0.04, 0.08)
        .setRestitution(0.55)
        .setFriction(0.65)
        .setDensity(1.4);
      const collider = this.world.createCollider(colliderDesc, body);

      mesh.position.set(px, py, pz);
      this.group.add(mesh);
      this.pieces.push({mesh, body, collider, age: 0});
    }
  }

  update(dt: number): void {
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const piece = this.pieces[i];
      piece.age += dt;
      if (piece.age >= DEBRIS_LIFETIME_SEC) {
        this.pieces.splice(i, 1);
        this.removePiece(piece);
        continue;
      }

      const t = piece.body.translation();
      const r = piece.body.rotation();
      piece.mesh.position.set(t.x, t.y, t.z);
      piece.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      if (piece.age > DEBRIS_LIFETIME_SEC - 0.8) {
        const fade = Math.max(0.01, (DEBRIS_LIFETIME_SEC - piece.age) / 0.8);
        piece.mesh.scale.setScalar(fade);
      }
    }
  }

  private removePiece(piece: DebrisPiece): void {
    piece.mesh.removeFromParent();
    if (this.world) {
      try {
        this.world.removeCollider(piece.collider, false);
        this.world.removeRigidBody(piece.body);
      } catch {
        // Ignore if world already disposed
      }
    }
  }

  clearAll(): void {
    while (this.pieces.length > 0) {
      const p = this.pieces.pop();
      if (p) this.removePiece(p);
    }
  }

  dispose(): void {
    this.clearAll();
    if (this.world) {
      try {
        if (this.safetyFloorCollider) this.world.removeCollider(this.safetyFloorCollider, false);
        if (this.safetyFloorBody) this.world.removeRigidBody(this.safetyFloorBody);
        if (this.shieldCollider) this.world.removeCollider(this.shieldCollider, false);
        if (this.shieldBody) this.world.removeRigidBody(this.shieldBody);
      } catch {
        // Ignore if world already freed
      }
    }
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
  }
}
