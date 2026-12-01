import * as THREE from 'three';

const MAX_PARTICLES = 240;
const MAX_SHOCKWAVES = 20;

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  gravity: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
}

interface ShockwaveSlot {
  active: boolean;
  life: number;
  maxLife: number;
  maxRadius: number;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
}

export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  readonly shockwaveGroup = new THREE.Group();
  private slots: ParticleSlot[] = [];
  private shockwaves: ShockwaveSlot[] = [];
  private shockwaveGeo: THREE.RingGeometry;
  private cursor = 0;
  private shockwaveCursor = 0;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();

  constructor() {
    const geo = new THREE.IcosahedronGeometry(0.019, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.slots.push({
        active: false,
        life: 0,
        maxLife: 0.4,
        gravity: 3.8,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        scale: 0,
      });
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.color.setHex(0x5ed6ff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.computeBoundingSphere();

    // Expanding shockwave ring pool
    this.shockwaveGeo = new THREE.RingGeometry(0.68, 1.0, 28);
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0x5ed6ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(this.shockwaveGeo, material);
      ring.visible = false;
      ring.renderOrder = 6;
      this.shockwaveGroup.add(ring);
      this.shockwaves.push({
        active: false,
        life: 0,
        maxLife: 0.35,
        maxRadius: 0.85,
        mesh: ring,
        material,
      });
    }
  }

  emitBurst(
    origin: {x: number; y: number; z: number},
    count: number,
    hexColor: number,
    speed = 3.6,
    scale = 1.0
  ): void {
    this.color.setHex(hexColor);
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      const slot = this.slots[idx];
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;

      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.24 + Math.random() * 0.28;
      slot.gravity = 3.8;
      slot.pos.set(origin.x, origin.y, origin.z);
      slot.vel.set(
        (Math.random() - 0.5) * speed * 2,
        (Math.random() - 0.32) * speed * 1.8,
        (Math.random() - 0.5) * speed * 2
      );
      slot.scale = scale * (0.7 + Math.random() * 0.65);
      this.mesh.setColorAt(idx, this.color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  emitDirectional(
    origin: {x: number; y: number; z: number},
    dir: {x: number; y: number; z: number},
    count: number,
    hexColor: number,
    speed = 1.6,
    scale = 0.55,
    maxLife = 0.28,
    gravity = 0.2
  ): void {
    this.color.setHex(hexColor);
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      const slot = this.slots[idx];
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;

      slot.active = true;
      slot.life = 0;
      slot.maxLife = maxLife * (0.75 + Math.random() * 0.5);
      slot.gravity = gravity;
      slot.pos.set(
        origin.x + (Math.random() - 0.5) * 0.06,
        origin.y + (Math.random() - 0.5) * 0.06,
        origin.z + (Math.random() - 0.5) * 0.06
      );
      slot.vel.set(
        dir.x * speed + (Math.random() - 0.5) * 0.45,
        dir.y * speed + (Math.random() - 0.5) * 0.45,
        dir.z * speed + (Math.random() - 0.5) * 0.45
      );
      slot.scale = scale * (0.75 + Math.random() * 0.45);
      this.mesh.setColorAt(idx, this.color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  emitShockwave(
    origin: {x: number; y: number; z: number},
    hexColor: number,
    maxRadius = 0.9,
    duration = 0.34,
    lookAtPos?: {x: number; y: number; z: number}
  ): void {
    const slot = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % MAX_SHOCKWAVES;

    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.maxRadius = maxRadius;
    slot.material.color.setHex(hexColor);
    slot.material.opacity = 0.92;
    slot.mesh.position.set(origin.x, origin.y, origin.z);
    if (lookAtPos) {
      slot.mesh.lookAt(lookAtPos.x, lookAtPos.y, lookAtPos.z);
    } else {
      slot.mesh.rotation.set(Math.random() * 0.4, Math.random() * 0.4, 0);
    }
    slot.mesh.scale.setScalar(0.08);
    slot.mesh.visible = true;
  }

  update(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const slot = this.slots[i];
      if (!slot.active) continue;
      anyChanged = true;
      slot.life += dt;
      if (slot.life >= slot.maxLife) {
        slot.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      slot.pos.addScaledVector(slot.vel, dt);
      slot.vel.y -= slot.gravity * dt;
      const t = 1 - slot.life / slot.maxLife;
      this.dummy.position.copy(slot.pos);
      this.dummy.rotation.set(slot.life * 6, slot.life * 4, 0);
      this.dummy.scale.setScalar(slot.scale * t);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (anyChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }

    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const p = sw.life / sw.maxLife;
      const eased = 1 - Math.pow(1 - p, 2.5);
      sw.mesh.scale.setScalar(Math.max(0.06, eased * sw.maxRadius));
      sw.material.opacity = (1 - p) * 0.85;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.shockwaveGeo.dispose();
    for (const sw of this.shockwaves) {
      sw.material.dispose();
    }
  }
}
