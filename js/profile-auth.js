import { auth, readCustomerProfile, saveCustomerPhone } from './firebase-reservations.js';

const get = id => document.getElementById(id);
const status = get('auth-status');

const fieldChecks = {
  'auth-name': input => input.required && !input.value.trim() ? 'Ingresa tu nombre completo.' : '',
  'profile-name': input => !input.value.trim() ? 'Ingresa tu nombre completo.' : '',
  'auth-email': input => !input.value ? 'Ingresa tu correo electrónico.'
    : input.validity.typeMismatch || !/^\S+@[^\s@]+\.[^\s@]+$/.test(input.value)
      ? 'Ingresa un correo válido, por ejemplo, nombre@correo.com.' : '',
  'auth-password': input => !input.value ? 'Ingresa tu contraseña.'
    : input.minLength > 0 && input.value.length < input.minLength
      ? 'La contraseña debe tener al menos seis caracteres.' : '',
  'profile-phone': input => !input.value.trim() ? 'Ingresa tu teléfono.'
    : !/^\+?[0-9]{8,15}$/.test(normalizePhone(input.value)) ? 'Ingresa un teléfono válido de 8 a 15 dígitos.' : ''
};

function normalizePhone(value) {
  return value.trim().replace(/[\s().-]/g, '');
}

function fieldError(input, message) {
  const id = input.id + '-error';
  let feedback = get(id);
  if (!feedback) {
    feedback = document.createElement('p');
    feedback.id = id;
    feedback.className = 'field-error';
    feedback.setAttribute('aria-live', 'polite');
    input.closest('.form-group').append(feedback);
  }
  feedback.hidden = !message;
  feedback.textContent = message;
  if (message) {
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', id);
  } else {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  }
  return !message;
}

function validateField(input) {
  return fieldError(input, fieldChecks[input.id](input));
}

function validateForm(form) {
  const invalid = [...form.querySelectorAll('input')].filter(input =>
    fieldChecks[input.id] && !input.closest('[hidden]') && !validateField(input));
  invalid[0]?.focus();
  return invalid.length === 0;
}

start().catch(() => {
  delete status.dataset.state;
  status.textContent = 'No se pudo cargar el acceso. Recarga la página.';
});

async function start() {
  const profile = get('profile-form');
  const profileName = get('profile-name');
  const phone = get('profile-phone');
  const save = profile.querySelector('button[type="submit"]');
  const returnToReservation = Boolean(profile) && new URLSearchParams(location.search).get('volver') === 'reservar';
  get('profile-auth').hidden = false;
  get('auth-options').hidden = true;
  status.textContent = 'Cargando acceso…';

  const sdk = 'https://www.gstatic.com/firebasejs/12.6.0/';
  const firebase = await import(sdk + 'firebase-auth.js');
  const form = get('auth-form');
  const email = get('auth-email');
  const password = get('auth-password');
  const name = get('auth-name');
  for (const id of Object.keys(fieldChecks)) {
    const input = get(id);
    input.form.noValidate = true;
    input.addEventListener('blur', () => {
      if (input.value || input.hasAttribute('aria-invalid')) validateField(input);
    });
    input.addEventListener('input', () => {
      if (input.hasAttribute('aria-invalid')) validateField(input);
    });
  }
  let creating = false;
  let busy = false;
  let waitingForSignIn = false;
  let checkingVerification = false;
  function setProfileEditing(editing) {
    profileName.readOnly = !editing;
    phone.readOnly = !editing;
    save.textContent = editing ? 'Guardar' : 'Editar';
  }
  const verificationReturn = new URL('perfil.html', location.href);
  if (returnToReservation) verificationReturn.searchParams.set('volver', 'reservar');

  const sendVerification = user => firebase.sendEmailVerification(user, { url: verificationReturn.href });

  async function checkEmailVerification() {
    const user = auth.currentUser;
    if (!user || user.emailVerified || checkingVerification || busy || document.hidden) return;
    checkingVerification = true;
    try {
      await user.reload();
      if (auth.currentUser?.uid !== user.uid || !user.emailVerified) return;
      await user.getIdToken(true);
      if (auth.currentUser?.uid !== user.uid) return;
      const draftName = profileName.value;
      const draftPhone = phone.value;
      await showSession(user);
      if (!profileName.readOnly && draftName) profileName.value = draftName;
      if (!phone.readOnly && draftPhone) phone.value = draftPhone;
    } catch {
      // If the browser is offline, retry when the user returns.
    } finally {
      checkingVerification = false;
    }
  }
  window.addEventListener('focus', checkEmailVerification);
  window.addEventListener('pageshow', checkEmailVerification);
  document.addEventListener('visibilitychange', checkEmailVerification);

  async function showSession(user) {
    delete status.dataset.state;
    const verified = Boolean(user?.emailVerified);
    save.disabled = true;
    setProfileEditing(false);
    phone.value = '';
    for (const input of [email, password, name, profileName, phone]) {
      if (input.hasAttribute('aria-invalid')) fieldError(input, '');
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
    get('session-actions').hidden = !user;
    get('auth-verify').hidden = !user || verified;
    status.textContent = verified ? 'Sesión iniciada con ' + user.email
      : user ? 'Confirma tu correo para continuar.' : '';
    if (!user) return;
    try {
      const { telefono } = await readCustomerProfile(user.uid);
      if (auth.currentUser?.uid !== user.uid) return;
      phone.value = telefono ?? '';
      setProfileEditing(!(verified && telefono && user.displayName?.trim()));
      if (returnToReservation && verified && user.email && user.displayName?.trim() && telefono) {
        location.replace('reservaciones.html#citas');
        return;
      }
      if (!telefono) {
        status.textContent = verified ? 'Agrega tu teléfono para completar tu perfil.'
          : 'Agrega tu teléfono y confirma tu correo para poder reservar.';
      }
    } catch {
      if (auth.currentUser?.uid !== user.uid) return;
      setProfileEditing(true);
      status.textContent = 'No pudimos cargar el teléfono. Puedes volver a guardarlo.';
    }
    save.disabled = false;
    if (!phone.value) phone.focus({ preventScroll: true });
  }

  async function run(action, feedback) {
    if (busy) return;
    busy = true;
    const button = feedback?.button;
    const savingProfile = button === save;
    const label = button?.querySelector('span') ?? button;
    const original = savingProfile ? 'Guardar' : label?.textContent;
    const controls = savingProfile ? [save] : button ? [...get('auth-options').querySelectorAll('button')].filter(control => !control.disabled) : [];
    waitingForSignIn = Boolean(button) && !savingProfile;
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
        if (savingProfile) {
          feedback.afterSuccess?.();
        } else {
          await showSession(auth.currentUser);
          if (auth.currentUser && phone.value) get('auth-title').focus({ preventScroll: true });
        }
      }
    } catch (error) {
      if (savingProfile) {
        button.dataset.state = 'error';
        label.textContent = 'No se pudo guardar';
      } else if (button && auth.currentUser) await showSession(auth.currentUser);
      const invalid = {
        'auth/invalid-email': [email, 'Revisa el formato de tu correo.'],
        'auth/email-already-in-use': [email, 'Ya existe una cuenta con este correo. Inicia sesión.'],
        'auth/weak-password': [password, 'Elige una contraseña de al menos seis caracteres.'],
        'auth/invalid-credential': [password, 'El correo o la contraseña son incorrectos.']
      }[error.code];
      if (invalid) {
        fieldError(...invalid);
        requestAnimationFrame(() => invalid[0].focus());
        return;
      }
      status.textContent = {
        'auth/popup-blocked': 'Permite las ventanas emergentes para ingresar con Google.',
        'auth/popup-closed-by-user': 'Se cerró la ventana de Google. Puedes volver a intentarlo.',
        'auth/unauthorized-domain': 'Google aún no está habilitado para este dominio.',
        'permission-denied': 'Firebase rechazó el guardado del perfil. Vuelve a iniciar sesión e inténtalo de nuevo.',
        'unavailable': 'Firebase no está disponible en este momento. Intenta guardar de nuevo en unos segundos.'
      }[error.code] ?? 'No se pudo completar la solicitud. Inténtalo de nuevo.';
    } finally {
      if (button) {
        if (button.dataset.state !== 'error') {
          delete button.dataset.state;
          label.textContent = savingProfile && profileName.readOnly ? 'Editar' : original;
        }
        controls.forEach(control => { control.disabled = false; });
      }
      waitingForSignIn = false;
      busy = false;
    }
  }

  firebase.onAuthStateChanged(auth, user => {
    if (!waitingForSignIn) {
      showSession(user);
      if (user && !user.emailVerified) checkEmailVerification();
    }
  });
  profile.addEventListener('input', () => {
    if (save.dataset.state !== 'error') return;
    delete save.dataset.state;
    save.textContent = 'Guardar';
  });
  profile.addEventListener('submit', event => {
    event.preventDefault();
    if (busy) return;
    if (profileName.readOnly) {
      setProfileEditing(true);
      profileName.focus();
      return;
    }
    if (!validateForm(profile)) {
      save.dataset.state = 'error';
      save.textContent = 'Revisa tus datos';
      return;
    }
    run(async () => {
      const user = auth.currentUser;
      const displayName = profileName.value.trim();
      const telefono = normalizePhone(phone.value);
      if (!user) throw new Error('Sesión no disponible');
      await saveCustomerPhone(user.uid, telefono);
      await firebase.updateProfile(user, { displayName });
      profileName.value = displayName;
      phone.value = telefono;
      status.textContent = user.emailVerified ? 'Guardamos tus datos.' : 'Guardamos tus datos. Confirma tu correo para reservar.';
    }, {
      button: save,
      loading: 'Guardando…',
      afterSuccess: () => {
        if (returnToReservation && auth.currentUser?.emailVerified) {
          location.replace('reservaciones.html#citas');
        } else if (auth.currentUser?.emailVerified) {
          setProfileEditing(false);
        }
      }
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
    for (const input of [name, email, password]) {
      if (input.hasAttribute('aria-invalid')) fieldError(input, '');
    }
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
    if (!validateForm(form)) return;
    run(async () => {
      const address = email.value.trim();
      if (creating) {
        const { user } = await firebase.createUserWithEmailAndPassword(auth, address, password.value);
        await firebase.updateProfile(user, { displayName: name.value.trim() });
        await sendVerification(user);
      } else {
        await firebase.signInWithEmailAndPassword(auth, address, password.value);
      }
      password.value = '';
    }, { button: get('auth-submit'), loading: creating ? 'Creando cuenta…' : 'Entrando…' });
  };
  get('auth-reset').onclick = () => run(async () => {
    if (!validateField(email)) { email.focus(); return; }
    await firebase.sendPasswordResetEmail(auth, email.value.trim());
    status.textContent = 'Si existe una cuenta para ese correo, recibirás un enlace.';
  });
  get('auth-verify').onclick = () => run(async () => {
    const user = auth.currentUser;
    if (!user) return;
    await user.reload();
    if (user.emailVerified) {
      await user.getIdToken(true);
      await showSession(user);
    } else {
      await sendVerification(user);
      status.textContent = 'Te enviamos otro enlace de confirmación. Revisa tu correo.';
    }
  });
  get('auth-logout').onclick = () => run(() => firebase.signOut(auth));
}
