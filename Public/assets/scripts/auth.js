import {
  ensureDefaultUser,
  loadSession,
  loadUsers,
  saveSession,
  saveUsers,
} from './storage.js';

const selectors = {
  authTabs: document.querySelectorAll('.auth-tab'),
  authForm: document.getElementById('authForm'),
  authNameGroup: document.getElementById('authNameGroup'),
  authPhoneGroup: document.getElementById('authPhoneGroup'),
  authEmail: document.getElementById('authEmail'),
  authPassword: document.getElementById('authPassword'),
  authName: document.getElementById('authName'),
  authPhone: document.getElementById('authPhone'),
  authSubmit: document.getElementById('authSubmit'),
};

function initAuth() {
  let mode = 'login';

  function updateFormMode() {
    const isRegister = mode === 'register';
    selectors.authNameGroup.style.display = isRegister ? 'grid' : 'none';
    selectors.authPhoneGroup.style.display = isRegister ? 'grid' : 'none';
    selectors.authName.required = isRegister;
    selectors.authPhone.required = isRegister;
    selectors.authSubmit.textContent = isRegister ? 'Зарегистрироваться' : 'Войти';
  }

  selectors.authTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      selectors.authTabs.forEach((button) => button.classList.remove('auth-tab--active'));
      tab.classList.add('auth-tab--active');
      mode = tab.dataset.mode;
      updateFormMode();
    });
  });

  selectors.authForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const email = selectors.authEmail.value.trim().toLowerCase();
    const password = selectors.authPassword.value.trim();
    if (!email || !password) {
      alert('Введите email и пароль.');
      return;
    }

    const users = loadUsers();

    if (mode === 'login') {
      const user = users.find((entry) => entry.email.toLowerCase() === email && entry.password === password);
      if (!user) {
        alert('Неверный логин или пароль.');
        return;
      }
      saveSession(user.email);
      window.location.replace('index.html');
    } else {
      const name = selectors.authName.value.trim();
      const phone = selectors.authPhone.value.trim();
      if (!name || !phone) {
        alert('Введите ФИО и телефон.');
        return;
      }
      if (users.some((entry) => entry.email.toLowerCase() === email)) {
        alert('Пользователь с таким email уже зарегистрирован.');
        return;
      }
      const newUser = { email, password, name, phone, emoji: '🙂' };
      users.push(newUser);
      saveUsers(users);
      saveSession(newUser.email);
      window.location.replace('index.html');
    }
  });

  updateFormMode();
}

function restoreSession() {
  const email = loadSession();
  if (!email) return;
  const user = loadUsers().find((entry) => entry.email.toLowerCase() === email.toLowerCase());
  if (user) {
    window.location.replace('index.html');
  } else {
    saveSession(null);
  }
}

function init() {
  ensureDefaultUser();
  restoreSession();
  initAuth();
}

init();