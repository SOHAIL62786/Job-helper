var DEFAULTS = {
  profile: { firstName: '', lastName: '', email: '', phone: '', city: 'Hyderabad', linkedin: '', currentTitle: '', currentCompany: '', totalExperience: '', noticePeriod: '', currentSalary: '', expectedSalary: '' },
  answers: '',
  filters: { enabled: false, include: '', exclude: '', companies: '', locations: '', maxYears: '' },
  templates: {
    connect: 'Hi {firstName}, I work in finance in Hyderabad and am moving into MIS / data analyst roles. I would be glad to connect.',
    message: 'Hi {firstName},\n\nI am exploring MIS / data analyst openings at {company}. Could you point me to the right person or role?\n\nThank you,\n{myName}'
  },
  settings: { dryRun: true, capApply: 20, capConnect: 10, capMessage: 10 }
};
async function getAll() {
  const s = await chrome.storage.local.get(null);
  const out = { tracker: s.tracker || [], answers: s.answers ?? '', resume: s.resume || null };
  for (const k of ['profile', 'filters', 'templates', 'settings']) out[k] = { ...DEFAULTS[k], ...(s[k] || {}) };
  return out;
}
function today() { return new Date().toLocaleDateString('en-CA'); }
