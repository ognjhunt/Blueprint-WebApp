// Physically based materials shared by the stage and scenes.
import * as THREE from 'three';
import * as T from './textures.js';

let M = null;
export function materials() {
  if (M) return M;
  const cb = T.cardboard(), pl = T.scuffedPlastic(), br = T.brushed();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const phys = (o) => new THREE.MeshPhysicalMaterial(o);
  M = {
    alu: phys({ color: 0xc4c8cc, metalness: 0.92, roughness: 0.36, roughnessMap: br.roughnessMap, envMapIntensity: 1.0 }),
    aluDark: phys({ color: 0x3a3d40, metalness: 0.6, roughness: 0.45 }),
    steelPaint: std({ color: 0x8c949a, metalness: 0.3, roughness: 0.5 }),
    roller: phys({ color: 0xa4a9ad, metalness: 1.0, roughness: 0.42 }),
    rubber: std({ color: 0x1d1e1f, roughness: 0.85 }),
    blackPlastic: std({ color: 0x1a1b1c, roughness: 0.55 }),
    worktop: phys({ color: 0x7a7f83, roughness: 0.62, metalness: 0.0, clearcoat: 0.15, clearcoatRoughness: 0.5 }),
    tote: phys({ color: 0x56636e, roughness: 0.55, roughnessMap: pl.roughnessMap, sheen: 0.0, clearcoat: 0.05 }),
    toteGrey: phys({ color: 0x8b9196, roughness: 0.55, roughnessMap: pl.roughnessMap }),
    board: std({ color: 0xffffff, map: cb.map, bumpMap: cb.bumpMap, bumpScale: 0.4, roughness: 0.9 }),
    boardInside: std({ color: 0xd9c4a6, map: cb.map, roughness: 0.92 }),
    tape: phys({ map: T.tape(), roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.2, transparent: true, opacity: 0.92 }),
    label: std({ map: T.shippingLabel(5), roughness: 0.6 }),
    // products
    hdpeWhite: phys({ color: 0xf2f0ea, roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
    hdpeSage: phys({ color: 0xc9d3c4, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
    petAmber: phys({ color: 0x8a4a14, roughness: 0.12, metalness: 0, transmission: 0.55, thickness: 0.01, ior: 1.57, clearcoat: 1, clearcoatRoughness: 0.05, attenuationColor: new THREE.Color(0x5a2a06), attenuationDistance: 0.03 }),
    capWhite: std({ color: 0xe8e6df, roughness: 0.45 }),
    capDark: std({ color: 0x2b302d, roughness: 0.45 }),
    glass: phys({ color: 0xffffff, roughness: 0.04, metalness: 0, transmission: 1, thickness: 0.004, ior: 1.5, specularIntensity: 1, envMapIntensity: 1.2 }),
    jarFill: std({ color: 0xa8642a, roughness: 0.35 }),
    jarFill2: std({ color: 0x6f2a28, roughness: 0.4 }),
    lidMetal: phys({ color: 0xd6d4cc, metalness: 1, roughness: 0.3 }),
    lidGreen: phys({ color: 0x2c4a3a, metalness: 0.6, roughness: 0.35, clearcoat: 0.6 }),
    labelA: std({ map: T.label(101, '#7c9286'), roughness: 0.55 }),
    labelB: std({ map: T.label(102, '#b9a37a'), roughness: 0.55 }),
    labelC: std({ map: T.label(103, '#8c8f96'), roughness: 0.55 }),
    // building
    rackUpright: std({ color: 0x4f6a7d, roughness: 0.5, metalness: 0.2 }),
    rackBeam: std({ color: 0xb87545, roughness: 0.5, metalness: 0.15 }),
    wireDeck: std({ color: 0x9aa0a4, roughness: 0.45, metalness: 0.6 }),
    wall: std({ map: T.wallPanel(), roughness: 0.7 }),
    wallLow: std({ color: 0x9a9b98, roughness: 0.85 }),
    lamp: std({ color: 0x222222, emissive: 0xfff6e8, emissiveIntensity: 6, roughness: 0.5 }),
    window: std({ color: 0x000000, emissive: 0xe6eef5, emissiveIntensity: 3.0 }),
    studio: std({ color: 0xe9e6db, roughness: 0.9 }),
    camBody: std({ color: 0x2a2c2e, roughness: 0.4, metalness: 0.3 }),
    camGlass: phys({ color: 0x050607, roughness: 0.05, clearcoat: 1 }),
  };
  return M;
}
