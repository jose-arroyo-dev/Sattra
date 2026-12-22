const scenes = [
  null,
  { title: 'Recepción', hint: 'Entra para conocer nuestras cabinas.', focus: [0,39], points: [[9, 51, 3, 'Entrar a la cabina', 'Entrar']] },
  { title: 'Entrada a la cabina', hint: 'Toca el punto para entrar a la cabina facial.', points: [[32, 53, 4, 'Entrar a la cabina facial']] },
  { title: 'Cabina facial', hint: 'Toca una máquina para verla de cerca.', focus: [50,56], points: [[10, 54, 13, 'Ver equipo de pantalla blanca'], [27, 50, 8, 'Ver Silverfox'], [78, 48, 7, 'Ver equipo facial'], [39, 47, 5, 'Ver Sorisa'], [88, 62, 6, 'Ver Ultramax']] },
  { title: 'Sorisa BELEX-07', focus: [50,64] },
  { title: 'Ultramax', focus: [50,60] },
  { title: 'Equipo facial' },
  { title: 'Silverfox F-834' },
  { title: 'Cabina corporal', hint: 'Toca una máquina para verla de cerca.', focus: [54,55], points: [[86, 61, 10, 'Ver equipo de cabina corporal'], [54, 45, 11, 'Ver StarNova'], [23, 53, 12, 'Ver electroestimulación']] },
  { title: 'Equipo de cabina corporal' },
  { title: 'StarNova' },
  { title: 'Electroestimulación' },
  { title: 'Equipo de pantalla blanca' }
];
let photo = document.querySelector('.photo');
const points = document.querySelector('#points');
const booking = document.querySelector('#booking');
const home = document.querySelector('#inicio');
const rooms = document.querySelector('#rooms');
const contact = document.querySelector('#contact');
const locationButton = document.querySelector('#location');
const caption = document.querySelector('.caption');
const status = document.querySelector('#status');
const previous = document.querySelector('#back');
const otherRoom = document.querySelector('#other-room');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const stage = document.querySelector('#stage');
const canvas = document.querySelector('#dissolve');
let dissolve;
let gesture;
const homeScene = 2;
let current = homeScene;
let busy = false;
const history = [];
const cache = new Map([[homeScene, photo]]);

locationButton.addEventListener('click', () => contact.showModal());
contact.addEventListener('click', event => {
  if (event.target !== contact) return;
  const rect = contact.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) contact.close();
});
for (const button of rooms.children) {
  button.addEventListener('click', async () => {
    await go(Number(button.dataset.room), { trigger: button });
    if (rooms.hidden) previous.focus({ preventScroll: true });
  });
}

// Compile the transition during idle time, after the first photo has rendered.
function prepareTransition() {
  if (reduced.matches || dissolve !== undefined) return;
  try { dissolve = window.createDissolve?.(canvas); }
  catch { dissolve = null; }
}
window.addEventListener('load', () => {
  if (window.requestIdleCallback) requestIdleCallback(prepareTransition);
}, {once:true});

function getPhoto(number, priority = 'low') {
  if (!cache.has(number)) {
    const image = new Image();
    const scene = scenes[number - 1];
    const [x, y] = scene.focus ?? [50, 50];
    image.className = 'photo';
    image.alt = scene.title;
    image.style.setProperty('--focus-x', x + '%');
    image.style.setProperty('--focus-y', y + '%');
    image.fetchPriority = priority;
    const path = 'img/recorrido/' + number;
    if (number !== 13) image.srcset = path + '-600.webp 600w, ' + path + '.webp ' + (number === 2 ? 940 : 941) + 'w';
    image.src = path + '.webp';
    cache.set(number, image);
  }
  return cache.get(number);
}

function prepareNext(scene) {
  const upcoming = new Set((scene.points ?? []).map(point => point[2]));
  if (current === 4) upcoming.add(9);
  if (matchMedia('(pointer:fine)').matches && current < scenes.length) upcoming.add(current + 1);
  for (const number of cache.keys()) {
    if (number !== current && number !== history.at(-1) && !upcoming.has(number)) cache.delete(number);
  }
  if (navigator.connection?.saveData) return;
  for (const number of upcoming) getPhoto(number).decode().catch(() => {});
}

// Map the photo coordinates through the same object-fit crop as the image and shader.
function positionControls() {
  if (busy) return;
  const { width, height } = stage.getBoundingClientRect();
  // Reserve the reception crop while the first image is still loading.
  const photoWidth = photo.naturalWidth || 940;
  const photoHeight = photo.naturalHeight || 1672;
  const topLimit = document.querySelector('header').getBoundingClientRect().bottom + 24;
  const bottomLimit = (rooms.offsetHeight ? rooms : document.querySelector('.intro')).getBoundingClientRect().top - 26;
  const scale = Math.max(width / photoWidth, height / photoHeight);
  const [ox, oy] = scenes[current - 1].focus ?? [50, 50];
  function place(control, x, y) {
    const left = (width * ox + photoWidth * scale * (x - ox)) / 100;
    // Keep the reception actions above the room previews even in a wide crop.
    const top = current === homeScene ? height * y / 100
      : (height * oy + photoHeight * scale * (y - oy)) / 100;
    const edge = control.offsetWidth / 2 + (control === booking || control.classList.contains('door') ? 16 : 6);
    control.style.left = Math.max(edge, Math.min(width - edge, left)) + 'px';
    control.style.top = Math.max(topLimit, Math.min(bottomLimit, top)) + 'px';
  }
  const scene = scenes[current - 1];
  scene.points?.forEach(([x, y], index) => place(points.children[index], x, y));
  if (!booking.hidden) place(booking, 68, 56);
}
const observer = new ResizeObserver(positionControls);
observer.observe(stage);
observer.observe(document.querySelector('.intro'));
photo.addEventListener('load', positionControls, {once:true});

function draw() {
  const scene = scenes[current - 1];
  const atHome = current === homeScene;
  home.dataset.scene = current;
  booking.hidden = rooms.hidden = locationButton.hidden = !atHome;
  const room = current > 8 && current < 13 ? 'Cabina corporal' : 'Cabina facial';
  document.querySelector('#category').textContent = scene.points ? 'Estética avanzada' : room;
  document.querySelector('#title').textContent = scene.title;
  document.querySelector('#hint').textContent = scene.hint ?? (scene.points ? 'Toca una máquina para verla de cerca.' : 'Usa la flecha para volver a la cabina.');
  if (busy && !reduced.matches) {
    caption.animate([{opacity: 0, transform: 'translateY(8px)'}, {opacity: 1, transform: 'none'}], {duration: 290, easing: 'ease-out'});
  }
  previous.hidden = !history.length;
  otherRoom.hidden = current !== 4;
  points.replaceChildren(...(scene.points ?? []).map(([x,y,target,label,caption]) => {
    const button = document.createElement('button');
    button.className = 'hotspot';
    if (caption) button.classList.add('door');
    button.type = 'button';
    button.style.left = x + '%';
    button.style.top = y + '%';
    const icon = document.createElement('span');
    icon.className = 'glass';
    if (caption) icon.textContent = caption;
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon);
    button.setAttribute('aria-label', label);
    button.addEventListener('click', async () => {
      await go(target, { trigger: button, x: button.offsetLeft * 100 / stage.clientWidth, y: button.offsetTop * 100 / stage.clientHeight });
      if (document.activeElement === document.body) previous.focus({preventScroll:true});
    });
    return button;
  }));
  prepareNext(scene);
}

function animateScene(outgoing, incoming, x, y, scroll) {
  if (reduced.matches) return Promise.resolve();
  let useShader = false;
  try {
    prepareTransition();
    useShader = dissolve && dissolve.prepare([outgoing, incoming], x, y);
  } catch {
    dissolve = false;
  }
  const origin = x + '% ' + y + '%';
  outgoing.style.transformOrigin = incoming.style.transformOrigin = origin;
  incoming.style.opacity = '0';
  return new Promise(resolve => {
    let progress = 0;
    let last = performance.now();
    const start = last;
    function paint(now) {
      const dt = Math.min(45, now - last);
      last = now;
      const previousProgress = progress;
      if (scroll) {
        const target = now - scroll.lastInput > 125 ? 1 : Math.min(.94, scroll.distance / 340);
        progress += (target - progress) * (1 - Math.exp(-dt / 85));
      } else {
        const time = Math.min(1, (now - start) / 540);
        progress = time * time * (3 - 2 * time);
      }
      if (progress > .997) progress = 1;
      const speed = Math.min(1, Math.abs(progress - previousProgress) * 24);
      useShader = useShader && dissolve.paint(progress, speed);
      canvas.hidden = !useShader;
      if (!useShader) {
        outgoing.style.transform = 'scale(' + (1 + .23 * progress) + ')';
        outgoing.style.filter = 'blur(' + (6 * Math.sin(progress * Math.PI)) + 'px)';
        incoming.style.transform = 'scale(' + (1 + .10 * (1 - progress)) + ')';
        incoming.style.opacity = progress;
      }
      if (progress < 1) {
        requestAnimationFrame(paint);
        return;
      }
      outgoing.hidden = true;
      canvas.hidden = true;
      for (const photo of [outgoing, incoming]) {
        photo.style.transform = photo.style.transformOrigin = photo.style.filter = photo.style.opacity = '';
      }
      resolve();
    }
    requestAnimationFrame(paint);
  });
}

async function go(target, { x = 50, y = 50, backward = false, scroll = null, trigger = null } = {}) {
  if (busy || contact.open || target === current || !scenes[target - 1]) return;
  busy = true;
  status.hidden = true;
  const waiting = setTimeout(() => trigger?.setAttribute('aria-busy', 'true'), 220);
  try {
    const incoming = getPhoto(target, 'high');
    incoming.fetchPriority = 'high';
    await incoming.decode();
    clearTimeout(waiting);
    trigger?.removeAttribute('aria-busy');
    incoming.hidden = false;
    incoming.style.zIndex = 1;
    photo.after(incoming);
    points.hidden = true;
    booking.hidden = true;
    home.classList.add('transitioning');
    await animateScene(photo, incoming, x, y, scroll);
    photo.remove();
    incoming.style.zIndex = '';
    photo = incoming;
    if (backward) history.pop();
    else if (target === homeScene) history.length = 0;
    else history.push(current);
    current = target;
    draw();
  } catch {
    cache.delete(target);
    status.textContent = 'No se pudo cargar esta foto. Intenta de nuevo.';
    status.hidden = false;
  } finally {
    clearTimeout(waiting);
    trigger?.removeAttribute('aria-busy');
    gesture = null;
    points.hidden = false;
    home.classList.remove('transitioning');
    booking.hidden = current !== homeScene;
    busy = false;
    positionControls();
  }
}
previous.addEventListener('click', () => go(history.at(-1), { backward: true, trigger: previous }));
otherRoom.addEventListener('click', async () => {
  await go(9, { trigger: otherRoom });
  if (otherRoom.hidden) previous.focus({preventScroll:true});
});
let lastWheel = -Infinity;
stage.addEventListener('wheel', event => {
  if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || !event.deltaY) return;
  const now = performance.now();
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1);
  const direction = Math.sign(delta);
  const continuing = now - lastWheel < 125;
  lastWheel = now;
  if (gesture) {
    event.preventDefault();
    gesture.distance = Math.max(0, gesture.distance + delta * gesture.direction);
    gesture.lastInput = now;
    return;
  }
  const target = direction < 0 ? history.at(-1) : current + 1;
  if (!scenes[target - 1]) return;
  event.preventDefault();
  if (busy || continuing) return;
  gesture = { direction, distance: Math.abs(delta), lastInput: now };
  go(target, { backward: direction < 0, scroll: gesture });
}, { passive: false });
document.querySelectorAll('a[href="#inicio"]').forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault();
    go(homeScene);
  });
});
draw();
positionControls();
