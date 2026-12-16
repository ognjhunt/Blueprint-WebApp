/**
 * The job's 3D view of the site's simulation (`website_company_simulation.v2`, owner, 2026-12-16): the job's `scene.glb`,
 * read from the website's own route (`/api/company-media/jobs/:jobId/scene.glb`, behind a short ticket), drawn with
 * three.js. Loaded on demand (`CompanyJob.tsx` imports this file lazily, so three.js is in no page's first load).
 *
 * Metres, as a GLB is: a grid of one-metre squares under the scene, a neutral light, and orbit controls. "Reset view"
 * returns the camera to where it started. The file is the visitor's own to look at, not to keep: the route sends it
 * inline, refuses an address opened as a page, and the ticket ends in 15 minutes.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Box3, Color, DirectionalLight, GridHelper, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { framingFor, scaleLine, usableBounds, type Framing } from "@/lib/simulationViewerFraming";
// The view is downloaded on its own, so it brings the styles of the classes it names (`cw-link`, `company-job-download`).
import "@/components/workspace/workspaceStyles";

export const SIMULATION_VIEWER_LOADING = "Loading the 3D view.";
export const SIMULATION_VIEWER_FAILED = "The 3D view did not load. You can still download the simulation.";
export const SIMULATION_VIEWER_NO_WEBGL = "This browser cannot draw the 3D view. You can still download the simulation.";
export const SIMULATION_VIEWER_RESET_LABEL = "Reset view";
export const SIMULATION_VIEWER_LABEL = "3D view of the simulation of the site";

type Status = "loading" | "ready" | "failed" | "no_webgl";

export default function SimulationViewer({ url }: { url: string }) {
  const host = useRef<HTMLDivElement>(null);
  const reset = useRef<() => void>(() => undefined);
  const [status, setStatus] = useState<Status>("loading");
  const [scale, setScale] = useState<string | null>(null);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let renderer: WebGLRenderer;
    try { renderer = new WebGLRenderer({ antialias: true }); }
    catch { setStatus("no_webgl"); return; }
    setStatus("loading");
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene = new Scene();
    scene.background = new Color(0xeeeeee);
    // A neutral light: a soft sky and ground, and one white light from above and to the side. No colour is added.
    scene.add(new HemisphereLight(0xffffff, 0x8a8a8a, 1.2));
    const sun = new DirectionalLight(0xffffff, 1.6);
    sun.position.set(3, 8, 5);
    scene.add(sun);
    const camera = new PerspectiveCamera(50, 1, 0.01, 1000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    element.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("aria-hidden", "true");
    let framing: Framing | null = null;
    let model: Object3D | null = null;
    let grid: GridHelper | null = null;
    let frame = 0;
    let gone = false;

    const place = (next: Framing) => {
      camera.near = next.near; camera.far = next.far;
      camera.position.set(next.position.x, next.position.y, next.position.z);
      controls.target.set(next.target.x, next.target.y, next.target.z);
      controls.minDistance = next.minDistance; controls.maxDistance = next.maxDistance;
      camera.updateProjectionMatrix();
      controls.update();
    };
    reset.current = () => { if (framing) place(framing); };
    const size = () => {
      const width = element.clientWidth || 640, height = element.clientHeight || 420;
      // Let three.js set the canvas's CSS size too: with only the drawing buffer sized, a high-DPI screen shows the
      // canvas at devicePixelRatio times the container and the container crops it.
      renderer.setSize(width, height);
      camera.aspect = width / height; camera.updateProjectionMatrix();
    };
    const draw = () => { frame = requestAnimationFrame(draw); controls.update(); renderer.render(scene, camera); };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(size);
    observer?.observe(element);
    size();

    new GLTFLoader().load(url, gltf => {
      if (gone) return;
      model = gltf.scene;
      scene.add(model);
      const box = new Box3().setFromObject(model);
      const bounds = usableBounds({ min: box.min, max: box.max }) ? { min: box.min, max: box.max } : null;
      framing = framingFor(bounds, camera.fov);
      grid = new GridHelper(framing.gridMetres, framing.gridMetres, 0x777777, 0xbbbbbb);
      grid.position.set(framing.target.x, bounds ? box.min.y : 0, framing.target.z);
      scene.add(grid);
      place(framing);
      setScale(scaleLine(framing));
      setStatus("ready");
      draw();
    }, undefined, () => { if (!gone) setStatus("failed"); });

    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      controls.dispose();
      scene.traverse(object => {
        const mesh = object as Object3D & { geometry?: { dispose(): void }; material?: { dispose(): void } | Array<{ dispose(): void }> };
        mesh.geometry?.dispose();
        for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) material.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [url]);

  const resetView = useCallback(() => reset.current(), []);
  return <figure className="company-job-viewer" aria-label={SIMULATION_VIEWER_LABEL}>
    <div ref={host} className="company-job-viewer-canvas" style={{ width: "100%", height: 420, background: "#eeeeee", borderRadius: 8, overflow: "hidden" }} />
    {status === "loading" && <p className="ms-field-hint" role="status">{SIMULATION_VIEWER_LOADING}</p>}
    {status === "failed" && <p className="ms-field-hint" role="alert">{SIMULATION_VIEWER_FAILED}</p>}
    {status === "no_webgl" && <p className="ms-field-hint" role="alert">{SIMULATION_VIEWER_NO_WEBGL}</p>}
    {status === "ready" && <>
      <button type="button" className="company-job-download cw-link" onClick={resetView}>{SIMULATION_VIEWER_RESET_LABEL}</button>
      {scale && <p className="ms-field-hint">{scale}</p>}
    </>}
  </figure>;
}
