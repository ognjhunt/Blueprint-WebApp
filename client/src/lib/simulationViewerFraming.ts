/**
 * How the job's 3D view frames a simulation (`SimulationViewer.tsx`). Pure, so it is tested without a graphics card.
 * A GLB is in metres (the glTF specification's unit), and so is the view: its grid is one metre a square.
 */
export interface Vec3 { x: number; y: number; z: number }
export interface Bounds { min: Vec3; max: Vec3 }
export interface Framing {
  /** The point the camera looks at: the middle of the scene. */
  target: Vec3;
  /** Where the camera starts: back and above the middle, so a room is seen from a corner. */
  position: Vec3;
  /** The nearest and farthest the camera shows, in metres. */
  near: number;
  far: number;
  /** The nearest and farthest the visitor can zoom, in metres from the target. */
  minDistance: number;
  maxDistance: number;
  /** The grid under the scene: a whole number of metres wide, one metre a square. */
  gridMetres: number;
  /** The size of the scene's longest side, in metres. */
  sizeMetres: number;
}

/** The scene's size in metres when its bounds are a number, not nothing: an empty or infinite box has none. */
export function usableBounds(bounds: Bounds | null | undefined): bounds is Bounds {
  if (!bounds) return false;
  const values = [bounds.min.x, bounds.min.y, bounds.min.z, bounds.max.x, bounds.max.y, bounds.max.z];
  return values.every(Number.isFinite) && bounds.max.x >= bounds.min.x && bounds.max.y >= bounds.min.y && bounds.max.z >= bounds.min.z;
}

/** Y is up, as in glTF. A scene with no size (a point) is framed as a one-metre cube so the view is never empty. */
export function framingFor(bounds: Bounds | null | undefined, fieldOfViewDegrees = 50): Framing {
  const box = usableBounds(bounds) ? bounds : { min: { x: -0.5, y: 0, z: -0.5 }, max: { x: 0.5, y: 1, z: 0.5 } };
  const size = { x: box.max.x - box.min.x, y: box.max.y - box.min.y, z: box.max.z - box.min.z };
  const target = { x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2, z: (box.min.z + box.max.z) / 2 };
  const longest = Math.max(size.x, size.y, size.z, 0.1);
  const radius = Math.hypot(size.x, size.y, size.z) / 2 || longest / 2;
  const distance = Math.max(radius / Math.sin((fieldOfViewDegrees * Math.PI / 180) / 2), 0.5);
  const direction = { x: 0.6, y: 0.5, z: 0.62 };
  const length = Math.hypot(direction.x, direction.y, direction.z);
  return {
    target,
    position: { x: target.x + distance * direction.x / length, y: target.y + distance * direction.y / length,
      z: target.z + distance * direction.z / length },
    near: Math.max(distance / 1000, 0.01),
    far: distance * 20 + longest * 10,
    minDistance: Math.max(longest / 100, 0.05),
    maxDistance: distance * 6,
    gridMetres: Math.max(1, Math.ceil(Math.max(size.x, size.z, 1) / 2) * 2),
    sizeMetres: longest,
  };
}

/** The line under the view: the scene's longest side in metres, to the nearest tenth, and what a grid square is. */
export function scaleLine(framing: Pick<Framing, "sizeMetres">): string {
  const metres = Math.round(framing.sizeMetres * 10) / 10;
  return `The grid is in metres: one square is 1 m. The scene is ${metres} m across at its longest.`;
}
