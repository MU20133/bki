import type { ThemeColors } from './types'
let curveCounter = 0;

function cleanTxt(s: string): string {
  return String(s || '').replace(/[\u0600-\u06FF\uF000-\uF8FF\uFFFD\u25A0-\u25FF]/g, '').replace(/â€¦|\.\.\.+/g, '').replace(/\s+/g, ' ').trim();
}
function esc(s: string): string {
  return cleanTxt(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function renderMechanismFlowSvg(steps: Array<string>, theme: ThemeColors): string {
  const p = theme?.primary || '#D97706';
  const items = (steps && steps.length ? steps : ['Target Receptor Binding', 'Intracellular Signaling', 'Physiological Response', 'Clinical Outcome']).map(cleanTxt).filter(Boolean).slice(0, 4);
  const cards = items.map((st, i) => `<div style="flex:1;background:#FFF;border:1.5px solid #CBD5E1;border-top:3.5px solid ${p};border-radius:6px;padding:6px;text-align:center;"><div style="font-size:9px;font-weight:800;color:${p};">STEP 0${i + 1}</div><div style="font-size:10.5px;font-weight:700;color:#1E293B;margin-top:3px;line-height:1.3;">${esc(st.slice(0, 65))}</div></div>${i < items.length - 1 ? `<div style="display:flex;align-items:center;font-weight:900;color:${p};font-size:14px;">&rarr;</div>` : ''}`).join('');
  return `<div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:8px;margin:4px 0;"><div style="font-size:9.5px;font-weight:800;color:#334155;letter-spacing:0.08em;margin-bottom:6px;">FLOWCHART &middot; MECHANISM &amp; SEQUENTIAL PATHWAY</div><div style="display:flex;gap:6px;align-items:stretch;">${cards}</div></div>`;
}

export function renderMindMapSvg(centerTopic: string, branches: Array<string>, theme: ThemeColors): string {
  const p = theme?.primary || '#1D4ED8';
  const s2 = theme?.secondary2 || '#0F766E';
  const items = (branches && branches.length ? branches : ['Mechanism', 'Indications', 'Precautions', 'Monitoring']).map(cleanTxt).filter(Boolean).slice(0, 4);
  const cards = items.map((b, i) => `<div style="background:#FFF;border:1px solid #CBD5E1;border-left:4px solid ${i % 2 === 0 ? p : s2};border-radius:6px;padding:6px 8px;"><div style="font-size:9px;font-weight:800;color:${i % 2 === 0 ? p : s2};">KEY PILLAR 0${i + 1}</div><div style="font-size:10.5px;font-weight:600;color:#1E293B;margin-top:2px;line-height:1.3;">${esc(b.slice(0, 75))}</div></div>`).join('');
  return `<div style="background:#F8FAFC;border:1.5px solid ${p};border-radius:8px;padding:8px;margin:4px 0;"><div style="font-size:10px;font-weight:800;color:${p};margin-bottom:6px;">INFOGRAPHIC &middot; CLINICAL OVERVIEW: ${esc(cleanTxt(Array.isArray(centerTopic) ? centerTopic[0] : centerTopic).toUpperCase().slice(0, 55))}</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">${cards}</div></div>`;
}

export function renderOverviewMapSvg(title: string, nodes: Array<string>, theme: ThemeColors): string {
  if (curveCounter >= 3) return renderMindMapSvg(title, nodes, theme);
  curveCounter++;
  const p = theme?.primary || '#D97706';
  const pts = (nodes && nodes.length ? nodes : ['Baseline', 'Onset', 'Peak Efficacy', 'Maintenance']).map(cleanTxt).filter(Boolean).slice(0, 4);
  return `<svg xmlns="http://w3.org" viewBox="0 0 900 155" style="width:100%;height:auto;background:#FFF;border-radius:8px;border:1.5px solid ${p};margin:4px 0;"><rect width="900" height="24" fill="${p}"/><text x="14" y="16" font-family="Arial,sans-serif" font-size="10.5" font-weight="bold" fill="#FFF">ILLUSTRATIVE CURVE (${curveCounter}/3) &middot; ${esc(cleanTxt(Array.isArray(title) ? title[0] : title).toUpperCase().slice(0, 60))}</text><line x1="65" y1="36" x2="65" y2="128" stroke="#64748B" stroke-width="1.5"/><line x1="65" y1="128" x2="865" y2="128" stroke="#64748B" stroke-width="1.5"/><path d="M 80 120 C 260 115, 420 45, 845 42" fill="none" stroke="${p}" stroke-width="3.5"/><text x="465" y="146" text-anchor="middle" font-family="Arial,sans-serif" font-size="9.5" font-weight="bold" fill="#475569">${esc(pts.join('  ->  ').slice(0, 95))}</text></svg>`;
}

