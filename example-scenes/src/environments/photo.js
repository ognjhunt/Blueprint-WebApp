// Place: a real photograph as the backdrop. The equirectangular plate is projected onto a ground-flattened
// sphere (GroundedSkybox) so the floor in the photo meets the scene's floor; a transparent shadow-catching
// plane takes the scene's shadows. Light comes from the matching HDR file (the plate is an LDR,
// tonemapped JPG, so it is shown as is and not used for light).
import * as THREE from 'three';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import { keyLight, envFromHDR, loadTexture } from './common.js';

/**
 * @param {object} o  hdri: light file; plate: visible JPG; height: camera height of the photo (m);
 *                    radius: projection radius (m); rotation: yaw of plate and light; keyDir: toward the key;
 *                    plateGain: brightness of the plate; shadow: shadow-catcher opacity
 */
export async function create(ctx, o) {
  const { hdri, plate, height = 1.7, radius = 40, rotation = 0, keyDir = [-0.5, 0.8, 0.3], plateGain = 1.0, shadow = 0.42, keyIntensity = 2.2 } = o;
  const g = new THREE.Group();
  const tex = await loadTexture(ctx, plate);
  tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const sky = new GroundedSkybox(tex, height, radius, ctx.quality === 'high' ? 256 : 128);
  sky.position.y = height; sky.rotation.y = rotation;
  sky.material.toneMapped = false; sky.material.color.setScalar(plateGain);
  sky.renderOrder = -1; sky.name = 'plate';
  g.add(sky);
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: shadow }));
  catcher.position.y = 0.0005; catcher.receiveShadow = true; catcher.name = 'shadowCatcher'; g.add(catcher);
  const key = keyLight(0xfff3e4, keyIntensity, keyDir, { shadowRadius: 5 });
  return {
    group: g, lights: [key],
    envMap: await envFromHDR(ctx, hdri), envIntensity: 0.95, envRotation: rotation,
    background: null, backgroundIntensity: 1, exposure: 1, floorY: 0,
    layout: { cell: { x: [-1.5, 1.5], z: [-1.5, 1.0] } },
  };
}
