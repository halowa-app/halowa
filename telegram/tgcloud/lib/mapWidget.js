import { db } from 'sdk';
import { eq, or } from 'sdk/db';
import { contacts, nativeProfiles } from '../schema.js';
import { nativeStore } from './nativeStore.js';

export const demoWidgetPoints = {
  p: [['Vous', 48.8566, 2.3522], ['Léa', 48.8625, 2.3379], ['Camille', 48.8489, 2.3761]],
};

export async function visibleWidgetPoints(viewerId) {
  const rows = await db.select().from(contacts).where(or(
    eq(contacts.requesterId, viewerId), eq(contacts.inviteeId, viewerId),
  )).all();
  const approvedIds = rows.filter(row => row.approved).map(row => row.requesterId === viewerId ? row.inviteeId : row.requesterId);
  const ids = [viewerId, ...approvedIds].slice(0, 6);
  const points = await Promise.all(ids.map(async id => {
    const position = await nativeStore.visibleTo(id, viewerId);
    if (!position) return null;
    const profile = await db.select().from(nativeProfiles).where(eq(nativeProfiles.userId, id)).get();
    return [(id === viewerId ? 'Vous' : profile?.name || 'Contact').slice(0, 14),
      Number(position.latitude.toFixed(5)), Number(position.longitude.toFixed(5))];
  }));
  return { p: points.filter(Boolean) };
}

export function mapWidgetHtml(demo) {
  const mode = demo ? 'demo' : 'real';
  const initial = demo ? JSON.stringify(demoWidgetPoints) : '{"p":[]}';
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
body{margin:0;padding:0;background:#f8fbf5;color:#2d4d3b;font-family:ui-rounded,system-ui,sans-serif}.head{display:flex;justify-content:space-between;align-items:center;padding:11px 13px 8px;font-size:13px;font-weight:700}.tag{font-size:9px;color:#52785c;background:#e6f4df;border-radius:20px;padding:5px 7px}.map{height:150px;position:relative;overflow:hidden;background:#e9f2d9}.map svg{width:100%;height:100%;display:block}.pin{position:absolute;width:27px;height:27px;margin:-13px 0 0 -13px;display:grid;place-items:center;border:3px solid white;border-radius:50%;background:#dfd7f0;color:#6e5890;font-size:12px;font-weight:700;box-shadow:0 3px 8px #31563b55}.pin:first-child{background:#d6e5f7;color:#416ea3}.foot{padding:9px 13px 11px;font-size:10px;color:#688473}.names{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hint{margin-top:3px;color:#96aa9a}
</style></head><body><div class="head"><span>✳ Halo · votre cercle</span><span class="tag">${demo ? 'DÉMO' : 'CARTE'}</span></div><div class="map"><svg viewBox="0 0 300 150" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><path fill="#d5ecce" d="M0 0h102l-21 56 33 46-22 48H0zM218 0h82v150h-46l-31-45 19-44z"/><path fill="#92d6ef" d="M0 121Q77 109 118 130T300 118v32H0z"/><path d="M-15 33Q91 37 150 56T318 40M-9 80Q100 74 153 94T308 84M51-9Q92 61 80 159M155-8Q137 55 189 158M261-8Q236 57 241 157" fill="none" stroke="#c9d5c9" stroke-width="8"/><path d="M-15 33Q91 37 150 56T318 40M-9 80Q100 74 153 94T308 84M51-9Q92 61 80 159M155-8Q137 55 189 158M261-8Q236 57 241 157" fill="none" stroke="#fffdf8" stroke-width="5"/></svg><div id="pins"></div></div><div class="foot"><div id="names" class="names">Chargement des positions…</div><div class="hint">Aperçu · ouvrez Halo pour la carte détaillée</div></div><script>
const W=window.TelegramWidget,mode='${mode}',initial=${initial};
function render(data){const list=Array.isArray(data?.p)?data.p:[],box=document.getElementById('pins');box.replaceChildren();if(!list.length){document.getElementById('names').textContent='Aucune position partagée';return}const xs=list.map(p=>p[2]),ys=list.map(p=>p[1]),midX=(Math.min(...xs)+Math.max(...xs))/2,midY=(Math.min(...ys)+Math.max(...ys))/2,spanX=Math.max(.025,Math.max(...xs)-Math.min(...xs))*1.4,spanY=Math.max(.018,Math.max(...ys)-Math.min(...ys))*1.4;for(const p of list){const dot=document.createElement('span');dot.className='pin';dot.textContent=String(p[0]||'?').slice(0,1).toUpperCase();dot.style.left=Math.max(7,Math.min(93,50+(p[2]-midX)/spanX*86))+'%';dot.style.top=Math.max(10,Math.min(90,50-(p[1]-midY)/spanY*80))+'%';box.append(dot)}document.getElementById('names').textContent=list.map(p=>p[0]).join(' · ')}
render(initial);
if(W){if(mode==='real'){let busy=false;async function refresh(){if(busy||!W.isActive)return;busy=true;try{const answer=await W.request('real');if(answer.result)render(JSON.parse(answer.result))}catch(e){}busy=false}refresh();setInterval(refresh,15000);W.onEvent('activated',refresh);W.onEvent('deactivated',()=>render({p:[]}))}W.ready()}
</script></body></html>`;
}
