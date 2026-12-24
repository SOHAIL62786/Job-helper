// LinkedIn side: walk the job cards and open each company-site application in a new tab.
(() => {
  const { sleep, waitFor, visible } = window.JA;
  let running = false, stop = false;
  const status = text => chrome.storage.local.set({ status: text });

  const cardEls = () => [...document.querySelectorAll('[role="button"][componentkey^="job-card-component-ref-"]')];
  const idOf = card => card.getAttribute('componentkey').match(/(\d+)$/)?.[1];

  // The right-hand pane, but only once it shows this job and no other.
  function paneFor(id) {
    const pane = document.querySelector('[data-sdui-screen$="JobDetails"]');
    if (!pane) return null;
    const ids = [...pane.querySelectorAll('[componentkey^="JobDetails"]')]
      .map(e => e.getAttribute('componentkey').match(/_(\d{6,})$/)?.[1]).filter(Boolean);
    return ids.length && ids.every(x => x === id) ? pane : null;
  }

  // What kind of Apply control the pane has.
  function applyControl(id) {
    const pane = paneFor(id);
    if (!pane) return null;
    const link = pane.querySelector('a[aria-label="Apply on company website"]');
    if (link) return { link };
    const easy = [...pane.querySelectorAll('button, a')].find(b => visible(b) &&
      /^easy apply\b/i.test((b.getAttribute('aria-label') || b.textContent).trim()));
    return easy ? { easy: true } : null;
  }

  // LinkedIn wraps outside links in /safety/go/?url=...; open the real address.
  function realUrl(href) {
    const u = new URL(href, location.href);
    return u.pathname.startsWith('/safety/go') ? u.searchParams.get('url') : u.href;
  }

  async function collect(pages) {
    if (running) return;
    running = true; stop = false;
    const log = [];
    const say = line => { log.push(line); return status(log.join('\n')); };
    try {
      if (!cardEls().length) return await say('No job cards found. Open a LinkedIn job search results page and reload it.');
      for (let page = 1; page <= pages && !stop; page++) {
        const ids = cardEls().map(idOf);
        await say(`Page ${page}: ${ids.length} jobs.`);
        for (const id of ids) {
          if (stop) break;
          const card = cardEls().find(c => idOf(c) === id);
          if (!card) continue;
          // Title comes from the card's Dismiss button; the company is the second paragraph.
          const parts = [...card.querySelectorAll('p')].map(p => p.textContent.trim());
          const dismiss = card.querySelector('[aria-label^="Dismiss "]')?.getAttribute('aria-label');
          const title = dismiss?.replace(/^Dismiss | job$/g, '') || parts[0] || 'Job';
          const company = parts[1] || '';
          const lines = card.innerText.split('\n').map(s => s.trim());
          const label = `${title} – ${company}`;
          if (lines.some(l => /^easy apply$/i.test(l))) { await say('Easy Apply, left: ' + label); continue; }
          if (lines.some(l => /^applied\b/i.test(l))) { await say('Already applied: ' + label); continue; }
          card.scrollIntoView({ block: 'center' });
          card.click();
          const found = await waitFor(() => applyControl(id), 10000);
          if (!found) { await say('No apply link found: ' + label); continue; }
          if (found.easy) { await say('Easy Apply, left: ' + label); continue; }
          const url = realUrl(found.link.href);
          if (!/^https?:/.test(url || '')) { await say('Unreadable link: ' + label); continue; }
          const res = await chrome.runtime.sendMessage({ type: 'jc:open', job: { id, title, company, url } });
          await say((res?.duplicate ? 'Already in the list: ' : 'Opened: ') + label);
          await sleep(1500 + Math.random() * 1500);
        }
        if (stop || page === pages) break;
        const next = document.querySelector('[data-testid="pagination-controls-next-button-visible"]');
        if (!next) break;
        const first = ids[0];
        next.click();
        if (!await waitFor(() => cardEls().length && idOf(cardEls()[0]) !== first, 15000)) break;
        await sleep(2000);
      }
      await say(stop ? 'Stopped.' : 'Finished opening tabs.');
    } catch (e) {
      await say('Error: ' + e.message);
    } finally {
      running = false;
    }
  }

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg.type === 'jc:collect') { collect(msg.pages); reply({ ok: true }); }
    if (msg.type === 'stop') stop = true;
  });
})();
