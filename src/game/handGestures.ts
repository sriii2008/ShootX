import {BlasterHand, Vec3} from './types';

function sub(a: Vec3, b: Vec3): Vec3 {
  return {x: a.x - b.x, y: a.y - b.y, z: a.z - b.z};
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function lengthSq(v: Vec3): number {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

function length(v: Vec3): number {
  return Math.sqrt(lengthSq(v));
}

function normalize(v: Vec3): Vec3 | null {
  const len = length(v);
  if (len < 1e-6) return null;
  return {x: v.x / len, y: v.y / len, z: v.z / len};
}

export function distanceVec3(a: Vec3, b: Vec3): number {
  return length(sub(a, b));
}

/**
 * Computes the outward palm normal from wrist, index MCP, and pinky MCP joints,
 * matching WebXR / XR Blocks hand winding conventions.
 */
export function computePalmNormal(
  wrist: Vec3,
  indexMcp: Vec3,
  pinkyMcp: Vec3,
  hand: BlasterHand
): Vec3 | null {
  const u = sub(indexMcp, wrist);
  const v = sub(pinkyMcp, wrist);
  const n = cross(u, v);
  if (hand === 'left') {
    n.x = -n.x;
    n.y = -n.y;
    n.z = -n.z;
  }
  return normalize(n);
}

/**
 * Returns [0..1] alignment score indicating how strongly a palm faces toward
 * the given forward direction (e.g., toward incoming threats / camera forward).
 */
export function computePalmFacingForwardScore(
  wrist: Vec3,
  indexMcp: Vec3,
  pinkyMcp: Vec3,
  hand: BlasterHand,
  forwardDir: Vec3
): number {
  const normal = computePalmNormal(wrist, indexMcp, pinkyMcp, hand);
  const fwd = normalize(forwardDir);
  if (!normal || !fwd) return 0;
  return Math.max(0, Math.min(1, dot(normal, fwd)));
}

/**
 * Returns [0..1] proximity score where 1.0 means thumb and index fingertips are touching.
 */
export function computeFingerPinchRatio(
  thumbTip: Vec3,
  indexTip: Vec3,
  palmWidth = 0.085
): number {
  const d = distanceVec3(thumbTip, indexTip);
  const closeThreshold = Math.max(0.018, palmWidth * 0.24);
  const openThreshold = Math.max(0.065, palmWidth * 0.85);
  const raw = 1 - (d - closeThreshold) / Math.max(1e-4, openThreshold - closeThreshold);
  return Math.max(0, Math.min(1, raw));
}

/**
 * Determines whether the left palm is open and turned forward toward enemies
 * to automatically project the holographic hexagonal energy shield.
 */
export function isLeftPalmShieldActive(params: {
  wrist: Vec3;
  indexMcp: Vec3;
  pinkyMcp: Vec3;
  middleTip?: Vec3;
  forwardDir: Vec3;
  pinching?: boolean;
}): boolean {
  if (params.pinching) return false;
  const facingScore = computePalmFacingForwardScore(
    params.wrist,
    params.indexMcp,
    params.pinkyMcp,
    'left',
    params.forwardDir
  );
  if (facingScore < 0.7) return false;

  if (params.middleTip) {
    const palmSpan = Math.max(0.05, distanceVec3(params.indexMcp, params.pinkyMcp));
    const reach = distanceVec3(params.wrist, params.middleTip);
    // Require open extended palm (reject curled fists and relaxed resting hands)
    if (reach < palmSpan * 1.75) return false;
  }
  return true;
}

export interface TwoHandShockwaveInput {
  bothTracked: boolean;
  leftPalm: Vec3;
  rightPalm: Vec3;
  headPosition: Vec3;
  headForward: Vec3;
  leftPalmFacingForward: boolean;
  rightPalmFacingForward: boolean;
  cooldownRemaining: number;
  dt: number;
}

export interface TwoHandShockwaveUpdate {
  charging: boolean;
  chargeProgress: number;
  triggered: boolean;
  origin: Vec3;
}

const HANDS_TOGETHER_RADIUS = 0.28;
const HANDS_CANCEL_RADIUS = 0.56;
const CHARGE_DURATION_SEC = 0.55;
const MIN_CHARGE_TO_UNLEASH = 0.35;

/**
 * Pure state machine recognizing the Iron Man / gauntlet Two-Handed Shockwave:
 * bring both hands close together to gather harmonic energy, then push both palms forward.
 */
export class TwoHandShockwaveDetector {
  private charging = false;
  private chargeProgress = 0;
  private chargeAnchorDistFromHead = 0;
  private prevMidpoint: Vec3 | null = null;

  reset(): void {
    this.charging = false;
    this.chargeProgress = 0;
    this.chargeAnchorDistFromHead = 0;
    this.prevMidpoint = null;
  }

  update(input: TwoHandShockwaveInput): TwoHandShockwaveUpdate {
    const midpoint: Vec3 = {
      x: (input.leftPalm.x + input.rightPalm.x) * 0.5,
      y: (input.leftPalm.y + input.rightPalm.y) * 0.5,
      z: (input.leftPalm.z + input.rightPalm.z) * 0.5,
    };

    if (!input.bothTracked || input.cooldownRemaining > 0) {
      this.reset();
      return {
        charging: false,
        chargeProgress: 0,
        triggered: false,
        origin: midpoint,
      };
    }

    const fwd = normalize(input.headForward) ?? {x: 0, y: 0, z: -1};
    const handSeparation = distanceVec3(input.leftPalm, input.rightPalm);
    const toMid = sub(midpoint, input.headPosition);
    const forwardDist = dot(toMid, fwd);

    if (!this.charging) {
      if (handSeparation <= HANDS_TOGETHER_RADIUS) {
        this.charging = true;
        this.chargeProgress = 0.08;
        this.chargeAnchorDistFromHead = forwardDist;
        this.prevMidpoint = midpoint;
      }
      return {
        charging: this.charging,
        chargeProgress: this.chargeProgress,
        triggered: false,
        origin: midpoint,
      };
    }

    // Compute forward push velocity along player view direction
    const safeDt = Math.max(input.dt, 0.001);
    let forwardPushSpeed = 0;
    if (this.prevMidpoint) {
      const deltaMid = sub(midpoint, this.prevMidpoint);
      forwardPushSpeed = dot(deltaMid, fwd) / safeDt;
    }
    this.prevMidpoint = midpoint;

    const netForwardTravel = forwardDist - this.chargeAnchorDistFromHead;
    if (handSeparation <= HANDS_TOGETHER_RADIUS + 0.08) {
      this.chargeProgress = Math.min(
        1,
        this.chargeProgress + input.dt / CHARGE_DURATION_SEC
      );
      this.chargeAnchorDistFromHead = Math.min(
        this.chargeAnchorDistFromHead,
        forwardDist
      );
    }

    const bothPalmsForward =
      input.leftPalmFacingForward && input.rightPalmFacingForward;
    const pushedForward =
      (netForwardTravel >= 0.14 && forwardPushSpeed >= 0.35) ||
      forwardPushSpeed >= 0.95;

    if (
      this.chargeProgress >= MIN_CHARGE_TO_UNLEASH &&
      bothPalmsForward &&
      pushedForward
    ) {
      this.reset();
      return {
        charging: false,
        chargeProgress: 0,
        triggered: true,
        origin: midpoint,
      };
    }

    if (handSeparation > HANDS_CANCEL_RADIUS) {
      this.reset();
    }

    return {
      charging: this.charging,
      chargeProgress: this.chargeProgress,
      triggered: false,
      origin: midpoint,
    };
  }
}
