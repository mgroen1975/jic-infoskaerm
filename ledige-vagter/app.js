/* Display-only browser code. Do not put credentials here. */
const SOURCE = ""; // HTTPS address of a protected server feed, after deployment and validation.
const TZ = "Europe/Copenhagen";
const $=id=>document.getElementById(id);
const fmtDate=new Intl.DateTimeFormat("da-DK",{weekday:"long",day:"numeric",month:"long",timeZone:TZ});
const fmtDay=new Intl.DateTimeFormat("da-DK",{weekday:"long",timeZone:TZ});
const fmtShort=new Intl.DateTimeFormat("da-DK",{day:"numeric",month:"short",timeZone:TZ});
const fmtTime=new Intl.DateTimeFormat("da-DK",{hour:"2-digit",minute:"2-digit",hour12:false,timeZone:TZ});
const isoDay=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:TZ});
const getDay=date=>isoDay.format(date);
const days=()=>{const today=getDay(new Date());return Array.from({length:7},(_,i)=>{const [y,m,d]=today.split("-").map(Number);return new Date(Date.UTC(y,m-1,d+i,12))})};
function time(){const now=new Date();$("clock").textContent=fmtTime.format(now);$("today").textContent=fmtDate.format(now)}
function status(text,type=""){$("statusText").textContent=text;$("status").className="status "+type}
function build(){
 const root=$("week");root.replaceChildren();
 for(const [i,d] of days().entries()){
  const column=document.createElement("article");column.className="day"+(i===0?" today":"");column.dataset.day=getDay(d);
  const head=document.createElement("div");head.className="dayhead";
  const name=document.createElement("div");name.className="dayname";name.textContent=i===0?"I dag · "+fmtDay.format(d):fmtDay.format(d);
  const date=document.createElement("div");date.className="daydate";date.textContent=fmtShort.format(d);
  head.append(name,date);const items=document.createElement("div");items.className="items";
  column.append(head,items);root.append(column);
 }
 const range=days();$("period").textContent=fmtShort.format(range[0])+" – "+fmtShort.format(range[6])+" · 7 dage frem";
}
function message(text){$("notice").hidden=false;$("notice").textContent=text}
function render(data){
 const shifts=data.shifts.filter(s=>s && ["open","filled"].includes(s.status)&&typeof s.start==="string"&&typeof s.end==="string"&&Number.isFinite(Date.parse(s.start))&&Number.isFinite(Date.parse(s.end)));
 build();
 let open=0,filled=0;
 for(const s of shifts.sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))){
   const day=getDay(new Date(s.start));const holder=[...document.querySelectorAll(".day")].find(el=>el.dataset.day===day);
   if(!holder)continue;
   const box=document.createElement("div");box.className="item "+(s.status==="open"?"open":"filled");
   const hours=document.createElement("div");hours.className="hours";hours.textContent=fmtTime.format(new Date(s.start))+"–"+fmtTime.format(new Date(s.end));
   const role=document.createElement("div");role.className="role";role.textContent=String(s.role||"Vagt").slice(0,80);
   const dep=document.createElement("div");dep.className="department";dep.textContent=String(s.department||"JIC").slice(0,60);
   const badge=document.createElement("span");badge.className="state";badge.textContent=s.status==="open"?"LEDIG":"BESAT";
   box.append(hours,role,dep,badge);holder.querySelector(".items").append(box);
   if(s.status==="open")open++;else filled++;
 }
 for(const day of document.querySelectorAll(".day"))if(!day.querySelector(".item")){const p=document.createElement("div");p.className="no-shifts";p.textContent="Ingen vagter";day.querySelector(".items").append(p)}
 $("openCount").textContent=String(open);$("filledCount").textContent=String(filled);
 $("notice").hidden=true;$("updated").textContent="Opdateret "+fmtTime.format(new Date(data.updatedAt||Date.now()));
 status("Planday opdateret","live");
}
async function load(){
 if(!SOURCE){status("Afventer sikker dataforbindelse");return}
 try{
 const c=new AbortController(),timeout=setTimeout(()=>c.abort(),15000);
 let response;try{response=await fetch(SOURCE,{cache:"no-store",signal:c.signal})}finally{clearTimeout(timeout)}
 if(!response.ok)throw Error("HTTP "+response.status);
 const data=await response.json();if(!Array.isArray(data.shifts))throw Error("Unexpected data");
 render(data);
 }catch(e){status("Data kunne ikke opdateres","error");message("Der kunne ikke hentes nye data fra Planday. Tidligere viste vagter er ikke nødvendigvis aktuelle.")}
}
build();time();setInterval(time,20000);load();setInterval(()=>{if(getDay(new Date())!==document.querySelector(".day")?.dataset.day)build();load()},300000);