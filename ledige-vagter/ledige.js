/* Read-only internal vacancy display. No credentials in browser. */
const SOURCE="https://api.jic.dk/jic-planday-vagtoversigt-v2.php";
const TZ="Europe/Copenhagen";
const $=id=>document.getElementById(id);
const fmtDay=new Intl.DateTimeFormat("da-DK",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"});
const fmtShort=new Intl.DateTimeFormat("da-DK",{day:"numeric",month:"short",timeZone:"UTC"});
const fmtLocal=new Intl.DateTimeFormat("da-DK",{weekday:"long",day:"numeric",month:"long",timeZone:TZ});
const fmtTime=new Intl.DateTimeFormat("da-DK",{hour:"2-digit",minute:"2-digit",hour12:false,timeZone:TZ});
const fmtShift=new Intl.DateTimeFormat("da-DK",{hour:"2-digit",minute:"2-digit",hour12:false,timeZone:"UTC"});
const fmtIso=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:TZ});
const dayKey=date=>fmtIso.format(date);
const dateUTC=str=>new Date(str+"T12:00:00Z");
function currentDays(){
 const [y,m,d]=dayKey(new Date()).split("-").map(Number);
 return Array.from({length:7},(_,i)=>new Date(Date.UTC(y,m-1,d+i,12)).toISOString().slice(0,10));
}
function clock(){const n=new Date();$("clock").textContent=fmtTime.format(n);$("today").textContent=fmtLocal.format(n)}
function status(text,type=""){$("statusText").textContent=text;$("status").className="status "+type}
function setNotice(text){$("notice").textContent=text;$("notice").hidden=false}
function clearNotice(){$("notice").hidden=true;$("notice").textContent=""}
function render(data){
 const days=currentDays();
 const start=days[0],end=days[days.length-1];
 $("period").textContent=fmtShort.format(dateUTC(start))+" – "+fmtShort.format(dateUTC(end))+" · 7 dage frem";
 const items=(Array.isArray(data.shifts)?data.shifts:[]).filter(s=>
   s && s.status==="open" && typeof s.start==="string" && typeof s.end==="string" &&
   Number.isFinite(Date.parse(s.start)) && Number.isFinite(Date.parse(s.end)) &&
   days.includes(s.start.slice(0,10))
 ).sort((a,b)=>a.start.localeCompare(b.start));
 $("openCount").textContent=items.length;
 const root=$("vacancies");root.replaceChildren();
 if(!items.length){
   const empty=document.createElement("div");empty.className="vacancy-empty";
   const check=document.createElement("div");check.className="empty-check";check.textContent="✓";
   const heading=document.createElement("h2");heading.textContent="Ingen ledige vagter";
   const detail=document.createElement("p");detail.textContent="Alle vagter er dækket i de kommende syv dage.";
   empty.append(check,heading,detail);root.append(empty);
 }else{
   const grouped=new Map();
   for(const shift of items){const day=shift.start.slice(0,10);if(!grouped.has(day))grouped.set(day,[]);grouped.get(day).push(shift)}
   for(const [day,shifts] of grouped){
     const column=document.createElement("article");column.className="vacancy-day";
     const head=document.createElement("h2");head.className="vacancy-dayhead";head.textContent=fmtDay.format(dateUTC(day));
     column.append(head);
     for(const shift of shifts){
       const box=document.createElement("div");box.className="vacancy-card";
       const cat=document.createElement("div");cat.className="vacancy-category";cat.textContent=String(shift.category||shift.role||"Vagt").slice(0,60);
       const hours=document.createElement("div");hours.className="vacancy-hours";
       hours.textContent=fmtShift.format(new Date(shift.start))+"–"+fmtShift.format(new Date(shift.end));
       const label=document.createElement("div");label.className="vacancy-label";label.textContent="LEDIG VAGT";
       box.append(cat,hours,label);
       if(shift.role && shift.category && shift.role.toLocaleLowerCase("da-DK")!==shift.category.toLocaleLowerCase("da-DK")){
          const role=document.createElement("div");role.className="vacancy-role";role.textContent=String(shift.role).slice(0,75);box.append(role);
       }
       column.append(box);
     }
     root.append(column);
   }
 }
 clearNotice();$("updated").textContent="Opdateret "+fmtTime.format(new Date(data.updatedAt||Date.now()));
 status("Planday opdateret","live");
}
async function load(){
 try{
  const c=new AbortController();const timeout=setTimeout(()=>c.abort(),20000);
  let response;try{response=await fetch(SOURCE,{cache:"no-store",signal:c.signal})}finally{clearTimeout(timeout)}
  if(!response.ok)throw new Error("HTTP "+response.status);
  const data=await response.json();if(!Array.isArray(data.shifts))throw new Error("Mangler vagter");
  render(data);
 }catch(e){status("Data kunne ikke opdateres","error");setNotice("Forbindelsen til Planday kunne ikke opdateres. Viste vagter kan være forældede.")}
}
clock();setInterval(clock,20000);load();
setInterval(load,5*60*1000);
// Reload HTML and assets, including new GitHub changes, for unattended display.
setTimeout(()=>{const url=new URL(location.href);url.searchParams.set("_refresh",Date.now().toString());location.replace(url.toString())},10*60*1000);
