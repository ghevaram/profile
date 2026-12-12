/* Buildless portfolio: Three.js ribbons, Canvas fallback, GSAP choreography. */
const root = document.documentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
let manualPause = false;

let motionPaused = reducedMotion.matches || manualPause;
let redrawBackground = () => {};
let scrollSource = () => window.scrollY;
let refreshMotion = () => {};

function syncThemeButton() {
  const light = root.classList.contains('light');
  const button = document.getElementById('themeToggle');
  const label = light ? 'Switch to dark mode' : 'Switch to light mode';
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-pressed', String(light));
  button.title = label;
}
function toggleTheme() {
  root.classList.toggle('light');
  try { localStorage.setItem('theme', root.classList.contains('light') ? 'light' : 'dark'); } catch (_) {}
  syncThemeButton();
  redrawBackground();
}
syncThemeButton();

function syncMotion() {
  motionPaused = reducedMotion.matches || manualPause;
  root.classList.toggle('motion-paused', motionPaused);
  refreshMotion();
}
reducedMotion.addEventListener('change', syncMotion);
syncMotion();

// Dialog: keyboard focus, Escape, backdrop closing, and scroll restoration.
// The profile popup is commented out in index.html, so this only runs if it comes back.
if (document.getElementById('modal')) {
const overlay = document.getElementById('modal');
const dialog = overlay.querySelector('.modal');
const profileBody = dialog.querySelector('.modal-body');
let scrollbarTimeout;
profileBody.addEventListener('scroll', () => {
  profileBody.classList.add('is-scrolling');
  clearTimeout(scrollbarTimeout);
  scrollbarTimeout = setTimeout(() => profileBody.classList.remove('is-scrolling'), 140);
}, { passive: true });
let previousFocus = null;
const pageSurfaces = [document.querySelector('main'), document.querySelector('nav'), document.querySelector('footer')];
function openModal() {
  previousFocus = document.activeElement;
  overlay.inert = false;
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  pageSurfaces.forEach(el => { el.inert = true; });
  overlay.querySelector('button').focus({ preventScroll: true });
}
function closeModal() {
  overlay.classList.remove('open');
  pageSurfaces.forEach(el => { el.inert = false; });
  document.body.style.overflow = '';
  previousFocus?.focus({ preventScroll: true });
  overlay.inert = true;
  overlay.setAttribute('aria-hidden', 'true');
}
function handleOverlayClick(event) { if (event.target === overlay) closeModal(); }
document.addEventListener('keydown', event => {
  if (!overlay.classList.contains('open')) return;
  if (event.key === 'Escape') closeModal();
  if (event.key === 'Tab') {
    const items = [...dialog.querySelectorAll('button, a[href], [tabindex="0"]')];
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
});
}

// Light filaments: the WebGL ribbon when Three.js is available, else a 2D canvas.
(() => {
  const canvas = document.getElementById('light-trails');
  const webgl = window.createRibbonExperience?.(canvas, {
    isLight: () => root.classList.contains('light'),
    isPaused: () => motionPaused,
    scrollY: now => scrollSource(now),
  });
  if (webgl) {
    redrawBackground = webgl.draw;
    refreshMotion = webgl.refresh;
    return;
  }
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;
  let width = 0, height = 0, frame = 0, elapsed = 0, lastTime = 0;
  let scroll = window.scrollY, pointerX = 0, pointerY = 0;
  // Render sharp filaments once, then composite optical bloom from that image.
  const strands = document.createElement('canvas');
  const ink = strands.getContext('2d');
  if (!ink) return;
  const bloom = document.createElement('canvas');
  const glow = bloom.getContext('2d');
  if (!glow) return;
  function bezier(a, b, c, d, t) {
    const u = 1 - t;
    return u*u*u*a + 3*u*u*t*b + 3*u*t*t*c + t*t*t*d;
  }
  function ribbon(t, lane, time) {
    // The reference's signature: a bright, tight hairpin at the left of the
    // glass panel, opening into a broad fan above and below it.
    const turn = .365 + Math.sin(time * .19) * .018;
    const center = .665 + Math.sin(time * .16) * .025;
    const part = t < .5 ? t * 2 : (t - .5) * 2;
    let x = t < .5
      ? bezier(1.12, 1.03, turn - .008, turn, part)
      : bezier(turn, turn + .008, .76, .87, part);
    let y = t < .5
      ? bezier(-.2, .23, center - .15, center, part)
      : bezier(center, center + .15, .73, 1.28, part);
    const fan = Math.pow(Math.abs(t - .5) * 2, 1.25);
    x += lane * (.006 + .19 * fan);
    y += lane * (.005 + .09 * fan) + Math.sin(t * 17 + lane * 4 + time * .35) * .008 * fan;
    // Scroll carries the ribbon upwards, continuing the sweep behind sections.
    const shift = Math.max(0, scroll / height);
    y -= Math.sin(shift * 1.3) * .12;
    return [x * width + pointerX * 5, y * height + pointerY * 4];
  }
  function draw() {
    ctx.clearRect(0, 0, width, height);
    ink.clearRect(0, 0, width, height);
    const light = root.classList.contains('light');
    const time = elapsed * .001;
    const count = width < 700 ? 70 : 125;
    ink.globalCompositeOperation = light ? 'source-over' : 'lighter';
    for (let i = 0; i < count; i++) {
      // Deterministic variation gives organic strands rather than an even wire grid.
      const lane = Math.sin(i * 127.1) * .94;
      const blue = i % 11 < 2;
      const color = light ? (blue ? '63,133,165' : '89,131,30') : (blue ? '115,196,230' : '206,246,125');
      const bright = i % 9 === 0;
      const shimmer = .78 + Math.sin(i * 3.1 + time * .5) * .22;
      ink.beginPath();
      for (let j = 0; j <= 110; j++) {
        const [x,y] = ribbon(j / 110, lane, time);
        if (!j) ink.moveTo(x,y); else ink.lineTo(x,y);
      }
      ink.strokeStyle = `rgba(${color}, ${(bright ? .7 : .22) * shimmer * (light ? .55 : 1)})`;
      ink.lineWidth = bright ? 1.6 : .65;
      ink.stroke();
    }
    // Low-resolution bloom is fast enough for mobile, while retaining full-size
    // filament detail. The concentrated turn naturally becomes almost white.
    glow.clearRect(0, 0, bloom.width, bloom.height);
    glow.drawImage(strands, 0, 0, bloom.width, bloom.height);
    ctx.globalCompositeOperation = light ? 'source-over' : 'screen';
    ctx.save();
    ctx.globalAlpha = light ? .18 : .85;
    ctx.filter = 'blur(34px)';
    ctx.drawImage(bloom, 0, 0, width, height);
    ctx.globalAlpha = light ? .28 : 1;
    ctx.filter = 'blur(10px)';
    ctx.drawImage(bloom, 0, 0, width, height);
    ctx.globalAlpha = light ? .4 : .85;
    ctx.filter = 'blur(3px)';
    ctx.drawImage(bloom, 0, 0, width, height);
    ctx.restore();
    const [hx,hy] = ribbon(.5, 0, time);
    const halo = ctx.createRadialGradient(hx,hy,0,hx,hy,width * .19);
    halo.addColorStop(0, light ? 'rgba(150,190,70,.18)' : 'rgba(204,255,108,.32)');
    halo.addColorStop(.25, light ? 'rgba(150,190,70,.08)' : 'rgba(153,202,52,.14)');
    halo.addColorStop(1, 'rgba(140,180,40,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0,0,width,height);
    ctx.drawImage(strands, 0, 0, width, height);
    // Tiny suspended particles and bright motes travelling with the flow.
    for (let i=0; i<45; i++) {
      const t = (i * .023 + time * .018) % 1;
      const [x,y] = ribbon(t, Math.sin(i * 7) * 1.7, time);
      ctx.beginPath();
      ctx.arc(x,y,i % 8 === 0 ? 1.5 : .65,0,Math.PI*2);
      ctx.fillStyle = light ? 'rgba(72,112,40,.35)' : `rgba(227,255,182,${.2 + Math.sin(t*Math.PI)*.5})`;
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function tick(now) {
    if (motionPaused || document.hidden) { frame = 0; lastTime = 0; return; }
    if (now - lastTime >= 32) {
      if (lastTime) elapsed += Math.min(now - lastTime, 80);
      lastTime = now;
      draw();
    }
    frame = requestAnimationFrame(tick);
  }
  function start() { if (!frame && !motionPaused && !document.hidden) frame = requestAnimationFrame(tick); }
  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, width < 700 ? 1 : 1.5);
    strands.width = Math.round(width * ratio);
    strands.height = Math.round(height * ratio);
    ink.setTransform(ratio, 0, 0, ratio, 0, 0);
    bloom.width = Math.round(width / 3);
    bloom.height = Math.round(height / 3);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw();
  }
  redrawBackground = draw;
  refreshMotion = () => {
    if (motionPaused && frame) { cancelAnimationFrame(frame); frame = 0; lastTime = 0; }
    draw();
    start();
  };
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('scroll', () => { scroll = window.scrollY; }, { passive: true });
  window.addEventListener('pointermove', event => {
    if (!finePointer.matches || motionPaused) return;
    pointerX = event.clientX / width - .5;
    pointerY = event.clientY / height - .5;
  }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && frame) { cancelAnimationFrame(frame); frame = 0; lastTime = 0; }
    else start();
  });
  resize();
  start();
})();

// Scroll position and active navigation work independently of animation libraries.
const progress = document.querySelector('.scroll-progress');
const navbar = document.getElementById('navbar');
const sections = [...document.querySelectorAll('main > section')];
const navLinks = [...document.querySelectorAll('.nav-links > a')];

const menuToggle = document.getElementById('navMenuToggle');
const mobileMenu = document.getElementById('navLinks');
const mobileNav = window.matchMedia('(max-width: 580px)');
let menuAnimation;

function setMobileMenu(open, animate = true) {
  const wasOpen = menuToggle.getAttribute('aria-expanded') === 'true';
  if (animate && open === wasOpen) return;

  menuAnimation?.kill();
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  mobileMenu.inert = mobileNav.matches && !open;

  const finish = () => {
    navbar.classList.toggle('menu-open', open);
    window.gsap?.set([mobileMenu, ...navLinks], { clearProps: 'opacity,transform' });
  };

  if (!animate || !mobileNav.matches || motionPaused || !window.gsap) {
    finish();
    return;
  }

  if (open) {
    const wasVisible = navbar.classList.contains('menu-open');
    navbar.classList.add('menu-open');
    if (!wasVisible) {
      gsap.set(mobileMenu, { opacity: 0, y: -8 });
      gsap.set(navLinks, { opacity: 0, y: -5 });
    }
    menuAnimation = gsap.timeline({ onComplete: finish })
      .to(mobileMenu, { opacity: 1, y: 0, duration: 0.25, ease: 'power2.out' })
      .to(navLinks, { opacity: 1, y: 0, duration: 0.22, stagger: 0.04, ease: 'power2.out' }, 0.06);
  } else {
    menuAnimation = gsap.to(mobileMenu, {
      opacity: 0, y: -8, duration: 0.18, ease: 'power2.in', onComplete: finish,
    });
  }
}
menuToggle.addEventListener('click', () => {
  const open = menuToggle.getAttribute('aria-expanded') !== 'true';
  setMobileMenu(open);
  if (open) navLinks[0].focus({ preventScroll: true });
});
navLinks.forEach(link => link.addEventListener('click', () => {
  if (navbar.classList.contains('menu-open')) menuToggle.focus({ preventScroll: true });
  setMobileMenu(false);
}));
document.addEventListener('click', event => {
  if (!navbar.contains(event.target) || event.target.closest('.nav-cta, .nav-logo')) setMobileMenu(false);
});
navbar.addEventListener('keydown', event => {
  if (event.key === 'Escape' && navbar.classList.contains('menu-open')) {
    setMobileMenu(false);
    menuToggle.focus({ preventScroll: true });
  }
});
mobileNav.addEventListener('change', () => setMobileMenu(false, false));
setMobileMenu(false, false);

let scrollPending = false;
let activeSection;
// Section positions are measured on layout changes, not on every scroll frame.
const sectionTops = new Map();
function measureSections() {
  for (const section of sections) sectionTops.set(section, section.getBoundingClientRect().top + window.scrollY);
}
measureSections();
if ('ResizeObserver' in window) new ResizeObserver(() => { measureSections(); updateScroll(); }).observe(document.body);
function updateScroll() {
  scrollPending = false;
  const scrollY = window.scrollY;
  const viewportHeight = window.innerHeight;
  const range = root.scrollHeight - viewportHeight;
  const activeThreshold = viewportHeight * .42;
  let current = '';
  for (const section of sections) {
    if (sectionTops.get(section) - scrollY <= activeThreshold) current = section.id;
  }

  progress.style.transform = `scaleX(${range > 0 ? scrollY / range : 0})`;
  navbar.classList.toggle('is-scrolled', scrollY > 30);
  if (current === activeSection) return;
  activeSection = current;
  for (const link of navLinks) {
    const active = link.hash === `#${current}`;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current');
  }
}
window.addEventListener('scroll', () => {
  if (!scrollPending) { scrollPending = true; requestAnimationFrame(updateScroll); }
}, { passive: true });
window.addEventListener('resize', updateScroll, { passive: true });
updateScroll();

// Smooth scrolling: mouse-wheel and trackpad input glides to its destination.
// Touch, keyboard, the scrollbar and anchor links keep their native behaviour,
// as do nested scrollers (the profile dialog, the mobile menu).
(() => {
  let target = window.scrollY, current = target, frame = 0, last = 0;
  const stop = () => { if (frame) { cancelAnimationFrame(frame); frame = 0; } };
  const scrollsItself = element => {
    for (; element && element !== document.body && element !== root; element = element.parentElement) {
      if (element.scrollHeight > element.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(element).overflowY)) return true;
    }
    return false;
  };
  // Easing advances once per frame, whichever of the two loops asks first.
  let advancedAt = 0;
  function advance(now) {
    if (now === advancedAt) return;
    advancedAt = now;
    const delta = Math.min(Math.max(now - last, 0) / 1000, .05);
    last = now;
    current += (target - current) * (1 - Math.exp(-delta * 8));
    if (Math.abs(target - current) < .3) current = target;
  }
  function step(now) {
    advance(now);
    window.scrollTo({ top: current, behavior: 'instant' });
    frame = current === target ? 0 : requestAnimationFrame(step);
  }
  scrollSource = now => { if (!frame) return window.scrollY; advance(now); return current; };
  window.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey || event.defaultPrevented || motionPaused || !finePointer.matches) return;
    if (document.getElementById('modal')?.classList.contains('open') || Math.abs(event.deltaX) > Math.abs(event.deltaY) || scrollsItself(event.target)) return;
    event.preventDefault();
    if (!frame) { current = target = window.scrollY; last = performance.now(); }
    const scale = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? window.innerHeight : 1;
    target = Math.max(0, Math.min(root.scrollHeight - window.innerHeight, target + event.deltaY * scale));
    if (!frame && target !== current) frame = requestAnimationFrame(step);
  }, { passive: false });
  // Any other way of scrolling takes over immediately.
  ['pointerdown', 'keydown', 'touchstart'].forEach(type => window.addEventListener(type, stop, { passive: true }));
  window.addEventListener('scroll', () => { if (frame && Math.abs(window.scrollY - current) > 3) stop(); }, { passive: true });
  reducedMotion.addEventListener('change', stop);
})();

// Accessible text masks preserve original wording and semantic headings.
function splitText(element, characters = false) {
  const label = element.textContent.trim().replace(/\s+/g, ' ');
  element.setAttribute('aria-label', label);
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const fragment = document.createDocumentFragment();
    const parts = characters ? [...node.textContent] : node.textContent.split(/(\s+)/);
    for (const part of parts) {
      if (!part.trim()) { fragment.appendChild(document.createTextNode(part)); continue; }
      const mask = document.createElement('span');
      mask.className = 'text-mask'; mask.setAttribute('aria-hidden', 'true');
      const inner = document.createElement('span');
      inner.className = 'text-piece'; inner.textContent = part;
      mask.appendChild(inner); fragment.appendChild(mask);
    }
    node.replaceWith(fragment);
  }
  return element.querySelectorAll('.text-piece');
}

if (window.gsap && window.ScrollTrigger) {
  gsap.registerPlugin(ScrollTrigger);
  const reveals = [];
  const heroPieces = splitText(document.querySelector('.hero-name'), true);
  const headings = [...document.querySelectorAll('.section-title, .contact-big')];
  headings.forEach(heading => splitText(heading));

  if (!motionPaused) {
    const entrance = gsap.timeline({ defaults: { ease: 'power3.out', duration: 1.1 } });
    entrance.from('.hero-tag', { opacity: 0, y: 14 }, .1)
      .from(heroPieces, { yPercent: 115, rotation: 5, stagger: .035, duration: 1.25 }, .2)
      .from('.hero-role, .hero-bio, .hero-actions', { opacity: 0, y: 20, stagger: .12 }, .65)
      .from('.hero-right', { opacity: 0, y: 36, duration: 1.5 }, .6)
      .from('.stat-card', { opacity: 0, x: 18, stagger: .12 }, .9);
    reveals.push(entrance);
    headings.forEach(heading => {
      const tween = gsap.from(heading.querySelectorAll('.text-piece'), {
        scrollTrigger: { trigger: heading, start: 'top 90%', once: true },
        yPercent: 115, rotation: 3, duration: 1.05, stagger: .09, ease: 'power3.out',
      });
      reveals.push(tween);
    });
    document.querySelectorAll('.exp-grid, .projects-grid, .skills-container').forEach(group => {
      [...group.children].forEach((card,index) => {
        reveals.push(gsap.from(card, {
          scrollTrigger: { trigger: card, start: 'top 94%', once: true },
          opacity: 0, y: 36, duration: 1.05, delay: (index % (innerWidth > 800 ? 3 : 1)) * .07, ease: 'power3.out',
        }));
      });
    });
    document.querySelectorAll('.section-label, .contact-sub, .contact-links').forEach(el => {
      reveals.push(gsap.from(el, { scrollTrigger: { trigger: el, start: 'top 94%', once: true }, opacity: 0, y: 18, duration: .8 }));
    });
  }
  const previousRefresh = refreshMotion;
  refreshMotion = () => {
    previousRefresh();
    if (motionPaused) {
      reveals.forEach(tween => { tween.progress(1); tween.scrollTrigger?.kill(); tween.kill(); });
    }
  };
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}

// Typewriter text: the hero tag types in once, the role retypes itself on a loop.
function makeCaret() {
  const caret = document.createElement('span');
  caret.className = 'type-caret';
  caret.setAttribute('aria-hidden', 'true');
  return caret;
}
const heroTag = document.querySelector('.hero-tag');
const tagText = heroTag.textContent.trim();
if (!motionPaused) {
  // The untyped remainder stays in place, invisible, so the pill never resizes.
  const line = document.createElement('span');
  const typed = document.createElement('span');
  const rest = document.createElement('span');
  const caret = makeCaret();
  rest.className = 'type-rest';
  rest.textContent = tagText;
  line.append(typed, caret, rest);
  heroTag.replaceChildren(line);
  let count = 0;
  const typeTag = () => {
    if (motionPaused) { heroTag.textContent = tagText; return; }
    count++;
    typed.textContent = tagText.slice(0, count);
    rest.textContent = tagText.slice(count);
    if (count < tagText.length) setTimeout(typeTag, 24 + Math.random() * 36);
    else setTimeout(() => caret.remove(), 1500);
  };
  setTimeout(typeTag, 450);
}

const roles = ['Senior Developer', 'Frontend Specialist', 'React Developer', 'UI Engineer'];
const role = document.getElementById('typed-role');
role.parentElement.setAttribute('aria-label', roles[0]);
role.setAttribute('aria-hidden', 'true');
role.after(makeCaret());
let roleIndex = 0;
let roleShown = motionPaused ? roles[0].length : 0;
let roleDeleting = false;
function typeRole() {
  const target = roles[roleIndex];
  let wait = 1000;
  if (motionPaused) { roleShown = target.length; roleDeleting = false; }
  else if (document.hidden) { /* hold */ }
  else if (!roleDeleting && roleShown < target.length) {
    roleShown++;
    wait = roleShown === target.length ? 2600 : 40 + Math.random() * 45;
  } else if (!roleDeleting) { roleDeleting = true; wait = 30; }
  else if (roleShown > 0) { roleShown--; wait = 24; }
  else { roleDeleting = false; roleIndex = (roleIndex + 1) % roles.length; wait = 320; }
  role.textContent = roles[roleIndex].slice(0, roleShown);
  setTimeout(typeRole, wait);
}
role.textContent = roles[0].slice(0, roleShown);
setTimeout(typeRole, 1150);

// A soft ring trails the pointer and swells over anything clickable.
if (window.gsap) {
  const ring = document.createElement('div');
  ring.className = 'cursor-ring';
  ring.setAttribute('aria-hidden', 'true');
  document.body.appendChild(ring);
  const ringX = gsap.quickTo(ring, 'x', { duration: 0.5, ease: 'power3.out' });
  const ringY = gsap.quickTo(ring, 'y', { duration: 0.5, ease: 'power3.out' });
  let ringShown = false;
  window.addEventListener('pointermove', event => {
    if (!finePointer.matches || motionPaused || event.pointerType !== 'mouse') { ring.classList.remove('is-visible'); ringShown = false; return; }
    if (!ringShown) { gsap.set(ring, { x: event.clientX, y: event.clientY }); ringShown = true; }
    ringX(event.clientX);
    ringY(event.clientY);
    ring.classList.add('is-visible');
    ring.classList.toggle('is-active', Boolean(event.target.closest?.('a, button, .skill-item, .project-card')));
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { ring.classList.remove('is-visible'); ringShown = false; });
}

// The hero glass panel leans toward the pointer, like the ribbon behind it.
if (window.gsap) {
  const panel = document.querySelector('.hero-right');
  const sideBySide = window.matchMedia('(min-width: 801px)');
  const tiltX = gsap.quickTo(panel, 'rotationX', { duration: 0.9, ease: 'power3.out' });
  const tiltY = gsap.quickTo(panel, 'rotationY', { duration: 0.9, ease: 'power3.out' });
  const shiftX = gsap.quickTo(panel, 'x', { duration: 0.9, ease: 'power3.out' });
  let tilting = false;
  const settle = () => {
    if (!tilting) return;
    tilting = false;
    tiltX(0); tiltY(0); shiftX(0);
  };
  window.addEventListener('pointermove', event => {
    const usable = finePointer.matches && sideBySide.matches && !motionPaused
      && event.pointerType === 'mouse' && window.scrollY < window.innerHeight;
    if (!usable) { settle(); return; }
    if (!tilting) { gsap.set(panel, { transformPerspective: 1100 }); tilting = true; }
    const x = event.clientX / window.innerWidth - .5;
    const y = event.clientY / window.innerHeight - .5;
    tiltX(-y * 7);
    tiltY(x * 9);
    shiftX(x * 10);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', settle);
  window.addEventListener('scroll', () => { if (window.scrollY >= window.innerHeight) settle(); }, { passive: true });
  sideBySide.addEventListener('change', settle);
  reducedMotion.addEventListener('change', settle);
}

if (window.gsap) {
  document.querySelectorAll('.project-card').forEach(card => {
    const rotateX = gsap.quickTo(card, 'rotationX', { duration: 0.35, ease: 'power3.out' });
    const rotateY = gsap.quickTo(card, 'rotationY', { duration: 0.35, ease: 'power3.out' });

    const resetTilt = () => {
      card.classList.remove('is-tilting');
      rotateX(0);
      rotateY(0);
    };

    card.addEventListener('pointermove', event => {
      if (!finePointer.matches || motionPaused || event.pointerType !== 'mouse') return;
      const bounds = card.getBoundingClientRect();
      const x = gsap.utils.clamp(-1, 1, (event.clientX - bounds.left) / bounds.width * 2 - 1);
      const y = gsap.utils.clamp(-1, 1, (event.clientY - bounds.top) / bounds.height * 2 - 1);
      if (!card.classList.contains('is-tilting')) {
        gsap.set(card, { transformPerspective: 900 });
        card.classList.add('is-tilting');
      }
      rotateX(-y * 6);
      rotateY(x * 7);
    }, { passive: true });

    card.addEventListener('pointerleave', resetTilt);
    reducedMotion.addEventListener('change', () => {
      if (!reducedMotion.matches) return;
      rotateX.tween.pause();
      rotateY.tween.pause();
      card.classList.remove('is-tilting');
      gsap.set(card, { rotationX: 0, rotationY: 0 });
    });
  });
}

// Skill icons: draw in as they scroll into view, replay on hover. A replay
// always runs to the end, so leaving early never cuts it off.
(() => {
  const items = [...document.querySelectorAll('.skill-item')].filter(item => item.querySelector('.skill-icon'));
  if (!items.length || !('IntersectionObserver' in window)) return;
  const playTime = new Map();
  items.forEach(item => {
    const shapes = item.querySelectorAll('.skill-icon :is(path, circle, ellipse, rect)');
    shapes.forEach((shape, index) => {
      shape.setAttribute('pathLength', '1');
      shape.style.setProperty('--i', index);
    });
    const siblings = [...item.parentElement.children];
    item.style.setProperty('--d', `${siblings.indexOf(item) * 90}ms`);
    playTime.set(item, 1500 + (shapes.length - 1) * 110);
    item.addEventListener('pointerenter', event => {
      if (motionPaused || event.pointerType === 'touch' || !item.classList.contains('is-drawn') || item.classList.contains('is-playing')) return;
      item.classList.add('is-playing');
      setTimeout(() => item.classList.remove('is-playing'), playTime.get(item));
    });
  });
  root.classList.add('icons-ready');
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-drawn');
      observer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  items.forEach(item => observer.observe(item));
})();

// Tech strip: each label gets a small line icon that draws itself in the first
// time the strip is seen. Icons already used in Skills are reused from there.
(() => {
  const strip = document.querySelector('.marquee-wrap');
  if (!strip) return;
  const drawn = shapes => `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`;
  const fromSkills = name => document.querySelector(`.skills-container .icon-${name}`)?.outerHTML;
  const icons = {
    'Next.js': drawn('<circle cx="16" cy="16" r="13"/><path d="M11 22V10l11 14M21 10v8"/>'),
    'React.js': fromSkills('react'),
    'Tailwind CSS': fromSkills('tailwind'),
    'GSAP': fromSkills('gsap'),
    'WordPress': fromSkills('wordpress'),
    'JavaScript': fromSkills('js'),
    'ASP.NET MVC': drawn('<path d="m11 9-7 7 7 7"/><path d="m21 9 7 7-7 7"/><path d="m18 6-4 20"/>'),
    'SEO Optimization': fromSkills('search'),
    'GSAP Animations': drawn('<path d="M3 24c8 0 8-16 13-16s5 16 13 16"/><circle cx="16" cy="8" r="2.2"/>'),
    'Three.js': fromSkills('three'),
    'WebGL': drawn('<path d="M16 4 3 27h26Z"/><path d="M16 4v23"/><path d="M9.5 15.5h13"/>'),
  };
  const names = Object.keys(icons);
  strip.querySelectorAll('.marquee-item').forEach(item => {
    const text = [...item.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    const markup = text && icons[text.textContent.trim()];
    if (!markup) return;
    const label = document.createElement('span');
    label.className = 'marquee-label';
    label.innerHTML = markup;
    const icon = label.firstElementChild;
    icon.setAttribute('class', 'marquee-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.querySelectorAll('path, circle, ellipse, rect').forEach((shape, index) => {
      shape.setAttribute('pathLength', '1');
      shape.style.setProperty('--i', index);
    });
    label.style.setProperty('--d', `${names.indexOf(text.textContent.trim()) * 110}ms`);
    const words = document.createElement('span');
    words.className = 'marquee-text';
    words.textContent = text.textContent.trim();
    label.append(words);
    item.style.setProperty('--d', label.style.getPropertyValue('--d'));
    text.replaceWith(label);
  });
  strip.classList.add('has-icons');
  if (motionPaused || !('IntersectionObserver' in window)) { strip.classList.add('is-drawn'); return; }
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    // Wait for the hero entrance to settle so the draw-in is not lost in it.
    setTimeout(() => strip.classList.add('is-drawn'), 500);
    observer.disconnect();
  });
  observer.observe(strip);
})();

// Hero name: the letters nearest the pointer hollow out into a clean glowing
// outline, lift slightly and lean with the pointer's movement like liquid, then
// ease back to solid as it moves on. Mouse only; off with motion reduced.
(() => {
  const name = document.querySelector('.hero-name');
  const pieces = name ? [...name.querySelectorAll('.text-piece')] : [];
  if (!pieces.length || !window.gsap) return;
  const value = new Float32Array(pieces.length);
  const lean = pieces.map(piece => gsap.quickTo(piece, 'skewX', { duration: 0.9, ease: 'elastic.out(1, 0.45)' }));
  let centers = null, pointer = null, settled = true, velocity = 0, lastX = null;
  const measure = () => {
    const base = name.getBoundingClientRect();
    centers = pieces.map(piece => {
      const r = piece.getBoundingClientRect();
      return { x: r.left - base.left + r.width / 2, y: r.top - base.top + r.height / 2, unit: r.height * 0.5 };
    });
  };
  name.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || motionPaused || !finePointer.matches) return;
    if (!centers) measure();
    const base = name.getBoundingClientRect();
    pointer = { x: event.clientX - base.left, y: event.clientY - base.top };
    settled = false;
  });
  name.addEventListener('pointerleave', () => { pointer = null; lastX = null; });
  window.addEventListener('resize', () => { centers = null; }, { passive: true });
  document.fonts?.ready.then(() => { centers = null; });

  gsap.ticker.add((time, deltaMs) => {
    if (settled) return;
    const dt = Math.min(deltaMs / 1000, 0.05) || 0.016;
    // Horizontal pointer speed, smoothed, drives the lean.
    const speed = pointer && lastX !== null ? (pointer.x - lastX) / dt : 0;
    lastX = pointer ? pointer.x : null;
    velocity += (speed - velocity) * (1 - Math.exp(-dt * 8));
    let moving = Math.abs(velocity) > 5;
    pieces.forEach((piece, index) => {
      let target = 0;
      if (pointer && centers && !motionPaused) {
        const c = centers[index];
        const d = Math.hypot((pointer.x - c.x) / c.unit, (pointer.y - c.y) / (c.unit * 1.3));
        target = 1 - Math.min(1, Math.max(0, (d - 0.4) / 1.2));
        target = target * target * (3 - 2 * target);
      }
      // Hollow out briskly, refill gently.
      const rate = target > value[index] ? 9 : 3;
      const next = value[index] + (target - value[index]) * (1 - Math.exp(-dt * rate));
      if (Math.abs(target - next) > 0.002) moving = true;
      value[index] = Math.abs(target - next) <= 0.002 ? target : next;
      if (value[index] > 0.001) piece.style.setProperty('--h', value[index].toFixed(3));
      else piece.style.removeProperty('--h');
      lean[index](Math.max(-9, Math.min(9, -velocity * 0.012)) * value[index]);
    });
    if (!moving && !pointer) { settled = true; pieces.forEach((piece, index) => lean[index](0)); }
  });
})();

// Footer: keep the copyright year current.
{ const year = document.getElementById('year'); if (year) year.textContent = new Date().getFullYear(); }

// Skills cards: a soft spotlight follows the mouse across each card.
document.querySelectorAll('.skill-card').forEach(card => {
  card.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return;
    const box = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${event.clientX - box.left}px`);
    card.style.setProperty('--my', `${event.clientY - box.top}px`);
  }, { passive: true });
});
