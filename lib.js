// Form filling shared by LinkedIn and company career portals.
(() => {
  if (window.JA) return;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const norm = s => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();

  // querySelectorAll that also looks inside open shadow roots.
  function deep(sel, root = document) {
    const out = [...root.querySelectorAll(sel)];
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) out.push(...deep(sel, el.shadowRoot));
    return out;
  }
  const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

  async function waitFor(fn, ms = 8000) {
    const end = Date.now() + ms;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(250);
    }
  }

  const textOf = el => norm(el.getAttribute('aria-label') || el.textContent);
  const button = (re, root = document) =>
    deep('button, a[role="button"], a[aria-label], div[role="button"]', root)
      .find(b => visible(b) && !b.disabled && (re.test(textOf(b)) || re.test(norm(b.textContent))));

  function labelOf(el) {
    const rn = el.getRootNode();
    const byId = (el.getAttribute('aria-labelledby') || '').split(' ').map(i => i && rn.getElementById?.(i)?.textContent).filter(Boolean).join(' ');
    const own = el.labels?.[0]?.textContent || el.getAttribute('aria-label') || byId || el.placeholder || el.name || el.id;
    return norm(own);
  }
  function groupLabel(el) {
    const fs = el.closest('fieldset, [role="radiogroup"], [role="group"]');
    return norm(fs?.querySelector('legend')?.textContent || fs?.getAttribute('aria-label') || el.name);
  }

  const RULES = [
    ['firstName', /first ?name|given name/],
    ['lastName', /last ?name|surname|family name/],
    ['fullName', /^(full |your )?name\b/],
    ['email', /e-?mail/],
    ['phoneCode', /country code/],
    ['phone', /phone|mobile/],
    ['linkedin', /linkedin/],
    ['city', /^(current )?(city|location)\b/],
    ['currentTitle', /current (job )?(title|designation|role)/],
    ['currentCompany', /current (company|employer|organi[sz]ation)/],
    ['noticePeriod', /notice period/],
    ['expectedSalary', /expected (ctc|salary|compensation)/],
    ['currentSalary', /current (ctc|salary|compensation)/],
    // Total experience only: skill-specific questions need their own saved answer.
    ['totalExperience', /^(how many )?(total )?(years of )?(work |professional )?experience( do you have)?\W*(\(.*\))?\W*(required)?$/]
  ];

  // Returns the saved answer for a question, or null. Never guesses.
  function answerFor(label, data) {
    const custom = (data.answers || '').split('\n').map(l => {
      const i = l.lastIndexOf('=');
      return i < 1 ? null : [norm(l.slice(0, i)), l.slice(i + 1).trim()];
    }).filter(x => x && x[0] && x[1] && label.includes(x[0])).sort((a, b) => b[0].length - a[0].length);
    if (custom.length) return custom[0][1];
    const p = { ...data.profile, fullName: [data.profile.firstName, data.profile.lastName].filter(Boolean).join(' ') };
    const rule = RULES.find(([, re]) => re.test(label));
    return rule ? (p[rule[0]] || null) : null;
  }

  function setValue(el, value) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : el.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value);
    for (const t of ['input', 'change', 'blur']) el.dispatchEvent(new Event(t, { bubbles: true, composed: true }));
  }
  const matchOption = (list, want, get) => {
    const w = norm(want);
    return list.find(o => norm(get(o)) === w) || list.find(o => new RegExp('^' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(norm(get(o))));
  };

  function attachResume(input, resume) {
    const bytes = Uint8Array.from(atob(resume.data.split(',')[1]), c => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], resume.name, { type: resume.type }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }

  const isRequired = (el, label) => el.required || el.getAttribute('aria-required') === 'true' || /\*|required/.test(label);

  // Fills empty fields. Returns the required questions it could not answer.
  async function fill(root, data) {
    const missing = [];
    const radios = new Map();
    let filled = 0;
    for (const el of deep('input, textarea, select', root)) {
      const type = (el.type || '').toLowerCase();
      if (['hidden', 'submit', 'button', 'password', 'search', 'image', 'reset'].includes(type) || el.disabled || el.readOnly) continue;
      if (type === 'file') {
        const l = labelOf(el) + ' ' + norm(el.parentElement?.textContent);
        if (/resume|résumé|\bcv\b/.test(l) && data.resume && !el.files.length) { attachResume(el, data.resume); filled++; }
        continue;
      }
      if (type === 'radio') {
        const key = el.name || groupLabel(el);
        if (!radios.has(key)) radios.set(key, []);
        radios.get(key).push(el);
        continue;
      }
      if (!visible(el)) continue;
      const label = labelOf(el);
      const answer = answerFor(label, data);
      if (type === 'checkbox') {
        // Only tick boxes you have explicitly answered "yes" to.
        if (!el.checked && answer && /^yes$/i.test(answer)) { el.click(); filled++; }
        else if (!el.checked && isRequired(el, label)) missing.push(label);
        continue;
      }
      if (el.tagName === 'SELECT') {
        const chosen = norm(el.options[el.selectedIndex]?.text);
        if (el.value && !/^(select|choose|--|$)/.test(chosen)) continue;
        const opt = answer && matchOption([...el.options], answer, o => o.text);
        if (opt) { setValue(el, opt.value); filled++; }
        else if (isRequired(el, label)) missing.push(label);
        continue;
      }
      if (el.value) continue;
      if (answer) {
        setValue(el, answer);
        filled++;
        if (el.getAttribute('role') === 'combobox') {
          const opt = await waitFor(() => deep('[role="option"]').find(visible), 3000);
          opt?.click();
        }
      } else if (isRequired(el, label)) missing.push(label);
    }
    for (const group of radios.values()) {
      if (group.some(r => r.checked)) continue;
      const question = groupLabel(group[0]);
      const answer = answerFor(question, data);
      const pick = answer && matchOption(group, answer, r => r.labels?.[0]?.textContent || r.value);
      if (pick) { (pick.labels?.[0] || pick).click(); filled++; }
      else if (group.some(r => isRequired(r, question))) missing.push(question);
    }
    return { filled, missing };
  }

  window.JA = { sleep, norm, deep, visible, waitFor, button, textOf, fill, setValue, answerFor };
})();
