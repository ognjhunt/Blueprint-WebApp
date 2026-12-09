// A dress cable run along an arm: a tube through anchor points fixed on the links, re-shaped every time
// the joints move (a pure function of the joint angles), with clips at chosen anchors.
import * as THREE from 'three';
import { mesh } from '../stage/geometry.js';
import { colorMaterial } from '../props/wear.js';

/**
 * @param {THREE.Object3D} root     the arm root; the tube lives in its frame
 * @param {Array} anchors           [[linkObject3D, [x,y,z]], ...] from the base to the tool
 * @param {object} o                radius, segments, clipsOn: indices of anchors that get a clip
 * @returns {{ mesh, update() }}
 */
export function cableRun(root, anchors, { radius = 0.0065, segments = 72, radial = 6, clipsOn = [], color = 0x18191a } = {}) {
  const mat = colorMaterial(color, { roughness: 0.55 });
  const pts = anchors.map(() => new THREE.Vector3());
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const place = () => {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    anchors.forEach(([obj, p], i) => pts[i].set(...p).applyMatrix4(obj.matrixWorld).applyMatrix4(inv));
  };
  place();
  const tube = mesh(new THREE.TubeGeometry(curve, segments, radius, radial, false), mat);
  tube.name = 'cable'; tube.frustumCulled = false; root.add(tube);
  // clips: a short dark band around the cable, fixed to the link at the anchor
  const clipMat = colorMaterial(0x2e3033, { roughness: 0.4 });
  for (const i of clipsOn) {
    const [obj, p] = anchors[i];
    const c = mesh(new THREE.CylinderGeometry(radius + 0.004, radius + 0.004, 0.014, 10), clipMat);
    c.position.set(...p); c.userData.clipOf = i; obj.add(c);
  }
  const clips = clipsOn.map((i) => anchors[i][0].children.find((c) => c.userData.clipOf === i));
  const up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), q = new THREE.Quaternion(), invQ = new THREE.Quaternion();
  function update() {
    place();
    const g = new THREE.TubeGeometry(curve, segments, radius, radial, false);
    tube.geometry.attributes.position.array.set(g.attributes.position.array); tube.geometry.attributes.position.needsUpdate = true;
    tube.geometry.attributes.normal.array.set(g.attributes.normal.array); tube.geometry.attributes.normal.needsUpdate = true;
    tube.geometry.computeBoundingSphere(); g.dispose();
    // orient each clip along the cable's tangent at its anchor
    clipsOn.forEach((ai, k) => {
      const c = clips[k]; if (!c) return;
      tmp.copy(curve.getTangent(ai / (anchors.length - 1)));
      c.parent.getWorldQuaternion(invQ); root.getWorldQuaternion(q); invQ.invert().multiply(q);
      c.quaternion.setFromUnitVectors(up, tmp.applyQuaternion(invQ));
    });
  }
  return { mesh: tube, update };
}
