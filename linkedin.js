(() => {
  const { sleep, norm, deep, visible, waitFor, button, fill, setValue } = window.JA;
  let running = false, stop = false;
  const send = msg => chrome.runtime.sendMessage(msg);
  const status = text => chrome.storage.local.set({ status: text });

  const blocked = () =>
    /\/checkpoint\/|\/authwall/.test(location.pathname) ||
    deep('iframe[src*="captcha"], iframe[title*="security" i]').some(visible) ||
    deep('[role="dialog"], [role="alert"]').some(d => visible(d) && /weekly invitation limit|unusual activity|you.ve reached|security verification|easy apply limit/i.test(d.textContent));

  // ---------- Job filtering ----------
  const cards = () => {
    let list = deep('li[data-occludable-job-id], div[data-job-id], .job-card-container');
    if (!list.length) list = deep('a[href*="/jobs/view/"]').map(a => a.closest('li') || a);
    return [...new Set(list)].filter(c => !list.some(o => o !== c && o.contains(c)));
  };
  const terms = s => (s || '').split(',').map(norm).filter(Boolean);
  function rejects(card, f) {
    const t = norm(card.innerText);
    const inc = terms(f.include), exc = terms(f.exclude), co = terms(f.companies), loc = terms(f.locations);
    return !!t && ((inc.length && !inc.some(x => t.includes(x))) || exc.some(x => t.includes(x)) ||
      co.some(x => t.includes(x)) || (loc.length && !loc.some(x => t.includes(x))));
  }
  async function applyFilters() {
    const { filters } = await getAll();
    for (const c of cards()) {
      const hide = filters.enabled && rejects(c, filters);
      c.style.opacity = hide ? '0.25' : '';
      c.dataset.jaSkip = hide ? '1' : '';
    }
  }
  let timer;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(applyFilters, 500); })
    .observe(document.body, { childList: true, subtree: true });
  chrome.storage.onChanged.addListener(ch => ch.filters && applyFilters());
  applyFilters();

  // ---------- Easy Apply ----------
  const dialog = () => deep('[role="dialog"]').find(d => visible(d) && /apply|application/i.test(d.textContent));

  async function closeDialog() {
    const d = dialog();
    if (!d) return;
    button(/^(dismiss|close)/, d)?.click();
    const discard = await waitFor(() => button(/^discard/), 2000);
    discard?.click();
    await sleep(500);
  }

  function minYears() {
    const desc = deep('#job-details, .jobs-description, [class*="jobs-description"]')[0];
    const m = [...(desc?.innerText || '').matchAll(/(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d{1,2})?\s*\+?\s*(?:years|yrs)[^.\n]{0,40}experience/gi)];
    return m.length ? Math.min(...m.map(x => +x[1])) : null;
  }

  async function applyOne(data) {
    // Not the "Easy Apply" search filter pill, and not a job card link.
    const open = deep('button, a[aria-label]').find(b => visible(b) && !b.disabled &&
      /^easy apply\b/.test(JA.textOf(b)) && !/filter/.test(JA.textOf(b)) && !b.closest('[class*="search-reusables"], [class*="filter"]') &&
      !b.hasAttribute('aria-pressed') && !b.hasAttribute('aria-checked'));
    if (!open) return { result: 'skipped', why: 'no Easy Apply' };
    const years = minYears();
    if (data.filters.maxYears !== '' && years !== null && years > +data.filters.maxYears)
      return { result: 'skipped', why: `asks ${years} years` };
    open.click();
    if (!await waitFor(dialog)) return { result: 'skipped', why: 'application window did not open' };
    for (let step = 0; step < 15; step++) {
      if (stop) return { result: 'stopped' };
      if (blocked()) return { result: 'blocked' };
      await sleep(800);
      const d = dialog();
      if (!d) return { result: 'skipped', why: 'window closed' };
      const { missing } = await fill(d, data);
      if (missing.length) return { result: 'skipped', why: 'unanswered: ' + missing.join('; ') };
      const submit = button(/^submit application/, d);
      if (submit) {
        const follow = deep('input[type="checkbox"]', d).find(c => /follow/i.test(c.labels?.[0]?.textContent || ''));
        if (follow?.checked) follow.labels[0].click();
        if (data.settings.dryRun) return { result: 'dry', keepOpen: true };
        submit.click();
        const ok = await waitFor(() => deep('[role="dialog"], .artdeco-modal, [role="alert"]').find(x => /application (was )?(sent|submitted)/i.test(x.textContent)), 10000);
        return ok ? { result: 'applied' } : { result: 'unconfirmed', why: 'no confirmation seen' };
      }
      const next = button(/^(continue to next step|next|review)\b|^review your application/, d);
      if (!next) return { result: 'skipped', why: 'no Next button' };
      const before = d.innerHTML.length + d.innerText;
      next.click();
      await sleep(1000);
      const after = dialog();
      if (after && after.innerHTML.length + after.innerText === before) return { result: 'skipped', why: 'form would not advance' };
    }
    return { result: 'skipped', why: 'too many steps' };
  }

  function jobInfo(card) {
    const lines = card.innerText.split('\n').map(s => s.trim()).filter(Boolean)
      .filter((l, i, a) => i === 0 || !l.startsWith(a[0]));
    const href = card.querySelector('a[href*="/jobs/view/"]')?.href || location.href;
    const id = card.dataset.occludableJobId || card.dataset.jobId || href.match(/view\/(\d+)/)?.[1];
    return { title: lines[0] || 'Job', company: lines[1] || '', url: id ? `https://www.linkedin.com/jobs/view/${id}/` : href };
  }

  async function autoApply() {
    if (running) return;
    running = true; stop = false;
    const log = [];
    try {
      await applyFilters();
      for (const card of cards()) {
        const data = await getAll();
        if (stop) break;
        if (blocked()) { log.push('Stopped: LinkedIn showed a check or limit warning.'); break; }
        if (!card.isConnected) continue;
        const { left } = await send({ type: 'quota', kind: 'apply' });
        if (left <= 0) { log.push('Daily application limit reached.'); break; }
        card.scrollIntoView({ block: 'center' });
        // LinkedIn draws a card's text only once it is on screen, so check it after scrolling.
        const text = await waitFor(() => norm(card.innerText), 3000);
        if (!text) { log.push('skipped: a job card did not load'); continue; }
        if (/\bapplied\b/.test(text) || (data.filters.enabled && rejects(card, data.filters))) continue;
        const job = jobInfo(card);
        if (data.tracker.some(t => t.url === job.url && t.status !== 'Saved')) continue;
        (card.querySelector('a[href*="/jobs/view/"]') || card).click();
        await sleep(2000);
        const r = await applyOne(data);
        log.push(`${r.result}: ${job.title} – ${job.company}${r.why ? ' (' + r.why + ')' : ''}`);
        await status(log.join('\n'));
        if (r.result === 'applied' || r.result === 'unconfirmed') {
          await send({ type: 'count', kind: 'apply' });
          await send({ type: 'track', job: { ...job, status: r.result === 'applied' ? 'Applied' : 'Check manually' } });
        }
        if (r.keepOpen) { log.push('Dry run: review the open form. Nothing was submitted.'); break; }
        await closeDialog();
        if (r.result === 'blocked') { log.push('Stopped: LinkedIn showed a check or limit warning.'); break; }
      }
      log.push('Run finished.');
    } catch (e) {
      log.push('Error: ' + e.message);
    } finally {
      running = false;
      await status(log.join('\n'));
    }
  }

  // ---------- Connect and message ----------
  const render = (tpl, v) => tpl.replace(/\{(firstName|company|myName)\}/g, (_, k) => v[k] || '');

  async function outreach(task) {
    const data = await getAll();
    const main = await waitFor(() => document.querySelector('main h1, main h2'), 15000);
    if (blocked()) return { result: 'blocked' };
    if (!main) return { result: 'skipped', why: 'profile did not load' };
    await sleep(1500);
    const name = main.textContent.trim();
    if (!task.company && task.template.includes('{company}')) return { result: 'skipped', why: 'template needs a company' };
    const text = render(task.template, { firstName: name.split(' ')[0], company: task.company, myName: data.profile.firstName });
    const top = main.closest('section') || document.querySelector('main');

    if (task.kind === 'connect') {
      if (text.length > 300) return { result: 'skipped', why: 'note is over 300 characters' };
      const invite = () => button(new RegExp(`invite ${name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.* to connect`)) || button(/^connect$/, top);
      let c = invite();
      if (!c) { button(/^more( actions)?$/, top)?.click(); await sleep(800); c = invite(); }
      if (!c) return { result: 'skipped', why: 'no Connect button' };
      c.click();
      const add = await waitFor(() => button(/^add a note/));
      if (!add) return { result: 'skipped', why: 'no "Add a note" option' };
      add.click();
      const box = await waitFor(() => deep('textarea[name="message"], #custom-message').find(visible));
      if (!box) return { result: 'skipped', why: 'note box not found' };
      setValue(box, text);
      await sleep(500);
      if (data.settings.dryRun) return { result: 'dry' };
      const sendBtn = button(/^send( invitation| now)?$/);
      if (!sendBtn) return { result: 'skipped', why: 'Send button not found' };
      sendBtn.click();
      await sleep(2000);
      if (blocked()) return { result: 'blocked' };
      return box.isConnected && visible(box) ? { result: 'unconfirmed', why: 'window stayed open' } : { result: 'sent' };
    }

    const boxes = () => deep('.msg-form__contenteditable, div[role="textbox"][contenteditable="true"]').filter(visible);
    if (boxes().length) return { result: 'skipped', why: 'close open chat windows first' };
    const m = button(/^message\b/, top);
    if (!m) return { result: 'skipped', why: 'no Message button (not connected?)' };
    m.click();
    const box = await waitFor(() => boxes()[0]);
    if (!box) return { result: 'skipped', why: 'message box not found' };
    const form = box.closest('form') || box.getRootNode();
    const bubble = box.closest('.msg-overlay-conversation-bubble, [role="dialog"]');
    if (bubble && !norm(bubble.innerText).includes(norm(name))) return { result: 'skipped', why: 'chat does not match this profile' };
    if (box.innerText.trim()) return { result: 'skipped', why: 'a draft already exists' };
    box.focus();
    document.execCommand('insertText', false, text);
    await sleep(800);
    if (data.settings.dryRun) return { result: 'dry' };
    const sendBtn = deep('button[type="submit"], .msg-form__send-button', form).find(b => visible(b) && !b.disabled);
    if (!sendBtn) return { result: 'skipped', why: 'Send button not found' };
    sendBtn.click();
    await sleep(2000);
    return box.innerText.trim() ? { result: 'unconfirmed', why: 'text still in box' } : { result: 'sent' };
  }

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg.type === 'autoApply') { autoApply(); reply({ ok: true }); }
    if (msg.type === 'stop') { stop = true; reply({ ok: true }); }
  });

  // A tab opened by the outreach queue asks for its task on load.
  send({ type: 'whatTask' }).then(async task => {
    if (!task) return;
    let r;
    try { r = await outreach(task); } catch (e) { r = { result: 'skipped', why: e.message }; }
    send({ type: 'taskDone', id: task.id, ...r });
  });
})();
