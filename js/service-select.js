const serviceSelect = document.getElementById('servicio');
const serviceLabel = document.getElementById('servicio-label');
const picker = document.createElement('div');
picker.className = 'service-picker';
const trigger = document.createElement('button');
trigger.type = 'button';
trigger.id = 'service-trigger';
trigger.className = 'service-trigger';
trigger.setAttribute('aria-expanded', 'false');
trigger.setAttribute('aria-controls', 'service-options');
trigger.setAttribute('aria-labelledby', 'servicio-label service-value');
const value = document.createElement('span');
value.id = 'service-value';
trigger.append(value);
const menu = document.createElement('ul');
menu.id = 'service-options';
menu.className = 'service-options';
menu.hidden = true;

const choices = [...serviceSelect.options].filter(option => option.value && !option.disabled).map(option => {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = option.textContent;
  button.addEventListener('click', () => {
    serviceSelect.value = option.value;
    serviceSelect.dispatchEvent(new Event('change', { bubbles: true }));
    closePicker(true);
  });
  item.append(button);
  menu.append(item);
  return { value: option.value, button };
});

function syncPicker() {
  value.textContent = serviceSelect.selectedOptions[0]?.textContent ?? 'Selecciona un servicio…';
  trigger.toggleAttribute('data-placeholder', !serviceSelect.value);
  for (const choice of choices) {
    choice.button.setAttribute('aria-current', String(choice.value === serviceSelect.value));
  }
}

function closePicker(restoreFocus = false) {
  menu.hidden = true;
  trigger.setAttribute('aria-expanded', 'false');
  if (restoreFocus) trigger.focus();
}

trigger.addEventListener('click', () => {
  if (!menu.hidden) {
    closePicker();
    return;
  }
  syncPicker();
  menu.hidden = false;
  trigger.setAttribute('aria-expanded', 'true');
  const current = choices.find(choice => choice.value === serviceSelect.value);
  (current ?? choices[0])?.button.focus({ preventScroll: true });
});
picker.addEventListener('keydown', event => {
  if (menu.hidden) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closePicker(true);
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const index = choices.findIndex(choice => choice.button === document.activeElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = index < 0 ? 0 : (index + step + choices.length) % choices.length;
    choices[next]?.button.focus();
  }
});
picker.addEventListener('focusout', event => {
  if (event.relatedTarget && !picker.contains(event.relatedTarget)) closePicker();
});
document.addEventListener('pointerdown', event => {
  if (!picker.contains(event.target)) closePicker();
});
serviceSelect.addEventListener('change', syncPicker);
serviceSelect.addEventListener('invalid', event => {
  event.preventDefault();
  trigger.scrollIntoView({ block: 'nearest' });
  if (menu.hidden) trigger.click();
});
serviceSelect.form.addEventListener('reset', () => {
  closePicker();
  queueMicrotask(syncPicker);
});
picker.append(trigger, menu);
serviceSelect.after(picker);
serviceSelect.hidden = true;
serviceLabel.htmlFor = trigger.id;
syncPicker();
