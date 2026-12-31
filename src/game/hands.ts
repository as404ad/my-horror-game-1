import * as THREE from 'three';

// First-person arms in pyjama sleeves; the right hand holds the flashlight.

function buildArm(sleeveMat: THREE.Material, skinMat: THREE.Material, mirror: boolean): THREE.Group {
  const arm = new THREE.Group();
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.072, 0.5, 20), sleeveMat);
  sleeve.rotation.x = Math.PI / 2;
  sleeve.position.z = 0.25;
  arm.add(sleeve);

  const cuff = new THREE.Mesh(
    new THREE.TorusGeometry(0.066, 0.011, 10, 24),
    new THREE.MeshStandardMaterial({ color: 0xf3e6ff, roughness: 0.8 })
  );
  cuff.position.z = 0.03;
  arm.add(cuff);

  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 16), skinMat);
  palm.scale.set(1.05, 0.42, 1.35);
  palm.position.z = -0.045;
  arm.add(palm);

  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.05, 4, 10), skinMat);
    f.rotation.x = Math.PI / 2;
    f.position.set(-0.024 + i * 0.016, -0.004, -0.122);
    arm.add(f);
  }
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0125, 0.045, 4, 10), skinMat);
  thumb.rotation.set(Math.PI / 2, 0, mirror ? -0.6 : 0.6);
  thumb.position.set(mirror ? -0.045 : 0.045, -0.006, -0.07);
  arm.add(thumb);

  arm.rotation.set(0.35, mirror ? -0.25 : 0.25, 0);
  return arm;
}

export class Hands {
  private group = new THREE.Group();
  private right: THREE.Group;
  private left: THREE.Group;
  private lensMat: THREE.MeshStandardMaterial;
  private pushT = 0;
  private swayX = 0;
  private swayY = 0;
  private tSwayX = 0;
  private tSwayY = 0;

  constructor(camera: THREE.Camera, pajama: THREE.Texture) {
    camera.add(this.group);
    const sleeveMat = new THREE.MeshStandardMaterial({ map: pajama, roughness: 0.92 });
    const skinMat = new THREE.MeshPhysicalMaterial({
      color: 0xe9b89a,
      roughness: 0.5,
      clearcoat: 0.15,
      clearcoatRoughness: 0.4,
      sheen: 0.35,
      sheenColor: new THREE.Color(0xffd5c0),
    });

    this.right = buildArm(sleeveMat, skinMat, false);
    this.left = buildArm(sleeveMat, skinMat, true);
    this.group.add(this.right, this.left);

    const flashlight = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, metalness: 0.6, roughness: 0.35 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.2, 18), bodyMat);
    body.rotation.x = Math.PI / 2;
    body.position.z = -0.12;
    flashlight.add(body);
    this.lensMat = new THREE.MeshStandardMaterial({ color: 0xfff3d0, emissive: 0xfff0c8, emissiveIntensity: 2.5 });
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 18), this.lensMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.z = -0.225;
    flashlight.add(lens);
    flashlight.position.set(0, 0.006, -0.09);
    this.right.add(flashlight);
  }

  update(dt: number, t: number, moving: boolean, running: boolean): void {
    const amp = moving ? (running ? 0.02 : 0.011) : 0.002;
    const bob = Math.sin(t * (running ? 12 : 7.5)) * amp;
    const decay = Math.max(0, 1 - dt * 5);
    this.tSwayX *= decay;
    this.tSwayY *= decay;
    this.swayX += (this.tSwayX - this.swayX) * Math.min(1, dt * 10);
    this.swayY += (this.tSwayY - this.swayY) * Math.min(1, dt * 10);
    this.pushT = Math.max(0, this.pushT - dt * 3.2);
    const push = Math.sin(Math.min(1, this.pushT) * Math.PI);
    this.right.position.set(0.25 + this.swayX, -0.28 + bob + this.swayY + push * 0.03, -0.46 - push * 0.16);
    this.left.position.set(-0.26 + this.swayX * 0.5, -0.3 - bob * 0.8 + this.swayY * 0.5, -0.44);
  }

  sway(dx: number, dy: number): void {
    this.tSwayX = Math.max(-0.05, Math.min(0.05, this.tSwayX - dx * 0.0004));
    this.tSwayY = Math.max(-0.05, Math.min(0.05, this.tSwayY - dy * 0.0004));
  }

  push(): void {
    this.pushT = 1;
  }

  setFlash(on: boolean): void {
    this.lensMat.emissiveIntensity = on ? 2.5 : 0.05;
  }
}
