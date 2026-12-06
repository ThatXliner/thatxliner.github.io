import * as THREE from "three";

/** A label pinned to a point on the camera, drawn while that point can be seen. */
export interface PinnedLabel {
    el: HTMLElement;
    /** The point on the camera this label belongs to, in the rig's space. */
    anchor: THREE.Vector3;
    /** The part that can come between this label's point and you. */
    blocker: THREE.Object3D;
}

/**
 * Finds where each `[data-callout]` label in `root` sits on the R7 and its lens: a ray dropped
 * onto the part at a chosen spot on its footprint, kept where it hits. Call it with the camera
 * assembled and the rig's matrices current. Adds two occlusion stand-ins to the rig on layer 1,
 * which the renderer never draws: the full meshes take 100ms+ to raycast, a cylinder and a box
 * take none.
 */
export function pinLabels(root: ParentNode, rig: THREE.Object3D, body: THREE.Object3D, lens: THREE.Object3D): PinnedLabel[] {
    rig.updateMatrixWorld(true);
    const bodyBox = new THREE.Box3().setFromObject(body);
    const lensBox = new THREE.Box3().setFromObject(lens);
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const back = new THREE.Vector3(0, 0, -1);
    const onSurface = (part: THREE.Object3D, origin: THREE.Vector3, direction: THREE.Vector3) => {
        ray.set(origin, direction);
        const hit = ray.intersectObject(part, true)[0];
        return hit ? rig.worldToLocal(hit.point.clone()) : null;
    };
    // The lens's own box is lopsided by its switch panel; the front glass gives the true axis.
    let glass: THREE.Object3D = lens;
    lens.traverse((o) => o.name.endsWith("| Optical glass") && (glass = o));
    const axis = new THREE.Box3().setFromObject(glass).getCenter(new THREE.Vector3());
    const radius = (lensBox.max.y - lensBox.min.y) / 2;
    const top = bodyBox.max.y + 5;
    const spots = {
        // The front ring, low on the side nearest the headline.
        lens: onSurface(lens, new THREE.Vector3(axis.x - radius * 0.62, axis.y - radius * 0.62, lensBox.max.z + 5), back),
        // The top plate, centred over the mount.
        body: onSurface(body, new THREE.Vector3(axis.x, top, (bodyBox.min.z + bodyBox.max.z) / 2), down),
        // The shutter button, at the front of the grip.
        grip: onSurface(body, new THREE.Vector3(bodyBox.min.x + (bodyBox.max.x - bodyBox.min.x) * 0.07, top, bodyBox.min.z * 0.45 + bodyBox.max.z * 0.55), down),
    };

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 0.96, lensBox.max.z - lensBox.min.z, 24).rotateX(Math.PI / 2));
    barrel.position.copy(rig.worldToLocal(new THREE.Vector3(axis.x, axis.y, (lensBox.min.z + lensBox.max.z) / 2)));
    const shell = new THREE.Mesh(new THREE.BoxGeometry(...bodyBox.getSize(new THREE.Vector3()).multiplyScalar(0.9).toArray()));
    shell.position.copy(rig.worldToLocal(bodyBox.getCenter(new THREE.Vector3())));
    for (const proxy of [barrel, shell]) {
        proxy.layers.set(1);
        rig.add(proxy);
    }
    const blockers = { lens: shell, body: barrel, grip: barrel };

    return Object.entries(spots).flatMap(([name, anchor]) => {
        const el = root.querySelector<HTMLElement>(`[data-callout="${name}"]`);
        return el && anchor ? [{ el, anchor, blocker: blockers[name as keyof typeof blockers] }] : [];
    });
}

const point = new THREE.Vector3();
const toPoint = new THREE.Vector3();
const sight = new THREE.Raycaster();
sight.layers.set(1);

/**
 * Moves each label onto its point as `camera` sees it. `width` and `height` are the canvas's
 * size in CSS pixels; labels are positioned in the canvas's own box. A label is shown (and
 * draws itself in) only while `visible` and nothing stands between it and the camera.
 */
export function placeLabels(labels: PinnedLabel[], rig: THREE.Object3D, camera: THREE.Camera, width: number, height: number, visible = true) {
    for (const label of labels) {
        rig.localToWorld(point.copy(label.anchor));
        sight.set(camera.position, toPoint.copy(point).sub(camera.position).normalize());
        sight.far = point.distanceTo(camera.position) - 0.02;
        const seen = visible && sight.intersectObject(label.blocker, false).length === 0;
        label.el.toggleAttribute("data-shown", seen);
        point.project(camera);
        const x = ((point.x + 1) / 2) * width;
        const y = ((1 - point.y) / 2) * height;
        label.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
}
