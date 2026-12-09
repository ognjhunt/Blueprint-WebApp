// Post-processing: MSAA render, ground-truth AO, depth of field, filmic tone mapping, grain + vignette.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehShader } from 'three/addons/shaders/BokehShader.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const FilmShader = {
  uniforms: { tDiffuse: { value: null }, seed: { value: 0 }, res: { value: new THREE.Vector2(1, 1) }, grain: { value: 0.025 }, vignette: { value: 0.32 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float seed, grain, vignette; uniform vec2 res; varying vec2 vUv;
    float hash(vec2 p){ p = fract(p * vec2(0.1031, 0.1030) + seed * 0.0137); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = (vUv - 0.5) * vec2(res.x / res.y, 1.0);
      c.rgb *= 1.0 - vignette * smoothstep(0.25, 1.1, length(d));
      float n = hash(floor(vUv * res)) + hash(floor(vUv * res) + 17.0) - 1.0;
      float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb += n * grain * (0.6 + 0.4 * (1.0 - lum));
      gl_FragColor = c;
    }`,
};

export function createPost(renderer, scene, camera, { quality }) {
  const hi = quality === 'high';
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: hi ? 8 : 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, size.x, size.y);
  ao.updateGtaoMaterial({ radius: 0.22, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: hi ? 24 : 12, distanceFallOff: 1.0, screenSpaceRadius: false });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: hi ? 8 : 5, rings: 2, samples: hi ? 16 : 8 });
  ao.blendIntensity = 0.85;
  composer.addPass(ao);
  // depth of field reusing the AO pass's depth buffer (no extra scene render)
  const bokeh = new ShaderPass({ ...BokehShader, defines: { DEPTH_PACKING: 0, PERSPECTIVE_CAMERA: 1 } }, 'tColor');
  Object.assign(bokeh.uniforms, {});
  bokeh.uniforms.tDepth.value = ao.depthTexture;
  bokeh.uniforms.focus.value = 2.8; bokeh.uniforms.aperture.value = 0.0026; bokeh.uniforms.maxblur.value = 0.009;
  bokeh.uniforms.nearClip.value = camera.near; bokeh.uniforms.farClip.value = camera.far;
  composer.addPass(bokeh);
  composer.addPass(new OutputPass());
  const film = new ShaderPass(FilmShader);
  composer.addPass(film);
  return {
    composer, ao, bokeh, film,
    setSize(w, h) { composer.setSize(w, h); bokeh.uniforms.aspect.value = w / h; bokeh.uniforms.tDepth.value = ao.depthTexture; ao.setSize(w * renderer.getPixelRatio(), h * renderer.getPixelRatio()); film.uniforms.res.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio()); },
    setFocus(d) { bokeh.uniforms.focus.value = d; },
    setSeed(s) { film.uniforms.seed.value = s; },
    render() { composer.render(); },
  };
}
