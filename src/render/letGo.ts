/** Takes everything in a scene off the graphics card. The things themselves stay as they are: three.js puts them on the card again when it paints them the next time. */
import * as THREE from 'three';

export function letGo(scene: THREE.Object3D): void {
  const picture = (value: unknown) => { if (value instanceof THREE.Texture) value.dispose(); };
  scene.traverse((thing) => {
    const { geometry, material, customDepthMaterial } = thing as Partial<THREE.Mesh>;
    geometry?.dispose();
    for (const looks of [material ?? [], customDepthMaterial ?? []].flat()) {
      Object.values(looks).forEach(picture);
      if (looks instanceof THREE.ShaderMaterial) for (const { value } of Object.values(looks.uniforms)) [value].flat().forEach(picture);
      looks.dispose();
    }
    if (thing instanceof THREE.InstancedMesh) thing.dispose();
  });
}
