import { firebaseConfig } from './firebase-config.js';
import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import {
  getFirestore, collection, doc, getDoc, getDocs, query, where,
  runTransaction, setDoc, serverTimestamp, onSnapshot, getDocsFromServer, limit
} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';

const app = getApps()[0] ?? initializeApp(firebaseConfig);
export const auth = getAuth(app);
const db = getFirestore(app);
const appointments = collection(db, 'citas');
const occupied = collection(db, 'ocupacion');
const blocks = collection(db, 'bloqueos');
const settings = doc(db, 'configuracion', 'reservas');
export const readCustomerProfile = async uid => (await getDoc(doc(db, 'perfiles', uid))).data() ?? {};
export const saveCustomerPhone = (uid, telefono) => setDoc(doc(db, 'perfiles', uid), { telefono });
export const hours = Array.from({ length: 26 }, (_, i) => {
  return String(8 + Math.floor(i / 2)).padStart(2, '0') + (i % 2 ? ':30' : ':00');
});

const dayRef = fecha => doc(db, 'agenda', fecha);
const slotRef = (fecha, hora) => doc(occupied, fecha + '_' + hora);
const records = snapshot => snapshot.docs.map(item => ({ ...item.data(), id: item.id }));
const active = cita => cita && cita.estado !== 'cancelada';
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const minutes = hora => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));

export async function availability(fecha) {
  const [day, taken, config] = await Promise.all([
    getDoc(dayRef(fecha)), getDocs(query(occupied, where('fecha', '==', fecha))), readSettings()
  ]);
  const blocked = new Set(day.data()?.horas ?? []);
  for (const item of taken.docs) {
    const { indice } = item.data();
    for (const index of [indice - 1, indice, indice + 1]) blocked.add(hours[index]);
  }
  for (const hora of hours) {
    if (!withinOpeningHours(fecha, hora, config)) blocked.add(hora);
  }
  return blocked;
}

export async function createAppointment(cita) {
  const user = auth.currentUser;
  if (!user?.emailVerified || !user.displayName?.trim()) throw new Error('Inicia sesión con un perfil verificado.');
  const { telefono } = await readCustomerProfile(user.uid);
  if (!telefono) throw new Error('Guarda tu teléfono en el perfil antes de reservar.');
  const ref = doc(appointments);
  const data = { nombre: user.displayName.trim(), email: user.email, telefono,
    servicio: cita.servicio, fecha: cita.fecha, hora: cita.hora, estado: 'pendiente',
    notas: '', uid: user.uid, creada: serverTimestamp() };
  await writeAppointment(ref, data, false, true);
}

function withinOpeningHours(fecha, hora, config) {
  const weekday = (new Date(fecha + 'T12:00:00Z').getUTCDay() + 6) % 7;
  return (!config.diasActivos || config.diasActivos.includes(weekday))
    && (!config.apertura || hora >= config.apertura)
    && (!config.cierre || minutes(hora) + 60 <= minutes(config.cierre));
}

async function writeAppointment(ref, data, readExisting, customer = false, expected = null) {
  await runTransaction(db, async transaction => {
    const before = readExisting ? (await transaction.get(ref)).data() : null;
    if (expected && (!before || ['fecha', 'hora', 'estado', 'servicio', 'nombre', 'telefono', 'notas']
      .some(field => before[field] !== expected[field]))) {
      throw new Error('La cita cambió o fue eliminada. Cierra esta ventana y revisa la agenda.');
    }
    if (readExisting && !before && !data) return;
    const next = data && { ...before, ...data, indice: hours.indexOf(data.hora) };
    if (next && (!datePattern.test(next.fecha) || next.indice < 0)) throw new Error('Fecha u hora inválida.');
    const oldSlot = active(before) ? slotRef(before.fecha, before.hora) : null;
    const newSlot = active(next) ? slotRef(next.fecha, next.hora) : null;
    if (newSlot) {
      if (customer) {
        const config = (await transaction.get(settings)).data() ?? {};
        if (!withinOpeningHours(next.fecha, next.hora, config)) throw new Error('Ese horario está fuera del horario de atención.');
      }
      const [day, ...slots] = await Promise.all([
        transaction.get(dayRef(next.fecha)),
        ...hours.slice(Math.max(0, next.indice - 1), next.indice + 2)
          .map(hora => transaction.get(slotRef(next.fecha, hora)))
      ]);
      const sameSlot = oldSlot?.path === newSlot.path;
      if ((!sameSlot && day.data()?.horas?.includes(next.hora))
        || slots.some(item => item.exists() && item.data().cita !== ref.id)) {
        throw new Error('Ese horario ya no está disponible. Selecciona otro.');
      }
    }
    if (oldSlot && oldSlot.path !== newSlot?.path) transaction.delete(oldSlot);
    if (newSlot && oldSlot?.path !== newSlot.path) {
      transaction.set(newSlot, { cita: ref.id, fecha: next.fecha, hora: next.hora, indice: next.indice });
    }
    if (next) transaction.set(ref, next);
    else transaction.delete(ref);
  });
}

// Firestore only permits administrators to list blocks. Check the server, never the local cache.
export async function verifyAdminAccess() {
  await getDocsFromServer(query(blocks, limit(1)));
}
export const watchAppointments = (receive, fail) => onSnapshot(appointments, snapshot => receive(records(snapshot)), fail);
export const watchBlocks = (receive, fail) => onSnapshot(blocks, snapshot => receive(records(snapshot)), fail);
export const updateAppointment = (id, data, expected) => writeAppointment(doc(appointments, id), data, true, false, expected);
export const removeAppointment = (id, expected) => writeAppointment(doc(appointments, id), null, true, false, expected);
export const readSettings = async () => (await getDoc(settings)).data() ?? {};
export const writeSettings = data => setDoc(settings, data, { merge: true });

export async function importLegacyBookings(data) {
  if (!Array.isArray(data?.citas) && !Array.isArray(data?.bloqueos)) {
    throw new Error('El archivo debe contener las listas citas o bloqueos.');
  }
  const result = { citas: 0, bloqueos: 0, errores: [] };
  for (const [index, cita] of (data.citas ?? []).entries()) {
    try {
      const id = String(cita.id ?? '').trim();
      if (!id || !cita.nombre) throw new Error('Falta el identificador o el nombre.');
      const ref = doc(appointments, 'legado-' + encodeURIComponent(id));
      if (!(await getDoc(ref)).exists()) {
        await writeAppointment(ref, {
          nombre: String(cita.nombre), email: String(cita.email ?? ''), telefono: String(cita.telefono ?? ''),
          servicio: String(cita.servicio ?? ''), fecha: String(cita.fecha ?? '').slice(0, 10),
          hora: String(cita.hora ?? '').slice(0, 5), estado: String(cita.estado || 'pendiente'),
          notas: String(cita.notas ?? ''), creada: serverTimestamp()
        }, true);
        result.citas++;
      }
    } catch (error) {
      result.errores.push('Cita ' + (index + 1) + ': ' + error.message);
    }
  }
  for (const [index, block] of (data.bloqueos ?? []).entries()) {
    try {
      const id = String(block.id ?? '').trim();
      if (!id || !['dia', 'hora'].includes(block.tipo)) throw new Error('Identificador o tipo inválido.');
      const key = 'legado-' + encodeURIComponent(id);
      if (!(await getDoc(doc(blocks, key))).exists()) {
        await writeBlock(key, {
          tipo: block.tipo, fecha: String(block.fecha ?? '').slice(0, 10),
          ini: String(block.ini ?? '').slice(0, 5), fin: String(block.fin ?? '').slice(0, 5),
          motivo: String(block.motivo ?? '')
        });
        result.bloqueos++;
      }
    } catch (error) {
      result.errores.push('Bloqueo ' + (index + 1) + ': ' + error.message);
    }
  }
  return result;
}

export async function writeBlock(id, block) {
  const ref = doc(blocks, id);
  await runTransaction(db, async transaction => {
    const before = (await transaction.get(ref)).data();
    if (!before && !block) return;
    const fecha = block?.fecha ?? before.fecha;
    if (!datePattern.test(fecha) || (before && before.fecha !== fecha)) throw new Error('Fecha inválida.');
    const day = dayRef(fecha);
    const ranges = { ...(await transaction.get(day)).data()?.ranges };
    if (block) {
      if (block.tipo === 'hora' && (!hours.includes(block.ini) || !/^\d{2}:\d{2}$/.test(block.fin) || block.ini >= block.fin)) {
        throw new Error('El rango de horas es inválido.');
      }
      ranges[id] = block.tipo === 'dia' ? hours : hours.filter(hora =>
        minutes(hora) < minutes(block.fin) && minutes(hora) + 60 > minutes(block.ini));
      transaction.set(ref, block);
    } else {
      delete ranges[id];
      transaction.delete(ref);
    }
    transaction.set(day, { ranges, horas: [...new Set(Object.values(ranges).flat())] });
  });
}
