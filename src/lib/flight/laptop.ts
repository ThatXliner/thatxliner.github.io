import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** The laptop is 31 cm across, like the 14-inch it's modelled on. */
const WIDTH = 0.31;

export interface Laptop {
    /** Place this in the world. */
    root: THREE.Group;
    /** Banking and pitching, inside `root`. */
    tilt: THREE.Group;
    display: THREE.Mesh;
    /** The lid, turning about the hinge: things stuck on it go here. */
    lid: THREE.Object3D;
    /** The middle of the lid's back and the way it faces, in the lid's frame: `right` and `up` as seen from behind. */
    back: { at: THREE.Vector3; normal: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3 };
    /** 0 shut, 1 open as modelled. */
    setLid(open: number): void;
    /** A copy fixed open, merged per material so a flock of them stays cheap to draw. */
    copy(screen: THREE.Texture): THREE.Group;
}

const GETTERS = ["getX", "getY", "getZ", "getW"] as const;
function toFloat(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
    const { count, itemSize } = attribute;
    const out = new Float32Array(count * itemSize);
    for (let i = 0; i < count; i++) for (let c = 0; c < itemSize; c++) out[i * itemSize + c] = attribute[GETTERS[c]](i);
    return new THREE.BufferAttribute(out, itemSize);
}

export async function loadLaptop(url: string, screen: THREE.Texture, onProgress: (fraction: number) => void): Promise<Laptop> {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(url, (event) => {
        if (event.lengthComputable) onProgress(event.loaded / event.total);
    });
    const model = gltf.scene;
    let display: THREE.Mesh | undefined;
    model.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        node.castShadow = node.receiveShadow = true;
        const material = node.material as THREE.MeshStandardMaterial;
        if (!display && (material.userData.display || material.emissiveMap)) display = node;
    });
    if (!display) throw new Error("The laptop model has no display mesh");

    let box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    model.scale.setScalar(WIDTH / Math.max(size.x, size.z));
    box = new THREE.Box3().setFromObject(model);
    const centre = box.getCenter(new THREE.Vector3());
    model.position.set(-centre.x, -box.min.y, -centre.z);
    model.updateMatrixWorld(true);

    // The lid is the branch of the model that holds the display. It turns about its lowest, rearmost edge.
    // Below the model's single-child wrappers it splits into the base and the lid.
    let holder: THREE.Object3D = model;
    while (holder.children.length === 1 && !(holder.children[0] instanceof THREE.Mesh)) holder = holder.children[0];
    const target = display;
    const branch = holder.children.find((child) => {
        let found = false;
        child.traverse((node) => (found ||= node === target));
        return found;
    });
    if (!branch || branch === display) throw new Error("Couldn't find the laptop's lid");
    const lidBox = new THREE.Box3().setFromObject(branch);
    // The deck's top: the highest of the base's low, flat parts (the base branch also holds tall trim).
    let deck = lidBox.min.y;
    const part = new THREE.Box3();
    for (const child of holder.children) {
        if (child === branch) continue;
        child.traverse((node) => {
            if (!(node instanceof THREE.Mesh)) return;
            part.setFromObject(node);
            if (part.max.y - part.min.y < 0.03) deck = Math.max(deck, part.max.y);
        });
    }

    const root = new THREE.Group();
    const tilt = new THREE.Group();
    root.add(tilt);
    tilt.add(model);
    // The hinge lives in the laptop's own frame, where x runs across it and the lid closes toward +z.
    // Open, it's at the lid's lower front edge; shut, up on the deck, so the lid lies on the keyboard.
    const hingeOpen = new THREE.Vector3(0, lidBox.min.y, lidBox.max.z);
    const hingeShut = new THREE.Vector3(0, deck, lidBox.max.z);
    const pivot = new THREE.Group();
    pivot.position.copy(hingeOpen);
    tilt.add(pivot);
    pivot.updateMatrixWorld(true);
    pivot.attach(branch);
    // How far back the lid leans, read off the way the display faces: shutting it takes a quarter turn plus that.
    const facing = new THREE.Vector3();
    {
        const position = display.geometry.getAttribute("position");
        const index = display.geometry.index;
        const corner = (k: number) => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(k) : k).applyMatrix4(display!.matrixWorld);
        const [a, b, c] = [corner(0), corner(1), corner(2)];
        facing.crossVectors(b.sub(a), c.sub(a)).normalize();
        if (facing.z < 0) facing.negate();
    }
    const lean = Math.atan2(facing.y, facing.z);
    // The lid's back: cast from behind the display onto the lid.
    const middle = new THREE.Box3().setFromObject(display).getCenter(new THREE.Vector3());
    const hit = new THREE.Raycaster(middle.clone().addScaledVector(facing, -0.2), facing).intersectObject(branch, true)[0];
    if (!hit) throw new Error("Couldn't find the back of the laptop's lid");
    const back = {
        at: pivot.worldToLocal(hit.point.clone()),
        normal: facing.clone().negate(),
        right: new THREE.Vector3(-1, 0, 0),
        up: new THREE.Vector3(0, facing.z, -facing.y).normalize(),
    };
    const shut = Math.PI / 2 + lean;

    display.material = new THREE.MeshBasicMaterial({ map: screen, toneMapped: false });
    display.castShadow = false;

    // Bake one open copy, grouped by material, before anything moves.
    const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
    tilt.updateMatrixWorld(true);
    const inverse = new THREE.Matrix4().copy(tilt.matrixWorld).invert();
    tilt.traverse((node) => {
        if (!(node instanceof THREE.Mesh) || node === display) return;
        const geometry = node.geometry.clone();
        for (const name of Object.keys(geometry.attributes)) {
            if (!["position", "normal", "uv"].includes(name)) geometry.deleteAttribute(name);
            // Meshopt stores attributes as quantized integers; merging needs them all as plain floats.
            else geometry.setAttribute(name, toFloat(geometry.getAttribute(name)));
        }
        if (!geometry.attributes.uv || !geometry.attributes.normal) return;
        geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, node.matrixWorld));
        const list = byMaterial.get(node.material as THREE.Material) ?? [];
        list.push(geometry);
        byMaterial.set(node.material as THREE.Material, list);
    });
    const merged: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = [];
    for (const [material, list] of byMaterial) {
        const indexed = list.every((g) => g.index);
        const geometry = mergeGeometries(indexed ? list : list.map((g) => (g.index ? g.toNonIndexed() : g)));
        if (geometry) merged.push({ geometry, material });
    }
    const screenGeometry = display.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, display.matrixWorld));

    return {
        root,
        tilt,
        display,
        lid: pivot,
        back,
        setLid(open) {
            pivot.rotation.x = shut * (1 - open);
            // The real hinge rides up onto the deck as it closes, so the shut lid lies on the keyboard, not in it.
            pivot.position.lerpVectors(hingeOpen, hingeShut, 1 - open);
        },
        copy(texture) {
            const group = new THREE.Group();
            for (const { geometry, material } of merged) group.add(new THREE.Mesh(geometry, material));
            group.add(new THREE.Mesh(screenGeometry, new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })));
            return group;
        },
    };
}
