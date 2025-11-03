import {
  ensureDefaultUser,
  loadSession,
  loadUserState,
  loadUsers,
  saveSession,
  saveUserState,
} from './storage.js';

const BOARD_COLUMNS = [
  { key: 'new', label: 'Новая', color: 'info' },
  { key: 'docs', label: 'Подготовка документов', color: 'warning' },
  { key: 'payment', label: 'Оплата', color: 'warning' },
  { key: 'work', label: 'В работе', color: 'warning' },
  { key: 'finish', label: 'Завершение', color: 'success' },
];

const DEFAULT_STATUSES = [
  ...BOARD_COLUMNS.map((column) => column.label),
  'Думает',
  'Завершено',
  'Выполнен',
  'Отказ',
  'Архив',
  'Удалено',
];

const STAGE_LABEL_BY_KEY = Object.fromEntries(BOARD_COLUMNS.map((column) => [column.key, column.label]));
const STAGE_KEY_BY_LABEL = Object.fromEntries(BOARD_COLUMNS.map((column) => [column.label.toLowerCase(), column.key]));

const STATUS_COLOR_MAP = {
  новая: 'info',
  'подготовка документов': 'warning',
  оплата: 'warning',
  'в работе': 'warning',
  завершение: 'success',
  завершено: 'success',
  выполнен: 'success',
  готово: 'success',
  отказ: 'danger',
  удалено: 'danger',
};

const CALENDAR_DAY_MS = 24 * 60 * 60 * 1000;

const selectors = {
  crmApp: document.getElementById('crmApp'),
  crmContent: document.getElementById('crmContent'),
  board: document.getElementById('board'),
  globalSearch: document.getElementById('globalSearch'),
  sidebar: document.getElementById('sidebar'),
  sidebarPinSwitch: document.getElementById('sidebarPinSwitch'),
  sidebarThemeSwitch: document.getElementById('themeSwitch'),
  sidebarCompactToggle: document.getElementById('sidebarCompactToggle'),
  sidebarNewTask: document.getElementById('sidebarNewTask'),
  attentionButton: document.getElementById('attentionButton'),
  attentionCount: document.getElementById('attentionCount'),
  completedToggle: document.getElementById('completedToggle'),
  refusedToggle: document.getElementById('refusedToggle'),
  archiveToggle: document.getElementById('archiveToggle'),
  deletedToggle: document.getElementById('deletedToggle'),
  completedCount: document.getElementById('completedCount'),
  refusedCount: document.getElementById('refusedCount'),
  archiveCount: document.getElementById('archiveCount'),
  deletedCount: document.getElementById('deletedCount'),
  calendarPrev: document.getElementById('calendarPrev'),
  calendarNext: document.getElementById('calendarNext'),
  calendarTitle: document.getElementById('calendarTitle'),
  calendarGrid: document.getElementById('calendarGrid'),
  headerClockTime: document.getElementById('headerClockTime'),
  headerClockDate: document.getElementById('headerClockDate'),
  homeLink: document.getElementById('homeLink'),
  accountArea: document.getElementById('accountArea'),
  accountMenuButton: document.getElementById('accountMenuButton'),
  accountMenu: document.getElementById('accountMenu'),
  accountName: document.getElementById('accountName'),
  accountEmoji: document.getElementById('accountEmoji'),
  accountEmail: document.getElementById('accountEmail'),
  logoutButton: document.getElementById('logoutButton'),
  leadModal: document.getElementById('leadModal'),
  leadForm: document.getElementById('leadForm'),
  modalCloseButton: document.getElementById('modalCloseButton'),
  cancelButton: document.getElementById('cancelButton'),
  addAdditionalContact: document.getElementById('addAdditionalContact'),
  additionalContactsContainer: document.getElementById('additionalContactsContainer'),
  additionalContactTemplate: document.getElementById('additionalContactTemplate'),
  orderCardTemplate: document.getElementById('orderCardTemplate'),
  vipToggle: document.getElementById('vipClient'),
  vipCardField: document.getElementById('vipCardField'),
  vipCardInput: document.getElementById('vipCardLast4'),
  leadStatus: document.getElementById('leadStatus'),
  folderModal: document.getElementById('folderModal'),
  folderModalTitle: document.getElementById('folderModalTitle'),
  folderModalSubtitle: document.getElementById('folderModalSubtitle'),
  folderModalList: document.getElementById('folderModalList'),
  folderModalClose: document.getElementById('folderModalClose'),
  settingsButton: document.getElementById('settingsButton'),
  settingsModal: document.getElementById('settingsModal'),
  settingsStatuses: document.getElementById('settingsStatuses'),
  newStatusInput: document.getElementById('newStatusInput'),
  addStatusButton: document.getElementById('addStatusButton'),
  settingsThemeSwitch: document.getElementById('settingsThemeSwitch'),
  settingsForm: document.getElementById('settingsForm'),
  settingsCloseButton: document.getElementById('settingsCloseButton'),
  settingsCancelButton: document.getElementById('settingsCancelButton'),
};

let settingsSnapshot = null;
let draggedOrderId = null;

const state = {
  user: null,
  orders: [],
  editingOrderId: null,
  searchQuery: '',
  isCompactView: false,
  calendarDate: new Date(),
  settings: {
    statuses: [...DEFAULT_STATUSES],
    theme: 'dark',
    sidebarPinned: true,
    emoji: '👤',
  },
  timers: {
    clock: null,
  },
};

function persistUserState() {
  if (!state.user) return;
  const payload = {
    orders: state.orders,
    settings: state.settings,
    isCompactView: state.isCompactView,
  };
  saveUserState(state.user.email, payload);
}

function randomUUID() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = (Math.random() * 16) | 0;
    const value = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

function cloneDeep(value) {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

function formatDate(dateString, options = { dateStyle: 'medium' }) {
  if (!dateString) return '—';
  try {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat('ru-RU', options).format(date);
  } catch (error) {
    return dateString;
  }
}

function formatTime(dateString) {
  if (!dateString) return '';
  try {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat('ru-RU', { timeStyle: 'short' }).format(date);
  } catch (error) {
    return '';
  }
}

function formatDateKey(dateString) {
  if (!dateString) return null;
  try {
    const date = new Date(dateString);
    date.setHours(0, 0, 0, 0);
    return date.toISOString();
  } catch (error) {
    return null;
  }
}

function formatFileSize(bytes) {
  if (!bytes) return '0 Б';
  const thresholds = [
    { value: 1e9, suffix: 'ГБ' },
    { value: 1e6, suffix: 'МБ' },
    { value: 1e3, suffix: 'КБ' },
  ];
  for (const { value, suffix } of thresholds) {
    if (bytes >= value) {
      return `${(bytes / value).toFixed(1)} ${suffix}`;
    }
  }
  return `${bytes} Б`;
}

function getStatusColor(status) {
  if (!status) return 'info';
  return STATUS_COLOR_MAP[status.toLowerCase()] || 'info';
}

function parseStageKey(status) {
  if (!status) return null;
  return STAGE_KEY_BY_LABEL[status.toLowerCase()] || null;
}

function pluralize(count, forms) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return forms[1];
  return forms[2];
}
function applyTheme(theme) {
  const nextTheme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = nextTheme;
  state.settings.theme = nextTheme;
  if (selectors.sidebarThemeSwitch) {
    selectors.sidebarThemeSwitch.checked = nextTheme === 'light';
  }
  if (selectors.settingsThemeSwitch) {
    selectors.settingsThemeSwitch.checked = nextTheme === 'light';
  }
  persistUserState();
}

function updateLeadStatusOptions() {
  if (!selectors.leadStatus) return;
  const unique = [...new Set([...DEFAULT_STATUSES, ...state.settings.statuses])];
  state.settings.statuses = unique;
  selectors.leadStatus.innerHTML = '';
  unique.forEach((status) => {
    const option = document.createElement('option');
    option.value = status;
    option.textContent = status;
    selectors.leadStatus.appendChild(option);
  });
}

function ensureStatusPresence(status) {
  if (!status) return;
  if (!state.settings.statuses.includes(status)) {
    state.settings.statuses.push(status);
  }
}

function startClock() {
  stopClock();
  updateClock();
  state.timers.clock = setInterval(updateClock, 1000 * 60);
}

function stopClock() {
  if (state.timers.clock) {
    clearInterval(state.timers.clock);
    state.timers.clock = null;
  }
}

function updateClock() {
  const now = new Date();
  selectors.headerClockTime.textContent = now.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
  selectors.headerClockDate.textContent = now.toLocaleDateString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function enterApp(user) {
  state.user = user;
  const stored = loadUserState(user.email) || {};
  state.orders = Array.isArray(stored.orders) ? stored.orders : [];
  const storedStatuses = Array.isArray(stored.settings?.statuses) ? stored.settings.statuses : [];
  const sidebarPinnedStored = stored.settings?.sidebarPinned;
  state.settings = {
    statuses: [...new Set([...DEFAULT_STATUSES, ...storedStatuses])],
    theme: stored.settings?.theme === 'light' ? 'light' : 'dark',
    sidebarPinned: typeof sidebarPinnedStored === 'boolean' ? sidebarPinnedStored : true,
    emoji: stored.settings?.emoji || user.emoji || '👤',
  };
  state.isCompactView = typeof stored.isCompactView === 'boolean' ? stored.isCompactView : false;

  selectors.accountArea.hidden = false;
  selectors.accountName.textContent = user.name;
  selectors.accountEmail.textContent = user.email;
  selectors.accountEmoji.textContent = state.settings.emoji || '👤';

  selectors.crmApp.hidden = false;

  if (selectors.sidebarPinSwitch) {
    selectors.sidebarPinSwitch.checked = state.settings.sidebarPinned;
  }
  applyTheme(state.settings.theme);
  updateSidebarState();
  updateCompactToggleUI();
  updateLeadStatusOptions();
  renderBoard();
  renderCalendar();
  updateFolderCounts();
  updateAttentionButton();
  startClock();
}

function exitApp() {
  stopClock();
  state.user = null;
  state.orders = [];
  state.searchQuery = '';
  selectors.accountArea.hidden = true;
  selectors.accountMenu.hidden = true;
  selectors.crmApp.hidden = true;
  if (selectors.globalSearch) {
    selectors.globalSearch.value = '';
  }
  state.settings.sidebarPinned = true;
  if (selectors.sidebarPinSwitch) {
    selectors.sidebarPinSwitch.checked = true;
  }
  selectors.sidebar.classList.add('sidebar--expanded');
  selectors.crmApp.classList.add('crm-app--sidebar-expanded');
  window.location.href = 'login.html';
}

function updateSidebarState() {
  if (state.settings.sidebarPinned) {
    selectors.sidebar.classList.add('sidebar--expanded');
    selectors.crmApp.classList.add('crm-app--sidebar-expanded');
  } else {
    selectors.sidebar.classList.remove('sidebar--expanded');
    selectors.crmApp.classList.remove('crm-app--sidebar-expanded');
  }
}

function toggleSidebarPinned(value) {
  state.settings.sidebarPinned = Boolean(value);
  updateSidebarState();
  persistUserState();
}

function updateCompactToggleUI() {
  const active = state.isCompactView;
  if (!selectors.sidebarCompactToggle) return;
  selectors.sidebarCompactToggle.classList.toggle('sidebar__nav-btn--active', active);
  selectors.sidebarCompactToggle.innerHTML = active
    ? '<span class="sidebar__icon" aria-hidden="true">📄</span><span class="sidebar__label">Полноразмерные карточки</span>'
    : '<span class="sidebar__icon" aria-hidden="true">🗂️</span><span class="sidebar__label">Компактные карточки</span>';
}

function toggleCompactView() {
  state.isCompactView = !state.isCompactView;
  updateCompactToggleUI();
  persistUserState();
  renderBoard();
}

function ensureOrdersConsistency() {
  state.orders = state.orders.map((order) => ({
    ...order,
    status: order.status || BOARD_COLUMNS[0].label,
  }));
}
function filterBySearch(orders, query) {
  if (!query) return [...orders];
  const normalized = query.trim().toLowerCase();
  const digits = normalized.replace(/\D/g, '');
  return orders.filter((order) => {
    const fields = [
      order.clientName,
      order.clientPhone,
      order.clientEmail,
      order.documentsNumber,
      order.deliveryAddress,
      order.onsitePhone,
      order.onsiteContact,
      order.comment,
    ];
    order.additionalContacts?.forEach((contact) => {
      fields.push(contact?.name, contact?.phone);
    });
    return fields.some((field) => {
      if (!field) return false;
      const value = String(field).toLowerCase();
      if (value.includes(normalized)) return true;
      if (digits) {
        const numeric = value.replace(/\D/g, '');
        return numeric.includes(digits);
      }
      return false;
    });
  });
}

function isOrderVisibleInColumn(order, columnKey) {
  if (order.deletedAt || order.archivedAt) return false;
  const folder = getFolderKey(order);
  if (folder) return false;
  const stageKey = parseStageKey(order.status || '');
  if (!stageKey) {
    return columnKey === BOARD_COLUMNS[0].key;
  }
  return stageKey === columnKey;
}

function renderBoard() {
  ensureOrdersConsistency();
  pruneArchivedOrders();
  pruneDeletedOrders();

  BOARD_COLUMNS.forEach((column) => {
    const list = selectors.board.querySelector(`[data-stage-list="${column.key}"]`);
    const countNode = selectors.board.querySelector(`[data-stage-count="${column.key}"]`);
    if (!list || !countNode) return;
    list.innerHTML = '';

    const columnOrders = state.orders.filter((order) => isOrderVisibleInColumn(order, column.key));
    const filtered = filterBySearch(columnOrders, state.searchQuery);
    countNode.textContent = columnOrders.length;

    filtered.forEach((order) => {
      const card = buildOrderCard(order, column);
      list.appendChild(card);
    });
  });

  updateFolderCounts();
  updateAttentionButton();
  persistUserState();
}

function buildOrderCard(order, column) {
  const card = selectors.orderCardTemplate.content.firstElementChild.cloneNode(true);
  card.dataset.orderId = order.id;
  const clientNode = card.querySelector('.order-card__client');
  const phoneNode = card.querySelector('.order-card__phone');
  const statusNode = card.querySelector('.order-card__status');
  const dateNode = card.querySelector('.order-card__date');
  const toggleButton = card.querySelector('.order-card__toggle');
  const detailsNode = card.querySelector('.order-card__details');
  const menuTrigger = card.querySelector('.order-card__menu-trigger');
  const menu = card.querySelector('.order-card__menu');

  if (state.isCompactView) {
    card.classList.add('order-card--compact');
  }

  clientNode.textContent = order.clientName || 'Без имени';
  phoneNode.textContent = order.clientPhone || '—';
  const statusLabel = order.status || column.label;
  statusNode.textContent = statusLabel;
  statusNode.dataset.statusColor = getStatusColor(statusLabel);
  dateNode.textContent = order.deliveryAndInstallation
    ? `${formatDate(order.deliveryAndInstallation, { dateStyle: 'medium' })} • ${formatTime(order.deliveryAndInstallation)}`
    : 'Дата не назначена';

  card.addEventListener('dragstart', (event) => handleDragStart(event, order));
  card.addEventListener('dragend', handleDragEnd);
  card.addEventListener('dragover', (event) => handleCardDragOver(event, order));
  card.addEventListener('dragleave', handleCardDragLeave);
  card.addEventListener('drop', (event) => handleCardDropOnCard(event, order));

  toggleButton.addEventListener('click', () => {
    const hidden = detailsNode.hasAttribute('hidden');
    if (hidden) {
      detailsNode.removeAttribute('hidden');
      toggleButton.textContent = 'Свернуть';
      populateDetails(detailsNode, order);
    } else {
      detailsNode.setAttribute('hidden', '');
      toggleButton.textContent = 'Развернуть';
      detailsNode.innerHTML = '';
    }
  });

  menuTrigger.addEventListener('click', (event) => {
    event.stopPropagation();
    const open = !menu.hasAttribute('hidden');
    closeAllMenus();
    if (!open) {
      menu.removeAttribute('hidden');
      menuTrigger.setAttribute('aria-expanded', 'true');
    }
  });

  menu.querySelectorAll('button').forEach((button) => {
    button.addEventListener('click', () => handleCardAction(button.dataset.action, order));
  });

  return card;
}

function populateDetails(node, order) {
  node.innerHTML = '';
  const sections = [
    {
      title: 'Контакты',
      data: {
        Телефон: order.clientPhone || '—',
        Email: order.clientEmail || '—',
        Мессенджер: order.preferredMessenger || '—',
        'Контакт на месте': order.onsiteContact || '—',
        'Телефон на месте': order.onsitePhone || '—',
        VIP: order.vip ? `Да, карта **** ${order.vipCardLast4 || ''}` : 'Нет',
      },
    },
    {
      title: 'Монтаж',
      data: {
        Адрес: order.deliveryAddress || '—',
        'Подъезд / домофон': order.entranceInfo || '—',
        Этаж: order.floor || '—',
        Лифт: order.hasElevator || '—',
        'Дата и время': formatDate(order.deliveryAndInstallation, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }),
      },
    },
    {
      title: 'Оборудование',
      data: {
        'Тип объекта': order.objectType || '—',
        Площадь: order.objectArea || '—',
        Кондиционер: [order.acModel, order.acPower].filter(Boolean).join(' / ') || '—',
        'Тип кондиционера': order.acType || '—',
        'Стоимость оборудования': order.equipmentCost || '—',
        'Стоимость монтажа': order.installationCost || '—',
        'Способ оплаты': order.paymentMethods?.length ? order.paymentMethods.join(', ') : '—',
      },
    },
    {
      title: 'Документы',
      data: {
        '№ договора / КП / акт / счет': order.documentsNumber || '—',
        'Источник обращения': order.leadSource || '—',
        'Сервисные напоминания': order.serviceReminders?.length
          ? order.serviceReminders.map((month) => `${month} мес`).join(', ')
          : 'Не назначены',
      },
    },
    {
      title: 'Комментарий',
      data: order.comment || 'Комментарий не добавлен',
    },
    {
      title: 'Файлы клиента',
      data: order.mediaFiles?.length
        ? order.mediaFiles
            .map((file, index) => `${index + 1}. ${file.name} (${formatFileSize(file.size)})`)
            .join('\n')
        : 'Нет приложений',
    },
  ];

  sections.forEach((section) => {
    const wrapper = document.createElement('div');
    const title = document.createElement('h4');
    title.textContent = section.title;
    wrapper.appendChild(title);

    if (typeof section.data === 'string') {
      const paragraph = document.createElement('p');
      paragraph.className = 'details-note';
      paragraph.textContent = section.data;
      wrapper.appendChild(paragraph);
    } else if (Array.isArray(section.data)) {
      const list = document.createElement('p');
      list.className = 'details-list';
      list.innerText = section.data.join('\n');
      wrapper.appendChild(list);
    } else {
      const dl = document.createElement('dl');
      Object.entries(section.data).forEach(([key, value]) => {
        const dt = document.createElement('dt');
        dt.textContent = key;
        const dd = document.createElement('dd');
        dd.textContent = value || '—';
        dl.append(dt, dd);
      });
      wrapper.appendChild(dl);
    }

    node.appendChild(wrapper);
  });
}

function closeAllMenus() {
  document.querySelectorAll('.order-card__menu').forEach((menu) => {
    menu.hidden = true;
    const trigger = menu.parentElement?.querySelector('.order-card__menu-trigger');
    trigger?.setAttribute('aria-expanded', 'false');
  });
}

document.addEventListener('click', (event) => {
  if (!event.target.closest('.order-card__menu') && !event.target.closest('.order-card__menu-trigger')) {
    closeAllMenus();
  }
  if (!event.target.closest('.account-menu') && !event.target.closest('#accountMenuButton')) {
    selectors.accountMenu.hidden = true;
  }
});

function handleCardAction(action, order) {
  switch (action) {
    case 'edit':
      openLeadModal(order.id);
      break;
    case 'duplicate':
      duplicateOrder(order.id);
      break;
    case 'complete':
      updateOrder(order.id, { status: 'Завершено', completedAt: new Date().toISOString() });
      break;
    case 'archive':
      updateOrder(order.id, { archivedAt: new Date().toISOString() });
      break;
    case 'export':
      exportOrder(order.id);
      break;
    case 'delete':
      deleteOrder(order.id);
      break;
    default:
      break;
  }
  closeAllMenus();
}

function getFolderKey(order) {
  if (order.deletedAt) return 'deleted';
  if (order.archivedAt) return 'archive';
  const status = (order.status || '').toLowerCase();
  if (['завершено', 'выполнен', 'готово'].includes(status)) return 'completed';
  if (['отказ', 'отклонено', 'отменено'].includes(status)) return 'refused';
  return null;
}

function updateFolderCounts() {
  const counts = { completed: 0, refused: 0, archive: 0, deleted: 0 };
  state.orders.forEach((order) => {
    const key = getFolderKey(order);
    if (key) counts[key] += 1;
  });
  selectors.completedCount.textContent = counts.completed;
  selectors.refusedCount.textContent = counts.refused;
  selectors.archiveCount.textContent = counts.archive;
  selectors.deletedCount.textContent = counts.deleted;
}

function updateAttentionButton() {
  const now = Date.now();
  const urgent = state.orders.filter((order) => {
    if (!order.deliveryAndInstallation) return false;
    if (order.archivedAt || order.deletedAt) return false;
    if (getFolderKey(order)) return false;
    const time = new Date(order.deliveryAndInstallation).getTime();
    const diffHours = (time - now) / (1000 * 60 * 60);
    return diffHours > 0 && diffHours <= 24;
  });
  if (urgent.length) {
    selectors.attentionButton.hidden = false;
    selectors.attentionCount.textContent = urgent.length;
  } else {
    selectors.attentionButton.hidden = true;
  }
}

function parseDragData(dataTransfer) {
  try {
    const raw = dataTransfer.getData('application/json');
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (error) {
    return null;
  }
}

function handleDragStart(event, order) {
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('application/json', JSON.stringify({ id: order.id, status: order.status }));
  event.dataTransfer.setData('text/plain', order.id);
  event.currentTarget.classList.add('order-card--dragging');
  draggedOrderId = order.id;
}

function handleDragEnd(event) {
  event.currentTarget.classList.remove('order-card--dragging');
  document.querySelectorAll('.orders-drop-target').forEach((node) => node.classList.remove('orders-drop-target'));
  document.querySelectorAll('.order-card--drop-target').forEach((node) => node.classList.remove('order-card--drop-target'));
  draggedOrderId = null;
}

function handleContainerDragOver(event, columnKey) {
  const data = parseDragData(event.dataTransfer);
  if (!data) return;
  const currentKey = parseStageKey(data.status);
  if (currentKey !== columnKey) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const list = selectors.board.querySelector(`[data-stage-list="${columnKey}"]`);
    list?.classList.add('orders-drop-target');
  }
}

function handleContainerDrop(event, columnKey) {
  event.preventDefault();
  const data = parseDragData(event.dataTransfer);
  const list = selectors.board.querySelector(`[data-stage-list="${columnKey}"]`);
  list?.classList.remove('orders-drop-target');
  if (!data) return;
  const order = state.orders.find((item) => item.id === data.id);
  if (!order) return;
  order.status = STAGE_LABEL_BY_KEY[columnKey] || order.status;
  order.updatedAt = new Date().toISOString();
  persistUserState();
  renderBoard();
  draggedOrderId = null;
}

function handleCardDragOver(event, targetOrder) {
  const dragId = draggedOrderId || parseDragData(event.dataTransfer)?.id;
  if (!dragId || dragId === targetOrder.id) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  event.currentTarget.classList.add('order-card--drop-target');
}

function handleCardDragLeave(event) {
  event.currentTarget.classList.remove('order-card--drop-target');
}

function handleCardDropOnCard(event, targetOrder) {
  event.preventDefault();
  event.currentTarget.classList.remove('order-card--drop-target');
  const dragId = draggedOrderId || parseDragData(event.dataTransfer)?.id;
  if (!dragId || dragId === targetOrder.id) return;
  const draggedIndex = state.orders.findIndex((order) => order.id === dragId);
  const targetIndex = state.orders.findIndex((order) => order.id === targetOrder.id);
  if (draggedIndex === -1 || targetIndex === -1) return;
  const draggedOrder = state.orders[draggedIndex];
  const targetStage = parseStageKey(targetOrder.status || '') || BOARD_COLUMNS[0].key;
  const draggedStage = parseStageKey(draggedOrder.status || '') || BOARD_COLUMNS[0].key;
  if (draggedStage !== targetStage) {
    draggedOrder.status = STAGE_LABEL_BY_KEY[targetStage] || draggedOrder.status;
  }
  state.orders.splice(draggedIndex, 1);
  const insertionIndex = draggedIndex < targetIndex ? Math.max(targetIndex - 1, 0) : targetIndex;
  state.orders.splice(insertionIndex, 0, draggedOrder);
  draggedOrder.updatedAt = new Date().toISOString();
  persistUserState();
  renderBoard();
  draggedOrderId = null;
}
function pruneArchivedOrders() {
  const yearMs = 365 * CALENDAR_DAY_MS;
  const now = Date.now();
  state.orders = state.orders.filter((order) => {
    if (!order.archivedAt) return true;
    return now - new Date(order.archivedAt).getTime() < yearMs;
  });
}

function pruneDeletedOrders() {
  const monthMs = 30 * CALENDAR_DAY_MS;
  const now = Date.now();
  state.orders = state.orders.filter((order) => {
    if (!order.deletedAt) return true;
    return now - new Date(order.deletedAt).getTime() < monthMs;
  });
}

function renderCalendar() {
  const base = new Date(state.calendarDate.getTime());
  base.setDate(1);
  const month = base.getMonth();
  const year = base.getFullYear();
  const firstDay = (base.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  selectors.calendarTitle.textContent = new Intl.DateTimeFormat('ru-RU', {
    month: 'long',
    year: 'numeric',
  }).format(base);

  const todayKey = formatDateKey(new Date().toISOString());
  const busy = new Map();
  state.orders.forEach((order) => {
    if (!order.deliveryAndInstallation || order.deletedAt) return;
    const key = formatDateKey(order.deliveryAndInstallation);
    if (!key) return;
    const folder = getFolderKey(order);
    if (folder && folder !== 'completed') return;
    const list = busy.get(key) || [];
    list.push(order.id);
    busy.set(key, list);
  });

  selectors.calendarGrid.innerHTML = '';
  for (let i = 0; i < firstDay; i += 1) {
    const placeholder = document.createElement('span');
    selectors.calendarGrid.appendChild(placeholder);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, month, day);
    const key = formatDateKey(date.toISOString());
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = String(day);
    button.dataset.today = key === todayKey;
    button.dataset.busy = busy.has(key);
    button.addEventListener('click', () => handleCalendarDayClick(date));
    selectors.calendarGrid.appendChild(button);
  }
}

function handleCalendarDayClick(date) {
  const key = formatDateKey(date.toISOString());
  const orders = state.orders.filter((order) => formatDateKey(order.deliveryAndInstallation) === key);
  if (orders.length) {
    openFolder('date', {
      title: `Заявки на ${formatDate(date.toISOString(), { dateStyle: 'long' })}`,
      subtitle: `${orders.length} ${pluralize(orders.length, ['заявка', 'заявки', 'заявок'])}`,
      orders,
      allowNew: true,
      date,
    });
  } else {
    const localISO = new Date(date.getTime() - date.getTimezoneOffset() * 60 * 1000)
      .toISOString()
      .slice(0, 16);
    openLeadModal(null, { stageKey: 'new', prefillDate: localISO });
  }
}

function openFolder(folderKey, options = {}) {
  let orders = [];
  let title = 'Заявки';
  let subtitle = '';
  let allowNew = false;
  let prefillDate = null;

  if (folderKey === 'date') {
    orders = options.orders || [];
    title = options.title || title;
    subtitle = options.subtitle || '';
    allowNew = Boolean(options.allowNew);
    prefillDate = options.date || null;
  } else {
    orders = state.orders.filter((order) => getFolderKey(order) === folderKey);
    switch (folderKey) {
      case 'completed':
        title = 'Выполненные заявки';
        subtitle = orders.length
          ? `${orders.length} ${pluralize(orders.length, ['завершенная заявка', 'завершенные заявки', 'завершенных заявок'])}`
          : 'Нет завершенных заявок';
        break;
      case 'refused':
        title = 'Отказы';
        subtitle = orders.length
          ? `${orders.length} ${pluralize(orders.length, ['отклоненная заявка', 'отклоненные заявки', 'отклоненных заявок'])}`
          : 'Нет отказов';
        break;
      case 'archive':
        title = 'Архив';
        subtitle = orders.length ? `${orders.length} в архиве` : 'Архив пуст';
        break;
      case 'deleted':
        title = 'Удаленные заявки';
        subtitle = orders.length ? `${orders.length} ожидают удаления` : 'Удаленных заявок нет';
        break;
      default:
        break;
    }
  }

  selectors.folderModalTitle.textContent = title;
  selectors.folderModalSubtitle.textContent = subtitle;
  selectors.folderModalList.innerHTML = '';

  if (!orders.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-state empty-state--compact';
    empty.textContent = 'Нет заявок.';
    selectors.folderModalList.appendChild(empty);
  } else {
    orders.forEach((order) => selectors.folderModalList.appendChild(buildFolderCard(order, folderKey)));
  }

  if (allowNew && prefillDate) {
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'primary-btn';
    action.textContent = 'Создать новую заявку на эту дату';
    const localISO = new Date(prefillDate.getTime() - prefillDate.getTimezoneOffset() * 60 * 1000)
      .toISOString()
      .slice(0, 16);
    action.addEventListener('click', () => {
      closeFolderModal();
      openLeadModal(null, { stageKey: 'new', prefillDate: localISO });
    });
    selectors.folderModalList.appendChild(action);
  }

  if (typeof selectors.folderModal.showModal === 'function') {
    selectors.folderModal.showModal();
  } else {
    selectors.folderModal.setAttribute('open', '');
  }
}

function closeFolderModal() {
  if (typeof selectors.folderModal.close === 'function') {
    selectors.folderModal.close();
  } else {
    selectors.folderModal.removeAttribute('open');
  }
}

function buildFolderCard(order, folderKey) {
  const card = document.createElement('article');
  card.className = 'order-card order-card--compact';
  card.innerHTML = `
    <header class="order-card__header">
      <div class="order-card__info">
        <h3 class="order-card__client">${order.clientName || 'Без имени'}</h3>
        <span class="order-card__phone">${order.clientPhone || '—'}</span>
      </div>
      <div class="order-card__meta">
        <span class="order-card__status" data-status-color="${getStatusColor(order.status)}">${order.status || '—'}</span>
      </div>
    </header>
    <div class="order-card__details-row">
      <span>${formatDate(order.deliveryAndInstallation, { dateStyle: 'medium' })}</span>
      <span>${formatTime(order.deliveryAndInstallation)}</span>
    </div>
  `;
  const footer = document.createElement('footer');
  footer.className = 'order-card__footer';
  const detailsButton = document.createElement('button');
  detailsButton.type = 'button';
  detailsButton.className = 'order-card__toggle';
  detailsButton.textContent = 'Подробнее';
  const details = document.createElement('section');
  details.className = 'order-card__details';
  details.hidden = true;
  detailsButton.addEventListener('click', () => {
    const hidden = details.hasAttribute('hidden');
    if (hidden) {
      details.removeAttribute('hidden');
      detailsButton.textContent = 'Свернуть';
      populateDetails(details, order);
    } else {
      details.setAttribute('hidden', '');
      detailsButton.textContent = 'Подробнее';
      details.innerHTML = '';
    }
  });
  footer.appendChild(detailsButton);

  const actions = document.createElement('div');
  actions.className = 'folder-card__actions';

  if (folderKey === 'deleted') {
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.textContent = 'Восстановить';
    restore.addEventListener('click', () => {
      updateOrder(order.id, { deletedAt: null, status: BOARD_COLUMNS[0].label });
      closeFolderModal();
    });
    const erase = document.createElement('button');
    erase.type = 'button';
    erase.className = 'danger';
    erase.textContent = 'Удалить навсегда';
    erase.addEventListener('click', () => {
      if (window.confirm('Удалить заявку навсегда?')) {
        removeOrderPermanently(order.id);
        closeFolderModal();
      }
    });
    actions.append(restore, erase);
  } else if (folderKey === 'archive') {
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.textContent = 'Вернуть в работу';
    restore.addEventListener('click', () => {
      updateOrder(order.id, { archivedAt: null, status: BOARD_COLUMNS[0].label });
      closeFolderModal();
    });
    actions.appendChild(restore);
  } else if (folderKey === 'completed') {
    const reopen = document.createElement('button');
    reopen.type = 'button';
    reopen.textContent = 'Вернуть на доработку';
    reopen.addEventListener('click', () => {
      updateOrder(order.id, { status: BOARD_COLUMNS[BOARD_COLUMNS.length - 1].label, completedAt: null });
      closeFolderModal();
    });
    actions.appendChild(reopen);
  } else if (folderKey === 'refused') {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Вернуть в работу';
    retry.addEventListener('click', () => {
      updateOrder(order.id, { status: BOARD_COLUMNS[0].label });
      closeFolderModal();
    });
    actions.appendChild(retry);
  }

  if (actions.children.length) {
    footer.appendChild(actions);
  }

  card.appendChild(footer);
  card.appendChild(details);
  return card;
}

function openLeadModal(orderId = null, options = {}) {
  state.editingOrderId = orderId;
  selectors.leadForm.reset();
  selectors.additionalContactsContainer.innerHTML = '';
  selectors.vipToggle.checked = false;
  toggleVipCardField(false, true);

  if (orderId) {
    const order = state.orders.find((item) => item.id === orderId);
    if (order) populateForm(order);
  } else {
    const stageLabel = options.stageKey ? STAGE_LABEL_BY_KEY[options.stageKey] : BOARD_COLUMNS[0].label;
    ensureStatusPresence(stageLabel);
    updateLeadStatusOptions();
    if (stageLabel && selectors.leadStatus.querySelector(`option[value="${stageLabel}"]`)) {
      selectors.leadStatus.value = stageLabel;
    }
    if (options.prefillDate) {
      selectors.leadForm.querySelector('#deliveryAndInstallation').value = options.prefillDate;
    }
  }

  if (typeof selectors.leadModal.showModal === 'function') {
    selectors.leadModal.showModal();
  } else {
    selectors.leadModal.setAttribute('open', '');
  }
}

function closeLeadModal(force = false) {
  if (!force && isFormDirty()) {
    const confirmed = window.confirm('Закрыть без сохранения?');
    if (!confirmed) return;
  }
  state.editingOrderId = null;
  selectors.leadForm.reset();
  selectors.additionalContactsContainer.innerHTML = '';
  selectors.vipToggle.checked = false;
  toggleVipCardField(false, true);
  if (typeof selectors.leadModal.close === 'function') {
    selectors.leadModal.close();
  } else {
    selectors.leadModal.removeAttribute('open');
  }
}

function isFormDirty() {
  if (state.editingOrderId) return true;
  const elements = selectors.leadForm.querySelectorAll('input, select, textarea');
  for (const element of elements) {
    if (element.type === 'file') {
      if (element.files?.length) return true;
      continue;
    }
    if (element.type === 'checkbox' || element.type === 'radio') {
      if (element.checked !== element.defaultChecked) return true;
      continue;
    }
    if (element.value !== element.defaultValue) return true;
  }
  return selectors.additionalContactsContainer.children.length > 0;
}

function populateForm(order) {
  document.getElementById('clientName').value = order.clientName || '';
  document.getElementById('clientEmail').value = order.clientEmail || '';
  document.getElementById('clientPhone').value = order.clientPhone || '';
  document.getElementById('preferredMessenger').value = order.preferredMessenger || '';
  selectors.vipToggle.checked = Boolean(order.vip);
  toggleVipCardField(order.vip, true);
  selectors.vipCardInput.value = order.vipCardLast4 || '';

  selectors.additionalContactsContainer.innerHTML = '';
  order.additionalContacts?.forEach((contact) => {
    const node = addAdditionalContact();
    node.querySelector('[name="additionalPhone"]').value = contact.phone || '';
    node.querySelector('[name="additionalName"]').value = contact.name || '';
    node.querySelector('[name="additionalRelation"]').value = contact.relation || '';
  });

  document.getElementById('objectType').value = order.objectType || 'Квартира';
  document.getElementById('objectArea').value = order.objectArea || '';
  document.getElementById('acModel').value = order.acModel || '';
  document.getElementById('acPower').value = order.acPower || '';
  document.getElementById('acType').value = order.acType || 'Бытовой';
  document.getElementById('equipmentCost').value = order.equipmentCost || '';
  document.getElementById('installationCost').value = order.installationCost || '';

  selectors.leadForm.querySelectorAll('input[name="paymentMethod"]').forEach((checkbox) => {
    checkbox.checked = Array.isArray(order.paymentMethods)
      ? order.paymentMethods.includes(checkbox.value)
      : false;
  });

  document.getElementById('deliveryAddress').value = order.deliveryAddress || '';
  document.getElementById('entranceInfo').value = order.entranceInfo || '';
  document.getElementById('floor').value = order.floor || '';
  document.getElementById('hasElevator').value = order.hasElevator || '';
  document.getElementById('onsitePhone').value = order.onsitePhone || '';
  document.getElementById('onsiteContact').value = order.onsiteContact || '';
  document.getElementById('deliveryAndInstallation').value = order.deliveryAndInstallation || '';
  document.getElementById('orderComment').value = order.comment || '';
  document.getElementById('leadSource').value = order.leadSource || 'Реклама Яндекс';

  selectors.leadForm.querySelectorAll('input[name="serviceReminder"]').forEach((checkbox) => {
    checkbox.checked = Array.isArray(order.serviceReminders)
      ? order.serviceReminders.includes(Number(checkbox.value))
      : false;
  });

  document.getElementById('documentsNumber').value = order.documentsNumber || '';
  ensureStatusPresence(order.status);
  updateLeadStatusOptions();
  if (order.status && selectors.leadStatus.querySelector(`option[value="${order.status}"]`)) {
    selectors.leadStatus.value = order.status;
  } else {
    selectors.leadStatus.value = BOARD_COLUMNS[0].label;
  }
}

function addAdditionalContact() {
  const clone = selectors.additionalContactTemplate.content.firstElementChild.cloneNode(true);
  clone.querySelector('.ghost-btn--danger').addEventListener('click', () => clone.remove());
  selectors.additionalContactsContainer.appendChild(clone);
  return clone;
}

function gatherFormData() {
  const formData = new FormData(selectors.leadForm);
  const paymentMethods = formData.getAll('paymentMethod');
  const serviceReminders = formData.getAll('serviceReminder').map(Number);
  const additionalContacts = Array.from(selectors.additionalContactsContainer.querySelectorAll('.additional-contact'))
    .map((node) => ({
      phone: node.querySelector('[name="additionalPhone"]').value.trim(),
      name: node.querySelector('[name="additionalName"]').value.trim(),
      relation: node.querySelector('[name="additionalRelation"]').value.trim(),
    }))
    .filter((contact) => contact.phone || contact.name || contact.relation);

  const filesInput = selectors.leadForm.querySelector('#clientMedia');
  const existingMedia = state.editingOrderId
    ? state.orders.find((order) => order.id === state.editingOrderId)?.mediaFiles || []
    : [];
  const mediaFiles = filesInput.files?.length
    ? Array.from(filesInput.files).map((file) => ({ name: file.name, size: file.size, type: file.type }))
    : existingMedia;

  return {
    clientName: formData.get('clientName').trim(),
    clientEmail: formData.get('clientEmail').trim(),
    clientPhone: formData.get('clientPhone').trim(),
    preferredMessenger: formData.get('preferredMessenger') || '',
    vip: selectors.vipToggle.checked,
    vipCardLast4: selectors.vipToggle.checked ? selectors.vipCardInput.value.replace(/\D/g, '').slice(-4) : '',
    additionalContacts,
    objectType: formData.get('objectType') || 'Квартира',
    objectArea: formData.get('objectArea')?.trim() || '',
    acModel: formData.get('acModel')?.trim() || '',
    acPower: formData.get('acPower')?.trim() || '',
    acType: formData.get('acType') || 'Бытовой',
    equipmentCost: formData.get('equipmentCost')?.trim() || '',
    installationCost: formData.get('installationCost')?.trim() || '',
    paymentMethods,
    deliveryAddress: formData.get('deliveryAddress')?.trim() || '',
    entranceInfo: formData.get('entranceInfo')?.trim() || '',
    floor: formData.get('floor')?.trim() || '',
    hasElevator: formData.get('hasElevator') || '',
    onsitePhone: formData.get('onsitePhone')?.trim() || '',
    onsiteContact: formData.get('onsiteContact')?.trim() || '',
    deliveryAndInstallation: formData.get('deliveryAndInstallation') || '',
    comment: formData.get('orderComment')?.trim() || '',
    leadSource: formData.get('leadSource') || 'Реклама Яндекс',
    serviceReminders,
    documentsNumber: formData.get('documentsNumber')?.trim() || '',
    status: formData.get('leadStatus') || BOARD_COLUMNS[0].label,
    mediaFiles,
  };
}

function handleFormSubmit(event) {
  event.preventDefault();
  const payload = gatherFormData();
  if (!payload.clientName || !payload.clientPhone) {
    alert('Пожалуйста, заполните обязательные поля: ФИО и телефон.');
    return;
  }
  if (payload.vip && !payload.vipCardLast4) {
    alert('Укажите последние 4 цифры VIP-карты.');
    return;
  }
  ensureStatusPresence(payload.status);

  if (state.editingOrderId) {
    const index = state.orders.findIndex((order) => order.id === state.editingOrderId);
    if (index !== -1) {
      state.orders[index] = {
        ...state.orders[index],
        ...payload,
        updatedAt: new Date().toISOString(),
      };
    }
  } else {
    state.orders.push({
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      archivedAt: null,
      deletedAt: null,
      completedAt: null,
      ...payload,
    });
  }

  persistUserState();
  renderBoard();
  renderCalendar();
  closeLeadModal(true);
}

function updateOrder(orderId, patch) {
  const index = state.orders.findIndex((order) => order.id === orderId);
  if (index === -1) return;
  state.orders[index] = {
    ...state.orders[index],
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  persistUserState();
  renderBoard();
  renderCalendar();
}

function duplicateOrder(orderId) {
  const order = state.orders.find((item) => item.id === orderId);
  if (!order) return;
  const clone = {
    ...cloneDeep(order),
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    archivedAt: null,
    deletedAt: null,
    completedAt: null,
    status: BOARD_COLUMNS[0].label,
  };
  state.orders.push(clone);
  persistUserState();
  renderBoard();
  renderCalendar();
}

function deleteOrder(orderId) {
  if (!window.confirm('Переместить заявку в удаленные?')) return;
  updateOrder(orderId, { deletedAt: new Date().toISOString() });
}

function removeOrderPermanently(orderId) {
  state.orders = state.orders.filter((order) => order.id !== orderId);
  persistUserState();
  renderBoard();
  renderCalendar();
}

function exportOrder(orderId) {
  const order = state.orders.find((item) => item.id === orderId);
  if (!order) return;
  const rows = [
    ['Поле', 'Значение'],
    ['ID заявки', order.id],
    ['Статус', order.status || '—'],
    ['VIP', order.vip ? 'Да' : 'Нет'],
    ['Последние цифры карты', order.vipCardLast4 || '—'],
    ['ФИО клиента', order.clientName],
    ['Email', order.clientEmail || '—'],
    ['Телефон', order.clientPhone || '—'],
    ['Предпочитаемый мессенджер', order.preferredMessenger || '—'],
    [
      'Дополнительные контакты',
      order.additionalContacts?.length
        ? order.additionalContacts
            .map(
              (contact, index) =>
                `${index + 1}. ${contact.name || 'Без имени'} (${contact.relation || 'роль не указана'}) — ${
                  contact.phone || '—'
                }`
            )
            .join(' | ')
        : 'Нет',
    ],
    ['Тип объекта', order.objectType || '—'],
    ['Площадь (м²)', order.objectArea || '—'],
    ['Модель кондиционера', order.acModel || '—'],
    ['Мощность', order.acPower || '—'],
    ['Тип кондиционера', order.acType || '—'],
    ['Стоимость оборудования', order.equipmentCost || '—'],
    ['Стоимость монтажа', order.installationCost || '—'],
    ['Способ оплаты', order.paymentMethods?.join(', ') || '—'],
    ['Адрес доставки и монтажа', order.deliveryAddress || '—'],
    ['Подъезд / домофон', order.entranceInfo || '—'],
    ['Этаж', order.floor || '—'],
    ['Есть ли лифт', order.hasElevator || '—'],
    ['Контакт на месте', order.onsiteContact || '—'],
    ['Телефон на месте', order.onsitePhone || '—'],
    [
      'Дата доставки и монтажа',
      formatDate(order.deliveryAndInstallation, { dateStyle: 'medium', timeStyle: 'short' }),
    ],
    ['Источник обращения', order.leadSource || '—'],
    ['№ договора / КП / акт / счет', order.documentsNumber || '—'],
    [
      'Напоминания о сервисе',
      order.serviceReminders?.length
        ? order.serviceReminders.map((month) => `${month} мес`).join(', ')
        : 'Не назначены',
    ],
    ['Комментарий', order.comment || '—'],
    [
      'Файлы клиента',
      order.mediaFiles?.length
        ? order.mediaFiles.map((file) => `${file.name} (${formatFileSize(file.size)})`).join(' | ')
        : 'Нет',
    ],
    ['Создано', formatDate(order.createdAt, { dateStyle: 'medium', timeStyle: 'short' })],
    ['Обновлено', formatDate(order.updatedAt, { dateStyle: 'medium', timeStyle: 'short' })],
  ];

  const csvContent =
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((value) => {
            const stringValue = String(value ?? '').replace(/\r?\n|\r/g, ' ');
            if (/[",;]/u.test(stringValue)) {
              return `"${stringValue.replace(/"/g, '""')}"`;
            }
            return stringValue;
          })
          .join(';')
      )
      .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeName = (order.clientName || 'zayavka').replace(/[^a-zа-я0-9_-]+/gi, '_');
  link.download = `${safeName}_${order.id}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
function toggleVipCardField(isChecked, keepValue = false) {
  if (isChecked) {
    selectors.vipCardField.hidden = false;
    selectors.vipCardInput.disabled = false;
    selectors.vipCardInput.focus();
  } else {
    selectors.vipCardField.hidden = true;
    selectors.vipCardInput.disabled = true;
    if (!keepValue) {
      selectors.vipCardInput.value = '';
    }
  }
}

function handleSearchInput(value) {
  state.searchQuery = value;
  renderBoard();
}

function setupBoardDragTargets() {
  BOARD_COLUMNS.forEach((column) => {
    const list = selectors.board.querySelector(`[data-stage-list="${column.key}"]`);
    if (!list) return;
    list.addEventListener('dragover', (event) => handleContainerDragOver(event, column.key));
    list.addEventListener('dragleave', (event) => {
      event.currentTarget.classList.remove('orders-drop-target');
    });
    list.addEventListener('drop', (event) => handleContainerDrop(event, column.key));
  });
}

function setupSidebar() {
  selectors.sidebarPinSwitch?.addEventListener('change', (event) => {
    toggleSidebarPinned(event.target.checked);
  });
  selectors.sidebarThemeSwitch?.addEventListener('change', (event) =>
    applyTheme(event.target.checked ? 'light' : 'dark')
  );
  selectors.sidebarCompactToggle?.addEventListener('click', toggleCompactView);
  selectors.sidebarNewTask?.addEventListener('click', () => openLeadModal(null, { stageKey: 'new' }));
  selectors.attentionButton?.addEventListener('click', () => {
    const now = Date.now();
    const urgent = state.orders.filter((order) => {
      if (!order.deliveryAndInstallation) return false;
      if (order.archivedAt || order.deletedAt) return false;
      if (getFolderKey(order)) return false;
      const time = new Date(order.deliveryAndInstallation).getTime();
      const diffHours = (time - now) / (1000 * 60 * 60);
      return diffHours > 0 && diffHours <= 24;
    });
    if (urgent.length) {
      openFolder('date', {
        title: 'Заявки, требующие внимания',
        subtitle: `${urgent.length} ${pluralize(urgent.length, ['заявка', 'заявки', 'заявок'])}`,
        orders: urgent,
        allowNew: false,
      });
    }
  });
}

function setupFolders() {
  selectors.completedToggle.addEventListener('click', () => openFolder('completed'));
  selectors.refusedToggle.addEventListener('click', () => openFolder('refused'));
  selectors.archiveToggle.addEventListener('click', () => openFolder('archive'));
  selectors.deletedToggle.addEventListener('click', () => openFolder('deleted'));
  selectors.folderModalClose.addEventListener('click', closeFolderModal);
}

function setupCalendar() {
  selectors.calendarPrev.addEventListener('click', () => {
    state.calendarDate.setMonth(state.calendarDate.getMonth() - 1);
    renderCalendar();
  });
  selectors.calendarNext.addEventListener('click', () => {
    state.calendarDate.setMonth(state.calendarDate.getMonth() + 1);
    renderCalendar();
  });
}

function setupLeadForm() {
  selectors.leadForm.addEventListener('submit', handleFormSubmit);
  selectors.modalCloseButton.addEventListener('click', () => closeLeadModal(false));
  selectors.cancelButton.addEventListener('click', () => closeLeadModal(false));
  selectors.leadModal.addEventListener('click', (event) => {
    if (event.target === selectors.leadModal) {
      closeLeadModal(false);
    }
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeLeadModal(false);
      closeFolderModal();
      selectors.accountMenu.hidden = true;
    }
  });
  selectors.addAdditionalContact.addEventListener('click', addAdditionalContact);
  selectors.vipToggle.addEventListener('change', (event) => toggleVipCardField(event.target.checked));
}

function setupAccountMenu() {
  selectors.accountMenuButton.addEventListener('click', (event) => {
    event.stopPropagation();
    selectors.accountMenu.hidden = !selectors.accountMenu.hidden;
  });
  selectors.logoutButton.addEventListener('click', () => {
    saveSession(null);
    exitApp();
  });
}

function renderSettingsStatuses() {
  selectors.settingsStatuses.innerHTML = '';
  state.settings.statuses.forEach((status) => {
    const chip = document.createElement('div');
    chip.className = 'settings-statuses__chip';
    chip.textContent = status;
    if (!DEFAULT_STATUSES.includes(status) && !BOARD_COLUMNS.some((column) => column.label === status)) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        state.settings.statuses = state.settings.statuses.filter((item) => item !== status);
        renderSettingsStatuses();
      });
      chip.appendChild(remove);
    }
    selectors.settingsStatuses.appendChild(chip);
  });
}

function setupSettingsModal() {
  selectors.settingsButton.addEventListener('click', () => {
    settingsSnapshot = {
      statuses: [...state.settings.statuses],
      theme: state.settings.theme,
    };
    selectors.settingsThemeSwitch.checked = state.settings.theme === 'light';
    renderSettingsStatuses();
    if (typeof selectors.settingsModal.showModal === 'function') {
      selectors.settingsModal.showModal();
    } else {
      selectors.settingsModal.setAttribute('open', '');
    }
  });

  selectors.settingsCloseButton.addEventListener('click', () => closeSettingsModal(false));
  selectors.settingsCancelButton.addEventListener('click', () => closeSettingsModal(true));

  selectors.addStatusButton.addEventListener('click', () => {
    const value = selectors.newStatusInput.value.trim();
    if (!value) return;
    ensureStatusPresence(value);
    renderSettingsStatuses();
    selectors.newStatusInput.value = '';
  });

  selectors.settingsForm.addEventListener('submit', (event) => {
    event.preventDefault();
    state.settings.theme = selectors.settingsThemeSwitch.checked ? 'light' : 'dark';
    applyTheme(state.settings.theme);
    updateLeadStatusOptions();
    persistUserState();
    closeSettingsModal(false);
  });
}

function closeSettingsModal(reset) {
  if (reset) {
    if (settingsSnapshot) {
      state.settings.statuses = [...settingsSnapshot.statuses];
      state.settings.theme = settingsSnapshot.theme;
    }
    selectors.settingsThemeSwitch.checked = state.settings.theme === 'light';
    renderSettingsStatuses();
  }
  if (typeof selectors.settingsModal.close === 'function') {
    selectors.settingsModal.close();
  } else {
    selectors.settingsModal.removeAttribute('open');
  }
  settingsSnapshot = null;
}

function setupGlobalSearch() {
  selectors.globalSearch?.addEventListener('input', (event) => handleSearchInput(event.target.value));
}

function setupHomeLink() {
  if (!selectors.homeLink) return;
  selectors.homeLink.addEventListener('click', (event) => {
    event.preventDefault();
    state.searchQuery = '';
    if (selectors.globalSearch) {
      selectors.globalSearch.value = '';
    }
    renderBoard();
    selectors.crmContent?.scrollTo({ top: 0, behavior: 'smooth' });
    history.replaceState(null, '', 'index.html');
  });
}

function init() {
  ensureDefaultUser();
  setupBoardDragTargets();
  setupSidebar();
  setupFolders();
  setupCalendar();
  setupLeadForm();
  setupAccountMenu();
  setupSettingsModal();
  setupGlobalSearch();
  setupHomeLink();

  const email = loadSession();
  if (!email) {
    window.location.replace('login.html');
    return;
  }
  const user = loadUsers().find((entry) => entry.email.toLowerCase() === email.toLowerCase());
  if (!user) {
    saveSession(null);
    window.location.replace('login.html');
    return;
  }
  enterApp(user);
}

init();