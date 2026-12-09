// Place: a paper-coloured cyclorama sweep, soft key from front left. Neutral backdrop for any scene.
import * as THREE from 'three';
import { materials } from '../stage/materials.js';
import { mesh } from '../stage/geometry.js';
import { keyLight, envFromHDR } from './common.js';

export async function create(ctx, o = {}) {
  const m = materials(), g = new THREE.Group();
  const R = 2.5, depth = o.depth ?? -3.2;
  const fl = mesh(new THREE.PlaneGeometry(30, 12), m.studio, { cast: false }); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0, depth + 6); g.add(fl);
  const cove = mesh(new THREE.CylinderGeometry(R, R, 30, 48, 1, true, Math.PI, Math.PI / 2), m.studio, { cast: false });
  cove.rotation.z = Math.PI / 2; cove.position.set(0, R, depth); cove.material.side = THREE.DoubleSide; g.add(cove);
  const wall = mesh(new THREE.PlaneGeometry(30, 12), m.studio, { cast: false }); wall.position.set(0, R + 6, depth - R); g.add(wall);
  const key = keyLight(0xffffff, 2.4, [-1.8, 4.0, 3.0], { shadowRadius: 6 });
  const fill = new THREE.HemisphereLight(0xffffff, 0xd8d2c4, 0.45);
  return {
    group: g, lights: [key, fill],
    envMap: await envFromHDR(ctx, 'empty_warehouse_01_1k.hdr'), envIntensity: 0.45, envRotation: 1.9,
    background: new THREE.Color(0xe9e6db), backgroundIntensity: 1, exposure: 1.05, floorY: 0,
    layout: { cell: { x: [-1.5, 1.5], z: [-1.5, 1.0] } },
  };
}
