import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { writeFileSync } from "node:fs";
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const colors = {
  paint: 0xff5418,
  ivory: 0xfafcff,
  metal: 0x9cadbe,
  window: 0x103044,
  rubber: 0x17202a,
  red: 0xff2010,
  green: 0x2def8d,
  rotor: 0x273945,
  skin: 0xc98966,
};
const sides = [-1, 1];
let parts = [],
  joint = null;
function pivot(name, x, y, z) {
  joint = { name, center: [x, y, z] };
}
function add(g, c, x = 0, y = 0, z = 0) {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute("uv");
  parts.push({ g: g.translate(x, y, z), c, joint });
}
// Body stations: longitudinal offset, height of center, half height, half breadth.
function hull(rows, c, z = 0, square = 1) {
  const n = 32,
    v = [],
    idx = [];
  rows.forEach(([x, y, h, w], j) => {
    for (let i = 0; i < n; i++) {
      let a = (i * 2 * Math.PI) / n,
        k = j * n + i,
        l = j * n + ((i + 1) % n);
      const f = (x) => Math.sign(x) * Math.abs(x) ** square;
      v.push(x, y + h * f(Math.cos(a)), z + w * f(Math.sin(a)));
      if (j) idx.push(k - n, l - n, k, k, l - n, l);
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  add(g, c);
}
function ball(x, y, z, a, b, d, c) {
  add(new T.SphereGeometry(1, 16, 10).scale(a, b, d), c, x, y, z);
}
function foil(points, y, thick, c, fin = false) {
  const shape = new T.Shape(points.map(([x, z]) => new T.Vector2(x, z)));
  const g = new T.ExtrudeGeometry(shape, {
    depth: thick,
    bevelSegments: 2,
    bevelSize: 0.02,
    bevelThickness: 0.018,
  });
  if (!fin) g.rotateX(Math.PI / 2);
  add(g, c, 0, fin ? 0 : y, fin ? -thick / 2 : 0);
}
async function save(name, length) {
  const root = new T.Group();
  for (const binding of new Set(parts.map((p) => p.joint))) {
    const group = binding ? new T.Group() : root;
    if (binding) {
      group.name = binding.name;
      group.position.fromArray(binding.center).divideScalar(length);
      root.add(group);
    }
    for (let [c, color] of Object.entries(colors)) {
      const list = parts
        .filter((p) => p.c === c && p.joint === binding)
        .map((p) => p.g);
      if (!list.length) continue;
      const m = new T.MeshStandardMaterial({
        color,
        roughness: c === "window" ? 0.15 : c === "paint" ? 0.27 : 0.42,
        metalness: c === "metal" ? 0.5 : 0.08,
      });
      m.name = c;
      const mesh = new T.Mesh(
        mergeGeometries(list).scale(1 / length, 1 / length, 1 / length),
        m,
      );
      mesh.name = c;
      mesh.position.copy(group.position).negate();
      group.add(mesh);
    }
  }
  const data = await new GLTFExporter().parseAsync(root, { binary: true });
  writeFileSync("public/" + name + ".glb", new Uint8Array(data));
  parts = [];
}
function plane() {
  hull(
    [
      [-5, 0.34, 0.01, 0.01],
      [-4.7, 0.3, 0.13, 0.14],
      [-4, 0.15, 0.28, 0.31],
      [-3.4, 0.05, 0.43, 0.45],
      [-2.8, 0, 0.54, 0.53],
      [3.45, 0, 0.54, 0.53],
      [3.92, -0.02, 0.52, 0.5],
      [4.3, -0.05, 0.44, 0.46],
      [4.72, -0.1, 0.29, 0.34],
      [4.94, -0.13, 0.14, 0.17],
      [5, -0.13, 0.01, 0.01],
    ],
    "ivory",
  );
  ball(4.29, 0.19, 0, 0.32, 0.165, 0.437, "window");
  foil(
    [
      [-4.85, 0.32],
      [-4.96, 1.98],
      [-4.46, 1.98],
      [-3.47, 0.65],
      [-2.88, 0.43],
    ],
    0,
    0.11,
    "paint",
    true,
  );
  foil(
    [
      [-4.86, 0.55],
      [-4.88, 0.8],
      [-3.94, 1.23],
      [-3.86, 1.11],
    ],
    0,
    0.12,
    "ivory",
    true,
  );
  for (const s of sides) {
    const wing = (pts, y, t, c) =>
      foil(
        pts.map(([x, z]) => [x, z * s]),
        y,
        t,
        c,
      );
    wing(
      [
        [1.25, 0.25],
        [-1.38, 4.52],
        [-1.81, 4.52],
        [-1.13, 1.23],
        [-1.36, 0.25],
      ],
      -0.03,
      0.115,
      "ivory",
    );
    wing(
      [
        [1.25, 0.3],
        [-1.38, 4.52],
        [-1.5, 4.52],
        [0.98, 0.3],
      ],
      -0.023,
      0.05,
      "metal",
    );
    wing(
      [
        [-1.33, 4.38],
        [-1.55, 4.73],
        [-1.87, 4.73],
        [-1.79, 4.38],
      ],
      0,
      0.1,
      "paint",
    );
    wing(
      [
        [-3.46, 0.14],
        [-4.42, 1.76],
        [-4.92, 1.76],
        [-4.66, 0.14],
      ],
      0.28,
      0.09,
      "paint",
    );
    // Upturned wing tips, control surfaces and streamlined flap tracks.
    rod([-1.57, 0, 4.46 * s], [-1.85, 0.57, 4.8 * s], 0.074, "paint");
    rod([-0.91, -0.007, 1.3 * s], [-1.66, -0.007, 4.09 * s], 0.019, "metal");
    for (const z of [1.32, 2.1, 2.86])
      ball(-0.38 - 0.29 * z, -0.12, s * z, 0.53, 0.076, 0.068, "metal");
    ball(-1.65, 0, 4.68 * s, 0.11, 0.08, 0.07, s === 1 ? "red" : "green");
    ball(0.41, -0.22, 1.67 * s, 0.59, 0.22, 0.11, "metal");
    hull(
      [
        [-0.24, -0.43, 0.14, 0.14],
        [0.14, -0.43, 0.29, 0.29],
        [0.96, -0.43, 0.33, 0.33],
        [1.14, -0.43, 0.3, 0.3],
      ],
      "paint",
      1.67 * s,
    );
    ball(1.14, -0.43, 1.67 * s, 0.052, 0.31, 0.31, "metal");
    ball(1.17, -0.43, 1.67 * s, 0.054, 0.25, 0.25, "window");
    ball(1.22, -0.43, 1.67 * s, 0.06, 0.085, 0.085, "ivory");
    for (let j = 0; j < 28; j++)
      ball(-2.66 + j * 0.22, 0.165, 0.501 * s, 0.063, 0.078, 0.026, "window");
    ball(0.22, -0.03, 0.522 * s, 3.25, 0.049, 0.02, "paint");
  }
}
plane();
await save("plane", 10);
function wheel(x, y, z, r, w = 0.2) {
  pivot("wheel", x, y, z);
  for (const [size, d, c] of [
    [r, w, "rubber"],
    [r * 0.68, w + 0.02, "metal"],
    [r * 0.48, w + 0.04, "window"],
    [r * 0.21, w + 0.055, "ivory"],
  ]) {
    add(
      new T.CylinderGeometry(size, size, d, 28).rotateX(Math.PI / 2),
      c,
      x,
      y,
      z,
    );
  }
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 0.4;
    add(
      new T.BoxGeometry(r * 0.48, r * 0.11, w + 0.05).rotateZ(a),
      "ivory",
      x + Math.cos(a) * r * 0.38,
      y + Math.sin(a) * r * 0.38,
      z,
    );
  }
  joint = null;
}
function car(convertible = false) {
  hull(
    [
      [-2.26, 0.59, 0.04, 0.65],
      [-2.24, 0.6, 0.22, 0.85],
      [-2, 0.66, 0.35, 0.96],
      [-1.42, 0.675, 0.39, 0.98],
      [0.92, 0.62, 0.34, 0.97],
      [1.5, 0.61, 0.35, 0.97],
      [2.12, 0.54, 0.27, 0.87],
      [2.26, 0.51, 0.17, 0.69],
      [2.28, 0.51, 0.02, 0.66],
    ],
    "paint",
    0,
    0.49,
  );
  if (convertible) {
    ball(0, 0.955, 0, 1.18, 0.165, 0.79, "rubber");
    for (const s of sides)
      ball(-0.46, 1.14, s * 0.39, 0.164, 0.25, 0.25, "window");
    hull(
      [
        [0.53, 1.4, 0.02, 0.77],
        [0.76, 1.25, 0.04, 0.79],
        [1.13, 0.97, 0.05, 0.79],
      ],
      "window",
      0,
      0.33,
    );
  } else {
    hull(
      [
        [-1.69, 0.99, 0.02, 0.77],
        [-0.99, 1.18, 0.27, 0.81],
        [-0.62, 1.21, 0.31, 0.825],
        [0.32, 1.18, 0.32, 0.82],
        [1.2, 0.92, 0.035, 0.79],
      ],
      "window",
      0,
      0.46,
    );
    hull(
      [
        [-1.12, 1.41, 0.016, 0.68],
        [-0.92, 1.47, 0.05, 0.735],
        [-0.5, 1.5, 0.045, 0.749],
        [0.36, 1.47, 0.035, 0.71],
        [0.47, 1.44, 0.01, 0.68],
      ],
      "paint",
      0,
      0.4,
    );
  }
  for (const s of sides) {
    for (const x of [-1.46, 1.45]) wheel(x, 0.425, 0.91 * s, 0.425, 0.245);
    ball(0.82, 1, 1.015 * s, 0.15, 0.075, 0.112, "paint");
    ball(-0.31, 1.21, 0.81 * s, 0.06, 0.32, 0.032, "rubber");
    ball(-0.36, 0.88, 0.966 * s, 0.14, 0.026, 0.014, "metal");
    ball(0, 0.35, 0.93 * s, 1.08, 0.065, 0.037, "rubber");
    ball(2.12, 0.71, 0.649 * s, 0.14, 0.078, 0.221, "ivory");
    ball(-2.2, 0.749, 0.66 * s, 0.08, 0.105, 0.191, "red");
  }
  for (const s of sides) {
    rod([0.85, 0.92, s * 0.89], [1.77, 0.91, s * 0.61], 0.022, "metal");
    ball(-2.11, 0.899, s * 0.5, 0.087, 0.038, 0.325, "window");
    ball(2.185, 0.7, s * 0.628, 0.088, 0.043, 0.19, "ivory");
    if (!convertible) ball(-0.32, 1.544, s * 0.62, 0.62, 0.034, 0.033, "metal");
  }
  ball(2.25, 0.476, 0, 0.07, 0.132, 0.575, "window");
  ball(-2.234, 0.59, 0, 0.045, 0.098, 0.225, "ivory");
}
car();
await save("car", 4.6);
car(true);
await save("convertible", 4.6);
function rod(a, b, r, c) {
  const v = new T.Vector3(...a),
    d = new T.Vector3(...b).sub(v);
  const q = new T.Quaternion().setFromUnitVectors(
    new T.Vector3(0, 1, 0),
    d.clone().normalize(),
  );
  v.addScaledVector(d, 0.5);
  add(
    new T.CylinderGeometry(r, r, d.length, 10).applyQuaternion(q),
    c,
    v.x,
    v.y,
    v.z,
  );
}
hull(
  [
    [-4, 0.21, 0.03, 0.03],
    [-2.2, 0.03, 0.35, 0.37],
    [2.52, 0, 0.4, 0.4],
    [3.1, -0.03, 0.32, 0.32],
    [4, -0.17, 0.03, 0.03],
  ],
  "ivory",
);
foil(
  [
    [-3.97, 0.2],
    [-3.88, 1.63],
    [-3.49, 1.63],
    [-2.66, 0.35],
  ],
  0,
  0.13,
  "paint",
  true,
);
ball(3, 0.19, 0, 0.32, 0.15, 0.31, "window");
for (const s of sides) {
  foil(
    [
      [0.9, 0.18],
      [-1.85, s * 3.57],
      [-2.3, s * 3.57],
      [-1.24, 0.15 * s],
    ],
    0,
    0.08,
    "ivory",
  );
  foil(
    [
      [-3.3, 0],
      [-3.8, 1.53 * s],
      [-4.18, 1.52 * s],
      [-4, 0],
    ],
    1.5,
    0.07,
    "paint",
  );
  rod([-2.05, 0, 3.54 * s], [-2.25, 0.39, 3.69 * s], 0.056, "paint");
  ball(-2.2, 0.26, 0.56 * s, 0.69, 0.22, 0.24, "paint");
  ball(-1.61, 0.26, 0.56 * s, 0.095, 0.15, 0.15, "window");
  for (let j = 0; j < 7; j++)
    ball(-1.25 + j * 0.45, 0.09, 0.38 * s, 0.095, 0.11, 0.015, "window");
}
await save("jet", 8);
hull(
  [
    [-3.4, 0.87, 0.07, 0.07],
    [-1.35, 0.32, 0.16, 0.17],
    [-0.65, 0.17, 0.57, 0.53],
    [0.4, 0.06, 0.65, 0.62],
    [1.28, 0.07, 0.54, 0.51],
    [1.8, -0.03, 0.12, 0.08],
  ],
  "paint",
);
ball(1.11, 0.22, 0, 0.68, 0.481, 0.536, "window");
ball(-0.14, 0.65, 0, 0.84, 0.325, 0.396, "ivory");
foil(
  [
    [-3.42, 0.79],
    [-3.48, 1.54],
    [-3.27, 1.52],
    [-2.84, 0.61],
  ],
  0,
  0.074,
  "paint",
  true,
);
rod([-3.26, 0.66, 0.13], [-3.26, 1.66, 0.13], 0.046, "rotor");
ball(-3.26, 1.16, 0.14, 0.12, 0.12, 0.12, "metal");
rod([1.66, -0.04, 0], [0.8, 0.66, 0], 0.035, "metal");
rod([0, 0.6, 0], [0, 1.25, 0], 0.068, "metal");
for (const s of sides) {
  ball(0.1, 0.24, s * 0.56, 0.459, 0.295, 0.084, "window");
  rod([-1, -0.82, 0.58 * s], [1.36, -0.82, 0.58 * s], 0.058, "rubber");
  for (const x of [-0.54, 0.72])
    rod([x, -0.19, 0.25 * s], [x, -0.82, 0.58 * s], 0.05, "metal");
  foil(
    [
      [0, 0],
      [2.89 * s, -0.18],
      [2.84 * s, -0.34],
      [0, -0.12],
    ],
    1.22,
    0.04,
    "rotor",
  );
}
await save("helicopter", 6);
for (const name of ["camper", "bus", "train"]) {
  const l = name === "camper" ? 2.55 : name === "bus" ? 4 : 5.2;
  const slope = name === "train" ? 1.31 : name === "bus" ? 0.26 : 0.59;
  hull(
    [
      [-l, 0.98, 0.15, 0.7],
      [-l + 0.06, 1.14, 0.79, 0.96],
      [-l + 0.33, 1.26, 0.94, 1],
      [l - slope, 1.22, 0.92, 1],
      [l, 0.85, 0.53, 0.9],
      [l + 0.02, 0.78, 0.22, 0.73],
    ],
    "paint",
    0,
    0.34,
  );
  hull(
    [
      [-l + 0.01, 1.76, 0.07, 0.7],
      [-l + 0.17, 1.8, 0.46, 1.025],
      [l - slope, 1.81, 0.49, 1.025],
      [l - 0.01, 1.31, 0.1, 0.869],
    ],
    "window",
    0,
    0.28,
  );
  hull(
    [
      [-l + 0.01, 2.1, 0.02, 0.8],
      [-l + 0.3, 2.21, 0.16, 1.04],
      [l - slope - 0.14, 2.21, 0.16, 1.04],
      [l - slope + 0.09, 2.12, 0.03, 0.88],
    ],
    "ivory",
    0,
    0.4,
  );
  for (const s of sides) {
    for (let x = -l + 1.25; x < l - slope; x += 1.1)
      ball(x, 1.74, s * 1.019, 0.051, 0.435, 0.047, "metal");
    for (const x of [1 - l, l - 1]) wheel(x, 0.41, 0.92 * s, 0.41, 0.23);
    ball(l, 0.83, 0.62 * s, 0.09, 0.092, 0.183, "ivory");
    ball(-l, 0.79, 0.64 * s, 0.08, 0.14, 0.12, "red");
  }
  for (const s of sides) {
    rod([0.22 - l, 1.14, s], [l - 0.35, 1.14, s], 0.058, "ivory");
    if (name === "camper")
      rod([0.48 - l, 2.39, 0.7 * s], [l - 0.92, 2.39, 0.7 * s], 0.06, "metal");
    else if (name === "train") rod([-2, 2.34, 0], [-1, 2.79, 0], 0.05, "metal");
    else ball(l - 0.22, 1.61, s * 1.075, 0.1, 0.183, 0.098, "rubber");
  }
  if (name === "bus") ball(-0.76, 2.36, 0, 1.7, 0.1, 0.67, "metal");
  await save(name, 2 * l);
}
for (const ferry of [false, true]) {
  hull(
    [
      [-3, 0.54, 0.15, 0.79],
      [-2.85, 0.54, 0.56, 1.04],
      [1.24, 0.54, 0.56, 1.13],
      [2.49, 0.78, 0.39, 0.61],
      [3.1, 1.07, 0.06, 0.025],
    ],
    "paint",
    0,
    0.51,
  );
  hull(
    [
      [-2.86, 1, 0.04, 0.78],
      [-2.42, 1.08, 0.14, 1.016],
      [1.3, 1.08, 0.14, 1.06],
      [2.84, 1.1, 0.04, 0.02],
    ],
    "ivory",
    0,
    0.47,
  );
  for (let j = 0; j < (ferry ? 2 : 1); j++) {
    const y = 1.41 + j * 0.61;
    hull(
      [
        [-2 + j * 0.45, y, 0.05, 0.57],
        [-1.83 + j * 0.45, y, 0.31, 0.842],
        [0.9, y, 0.31, 0.82],
        [1.53, y - 0.15, 0.13, 0.47],
      ],
      "window",
      0,
      0.44,
    );
    ball(-0.41, y + 0.3, 0, 1.754 - j * 0.3, 0.13, 0.931, "ivory");
    for (const s of sides)
      for (let k = -1.42 + j * 0.45; k < 1; k += 0.43)
        ball(k, y, s * 0.825, 0.038, 0.29, 0.032, "ivory");
  }
  for (const s of sides) {
    for (const x of [-2.46, -1.3, 0.12, 1.31])
      rod([x, 1.16, s * 0.93], [x, 1.55, s * 0.93], 0.026, "metal");
    rod([-2.46, 1.55, s * 0.93], [1.31, 1.55, s * 0.93], 0.03, "ivory");
    add(new T.TorusGeometry(0.166, 0.044, 8, 20), "red", -1.27, 1.42, s * 0.99);
  }
  if (ferry) rod([-0.8, 2.13, 0], [-1, 3.04, 0], 0.29, "paint");
  await save(ferry ? "ferry" : "boat", 6);
}
function rider(walk = false) {
  const h = walk ? 0.88 : 1;
  ball(0.067, h + 0.18, 0, 0.18, 0.345, 0.216, "paint");
  ball(0.129, h + 0.646, 0, 0.146, 0.171, 0.143, "skin");
  ball(0.114, h + 0.725, 0, 0.161, 0.125, 0.159, walk ? "window" : "ivory");
  ball(0.24, h + 0.67, 0, 0.076, 0.061, 0.142, "window");
  ball(-0.22, h + 0.165, 0, 0.072, 0.118, 0.165, "metal");
  ball(-0.128, h + 0.227, 0, 0.12, 0.24, 0.188, "window");
  for (const s of sides) {
    if (walk) pivot(s > 0 ? "armA" : "armB", 0.09, h + 0.391, s * 0.18);
    const elbow = [walk ? -0.11 * s : 0.28, h + 0.14, s * 0.255];
    rod([0.09, h + 0.391, s * 0.18], elbow, 0.07, "paint");
    rod(
      elbow,
      [walk ? -0.3 * s : 0.552, h + (walk ? -0.05 : 0.02), s * 0.27],
      0.056,
      "skin",
    );
    if (walk) pivot(s > 0 ? "legA" : "legB", 0, h - 0.039, s * 0.09);
    const knee = [walk ? 0.155 * s : 0.317, walk ? 0.498 : 0.76, s * 0.111];
    const foot = [
      walk ? 0.32 * s : 0.05 + s * 0.1,
      walk ? 0.096 : 0.41,
      s * 0.142,
    ];
    rod([0, h - 0.039, s * 0.09], knee, 0.111, "window");
    rod(knee, foot, 0.081, "window");
    ball(...foot, 0.138, 0.07, 0.084, "ivory");
    joint = null;
  }
}
rider(true);
await save("walking", 1.8);
for (const moto of [false, true]) {
  for (const x of [-0.694, 0.694]) {
    if (moto) wheel(x, 0.343, 0, 0.343, 0.215);
    else {
      pivot("wheel", x, 0.345, 0);
      add(new T.TorusGeometry(0.32, 0.026, 10, 36), "rubber", x, 0.345, 0);
      for (let i = 0; i < 8; i++)
        rod(
          [x, 0.345, 0],
          [
            x + 0.32 * Math.sin(i * 0.785),
            0.345 + 0.32 * Math.cos(i * 0.785),
            0,
          ],
          0.008,
          "metal",
        );
      joint = null;
    }
  }
  const a = [-0.694, 0.343, 0],
    b = [-0.122, 0.87, 0],
    c = [0.06, 0.38, 0],
    d = [0.505, 0.87, 0];
  for (const [p, q] of [
    [a, b],
    [a, c],
    [b, c],
    [b, d],
    [c, d],
    [d, [0.694, 0.343, 0]],
  ])
    rod(p, q, moto ? 0.059 : 0.027, "paint");
  rod([0.51, 0.999, -0.29], [0.51, 0.999, 0.29], 0.034, "window");
  ball(-0.12, 0.892, 0, 0.18, 0.052, 0.11, "rubber");
  if (moto) {
    ball(0.18, 0.67, 0, 0.491, 0.31, 0.225, "paint");
    ball(0.61, 0.936, 0, 0.172, 0.165, 0.163, "ivory");
    ball(-0.46, 0.776, 0, 0.321, 0.121, 0.189, "paint");
  }
  rider();
  await save(moto ? "motorcycle" : "bicycle", 2.1);
}
