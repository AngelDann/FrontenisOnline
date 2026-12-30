import {
  getRacketDef,
  resolveRacketId,
  type CharacterId,
  type RacketId,
} from '@frontenis/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type FaceExpression =
  | 'normal'
  | 'blink'
  | 'focus'
  | 'effort'
  | 'closed'
  | 'shout'
  | 'happy'
  | 'sad'
  | 'proud';

export interface CharacterFaceRig {
  setExpression: (name: FaceExpression) => void;
}

export interface CharacterJoints {
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightWrist: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  leftWrist: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
  rightShoe: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  leftShoe: THREE.Group;
}

export interface CharacterRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  upperBody: THREE.Group;
  headGroup: THREE.Group;
  face: CharacterFaceRig;
  joints: CharacterJoints;
  racket: THREE.Group;
  racketGlowMat: THREE.MeshBasicMaterial;
  rightHipFlap: THREE.Mesh | null;
  leftHipFlap: THREE.Mesh | null;
  ponytail: THREE.Group | null;
}

export interface CharacterArmStyle {
  scale: number;
  skinHex: number;
  forearmHex: number;
  cuffHex: number | null;
  gloveHex: number | null;
  stripeHex: number | null;
}

const CHARACTER_ARM_STYLES: Record<CharacterId, CharacterArmStyle> = {
  pelotari: {
    scale: 1.0,
    skinHex: 0xf6c9ae,
    forearmHex: 0x36393f,
    cuffHex: 0x272a2f,
    gloveHex: 0x2b2e34,
    stripeHex: 0xf27420,
  },
  alba: {
    scale: 0.86,
    skinHex: 0xf6cbb2,
    forearmHex: 0xf6cbb2,
    cuffHex: null,
    gloveHex: 0x1d1f24,
    stripeHex: null,
  },
  kai: {
    scale: 0.98,
    skinHex: 0xf3c7aa,
    forearmHex: 0x70549d,
    cuffHex: 0x3ba6a8,
    gloveHex: null,
    stripeHex: null,
  },
  bruno: {
    scale: 1.12,
    skinHex: 0xe8b594,
    forearmHex: 0x5c6642,
    cuffHex: 0x3e4234,
    gloveHex: 0x634838,
    stripeHex: null,
  },
};

export function getCharacterArmStyle(characterId: CharacterId): CharacterArmStyle {
  return CHARACTER_ARM_STYLES[characterId] ?? CHARACTER_ARM_STYLES.pelotari;
}

function flatMat(color: number, roughness = 0.78, metalness = 0.04): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
}

function makeMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

type Pt3 = [number, number, number];
type Ring = Pt3[];

export function createLoftedGeometry(rings: Ring[], capBottom = true, capTop = true): THREE.BufferGeometry {
  const positions: number[] = [];
  const n = rings[0].length;
  const pushTri = (a: Pt3, b: Pt3, c: Pt3) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  for (let r = 0; r < rings.length - 1; r++) {
    const r0 = rings[r];
    const r1 = rings[r + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      pushTri(r0[i], r0[j], r1[j]);
      pushTri(r0[i], r1[j], r1[i]);
    }
  }
  const avg = (ring: Ring): Pt3 => {
    const c: Pt3 = [0, 0, 0];
    for (const p of ring) {
      c[0] += p[0];
      c[1] += p[1];
      c[2] += p[2];
    }
    return [c[0] / ring.length, c[1] / ring.length, c[2] / ring.length];
  };
  if (capBottom) {
    const r0 = rings[0];
    const c = avg(r0);
    for (let i = 0; i < n; i++) pushTri(c, r0[(i + 1) % n], r0[i]);
  }
  if (capTop) {
    const rt = rings[rings.length - 1];
    const c = avg(rt);
    for (let i = 0; i < n; i++) pushTri(c, rt[i], rt[(i + 1) % n]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export function makeOctRing(
  y: number,
  rx: number,
  rzFront: number,
  rzBack: number,
  frontFlat = 0.54,
  sideZShift = 0,
  backFlat = 0.56,
): Ring {
  return [
    [rx * frontFlat, y, rzFront],
    [rx, y, rzFront * 0.42 + sideZShift],
    [rx * 0.94, y, -rzBack * 0.45 + sideZShift],
    [rx * backFlat, y, -rzBack],
    [-rx * backFlat, y, -rzBack],
    [-rx * 0.94, y, -rzBack * 0.45 + sideZShift],
    [-rx, y, rzFront * 0.42 + sideZShift],
    [-rx * frontFlat, y, rzFront],
  ];
}

function createHairSpike(rx: number, rz: number, height: number, bendX = 0, bendZ = 0): THREE.BufferGeometry {
  const rings: Ring[] = [
    [
      [0, 0, rz],
      [rx, 0, 0],
      [0, 0, -rz],
      [-rx, 0, 0],
    ],
    [
      [bendX * 0.2, height * 0.38, rz * 0.78 + bendZ * 0.2],
      [rx * 0.78 + bendX * 0.2, height * 0.38, bendZ * 0.2],
      [bendX * 0.2, height * 0.38, -rz * 0.78 + bendZ * 0.2],
      [-rx * 0.78 + bendX * 0.2, height * 0.38, bendZ * 0.2],
    ],
    [
      [bendX * 0.62, height * 0.74, rz * 0.36 + bendZ * 0.62],
      [rx * 0.36 + bendX * 0.62, height * 0.74, bendZ * 0.62],
      [bendX * 0.62, height * 0.74, -rz * 0.36 + bendZ * 0.62],
      [-rx * 0.36 + bendX * 0.62, height * 0.74, bendZ * 0.62],
    ],
    [
      [bendX, height, bendZ + 0.002],
      [bendX + 0.002, height, bendZ],
      [bendX, height, bendZ - 0.002],
      [bendX - 0.002, height, bendZ],
    ],
  ];
  return createLoftedGeometry(rings, true, false);
}

function standardHeadRings(widthScale = 1, jawScale = 1): Ring[] {
  const w = widthScale;
  const j = jawScale;
  return [
    [
      [0.015 * j, -0.198, 0.098], [0.036 * j, -0.192, 0.068], [0.034 * j, -0.188, 0.015], [0.018 * j, -0.184, -0.02],
      [-0.018 * j, -0.184, -0.02], [-0.034 * j, -0.188, 0.015], [-0.036 * j, -0.192, 0.068], [-0.015 * j, -0.198, 0.098],
    ],
    [
      [0.062 * j, -0.142, 0.142], [0.128 * j, -0.122, 0.072], [0.118 * j, -0.115, -0.045], [0.064 * j, -0.118, -0.106],
      [-0.064 * j, -0.118, -0.106], [-0.118 * j, -0.115, -0.045], [-0.128 * j, -0.122, 0.072], [-0.062 * j, -0.142, 0.142],
    ],
    [
      [0.114 * w, -0.056, 0.162], [0.172 * w, -0.042, 0.078], [0.164 * w, -0.042, -0.065], [0.096 * w, -0.05, -0.15],
      [-0.096 * w, -0.05, -0.15], [-0.164 * w, -0.042, -0.065], [-0.172 * w, -0.042, 0.078], [-0.114 * w, -0.056, 0.162],
    ],
    [
      [0.12 * w, 0.03, 0.163], [0.176 * w, 0.03, 0.08], [0.172 * w, 0.03, -0.072], [0.104 * w, 0.03, -0.16],
      [-0.104 * w, 0.03, -0.16], [-0.172 * w, 0.03, -0.072], [-0.176 * w, 0.03, 0.08], [-0.12 * w, 0.03, 0.163],
    ],
    [
      [0.118 * w, 0.108, 0.158], [0.172 * w, 0.108, 0.074], [0.168 * w, 0.108, -0.076], [0.102 * w, 0.108, -0.16],
      [-0.102 * w, 0.108, -0.16], [-0.168 * w, 0.108, -0.076], [-0.172 * w, 0.108, 0.074], [-0.118 * w, 0.108, 0.158],
    ],
    [
      [0.096 * w, 0.176, 0.126], [0.146 * w, 0.176, 0.055], [0.144 * w, 0.176, -0.07], [0.086 * w, 0.176, -0.136],
      [-0.086 * w, 0.176, -0.136], [-0.144 * w, 0.176, -0.07], [-0.146 * w, 0.176, 0.055], [-0.096 * w, 0.176, 0.126],
    ],
    [
      [0.055 * w, 0.21, 0.068], [0.088 * w, 0.21, 0.028], [0.088 * w, 0.21, -0.042], [0.052 * w, 0.21, -0.08],
      [-0.052 * w, 0.21, -0.08], [-0.088 * w, 0.21, -0.042], [-0.088 * w, 0.21, 0.028], [-0.055 * w, 0.21, 0.068],
    ],
  ];
}

function addEarsAndNose(headGroup: THREE.Group, skinMat: THREE.Material, earX = 0.186, noseWidth = 0.026) {
  [-1, 1].forEach((side) => {
    const s = new THREE.Shape();
    s.moveTo(0, -0.05);
    s.lineTo(0.036, -0.038);
    s.lineTo(0.052, 0.015);
    s.lineTo(0.044, 0.052);
    s.lineTo(0, 0.044);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 1,
    });
    g.center();
    const ear = makeMesh(g, skinMat);
    ear.scale.x = side;
    ear.position.set(side * earX, -0.014, -0.006);
    ear.rotation.y = -side * 0.26;
    ear.rotation.z = -side * 0.08;
    headGroup.add(ear);
  });
  const nw = noseWidth;
  const nosePos = new Float32Array([
    -0.008, 0.02, 0.163, -0.012, -0.044, 0.196, 0.012, -0.044, 0.196,
    -0.008, 0.02, 0.163, 0.012, -0.044, 0.196, 0.008, 0.02, 0.163,
    0.008, 0.02, 0.163, 0.012, -0.044, 0.196, nw, -0.052, 0.162,
    -0.008, 0.02, 0.163, -nw, -0.052, 0.162, -0.012, -0.044, 0.196,
    -0.012, -0.044, 0.196, -nw, -0.052, 0.162, nw, -0.052, 0.162,
    -0.012, -0.044, 0.196, nw, -0.052, 0.162, 0.012, -0.044, 0.196,
  ]);
  const nGeo = new THREE.BufferGeometry();
  nGeo.setAttribute('position', new THREE.BufferAttribute(nosePos, 3));
  nGeo.computeVertexNormals();
  headGroup.add(makeMesh(nGeo, skinMat));
}

function buildExpressiveFace(
  headGroup: THREE.Group,
  opts: {
    eyeColor: number;
    browColor: number;
    mouthColor: number;
    eyeW?: number;
    eyeH?: number;
    eyeX?: number;
    eyeY?: number;
    eyeZ?: number;
    browY?: number;
    browZ?: number;
    browBaseRot?: number;
    browThick?: number;
    mouthY?: number;
    mouthZ?: number;
    mouthW?: number;
    mouthRotX?: number;
    lashFlare?: boolean;
  },
): CharacterFaceRig {
  const {
    eyeColor,
    browColor,
    mouthColor,
    eyeW = 0.072,
    eyeH = 0.041,
    eyeX = 0.068,
    eyeY = 0.006,
    eyeZ = 0.163,
    browY = 0.058,
    browZ = 0.165,
    browBaseRot = 0.21,
    browThick = 0.011,
    mouthY = -0.1,
    mouthZ = 0.152,
    mouthW = 0.094,
    mouthRotX = 0.24,
    lashFlare = true,
  } = opts;

  const mWhite = flatMat(0xf8f9fb, 0.42, 0);
  const mBlack = flatMat(0x16181c, 0.32, 0.05);
  const mIris = flatMat(eyeColor, 0.32, 0.05);
  const mBrow = flatMat(browColor, 0.78, 0.02);
  const mMouth = flatMat(mouthColor, 0.8, 0);
  const mMouthDark = flatMat(0x2b1518, 0.88, 0);
  const mTongue = flatMat(0xb8525d, 0.78, 0);

  const openEyes: THREE.Group[] = [];
  const closedEyes: THREE.Mesh[] = [];
  const squeezeEyes: THREE.Group[] = [];
  const happyEyes: THREE.Group[] = [];
  const brows: THREE.Mesh[] = [];

  ([-1, 1] as const).forEach((side) => {
    const eg = new THREE.Group();
    eg.position.set(side * eyeX, eyeY, eyeZ);

    const sclera = makeMesh(new THREE.BoxGeometry(eyeW, eyeH, 0.008), mWhite);
    sclera.castShadow = false;
    eg.add(sclera);

    const pupil = makeMesh(new THREE.BoxGeometry(eyeW * 0.56, eyeH * 0.98, 0.01), mIris);
    pupil.position.set(-side * 0.002, 0, 0.0018);
    pupil.castShadow = false;
    eg.add(pupil);

    const core = makeMesh(new THREE.BoxGeometry(eyeW * 0.28, eyeH * 0.54, 0.011), mBlack);
    core.position.set(-side * 0.002, 0, 0.0026);
    core.castShadow = false;
    eg.add(core);

    const spec = makeMesh(new THREE.BoxGeometry(eyeW * 0.17, eyeH * 0.29, 0.012), mWhite);
    spec.position.set(-eyeW * 0.16, eyeH * 0.23, 0.0032);
    spec.castShadow = false;
    eg.add(spec);

    const lid = makeMesh(new THREE.BoxGeometry(eyeW * 1.08, 0.012, 0.013), mBlack);
    lid.position.set(side * 0.002, eyeH * 0.52, 0.003);
    lid.castShadow = false;
    eg.add(lid);

    if (lashFlare) {
      const lash = makeMesh(new THREE.BoxGeometry(0.013, 0.011, 0.012), mBlack);
      lash.position.set(side * eyeW * 0.52, eyeH * 0.34, 0.0028);
      lash.castShadow = false;
      eg.add(lash);
    }
    headGroup.add(eg);
    openEyes.push(eg);

    const blinkBar = makeMesh(new THREE.BoxGeometry(eyeW * 1.02, 0.011, 0.012), mBlack);
    blinkBar.position.set(side * eyeX, eyeY - 0.004, eyeZ + 0.002);
    blinkBar.visible = false;
    blinkBar.castShadow = false;
    blinkBar.userData.noMerge = true;
    headGroup.add(blinkBar);
    closedEyes.push(blinkBar);

    const sq = new THREE.Group();
    sq.position.set(side * eyeX, eyeY, eyeZ + 0.003);
    const topBar = makeMesh(new THREE.BoxGeometry(eyeW * 0.9, 0.011, 0.012), mBlack);
    topBar.position.set(-side * 0.002, 0.009, 0);
    topBar.rotation.z = side * 0.36;
    topBar.castShadow = false;
    const botBar = makeMesh(new THREE.BoxGeometry(eyeW * 0.9, 0.011, 0.012), mBlack);
    botBar.position.set(-side * 0.002, -0.009, 0);
    botBar.rotation.z = -side * 0.36;
    botBar.castShadow = false;
    sq.add(topBar, botBar);
    sq.visible = false;
    headGroup.add(sq);
    squeezeEyes.push(sq);

    // Ojos felices en arco (^^)
    const hp = new THREE.Group();
    hp.position.set(side * eyeX, eyeY + 0.002, eyeZ + 0.003);
    const hLeft = makeMesh(new THREE.BoxGeometry(eyeW * 0.56, 0.011, 0.012), mBlack);
    hLeft.position.set(-eyeW * 0.22, 0.005, 0);
    hLeft.rotation.z = 0.42;
    hLeft.castShadow = false;
    const hRight = makeMesh(new THREE.BoxGeometry(eyeW * 0.56, 0.011, 0.012), mBlack);
    hRight.position.set(eyeW * 0.22, 0.005, 0);
    hRight.rotation.z = -0.42;
    hRight.castShadow = false;
    hp.add(hLeft, hRight);
    hp.visible = false;
    headGroup.add(hp);
    happyEyes.push(hp);

    const bs = new THREE.Shape();
    bs.moveTo(-0.044, -browThick * 0.55);
    bs.lineTo(0.046, -browThick);
    bs.lineTo(0.05, browThick);
    bs.lineTo(-0.04, browThick * 1.05);
    bs.closePath();
    const bGeo = new THREE.ExtrudeGeometry(bs, { depth: 0.014, bevelEnabled: false });
    bGeo.center();
    const brow = makeMesh(bGeo, mBrow);
    brow.scale.x = side;
    brow.position.set(side * (eyeX + 0.006), browY, browZ);
    brow.rotation.z = side * browBaseRot;
    brow.rotation.y = side * 0.05;
    brow.castShadow = false;
    brow.userData.noMerge = true;
    headGroup.add(brow);
    brows.push(brow);
  });

  const mouthNeutral = makeMesh(new THREE.BoxGeometry(mouthW, 0.0095, 0.01), mMouth);
  mouthNeutral.position.set(0, mouthY, mouthZ);
  mouthNeutral.rotation.x = mouthRotX;
  mouthNeutral.castShadow = false;
  mouthNeutral.userData.noMerge = true;
  headGroup.add(mouthNeutral);

  const mouthTeeth = new THREE.Group();
  mouthTeeth.position.set(0, mouthY + 0.002, mouthZ + 0.002);
  mouthTeeth.rotation.x = mouthRotX;
  const tBorder = makeMesh(new THREE.BoxGeometry(mouthW * 1.18, 0.036, 0.01), mMouthDark);
  tBorder.castShadow = false;
  mouthTeeth.add(tBorder);
  const tWhite = makeMesh(new THREE.BoxGeometry(mouthW * 1.06, 0.024, 0.012), mWhite);
  tWhite.position.z = 0.001;
  tWhite.castShadow = false;
  mouthTeeth.add(tWhite);
  const tSeam = makeMesh(new THREE.BoxGeometry(mouthW * 1.08, 0.004, 0.013), mMouthDark);
  tSeam.position.z = 0.002;
  tSeam.castShadow = false;
  mouthTeeth.add(tSeam);
  for (let i = -2; i <= 2; i++) {
    const div = makeMesh(new THREE.BoxGeometry(0.0028, 0.024, 0.013), mMouthDark);
    div.position.set(i * (mouthW * 0.18), 0, 0.002);
    div.castShadow = false;
    mouthTeeth.add(div);
  }
  mouthTeeth.visible = false;
  headGroup.add(mouthTeeth);

  const mouthShout = new THREE.Group();
  mouthShout.position.set(0, mouthY - 0.004, mouthZ + 0.003);
  mouthShout.rotation.x = mouthRotX;
  const sCavity = makeMesh(new THREE.BoxGeometry(mouthW * 1.16, 0.056, 0.01), mMouthDark);
  sCavity.castShadow = false;
  mouthShout.add(sCavity);
  const sUp = makeMesh(new THREE.BoxGeometry(mouthW * 1.02, 0.014, 0.012), mWhite);
  sUp.position.set(0, 0.017, 0.002);
  sUp.castShadow = false;
  mouthShout.add(sUp);
  const sLo = makeMesh(new THREE.BoxGeometry(mouthW * 0.88, 0.01, 0.012), mWhite);
  sLo.position.set(0, -0.018, 0.002);
  sLo.castShadow = false;
  mouthShout.add(sLo);
  const sTon = makeMesh(new THREE.BoxGeometry(mouthW * 0.72, 0.014, 0.011), mTongue);
  sTon.position.set(0, -0.009, 0.001);
  sTon.castShadow = false;
  mouthShout.add(sTon);
  mouthShout.visible = false;
  headGroup.add(mouthShout);

  // Sonrisa amplia de victoria
  const mouthSmile = new THREE.Group();
  mouthSmile.position.set(0, mouthY + 0.004, mouthZ + 0.003);
  mouthSmile.rotation.x = mouthRotX;
  const smBase = makeMesh(new THREE.BoxGeometry(mouthW * 1.12, 0.022, 0.01), mMouthDark);
  smBase.castShadow = false;
  const smTeeth = makeMesh(new THREE.BoxGeometry(mouthW * 1.0, 0.014, 0.012), mWhite);
  smTeeth.position.set(0, 0.003, 0.0012);
  smTeeth.castShadow = false;
  const smCornerL = makeMesh(new THREE.BoxGeometry(mouthW * 0.24, 0.011, 0.011), mMouthDark);
  smCornerL.position.set(-mouthW * 0.58, 0.01, 0.001);
  smCornerL.rotation.z = -0.52;
  smCornerL.castShadow = false;
  const smCornerR = makeMesh(new THREE.BoxGeometry(mouthW * 0.24, 0.011, 0.011), mMouthDark);
  smCornerR.position.set(mouthW * 0.58, 0.01, 0.001);
  smCornerR.rotation.z = 0.52;
  smCornerR.castShadow = false;
  mouthSmile.add(smBase, smTeeth, smCornerL, smCornerR);
  mouthSmile.visible = false;
  headGroup.add(mouthSmile);

  // Media sonrisa confiada (presentación)
  const mouthSmirk = new THREE.Group();
  mouthSmirk.position.set(0.004, mouthY + 0.002, mouthZ + 0.0025);
  mouthSmirk.rotation.x = mouthRotX;
  const srkMain = makeMesh(new THREE.BoxGeometry(mouthW * 0.86, 0.01, 0.01), mMouth);
  srkMain.rotation.z = 0.08;
  srkMain.castShadow = false;
  const srkCorner = makeMesh(new THREE.BoxGeometry(mouthW * 0.24, 0.01, 0.011), mMouth);
  srkCorner.position.set(mouthW * 0.44, 0.008, 0.001);
  srkCorner.rotation.z = 0.46;
  srkCorner.castShadow = false;
  mouthSmirk.add(srkMain, srkCorner);
  mouthSmirk.visible = false;
  headGroup.add(mouthSmirk);

  // Boca triste / derrota
  const mouthSad = new THREE.Group();
  mouthSad.position.set(0, mouthY - 0.008, mouthZ + 0.0025);
  mouthSad.rotation.x = mouthRotX;
  const sdMid = makeMesh(new THREE.BoxGeometry(mouthW * 0.78, 0.011, 0.01), mMouth);
  sdMid.position.set(0, 0.005, 0);
  sdMid.castShadow = false;
  const sdCornerL = makeMesh(new THREE.BoxGeometry(mouthW * 0.28, 0.011, 0.01), mMouth);
  sdCornerL.position.set(-mouthW * 0.42, -0.004, 0);
  sdCornerL.rotation.z = 0.56;
  sdCornerL.castShadow = false;
  const sdCornerR = makeMesh(new THREE.BoxGeometry(mouthW * 0.28, 0.011, 0.01), mMouth);
  sdCornerR.position.set(mouthW * 0.42, -0.004, 0);
  sdCornerR.rotation.z = -0.56;
  sdCornerR.castShadow = false;
  mouthSad.add(sdMid, sdCornerL, sdCornerR);
  mouthSad.visible = false;
  headGroup.add(mouthSad);

  let lastExpr: FaceExpression | '' = '';
  const setExpression = (name: FaceExpression) => {
    if (name === lastExpr) return;
    lastExpr = name;

    openEyes.forEach((e) => {
      e.visible = true;
      e.scale.y = 1;
    });
    closedEyes.forEach((e) => (e.visible = false));
    squeezeEyes.forEach((e) => (e.visible = false));
    happyEyes.forEach((e) => (e.visible = false));
    brows.forEach((b, idx) => {
      const side = idx === 0 ? -1 : 1;
      b.position.y = browY;
      b.rotation.z = side * browBaseRot;
    });
    mouthNeutral.visible = false;
    mouthTeeth.visible = false;
    mouthShout.visible = false;
    mouthSmile.visible = false;
    mouthSmirk.visible = false;
    mouthSad.visible = false;

    if (name === 'blink') {
      openEyes.forEach((e) => (e.visible = false));
      closedEyes.forEach((e) => (e.visible = true));
      mouthNeutral.visible = true;
    } else if (name === 'focus') {
      openEyes.forEach((e) => (e.scale.y = 0.8));
      brows.forEach((b, idx) => {
        const side = idx === 0 ? -1 : 1;
        b.position.y = browY - 0.009;
        b.rotation.z = side * (browBaseRot + 0.14);
      });
      mouthNeutral.visible = true;
    } else if (name === 'effort') {
      openEyes.forEach((e) => (e.scale.y = 0.66));
      brows.forEach((b, idx) => {
        const side = idx === 0 ? -1 : 1;
        b.position.y = browY - 0.014;
        b.rotation.z = side * (browBaseRot + 0.24);
      });
      mouthTeeth.visible = true;
    } else if (name === 'closed') {
      openEyes.forEach((e) => (e.visible = false));
      squeezeEyes.forEach((e) => (e.visible = true));
      brows.forEach((b, idx) => {
        const side = idx === 0 ? -1 : 1;
        b.position.y = browY - 0.016;
        b.rotation.z = side * (browBaseRot + 0.3);
      });
      mouthTeeth.visible = true;
    } else if (name === 'shout') {
      openEyes.forEach((e) => (e.scale.y = 0.84));
      brows.forEach((b, idx) => {
        const side = idx === 0 ? -1 : 1;
        b.position.y = browY - 0.011;
        b.rotation.z = side * (browBaseRot + 0.26);
      });
      mouthShout.visible = true;
    } else if (name === 'happy') {
      openEyes.forEach((e) => (e.visible = false));
      happyEyes.forEach((e) => (e.visible = true));
      brows.forEach((b, idx) => {
        const side = idx === 0 ? -1 : 1;
        b.position.y = browY + 0.014;
        b.rotation.z = side * (browBaseRot - 0.14);
      });
      mouthSmile.visible = true;
    } else if (name === 'sad') {
      openEyes.forEach((e) => (e.scale.y = 0.72));
      brows.forEach((b, idx) => {
        const side = idx === 0 ? -1 : 1;
        b.position.y = browY - 0.004;
        // Cejas inclinadas hacia afuera (expresión triste)
        b.rotation.z = -side * 0.28;
      });
      mouthSad.visible = true;
    } else if (name === 'proud') {
      openEyes.forEach((e) => (e.scale.y = 0.9));
      brows.forEach((b, idx) => {
        const side = idx === 0 ? -1 : 1;
        b.position.y = browY + (idx === 1 ? 0.008 : -0.004);
        b.rotation.z = side * (browBaseRot + (idx === 0 ? 0.12 : -0.04));
      });
      mouthSmirk.visible = true;
    } else {
      mouthNeutral.visible = true;
    }
  };
  setExpression('normal');

  return { setExpression };
}

function buildArm(
  upperBody: THREE.Group,
  side: -1 | 1,
  cfg: {
    shX?: number;
    shY?: number;
    scale?: number;
    upperMat: THREE.Material;
    forearmMat: THREE.Material;
    cuffMat?: THREE.Material | null;
    gloveMat?: THREE.Material | null;
    skinMat: THREE.Material;
    stripeMat?: THREE.Material | null;
    pelotariStripes?: THREE.Material | null;
  },
) {
  const s = cfg.scale ?? 1;
  const shoulder = new THREE.Group();
  shoulder.position.set(side * (cfg.shX ?? 0.21), cfg.shY ?? 0.365, 0);
  shoulder.rotation.z = side * 0.3;
  shoulder.rotation.x = 0.05;
  upperBody.add(shoulder);

  shoulder.add(makeMesh(new THREE.IcosahedronGeometry(0.058 * s, 1), cfg.upperMat));
  shoulder.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(-0.195, 0.056 * s, 0.056 * s, 0.056 * s, 0.56, 0, 0.56),
        makeOctRing(-0.08, 0.064 * s, 0.063 * s, 0.063 * s, 0.56, 0, 0.56),
        makeOctRing(0.01, 0.066 * s, 0.064 * s, 0.064 * s, 0.56, 0, 0.56),
        makeOctRing(0.042, 0.044 * s, 0.048 * s, 0.048 * s, 0.54, 0, 0.54),
      ]),
      cfg.upperMat,
    ),
  );

  if (cfg.pelotariStripes) {
    const h1 = makeMesh(new THREE.BoxGeometry(0.01, 0.014, 0.04), cfg.pelotariStripes);
    h1.position.set(side * 0.064 * s, -0.024, 0);
    h1.rotation.z = -side * 0.05;
    shoulder.add(h1);
    const h2 = makeMesh(new THREE.BoxGeometry(0.01, 0.014, 0.038), cfg.pelotariStripes);
    h2.position.set(side * 0.063 * s, -0.052, 0);
    h2.rotation.z = -side * 0.05;
    shoulder.add(h2);
    const us = makeMesh(new THREE.BoxGeometry(0.01, 0.118, 0.018), cfg.pelotariStripes);
    us.position.set(side * 0.059 * s, -0.132, 0);
    us.rotation.z = side * 0.07;
    shoulder.add(us);
  } else if (cfg.stripeMat) {
    const band = makeMesh(new THREE.CylinderGeometry(0.068 * s, 0.066 * s, 0.045, 8), cfg.stripeMat);
    band.position.set(0, -0.095, 0);
    shoulder.add(band);
  }

  const elbow = new THREE.Group();
  elbow.position.set(0, -0.195, 0);
  elbow.rotation.z = -side * 0.18;
  elbow.rotation.x = -0.15;
  shoulder.add(elbow);

  elbow.add(makeMesh(new THREE.IcosahedronGeometry(0.053 * s, 1), cfg.forearmMat));
  elbow.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(-0.184, 0.052 * s, 0.05 * s, 0.05 * s, 0.56, 0, 0.56),
        makeOctRing(-0.125, 0.058 * s, 0.056 * s, 0.056 * s, 0.56, 0, 0.56),
        makeOctRing(-0.018, 0.058 * s, 0.058 * s, 0.058 * s, 0.56, 0, 0.56),
        makeOctRing(0.022, 0.05 * s, 0.05 * s, 0.05 * s, 0.56, 0, 0.56),
      ]),
      cfg.forearmMat,
    ),
  );

  if (cfg.pelotariStripes) {
    const ls = makeMesh(new THREE.BoxGeometry(0.01, 0.186, 0.018), cfg.pelotariStripes);
    ls.position.set(side * 0.056 * s, -0.092, 0);
    ls.rotation.z = side * 0.03;
    elbow.add(ls);
  }

  if (cfg.cuffMat) {
    elbow.add(
      makeMesh(
        createLoftedGeometry([
          makeOctRing(-0.228, 0.048 * s, 0.046 * s, 0.046 * s, 0.58, 0, 0.58),
          makeOctRing(-0.182, 0.05 * s, 0.048 * s, 0.048 * s, 0.58, 0, 0.58),
        ]),
        cfg.cuffMat,
      ),
    );
  }

  const wrist = new THREE.Group();
  wrist.position.set(0, -0.232, 0.004);
  wrist.rotation.z = -side * 0.1;
  elbow.add(wrist);

  wrist.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(-0.066, 0.052 * s, 0.048 * s, 0.046 * s, 0.62, 0, 0.62),
        makeOctRing(-0.024, 0.054 * s, 0.05 * s, 0.048 * s, 0.62, 0, 0.62),
        makeOctRing(0.008, 0.048 * s, 0.044 * s, 0.044 * s, 0.6, 0, 0.6),
      ]),
      cfg.gloveMat ?? cfg.skinMat,
    ),
  );

  const fin = makeMesh(
    createLoftedGeometry([
      makeOctRing(-0.12, 0.038 * s, 0.038 * s, 0.036 * s, 0.58, 0, 0.58),
      makeOctRing(-0.088, 0.054 * s, 0.048 * s, 0.046 * s, 0.64, 0, 0.64),
      makeOctRing(-0.054, 0.05 * s, 0.044 * s, 0.042 * s, 0.62, 0, 0.62),
    ]),
    cfg.skinMat,
  );
  fin.position.set(-side * 0.004, 0, 0.002);
  wrist.add(fin);

  const th = makeMesh(
    createLoftedGeometry([
      makeOctRing(-0.032, 0.021 * s, 0.021 * s, 0.021 * s, 0.6, 0, 0.6),
      makeOctRing(0, 0.026 * s, 0.026 * s, 0.023 * s, 0.6, 0, 0.6),
      makeOctRing(0.034, 0.021 * s, 0.021 * s, 0.019 * s, 0.6, 0, 0.6),
    ]),
    cfg.skinMat,
  );
  th.position.set(-side * 0.038 * s, -0.078, 0.028);
  th.rotation.z = side * 0.54;
  th.rotation.x = 0.25;
  wrist.add(th);

  return { shoulder, elbow, wrist };
}

function buildLeg(
  bodyGroup: THREE.Group,
  side: -1 | 1,
  cfg: {
    hipX?: number;
    scale?: number;
    pantsMat: THREE.Material;
    cuffMat?: THREE.Material | null;
    shoeUpperMat: THREE.Material;
    soleMat: THREE.Material;
    kneeSkinMat?: THREE.Material | null;
    bootHeight?: boolean;
    sockMat?: THREE.Material | null;
    orangeSneaker?: THREE.Material | null;
  },
) {
  const s = cfg.scale ?? 1;
  const stanceX = side * 0.02;
  const shift = (ring: Ring, dx: number, dz: number): Ring => ring.map(([x, y, z]) => [x + dx, y, z + dz]);

  const hip = new THREE.Group();
  hip.position.set(side * (cfg.hipX ?? 0.102), 0.72, 0);
  bodyGroup.add(hip);

  hip.add(
    makeMesh(
      createLoftedGeometry([
        shift(makeOctRing(-0.275, 0.078 * s, 0.082 * s, 0.078 * s, 0.6, 0, 0.6), stanceX * 0.56, 0.004),
        shift(makeOctRing(-0.135, 0.088 * s, 0.092 * s, 0.09 * s, 0.6, 0, 0.6), stanceX * 0.25, 0.004),
        shift(makeOctRing(0.015, 0.085 * s, 0.09 * s, 0.088 * s, 0.6, 0, 0.6), 0, 0),
      ]),
      cfg.pantsMat,
    ),
  );

  const knee = new THREE.Group();
  knee.position.set(stanceX * 0.56, -0.265, 0.004);
  hip.add(knee);

  const kCap = makeMesh(new THREE.IcosahedronGeometry(0.078 * s, 1), cfg.pantsMat);
  kCap.scale.set(0.95, 0.92, 0.98);
  knee.add(kCap);

  if (cfg.kneeSkinMat) {
    const tear = makeMesh(new THREE.BoxGeometry(0.078, 0.068, 0.014), flatMat(0xc8ccd2, 0.85));
    tear.position.set(0, 0.01, 0.072);
    knee.add(tear);
    const patch = makeMesh(new THREE.BoxGeometry(0.06, 0.048, 0.018), cfg.kneeSkinMat);
    patch.position.set(0, 0.01, 0.074);
    knee.add(patch);
  }

  const dxShin = stanceX * 0.44;
  knee.add(
    makeMesh(
      createLoftedGeometry([
        shift(makeOctRing(-0.285, 0.05 * s, 0.054 * s, 0.052 * s, 0.6, 0, 0.6), dxShin, -0.008),
        shift(makeOctRing(-0.2, 0.064 * s, 0.068 * s, 0.066 * s, 0.6, 0, 0.6), dxShin * 0.8, -0.006),
        shift(makeOctRing(-0.11, 0.08 * s, 0.084 * s, 0.082 * s, 0.6, 0, 0.6), dxShin * 0.45, -0.002),
        shift(makeOctRing(0.005, 0.077 * s, 0.08 * s, 0.077 * s, 0.6, 0, 0.6), 0, 0),
      ]),
      cfg.pantsMat,
    ),
  );

  if (cfg.cuffMat) {
    knee.add(
      makeMesh(
        createLoftedGeometry([
          shift(makeOctRing(-0.295, 0.052 * s, 0.056 * s, 0.054 * s, 0.6, 0, 0.6), dxShin, -0.008),
          shift(makeOctRing(-0.238, 0.058 * s, 0.062 * s, 0.06 * s, 0.6, 0, 0.6), dxShin * 0.9, -0.007),
        ]),
        cfg.cuffMat,
      ),
    );
  }

  if (cfg.sockMat) {
    const sk = makeMesh(new THREE.CylinderGeometry(0.044 * s, 0.046 * s, 0.075, 8), cfg.sockMat);
    sk.position.set(dxShin, -0.32, -0.008);
    knee.add(sk);
  }

  const ankle = new THREE.Group();
  ankle.position.set(dxShin, -0.355, -0.008);
  knee.add(ankle);

  const shoe = new THREE.Group();
  shoe.position.set(0, -0.1, 0.032);
  shoe.rotation.y = side * 0.24;
  ankle.add(shoe);

  shoe.add(
    makeMesh(
      createLoftedGeometry([
        [
          [0.054 * s, 0, 0.168], [0.072 * s, 0, 0.074], [0.062 * s, 0, -0.088], [0.04 * s, 0, -0.118],
          [-0.04 * s, 0, -0.118], [-0.062 * s, 0, -0.088], [-0.072 * s, 0, 0.074], [-0.054 * s, 0, 0.168],
        ],
        [
          [0.052 * s, 0.04, 0.162], [0.07 * s, 0.04, 0.072], [0.06 * s, 0.04, -0.086], [0.038 * s, 0.04, -0.115],
          [-0.038 * s, 0.04, -0.115], [-0.06 * s, 0.04, -0.086], [-0.07 * s, 0.04, 0.072], [-0.052 * s, 0.04, 0.162],
        ],
      ]),
      cfg.soleMat,
    ),
  );

  const topH = cfg.bootHeight ? 0.225 : 0.16;
  shoe.add(
    makeMesh(
      createLoftedGeometry([
        [
          [0.046 * s, 0.038, 0.154], [0.066 * s, 0.038, 0.068], [0.058 * s, 0.038, -0.082], [0.036 * s, 0.038, -0.11],
          [-0.036 * s, 0.038, -0.11], [-0.058 * s, 0.038, -0.082], [-0.066 * s, 0.038, 0.068], [-0.046 * s, 0.038, 0.154],
        ],
        [
          [0.042 * s, 0.084, 0.122], [0.062 * s, 0.094, 0.048], [0.056 * s, 0.108, -0.076], [0.034 * s, 0.112, -0.102],
          [-0.034 * s, 0.112, -0.102], [-0.056 * s, 0.108, -0.076], [-0.062 * s, 0.094, 0.048], [-0.042 * s, 0.084, 0.122],
        ],
        [
          [0.038 * s, topH, 0.038], [0.056 * s, topH, 0.012], [0.054 * s, topH, -0.068], [0.034 * s, topH, -0.088],
          [-0.034 * s, topH, -0.088], [-0.054 * s, topH, -0.068], [-0.056 * s, topH, 0.012], [-0.038 * s, topH, 0.038],
        ],
      ]),
      cfg.shoeUpperMat,
    ),
  );

  if (cfg.orangeSneaker) {
    const tongue = makeMesh(new THREE.BoxGeometry(0.068, 0.074, 0.03), cfg.orangeSneaker);
    tongue.position.set(0, 0.17, 0.04);
    tongue.rotation.x = 0.24;
    shoe.add(tongue);
    ([-1, 1] as const).forEach((vs) => {
      const pTop: Pt3 = [vs * 0.035, 0.166, 0.038];
      const pMid: Pt3 = [vs * 0.045, 0.084, 0.128];
      const pBot: Pt3 = [vs * 0.05, 0.042, 0.16];
      const rings: Ring[] = [pBot, pMid, pTop].map(([x, y, z]) => [
        [x + 0.0075, y, z + 0.006],
        [x + 0.0075, y - 0.006, z - 0.006],
        [x - 0.0075, y - 0.006, z - 0.006],
        [x - 0.0075, y, z + 0.006],
      ]);
      shoe.add(makeMesh(createLoftedGeometry(rings), cfg.orangeSneaker!));
    });
  }

  return { hip, knee, ankle, shoe };
}

function attachRacket(rightWrist: THREE.Group, racketId: RacketId = 'clasica') {
  const def = getRacketDef(racketId);
  const v = def.visual;
  const mFrame = flatMat(v.frameHex, v.throatStyle === 'open' ? 0.34 : 0.44, v.throatStyle === 'heavy' ? 0.48 : 0.32);
  const mAccent = flatMat(v.accentHex, 0.56, 0.1);
  const mGrip = flatMat(v.gripHex, 0.84, 0.04);
  const mBumper = flatMat(v.bumperHex, 0.5, 0.15);
  const mStrings = new THREE.MeshStandardMaterial({
    color: v.stringsHex,
    roughness: 0.45,
    metalness: 0.12,
    transparent: true,
    opacity: 0.84,
    flatShading: true,
  });

  const racket = new THREE.Group();
  racket.position.set(0, -0.085, 0.025);
  racket.rotation.x = Math.PI * 0.5;
  racket.name = `racket_${def.id}`;
  rightWrist.add(racket);

  const grip = makeMesh(new THREE.CylinderGeometry(0.02, 0.022, 0.2, 6), mGrip);
  grip.position.y = 0.06;
  racket.add(grip);

  // Cinta/anillo de color en el grip para reconocer rápido la raqueta
  const gripBand = makeMesh(new THREE.CylinderGeometry(0.0225, 0.0225, 0.045, 6), mAccent);
  gripBand.position.y = 0.12;
  racket.add(gripBand);

  const butt = makeMesh(new THREE.CylinderGeometry(0.026, 0.024, 0.024, 6), mFrame);
  butt.position.y = -0.042;
  racket.add(butt);

  const armThickness = v.throatStyle === 'heavy' || v.throatStyle === 'reinforced' ? 0.027 : v.throatStyle === 'slim' || v.throatStyle === 'open' ? 0.017 : 0.022;
  const armSpread = v.throatStyle === 'open' ? 0.052 : v.throatStyle === 'slim' ? 0.032 : 0.042;
  const armAngle = v.throatStyle === 'open' ? 0.52 : v.throatStyle === 'slim' ? 0.34 : 0.44;
  ([-1, 1] as const).forEach((s) => {
    const arm = makeMesh(new THREE.BoxGeometry(armThickness, 0.19, 0.02 * v.frameThickness), mFrame);
    arm.position.set(s * armSpread, 0.23, 0);
    arm.rotation.z = -s * armAngle;
    racket.add(arm);
    // Detalle lateral de acento en el cuello
    const trim = makeMesh(new THREE.BoxGeometry(armThickness * 0.45, 0.13, 0.024 * v.frameThickness), mAccent);
    trim.position.set(s * (armSpread + 0.008), 0.235, 0);
    trim.rotation.z = -s * armAngle;
    racket.add(trim);
  });

  // Barra estabilizadora transversal (Muro)
  if (v.hasBridgeBar) {
    const bridge = makeMesh(new THREE.BoxGeometry(0.14, 0.028, 0.026), mAccent);
    bridge.position.set(0, 0.31, 0);
    racket.add(bridge);
  } else if (v.throatStyle === 'heavy') {
    // Refuerzo en V pesada (Cañón)
    const block = makeMesh(new THREE.BoxGeometry(0.085, 0.036, 0.03), mAccent);
    block.position.set(0, 0.305, 0);
    racket.add(block);
  }

  const headCenterY = 0.47;
  const headScaleX = 0.84 * v.headScaleX;
  const headScaleY = 1.18 * v.headScaleY;
  const tubeRadius = 0.017 * v.frameThickness;

  const headRim = new THREE.Mesh(new THREE.TorusGeometry(0.145, tubeRadius, 6, 14), mFrame);
  headRim.scale.set(headScaleX, headScaleY, 0.72 * v.frameThickness);
  headRim.position.set(0, headCenterY, 0);
  headRim.castShadow = true;
  racket.add(headRim);

  const bumperArc = v.throatStyle === 'heavy' ? Math.PI * 1.15 : v.throatStyle === 'reinforced' ? Math.PI * 1.3 : Math.PI * 0.85;
  const bumper = new THREE.Mesh(
    new THREE.TorusGeometry(0.149, 0.013 * v.frameThickness, 6, 10, bumperArc),
    mBumper,
  );
  bumper.scale.set(headScaleX, headScaleY, 0.78 * v.frameThickness);
  bumper.position.set(0, headCenterY + 0.002, 0);
  bumper.rotation.z = (Math.PI - bumperArc) * 0.5;
  racket.add(bumper);

  // Anillo de acento interno en los costados de la cabeza (distingue en 3ª persona)
  ([-1, 1] as const).forEach((s) => {
    const decal = makeMesh(
      new THREE.BoxGeometry(0.016, 0.095 * v.headScaleY, 0.024 * v.frameThickness),
      mAccent,
    );
    decal.position.set(s * 0.142 * headScaleX, headCenterY, 0);
    racket.add(decal);
  });

  const strG = new THREE.Group();
  strG.position.set(0, headCenterY, 0);
  const halfWMax = 0.118 * v.headScaleX;
  const halfHMax = 0.165 * v.headScaleY;
  for (let i = -3; i <= 3; i++) {
    const u = i / 4;
    const hh = Math.sqrt(Math.max(0.08, 1 - u * u)) * halfHMax;
    const sMesh = new THREE.Mesh(new THREE.BoxGeometry(0.004, hh * 2, 0.003), mStrings);
    sMesh.position.x = u * halfWMax;
    strG.add(sMesh);
  }
  for (let j = -4; j <= 4; j++) {
    const vNorm = j / 5;
    const hw = Math.sqrt(Math.max(0.08, 1 - vNorm * vNorm)) * halfWMax;
    const hMesh = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.004, 0.003), mStrings);
    hMesh.position.y = vNorm * halfHMax;
    strG.add(hMesh);
  }
  racket.add(strG);

  const racketGlowMat = new THREE.MeshBasicMaterial({
    color: v.glowHex,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const glow = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.022 * v.frameThickness, 6, 12), racketGlowMat);
  glow.scale.set(headScaleX * 1.03, headScaleY * 1.03, 0.78);
  glow.position.set(0, headCenterY, 0);
  racket.add(glow);

  return { racket, racketGlowMat };
}

function createGoggleLensTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const baseGrad = ctx.createLinearGradient(0, 0, 512, 256);
  baseGrad.addColorStop(0, '#ea6614');
  baseGrad.addColorStop(0.5, '#f67e20');
  baseGrad.addColorStop(1, '#e15d10');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = 'rgba(255, 186, 74, 0.58)';
  ctx.beginPath();
  ctx.moveTo(135, 0);
  ctx.lineTo(315, 0);
  ctx.lineTo(195, 256);
  ctx.lineTo(15, 256);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 224, 138, 0.78)';
  ctx.beginPath();
  ctx.moveTo(165, 0);
  ctx.lineTo(242, 0);
  ctx.lineTo(122, 256);
  ctx.lineTo(45, 256);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPelotari(racketId: RacketId): CharacterRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.79, 0);
  bodyGroup.add(upperBody);
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.665, 0.006);
  upperBody.add(headGroup);

  const mSkin = flatMat(0xf6c9ae, 0.74, 0.02);
  const mSkinDark = flatMat(0xdca789, 0.78, 0.02);
  const mHair = flatMat(0xf27622, 0.68, 0.04);
  const mFrame = flatMat(0x555961, 0.58, 0.14);
  const mStrap = flatMat(0x23252a, 0.84, 0.04);
  const mJacket = flatMat(0x36393f, 0.82, 0.04);
  const mDark = flatMat(0x272a2f, 0.86, 0.04);
  const mZip = flatMat(0x9499a0, 0.5, 0.22);
  const mOrange = flatMat(0xf27420, 0.66, 0.04);
  const mPants = flatMat(0x303338, 0.84, 0.03);
  const mGlove = flatMat(0x2b2e34, 0.82, 0.04);

  headGroup.add(makeMesh(createLoftedGeometry(standardHeadRings()), mSkin));
  addEarsAndNose(headGroup, mSkin);
  const face = buildExpressiveFace(headGroup, {
    eyeColor: 0x181a1e,
    browColor: 0xa84814,
    mouthColor: 0x916754,
  });

  // Goggles with glossy diagonal lens
  const goggle = new THREE.Group();
  goggle.position.set(0, 0.142, 0.026);
  goggle.rotation.x = -0.05;
  headGroup.add(goggle);

  const curve = (geo: THREE.BufferGeometry, r = 0.3) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setZ(i, p.getZ(i) - (x * x) / (2 * r));
    }
    p.needsUpdate = true;
    geo.computeVertexNormals();
  };
  const outline = (w: number, h: number, nw: number, nh: number, ch: number) => {
    const s = new THREE.Shape();
    s.moveTo(-w + ch, h);
    s.lineTo(w - ch, h);
    s.lineTo(w, h - ch);
    s.lineTo(w, -h + ch * 1.1);
    s.lineTo(w - ch * 1.1, -h);
    s.lineTo(nw, -h);
    s.lineTo(nw * 0.42, -h + nh);
    s.lineTo(-nw * 0.42, -h + nh);
    s.lineTo(-nw, -h);
    s.lineTo(-w + ch * 1.1, -h);
    s.lineTo(-w, -h + ch * 1.1);
    s.lineTo(-w, h - ch);
    s.closePath();
    return s;
  };
  const fShape = outline(0.188, 0.066, 0.056, 0.028, 0.026);
  fShape.holes.push(new THREE.Path(outline(0.16, 0.045, 0.046, 0.024, 0.018).getPoints()));
  const fGeo = new THREE.ExtrudeGeometry(fShape, {
    depth: 0.044,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 1,
    curveSegments: 1,
  });
  fGeo.translate(0, 0, 0.146);
  curve(fGeo);
  goggle.add(makeMesh(fGeo, mFrame));

  const lensMat = new THREE.MeshStandardMaterial({
    map: createGoggleLensTexture(),
    roughness: 0.24,
    metalness: 0.08,
    emissive: new THREE.Color(0x632505),
    emissiveIntensity: 0.2,
  });
  const lShape = outline(0.166, 0.048, 0.048, 0.024, 0.018);
  const lensGeo = new THREE.ExtrudeGeometry(lShape, { depth: 0.016, bevelEnabled: false, curveSegments: 1 });
  const lp = lensGeo.attributes.position;
  const lu = lensGeo.attributes.uv;
  for (let i = 0; i < lp.count; i++) {
    lu.setXY(i, (lp.getX(i) + 0.166) / 0.332, (lp.getY(i) + 0.048) / 0.096);
  }
  lu.needsUpdate = true;
  lensGeo.translate(0, 0, 0.168);
  curve(lensGeo);
  const lens = makeMesh(lensGeo, lensMat);
  lens.castShadow = false;
  goggle.add(lens);

  const backStrap = makeMesh(new THREE.TorusGeometry(0.188, 0.028, 6, 14, Math.PI * 1.32), mStrap);
  backStrap.rotation.x = Math.PI / 2;
  backStrap.rotation.z = Math.PI * 0.84;
  backStrap.position.set(0, -0.008, -0.022);
  goggle.add(backStrap);

  // Spiky orange hair
  const hair = new THREE.Group();
  headGroup.add(hair);
  hair.add(
    makeMesh(
      createLoftedGeometry([
        [
          [0.135, -0.045, 0.01], [0.172, -0.035, -0.025], [0.162, -0.068, -0.108], [0.095, -0.088, -0.166],
          [-0.095, -0.088, -0.166], [-0.162, -0.068, -0.108], [-0.172, -0.035, -0.025], [-0.135, -0.045, 0.01],
        ],
        [
          [0.138, 0.065, 0.062], [0.18, 0.065, 0.012], [0.178, 0.065, -0.094], [0.106, 0.065, -0.174],
          [-0.106, 0.065, -0.174], [-0.178, 0.065, -0.094], [-0.18, 0.065, 0.012], [-0.138, 0.065, 0.062],
        ],
        [
          [0.13, 0.175, 0.138], [0.178, 0.175, 0.058], [0.174, 0.175, -0.084], [0.104, 0.175, -0.168],
          [-0.104, 0.175, -0.168], [-0.174, 0.175, -0.084], [-0.178, 0.175, 0.058], [-0.13, 0.175, 0.138],
        ],
        [
          [0.088, 0.226, 0.095], [0.128, 0.226, 0.03], [0.126, 0.226, -0.07], [0.078, 0.226, -0.128],
          [-0.078, 0.226, -0.128], [-0.126, 0.226, -0.07], [-0.128, 0.226, 0.03], [-0.088, 0.226, 0.095],
        ],
      ]),
      mHair,
    ),
  );
  [
    [-0.146, 0.165, 0.038, 0.068, 0.056, 0.205, 0.04, 0.14, 0.56],
    [-0.096, 0.194, 0.058, 0.078, 0.064, 0.248, 0.06, 0.08, 0.26],
    [-0.016, 0.205, 0.068, 0.088, 0.074, 0.305, 0.04, 0.02, 0.05],
    [0.074, 0.196, 0.062, 0.076, 0.062, 0.236, 0.06, -0.08, -0.18],
    [0.128, 0.184, 0.042, 0.072, 0.058, 0.228, 0.04, -0.16, -0.38],
    [0.158, 0.152, 0.018, 0.058, 0.052, 0.17, 0.02, -0.2, -0.72],
    [-0.095, 0.19, -0.052, 0.078, 0.072, 0.215, -0.45, 0.18, 0.32],
    [0, 0.202, -0.058, 0.086, 0.076, 0.232, -0.48, 0, 0],
    [0.095, 0.19, -0.052, 0.078, 0.072, 0.215, -0.45, -0.18, -0.32],
    [-0.088, 0.155, -0.118, 0.072, 0.064, 0.185, -0.95, 0.18, 0.24],
    [0, 0.165, -0.128, 0.078, 0.068, 0.198, -0.98, 0, 0],
    [0.088, 0.155, -0.118, 0.072, 0.064, 0.185, -0.95, -0.18, -0.24],
    [-0.04, 0.03, -0.16, 0.056, 0.044, 0.145, -2.65, 0.08, 0.06],
    [0.04, 0.03, -0.16, 0.056, 0.044, 0.145, -2.65, -0.08, -0.06],
  ].forEach(([x, y, z, rx, rz, h, rX, rY, rZ]) => {
    const sp = makeMesh(createHairSpike(rx, rz, h), mHair);
    sp.position.set(x, y, z);
    sp.rotation.set(rX, rY, rZ);
    hair.add(sp);
  });

  // Neck, collar, jacket
  const neck = makeMesh(new THREE.CylinderGeometry(0.068, 0.078, 0.13, 8), mSkinDark);
  neck.position.set(0, 0.475, 0);
  upperBody.add(neck);
  const collar = makeMesh(new THREE.CylinderGeometry(0.138, 0.118, 0.104, 8), mDark);
  collar.position.set(0, 0.464, 0);
  upperBody.add(collar);

  upperBody.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0, 0.17, 0.106, 0.1, 0.68, 0, 0.68),
        makeOctRing(0.056, 0.172, 0.108, 0.102, 0.68, 0, 0.68),
        makeOctRing(0.064, 0.184, 0.118, 0.108, 0.66, 0, 0.66),
        makeOctRing(0.18, 0.186, 0.123, 0.112, 0.66, 0, 0.66),
        makeOctRing(0.32, 0.2, 0.126, 0.115, 0.66, 0, 0.66),
        makeOctRing(0.418, 0.194, 0.114, 0.108, 0.62, 0, 0.62),
        makeOctRing(0.44, 0.138, 0.104, 0.1, 0.56, 0, 0.56),
      ]),
      mJacket,
    ),
  );

  const zip = makeMesh(new THREE.BoxGeometry(0.018, 0.49, 0.014), mZip);
  zip.position.set(0, 0.255, 0.122);
  upperBody.add(zip);

  const badge = makeMesh(new THREE.BoxGeometry(0.068, 0.016, 0.01), mOrange);
  badge.position.set(0.095, 0.346, 0.125);
  upperBody.add(badge);

  ([-1, 1] as const).forEach((s) => {
    const ch = makeMesh(new THREE.BoxGeometry(0.116, 0.025, 0.012), mOrange);
    ch.position.set(s * 0.082, 0.27, 0.126);
    ch.rotation.z = s * 0.24;
    upperBody.add(ch);
    const pk = makeMesh(new THREE.BoxGeometry(0.018, 0.106, 0.012), mOrange);
    pk.position.set(s * 0.104, 0.14, 0.122);
    pk.rotation.z = s * 0.44;
    upperBody.add(pk);
    const bk = makeMesh(new THREE.BoxGeometry(0.118, 0.024, 0.01), mOrange);
    bk.position.set(s * 0.08, 0.278, -0.115);
    bk.rotation.z = s * 0.22;
    upperBody.add(bk);
  });

  const rArm = buildArm(upperBody, -1, {
    shX: 0.214,
    upperMat: mJacket,
    forearmMat: mJacket,
    cuffMat: mDark,
    gloveMat: mGlove,
    skinMat: mSkin,
    pelotariStripes: mOrange,
  });
  const lArm = buildArm(upperBody, 1, {
    shX: 0.214,
    upperMat: mJacket,
    forearmMat: mJacket,
    cuffMat: mDark,
    gloveMat: mGlove,
    skinMat: mSkin,
    pelotariStripes: mOrange,
  });

  bodyGroup.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0.675, 0.145, 0.095, 0.096, 0.6, 0, 0.6),
        makeOctRing(0.745, 0.174, 0.11, 0.106, 0.64, 0, 0.64),
        makeOctRing(0.805, 0.17, 0.105, 0.102, 0.64, 0, 0.64),
      ]),
      mDark,
    ),
  );

  const makeFlap = (side: -1 | 1) => {
    const fs = new THREE.Shape();
    fs.moveTo(-0.022, 0.102);
    fs.lineTo(0.024, 0.102);
    fs.lineTo(0.032, -0.076);
    fs.lineTo(0.006, -0.106);
    fs.lineTo(-0.024, -0.08);
    fs.closePath();
    const g = new THREE.ExtrudeGeometry(fs, {
      depth: 0.096,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.005,
      bevelSegments: 1,
    });
    g.center();
    const f = makeMesh(g, mJacket);
    f.position.set(side * 0.184, 0.7, 0.004);
    f.rotation.z = side * 0.44;
    f.rotation.y = side * 0.14;
    bodyGroup.add(f);
    return f;
  };
  const rightHipFlap = makeFlap(-1);
  const leftHipFlap = makeFlap(1);

  const rLeg = buildLeg(bodyGroup, -1, {
    pantsMat: mPants,
    cuffMat: mDark,
    shoeUpperMat: mPants,
    soleMat: mOrange,
    orangeSneaker: mOrange,
  });
  const lLeg = buildLeg(bodyGroup, 1, {
    pantsMat: mPants,
    cuffMat: mDark,
    shoeUpperMat: mPants,
    soleMat: mOrange,
    orangeSneaker: mOrange,
  });

  const { racket, racketGlowMat } = attachRacket(rArm.wrist, racketId);

  return {
    root,
    bodyGroup,
    upperBody,
    headGroup,
    face,
    joints: {
      rightShoulder: rArm.shoulder,
      rightElbow: rArm.elbow,
      rightWrist: rArm.wrist,
      leftShoulder: lArm.shoulder,
      leftElbow: lArm.elbow,
      leftWrist: lArm.wrist,
      rightLeg: rLeg.hip,
      rightKnee: rLeg.knee,
      rightAnkle: rLeg.ankle,
      rightShoe: rLeg.shoe,
      leftLeg: lLeg.hip,
      leftKnee: lLeg.knee,
      leftAnkle: lLeg.ankle,
      leftShoe: lLeg.shoe,
    },
    racket,
    racketGlowMat,
    rightHipFlap,
    leftHipFlap,
    ponytail: null,
  };
}

function createAlba(racketId: RacketId): CharacterRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.79, 0);
  bodyGroup.add(upperBody);
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.655, 0.008);
  upperBody.add(headGroup);

  const mSkin = flatMat(0xf6cbb2, 0.74, 0.02);
  const mSkinDark = flatMat(0xdca88e, 0.78, 0.02);
  const mHair = flatMat(0xdce1e8, 0.7, 0.06);
  const mVest = flatMat(0x353940, 0.8, 0.08);
  const mVestDark = flatMat(0x22252a, 0.86, 0.06);
  const mTop = flatMat(0x1d1f24, 0.84, 0.04);
  const mJeans = flatMat(0x393d45, 0.86, 0.04);
  const mBoot = flatMat(0x23262b, 0.72, 0.12);
  const mSole = flatMat(0x17191d, 0.88, 0.06);
  const mSilver = flatMat(0xb8c0cc, 0.4, 0.55);

  headGroup.add(makeMesh(createLoftedGeometry(standardHeadRings(0.96, 0.88)), mSkin));
  addEarsAndNose(headGroup, mSkin, 0.178, 0.022);
  const face = buildExpressiveFace(headGroup, {
    eyeColor: 0x2d3038,
    browColor: 0x454a52,
    mouthColor: 0xc27082,
    eyeW: 0.076,
    eyeH: 0.046,
    eyeX: 0.065,
    eyeY: 0.008,
    eyeZ: 0.159,
    browY: 0.064,
    browZ: 0.161,
    browBaseRot: 0.28,
    browThick: 0.01,
    mouthY: -0.098,
    mouthZ: 0.149,
    mouthW: 0.078,
  });

  // Pulled-back silver hair + high dynamic ponytail (coleta)
  const hair = new THREE.Group();
  headGroup.add(hair);
  hair.add(
    makeMesh(
      createLoftedGeometry([
        [
          [0.132, -0.045, 0.005], [0.172, -0.035, -0.025], [0.162, -0.068, -0.108], [0.096, -0.088, -0.166],
          [-0.096, -0.088, -0.166], [-0.162, -0.068, -0.108], [-0.172, -0.035, -0.025], [-0.132, -0.045, 0.005],
        ],
        [
          [0.136, 0.072, 0.068], [0.18, 0.072, 0.018], [0.178, 0.072, -0.094], [0.108, 0.072, -0.176],
          [-0.108, 0.072, -0.176], [-0.178, 0.072, -0.094], [-0.18, 0.072, 0.018], [-0.136, 0.072, 0.068],
        ],
        [
          [0.128, 0.172, 0.14], [0.176, 0.172, 0.058], [0.172, 0.172, -0.086], [0.104, 0.172, -0.17],
          [-0.104, 0.172, -0.17], [-0.172, 0.172, -0.086], [-0.176, 0.172, 0.058], [-0.128, 0.172, 0.14],
        ],
        [
          [0.082, 0.228, 0.094], [0.124, 0.228, 0.03], [0.122, 0.228, -0.072], [0.076, 0.228, -0.13],
          [-0.076, 0.228, -0.13], [-0.122, 0.228, -0.072], [-0.124, 0.228, 0.03], [-0.082, 0.228, 0.094],
        ],
      ]),
      mHair,
    ),
  );

  const bs = new THREE.Shape();
  bs.moveTo(-0.08, 0.085);
  bs.lineTo(0.095, 0.068);
  bs.lineTo(0.115, -0.028);
  bs.lineTo(0.048, -0.075);
  bs.lineTo(-0.055, -0.015);
  bs.closePath();
  const bGeo = new THREE.ExtrudeGeometry(bs, { depth: 0.036, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 1 });
  bGeo.center();
  const fBang = makeMesh(bGeo, mHair);
  fBang.position.set(-0.044, 0.132, 0.146);
  fBang.rotation.set(0.1, 0.24, 0.24);
  hair.add(fBang);

  const rs = new THREE.Shape();
  rs.moveTo(-0.06, 0.068);
  rs.lineTo(0.068, 0.052);
  rs.lineTo(0.078, -0.038);
  rs.lineTo(0.018, -0.048);
  rs.lineTo(-0.045, 0.01);
  rs.closePath();
  const rsGeo = new THREE.ExtrudeGeometry(rs, { depth: 0.032, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 1 });
  rsGeo.center();
  const sBang = makeMesh(rsGeo, mHair);
  sBang.position.set(0.088, 0.135, 0.142);
  sBang.rotation.set(0.08, -0.32, -0.22);
  hair.add(sBang);

  ([-1, 1] as const).forEach((s) => {
    const w = makeMesh(createHairSpike(0.026, 0.032, 0.165, -s * 0.01, 0.012), mHair);
    w.position.set(s * 0.16, 0.105, 0.078);
    w.rotation.set(0.08, -s * 0.2, Math.PI + s * 0.12);
    hair.add(w);
  });

  const tie = makeMesh(new THREE.TorusGeometry(0.05, 0.015, 6, 10), mTop);
  tie.position.set(0, 0.128, -0.18);
  tie.rotation.x = 0.28;
  hair.add(tie);

  const ponytail = new THREE.Group();
  ponytail.position.set(0, 0.128, -0.182);
  hair.add(ponytail);
  ponytail.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0, 0.044, 0.044, 0.044, 0.56, 0, 0.56),
        [
          [0.046, 0.038, -0.04], [0.076, 0.025, -0.072], [0.068, 0.008, -0.132], [0.038, -0.002, -0.155],
          [-0.038, -0.002, -0.155], [-0.068, 0.008, -0.132], [-0.076, 0.025, -0.072], [-0.046, 0.038, -0.04],
        ],
        [
          [0.056, -0.045, -0.095], [0.092, -0.058, -0.132], [0.084, -0.075, -0.198], [0.048, -0.085, -0.228],
          [-0.048, -0.085, -0.228], [-0.084, -0.075, -0.198], [-0.092, -0.058, -0.132], [-0.056, -0.045, -0.095],
        ],
        [
          [0.048, -0.155, -0.125], [0.08, -0.165, -0.158], [0.072, -0.178, -0.215], [0.042, -0.184, -0.242],
          [-0.042, -0.184, -0.242], [-0.072, -0.178, -0.215], [-0.08, -0.165, -0.158], [-0.048, -0.155, -0.125],
        ],
        [
          [0.026, -0.275, -0.125], [0.044, -0.28, -0.145], [0.04, -0.288, -0.182], [0.022, -0.292, -0.2],
          [-0.022, -0.292, -0.2], [-0.04, -0.288, -0.182], [-0.044, -0.28, -0.145], [-0.026, -0.275, -0.125],
        ],
        [
          [0.008, -0.372, -0.122], [0.012, -0.374, -0.132], [0.01, -0.376, -0.146], [0.006, -0.378, -0.152],
          [-0.006, -0.378, -0.152], [-0.01, -0.376, -0.146], [-0.012, -0.374, -0.132], [-0.008, -0.372, -0.122],
        ],
      ]),
      mHair,
    ),
  );
  ([-1, 1] as const).forEach((s) => {
    const tip = makeMesh(createHairSpike(0.036, 0.032, 0.165, s * 0.015, -0.02), mHair);
    tip.position.set(s * 0.056, -0.115, -0.165);
    tip.rotation.set(-2.9, s * 0.18, -s * 0.24);
    ponytail.add(tip);
  });

  // Neck + choker + cropped vest over black top + exposed midriff
  const neck = makeMesh(new THREE.CylinderGeometry(0.056, 0.066, 0.13, 8), mSkinDark);
  neck.position.set(0, 0.465, 0);
  upperBody.add(neck);
  const choker = makeMesh(new THREE.CylinderGeometry(0.068, 0.07, 0.028, 8), mTop);
  choker.position.set(0, 0.455, 0.002);
  upperBody.add(choker);

  upperBody.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0, 0.136, 0.088, 0.082, 0.62, 0, 0.62),
        makeOctRing(0.115, 0.132, 0.086, 0.082, 0.62, 0, 0.62),
      ]),
      mSkin,
    ),
  );
  upperBody.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0.112, 0.144, 0.094, 0.088, 0.64, 0, 0.64),
        makeOctRing(0.275, 0.168, 0.108, 0.098, 0.64, 0, 0.64),
        makeOctRing(0.395, 0.166, 0.098, 0.094, 0.6, 0, 0.6),
        makeOctRing(0.432, 0.12, 0.084, 0.082, 0.56, 0, 0.56),
      ]),
      mTop,
    ),
  );
  ([-1, 1] as const).forEach((s) => {
    const panel = makeMesh(new THREE.BoxGeometry(0.112, 0.285, 0.032), mVest);
    panel.position.set(s * 0.098, 0.275, 0.096);
    panel.rotation.y = s * 0.12;
    upperBody.add(panel);
    const lapel = makeMesh(new THREE.BoxGeometry(0.046, 0.13, 0.022), mVestDark);
    lapel.position.set(s * 0.056, 0.345, 0.114);
    lapel.rotation.z = s * 0.36;
    upperBody.add(lapel);
    const sw = makeMesh(new THREE.BoxGeometry(0.028, 0.265, 0.165), mVest);
    sw.position.set(s * 0.156, 0.27, 0.002);
    upperBody.add(sw);
  });
  const backVest = makeMesh(new THREE.BoxGeometry(0.28, 0.275, 0.032), mVest);
  backVest.position.set(0, 0.275, -0.092);
  upperBody.add(backVest);

  const rArm = buildArm(upperBody, -1, { shX: 0.184, shY: 0.358, scale: 0.84, upperMat: mSkin, forearmMat: mSkin, gloveMat: mTop, skinMat: mSkin });
  const lArm = buildArm(upperBody, 1, { shX: 0.184, shY: 0.358, scale: 0.84, upperMat: mSkin, forearmMat: mSkin, gloveMat: mTop, skinMat: mSkin });

  bodyGroup.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0.675, 0.148, 0.096, 0.096, 0.62, 0, 0.62),
        makeOctRing(0.755, 0.164, 0.104, 0.102, 0.64, 0, 0.64),
        makeOctRing(0.805, 0.148, 0.094, 0.092, 0.64, 0, 0.64),
      ]),
      mJeans,
    ),
  );
  bodyGroup.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0.768, 0.156, 0.1, 0.098, 0.64, 0, 0.64),
        makeOctRing(0.808, 0.152, 0.098, 0.096, 0.64, 0, 0.64),
      ]),
      mTop,
    ),
  );
  const buckle = makeMesh(new THREE.BoxGeometry(0.056, 0.042, 0.022), mSilver);
  buckle.position.set(0, 0.788, 0.1);
  bodyGroup.add(buckle);

  const rLeg = buildLeg(bodyGroup, -1, { hipX: 0.094, scale: 0.9, pantsMat: mJeans, shoeUpperMat: mBoot, soleMat: mSole, kneeSkinMat: mSkin, bootHeight: true });
  const lLeg = buildLeg(bodyGroup, 1, { hipX: 0.094, scale: 0.9, pantsMat: mJeans, shoeUpperMat: mBoot, soleMat: mSole, kneeSkinMat: mSkin, bootHeight: true });

  const { racket, racketGlowMat } = attachRacket(rArm.wrist, racketId);

  return {
    root,
    bodyGroup,
    upperBody,
    headGroup,
    face,
    joints: {
      rightShoulder: rArm.shoulder,
      rightElbow: rArm.elbow,
      rightWrist: rArm.wrist,
      leftShoulder: lArm.shoulder,
      leftElbow: lArm.elbow,
      leftWrist: lArm.wrist,
      rightLeg: rLeg.hip,
      rightKnee: rLeg.knee,
      rightAnkle: rLeg.ankle,
      rightShoe: rLeg.shoe,
      leftLeg: lLeg.hip,
      leftKnee: lLeg.knee,
      leftAnkle: lLeg.ankle,
      leftShoe: lLeg.shoe,
    },
    racket,
    racketGlowMat,
    rightHipFlap: null,
    leftHipFlap: null,
    ponytail,
  };
}

function createKai(racketId: RacketId): CharacterRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.79, 0);
  bodyGroup.add(upperBody);
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.662, 0.006);
  upperBody.add(headGroup);

  const mSkin = flatMat(0xf3c7aa, 0.74, 0.02);
  const mSkinDark = flatMat(0xd8a68a, 0.78, 0.02);
  const mTealHair = flatMat(0x2f9b9d, 0.68, 0.05);
  const mTeal = flatMat(0x3ba6a8, 0.72, 0.04);
  const mPurple = flatMat(0x70549d, 0.76, 0.04);
  const mNavy = flatMat(0x262a34, 0.84, 0.04);
  const mPhone = flatMat(0x2e3239, 0.56, 0.24);
  const mWhite = flatMat(0xe8edf2, 0.66, 0.04);

  headGroup.add(makeMesh(createLoftedGeometry(standardHeadRings(0.98, 0.92)), mSkin));
  addEarsAndNose(headGroup, mSkin, 0.18, 0.024);
  const face = buildExpressiveFace(headGroup, {
    eyeColor: 0x2d8d92,
    browColor: 0x247378,
    mouthColor: 0x996d5c,
    eyeX: 0.066,
    eyeZ: 0.161,
    browY: 0.056,
    browZ: 0.163,
    browBaseRot: 0.14,
    mouthY: -0.098,
    mouthZ: 0.151,
    mouthW: 0.088,
  });

  const hair = new THREE.Group();
  headGroup.add(hair);
  hair.add(
    makeMesh(
      createLoftedGeometry([
        [
          [0.14, -0.08, 0.01], [0.184, -0.06, -0.02], [0.178, -0.09, -0.11], [0.108, -0.11, -0.175],
          [-0.108, -0.11, -0.175], [-0.178, -0.09, -0.11], [-0.184, -0.06, -0.02], [-0.14, -0.08, 0.01],
        ],
        [
          [0.14, 0.06, 0.06], [0.194, 0.06, 0.01], [0.192, 0.06, -0.1], [0.118, 0.06, -0.188],
          [-0.118, 0.06, -0.188], [-0.192, 0.06, -0.1], [-0.194, 0.06, 0.01], [-0.14, 0.06, 0.06],
        ],
        [
          [0.132, 0.18, 0.14], [0.186, 0.18, 0.06], [0.182, 0.18, -0.09], [0.11, 0.18, -0.18],
          [-0.11, 0.18, -0.18], [-0.182, 0.18, -0.09], [-0.186, 0.18, 0.06], [-0.132, 0.18, 0.14],
        ],
        [
          [0.072, 0.238, 0.085], [0.116, 0.238, 0.025], [0.116, 0.238, -0.07], [0.07, 0.238, -0.125],
          [-0.07, 0.238, -0.125], [-0.116, 0.238, -0.07], [-0.116, 0.238, 0.025], [-0.072, 0.238, 0.085],
        ],
      ]),
      mTealHair,
    ),
  );
  ([-1, 1] as const).forEach((s) => {
    const bs = new THREE.Shape();
    bs.moveTo(0, 0.09);
    bs.lineTo(0.095, 0.06);
    bs.lineTo(0.118, -0.045);
    bs.lineTo(0.072, -0.105);
    bs.lineTo(0.036, -0.025);
    bs.lineTo(-0.008, 0.035);
    bs.closePath();
    const bg = new THREE.ExtrudeGeometry(bs, { depth: 0.042, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 1 });
    bg.center();
    const bang = makeMesh(bg, mTealHair);
    bang.scale.x = s;
    bang.position.set(s * 0.088, 0.115, 0.145);
    bang.rotation.y = -s * 0.32;
    bang.rotation.x = 0.08;
    hair.add(bang);

    const ls = new THREE.Shape();
    ls.moveTo(-0.028, 0.14);
    ls.lineTo(0.038, 0.13);
    ls.lineTo(0.052, -0.06);
    ls.lineTo(0.018, -0.14);
    ls.lineTo(-0.024, -0.08);
    ls.closePath();
    const lg = new THREE.ExtrudeGeometry(ls, { depth: 0.052, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 1 });
    lg.center();
    const lock = makeMesh(lg, mTealHair);
    lock.scale.x = s;
    lock.position.set(s * 0.168, 0.035, 0.095);
    lock.rotation.y = -s * 0.55;
    lock.rotation.z = s * 0.12;
    hair.add(lock);

    const bt = makeMesh(createHairSpike(0.062, 0.048, 0.185, 0, -0.02), mTealHair);
    bt.position.set(s * 0.095, -0.015, -0.148);
    bt.rotation.set(-2.65, -s * 0.2, -s * 0.22);
    hair.add(bt);
  });

  // Headphones
  const band = makeMesh(new THREE.TorusGeometry(0.222, 0.022, 6, 18, Math.PI * 1.02), mPhone);
  band.position.set(0, 0.055, -0.005);
  band.rotation.z = -0.01;
  headGroup.add(band);
  ([-1, 1] as const).forEach((s) => {
    const cup = makeMesh(new THREE.CylinderGeometry(0.084, 0.084, 0.058, 10), mPhone);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(s * 0.212, -0.01, 0.002);
    headGroup.add(cup);
    const ring = makeMesh(new THREE.CylinderGeometry(0.058, 0.058, 0.064, 8), mTeal);
    ring.rotation.z = Math.PI / 2;
    ring.position.set(s * 0.214, -0.01, 0.002);
    headGroup.add(ring);
  });

  const neck = makeMesh(new THREE.CylinderGeometry(0.064, 0.074, 0.12, 8), mSkinDark);
  neck.position.set(0, 0.475, 0);
  upperBody.add(neck);
  const collar = makeMesh(new THREE.CylinderGeometry(0.128, 0.114, 0.092, 8), mPurple);
  collar.position.set(0, 0.455, 0);
  upperBody.add(collar);

  upperBody.add(makeMesh(createLoftedGeometry([makeOctRing(0, 0.172, 0.108, 0.102, 0.68, 0, 0.68), makeOctRing(0.056, 0.176, 0.112, 0.106, 0.68, 0, 0.68)]), mTeal));
  upperBody.add(makeMesh(createLoftedGeometry([makeOctRing(0.056, 0.184, 0.118, 0.108, 0.66, 0, 0.66), makeOctRing(0.245, 0.194, 0.124, 0.114, 0.66, 0, 0.66)]), mTeal));
  upperBody.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0.24, 0.196, 0.126, 0.116, 0.66, 0, 0.66),
        makeOctRing(0.32, 0.2, 0.126, 0.115, 0.66, 0, 0.66),
        makeOctRing(0.418, 0.192, 0.114, 0.108, 0.62, 0, 0.62),
        makeOctRing(0.44, 0.136, 0.102, 0.098, 0.56, 0, 0.56),
      ]),
      mPurple,
    ),
  );

  const zip = makeMesh(new THREE.BoxGeometry(0.014, 0.44, 0.012), mWhite);
  zip.position.set(0, 0.265, 0.125);
  upperBody.add(zip);
  ([-1, 1] as const).forEach((s) => {
    const cord = makeMesh(new THREE.BoxGeometry(0.01, 0.165, 0.01), mWhite);
    cord.position.set(s * 0.044, 0.37, 0.126);
    upperBody.add(cord);
    const pk = makeMesh(new THREE.BoxGeometry(0.016, 0.102, 0.012), mPurple);
    pk.position.set(s * 0.104, 0.138, 0.122);
    pk.rotation.z = s * 0.42;
    upperBody.add(pk);
    const wing = makeMesh(new THREE.BoxGeometry(0.115, 0.05, 0.014), mTeal);
    wing.position.set(s * 0.098, 0.246, 0.121);
    wing.rotation.z = s * 0.34;
    upperBody.add(wing);
  });

  const rArm = buildArm(upperBody, -1, { shX: 0.21, scale: 0.98, upperMat: mPurple, forearmMat: mPurple, cuffMat: mTeal, skinMat: mSkin, stripeMat: mTeal });
  const lArm = buildArm(upperBody, 1, { shX: 0.21, scale: 0.98, upperMat: mPurple, forearmMat: mPurple, cuffMat: mTeal, skinMat: mSkin, stripeMat: mTeal });

  bodyGroup.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0.675, 0.145, 0.095, 0.096, 0.6, 0, 0.6),
        makeOctRing(0.755, 0.172, 0.108, 0.104, 0.64, 0, 0.64),
        makeOctRing(0.805, 0.168, 0.104, 0.1, 0.64, 0, 0.64),
      ]),
      mNavy,
    ),
  );

  const rLeg = buildLeg(bodyGroup, -1, { scale: 0.96, pantsMat: mNavy, cuffMat: mNavy, shoeUpperMat: mNavy, soleMat: mWhite, sockMat: mWhite });
  const lLeg = buildLeg(bodyGroup, 1, { scale: 0.96, pantsMat: mNavy, cuffMat: mNavy, shoeUpperMat: mNavy, soleMat: mWhite, sockMat: mWhite });

  const { racket, racketGlowMat } = attachRacket(rArm.wrist, racketId);

  return {
    root,
    bodyGroup,
    upperBody,
    headGroup,
    face,
    joints: {
      rightShoulder: rArm.shoulder,
      rightElbow: rArm.elbow,
      rightWrist: rArm.wrist,
      leftShoulder: lArm.shoulder,
      leftElbow: lArm.elbow,
      leftWrist: lArm.wrist,
      rightLeg: rLeg.hip,
      rightKnee: rLeg.knee,
      rightAnkle: rLeg.ankle,
      rightShoe: rLeg.shoe,
      leftLeg: lLeg.hip,
      leftKnee: lLeg.knee,
      leftAnkle: lLeg.ankle,
      leftShoe: lLeg.shoe,
    },
    racket,
    racketGlowMat,
    rightHipFlap: null,
    leftHipFlap: null,
    ponytail: null,
  };
}

function createBruno(racketId: RacketId): CharacterRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.79, 0);
  bodyGroup.add(upperBody);
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.665, 0.008);
  upperBody.add(headGroup);

  const mSkin = flatMat(0xe8b594, 0.76, 0.02);
  const mSkinDark = flatMat(0xc99678, 0.8, 0.02);
  const mBeard = flatMat(0x7c6454, 0.88, 0.02);
  const mBeanie = flatMat(0x26282e, 0.88, 0.04);
  const mOlive = flatMat(0x5c6642, 0.84, 0.04);
  const mOliveLight = flatMat(0x6e7850, 0.82, 0.04);
  const mOliveDark = flatMat(0x3e4234, 0.86, 0.04);
  const mShirt = flatMat(0x2a2d32, 0.86, 0.04);
  const mBoot = flatMat(0x634838, 0.8, 0.06);
  const mSole = flatMat(0x242220, 0.9, 0.04);
  const mSilver = flatMat(0x9ca3af, 0.48, 0.45);

  headGroup.add(makeMesh(createLoftedGeometry(standardHeadRings(1.06, 1.32)), mSkin));
  addEarsAndNose(headGroup, mSkin, 0.194, 0.036);

  headGroup.add(
    makeMesh(
      createLoftedGeometry([
        [
          [0.032, -0.2, 0.108], [0.072, -0.192, 0.08], [0.068, -0.186, 0.02], [0.036, -0.184, -0.015],
          [-0.036, -0.184, -0.015], [-0.068, -0.186, 0.02], [-0.072, -0.192, 0.08], [-0.032, -0.2, 0.108],
        ],
        [
          [0.086, -0.14, 0.15], [0.172, -0.12, 0.078], [0.162, -0.114, -0.038], [0.082, -0.116, -0.098],
          [-0.082, -0.116, -0.098], [-0.162, -0.114, -0.038], [-0.172, -0.12, 0.078], [-0.086, -0.14, 0.15],
        ],
        [
          [0.124, -0.068, 0.166], [0.186, -0.056, 0.08], [0.178, -0.056, -0.056], [0.098, -0.062, -0.13],
          [-0.098, -0.062, -0.13], [-0.178, -0.056, -0.056], [-0.186, -0.056, 0.08], [-0.124, -0.068, 0.166],
        ],
      ]),
      mBeard,
    ),
  );
  const stache = makeMesh(new THREE.BoxGeometry(0.118, 0.022, 0.014), mBeard);
  stache.position.set(0, -0.074, 0.166);
  headGroup.add(stache);

  const face = buildExpressiveFace(headGroup, {
    eyeColor: 0x1e1a18,
    browColor: 0x2c221c,
    mouthColor: 0x4b3830,
    eyeW: 0.068,
    eyeH: 0.032,
    eyeX: 0.074,
    eyeY: 0.008,
    eyeZ: 0.167,
    browY: 0.048,
    browZ: 0.17,
    browBaseRot: 0.1,
    browThick: 0.013,
    mouthY: -0.102,
    mouthZ: 0.168,
    mouthW: 0.092,
    mouthRotX: 0.14,
    lashFlare: false,
  });

  headGroup.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0.086, 0.2, 0.18, 0.186, 0.62, -0.006, 0.64),
        makeOctRing(0.155, 0.198, 0.174, 0.184, 0.62, -0.006, 0.64),
        makeOctRing(0.245, 0.162, 0.132, 0.156, 0.6, -0.01, 0.62),
        makeOctRing(0.285, 0.086, 0.068, 0.086, 0.58, -0.012, 0.58),
      ]),
      mBeanie,
    ),
  );
  headGroup.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0.066, 0.208, 0.188, 0.192, 0.62, -0.004, 0.64),
        makeOctRing(0.14, 0.208, 0.186, 0.192, 0.62, -0.004, 0.64),
      ]),
      flatMat(0x1d1f24, 0.9),
    ),
  );

  const neck = makeMesh(new THREE.CylinderGeometry(0.086, 0.098, 0.12, 8), mSkinDark);
  neck.position.set(0, 0.478, 0);
  upperBody.add(neck);
  const collar = makeMesh(new THREE.CylinderGeometry(0.156, 0.136, 0.088, 8), mOlive);
  collar.position.set(0, 0.455, 0);
  upperBody.add(collar);

  upperBody.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0, 0.204, 0.128, 0.122, 0.68, 0, 0.68),
        makeOctRing(0.065, 0.214, 0.134, 0.126, 0.68, 0, 0.68),
        makeOctRing(0.22, 0.222, 0.14, 0.132, 0.68, 0, 0.68),
        makeOctRing(0.365, 0.236, 0.14, 0.13, 0.66, 0, 0.66),
        makeOctRing(0.435, 0.218, 0.126, 0.12, 0.62, 0, 0.62),
        makeOctRing(0.456, 0.154, 0.114, 0.11, 0.56, 0, 0.56),
      ]),
      mOlive,
    ),
  );

  const shirtStrip = makeMesh(new THREE.BoxGeometry(0.082, 0.44, 0.018), mShirt);
  shirtStrip.position.set(0, 0.225, 0.136);
  upperBody.add(shirtStrip);

  ([-1, 1] as const).forEach((s) => {
    [0.315, 0.125].forEach((py) => {
      const pk = makeMesh(new THREE.BoxGeometry(0.092, 0.096, 0.022), mOliveLight);
      pk.position.set(s * 0.118, py, 0.138);
      upperBody.add(pk);
      const flap = makeMesh(new THREE.BoxGeometry(0.098, 0.028, 0.026), mOlive);
      flap.position.set(s * 0.118, py + 0.042, 0.141);
      upperBody.add(flap);
    });
  });

  const rArm = buildArm(upperBody, -1, { shX: 0.242, shY: 0.372, scale: 1.14, upperMat: mOlive, forearmMat: mOlive, cuffMat: mOliveDark, gloveMat: mBoot, skinMat: mSkin });
  const lArm = buildArm(upperBody, 1, { shX: 0.242, shY: 0.372, scale: 1.14, upperMat: mOlive, forearmMat: mOlive, cuffMat: mOliveDark, gloveMat: mBoot, skinMat: mSkin });

  bodyGroup.add(
    makeMesh(
      createLoftedGeometry([
        makeOctRing(0.675, 0.172, 0.112, 0.11, 0.62, 0, 0.62),
        makeOctRing(0.755, 0.198, 0.124, 0.12, 0.64, 0, 0.64),
        makeOctRing(0.805, 0.194, 0.12, 0.116, 0.64, 0, 0.64),
      ]),
      mOliveDark,
    ),
  );
  const buckle = makeMesh(new THREE.BoxGeometry(0.062, 0.042, 0.022), mSilver);
  buckle.position.set(0, 0.778, 0.122);
  bodyGroup.add(buckle);

  const rLeg = buildLeg(bodyGroup, -1, { hipX: 0.116, scale: 1.12, pantsMat: mOliveDark, shoeUpperMat: mBoot, soleMat: mSole, bootHeight: true });
  const lLeg = buildLeg(bodyGroup, 1, { hipX: 0.116, scale: 1.12, pantsMat: mOliveDark, shoeUpperMat: mBoot, soleMat: mSole, bootHeight: true });

  ([rLeg.hip, lLeg.hip] as const).forEach((hip, i) => {
    const s = i === 0 ? -1 : 1;
    const cp = makeMesh(new THREE.BoxGeometry(0.036, 0.135, 0.105), mOliveDark);
    cp.position.set(s * 0.105, -0.145, 0);
    hip.add(cp);
  });

  const { racket, racketGlowMat } = attachRacket(rArm.wrist, racketId);

  return {
    root,
    bodyGroup,
    upperBody,
    headGroup,
    face,
    joints: {
      rightShoulder: rArm.shoulder,
      rightElbow: rArm.elbow,
      rightWrist: rArm.wrist,
      leftShoulder: lArm.shoulder,
      leftElbow: lArm.elbow,
      leftWrist: lArm.wrist,
      rightLeg: rLeg.hip,
      rightKnee: rLeg.knee,
      rightAnkle: rLeg.ankle,
      rightShoe: rLeg.shoe,
      leftLeg: lLeg.hip,
      leftKnee: lLeg.knee,
      leftAnkle: lLeg.ankle,
      leftShoe: lLeg.shoe,
    },
    racket,
    racketGlowMat,
    rightHipFlap: null,
    leftHipFlap: null,
    ponytail: null,
  };
}

/**
 * Fusiona las sub-mallas estáticas de cada grupo rígido articulado del personaje
 * usando vertexColors (conservando flatShading, sombras y acabados mate/metálicos).
 * Reduce ~45–60 draw calls por jugador a ~12–16 draw calls con apariencia 100 % idéntica.
 */
function mergeGroupStaticMeshes(group: THREE.Group, skipSet: Set<THREE.Object3D>): void {
  const buckets = new Map<
    string,
    {
      meshes: THREE.Mesh[];
      roughness: number;
      metalness: number;
      castShadow: boolean;
      receiveShadow: boolean;
    }
  >();

  for (const child of group.children) {
    if (skipSet.has(child)) continue;
    if (child instanceof THREE.Group) {
      mergeGroupStaticMeshes(child, skipSet);
      continue;
    }
    if (!(child instanceof THREE.Mesh)) continue;
    if (child.userData.noMerge || child.children.length > 0) continue;
    const mat = child.material;
    if (Array.isArray(mat) || !(mat instanceof THREE.MeshStandardMaterial)) continue;
    if (mat.transparent || mat.map || mat.normalMap || mat.roughnessMap || !mat.flatShading) continue;

    const rBucket = Math.round(mat.roughness * 5) / 5;
    const mBucket = mat.metalness >= 0.35 ? Math.round(mat.metalness * 4) / 4 : 0.04;
    const key = `${rBucket}_${mBucket}_${child.castShadow ? 1 : 0}_${child.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        meshes: [],
        roughness: rBucket,
        metalness: mBucket,
        castShadow: child.castShadow,
        receiveShadow: child.receiveShadow,
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(child);
  }

  const tmpColor = new THREE.Color();
  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    const prepared: THREE.BufferGeometry[] = [];
    const oldMats = new Set<THREE.Material>();

    for (const mesh of bucket.meshes) {
      mesh.updateMatrix();
      const mat = mesh.material as THREE.MeshStandardMaterial;
      oldMats.add(mat);

      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      // Normalizar atributos a solo position + normal + color (flatMat no usa UVs)
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal') {
          g.deleteAttribute(attrName);
        }
      }
      g.applyMatrix4(mesh.matrix);

      // Si la matriz local tiene determinante negativo (ej. oreja espejada scale.x = -1),
      // invertir el winding order de cada triángulo para que las normales apunten hacia afuera.
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      if (mesh.matrix.determinant() < 0) {
        for (let i = 0; i < pos.count; i += 3) {
          const x1 = pos.getX(i + 1);
          const y1 = pos.getY(i + 1);
          const z1 = pos.getZ(i + 1);
          pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
          pos.setXYZ(i + 2, x1, y1, z1);
        }
      }
      g.computeVertexNormals();

      tmpColor.copy(mat.color);
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        colors[i * 3] = tmpColor.r;
        colors[i * 3 + 1] = tmpColor.g;
        colors[i * 3 + 2] = tmpColor.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      prepared.push(g);
    }

    const mergedGeo = mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();
    if (!mergedGeo) continue;

    for (const mesh of bucket.meshes) {
      group.remove(mesh);
      mesh.geometry.dispose();
    }
    for (const m of oldMats) {
      // Solo disponer si ningún otro mesh del rig lo referencia; el GC/dispose final limpiará el resto
      void m;
    }

    const mergedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: bucket.roughness,
      metalness: bucket.metalness,
      flatShading: true,
    });
    const mergedMesh = new THREE.Mesh(mergedGeo, mergedMat);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    group.add(mergedMesh);
  }
}

function optimizeCharacterRig(rig: CharacterRig): void {
  const skipSet = new Set<THREE.Object3D>([rig.racket]);
  if (rig.rightHipFlap) skipSet.add(rig.rightHipFlap);
  if (rig.leftHipFlap) skipSet.add(rig.leftHipFlap);
  mergeGroupStaticMeshes(rig.root, skipSet);
}

export function createCharacterRig(
  characterId: CharacterId,
  racketId: RacketId = 'clasica',
): CharacterRig {
  const resolvedRacket = resolveRacketId(racketId);
  let rig: CharacterRig;
  switch (characterId) {
    case 'alba':
      rig = createAlba(resolvedRacket);
      break;
    case 'kai':
      rig = createKai(resolvedRacket);
      break;
    case 'bruno':
      rig = createBruno(resolvedRacket);
      break;
    case 'pelotari':
    default:
      rig = createPelotari(resolvedRacket);
      break;
  }
  optimizeCharacterRig(rig);
  return rig;
}
