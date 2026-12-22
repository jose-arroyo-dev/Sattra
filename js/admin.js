const get = id => document.getElementById(id);
const login = get('login');
const panel = get('adminPanel');
const filters = get('filters');
const editForm = get('editForm');
const blockForm = get('blockForm');
const schedule = get('schedule');
const confirmForm = get('confirmForm');
const services = [
  'Depilación Permanente', 'Hidrafacial Facial', 'Hidrafacial Corporal', 'Láser Antiedad',
  'Microagujas', 'Hollywood Peel', 'Radiofrecuencia Tripolar', 'Cromoterapia', 'Lipolaser',
  'Gimnasia Pasiva', 'Mesoterapia', 'Faciales Premium', 'Sueroterapia', 'Limpieza Facial'
];
const dayFormat = new Intl.DateTimeFormat('es-CR', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Costa_Rica'
});
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Costa_Rica' });
const today = () => localDate.format(new Date());
const capitalize = value => value.charAt(0).toUpperCase() + value.slice(1);
const formatDay = value => capitalize(dayFormat.format(new Date(value + 'T12:00:00Z')));
const currentDayLabel = () => capitalize(new Date().toLocaleDateString('es-CR', {
  timeZone: 'America/Costa_Rica', weekday: 'long', day: 'numeric', month: 'long'
}));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const byDate = (a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora);
let db, firebase;
let signingIn = false;
let session = 0;
let stopAppointments, stopBlocks;
let appointments = [];
let blocks = [];
let editing, confirmation;
let noticeTimer;

function notify(message, failed = false) {
  const notice = get('notice');
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.classList.toggle('failed', failed);
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 3800);
}

function errorMessage(error) {
  if (error.code === 'permission-denied') return 'Tu cuenta no tiene permiso para esta operación.';
  if (error.code === 'auth/popup-closed-by-user') return 'Se cerró la ventana de Google. Puedes volver a intentarlo.';
  if (error.code === 'auth/popup-blocked') return 'Permite las ventanas emergentes para ingresar con Google.';
  if (error.code || error instanceof TypeError) return 'No pudimos completar la solicitud. Revisa tu conexión e inténtalo de nuevo.';
  return error.message;
}

function setState(button, state, text) {
  if (state) button.dataset.state = state;
  else delete button.dataset.state;
  button.setAttribute('aria-busy', String(state === 'loading'));
  (button.querySelector('span') || button).textContent = text;
}

function invalid(field, message) {
  field.setAttribute('aria-invalid', 'true');
  field.focus();
  throw new Error(message);
}

function clearError(form) {
  form.querySelector('.error').textContent = '';
  form.querySelectorAll('[aria-invalid]').forEach(field => field.removeAttribute('aria-invalid'));
}

// Keep dialogs open on failure so the administrator can correct the same form.
function handleSave(form, operation, saving = 'Guardando…') {
  form.addEventListener('input', () => clearError(form));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('.feedback');
    if (button.disabled) return;
    clearError(form);
    const original = button.textContent;
    const token = session;
    const values = Object.fromEntries(new FormData(form));
    const controls = [...form.elements].filter(control => !control.disabled);
    setState(button, 'loading', typeof saving === 'function' ? saving() : saving);
    form.setAttribute('aria-busy', 'true');
    try {
      const task = operation(values);
      controls.forEach(control => { control.disabled = true; });
      const result = await task;
      if (token !== session) return;
      setState(button, 'success', '¡Listo!');
      await sleep(650);
      if (token !== session) return;
      form.closest('dialog')?.close();
      result.after?.();
      notify(result.message);
    } catch (error) {
      if (token !== session) return;
      const feedback = form.querySelector('.error');
      feedback.textContent = errorMessage(error);
      setState(button, 'error', 'Error');
      feedback.scrollIntoView({ block: 'nearest' });
      for (const field of controls) {
        if (field.matches('input, select, textarea')) field.disabled = false;
      }
      form.querySelector('[aria-invalid]')?.focus();
      await sleep(800);
    } finally {
      controls.forEach(control => { control.disabled = false; });
      form.removeAttribute('aria-busy');
      setState(button, '', original);
    }
  });
}

function ask({ title, details, label, saving, action, danger = false }) {
  confirmation = { saving, action };
  get('confirmTitle').textContent = title;
  get('details').textContent = details;
  get('confirm').textContent = label;
  get('confirm').classList.toggle('danger', danger);
  clearError(confirmForm);
  get('confirmation').showModal();
}
handleSave(confirmForm, () => confirmation.action(), () => confirmation.saving);
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('cancel', event => {
    if (dialog.querySelector('[aria-busy=true]')) event.preventDefault();
  });
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (dialog.id === 'editor') editing = null;
    else confirmation = null;
  });
}

function setOptions(select, values, selected = select.value) {
  const items = [...new Set(values)];
  select.replaceChildren(...items.map(value => new Option(value, value)));
  if (items.includes(selected)) select.value = selected;
}

function selectButton(group, selected) {
  group.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button === selected)));
}

function selectView(selected) {
  document.querySelectorAll('[data-view]').forEach(button => {
    if (button === selected) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
    get(button.dataset.view).hidden = button !== selected;
  });
  window.scrollTo(0, 0);
}
document.querySelectorAll('[data-view]').forEach(button => {
  button.onclick = () => selectView(button);
});

function showListStatus(container, message, retry) {
  const section = document.createElement('div');
  section.className = 'empty';
  const label = document.createElement('p');
  label.textContent = message;
  section.append(label);
  if (retry) {
    const button = document.createElement('button');
    button.className = 'secondary';
    button.textContent = 'Reintentar';
    button.onclick = retry;
    section.append(button);
  } else {
    label.className = 'busy-label';
    label.dataset.state = 'loading';
  }
  container.replaceChildren(section);
}

function loadAppointments() {
  stopAppointments?.();
  const token = session;
  const container = get('appointments');
  showListStatus(container, 'Cargando citas…');
  stopAppointments = db.watchAppointments(records => {
    if (token !== session) return;
    appointments = records.sort(byDate);
    const filter = get('serviceFilter');
    const selected = filter.value;
    const options = new Set([...services, ...appointments.map(item => item.servicio).filter(Boolean)]);
    filter.replaceChildren(new Option('Todos', ''), ...[...options].map(service => new Option(service)));
    if (options.has(selected)) filter.value = selected;
    filters.inert = false;
    document.querySelector('.ranges').inert = false;
    get('download').disabled = !appointments.length;
    renderAgenda();
    updateImpact();
  }, () => {
    if (token !== session) return;
    filters.inert = true;
    get('download').disabled = true;
    document.querySelector('.ranges').inert = true;
    showListStatus(container, 'No se pudieron cargar las citas.', loadAppointments);
  });
}

function loadBlocks() {
  stopBlocks?.();
  const token = session;
  showListStatus(get('blockedList'), 'Cargando bloqueos…');
  stopBlocks = db.watchBlocks(records => {
    if (token !== session) return;
    blocks = records.sort((a,b) => (a.fecha + (a.ini || '')).localeCompare(b.fecha + (b.ini || '')));
    if (!blockForm.hasAttribute('aria-busy')) blockForm.querySelector('.feedback').disabled = false;
    renderBlocks();
  }, () => {
    if (token !== session) return;
    blockForm.querySelector('.feedback').disabled = true;
    showListStatus(get('blockedList'), 'No se pudieron cargar los bloqueos.', loadBlocks);
  });
}

async function switchSession(user) {
  const token = ++session;
  stopAppointments?.();
  stopBlocks?.();
  document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  appointments = [];
  blocks = [];
  editForm.reset();
  blockForm.reset();
  get('backup').reset();
  get('importResult').textContent = '';
  get('details').textContent = '';
  get('account').textContent = '';
  get('appointments').replaceChildren();
  get('blockedList').replaceChildren();
  get('notice').hidden = true;
  panel.hidden = true;
  get('loginScreen').hidden = false;
  get('loginError').textContent = '';
  if (!user) {
    setState(login, '', 'Continuar con Google');
    login.disabled = false;
    return;
  }
  const fromPopup = signingIn;
  signingIn = false;
  login.disabled = true;
  try {
    if (!user.emailVerified) throw new Error('Verifica tu correo antes de entrar.');
    await db.verifyAdminAccess();
  } catch (error) {
    if (token !== session) return;
    get('loginError').textContent = error.code === 'permission-denied'
      ? 'Esta cuenta no tiene acceso. Elige una cuenta autorizada.' : errorMessage(error);
    setState(login, 'error', error.code === 'permission-denied' ? 'Cambiar de cuenta' : 'Volver a intentar');
    login.disabled = false;
    return;
  }
  if (token !== session) return;
  if (fromPopup) {
    setState(login, 'success', '¡Listo!');
    await sleep(550);
    if (token !== session) return;
  }
  get('loginScreen').hidden = true;
  panel.hidden = false;
  get('account').textContent = user.email;
  get('today').textContent = currentDayLabel();
  selectView(document.querySelector('[data-view=agenda]'));
  filters.reset();
  get('filterOptions').hidden = true;
  get('showFilters').setAttribute('aria-expanded', 'false');
  filters.inert = true;
  document.querySelector('.ranges').inert = true;
  get('download').disabled = true;
  blockForm.elements.fecha.min = today();
  blockForm.elements.ini.value = '09:00';
  blockForm.elements.fin.value = '10:00';
  blockForm.querySelector('.feedback').disabled = true;
  setBlockType(document.querySelector('[data-block=dia]'));
  loadAppointments();
  loadBlocks();
  loadSettings();
}

async function connect() {
  try {
    [db, firebase] = await Promise.all([
      import('./firebase-reservations.js'),
      import('https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js')
    ]);
    setOptions(blockForm.elements.ini, db.hours, '09:00');
    const endTimes = [...db.hours.slice(1), '21:00', '21:30'];
    setOptions(blockForm.elements.fin, endTimes, '10:00');
    setOptions(schedule.elements.apertura, db.hours);
    setOptions(schedule.elements.cierre, endTimes);
    firebase.onAuthStateChanged(db.auth, switchSession);
  } catch {
    get('loginError').textContent = 'No se pudo conectar con Firebase. Revisa tu conexión.';
    setState(login, 'error', 'Reintentar');
    login.disabled = false;
    login.onclick = () => location.reload();
  }
}
login.onclick = async () => {
  login.disabled = true;
  signingIn = true;
  get('loginError').textContent = '';
  setState(login, 'loading', 'Entrando…');
  try {
    const provider = new firebase.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const token = session;
    const result = await firebase.signInWithPopup(db.auth, provider);
    // Selecting the same account again doesn't fire onAuthStateChanged.
    if (token === session && result?.user) await switchSession(result.user);
  } catch (error) {
    signingIn = false;
    get('loginError').textContent = errorMessage(error);
    setState(login, 'error', 'Volver a intentar');
    login.disabled = false;
  }
};
get('logout').onclick = async event => {
  const button = event.currentTarget;
  button.disabled = true;
  setState(button, 'loading', 'Saliendo…');
  try {
    await firebase.signOut(db.auth);
  } catch (error) {
    notify(errorMessage(error), true);
  } finally {
    setState(button, '', 'Salir');
    button.disabled = false;
  }
};

// Agenda
const ranges = document.querySelector('.ranges');
for (const button of ranges.children) {
  button.onclick = () => {
    selectButton(ranges, button);
    get('dateFilter').value = '';
    get('stateFilter').value = '';
    renderAgenda();
  };
}
get('showFilters').onclick = () => {
  const options = get('filterOptions');
  options.hidden = !options.hidden;
  get('showFilters').setAttribute('aria-expanded', String(!options.hidden));
};
filters.onsubmit = event => event.preventDefault();
filters.oninput = event => {
  if (['dateFilter','stateFilter'].includes(event.target.id)) selectButton(ranges, ranges.firstElementChild);
  renderAgenda();
};
filters.onreset = () => {
  selectButton(ranges, ranges.firstElementChild);
  queueMicrotask(() => { if (!filters.inert) renderAgenda(); });
};

function renderAgenda() {
  const date = today();
  const monday = new Date(date + 'T12:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const start = localDate.format(monday);
  monday.setUTCDate(monday.getUTCDate() + 7);
  const end = localDate.format(monday);
  const groups = {
    all: appointments,
    today: appointments.filter(item => item.fecha === date && item.estado !== 'cancelada'),
    week: appointments.filter(item => item.fecha >= start && item.fecha < end && item.estado !== 'cancelada'),
    pending: appointments.filter(item => item.estado === 'pendiente')
  };
  for (const button of ranges.children) {
    button.querySelector('span').textContent = groups[button.dataset.range].length;
  }
  const range = ranges.querySelector('[aria-pressed=true]').dataset.range;
  const normalize = text => String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const search = normalize(get('query').value.trim());
  const digits = /^[+\d\s().-]+$/.test(search) && search.replace(/\D/g, '');
  const day = get('dateFilter').value;
  const state = get('stateFilter').value;
  const service = get('serviceFilter').value;
  get('showFilters').classList.toggle('filtered', Boolean(day || state || service));
  const matching = groups[range].filter(item =>
    (!day || day === item.fecha) && (!state || state === item.estado) && (!service || service === item.servicio)
    && ([item.nombre, item.email, item.telefono].some(value => normalize(value).includes(search))
      || (digits && String(item.telefono ?? '').replace(/\D/g, '').includes(digits))));
  const list = get('appointments');
  if (!matching.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    const message = document.createElement('p');
    message.textContent = appointments.length ? 'No hay citas para esta selección.' : 'Aún no hay citas registradas.';
    empty.append(message);
    if (appointments.length) {
      const clear = document.createElement('button');
      clear.textContent = 'Ver todas las citas';
      clear.className = 'secondary';
      clear.onclick = () => filters.reset();
      empty.append(clear);
    }
    list.replaceChildren(empty);
    return;
  }
  // Upcoming appointments first. Keep historical dates accessible below them.
  const upcoming = matching.filter(item => item.fecha >= date);
  const past = matching.filter(item => item.fecha < date).reverse();
  const rows = document.createDocumentFragment();
  let lastDay;
  for (const item of [...upcoming, ...past]) {
    if (item.fecha !== lastDay) {
      const heading = document.createElement('h2');
      heading.className = 'day';
      heading.textContent = item.fecha === date ? 'Hoy' : formatDay(item.fecha);
      rows.append(heading);
      lastDay = item.fecha;
    }
    rows.append(appointmentCard(item));
  }
  list.replaceChildren(rows);
}

function appointmentCard(item) {
  const card = get('appointment').content.firstElementChild.cloneNode(true);
  const find = selector => card.querySelector(selector);
  find('.time strong').textContent = item.hora;
  const state = item.estado || 'pendiente';
  find('.badge').textContent = capitalize(state);
  if (['confirmada', 'cancelada'].includes(state)) find('.badge').classList.add(state);
  find('h3').textContent = item.nombre;
  find('.customer p').textContent = item.servicio;
  const digits = String(item.telefono || '').replace(/\D/g, '');
  const number = digits.length === 8 ? '506' + digits : digits;
  find('.phone').textContent = item.telefono || 'Sin teléfono';
  if (number) find('.phone').href = 'tel:+' + number;
  find('.email').textContent = item.email || 'Sin correo';
  if (item.email) find('.email').href = 'mailto:' + encodeURIComponent(item.email).replace('%40', '@');
  const whatsapp = find('.whatsapp');
  whatsapp.hidden = !number;
  whatsapp.setAttribute('aria-label', 'WhatsApp de ' + item.nombre);
  const greeting = 'Hola, ' + item.nombre + '. Te escribimos de Sáttra sobre tu cita de ' + item.servicio
    + ' del ' + formatDay(item.fecha) + ' a las ' + item.hora + '.';
  whatsapp.href = 'https://wa.me/' + number + '?text=' + encodeURIComponent(greeting +
    (state === 'confirmada' ? ' Tu cita está confirmada. Te esperamos en Bagaces, 250 m este del Banco BCR.' : ''));
  find('.edit').onclick = () => openEditor(item);
  const description = item.nombre + ' · ' + item.servicio + '\n' + formatDay(item.fecha) + ' · ' + item.hora;
  find('.approve').hidden = state !== 'pendiente';
  find('.approve').onclick = () => ask({
    title: '¿Confirmar cita?', details: description, label: 'Confirmar', saving: 'Confirmando…',
    action: async () => {
      await db.updateAppointment(item.id, { estado: 'confirmada', hora: item.hora }, item);
      return { message: 'Cita confirmada' };
    }
  });
  find('.remove').setAttribute('aria-label', 'Eliminar cita de ' + item.nombre);
  find('.remove').onclick = () => ask({
    title: '¿Eliminar cita?', details: description + '\n\nLa cita se borrará de forma permanente.',
    label: 'Eliminar', saving: 'Eliminando…', danger: true,
    action: async () => {
      await db.removeAppointment(item.id, item);
      return { message: 'Cita eliminada' };
    }
  });
  return card;
}

function openEditor(item) {
  editing = item;
  clearError(editForm);
  const fields = editForm.elements;
  setOptions(fields.servicio, [...services, item.servicio].filter(Boolean), item.servicio);
  setOptions(fields.hora, db.hours, item.hora);
  for (const field of ['nombre', 'telefono', 'fecha', 'estado', 'notas']) {
    fields[field].value = item[field] ?? '';
  }
  get('editor').showModal();
}

handleSave(editForm, async values => {
  const fields = editForm.elements;
  values.nombre = values.nombre.trim();
  values.telefono = values.telefono.replace(/[\s().-]/g, '');
  if (!values.nombre) invalid(fields.nombre, 'Ingresa el nombre de la persona.');
  if (values.telefono || editing.telefono) {
    if (!/^\+?\d{8,15}$/.test(values.telefono)) invalid(fields.telefono, 'Ingresa un teléfono de 8 a 15 dígitos.');
  }
  if (!values.servicio) invalid(fields.servicio, 'Selecciona un servicio.');
  if (!values.fecha) invalid(fields.fecha, 'Selecciona una fecha.');
  if (!values.hora) invalid(fields.hora, 'Selecciona una hora.');
  if (!values.estado) invalid(fields.estado, 'Selecciona el estado de la cita.');
  const moved = values.fecha !== editing.fecha || values.hora !== editing.hora;
  if (moved && values.fecha < today()) invalid(fields.fecha, 'Elige hoy o una fecha futura.');
  await db.updateAppointment(editing.id, values, editing);
  return { message: values.estado === 'cancelada' ? 'Cita cancelada' : moved ? 'Cita reprogramada' : 'Cita actualizada' };
});

// Bloqueos
const blockType = () => blockForm.querySelector('[aria-pressed=true]').dataset.block;
function setBlockType(button) {
  selectButton(button.parentElement, button);
  const fullDay = blockType() === 'dia';
  get('interval').hidden = fullDay;
  blockForm.querySelector('.feedback').textContent = fullDay ? 'Bloquear día' : 'Bloquear horario';
  clearError(blockForm);
  updateImpact();
}
blockForm.querySelectorAll('[data-block]').forEach(button => {
  button.onclick = () => setBlockType(button);
});
function updateImpact() {
  const { fecha, ini, fin } = blockForm.elements;
  const affected = appointments.filter(item => {
    if (item.estado === 'cancelada' || item.fecha !== fecha.value) return false;
    const hourAfter = String(Number(item.hora.slice(0, 2)) + 1).padStart(2, '0') + item.hora.slice(2);
    return blockType() === 'dia' || (item.hora < fin.value && hourAfter > ini.value);
  });
  const impact = get('impact');
  impact.textContent = affected.length
    ? 'Hay citas a las ' + affected.map(item => item.hora).join(', ') + '. El bloqueo solo afecta a las nuevas reservas.'
    : '';
}
blockForm.onchange = event => {
  const { ini, fin } = blockForm.elements;
  if (event.target === ini && fin.value <= ini.value) {
    fin.selectedIndex = ini.selectedIndex + 1;
  }
  updateImpact();
};
handleSave(blockForm, async ({ fecha, ini, fin, motivo }) => {
  const tipo = blockType();
  if (!fecha || fecha < today()) invalid(blockForm.elements.fecha, 'Selecciona hoy o una fecha futura.');
  if (tipo === 'hora' && ini >= fin) invalid(blockForm.elements.fin, 'La hora final debe ser posterior al inicio.');
  const duplicate = blocks.some(item => item.fecha === fecha &&
    (item.tipo === 'dia' || (tipo === 'hora' && item.ini <= ini && item.fin >= fin)));
  if (duplicate) invalid(blockForm.elements.fecha, 'Ese período ya está bloqueado.');
  const block = { tipo, fecha, motivo: motivo.trim() };
  if (tipo === 'hora') Object.assign(block, { ini, fin });
  await db.writeBlock(crypto.randomUUID(), block);
  return {
    message: tipo === 'dia' ? 'Día bloqueado' : 'Horario bloqueado',
    after() {
      blockForm.elements.motivo.value = '';
      blockForm.elements.fecha.value = '';
      updateImpact();
    }
  };
}, 'Bloqueando…');

function renderBlocks() {
  const list = get('blockedList');
  list.replaceChildren();
  const date = today();
  const history = document.createElement('details');
  history.append(document.createElement('summary'));
  history.firstChild.textContent = 'Bloqueos anteriores';
  for (const block of blocks) {
    const row = document.createElement('div');
    row.className = 'row block';
    const description = document.createElement('div');
    const label = document.createElement('strong');
    label.textContent = formatDay(block.fecha);
    const timing = block.tipo === 'dia' ? 'Día completo' : block.ini + ' – ' + block.fin;
    const reason = document.createElement('p');
    reason.textContent = timing + (block.motivo ? ' · ' + block.motivo : '');
    description.append(label, reason);
    const remove = document.createElement('button');
    remove.className = 'plain remove';
    remove.textContent = 'Quitar';
    remove.onclick = () => ask({
      title: '¿Quitar bloqueo?', details: label.textContent + '\n' + reason.textContent,
      label: 'Quitar', saving: 'Quitando…', danger: true,
      action: async () => {
        await db.writeBlock(block.id, null);
        return { message: 'Bloqueo eliminado' };
      }
    });
    row.append(description, remove);
    (block.fecha < date ? history : list).append(row);
  }
  if (!list.childElementCount) {
    const empty = document.createElement('p');
    empty.textContent = 'No hay bloqueos para hoy ni para los próximos días.';
    list.append(empty);
  }
  if (history.childElementCount > 1) list.append(history);
}

// Ajustes
function lastSlot() {
  const closing = schedule.elements.cierre.value;
  return db.hours.filter(time => {
    const end = String(Number(time.slice(0, 2)) + 1).padStart(2, '0') + time.slice(2);
    return time >= schedule.elements.apertura.value && end <= closing;
  }).at(-1);
}
function updateLastTime() {
  const hour = lastSlot();
  get('lastTime').textContent = hour
    ? 'La última cita de una hora empieza a las ' + hour + '.'
    : 'El horario debe permitir al menos una cita de una hora.';
}
schedule.onchange = updateLastTime;
async function loadSettings() {
  const token = session;
  const button = schedule.querySelector('.feedback');
  const fields = schedule.elements;
  button.disabled = true;
  setState(button, 'loading', 'Cargando horario…');
  clearError(schedule);
  try {
    const config = await db.readSettings();
    if (token !== session) return;
    const days = config.diasActivos ?? [0,1,2,3,4,5,6];
    const names = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
    get('weekdays').replaceChildren(...names.map((name, index) => {
      const day = document.createElement('button');
      day.type = 'button';
      day.className = 'secondary';
      day.textContent = name;
      day.setAttribute('aria-pressed', String(days.includes(index)));
      day.onclick = () => {
        day.setAttribute('aria-pressed', String(day.getAttribute('aria-pressed') !== 'true'));
        clearError(schedule);
      };
      return day;
    }));
    fields.apertura.value = config.apertura ?? db.hours[0];
    fields.cierre.value = config.cierre ?? '21:30';
    updateLastTime();
    setState(button, '', 'Guardar horario');
    button.onclick = null;
  } catch {
    if (token !== session) return;
    schedule.querySelector('.error').textContent = 'No pudimos consultar el horario.';
    setState(button, 'error', 'Reintentar');
    button.onclick = event => { event.preventDefault(); loadSettings(); };
  } finally {
    if (token === session) button.disabled = false;
  }
}
handleSave(schedule, async ({ apertura, cierre }) => {
  const diasActivos = [...get('weekdays').children].flatMap((button, i) =>
    button.getAttribute('aria-pressed') === 'true' ? [i] : []);
  if (!diasActivos.length) throw new Error('Selecciona al menos un día de atención.');
  if (!apertura || !cierre || !lastSlot()) invalid(schedule.elements.cierre, 'Revisa la apertura y el cierre. Cada cita dura una hora.');
  await db.writeSettings({ diasActivos, apertura, cierre });
  return { message: 'Horario actualizado' };
});

handleSave(get('backup'), async ({ file }) => {
  get('importResult').textContent = '';
  if (!file?.size) invalid(get('backup').elements.file, 'Selecciona un archivo JSON.');
  let data;
  try { data = JSON.parse(await file.text()); }
  catch { invalid(get('backup').elements.file, 'El archivo no contiene un respaldo JSON válido.'); }
  const result = await db.importLegacyBookings(data);
  const summary = 'Citas importadas: ' + result.citas + '. Bloqueos importados: ' + result.bloqueos + '.';
  get('importResult').textContent = [summary, ...result.errores].join('\n');
  if (result.errores.length) throw new Error('Revisa los registros que no se pudieron importar.');
  return { message: 'Respaldo importado', after: () => get('backup').reset() };
}, 'Importando…');

get('download').onclick = () => {
  if (!appointments.length) return;
  function csvCell(value) {
    const text = String(value ?? '');
    const safe = /^\s*[=+@-]/.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  const csv = ['Nombre,Correo,Teléfono,Servicio,Fecha,Hora,Estado,Notas'];
  for (const item of appointments) {
    csv.push([item.nombre, item.email, item.telefono, item.servicio, item.fecha, item.hora, item.estado, item.notas].map(csvCell).join(','));
  }
  const blob = new Blob(['\ufeff', csv.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'citas-sattra.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden || panel.hidden || filters.inert) return;
  if (blockForm.elements.fecha.min !== today()) {
    get('today').textContent = currentDayLabel();
    blockForm.elements.fecha.min = today();
    renderAgenda();
    renderBlocks();
  }
});
connect();
