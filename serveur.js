const express=require('express');const path=require('path');const app=express();app.use(express.json({limit:'2mb'}));
// === Flags ===
const DEMO_MODE=true; // forcé pour ce build
const COMMERCIAL_ENABLED=false;
const DEMO_LOCKED=true;
const EXPORTS_ENABLED=false;
const IMPORT_ENABLED=true;
const MAX_UNITS=2;
const MAX_AGENTS_PER_UNIT=20;
const ADMIN_TOKEN=process.env.ADMIN_TOKEN||'demo_secret';

// === Data (mémoire) ===
let units=[{id:1,name:'Unité 1'},{id:2,name:'Unité 2'}]; let nextUnitId=3;
let agents=[]; let nextAgentId=1;
for(let i=1;i<=12;i++){agents.push({id:nextAgentId++,unite:1,prenom:'Agent',nom:String(i),live_chat=i%3===0,eviter:[],actif:true,capaciteMax:4});}
for(let i=1;i<=10;i++){agents.push({id:nextAgentId++,unite:2,prenom:'Col',nom:String(i),live_chat=i%2===0,eviter:[],actif:true,capaciteMax:4});}
const TEL=['T1','T2','T3','T4','T5'];
const EVT_COLORS={conge:'#3b82f6',formation:'#22c55e',reunion:'#f472b6',maladie:'#f59e0b',absence:'#f59e0b'};
let besoinsParMois={}; let events=[]; let nextEventId=1; let wishes={}; let requests=[]; let nextReqId=1; let alertes=[];

// === Utils ===
function moisCourant(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;}
function moisRange(m){const [Y,M]=m.split('-').map(Number);const first=new Date(Y,M-1,1), last=new Date(Y,M,0);return {first,last};}
function dISO(d){return d.toISOString().slice(0,10);} function inSpan(dateISO,s,e){return dateISO>=s && dateISO<=e;}
function initMois(m){besoinsParMois[m]=besoinsParMois[m]||{};units.forEach(u=>{if(!besoinsParMois[m][u.id]){besoinsParMois[m][u.id]={};TEL.forEach(t=>besoinsParMois[m][u.id][t]={tel:6,chat:2});}});}
function unitAgents(uId){return agents.filter(a=>a.unite===uId && a.actif);}
function unavailable(agentId,unite,dayISO,slot){return events.some(e=>e.unite===unite && e.agentId===agentId && e.statut==='validé' && inSpan(dayISO,e.start,e.end) && (e.slots?.length? e.slots.includes(slot):true));}

// === Config ===
app.get('/api/config',(req,res)=>{res.json({DEMO_MODE,COMMERCIAL_ENABLED,DEMO_LOCKED,EXPORTS_ENABLED,IMPORTS_ENABLED:IMPORT_ENABLED,MAX_UNITS,MAX_AGENTS_PER_UNIT});});

// === Units ===
app.get('/api/units',(req,res)=>res.json({units}));
app.post('/api/units/create',(req,res)=>{if(DEMO_LOCKED && units.length>=MAX_UNITS) return res.status(403).json({ok:false,msg:'Limite unités (démo).'});
  const name=(req.body.name||('Unité '+nextUnitId)).trim();const u={id:nextUnitId++,name};units.push(u);res.json({ok:true,unit:u});});
app.post('/api/units/rename',(req,res)=>{const u=units.find(x=>x.id===parseInt(req.body.id)); if(!u) return res.status(404).json({ok:false}); u.name=(req.body.name||u.name).trim(); res.json({ok:true});});
app.post('/api/units/delete',(req,res)=>{if(DEMO_LOCKED) return res.status(403).json({ok:false,msg:'Suppression désactivée en démo.'}); const id=parseInt(req.body.id); units=units.filter(u=>u.id!==id); agents=agents.filter(a=>a.unite!==id); res.json({ok:true});});

// === Agents ===
app.get('/api/agents',(req,res)=>res.json({agents}));
app.post('/api/agents/add',(req,res)=>{const u=parseInt(req.body.unite);const count=agents.filter(a=>a.unite===u).length;
  if(DEMO_LOCKED && count>=MAX_AGENTS_PER_UNIT) return res.status(403).json({ok:false,msg:'Limite d’agents atteinte (démo).'});
  const {prenom,nom,live_chat,capaciteMax}=req.body; const a={id:nextAgentId++,unite:u,prenom:prenom||'Agent',nom:nom||String(nextAgentId),live_chat:!!live_chat,eviter:[],actif:true,capaciteMax:parseInt(capaciteMax)||4}; agents.push(a);res.json({ok:true,agent:a});});
app.post('/api/agents/update',(req,res)=>{(req.body.agents||[]).forEach(up=>{const a=agents.find(x=>x.id===up.id); if(a){ if(typeof up.prenom==='string')a.prenom=up.prenom; if(typeof up.nom==='string')a.nom=up.nom; if(typeof up.live_chat==='boolean')a.live_chat=up.live_chat; if(Array.isArray(up.eviter))a.eviter=up.eviter; if(typeof up.actif==='boolean')a.actif=up.actif; if(typeof up.capaciteMax==='number')a.capaciteMax=up.capaciteMax; if(typeof up.unite==='number')a.unite=up.unite;}}); res.json({ok:true});});

// === Wishes ===
app.get('/api/wishes/:agentId',(req,res)=>{const id=parseInt(req.params.agentId);res.json({agentId:id,data:wishes[id]||{prefer:[],avoid:[]}})});
app.post('/api/wishes/:agentId',(req,res)=>{const id=parseInt(req.params.agentId);const {prefer,avoid}=req.body;wishes[id]={prefer:Array.isArray(prefer)?prefer:[],avoid:Array.isArray(avoid)?avoid:[]};res.json({ok:true});});

// === Needs ===
app.get('/api/besoins',(req,res)=>{const m=req.query.mois||moisCourant();const u=parseInt(req.query.unite||units[0]?.id||1);initMois(m);res.json({mois:m,unite:u,besoins:besoinsParMois[m][u]});});
app.post('/api/besoins',(req,res)=>{const {mois,unite,code,tel,chat}=req.body;initMois(mois); if(!besoinsParMois[mois][unite]||!besoinsParMois[mois][unite][code]) return res.status(400).json({ok:false}); if(typeof tel==='number')besoinsParMois[mois][unite][code].tel=tel; if(typeof chat==='number')besoinsParMois[mois][unite][code].chat=chat; res.json({ok:true});});
app.post('/api/besoins/dupliquer',(req,res)=>{const {source,cible,unite}=req.body;initMois(source);initMois(cible); if(unite){besoinsParMois[cible][unite]=JSON.parse(JSON.stringify(besoinsParMois[source][unite]));}else{Object.keys(besoinsParMois[source]).forEach(u=>{besoinsParMois[cible][u]=JSON.parse(JSON.stringify(besoinsParMois[source][u]));});} res.json({ok:true});});

// === Events ===
app.get('/api/events',(req,res)=>{const m=req.query.mois;let list=events; if(m){const {first,last}=moisRange(m);const f=dISO(first), l=dISO(last);list=events.filter(e=>!(e.end< f || e.start> l));} res.json({events:list});});
app.post('/api/events/create',(req,res)=>{const {agentId,unite,type,start,end,slots,statut}=req.body;const id=nextEventId++;const e={id,agentId:parseInt(agentId),unite:parseInt(unite),type,start,end,slots:(slots||[]),statut:statut||'proposé',color:EVT_COLORS[type]||'#94a3b8'};events.push(e);
  if(e.statut==='validé' && (e.type==='maladie'||e.type==='absence')) triggerBackfillForEvent(e); res.json({ok:true,event:e});});
app.post('/api/events/status',(req,res)=>{const {id,statut}=req.body;const e=events.find(x=>x.id===id); if(!e) return res.status(404).json({ok:false}); e.statut=statut; if(statut==='validé'&&(e.type==='maladie'||e.type==='absence')) triggerBackfillForEvent(e); res.json({ok:true});});

// === Compute / Calendar / Alerts ===
function computeUnitDay(m,uId,dayISO){initMois(m); const agentsU=unitAgents(uId); const slots={};
  TEL.forEach(t=>{const need=besoinsParMois[m][uId][t];const telOK=agentsU.filter(a=>!a.eviter.includes(t) && !unavailable(a.id,uId,dayISO,t));const chatOK=telOK.filter(a=>a.live_chat);
    slots[t]={need_tel:need.tel,has_tel:Math.min(telOK.length,need.tel),need_chat:need.chat,has_chat:Math.min(chatOK.length,need.chat)};}); return {date:dayISO,slots};}
function computeUnitMonth(m,uId){const {first,last}=moisRange(m);const days=[];for(let d=new Date(first); d<=last; d.setDate(d.getDate()+1)){days.push(computeUnitDay(m,uId,dISO(d)));}return days;}
function refreshAlertsForUnit(m,uId){alertes=alertes.filter(a=>!(a.mois===m && a.unite===uId)); const days=computeUnitMonth(m,uId); days.forEach(day=>{TEL.forEach(t=>{const s=day.slots[t];
  if(s.has_tel<s.need_tel) alertes.push({mois:m,unite:uId,type:'TEL',message:`${day.date} ${t} — besoin ${s.need_tel}, actuel ${s.has_tel}`,date:new Date().toISOString()});
  if(s.has_chat<s.need_chat) alertes.push({mois:m,unite:uId,type:'CHAT',message:`${day.date} ${t} — besoin ${s.need_chat}, actuel ${s.has_chat}`,date:new Date().toISOString()});});}); return days;}
app.post('/api/generer_unite',(req,res)=>{const {mois,unite}=req.body;const m=mois||moisCourant();refreshAlertsForUnit(m,parseInt(unite));res.json({ok:true});});
app.get('/api/calendar',(req,res)=>{const m=req.query.mois||moisCourant();const uId=parseInt(req.query.unite||units[0]?.id||1);initMois(m);const days=computeUnitMonth(m,uId);res.json({mois:m,unite:uId,days});});
app.get('/api/alertes',(req,res)=>{const m=req.query.mois||moisCourant();const u=req.query.unite?parseInt(req.query.unite):null;res.json({alertes:alertes.filter(a=>a.mois===m && (u? a.unite===u : true))});});

// === KPI ===
app.get('/api/kpi',(req,res)=>{
  const m=req.query.mois||moisCourant();initMois(m);
  function avg(days,slot,keyNeed,keyHas){let need=0,has=0;days.forEach(d=>{need+=d.slots[slot][keyNeed];has+=d.slots[slot][keyHas];});return need?has/need:1;}
  const perUnit={}; let replacements=0, swaps=0; requests.forEach(r=>{if(r.type==='replace'&&r.status==='validated')replacements++; if(r.type==='swap'&&r.status==='validated')swaps++;});
  units.forEach(u=>{const days=computeUnitMonth(m,u.id);const k={coverageTel:0,coverageChat:0,alerts:alertes.filter(a=>a.mois===m && a.unite===u.id).length,activeAgents:unitAgents(u.id).length};
    let tel=0,chat=0;TEL.forEach(s=>{tel+=avg(days,s,'need_tel','has_tel');chat+=avg(days,s,'need_chat','has_chat');});k.coverageTel=tel/TEL.length;k.coverageChat=chat/TEL.length;
    const slots={};TEL.forEach(s=>{slots[s]={tel:avg(days,s,'need_tel','has_tel'),chat:avg(days,s,'need_chat','has_chat')}}); perUnit[u.id]={name:u.name,k,slots};});
  const service={units:units.length,agents:agents.filter(a=>a.actif).length,alerts:alertes.filter(a=>a.mois===m).length,replacements,swaps,demo:DEMO_MODE};
  res.json({mois:m,service,perUnit});
});

// === Requests (change/swap/replace) ===
app.get('/api/requests',(req,res)=>res.json({requests}));
app.post('/api/requests/change',(req,res)=>{const {agentId,fromSlot,toSlot,dateISO}=req.body;const r={id:nextReqId++,type:'change',status:'pending_manager',agentId,fromSlot,toSlot,dateISO,history:[{t:new Date().toISOString(),a:'create'}]};requests.push(r);res.json({ok:true,request:r});});
app.post('/api/requests/swap',(req,res)=>{const {agentA,agentB,slot,dateISO}=req.body;const r={id:nextReqId++,type:'swap',status:'validated',agentA,agentB,slot,dateISO,history:[{t:new Date().toISOString(),a:'auto_swap'}]};requests.push(r);res.json({ok:true,request:r});});
app.post('/api/requests/replace/agent-response',(req,res)=>{const {requestId,accept}=req.body;const r=requests.find(x=>x.id===requestId); if(!r) return res.status(404).json({ok:false}); if(r.status!=='pending_agent') return res.status(400).json({ok:false}); r.status=accept?'pending_manager':'declined'; r.history.push({t:new Date().toISOString(),a:accept?'agent_accept':'agent_decline'}); res.json({ok:true});});
app.post('/api/requests/manager/validate',(req,res)=>{const {requestId,approve}=req.body;const r=requests.find(x=>x.id===requestId); if(!r) return res.status(404).json({ok:false}); if(!approve){r.status='rejected'; r.history.push({t:new Date().toISOString(),a:'manager_reject'}); return res.json({ok:true});}
  r.status='validated'; r.history.push({t:new Date().toISOString(),a:'manager_validate'}); res.json({ok:true});
});

// === Auto replacement ===
function findCandidates(unitePref,dateISO,slot,needChat){
  const inUnit=unitAgents(unitePref).filter(a=>!unavailable(a.id,unitePref,dateISO,slot)&&!a.eviter.includes(slot)&&(!needChat || a.live_chat));
  const others=units.filter(u=>u.id!==unitePref).flatMap(u=>unitAgents(u.id).map(a=>({...a,unite:u.id}))).filter(a=>!unavailable(a.id,a.unite,dateISO,slot)&&!a.eviter.includes(slot)&&(!needChat || a.live_chat));
  return [...inUnit,...others];
}
function triggerBackfillForEvent(e){
  const start=new Date(e.start), end=new Date(e.end);
  for(let d=new Date(start); d<=end; d.setDate(d.getDate()+1)){
    const dateISO=dISO(d); TEL.forEach(slot=>{
      if(e.slots?.length && !e.slots.includes(slot)) return;
      const cands=findCandidates(e.unite,dateISO,slot,false);
      if(cands.length){
        const chosen=cands[0];
        const rq={id:nextReqId++,type:'replace',status:'pending_agent',absentAgent:e.agentId,candidateId:chosen.id,unite:e.unite,dateISO,slot,history:[{t:new Date().toISOString(),a:'auto_backfill'}]};
        requests.push(rq);
        alertes.push({mois:dateISO.slice(0,7),unite:e.unite,type:'REMPLACEMENT',message:`${dateISO} ${slot} — Demande envoyée à ${chosen.prenom} ${chosen.nom}`,date:new Date().toISOString()});
      }else{
        alertes.push({mois:dateISO.slice(0,7),unite:e.unite,type:'BLOCAGE',message:`${dateISO} ${slot} — Aucun remplaçant`,date:new Date().toISOString()});
      }
    });
  }
}

// === Health ===
app.get('/ping',(req,res)=>res.json({ok:true,ts:new Date().toISOString(),demo:DEMO_MODE}));

// === Static ===
app.use('/',express.static(path.join(__dirname,'public')));
app.get('/',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
const PORT=process.env.PORT||4000;app.listen(PORT,()=>console.log('CallPlanner PRO v9.1 DEMO sur',PORT));
