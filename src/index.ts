import RAPIER from '@dimforge/rapier3d-simd-compat';
import * as xb from 'xrblocks';
import {BreachArenaScript} from './scene/breachArena';

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const isSoftwareGl = detectSoftwareWebGL();
  const autoStart =
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const options = new xb.Options();
  const isTouchDevice =
    window.matchMedia('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints ?? 0) > 0;
  options.setAppTitle('SHOOTX');
  options.setAppDescription(
    '360° room-sensed XR spatial shooter with 25-joint holographic gauntlets, 3D threat radar, palm-shield deflection, and Rapier 3D physics debris.'
  );
  options.referenceSpaceType = 'local';
  options.enableHands();
  options.hands.visualization = false;
  options.controllers.visualization = false;
  options.controllers.visualizeRays = false;
  options.enableReticles();
  options.enableXRTransitions();
  options.world.enableMeshDetection();
  options.world.enablePlaneDetection();
  options.physics.RAPIER = RAPIER;
  options.antialias = !isSoftwareGl;
  options.enableSimulator = !isTouchDevice;
  options.xrButton.enabled = false;

  xb.add(new BreachArenaScript({isSoftwareGl, autoStart}));
  void initializeXRMode(options);
});

async function initializeXRMode(options: xb.Options): Promise<void> {
  if ('xr' in navigator) {
    try {
      if (await navigator.xr!.isSessionSupported('immersive-ar')) {
        options.xrSessionMode = 'immersive-ar';
      } else {
        try {
          if (await navigator.xr!.isSessionSupported('immersive-vr')) {
            options.xrSessionMode = 'immersive-vr';
          }
        } catch (error) {
          console.warn('Could not detect immersive VR support.', error);
        }
      }
    } catch (error) {
      console.warn('Could not detect immersive AR support.', error);
      try {
        if (await navigator.xr!.isSessionSupported('immersive-vr')) {
          options.xrSessionMode = 'immersive-vr';
        }
      } catch (vrError) {
        console.warn('Could not detect immersive VR support.', vrError);
      }
    }
  }
  await xb.init(options);
}
