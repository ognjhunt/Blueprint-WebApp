import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * The job's 3D view (`SimulationViewer.tsx`). No graphics card here: the renderer is a stand-in, and the loader is told to
 * answer or fail. What is pinned is what the visitor reads and which address is fetched; the framing has its own test.
 */
const three = vi.hoisted(() => ({ loadedUrls: [] as string[], renderer: "ok" as "ok" | "throws", loader: "fails" as "fails" | "loads" }));
vi.mock("three", async importOriginal => {
  const actual = await importOriginal<typeof import("three")>();
  class FakeRenderer {
    domElement = document.createElement("canvas");
    constructor() { if (three.renderer === "throws") throw new Error("no webgl"); }
    setPixelRatio() {} setSize() {} render() {} dispose() {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer };
});
vi.mock("three/examples/jsm/loaders/GLTFLoader.js", async () => {
  const { Group, Mesh, BoxGeometry, MeshStandardMaterial } = await import("three");
  return { GLTFLoader: class {
    load(url: string, ok: (gltf: { scene: unknown }) => void, _progress: unknown, fail: (error: unknown) => void) {
      three.loadedUrls.push(url);
      if (three.loader === "fails") return fail(new Error("404"));
      const scene = new Group(); scene.add(new Mesh(new BoxGeometry(4, 2, 3), new MeshStandardMaterial()));
      ok({ scene });
    }
  } };
});
vi.mock("three/examples/jsm/controls/OrbitControls.js", () => ({ OrbitControls: class {
  target = { set() {} }; enableDamping = false; minDistance = 0; maxDistance = 0; update() {} dispose() {}
} }));

const { default: SimulationViewer, SIMULATION_VIEWER_FAILED, SIMULATION_VIEWER_NO_WEBGL, SIMULATION_VIEWER_RESET_LABEL } =
  await import("@/components/site/SimulationViewer");
const URL = "/api/company-media/jobs/job-1/scene.glb?capture=walkthrough-job-1&viewer=v&expires=1&signature=s";

describe("the job's 3D view", () => {
  it("fetches the ticketed address it is given and says so when the file does not load, pointing at the download", async () => {
    three.renderer = "ok"; three.loader = "fails"; three.loadedUrls.length = 0;
    render(<SimulationViewer url={URL} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(SIMULATION_VIEWER_FAILED);
    expect(three.loadedUrls).toEqual([URL]);
    expect(screen.queryByRole("button", { name: SIMULATION_VIEWER_RESET_LABEL })).toBeNull();
  });

  it("says so when the browser cannot draw it, and asks for no file", async () => {
    three.renderer = "throws"; three.loadedUrls.length = 0;
    render(<SimulationViewer url={URL} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(SIMULATION_VIEWER_NO_WEBGL);
    expect(three.loadedUrls).toEqual([]);
  });

  it("shows a reset button and the scale in metres once the scene is loaded", async () => {
    three.renderer = "ok"; three.loader = "loads"; three.loadedUrls.length = 0;
    const frame = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
    render(<SimulationViewer url={URL} />);
    expect(await screen.findByRole("button", { name: SIMULATION_VIEWER_RESET_LABEL })).toBeInTheDocument();
    expect(screen.getByText("The grid is in metres: one square is 1 m. The scene is 4 m across at its longest.")).toBeInTheDocument();
    frame.mockRestore();
  });
});
