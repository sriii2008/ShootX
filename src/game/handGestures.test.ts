import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFingerPinchRatio,
  computePalmFacingForwardScore,
  computePalmNormal,
  isLeftPalmShieldActive,
  TwoHandShockwaveDetector,
} from './handGestures';

test('computePalmNormal points outward for left and right open palms facing forward (-Z)', () => {
  const leftNormal = computePalmNormal(
    {x: 0, y: 0, z: 0},
    {x: 0.03, y: 0.09, z: 0},
    {x: -0.03, y: 0.09, z: 0},
    'left'
  );
  assert.ok(leftNormal);
  assert.ok(leftNormal.z < -0.95);

  const rightNormal = computePalmNormal(
    {x: 0, y: 0, z: 0},
    {x: -0.03, y: 0.09, z: 0},
    {x: 0.03, y: 0.09, z: 0},
    'right'
  );
  assert.ok(rightNormal);
  assert.ok(rightNormal.z < -0.95);
});

test('isLeftPalmShieldActive triggers when left palm is open and turned forward, rejects curled fist or pinching', () => {
  const active = isLeftPalmShieldActive({
    wrist: {x: -0.2, y: 1.4, z: -0.4},
    indexMcp: {x: -0.17, y: 1.49, z: -0.4},
    pinkyMcp: {x: -0.23, y: 1.49, z: -0.4},
    middleTip: {x: -0.2, y: 1.59, z: -0.4},
    forwardDir: {x: 0, y: 0, z: -1},
    pinching: false,
  });
  assert.equal(active, true);

  // Turned back toward camera (+Z) -> inactive
  const turnedBack = isLeftPalmShieldActive({
    wrist: {x: -0.2, y: 1.4, z: -0.4},
    indexMcp: {x: -0.23, y: 1.49, z: -0.4},
    pinkyMcp: {x: -0.17, y: 1.49, z: -0.4},
    middleTip: {x: -0.2, y: 1.59, z: -0.4},
    forwardDir: {x: 0, y: 0, z: -1},
    pinching: false,
  });
  assert.equal(turnedBack, false);

  // Curled fist -> inactive
  const curledFist = isLeftPalmShieldActive({
    wrist: {x: -0.2, y: 1.4, z: -0.4},
    indexMcp: {x: -0.17, y: 1.49, z: -0.4},
    pinkyMcp: {x: -0.23, y: 1.49, z: -0.4},
    middleTip: {x: -0.2, y: 1.42, z: -0.39},
    forwardDir: {x: 0, y: 0, z: -1},
    pinching: false,
  });
  assert.equal(curledFist, false);

  // While pinching -> inactive
  const pinching = isLeftPalmShieldActive({
    wrist: {x: -0.2, y: 1.4, z: -0.4},
    indexMcp: {x: -0.17, y: 1.49, z: -0.4},
    pinkyMcp: {x: -0.23, y: 1.49, z: -0.4},
    middleTip: {x: -0.2, y: 1.59, z: -0.4},
    forwardDir: {x: 0, y: 0, z: -1},
    pinching: true,
  });
  assert.equal(pinching, false);
});

test('computeFingerPinchRatio distinguishes open fingers from pinched fingertips', () => {
  const open = computeFingerPinchRatio(
    {x: 0, y: 0, z: 0},
    {x: 0.08, y: 0.04, z: 0},
    0.085
  );
  assert.equal(open, 0);

  const pinched = computeFingerPinchRatio(
    {x: 0, y: 0, z: 0},
    {x: 0.01, y: 0.01, z: 0},
    0.085
  );
  assert.equal(pinched, 1);
});

test('TwoHandShockwaveDetector charges when hands come together and triggers on forward palm push', () => {
  const detector = new TwoHandShockwaveDetector();
  const headPos = {x: 0, y: 1.5, z: 0};
  const headFwd = {x: 0, y: 0, z: -1};

  // Hands apart -> idle
  let res = detector.update({
    bothTracked: true,
    leftPalm: {x: -0.35, y: 1.4, z: -0.35},
    rightPalm: {x: 0.35, y: 1.4, z: -0.35},
    headPosition: headPos,
    headForward: headFwd,
    leftPalmFacingForward: true,
    rightPalmFacingForward: true,
    cooldownRemaining: 0,
    dt: 0.05,
  });
  assert.equal(res.charging, false);
  assert.equal(res.triggered, false);

  // Bring hands close together -> accumulates charge
  for (let i = 0; i < 10; i++) {
    res = detector.update({
      bothTracked: true,
      leftPalm: {x: -0.07, y: 1.4, z: -0.32},
      rightPalm: {x: 0.07, y: 1.4, z: -0.32},
      headPosition: headPos,
      headForward: headFwd,
      leftPalmFacingForward: false,
      rightPalmFacingForward: false,
      cooldownRemaining: 0,
      dt: 0.04,
    });
  }
  assert.equal(res.charging, true);
  assert.ok(res.chargeProgress > 0.5);
  assert.equal(res.triggered, false);

  // Push both palms forward -> triggers EMP shockwave!
  res = detector.update({
    bothTracked: true,
    leftPalm: {x: -0.1, y: 1.42, z: -0.52},
    rightPalm: {x: 0.1, y: 1.42, z: -0.52},
    headPosition: headPos,
    headForward: headFwd,
    leftPalmFacingForward: true,
    rightPalmFacingForward: true,
    cooldownRemaining: 0,
    dt: 0.08,
  });
  assert.equal(res.triggered, true);
  assert.equal(res.charging, false);
  assert.ok(
    computePalmFacingForwardScore(
      {x: 0, y: 0, z: 0},
      {x: 0.03, y: 0.09, z: 0},
      {x: -0.03, y: 0.09, z: 0},
      'left',
      headFwd
    ) > 0.9
  );
});
