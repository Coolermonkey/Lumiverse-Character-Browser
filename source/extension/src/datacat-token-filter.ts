import {defaultDatacatTokens, validDatacatTokens, validTokenCount, type DatacatTokens} from '../shared/datacat-tokens';

export function createDatacatTokenFilter(toolbar: HTMLElement, editing: () => boolean, refresh: () => void, save: (value: DatacatTokens) => void) {
  const doc = toolbar.ownerDocument;
  const group = doc.createElement('div');
  group.className = 'datacat-token-filter';
  const toggle = doc.createElement('label');
  const enabled = doc.createElement('input');
  enabled.type = 'checkbox';
  toggle.append(enabled, 'Hide low-token cards');
  const label = doc.createElement('label');
  const minimum = doc.createElement('input');
  minimum.type = 'number';
  minimum.min = '1';
  minimum.max = String(Number.MAX_SAFE_INTEGER);
  minimum.step = '1';
  minimum.required = true;
  minimum.inputMode = 'numeric';
  label.append('Min. tokens', minimum);
  group.append(toggle, label);
  toolbar.append(group);

  let current = defaultDatacatTokens;
  const floor = () => current.enabled ? current.minimum : 0;
  function reset() {
    enabled.checked = current.enabled;
    minimum.value = String(current.minimum);
    minimum.disabled = !current.enabled;
  }
  function apply() {
    const typed = minimum.valueAsNumber;
    const next = {enabled: enabled.checked, minimum: !enabled.checked && !(validTokenCount(typed) && typed > 0) ? current.minimum : typed};
    if (!validDatacatTokens(next) || next.enabled === current.enabled && next.minimum === current.minimum) return false;
    const previous = floor();
    current = next;
    reset();
    save(next);
    return previous !== floor();
  }
  function changed() {
    minimum.disabled = !enabled.checked;
    if (!editing() && minimum.reportValidity() && apply()) refresh();
  }
  enabled.onchange = minimum.onchange = changed;
  reset();
  return {floor, reset, apply, valid: () => minimum.disabled || minimum.reportValidity(), load(value: unknown) {
    const previous = floor();
    current = validDatacatTokens(value) ? value : defaultDatacatTokens;
    if (!editing()) reset();
    return previous !== floor();
  }};
}
