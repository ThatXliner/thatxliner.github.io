import * as THREE from "three";

/** The light-card studio the gear viewer reflects in, as a prefiltered environment. */
export function studioEnvironment(renderer: THREE.WebGLRenderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const reflectionStudio = new THREE.Scene();
    reflectionStudio.background = new THREE.Color().setRGB(0.16, 0.16, 0.18);
    // Large light cards give the optics continuous studio reflections.
    for (const [x, y, z, width, height, strength] of [
      [-3, 3, 5, 3, 4.5, 5],
      [4, 2, 2, 2, 4, 3],
      [0, 5, 0, 3, 3, 2],
      [-3, 3, -5, 3, 4.5, 5],
    ]) {
      const card = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color().setRGB(strength, strength, strength),
          side: THREE.DoubleSide,
        }),
      );
      card.position.set(x, y, z);
      card.lookAt(0, 0, 0.8);
      reflectionStudio.add(card);
    }
    const env = pmrem.fromScene(reflectionStudio, 0.02, 0.1, 30);
    reflectionStudio.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      }
    });
    pmrem.dispose();
    return env;
}
