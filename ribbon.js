/* Three.js ribbon renderer. Classic scripts keep file:// and static hosting usable.
   The ribbon is one long path laid out in page space: a tight hairpin in the
   hero, then a serpentine that runs the full document height. It scrolls 1:1
   with the content, stays razor sharp through the hero and falls out of focus
   into soft aurora bands behind the sections below. */
window.createRibbonExperience = function (canvas, options) {
  if (!window.THREE) return null;
  const T = window.THREE;
  let renderer;
  try { renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' }); }
  catch (_) { return null; }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = T.LinearSRGBColorSpace;
  const camera = new T.Camera();
  const scene = new T.Scene();
  const post = new T.Scene();

  // Path control points: [x as a fraction of the viewport width,
  // y in viewport heights from the top of the page, fan half-width].
  // Cubic Bezier segments share their end knots, so 3 * segments + 1 points.
  const MAX_SEGS = 24;
  const HERO_PATH = [
    [1.20, 0.05, 0.15],
    [0.78, 0.16, 0.125], [0.37, 0.40, 0.036], [0.365, 0.675, 0.006],    // sweep in to the hairpin
    [0.366, 0.722, 0.02], [0.60, 0.80, 0.10], [0.70, 1.15, 0.13],       // fan out to the lower right
    [0.735, 1.27, 0.13], [0.80, 1.45, 0.10], [0.78, 1.62, 0.08],        // gather down the right side
    [0.765, 1.75, 0.08], [0.10, 2.10, 0.05], [0.10, 2.28, 0.02],        // cross to a left-hand turn
    [0.10, 2.44, 0.05], [0.88, 3.05, 0.12], [0.88, 3.45, 0.05],         // and back to the right
  ];
  const pathData = new Float32Array((MAX_SEGS * 3 + 1) * 3);
  function buildPath(pageHeights) {
    const points = HERO_PATH.map(point => point.slice());
    let left = true;
    while ((points.length - 1) / 3 < MAX_SEGS && points[points.length - 1][1] < pageHeights + 0.6) {
      const previous = points[points.length - 1];
      const index = (points.length - 1) / 3;
      const x = left ? 0.13 + 0.03 * Math.sin(index * 2.1) : 0.87 - 0.03 * Math.sin(index * 1.7);
      const y = previous[1] + 1.05;
      points.push([previous[0], previous[1] + 0.4, 0.09], [x, y - 0.4, 0.13], [x, y, 0.05]);
      left = !left;
    }
    points.forEach((point, index) => pathData.set(point, index * 3));
    return (points.length - 1) / 3;
  }

  const uniforms = {
    uPath: { value: pathData }, uSegs: { value: 5 },
    uReveal: { value: 0 }, uTime: { value: 0 }, uFlow: { value: 0 }, uVel: { value: 0 }, uScrollPx: { value: 0 }, uLight: { value: 0 },
    uUnit: { value: 1 }, uFan: { value: 1 }, uFocus: { value: 1 },
    uResolution: { value: new T.Vector2(1, 1) }, uPointer: { value: new T.Vector2() },
  };
  const curve = `
    uniform vec3 uPath[${MAX_SEGS * 3 + 1}];
    uniform float uSegs, uTime, uUnit, uFan, uScrollPx, uVel;
    uniform vec2 uResolution, uPointer;
    vec3 spine(float u) {
      float s = clamp(floor(u), 0.0, uSegs - 1.0);
      float t = clamp(u - s, 0.0, 1.0);
      int i = int(s) * 3;
      vec3 a = uPath[i], b = uPath[i + 1], c = uPath[i + 2], d = uPath[i + 3];
      float q = 1.0 - t;
      return q*q*q*a + 3.0*q*q*t*b + 3.0*q*t*t*c + t*t*t*d;
    }
    vec2 toPage(vec3 c) { return vec2(c.x * uResolution.x, c.y * uUnit); }
    // Page-space position in CSS pixels of one strand at parameter u.
    vec2 ribbon(float u, float lane, float seed) {
      vec3 c = spine(u);
      vec2 p = toPage(c);
      vec2 tangent = normalize(toPage(spine(u + 0.003)) - toPage(spine(u - 0.003)));
      vec2 normal = vec2(-tangent.y, tangent.x);
      // The fan breathes slowly and flares open while the page is moving.
      float width = c.z * uFan * (1.0 + 0.08 * sin(uTime * 0.45 + u * 1.9) + 0.22 * uVel);
      float offset = lane * (0.82 + 0.18 * sin(u * 1.7 + seed * 6.283 + uTime * 0.12))
        + 0.14 * sin(u * 2.6 + seed * 31.0 + uTime * 0.33)
        + 0.05 * sin(u * 7.3 + seed * 57.0 - uTime * 0.52);
      p += normal * offset * width;
      // The open ends of the fan lean toward the pointer; the pinched turns hold still.
      p += uPointer * width * 0.8 * (0.65 + 0.35 * sin(seed * 20.0));
      return p;
    }
    vec4 toClip(vec2 p) {
      vec2 clip = vec2(p.x, p.y - uScrollPx) / uResolution * 2.0 - 1.0;
      return vec4(clip.x, -clip.y, 0.0, 1.0);
    }
  `;
  const vertex = `
    attribute vec4 aData;
    attribute vec2 aSide;
    varying float vSide, vU, vSeed, vTint, vBright;
    ${curve}
    void main() {
      float u = aData.x;
      vec2 p = ribbon(u, aData.y, aData.w);
      vec2 tangent = normalize(ribbon(u + 0.004, aData.y, aData.w) - p);
      p += vec2(-tangent.y, tangent.x) * aSide.x * aData.z;
      gl_Position = toClip(p);
      vSide = aSide.x; vU = u; vSeed = aData.w; vTint = aSide.y; vBright = step(1.2, aData.z);
    }
  `;
  const fragment = `
    uniform float uTime, uFlow, uReveal;
    varying float vSide, vU, vSeed, vTint, vBright;
    void main() {
      float edge = pow(max(0.0, 1.0 - abs(vSide)), 1.4);
      vec3 color = mix(vec3(0.72, 0.95, 0.30), vec3(0.20, 0.58, 0.90), vTint);
      float flow = 0.72 + 0.28 * sin(vU * 9.0 - uFlow * 0.7 + vSeed * 23.0);
      float intensity = (0.045 + vSeed * 0.16) * flow * (1.0 + vBright * 0.9);
      // Comets of light run down roughly half the strands, faster while scrolling.
      float comet = pow(fract(vU * 0.55 - uFlow * 0.16 + vSeed * 7.0), 16.0) * step(0.5, fract(vSeed * 13.7));
      intensity += comet * 0.55;
      color = mix(color, vec3(1.0, 1.0, 0.86), comet * 0.65);
      // The turn breathes, and flares once as the strands first pass through it.
      float turn = exp(-pow(vU - 1.0, 2.0) * 10.0);
      intensity *= 1.0 + turn * (0.2 * sin(uTime * 1.1) + 1.8 * exp(-pow((uReveal - 0.78) * 3.0, 2.0)));
      // Every strand draws in from the upper-right tip, through the turn, and on
      // down, led by a bright point of light.
      float head = (uReveal - 0.15 - vSeed * 0.22) * 2.3 + max(0.0, uReveal - 1.25) * 30.0;
      float formed = 1.0 - smoothstep(head - 0.22, head, vU);
      intensity *= 1.0 + 3.0 * smoothstep(head - 0.6, head - 0.1, vU) * step(uReveal, 2.2);
      gl_FragColor = vec4(color * intensity, edge * formed);
    }
  `;
  const material = new T.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader: fragment, transparent: true, blending: T.AdditiveBlending, depthTest: false, depthWrite: false, side: T.DoubleSide });
  const dustMaterial = new T.ShaderMaterial({ uniforms, transparent: true, blending: T.AdditiveBlending, depthTest: false, depthWrite: false,
    vertexShader: `
      attribute vec4 aSeed;
      uniform float uReveal;
      varying float vOpacity;
      ${curve}
      void main() {
        float u = mod(aSeed.x + uTime * 0.006, uSegs - 0.02) + 0.01;
        vec2 p = ribbon(u, aSeed.y, aSeed.z);
        p += vec2(sin(aSeed.z * 71.0 + uTime * 0.05), cos(aSeed.z * 91.0 - uTime * 0.04)) * 0.03 * uFan;
        gl_Position = toClip(p);
        gl_PointSize = aSeed.w;
        float twinkle = 0.55 + 0.45 * sin(uTime * (0.6 + aSeed.z) + aSeed.z * 40.0);
        vOpacity = twinkle * (0.25 + 0.5 * aSeed.z) * smoothstep(0.9, 1.9, uReveal - u * 0.2);
      }`,
    fragmentShader: `varying float vOpacity; void main() { float a = 1.0 - smoothstep(0.05, 0.5, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(0.80, 0.96, 0.52, a * vOpacity); }`,
  });
  let ribbons = null, dust = null, builtSegs = 0, pixelRatio = 1;
  const random = n => { const s = Math.sin(n * 127.1 + 1) * 43758.5453; return s - Math.floor(s); };
  function buildGeometry(segs) {
    if (ribbons) { scene.remove(ribbons, dust); ribbons.geometry.dispose(); dust.geometry.dispose(); }
    const compact = window.innerWidth < 650;
    const strandCount = compact ? 84 : 150, steps = segs * (compact ? 36 : 48);
    const vertexCount = strandCount * (steps + 1) * 2;
    const positions = new Float32Array(vertexCount * 3), data = new Float32Array(vertexCount * 4), sides = new Float32Array(vertexCount * 2);
    const indices = new Uint32Array(strandCount * steps * 6);
    let v = 0, k = 0;
    for (let line = 0; line < strandCount; line++) {
      const seed = random(line);
      const lane = ((line + random(line + 400) - 0.5) / (strandCount - 1) - 0.5) * 2;
      const size = line % 11 === 0 ? 1.5 : 0.55 + seed * 0.45;
      // Blue strands gather on the inside of the hairpin, as in the reference.
      const tint = random(line + 900) < (lane > -0.85 && lane < -0.15 ? 0.42 : 0.05) ? 1 : 0;
      const base = v;
      for (let step = 0; step <= steps; step++) for (const side of [-1, 1]) {
        data.set([Math.min(step / steps * segs, segs - 0.01), lane, size, seed], v * 4);
        sides.set([side, tint], v * 2);
        v++;
      }
      for (let step = 0; step < steps; step++) { const n = base + step * 2; indices.set([n, n + 1, n + 2, n + 1, n + 3, n + 2], k); k += 6; }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
    geometry.setAttribute('aData', new T.BufferAttribute(data, 4));
    geometry.setAttribute('aSide', new T.BufferAttribute(sides, 2));
    geometry.setIndex(new T.BufferAttribute(indices, 1));
    ribbons = new T.Mesh(geometry, material); ribbons.frustumCulled = false;
    const dustCount = segs * (compact ? 34 : 56);
    const dustSeeds = new Float32Array(dustCount * 4);
    for (let i = 0; i < dustCount; i++) {
      const r = random(i + 2000);
      dustSeeds.set([random(i + 3000) * segs, (random(i + 4000) - 0.5) * 3.2, r, (r > 0.9 ? 3.2 + r * 3 : 1.2 + r * 2) * pixelRatio], i * 4);
    }
    const dustGeometry = new T.BufferGeometry();
    dustGeometry.setAttribute('position', new T.BufferAttribute(new Float32Array(dustCount * 3), 3));
    dustGeometry.setAttribute('aSeed', new T.BufferAttribute(dustSeeds, 4));
    dust = new T.Points(dustGeometry, dustMaterial); dust.frustumCulled = false;
    scene.add(ribbons, dust);
    builtSegs = segs;
  }

  // Half-float targets keep the wide, dark aurora gradients free of banding.
  const floatTargets = renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
  const targetOptions = { depthBuffer: false, stencilBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter, type: floatTargets ? T.HalfFloatType : T.UnsignedByteType };
  const sharp = new T.WebGLRenderTarget(1, 1, targetOptions);
  const blurA = new T.WebGLRenderTarget(1, 1, targetOptions);
  const blurB = new T.WebGLRenderTarget(1, 1, targetOptions);
  const wideA = new T.WebGLRenderTarget(1, 1, targetOptions);
  const wideB = new T.WebGLRenderTarget(1, 1, targetOptions);
  const quadGeometry = new T.PlaneGeometry(2, 2);
  const quadVertex = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
  const blurUniforms = { source: { value: null }, direction: { value: new T.Vector2() } };
  const blurMaterial = new T.ShaderMaterial({ uniforms: blurUniforms, vertexShader: quadVertex, depthTest: false, depthWrite: false, fragmentShader: `
    uniform sampler2D source; uniform vec2 direction; varying vec2 vUv;
    void main(){
      vec3 c=texture2D(source,vUv).rgb*0.227027;
      c+=(texture2D(source,vUv+direction*1.384615).rgb+texture2D(source,vUv-direction*1.384615).rgb)*0.316216;
      c+=(texture2D(source,vUv+direction*3.230769).rgb+texture2D(source,vUv-direction*3.230769).rgb)*0.070270;
      gl_FragColor=vec4(c,1.);
    }
  ` });
  const compositeUniforms = { ...uniforms, sharp: { value: sharp.texture }, bloom: { value: blurB.texture }, wide: { value: wideB.texture } };
  const composite = new T.ShaderMaterial({ uniforms: compositeUniforms, vertexShader: quadVertex, depthTest: false, depthWrite: false, fragmentShader: `
    uniform sampler2D sharp, bloom, wide;
    uniform float uLight, uScrollPx, uFocus, uUnit, uTime, uReveal;
    uniform vec2 uResolution, uPointer;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 lines = texture2D(sharp, vUv).rgb;
      vec3 glow = texture2D(bloom, vUv).rgb;
      vec3 haze = texture2D(wide, vUv).rgb;
      // Below the focus line the strands dissolve into out-of-focus bands.
      float pageY = (1.0 - vUv.y) * uResolution.y + uScrollPx;
      float defocus = smoothstep(uFocus - uUnit * 0.07, uFocus + uUnit * 0.07, pageY);
      vec3 energy = mix(lines * 1.6 + glow * 1.35 + haze * 0.95, haze * 3.8 + glow * 0.2, defocus);
      vec3 dark = vec3(0.0196, 0.0314, 0.0196) + (1.0 - exp(-energy * 1.2));
      // Blue and lime overlap to produce a warm white core at the turn.
      float core = dot(lines, vec3(0.3, 0.6, 0.1)) * (1.0 - defocus);
      dark += vec3(0.30, 0.20, 0.34) * core * core;
      // Light mode uses deep sage ink rather than pale additive light.
      float ink = 1.0 - exp(-dot(lines, vec3(0.3, 0.6, 0.1)) * 4.0 * (1.0 - defocus));
      float softInk = 1.0 - exp(-dot(mix(glow, haze * 2.6, defocus), vec3(0.3, 0.6, 0.1)) * 1.8);
      vec3 light = mix(vec3(0.937, 0.949, 0.91), vec3(0.25, 0.40, 0.15), softInk * 0.30);
      light = mix(light, vec3(0.18, 0.34, 0.12), ink * 0.85);
      // Dot grid behind the hero: faint at rest, lit by the ribbon's glow and
      // by the pointer, fading out toward the sections below.
      vec2 page = vec2(vUv.x * uResolution.x, pageY);
      vec2 cell = page / 26.0;
      float dots = 1.0 - smoothstep(0.6, 1.5, length(fract(cell) - 0.5) * 26.0);
      float twinkle = 0.75 + 0.25 * sin(uTime * 1.3 + hash(floor(cell)) * 6.283);
      vec2 toPointer = page - vec2((uPointer.x + 0.5) * uResolution.x, (uPointer.y + 0.5) * uResolution.y + uScrollPx);
      float torch = exp(-dot(toPointer, toPointer) / (170.0 * 170.0));
      float lit = dot(haze, vec3(0.3, 0.6, 0.1));
      float field = (1.0 - smoothstep(uUnit * 0.55, uUnit * 1.05, pageY)) * smoothstep(0.3, 1.6, uReveal);
      float grid = dots * field * twinkle * (0.10 + 0.55 * torch + min(lit * 9.0, 0.5));
      dark += vec3(0.74, 0.90, 0.52) * grid;
      light -= vec3(0.34, 0.26, 0.42) * grid * 0.7;
      vec3 color = mix(dark, light, uLight) + (hash(gl_FragCoord.xy) - 0.5) / 255.0;
      gl_FragColor = vec4(color, 1.0);
    }
  ` });
  const quad = new T.Mesh(quadGeometry, composite); quad.frustumCulled = false; post.add(quad);
  function blurPass(source, target, x, y) {
    blurUniforms.source.value = source.texture; blurUniforms.direction.value.set(x, y);
    renderer.setRenderTarget(target); renderer.render(post, camera);
  }

  let frame = 0, last = 0, time = 0, lost = false;
  let unit = 0, lastWidth = 0, flow = 0, velocity = 0, lastScroll = window.scrollY;
  let quality = 1, slowFrames = 0, sampledFrames = 0;
  const hero = document.querySelector('.hero-viewport');
  const pointer = new T.Vector2(), targetPointer = new T.Vector2();
  const diagnostics = { engine: 'Three.js / WebGL', frames: 0, meanFrameMs: 0, shaderErrors: 0, contextLost: false };
  canvas.ribbonDiagnostics = diagnostics;
  renderer.debug.onShaderError = () => { diagnostics.shaderErrors++; };
  function draw(scrollPx = window.scrollY) {
    if (lost || !ribbons) return;
    uniforms.uTime.value = time;
    uniforms.uFlow.value = flow;
    uniforms.uVel.value = options.isPaused() ? 0 : velocity;
    uniforms.uReveal.value = options.isPaused() ? 60 : time;
    uniforms.uLight.value = options.isLight() ? 1 : 0;
    uniforms.uScrollPx.value = scrollPx;
    uniforms.uPointer.value.copy(pointer);
    renderer.setRenderTarget(sharp); renderer.render(scene, camera);
    quad.material = blurMaterial;
    blurPass(sharp, blurA, 3 / sharp.width, 0);
    blurPass(blurA, blurB, 0, 3 / sharp.height);
    // Three widening passes at an eighth of the resolution make the aurora.
    blurPass(blurB, wideA, 1 / wideA.width, 0);
    blurPass(wideA, wideB, 0, 1 / wideA.height);
    blurPass(wideB, wideA, 2 / wideA.width, 0);
    blurPass(wideA, wideB, 0, 2 / wideA.height);
    blurPass(wideB, wideA, 3.5 / wideA.width, 0);
    blurPass(wideA, wideB, 0, 3.5 / wideA.height);
    quad.material = composite;
    renderer.setRenderTarget(null); renderer.render(post, camera);
    diagnostics.frames++;
    diagnostics.theme = options.isLight() ? 'light' : 'dark';
    diagnostics.time = time;
    diagnostics.scroll = scrollPx;
    diagnostics.quality = quality;
  }
  function tick(now) {
    frame = 0;
    if (options.isPaused() || document.hidden || lost) { last = 0; return; }
    const delta = last ? Math.min((now - last) / 1000, 0.06) : 1 / 60;
    if (last) diagnostics.meanFrameMs = diagnostics.meanFrameMs * .95 + (now - last) * .05;
    // Adaptive quality: if frames keep running long, render at a lower
    // resolution. Gaps over 100ms are a throttled or background tab, not load.
    if (last && now - last < 100) {
      sampledFrames++;
      if (now - last > 22) slowFrames++;
      if (sampledFrames >= 90) {
        if (slowFrames > 30 && quality > 0.7) { quality = Math.max(0.7, quality - 0.15); resize(); }
        sampledFrames = slowFrames = 0;
      }
    }
    last = now; time += delta;
    // Scroll speed, eased in and out, drives the flare and the pace of the light.
    // The page's smooth scroller hands over this frame's position, so the
    // ribbon and the content move together from a single draw.
    const scrollPx = options.scrollY ? options.scrollY(now) : window.scrollY;
    const speed = Math.min(Math.abs(scrollPx - lastScroll) / (unit || 1) / delta * 0.4, 1);
    lastScroll = scrollPx;
    velocity += (speed - velocity) * (1 - Math.exp(-delta * (speed > velocity ? 7 : 2.2)));
    flow += delta * (1 + velocity * 5);
    pointer.lerp(targetPointer, 1 - Math.exp(-delta * 3));
    draw(scrollPx); frame = requestAnimationFrame(tick);
  }
  function start() { if (!frame && !options.isPaused() && !document.hidden && !lost) frame = requestAnimationFrame(tick); }
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    pixelRatio = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2.6e6 / (w * h))) * quality;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    const bw = Math.round(w * pixelRatio), bh = Math.round(h * pixelRatio);
    sharp.setSize(bw, bh);
    blurA.setSize(Math.round(bw / 3), Math.round(bh / 3)); blurB.setSize(blurA.width, blurA.height);
    wideA.setSize(Math.round(bw / 8), Math.round(bh / 8)); wideB.setSize(wideA.width, wideA.height);
    // Mobile toolbars resize the viewport while scrolling; the path keeps its
    // scale through those so the ribbon never slips against the content.
    if (!unit || w !== lastWidth || Math.abs(h - unit) > unit * 0.2) unit = h;
    lastWidth = w;
    uniforms.uResolution.value.set(w, h);
    uniforms.uUnit.value = unit;
    uniforms.uFan.value = Math.min(w, unit * 1.6);
    uniforms.uFocus.value = (hero ? hero.offsetHeight : unit) + unit * 0.05;
    const segs = buildPath(document.documentElement.scrollHeight / unit);
    uniforms.uSegs.value = segs;
    if (segs !== builtSegs) buildGeometry(segs);
    draw();
  }
  function refresh() {
    if (frame) { cancelAnimationFrame(frame); frame = 0; last = 0; }
    draw(); start();
  }
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('load', resize, { once: true });
  document.fonts?.ready.then(resize);
  window.addEventListener('scroll', () => { if (options.isPaused()) draw(); }, { passive: true });
  window.addEventListener('pointermove', e => {
    if (options.isPaused() || e.pointerType === 'touch') return;
    targetPointer.set(e.clientX / innerWidth - .5, e.clientY / innerHeight - .5);
  }, { passive: true });
  document.addEventListener('visibilitychange', refresh);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; diagnostics.contextLost = true; if (frame) cancelAnimationFrame(frame); frame = 0; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; diagnostics.contextLost = false; resize(); start(); });
  resize(); start();
  return { draw: () => draw(), refresh, diagnostics };
};
