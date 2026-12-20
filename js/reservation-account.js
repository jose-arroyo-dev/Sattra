import { auth, readCustomerProfile } from './firebase-reservations.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';

const status = document.getElementById('booking-account');
const profile = document.getElementById('booking-profile');
const submit = document.getElementById('submitBtn');
let customer = null;

try {
  window.getReservationCustomer = () => customer?.uid === auth.currentUser?.uid ? customer : null;
  onAuthStateChanged(auth, async user => {
    customer = null;
    submit.disabled = true;
    let loadFailed = false;
    if (user?.emailVerified && user.displayName?.trim() && user.email) {
      try {
        const { telefono } = await readCustomerProfile(user.uid);
        if (auth.currentUser?.uid !== user.uid) return;
        if (telefono) customer = { uid: user.uid, nombre: user.displayName.trim(), email: user.email, telefono };
      } catch {
        if (auth.currentUser?.uid !== user.uid) return;
        loadFailed = true;
      }
    }
    const ready = Boolean(customer);
    submit.disabled = submit.dataset.sending === 'true';
    submit.formNoValidate = !ready;
    profile.hidden = ready;
    profile.textContent = user ? 'Completar mi perfil' : 'Iniciar sesión o crear cuenta';
    status.textContent = ready ? 'Reservarás como ' + user.displayName
      : loadFailed ? 'No pudimos consultar tus datos. Intenta recargar.'
      : user ? 'Confirma tu correo y completa tu nombre y teléfono en Perfil.' : 'Inicia sesión para confirmar tu cita.';
  });
} catch {
  submit.disabled = false;
  submit.formNoValidate = true;
  status.textContent = 'No se pudo comprobar tu sesión. Recarga la página e inténtalo de nuevo.';
}
