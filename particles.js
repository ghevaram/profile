/* Particle sculptures: thousands of particles, lit from above, that hold the shape
   of something from web work. In the hero they break apart and gather into the
   next shape. On the way down they scatter into two slow currents behind the
   page, and gather again in the open space of each section: every element with
   data-shape is such a place. They part around the pointer.
   Drawn with plain WebGL, no library, and each shape is only worked out when it is
   about to be needed, so the page starts quickly.
   Classic script, so the page keeps working from file:// and static hosting. */
window.createParticleSculpture = (canvas, options) => {
  const slot = document.querySelector('.hero-slot');
  const gl = slot && canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'high-performance' });
  if (!gl) return null;

  const COUNT = window.innerWidth <= 800 ? 26624 : 65536;
  const HOLD = 4.2, CHANGE = 2.4;                       // seconds per shape, and between them
  // The same sculpture on every visit. Each shape has its own place in the sequence,
  // so they can be made in any order.
  const LAST = 2147483647;
  let seed = 7;
  const random = () => { seed = (seed * 16807) % LAST; return seed / LAST; };
  const skipTo = steps => {
    let power = 16807n, result = 7n;
    for (let n = BigInt(steps); n > 0n; n >>= 1n) { if (n & 1n) result = result * power % 2147483647n; power = power * power % 2147483647n; }
    seed = Number(result);
  };

  // Parts of a shape: a mesh { p: places, n: normals, i: corners of each triangle },
  // where it sits and how it is turned.
  const { sin, cos, PI, hypot, atan2 } = Math;
  function rotation(x, y, z) {                          // three rows
    const a = cos(x), b = sin(x), c = cos(y), d = sin(y), e = cos(z), f = sin(z);
    return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c];
  }
  function part(mesh, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = rotation(rx, ry, rz);
    for (const [list, dx, dy, dz] of [[mesh.p, x, y, z], [mesh.n, 0, 0, 0]]) for (let k = 0; k < list.length; k += 3) {
      const a = list[k], b = list[k + 1], c = list[k + 2];
      list[k] = m[0] * a + m[1] * b + m[2] * c + dx; list[k + 1] = m[3] * a + m[4] * b + m[5] * c + dy; list[k + 2] = m[6] * a + m[7] * b + m[8] * c + dz;
    }
    return mesh;
  }
  // Normals from the triangles themselves: smooth where corners are shared.
  function withNormals(p, i = Array.from({ length: p.length / 3 }, (_, k) => k)) {
    const n = new Array(p.length).fill(0);
    for (let k = 0; k < i.length; k += 3) {
      const [a, b, c] = [i[k] * 3, i[k + 1] * 3, i[k + 2] * 3];
      const ux = p[c] - p[b], uy = p[c + 1] - p[b + 1], uz = p[c + 2] - p[b + 2], vx = p[a] - p[b], vy = p[a + 1] - p[b + 1], vz = p[a + 2] - p[b + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (const at of [a, b, c]) { n[at] += x; n[at + 1] += y; n[at + 2] += z; }
    }
    for (let k = 0; k < n.length; k += 3) { const l = hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; }
    return { p, n, i };
  }
  function box(w, h, d, ...at) {
    const p = [], n = [], i = [];
    for (const [u, v, side, us, vs, uw, vw, off] of [[2, 1, 0, -1, -1, d, h, w], [2, 1, 0, 1, -1, d, h, -w], [0, 2, 1, 1, 1, w, d, h], [0, 2, 1, 1, -1, w, d, -h], [0, 1, 2, 1, -1, w, h, d], [0, 1, 2, -1, -1, w, h, -d]]) {
      const base = p.length / 3;
      for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        const place = [0, 0, 0], normal = [0, 0, 0];
        place[u] = x * uw * us; place[v] = y * vw * vs; place[side] = off / 2; normal[side] = Math.sign(off);
        p.push(...place); n.push(...normal);
      }
      i.push(base, base + 2, base + 1, base + 2, base + 3, base + 1);
    }
    return part({ p, n, i }, ...at);
  }
  // A grid of points, joined into triangles.
  function sheet(rows, columns, point, join) {
    const p = [], n = [], i = [], at = (row, column) => row * (columns + 1) + column;
    for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
      const [x, y, z, a, b, c] = point(row, column), l = hypot(a, b, c) || 1;
      p.push(x, y, z); n.push(a / l, b / l, c / l);
    }
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) i.push(...join(at, row, column));
    return { p, n, i };
  }
  const sphere = (r, w, h) => sheet(h, w, (row, column) => {
    const u = column / w * PI * 2, v = row / h * PI, x = -cos(u) * sin(v), y = cos(v), z = sin(u) * sin(v);
    return [r * x, r * y, r * z, x, y, z];
  }, (at, a, b) => [...(a ? [at(a, b + 1), at(a, b), at(a + 1, b + 1)] : []), ...(a < h - 1 ? [at(a, b), at(a + 1, b), at(a + 1, b + 1)] : [])]);
  const torus = (R, r, round, along, arc = PI * 2) => sheet(round, along, (row, column) => {
    const u = column / along * arc, v = row / round * PI * 2;
    return [(R + r * cos(v)) * cos(u), (R + r * cos(v)) * sin(u), r * sin(v), cos(v) * cos(u), cos(v) * sin(u), sin(v)];
  }, (at, a, b) => [at(a + 1, b), at(a, b), at(a + 1, b + 1), at(a, b), at(a, b + 1), at(a + 1, b + 1)]);
  function capsule(r, length, cap, round) {             // upright, with rounded ends
    const line = [];
    for (let k = 0; k <= cap * 2; k++) line.push([r * cos(PI * (1.5 + k / cap / 4)), -length / 2 + r * sin(PI * (1.5 + k / cap / 4))]);
    for (let k = 0; k <= cap * 2; k++) line.push([r * cos(PI * k / cap / 4), length / 2 + r * sin(PI * k / cap / 4)]);
    const steps = line.slice(1).map(([x, y], k) => { return [y - line[k][1], line[k][0] - x]; });
    const lean = line.map((_, k) => { const a = steps[k - 1] || [0, 0], b = steps[k] || [0, 0]; return [a[0] + b[0], a[1] + b[1]]; });
    return sheet(round, line.length - 1, (row, column) => {
      const u = row / round * PI * 2, [x, y] = line[column], [a, b] = lean[column];
      return [x * sin(u), y, x * cos(u), a * sin(u), b, a * cos(u)];
    }, (at, a, b) => [at(a, b), at(a + 1, b), at(a, b + 1), at(a + 1, b + 1), at(a, b + 1), at(a + 1, b)]);
  }
  // A flat outline given thickness: rings of it at [height, grown by], closed by two faces.
  function extrude(outline, faces, rings) {
    const count = outline.length, p = [];
    const out = outline.map(([x, y], k) => {            // which way each corner grows
      const [ax, ay] = outline[(k + count - 1) % count], [bx, by] = outline[(k + 1) % count];
      const l1 = hypot(x - ax, y - ay), l2 = hypot(bx - x, by - y), nx = (y - ay) / l1, ny = (ax - x) / l1, mx = (by - y) / l2, my = (x - bx) / l2;
      const square = 2 / (1 + nx * mx + ny * my), f = square / 2 / (square > 2 ? Math.sqrt(square / 2) : 1);
      return [(nx + mx) * f, (ny + my) * f];
    });
    const at = (ring, k) => { k %= count; return [outline[k][0] + out[k][0] * rings[ring][1], outline[k][1] + out[k][1] * rings[ring][1], rings[ring][0]]; };
    const top = rings.length - 1;
    for (const [a, b, c] of faces) p.push(...at(0, c), ...at(0, b), ...at(0, a), ...at(top, a), ...at(top, b), ...at(top, c));
    for (let ring = 0; ring < top; ring++) for (let k = 0; k < count; k++)
      p.push(...at(ring, k), ...at(ring, k + 1), ...at(ring + 1, k), ...at(ring, k + 1), ...at(ring + 1, k + 1), ...at(ring + 1, k));
    return withNormals(p);
  }
  const bar = (x1, y1, x2, y2, r, cap = 10, round = 28, scale = 1) => part(capsule(r, hypot(x2 - x1, y2 - y1) * scale, cap, round),
    (x1 + x2) / 2 * scale, (y1 + y2) / 2 * scale, 0, 0, 0, atan2(y2 - y1, x2 - x1) - PI / 2);

  function codeTag() {
    const r = 0.135;
    return [bar(-0.72, 0.56, -1.22, 0, r), bar(-1.22, 0, -0.72, -0.56, r), bar(0.24, 0.80, -0.24, -0.80, r),
      bar(0.72, 0.56, 1.22, 0, r), bar(1.22, 0, 0.72, -0.56, r)];
  }
  function laptop() {
    const tilt = -0.20, parts = [], screen = [box(1.96, 1.24, 0.06)];
    // Lines of code standing out from the screen.
    [[0, 0.5], [0.16, 0.85], [0.32, 0.6], [0.32, 0.95], [0.16, 0.45], [0, 0.3]].forEach(([indent, length], i) =>
      screen.push(box(length, 0.075, 0.07, -0.78 + indent + length / 2, 0.42 - i * 0.165, 0.06)));
    screen.forEach(g => parts.push(part(g, 0, 0.36, -0.42, tilt)));
    parts.push(box(2.12, 0.07, 1.30, 0, -0.32, 0.28));
    for (let row = 0; row < 4; row++) for (let key = 0; key < 11; key++) parts.push(box(0.125, 0.05, 0.12, -0.83 + key * 0.166, -0.27, -0.14 + row * 0.17));
    parts.push(box(0.6, 0.03, 0.26, 0, -0.28, 0.72));
    parts.forEach(g => part(g, 0, -0.05, 0, 0.42));
    return parts;
  }
  function atom() {
    const parts = [sphere(0.21, 40, 28)];
    for (let i = 0; i < 3; i++) {
      const { p, i: corners } = torus(1, 0.058, 18, 160);
      const ring = withNormals(p.map((v, k) => v * [1.12, 0.43, 1][k % 3]), corners);
      parts.push(part(ring, 0, 0, 0, 0, 0, i * PI / 3));
    }
    return parts;
  }
  function cursor() {
    const outline = [[-0.52, 0.98], [-0.52, -0.62], [-0.14, -0.27], [0.12, -0.92], [0.40, -0.80], [0.14, -0.17], [0.64, -0.13]];
    const edge = [0, 1, 2, 3, 4].map(k => [0.07 * cos(k / 10 * PI), 0.06 * sin(k / 10 * PI)]);   // rounded off
    return [part(extrude(outline, [[0, 1, 2], [0, 2, 5], [0, 5, 6], [2, 3, 4], [2, 4, 5]],
      [...edge.map(([z, grow]) => [-z, grow]), [0, 0.06], [0.22, 0.06], ...edge.reverse().map(([z, grow]) => [0.22 + z, grow])]), 0, 0, -0.11)];
  }

  const slab = (w, h, d, r) => {                        // a rounded sheet, lying flat
    const x = w / 2, y = d / 2, outline = [];
    for (const [a, b, c] of [[[x - r, -y], [x, -y], [x, -y + r]], [[x, y - r], [x, y], [x - r, y]], [[-x + r, y], [-x, y], [-x, y - r]], [[-x, -y + r], [-x, -y], [-x + r, -y]]])
      for (let k = 0; k <= 8; k++) { const t = k / 8, u = 1 - t; outline.push([0, 1].map(q => u * u * a[q] + 2 * u * t * b[q] + t * t * c[q])); }
    return extrude(outline, outline.slice(2).map((_, k) => [0, k + 1, k + 2]), [[0, 0], [h, 0]]);
  };
  function briefcase() {                                // where I've worked
    const handle = torus(0.30, 0.055, 14, 60, PI);
    return [part(slab(2.0, 0.52, 1.24, 0.16), 0, -0.16, -0.26), part(handle, 0, 0.47, 0),
      box(2.04, 0.05, 0.58, 0, -0.10, 0), box(0.26, 0.24, 0.66, 0, -0.10, 0)];
  }
  function page() {                                     // selected work: a web page
    const parts = [[0, 0.76, 2.16, 0.06], [0, -0.76, 2.16, 0.06], [-1.05, 0, 0.06, 1.5], [1.05, 0, 0.06, 1.5], [0, 0.50, 2.06, 0.04]]
      .map(([x, y, w, h]) => box(w, h, 0.12, x, y, 0));   // only the frame, so the blocks stand out
    [0, 1, 2].forEach(i => parts.push(part(sphere(0.045, 16, 12), -0.92 + i * 0.14, 0.63, 0.03)));
    parts.push(box(0.86, 0.12, 0.10, -0.49, 0.32, 0.06), box(0.60, 0.12, 0.10, -0.62, 0.13, 0.06), box(0.34, 0.13, 0.14, -0.75, -0.09, 0.08), box(0.78, 0.60, 0.12, 0.53, 0.09, 0.07));
    [0, 1, 2].forEach(i => parts.push(box(0.56, 0.30, 0.12, -0.64 + i * 0.64, -0.46, 0.07)));
    return parts.map(g => part(g, 0, 0, 0, -0.42));
  }
  function layers() {                                   // the stack behind the work
    return [-0.54, -0.18, 0.18, 0.54].map(y => part(part(slab(1.35, 0.09, 1.35, 0.16), 0, 0, 0, 0, 0, PI / 4), 0, y, 0, -PI / 2 + 0.42));
  }
  function plane() {                                    // get in touch: a paper plane
    const nose = [1.15, 0.10, 0], left = [-0.95, 0.34, 0.86], right = [-0.95, 0.34, -0.86], a = [-0.78, 0.16, 0.13], b = [-0.78, 0.16, -0.13], keel = [-0.72, -0.40, 0];
    const g = withNormals([nose, a, left, nose, right, b, nose, keel, a, nose, b, keel].flat());
    return [part(part(g, 0, 0, 0, 0.62, 0.35, 0), 0, 0, 0, 0, 0, 0.36)];
  }

  function code() {                                     // selected work, when the projects circle around it
    // Rings of code symbols, one above the other. Each symbol is a few strokes.
    const signs = {
      '<': [[.5, .8, -.5, 0], [-.5, 0, .5, -.8]], '>': [[-.5, .8, .5, 0], [.5, 0, -.5, -.8]], '/': [[.4, 1, -.4, -1]],
      '{': [[.4, 1, .05, .85], [.05, .85, .05, .25], [.05, .25, -.3, 0], [-.3, 0, .05, -.25], [.05, -.25, .05, -.85], [.05, -.85, .4, -1]],
      '[': [[.3, 1, -.2, 1], [-.2, 1, -.2, -1], [-.2, -1, .3, -1]], '=': [[-.5, .3, .5, .3], [-.5, -.3, .5, -.3]],
      '(': [[.3, 1, -.1, .5], [-.1, .5, -.1, -.5], [-.1, -.5, .3, -1]], '+': [[-.5, 0, .5, 0], [0, .5, 0, -.5]],
      '1': [[-.3, .65, .05, 1], [.05, 1, .05, -1], [-.35, -1, .45, -1]],
      '0': [[-.15, 1, .15, 1], [.15, 1, .45, .6], [.45, .6, .45, -.6], [.45, -.6, .15, -1], [.15, -1, -.15, -1], [-.15, -1, -.45, -.6], [-.45, -.6, -.45, .6], [-.45, .6, -.15, 1]],
    };
    for (const [open, close] of ['{}', '[]', '()']) signs[close] = signs[open].map(([x1, y1, x2, y2]) => [-x1, y1, -x2, y2]);
    const parts = [], tall = 0.088, around = 0.46;
['</> {} 01 =>', '()=> [10] {}', '{ 01 } </> +', '<> () {=} []', '[01] </> => ', '=> {} () 10 ', '</> [+] {01}', '() => <> [] ', '{10} </> () ', '[] => 01 <> '].forEach((line, row) => [...line].forEach((sign, i) =>
      (signs[sign] || []).forEach(([x1, y1, x2, y2]) => {
        const g = bar(x1, y1, x2, y2, 0.021, 3, 8, tall);
        parts.push(part(part(g, 0, 1.215 - row * 0.27, around), 0, 0, 0, 0, (i + row * 1.7) / line.length * PI * 2));
      })));
    return parts;
  }

  // Scatter the particles evenly over a shape's surface.
  function sample(parts) {
    let total = 0, area = 0, t = 0;
    for (const mesh of parts) total += mesh.i.length / 3;
    const upTo = new Float64Array(total), corners = new Float32Array(total * 9), facing = new Float32Array(total * 9);
    for (const { p, n, i } of parts) for (let k = 0; k < i.length; k += 3, t++) {
      for (let v = 0; v < 3; v++) for (let q = 0; q < 3; q++) { corners[t * 9 + v * 3 + q] = p[i[k + v] * 3 + q]; facing[t * 9 + v * 3 + q] = n[i[k + v] * 3 + q]; }
      const c = t * 9, ux = corners[c + 3] - corners[c], uy = corners[c + 4] - corners[c + 1], uz = corners[c + 5] - corners[c + 2];
      const vx = corners[c + 6] - corners[c], vy = corners[c + 7] - corners[c + 1], vz = corners[c + 8] - corners[c + 2];
      upTo[t] = area += hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    }
    const points = new Float32Array(COUNT * 4), normals = new Int8Array(COUNT * 4);
    for (let i = 0; i < COUNT; i++) {
      const at = random() * area;
      let low = 0, high = total - 1;
      while (low < high) { const mid = (low + high) >> 1; if (upTo[mid] < at) low = mid + 1; else high = mid; }
      let u = random(), w = random(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
      const a = 1 - u - w, c = low * 9, o = i * 4;
      for (let q = 0; q < 3; q++) points[o + q] = corners[c + q] * a + corners[c + 3 + q] * u + corners[c + 6 + q] * w;
      const x = facing[c] * a + facing[c + 3] * u + facing[c + 6] * w, y = facing[c + 1] * a + facing[c + 4] * u + facing[c + 7] * w, z = facing[c + 2] * a + facing[c + 5] * u + facing[c + 8] * w;
      const l = 127 / (Math.sqrt(x * x + y * y + z * z) || 1);
      normals[o] = Math.round(x * l); normals[o + 1] = Math.round(y * l); normals[o + 2] = Math.round(z * l);
    }
    return { points, normals };
  }
  // The first four take turns in the hero; the others belong to a section.
  const HERO = 4, named = { briefcase: 4, page: 5, layers: 6, plane: 7, code: 8 };
  const shapes = [[codeTag, 1], [laptop, 0.88], [atom, 0.86], [cursor, 0.84], [briefcase, 1], [page, 1], [layers, 1], [plane, 1], [code, 1]];
  function make(s) {
    const [build, size] = shapes[s], parts = build();
    if (size !== 1) for (const { p } of parts) for (let k = 0; k < p.length; k++) p[k] *= size;
    skipTo(s * COUNT * 3);
    return sample(parts);
  }

  // All shapes sit in two textures (places and normals), read by particle number.
  const WIDE = 1024, ROWS = COUNT / WIDE;
  const seeds = new Float32Array(COUNT * 4);
  skipTo(shapes.length * COUNT * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();

  const uniforms = {
    uPlaces: 0, uNormals: 1, uSection: 0, uFaint: 0.5, uRound: 0, uTime: 0, uFrom: 0, uTo: 1, uMorph: 0, uForm: 0, uBegin: 0,
    uDrift: 0, uSize: 1, uScale: 1, uLight: 0, uTurn: new Float32Array(9), uCentre: [0, 0, 0], uBox: [1, 1], uPointer: [0, 0, 0],
    uTints: new Float32Array(12), uDeep: [0, 0, 0], uLens: [1, 1],
  };
  const DISTANCE = 1900, NEAR = 100, FAR = 9000;        // 1 unit is 1 CSS pixel at z = 0
  const vertexShader = `#version 300 es
      precision highp float; precision highp int;
      in vec4 seed;
      uniform highp sampler2D uPlaces, uNormals;
      uniform float uRound, uTime, uFrom, uTo, uMorph, uForm, uBegin, uSection, uFaint, uDrift, uSize, uScale;
      uniform mat3 uTurn; uniform vec3 uCentre, uPointer, uTints[4]; uniform vec2 uBox, uLens;
      out float vLit, vLoose, vAlpha, vSoft; out vec3 vGlow;
      vec3 pick(sampler2D from, float shape) { return texelFetch(from, ivec2(gl_VertexID % 1024, gl_VertexID / 1024 + int(shape + 0.5) * ${ROWS}), 0).xyz; }
      vec3 flow(vec3 p, float t) {
        return vec3(sin(p.y * 2.3 + t) + sin(p.z * 3.1 - t * 0.7), sin(p.z * 2.1 + t * 0.9) + sin(p.x * 2.7 + t * 0.6), sin(p.x * 2.5 - t * 0.8) + sin(p.y * 3.3 + t)) * 0.5;
      }
      float staged(float t, float delay, float spread) { return smoothstep(0.0, 1.0, t * (1.0 + spread) - delay * spread); }
      void main() {
        vec3 a = pick(uPlaces, uFrom), b = pick(uPlaces, uTo);
        // The change sweeps across the shape rather than happening all at once.
        float m = staged(uMorph, clamp(a.x * 0.32 + 0.5, 0.0, 1.0) * 0.6 + seed.x * 0.4, 1.1);
        vec3 p = mix(a, b, m), n = normalize(mix(pick(uNormals, uFrom), pick(uNormals, uTo), m) + 1e-4);
        float loose = sin(m * 3.14159);
        p += flow(p * 1.3 + seed.xyz * 0.9, uTime * 0.9) * loose * (0.30 + 0.45 * seed.y);
        // A few particles never settle and trail around the shape.
        float stray = step(0.955, seed.w), wander = fract(seed.z + uTime * 0.07);
        p += (n * 0.55 + flow(p * 1.7 + seed.xyz * 2.0, uTime * 0.5) * 0.6) * stray * wander * (1.0 - 0.55 * uSection);
        loose = max(loose, stray * wander);
        // Colour runs across the shape, from blue through aqua and the page's green to
        // white, and slowly slides along it. Neighbours differ a little.
        float tint = 0.44 + p.x * 0.34 - p.y * 0.20 + 0.10 * sin(uTime * 0.35) + (seed.y - 0.5) * 0.30;
        p += n * 0.012 * sin(uTime * 1.4 + p.x * 4.0 + p.y * 3.0);
        vec3 world = uTurn * p * uSize + uCentre;
        n = uTurn * n;

        vec2 away = world.xy - uPointer.xy;
        float push = exp(-dot(away, away) / (uSize * uSize * 0.10)) * uPointer.z * (0.35 + 0.65 * seed.x);
        world.xy += normalize(away + 0.01) * push * uSize * 0.30;
        world.z += push * uSize * (seed.y - 0.2) * 0.6;
        loose = max(loose, push);

        // Where each particle drifts once the hero is gone: two crossing currents.
        float high = fract(seed.z + uDrift * (0.6 + 0.8 * seed.x)) - 0.5;
        float angle = high * 5.0 + uTime * 0.12 + step(0.5, seed.y) * 3.14159;
        float spread = (seed.x + seed.w - 1.0);
        vec3 stream = vec3(sin(angle) * uBox.x * 0.30 + spread * uBox.x * 0.30, high * uBox.y * 1.25, cos(angle) * 260.0 - 160.0 + spread * 200.0);
        // Few enough of them drift that the page stays calm to read. In a section
        // half of those keep drifting while the rest gather into its shape.
        float group = fract(seed.w * 7.0), drifter = step(group, 0.17);
        float free = max(1.0 - staged(uForm, seed.w * 0.5 + seed.x * 0.5, 0.8), uSection * step(group, 0.09));
        world = mix(world, stream, free) + flow(world * 0.004 + seed.xyz, uTime * 0.6) * sin(free * 3.14159) * uSize * 0.35;

        // Drifting particles keep a colour of their own.
        tint = clamp(mix(tint, fract(seed.x * 13.0), free), 0.0, 1.0);
        vGlow = mix(mix(uTints[1], uTints[2], smoothstep(0.06, 0.32, tint)), mix(uTints[0], uTints[3], smoothstep(0.70, 0.95, tint)), smoothstep(0.34, 0.56, tint));

        // Light falls from above, with a little from the front.
        float up = clamp(n.y * 0.5 + 0.5, 0.0, 1.0), front = clamp(n.z, 0.0, 1.0);
        vLit = mix(0.03 + 0.80 * up * up * up + 0.30 * front * up + 0.22 * pow(1.0 - abs(n.z), 3.0), 0.72, free);
        vLoose = max(loose, free);
        vSoft = free * uBegin;
        vAlpha = mix(mix(0.34, 1.0, smoothstep(-0.25, 0.25, n.z)), 1.0, loose) * (1.0 - free * (0.25 + 0.5 * seed.x))
          * mix(1.0, max(drifter * uFaint * 0.62, 1.0 - smoothstep(0.10, 0.75, free)), vSoft) * smoothstep(0.0, 0.15, uBegin + uForm);
        vAlpha *= mix(1.0, smoothstep(-0.30, 0.30, (world.z - uCentre.z) / uSize), uRound * (1.0 - free));   // the far side of the code column
        vec3 view = world - vec3(0.0, 0.0, ${DISTANCE}.0);
        gl_Position = vec4(view.xy * uLens, (view.z * ${NEAR + FAR}.0 + ${2 * NEAR * FAR}.0) / ${NEAR - FAR}.0, -view.z);
        gl_PointSize = uScale * (clamp(uSize / 210.0, 0.72, 1.0) * (1.7 + 1.1 * seed.y) + 1.5 * vLoose * seed.x * (1.0 - vSoft) + free * 1.5 + vSoft * 3.5) * 1900.0 / -view.z;
      }`;
  const fragmentShader = `#version 300 es
      precision highp float;
      uniform vec3 uDeep; uniform float uLight;
      in float vLit, vLoose, vAlpha, vSoft; in vec3 vGlow; out vec4 colour;
      void main() {
        float away = length(gl_PointCoord - 0.5);
        if (away > 0.5 || vAlpha < 0.01) discard;
        vec3 lit = mix(mix(uDeep, vGlow, mix(0.42, 0.22, uLight) + 0.36 * smoothstep(0.55, 0.92, min(vGlow.r, vGlow.b))), vGlow, clamp(vLit, 0.0, 1.0));
        lit += (1.0 - uLight) * vec3(0.34) * smoothstep(0.75, 1.15, vLit) * (1.0 - vLoose);
        colour = vec4(mix(lit, vGlow, vLoose * 0.75), vAlpha * mix(1.0, smoothstep(0.5, 0.12, away), vSoft));
      }`;

  const diagnostics = { engine: 'WebGL', frames: 0, meanFrameMs: 0, shaderErrors: 0, contextLost: false };
  canvas.heroDiagnostics = diagnostics;
  let spots, made;                   // rebuilt if the browser drops the graphics context
  function setup() {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fragmentShader]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { diagnostics.shaderErrors++; return false; }
    gl.useProgram(program);
    spots = {};
    for (const name in uniforms) spots[name] = gl.getUniformLocation(program, name);
    gl.uniform1i(spots.uPlaces, 0); gl.uniform1i(spots.uNormals, 1);
    [gl.RGBA32F, gl.RGBA8_SNORM].forEach((format, unit) => {
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture);
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, WIDE, ROWS * shapes.length);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'seed');
    gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 0, 0);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    made = new Set();
    return true;
  }
  // Works out a shape the first time it is asked for.
  function need(s) {
    if (made.has(s)) return;
    made.add(s);
    const { points, normals } = make(s);
    gl.activeTexture(gl.TEXTURE0); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, s * ROWS, WIDE, ROWS, gl.RGBA, gl.FLOAT, points);
    gl.activeTexture(gl.TEXTURE1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, s * ROWS, WIDE, ROWS, gl.RGBA, gl.BYTE, normals);
  }
  // The rest are made one by one while the browser has nothing better to do.
  const whenIdle = window.requestIdleCallback ? work => requestIdleCallback(work, { timeout: 1500 }) : work => setTimeout(work, 120);
  function prepare() {
    if (lost) return;
    const next = shapes.findIndex((_, s) => !made.has(s));
    if (next < 0) return;
    need(next); whenIdle(prepare);
  }
  const three = new Set(['uCentre', 'uPointer', 'uDeep']), two = new Set(['uBox', 'uLens']);
  function render() {
    need(uniforms.uFrom); if (uniforms.uMorph > 0) need(uniforms.uTo);
    for (const name in uniforms) {
      const value = uniforms[name];
      if (name === 'uTurn') gl.uniformMatrix3fv(spots.uTurn, false, value);
      else if (name === 'uTints') gl.uniform3fv(spots.uTints, value);
      else if (three.has(name)) gl.uniform3fv(spots[name], value);
      else if (two.has(name)) gl.uniform2fv(spots[name], value);
      else if (name !== 'uPlaces' && name !== 'uNormals') gl.uniform1f(spots[name], value);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, COUNT);
  }
  if (!setup()) return null;

  function readTheme() {
    const style = getComputedStyle(document.documentElement);
    const read = name => { const hex = parseInt(style.getPropertyValue(name).trim().slice(1), 16); return [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(v => v / 255); };
    ['', '-blue', '-aqua', '-white'].forEach((tint, i) => uniforms.uTints.set(read('--visual' + tint), i * 3));
    uniforms.uDeep = read('--visual-deep');
    uniforms.uLight = document.documentElement.classList.contains('light') ? 1 : 0;
    uniforms.uFaint = parseFloat(style.getPropertyValue('--visual-opacity')) || 0.5;
  }
  readTheme();

  let frame = 0, last = 0, time = 0, lost = false, skip = false, waited = 0, lastScroll = window.scrollY;
  let boxW = 0, boxH = 0, top = 0, left = 0, view = 1;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, on: 0, ton: 0 };
  // The places where particles gather, and how far they have (0 to 1).
  const places = [slot, ...document.querySelectorAll('[data-shape]')].map(el => ({ el }));
  let active = places[0], form = 0, begun = false, since = 0;
  // The place nearest the middle of the screen, if one is properly in view.
  function choose(shift) {
    let best = null, nearest = 1;
    for (const place of places) {
      const r = place.el.getBoundingClientRect();
      if (!r.height) continue;                          // hidden at this screen size
      place.x = r.left + r.width / 2; place.y = r.top + shift + r.height / 2; place.w = r.width; place.h = r.height;
      const off = Math.abs(place.y / window.innerHeight - 0.5) / (place === active ? 0.44 : 0.38);
      if (off < nearest) { nearest = off; best = place; }
    }
    return best;
  }
  const scrollAt = now => options.scrollY ? options.scrollY(now) : window.scrollY;

  function draw(now, step = 0) {
    if (lost || !boxW) return;
    const scroll = typeof now === 'number' ? scrollAt(now) : window.scrollY, still = options.isPaused();
    const best = choose(window.scrollY - scroll);
    if (still) { active = best || active; form = best ? 1 : 0; begun = true; }
    else {
      if (best !== active && best && form === 0) { active = best; since = time; }
      const wanted = best && best === active ? 1 : 0;
      form = wanted > form ? Math.min(1, form + step / (begun ? 1.5 : 2.6)) : wanted < form ? Math.max(0, form - step / 0.9) : form;
      if (form === 1 || scroll > view * 0.3) begun = true;
    }
    const hero = active === places[0], shape = named[active.el.dataset.shape], turned = active.el.turned;
    const shown = Math.max(0, time - since - 2.6), turnNo = Math.floor(shown / (HOLD + CHANGE)), into = shown - turnNo * (HOLD + CHANGE);
    uniforms.uFrom = hero ? turnNo % HERO : shape; uniforms.uTo = hero ? (turnNo + 1) % HERO : shape;
    uniforms.uMorph = still || !hero ? 0 : Math.max(0, (into - HOLD) / CHANGE);
    uniforms.uTime = time; uniforms.uRound = turned === undefined ? 0 : 0.92;
    uniforms.uForm = form; uniforms.uSection = hero ? 0 : 1;
    uniforms.uBegin += ((begun ? 1 : 0) - uniforms.uBegin) * (still ? 1 : 0.06);
    uniforms.uDrift = scroll / view * 0.30 + time * 0.008;
    uniforms.uSize = hero ? Math.min(active.w * 0.36, active.h * 0.46) : Math.min(active.w * 0.38, active.h * 0.46);
    uniforms.uPointer = [pointer.x * window.innerWidth, -pointer.y * window.innerHeight + (boxH / 2 + top - window.innerHeight / 2), pointer.on];
    uniforms.uCentre = [active.x - left - boxW / 2, boxH / 2 + top - active.y, 0];
    const angles = turned !== undefined ? [0.06 + pointer.y * 0.12, time * 0.12 - turned, 0]   // turns with the projects
      : [0.10 + pointer.y * 0.30 + 0.05 * Math.sin(time * 0.5), (hero ? -0.32 : -0.22) + 0.38 * Math.sin(time * 0.32) + pointer.x * 0.5, 0];
    const m = rotation(...angles);
    uniforms.uTurn.set([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]);
    render();
    diagnostics.frames++;
  }
  function tick(now) {
    frame = 0;
    if (options.isPaused() || document.hidden || lost) { last = 0; return; }
    const delta = last ? Math.min((now - last) / 1000, 0.06) : 1 / 60;
    if (last) diagnostics.meanFrameMs = diagnostics.meanFrameMs * 0.95 + (now - last) * 0.05;
    last = now; time += delta;
    const scroll = scrollAt(now), moving = scroll !== lastScroll; lastScroll = scroll;
    const ease = 1 - Math.exp(-delta * 4.5);
    for (const [a, b] of [['x', 'tx'], ['y', 'ty'], ['on', 'ton']]) pointer[a] += (pointer[b] - pointer[a]) * ease;
    skip = scroll > view && !moving && !skip && (form === 0 || form === 1) && Math.abs(pointer.tx - pointer.x) < 0.01;  // idle: half the frames
    waited += delta;
    if (!skip) { draw(now, waited); waited = 0; }
    frame = requestAnimationFrame(tick);
  }
  function start() { if (!frame && !options.isPaused() && !document.hidden && !lost) frame = requestAnimationFrame(tick); }
  function refresh() { if (frame) { cancelAnimationFrame(frame); frame = 0; } last = 0; draw(); start(); }
  function resize() {
    const box = canvas.getBoundingClientRect(), w = box.width, h = box.height;
    if (!w || !h) return;
    top = box.top; left = box.left; view = h + 2 * top; // the canvas overhangs the screen
    uniforms.uBox = [w, h];
    if (w !== boxW || h !== boxH) {
      boxW = w; boxH = h;
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(5e6 / (w * h)));
      canvas.width = Math.floor(w * ratio); canvas.height = Math.floor(h * ratio); gl.viewport(0, 0, canvas.width, canvas.height);
      uniforms.uScale = ratio; uniforms.uLens = [2 * DISTANCE / w, 2 * DISTANCE / h];
    }
    draw();
  }
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('load', resize, { once: true });
  document.fonts?.ready.then(resize);
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(slot);
  window.addEventListener('scroll', () => { if (options.isPaused()) draw(); }, { passive: true });
  window.addEventListener('pointermove', event => {
    if (options.isPaused() || event.pointerType === 'touch') return;
    pointer.tx = event.clientX / window.innerWidth - 0.5; pointer.ty = event.clientY / window.innerHeight - 0.5; pointer.ton = 1;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { pointer.ton = 0; });
  document.addEventListener('visibilitychange', refresh);
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; diagnostics.contextLost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = !setup(); diagnostics.contextLost = lost; resize(); start(); whenIdle(prepare); });
  resize(); start(); whenIdle(prepare);
  return { draw: () => { readTheme(); draw(); }, refresh, diagnostics };
};
