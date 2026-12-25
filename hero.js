/* Hero visual, drawn with Three.js on the fixed #light-trails canvas.
   glass:  a large </> in green glass. Further down, soft glass shapes drift
           behind the page, blurred and dimmed.
   pixels: a sea of pixels that rolls in waves and rises under the pointer.
   parts:  interface parts float around the panel (HTML, see .hero-parts); the
           canvas only adds the soft shapes further down.
   Classic script, so the page keeps working from file:// and static hosting. */
window.createHeroVisual = (canvas, options) => {
  const T = window.THREE, slot = document.querySelector('.hero-slot');
  if (!T || !slot) return null;
  let renderer;
  try { renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }); }
  catch (_) { return null; }
  renderer.outputColorSpace = T.LinearSRGBColorSpace;   // colours below are already sRGB
  renderer.setClearColor(0, 0);
  const kind = options.kind;

  // One world unit is one CSS pixel at z = 0.
  const DISTANCE = 1900;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 1, 100, 9000);
  camera.position.z = DISTANCE;

  // A round glass rod along a flat path, with soft corners and rounded ends.
  function rod(corners, R) {
    const path = new T.CurvePath(), P = corners.map(c => new T.Vector3(c[0], c[1], 0)), soft = 0.24;
    let from = P[0];
    for (let i = 1; i < P.length; i++) {
      if (i === P.length - 1) { path.add(new T.LineCurve3(from, P[i])); break; }
      const a = P[i].clone().lerp(P[i - 1], soft / P[i].distanceTo(P[i - 1]));
      const b = P[i].clone().lerp(P[i + 1], soft / P[i].distanceTo(P[i + 1]));
      path.add(new T.LineCurve3(from, a)); path.add(new T.QuadraticBezierCurve3(a, P[i], b)); from = b;
    }
    const length = path.getLength(), rings = [], round = 48, positions = [], indices = [];
    for (let i = 0; i <= 14; i++) rings.push(R * (1 - Math.cos(i / 14 * Math.PI / 2)));
    for (let i = 1; i < 120; i++) rings.push(R + (length - 2 * R) * i / 120);
    for (let i = 14; i >= 0; i--) rings.push(length - R * (1 - Math.cos(i / 14 * Math.PI / 2)));
    rings.forEach((d, i) => {
      const u = Math.min(1, d / length), p = path.getPointAt(u);
      const t = path.getPointAt(Math.min(1, u + 1e-3)).sub(path.getPointAt(Math.max(0, u - 1e-3))).normalize();
      const end = Math.min(d, length - d), r = end >= R ? R : Math.max(1e-4, Math.sqrt(Math.max(0, R * R - (R - end) ** 2)));
      for (let k = 0; k < round; k++) {
        const a = k / round * Math.PI * 2, c = Math.cos(a) * r;
        positions.push(p.x - t.y * c, p.y + t.x * c, Math.sin(a) * r);
        if (i) { const n = i * round, m = (k + 1) % round; indices.push(n - round + k, n - round + m, n + k, n + k, n - round + m, n + m); }
      }
    });
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    return geometry;
  }
  const uniforms = {
    uTime: { value: 0 }, uCalm: { value: 0 }, uIn: { value: 0 }, uScale: { value: 1 }, uLight: { value: 0 },
    uGlow: { value: new T.Vector3() }, uDeep: { value: new T.Vector3() }, uPointer: { value: new T.Vector3() },
  };
  const glass = new T.ShaderMaterial({
    uniforms, transparent: true, side: T.DoubleSide,
    vertexShader: `
      varying vec3 vN, vP;
      void main() { vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `
      uniform vec3 uGlow, uDeep; uniform float uCalm, uIn, uLight;
      varying vec3 vN, vP;
      float box(vec2 p, vec2 at, vec2 size, float soft) { vec2 d = abs(p - at) - size; return smoothstep(soft, -soft, max(d.x, d.y)); }
      void main() {
        vec3 v = normalize(-vP), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
        float facing = clamp(dot(n, v), 0.0, 1.0), rim = pow(1.0 - facing, 2.4);
        vec3 r = reflect(-v, n);
        // A little studio: one tall window, one small lamp, light from below.
        float window = box(r.xy, vec2(-0.48, 0.50), vec2(0.12, 0.34), 0.16);
        float lamp = box(r.xy, vec2(0.52, 0.50), vec2(0.10, 0.30), 0.14);
        // Light bends through the rod and gathers on the side away from it.
        float gather = pow(clamp(dot(n, normalize(vec3(0.62, -0.62, 0.42))), 0.0, 1.0), 3.0);
        vec3 color = mix(uDeep, uGlow, 0.10 + 0.62 * gather + 0.55 * rim);
        color += mix(uGlow, vec3(1.0), 0.72) * (0.85 * window + 0.62 * lamp);
        color += uGlow * 0.10 * smoothstep(-0.2, 1.0, n.y);
        float alpha = clamp(mix(0.60, 0.74, uLight) + 0.40 * rim + 0.30 * gather + window + 0.5 * lamp, 0.0, 1.0);
        gl_FragColor = vec4(mix(color, uGlow * 0.92, uCalm), mix(alpha, 1.0, uCalm) * uIn);
      }`,
  });
  // Only the nearest surface is drawn, so the rods never show their own insides.
  const shapes = {
    '<': rod([[0.42, 0.92], [-0.46, 0], [0.42, -0.92]], 0.17),
    '/': rod([[0.36, 1.24], [-0.36, -1.24]], 0.17),
    '>': rod([[-0.42, 0.92], [0.46, 0], [-0.42, -0.92]], 0.17),
  };
  const mark = new T.Group(), trail = new T.Group();
  scene.add(mark, trail);
  const glyphs = kind === 'glass' ? ['<', '/', '>'].map(name => {
    const mesh = new T.Mesh(shapes[name], glass); mark.add(mesh); return mesh;
  }) : [];

  // The sea of pixels: a grid of points, seen low across the surface.
  let field = null;
  if (kind === 'pixels') {
    const COLS = 170, ROWS = 84, spots = new Float32Array(COLS * ROWS * 3);
    for (let i = 0; i < COLS * ROWS; i++) spots.set([(i % COLS) / (COLS - 1) - 0.5, 0, Math.floor(i / COLS) / (ROWS - 1)], i * 3);
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(spots, 3));
    field = new T.Points(geometry, new T.ShaderMaterial({
      uniforms, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: `
        uniform float uTime, uScale, uCalm, uIn; uniform vec3 uPointer; varying float vHigh, vFade;
        void main() {
          vec3 p = vec3(position.x * 4200.0, 0.0, 560.0 - position.z * 3000.0);
          float t = uTime * 0.55;
          float h = sin(p.x * 0.0031 + t) * 0.5 + sin(p.z * 0.0042 - t * 1.3 + p.x * 0.0012) * 0.55 + sin((p.x + p.z) * 0.0067 + t * 0.8) * 0.22;
          vec4 flat_ = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          float near = exp(-dot((flat_.xy / flat_.w - uPointer.xy) * vec2(1.5, 1.9), (flat_.xy / flat_.w - uPointer.xy) * vec2(1.5, 1.9)) * 5.0) * uPointer.z;
          p.y = (h * 105.0 + near * 130.0) * uIn;
          vHigh = clamp(h * 0.42 + 0.42 + near * 0.6, 0.0, 1.0);
          vec4 q = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * q;
          float x = gl_Position.x / gl_Position.w;
          vFade = mix(smoothstep(-0.55, 0.25, x) * 0.94 + 0.06, 1.0, uCalm) * smoothstep(1.0, 0.45, position.z) * uIn;
          gl_PointSize = uScale * (4.0 + 5.5 * vHigh) * (1900.0 / -q.z) * (1.0 + uCalm * 2.5);
        }`,
      fragmentShader: `
        uniform vec3 uGlow, uDeep; varying float vHigh, vFade;
        void main() {
          vec2 d = abs(gl_PointCoord - 0.5); float edge = smoothstep(0.5, 0.42, max(d.x, d.y));
          gl_FragColor = vec4(mix(uDeep * 1.5, uGlow, vHigh * vHigh), edge * vFade * (0.25 + 0.75 * vHigh));
        }`,
    }));
    field.frustumCulled = false; scene.add(field);
  }

  let maxBlur = 0, dimmed = 1, look = null;
  // Colours per theme, and how blurred and faint it gets below the hero: styles.css.
  function readTheme() {
    const style = getComputedStyle(document.documentElement);
    for (const [uniform, name] of [[uniforms.uGlow, '--visual'], [uniforms.uDeep, '--visual-deep']]) {
      const hex = parseInt(style.getPropertyValue(name).trim().slice(1), 16);
      uniform.value.set(hex >> 16 & 255, hex >> 8 & 255, hex & 255).divideScalar(255);
    }
    uniforms.uLight.value = document.documentElement.classList.contains('light') ? 1 : 0;
    maxBlur = parseFloat(style.getPropertyValue('--visual-blur')) || 0;
    dimmed = parseFloat(style.getPropertyValue('--visual-opacity')) || 1;
    look = null;
  }
  readTheme();

  const diagnostics = { engine: 'Three.js / WebGL', frames: 0, meanFrameMs: 0, shaderErrors: 0, contextLost: false };
  canvas.heroDiagnostics = diagnostics;
  renderer.debug.onShaderError = () => { diagnostics.shaderErrors++; };
  let frame = 0, last = 0, time = 0, lost = false, skip = false, spin = 0, lastScroll = window.scrollY;
  let boxW = 0, boxH = 0, view = 1, middle = 0, ratio = 1, soft = false, builtFor = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, on: 0, ton: 0 };

  // The hero shape leaves with the hero; the soft ones follow at half speed.
  function travel(scroll) {
    const from = middle + view * 0.08, ease = view * 0.5, past = scroll - from;
    return past <= 0 ? scroll : from + past * 0.5 + ease * 0.5 * (1 - Math.exp(-past / ease));
  }
  function buildTrail(pageHeight) {
    trail.clear();
    if (field) return;
    const size = Math.max(150, Math.min(boxW * 0.24, view * 0.36)), step = view * 0.62;
    const depth = travel(Math.max(0, pageHeight - view)) + view, names = ['>', '/', '<'];
    for (let i = 0, y = 0; y < depth; i++, y += step) {
      const mesh = new T.Mesh(shapes[names[i % 3]], glass);
      mesh.position.set(boxW * [0.34, -0.30, 0.06, -0.38, 0.30][i % 5], -y, -200);
      mesh.scale.setScalar(size * [1.1, 0.95, 1.2][i % 3]);
      mesh.userData.turn = i * 1.7;
      trail.add(mesh);
    }
  }
  function applyRatio() {                               // blurred, it needs few pixels
    const r = soft ? Math.min(ratio, 0.5) : ratio;
    renderer.setPixelRatio(r); renderer.setSize(boxW, boxH, false);
    uniforms.uScale.value = r;
  }
  const scrollAt = now => options.scrollY ? options.scrollY(now) : window.scrollY;
  function draw(now) {
    if (lost || !boxW) return;
    const scroll = typeof now === 'number' ? scrollAt(now) : window.scrollY;
    const shown = options.isPaused() || scroll > view * 0.4 ? 9 : time;
    const arrive = delay => 1 - Math.pow(1 - Math.max(0, Math.min(1, (shown - delay) / 1.5)), 4);
    let focus = Math.max(0, Math.min(1, (scroll - middle + view * 0.27) / (view * 0.6)));
    focus = focus * focus * (3 - 2 * focus);
    const next = focus ? `${(focus * maxBlur).toFixed(1)}px` : '';
    if (next !== look) {
      look = next;
      canvas.style.filter = next && `blur(${next})`;
      canvas.style.opacity = next && (1 - focus * (1 - dimmed)).toFixed(3);
    }
    if (soft !== focus > 0.6) { soft = focus > 0.6; applyRatio(); }
    uniforms.uTime.value = time; uniforms.uCalm.value = focus; uniforms.uIn.value = arrive(0);
    uniforms.uPointer.value.set(pointer.x * 2, -pointer.y * 2, pointer.on);
    const moved = travel(scroll);
    mark.position.y = boxH / 2 - middle - (boxH - view) / 2 + moved;
    mark.visible = moved < middle + view;
    mark.rotation.set(pointer.y * 0.22, pointer.x * 0.35, 0);
    glyphs.forEach((mesh, i) => {
      const a = arrive(0.15 + i * 0.16);
      mesh.rotation.set(0.10 * Math.sin(time * 0.5 + i), [0.42, 0.25, -0.42][i] + 0.16 * Math.sin(time * 0.6 + i * 1.3) + (1 - a) * 1.8 + spin * 1.4, 0.03 * Math.sin(time * 0.45 + i * 2));
      mesh.position.y = mesh.userData.y + 0.035 * Math.sin(time * 0.7 + i * 1.6) - (1 - a) * 0.5;
      mesh.scale.setScalar(Math.max(0.001, a));
    });
    trail.position.set(-pointer.x * 30, boxH / 2 - middle - view * 1.15 + moved, 0);
    trail.children.forEach(m => m.rotation.set(0.15, 0.5 * Math.sin(time * 0.25 + m.userData.turn), 0.35 * Math.sin(time * 0.18 + m.userData.turn)));
    trail.visible = !field && (scroll > 0 || kind === 'parts');
    if (field) { field.position.y = -view * 0.30; field.rotation.x = 0.17; }
    renderer.render(scene, camera);
    diagnostics.frames++;
  }
  function tick(now) {
    frame = 0;
    if (options.isPaused() || document.hidden || lost) { last = 0; return; }
    const delta = last ? Math.min((now - last) / 1000, 0.06) : 1 / 60;
    if (last) diagnostics.meanFrameMs = diagnostics.meanFrameMs * 0.95 + (now - last) * 0.05;
    last = now; time += delta;
    const scroll = scrollAt(now), speed = Math.max(-1, Math.min(1, (scroll - lastScroll) / window.innerHeight / delta * 0.5));
    lastScroll = scroll;
    spin += (speed - spin) * (1 - Math.exp(-delta * 4));
    const ease = 1 - Math.exp(-delta * 3.5);
    for (const [a, b] of [['x', 'tx'], ['y', 'ty'], ['on', 'ton']]) pointer[a] += (pointer[b] - pointer[a]) * ease;
    if (kind === 'parts' && scroll < view) { slot.style.setProperty('--px', pointer.x.toFixed(4)); slot.style.setProperty('--py', pointer.y.toFixed(4)); }
    skip = soft && speed === 0 && !skip;                // idle and blurred: half the frames
    if (!skip) draw(now);
    frame = requestAnimationFrame(tick);
  }
  function start() { if (!frame && !options.isPaused() && !document.hidden && !lost) frame = requestAnimationFrame(tick); }
  function refresh() { if (frame) { cancelAnimationFrame(frame); frame = 0; } last = 0; draw(); start(); }
  function resize() {
    const box = canvas.getBoundingClientRect(), area = slot.getBoundingClientRect(), w = box.width, h = box.height;
    if (!w || !h) return;
    const pageHeight = document.documentElement.scrollHeight, resized = w !== boxW || h !== boxH, rebuilt = resized || pageHeight !== builtFor;
    boxW = w; boxH = h; builtFor = pageHeight;
    view = h + 2 * box.top;                             // the canvas overhangs the screen
    ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(5e6 / (w * h)));
    if (resized) applyRatio();
    middle = area.top + window.scrollY + area.height / 2;
    if (rebuilt) buildTrail(pageHeight);
    camera.fov = 2 * Math.atan(h / 2 / DISTANCE) * 180 / Math.PI;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (glyphs.length) {
      const stacked = window.innerWidth <= 800;
      const size = stacked ? Math.min(area.width * 0.24, area.height * 0.34) : Math.min(area.width * 0.30, area.height * 0.33);
      mark.scale.setScalar(size);
      mark.position.x = area.left - box.left + area.width / 2 - w / 2;
      // Beside the panel on wide screens, close together on their own on phones.
      const wide = area.width / size;
      const at = stacked ? [-1.18, 0, 1.18] : [-wide / 2 + 0.55, 0.12 * wide, wide * 0.60];
      glyphs.forEach((mesh, i) => { mesh.position.x = at[i]; mesh.userData.y = 0; });
    }
    draw();
  }
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('load', resize, { once: true });
  document.fonts?.ready.then(resize);
  if ('ResizeObserver' in window) { const o = new ResizeObserver(resize); o.observe(slot); o.observe(document.body); }
  window.addEventListener('scroll', () => { if (options.isPaused()) draw(); }, { passive: true });
  window.addEventListener('pointermove', event => {
    if (options.isPaused() || event.pointerType === 'touch') return;
    pointer.tx = event.clientX / window.innerWidth - 0.5; pointer.ty = event.clientY / window.innerHeight - 0.5; pointer.ton = 1;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { pointer.ton = 0; });
  document.addEventListener('visibilitychange', refresh);
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); lost = true; diagnostics.contextLost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; diagnostics.contextLost = false; resize(); start(); });
  resize(); start();
  return { draw: () => { readTheme(); draw(); }, refresh, diagnostics };
};
