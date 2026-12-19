import { firebaseConfig } from './firebase-config.js';

const get = id => document.getElementById(id);
const status = get('auth-status');
start(firebaseConfig).catch(() => {
  delete status.dataset.state;
  status.textContent = 'No se pudo cargar el acceso. Recarga la página.';
});

async function start(settings) {
  const profile = get('profile-form');
  const profileName = get('profile-name');
  const returnToReservation = Boolean(profile) && new URLSearchParams(location.search).get('volver') === 'reservar';
  get('profile-auth').hidden = false;
  get('auth-options').hidden = true;
  status.textContent = 'Cargando acceso…';

  const sdk = 'https://www.gstatic.com/firebasejs/12.6.0/';
  const [{ initializeApp }, firebase] = await Promise.all([
    import(sdk + 'firebase-app.js'),
    import(sdk + 'firebase-auth.js')
  ]);
  const auth = firebase.getAuth(initializeApp(settings));
  const form = get('auth-form');
  const email = get('auth-email');
  const password = get('auth-password');
  const name = get('auth-name');
  let creating = false;
  let busy = false;
  let waitingForSignIn = false;

  function showSession(user) {
    delete status.dataset.state;
    const verified = Boolean(user?.emailVerified);
    if (returnToReservation && verified && user.email && user.displayName?.trim()) {
      location.replace('reservaciones.html#citas');
      return;
    }
    if (profile) {
      get('auth-title').textContent = user ? 'Mi perfil' : creating ? 'Crea tu cuenta' : 'Hola de nuevo';
      get('auth-subtitle').textContent = user ? 'Administra tus datos en Sáttra.' : creating ? 'Regístrate en Sáttra.' : 'Inicia sesión en Sáttra.';
      profile.hidden = !user;
      profileName.value = user?.displayName || '';
      get('profile-email').value = user?.email || '';
    }
    get('auth-options').hidden = Boolean(user);
    get('auth-logout').hidden = !user;
    get('auth-verify').hidden = !user || verified;
    status.textContent = verified ? 'Sesión iniciada con ' + user.email
      : user ? 'Confirma tu correo para continuar.' : '';
  }

  async function run(action, feedback) {
    if (busy) return;
    busy = true;
    const button = feedback?.button;
    const label = button?.querySelector('span') ?? button;
    const original = label?.textContent;
    const controls = button ? [...get('auth-options').querySelectorAll('button')].filter(control => !control.disabled) : [];
    waitingForSignIn = Boolean(button);
    if (button) {
      controls.forEach(control => { control.disabled = true; });
      button.dataset.state = 'loading';
      label.textContent = feedback.loading;
      status.textContent = '';
    }
    try {
      await action();
      if (button) {
        button.dataset.state = 'success';
        label.textContent = '¡Listo!';
        await new Promise(resolve => setTimeout(resolve, 700));
        showSession(auth.currentUser);
        if (profile && auth.currentUser) get('auth-title').focus({ preventScroll: true });
      }
    } catch (error) {
      if (button && auth.currentUser) showSession(auth.currentUser);
      status.textContent = {
        'auth/popup-blocked': 'Permite las ventanas emergentes para ingresar con Google.',
        'auth/popup-closed-by-user': 'Se cerró la ventana de Google. Puedes volver a intentarlo.',
        'auth/email-already-in-use': 'Ya existe una cuenta con ese correo. Inicia sesión.',
        'auth/invalid-credential': 'Revisa tu correo y contraseña.',
        'auth/unauthorized-domain': 'Google aún no está habilitado para este dominio.'
      }[error.code] ?? 'No se pudo completar la solicitud. Inténtalo de nuevo.';
    } finally {
      if (button) {
        delete button.dataset.state;
        label.textContent = original;
        controls.forEach(control => { control.disabled = false; });
      }
      waitingForSignIn = false;
      busy = false;
    }
  }

  firebase.onAuthStateChanged(auth, user => {
    if (!waitingForSignIn) showSession(user);
  });
  profile?.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const user = auth.currentUser;
      const displayName = profileName.value.trim();
      if (!user || !displayName) {
        status.textContent = 'Escribe tu nombre para guardar el perfil.';
        return;
      }
      await firebase.updateProfile(user, { displayName });
      if (returnToReservation && user.emailVerified) {
        showSession(user);
        return;
      }
      profileName.value = displayName;
      status.textContent = 'Guardamos tu nombre.';
    });
  });
  get('google-signin').onclick = () => run(() =>
    firebase.signInWithPopup(auth, new firebase.GoogleAuthProvider()),
    { button: get('google-signin'), loading: 'Conectando…' });
  const passwordToggle = get('password-toggle');
  passwordToggle?.addEventListener('click', () => {
    const visible = password.type === 'password';
    password.type = visible ? 'text' : 'password';
    passwordToggle.setAttribute('aria-pressed', String(visible));
    passwordToggle.setAttribute('aria-label', visible ? 'Ocultar contraseña' : 'Mostrar contraseña');
  });
  get('auth-mode').onclick = () => {
    creating = !creating;
    name.required = creating;
    get('auth-name-group').hidden = !creating;
    password.minLength = creating ? 6 : 0;
    password.autocomplete = creating ? 'new-password' : 'current-password';
    get('auth-submit').textContent = creating ? 'Crear cuenta' : profile ? 'Entrar' : 'Iniciar sesión';
    get('auth-mode').textContent = creating ? 'Ya tengo cuenta' : 'Crear cuenta';
    if (profile) {
      get('auth-title').textContent = creating ? 'Crea tu cuenta' : 'Hola de nuevo';
      get('auth-subtitle').textContent = creating ? 'Regístrate en Sáttra.' : 'Inicia sesión en Sáttra.';
      get('auth-switch-copy').textContent = creating ? '¿Ya estás registrado?' : '¿Primera vez en Sáttra?';
      get('auth-reset').hidden = creating;
    }
  };
  form.onsubmit = event => {
    event.preventDefault();
    run(async () => {
      const address = email.value.trim();
      if (creating) {
        const { user } = await firebase.createUserWithEmailAndPassword(auth, address, password.value);
        await firebase.updateProfile(user, { displayName: name.value.trim() });
        await firebase.sendEmailVerification(user);
      } else {
        await firebase.signInWithEmailAndPassword(auth, address, password.value);
      }
      password.value = '';
    }, { button: get('auth-submit'), loading: creating ? 'Creando cuenta…' : 'Entrando…' });
  };
  get('auth-reset').onclick = () => run(async () => {
    if (!email.reportValidity()) return;
    await firebase.sendPasswordResetEmail(auth, email.value.trim());
    status.textContent = 'Si existe una cuenta para ese correo, recibirás un enlace.';
  });
  get('auth-verify').onclick = () => run(async () => {
    const user = auth.currentUser;
    if (!user) return;
    await user.reload();
    if (user.emailVerified) {
      await user.getIdToken(true);
      showSession(user);
    } else {
      await firebase.sendEmailVerification(user);
      status.textContent = 'Te enviamos otro enlace de confirmación. Revisa tu correo.';
    }
  });
  get('auth-logout').onclick = () => run(() => firebase.signOut(auth));
}
