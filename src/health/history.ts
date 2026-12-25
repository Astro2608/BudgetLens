import type { Report } from './engine';

const storageKey = 'budgetlens_health_v1';
const tabKey = 'budgetlens_health_tab_v1';
const resetKey = 'budgetlens_health_reset';

// Only completed summaries go into this tab. Keep working in memory if storage is full.
function readTab(): Report[] {
  try {
    const data = JSON.parse(sessionStorage.getItem(tabKey) ?? '[]');
    return Array.isArray(data) ? data.filter(isReport) : [];
  } catch { return []; }
}
export function isReport(r:Report): boolean {
  return !!r?.accounts?.[0]?.id && Array.isArray(r.accounts) && r.accounts.every(a=>!!a?.id)
    && Array.isArray(r.history) && r.history.length>0 && r.history.every(m=>!!m?.date)
    && !!r.average && Array.isArray(r.axes) && r.axes.length===6 && Array.isArray(r.categories)
    && /^[A-Z]{2}$/.test(r.profile?.country) && ['sg','world'].includes(r.prices?.source)
    && Array.isArray(r.prices.comparisons) && Number.isFinite(Date.parse(r.created));
}
let current = readTab();
const listeners = new Set<()=>void>();
let revision = 0;
export const reportRevision = ()=>revision;
function notifyListeners() {
  revision++;
  listeners.forEach(notify=>notify());
}
export function subscribeReports(onChange:()=>void) {
  listeners.add(onChange);
  return ()=>{listeners.delete(onChange);};
}
export function tabReport(id:string) {
  return current.find(r=>r.accounts[0].id===id);
}
function updateTab(next:Report[]) {
  current = next;
  try {
    if (next.length) sessionStorage.setItem(tabKey,JSON.stringify(next));
    else sessionStorage.removeItem(tabKey);
  } catch {
    // Do not bring an older report back on refresh after a failed replacement.
    try { sessionStorage.removeItem(tabKey); } catch { /* Storage blocked */ }
  }
  notifyListeners();
}
export function rememberReport(report:Report) {
  updateTab([report,...current.filter(r=>r.accounts[0].id!==report.accounts[0].id)]);
}
export function forgetReport(report:Report) {
  updateTab(current.filter(r=>r.created!==report.created || r.accounts[0].id!==report.accounts[0].id));
}
function forgetAccount(id:string) {
  updateTab(current.filter(r=>!r.accounts.some(a=>a.id===id)));
}
// A reset in another open dashboard also invalidates combined reports in this tab.
if (typeof window !== 'undefined') window.addEventListener('storage',event=>{
  if (event.key===resetKey && event.newValue) forgetAccount(event.newValue);
  if (event.key===null) updateTab([]);
  if (event.key===storageKey) {
    try {
      const prior:Report[] = JSON.parse(event.oldValue ?? '[]');
      const kept = savedReports();
      for (const r of prior.filter(isReport)) {
        if (!kept.some(s=>s.created===r.created && s.accounts[0].id===r.accounts[0].id)) forgetReport(r);
      }
    } catch { /* Ignore damaged history in a different tab. */ }
    notifyListeners();
  }
});
export function savedReports(): Report[] {
  const data = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
  if (!Array.isArray(data)) throw Error('Invalid report history');
  return data;
}
export function storeReports(reports: Report[]) {
  if (!reports.length) localStorage.removeItem(storageKey);
  else localStorage.setItem(storageKey, JSON.stringify(reports));
  notifyListeners();
}
export function clearAccountReports(id: string) {
  const reports = savedReports();
  const keep = reports.filter(report => !report.accounts.some(a => a.id === id));
  if (reports.length !== keep.length) storeReports(keep);
  forgetAccount(id);
  try {
    localStorage.setItem(resetKey,id);
    localStorage.removeItem(resetKey);
  } catch { /* Other tabs may not receive the reset when storage is full. */ }
}
