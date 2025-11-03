export const STORAGE_KEYS = {
  users: 'mkcrm_users_v1',
  session: 'mkcrm_session_v1',
  state: (email) => `mkcrm_state_${email}`,
};

export function loadUsers() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.users)) || [];
  } catch (error) {
    return [];
  }
}

export function saveUsers(users) {
  localStorage.setItem(STORAGE_KEYS.users, JSON.stringify(users));
}

export function ensureDefaultUser() {
  const users = loadUsers();
  if (!users.some((user) => user.email?.toLowerCase() === 'admin@ya.ru')) {
    users.push({
      email: 'admin@ya.ru',
      password: 'admin',
      name: 'Администратор',
      phone: '+7 (000) 000-00-00',
      emoji: '🧊',
    });
    saveUsers(users);
  }
}

export function loadSession() {
  return localStorage.getItem(STORAGE_KEYS.session);
}

export function saveSession(email) {
  if (email) {
    localStorage.setItem(STORAGE_KEYS.session, email);
  } else {
    localStorage.removeItem(STORAGE_KEYS.session);
  }
}

export function loadUserState(email) {
  if (!email) return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.state(email));
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

export function saveUserState(email, state) {
  if (!email) return;
  localStorage.setItem(STORAGE_KEYS.state(email), JSON.stringify(state));
}