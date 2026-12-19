import { auth } from './firebase-reservations.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';

const status = document.getElementById('booking-account');
const profile = document.getElementById('booking-profile');
const submit = document.getElementById('submitBtn');

try {
  const getCustomer = () => {
    const user = auth.currentUser;
    if (user?.emailVerified && user.displayName?.trim() && user.email) {
      return { nombre: user.displayName.trim(), email: user.email };
    }
    return null;
  };
  window.getReservationCustomer = getCustomer;
  onAuthStateChanged(auth, user => {
    const ready = Boolean(getCustomer());
    submit.disabled = submit.dataset.sending === 'true';
    submit.formNoValidate = !ready;
    profile.hidden = ready;
    profile.textContent = user ? 'Completar mi perfil' : 'Iniciar sesión o crear cuenta';
    status.textContent = ready ? 'Reservarás como ' + user.displayName
      : user ? 'Confirma tu correo y completa tu nombre en Perfil.' : 'Inicia sesión para confirmar tu cita.';
  });
} catch {
  submit.disabled = false;
  submit.formNoValidate = true;
  status.textContent = 'No se pudo comprobar tu sesión. Recarga la página e inténtalo de nuevo.';
}
