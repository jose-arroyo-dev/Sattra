import { availability, createAppointment, hours as TODAS_LAS_HORAS } from './firebase-reservations.js';

function horaEnMinutos(horaStr) {
  const [h, m] = horaStr.split(':').map(Number);
  return h * 60 + m;
}

function formatoFecha(date) {
  const año = date.getFullYear();
  const mes = String(date.getMonth() + 1).padStart(2, '0');
  const dia = String(date.getDate()).padStart(2, '0');
  return `${año}-${mes}-${dia}`;
}

// ══════════════════════════════════════════
//  CALENDARIO
// ══════════════════════════════════════════
let currentDate = new Date();
let selectedDate = null;
let selectedTime = null;

function renderCalendar() {
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const calendarTitle = document.getElementById('calendarTitle');
  const yearLabel = document.createElement('span');
  yearLabel.textContent = ' ' + year;
  const monthName = new Date(year, month).toLocaleDateString('es-CR', { month: 'long' });
  calendarTitle.replaceChildren(monthName.charAt(0).toUpperCase() + monthName.slice(1), yearLabel);

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const daysInMonth = lastDay.getDate();
  const startingDayOfWeek = firstDay.getDay();

  const calendarDaysDiv = document.getElementById('calendarDays');
  calendarDaysDiv.innerHTML = '';

  // Días del mes anterior
  const prevMonthLastDay = new Date(year, month, 0).getDate();
  for (let i = startingDayOfWeek - 1; i >= 0; i--) {
    const day = document.createElement('div');
    day.className = 'calendar-day other-month';
    day.textContent = prevMonthLastDay - i;
    calendarDaysDiv.appendChild(day);
  }

  // Días del mes actual
  const today = new Date();
  const todayStr = formatoFecha(today);

  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day);
    const dateStr = formatoFecha(date);
    const dayDiv = document.createElement('button');
    dayDiv.type = 'button';
    dayDiv.className = 'calendar-day';
    const number = document.createElement('span');
    number.textContent = day;
    dayDiv.appendChild(number);
    dayDiv.setAttribute('aria-label', date.toLocaleDateString('es-CR', { dateStyle: 'full' }));
    dayDiv.setAttribute('aria-pressed', String(dateStr === selectedDate));
    if (dateStr === todayStr) dayDiv.setAttribute('aria-current', 'date');

    // Desactivar días pasados
    if (dateStr < todayStr) {
      dayDiv.classList.add('disabled');
      dayDiv.disabled = true;
    } else {
      dayDiv.classList.add('available');
      dayDiv.addEventListener('click', () => selectDate(dateStr, dayDiv));

      if (dateStr === selectedDate) {
        dayDiv.classList.add('selected');
      }
    }

    calendarDaysDiv.appendChild(dayDiv);
  }

  // Días del próximo mes
  const totalCells = calendarDaysDiv.children.length;
  const remainingCells = (7 - totalCells % 7) % 7;
  for (let i = 1; i <= remainingCells; i++) {
    const day = document.createElement('div');
    day.className = 'calendar-day other-month';
    day.textContent = i;
    calendarDaysDiv.appendChild(day);
  }
}

function selectDate(dateStr, dayElement) {
  // Remover selección anterior
  document.querySelectorAll('.calendar-day.selected').forEach(el => {
    el.classList.remove('selected');
    el.setAttribute('aria-pressed', 'false');
  });

  selectedDate = dateStr;
  dayElement.classList.add('selected');
  dayElement.setAttribute('aria-pressed', 'true');
  selectedTime = null;
  cargarHorasDisponibles();
}

// ══════════════════════════════════════════
//  CARGAR HORAS DISPONIBLES
// ══════════════════════════════════════════
async function cargarHorasDisponibles() {
  if (!selectedDate) return;

  const timeSlots = document.getElementById('timeSlots');
  const requestedDate = selectedDate;
  timeSlots.textContent = 'Cargando horarios…';

  const ahora = new Date();
  const hoy = formatoFecha(ahora);
  const esHoy = selectedDate === hoy;
  const minutosAhora = ahora.getHours() * 60 + ahora.getMinutes();

  let bloqueadasPorCita;
  try {
    bloqueadasPorCita = await availability(requestedDate);
  } catch {
    if (selectedDate === requestedDate) {
      selectedTime = null;
      timeSlots.textContent = 'No pudimos consultar los horarios. Toca el día de nuevo para reintentar.';
    }
    return;
  }
  if (selectedDate !== requestedDate) return;

  // Renderizar horas
  timeSlots.innerHTML = '';
  TODAS_LAS_HORAS.forEach(hora => {
    const minHora = horaEnMinutos(hora);
    const yaPaso = esHoy && minHora <= minutosAhora;
    const estaOcupada = bloqueadasPorCita.has(hora);
    const bloqueada = yaPaso || estaOcupada;

    const slot = document.createElement('button');
    slot.type = 'button';
    slot.className = 'time-slot';
    slot.textContent = hora;

    if (bloqueada) {
      if (hora === selectedTime) selectedTime = null;
      slot.classList.add('disabled');
      slot.disabled = true;
    } else {
      if (hora === selectedTime) {
        slot.classList.add('selected');
      }
      slot.addEventListener('click', (e) => {
        e.preventDefault();
        selectTime(hora, slot);
      });
    }

    timeSlots.appendChild(slot);
  });
}

function selectTime(time, element) {
  document.querySelectorAll('.time-slot.selected').forEach(el => {
    el.classList.remove('selected');
  });

  selectedTime = time;
  element.classList.add('selected');
}

// ══════════════════════════════════════════
//  INICIALIZACIÓN DEL CALENDARIO
// ══════════════════════════════════════════
const prevMonthBtn = document.getElementById('prevMonth');
const nextMonthBtn = document.getElementById('nextMonth');
const resetBtn = document.getElementById('resetBtn');

if (prevMonthBtn) {
  prevMonthBtn.addEventListener('click', (e) => {
    e.preventDefault();
    currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1);
    renderCalendar();
  });
}

if (nextMonthBtn) {
  nextMonthBtn.addEventListener('click', (e) => {
    e.preventDefault();
    currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1);
    renderCalendar();
  });
}

function resetBooking() {
  form.reset();
  selectedDate = null;
  selectedTime = null;
  document.getElementById('timeSlots').textContent = 'Selecciona un día en el calendario.';
  renderCalendar();
}
resetBtn?.addEventListener('click', resetBooking);

renderCalendar();

// ══════════════════════════════════════════
//  FORMULARIO DE CITAS
// ══════════════════════════════════════════
const form = document.getElementById('bookingForm');
const confirmMsg = document.getElementById('confirmMsg');
const btnSubmit = document.querySelector('.btn-submit');

if (form) {
  const profileLink = document.getElementById('booking-profile');
  const draftKey = 'sattra.reservation-draft';
  function saveReservationDraft() {
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({
        date: selectedDate, time: selectedTime, service: document.getElementById('servicio').value
      }));
    } catch {
      // Account navigation also works when browser storage is unavailable.
    }
  }
  profileLink.addEventListener('click', saveReservationDraft);
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey));
    sessionStorage.removeItem(draftKey);
    if (draft) {
      const service = document.getElementById('servicio');
      service.value = draft.service;
      service.dispatchEvent(new Event('change', { bubbles: true }));
      if (/^\d{4}-\d{2}-\d{2}$/.test(draft.date) && draft.date >= formatoFecha(new Date())) {
        selectedDate = draft.date;
        selectedTime = TODAS_LAS_HORAS.includes(draft.time) ? draft.time : null;
        currentDate = new Date(draft.date + 'T00:00:00');
        renderCalendar();
        cargarHorasDisponibles();
      }
    }
  } catch {
    // Ignore an unavailable or invalid draft.
  }
  form.addEventListener('submit', async function (e) {
    e.preventDefault();

    const customer = window.getReservationCustomer?.();
    if (!customer) {
      saveReservationDraft();
      window.location.assign(profileLink.href);
      return;
    }
    if (btnSubmit.dataset.sending === 'true') return;
    const servicio = document.getElementById('servicio')?.value || '';

    if (!servicio || !selectedDate || !selectedTime) {
      showResult('Elige una fecha, una hora y un servicio.', true);
      return;
    }

    const ahora = new Date();
    const hoy = formatoFecha(ahora);
    if (selectedDate < hoy || (selectedDate === hoy && horaEnMinutos(selectedTime) <= ahora.getHours() * 60 + ahora.getMinutes())) {
      showResult('Esa hora ya pasó. Elige otra fecha u hora.', true);
      await cargarHorasDisponibles();
      return;
    }

    const fecha = selectedDate;
    const hora = selectedTime;
    btnSubmit.dataset.sending = 'true';
    btnSubmit.dataset.state = 'loading';
    btnSubmit.setAttribute('aria-busy', 'true');
    btnSubmit.textContent = 'Agendando…';
    btnSubmit.disabled = true;
    confirmMsg.textContent = '';
    form.inert = true;
    try {
      await createAppointment({ servicio, fecha, hora });
      currentDate = new Date();
      resetBooking();
      showResult('Recibimos tu solicitud para ' + servicio + ' el ' + fecha.split('-').reverse().join('/') + ' a las ' + hora + '. Te contactaremos para confirmar.', false);
    } catch (err) {
      showResult(err.code ? 'No pudimos agendar tu cita. Inténtalo de nuevo.' : err.message, true);
      cargarHorasDisponibles();
    } finally {
      form.inert = false;
      delete btnSubmit.dataset.sending;
      btnSubmit.removeAttribute('aria-busy');
      btnSubmit.disabled = false;
    }
  });

  let feedbackTimer;
  function clearResult() {
    if (btnSubmit.dataset.sending) return;
    clearTimeout(feedbackTimer);
    delete btnSubmit.dataset.state;
    btnSubmit.textContent = 'Agendar cita';
    confirmMsg.textContent = '';
  }
  function showResult(message, failed) {
    clearTimeout(feedbackTimer);
    btnSubmit.dataset.state = failed ? 'error' : 'success';
    btnSubmit.textContent = failed ? 'Revisa los datos' : '¡Listo!';
    confirmMsg.classList.toggle('error', failed);
    confirmMsg.textContent = message;
    confirmMsg.scrollIntoView({ block: 'nearest' });
    feedbackTimer = setTimeout(() => {
      delete btnSubmit.dataset.state;
      btnSubmit.textContent = 'Agendar cita';
    }, 1800);
  }
  form.addEventListener('reset', clearResult);
  document.getElementById('servicio').addEventListener('invalid', () => {
    showResult('Selecciona el servicio que quieres reservar.', true);
  });
  form.addEventListener('change', clearResult);
  form.addEventListener('click', event => {
    if (event.target.closest('.calendar-day, .time-slot')) clearResult();
  });
}
