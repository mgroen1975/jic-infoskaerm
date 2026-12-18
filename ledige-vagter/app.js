/* Display-only browser code. Do not put credentials here. */
const SOURCE = "https://api.jic.dk/jic-planday-vagtoversigt-v2.php"; // IP-restricted staff feed on Simply.com.
const TZ = "Europe/Copenhagen";
const $=id=>document.getElementById(id);
const fmtDate=new Intl.DateTimeFormat("da-DK",{weekday:"long",day:"numeric",month:"long",timeZone:TZ});
const fmtDay=new Intl.DateTimeFormat("da-DK",{weekday:"long",timeZone:TZ});
const fmtShort=new Intl.DateTimeFormat("da-DK",{day:"numeric",month:"short",timeZone:TZ});
// The existing PHP feed serializes Planday local clock times as +00:00.
 // Do not add Copenhagen's UTC offset a second time when rendering shift times.
 // The live clock still uses Europe/Copenhagen. Revisit when the backend emits offset-correct ISO values.
const fmtShiftTime=new Intl.DateTimeFormat("da-DK",{hour:"2-digit",minute:"2-digit",hour12:false,timeZone:"UTC"});
const fmtTime=new Intl.DateTimeFormat("da-DK",{hour:"2-digit",minute:"2-digit",hour12:false,timeZone:TZ});
const shiftDateKey=date=>new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"UTC"}).format(date);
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
const CATEGORIES=["Café","Halassistent","Kontor","Livredder","Rengøring","Øvrige","Fravær / Fri"];
function safeCategory(s){
 const exact=String(s.category||"").trim();
 if(/rengøring|rengoering|cleaning/i.test(String(s.role||"")+" "+String(s.group||"")))return "Rengøring";
 if(CATEGORIES.includes(exact))return exact;
 const text=String(s.group||"")+" "+String(s.role||"");
 if(/caf[eé]|café norma/i.test(text))return "Café";
 if(/livredder|livredning/i.test(text))return "Livredder";
 if(/halassistent|halmedarbejder|haldrift/i.test(text))return "Halassistent";
 if(/kontor|administration|bogholder/i.test(text))return "Kontor";
 if(/rengøring|rengoering|cleaning/i.test(text))return "Rengøring";
 return "Øvrige";
}
// Persist the latest successful roster between screen rotations and page reloads.
// Only use cache on the same calendar day; never display yesterday's week as current.
const CACHE_KEY="jic-7day-roster-v1";
const CACHE_MAX_AGE_MS=12*60*60*1000;
let lastGoodRoster=null,loading=false;
function cachedRoster(){
 try{
  const c=JSON.parse(localStorage.getItem(CACHE_KEY)||"null");
  if(!c||c.day!==getDay(new Date())||!Array.isArray(c.data?.shifts)||!Number.isFinite(c.savedAt)||Date.now()-c.savedAt>CACHE_MAX_AGE_MS)return null;
  return c.data;
 }catch(e){return null}
}
function saveRoster(data){
 lastGoodRoster=data;
 try{localStorage.setItem(CACHE_KEY,JSON.stringify({day:getDay(new Date()),savedAt:Date.now(),data}))}catch(e){}
}
function staleRosterNotice(){
 if(!lastGoodRoster)return;
 status("Planday midlertidigt utilgængelig · seneste vagtplan","error");
 $("notice").hidden=false;
 $("notice").textContent="Viser senest hentede vagtplan. Nye ændringer kan mangle, mens forbindelsen til Planday genoprettes.";
}

function render(data){
 const shifts=data.shifts.filter(s=>s && ["open","filled"].includes(s.status)&&typeof s.start==="string"&&typeof s.end==="string"&&Number.isFinite(Date.parse(s.start))&&Number.isFinite(Date.parse(s.end)));
 // Vacation / time off is entered as a placeholder shift in Planday.
 // A same-day, same-category leave entry replaces that placeholder, never duplicates it.
 const absences=(Array.isArray(data.absences)?data.absences:[]).filter(a=>
   a && a.status==="approved" && ["vacation","timeoff"].includes(a.type) &&
   String(a.employeeName||"").trim() && /^\d{4}-\d{2}-\d{2}$/.test(String(a.startDate||"").slice(0,10)) &&
   /^\d{4}-\d{2}-\d{2}$/.test(String(a.endDate||"").slice(0,10))
 );
 const samePerson=(a,b)=>String(a||"").trim().replace(/\s+/g," ").toLocaleLowerCase("da-DK")===String(b||"").trim().replace(/\s+/g," ").toLocaleLowerCase("da-DK");
 const leaveLabels={vacation:"FERIE",timeoff:"AFSPADSERING",holiday:"HELLIGDAGSFRI",sickness:"FRAVÆR"};
 const leavePriority={vacation:2,timeoff:2,holiday:3,sickness:4};
 const leaveKey=(day,name)=>day+"|"+String(name||"").trim().replace(/\s+/g," ").toLocaleLowerCase("da-DK");
 const leaveMap=new Map();
 // Shift types are authoritative when an employee's scheduled shift itself marks a day off.
 for(const s of shifts){
   if(s.status!=="filled"||!leaveLabels[s.leaveType]||!s.employeeName)continue;
   const day=shiftDateKey(new Date(s.start)),key=leaveKey(day,s.employeeName);
   const item={day,name:s.employeeName,type:s.leaveType,start:s.start,end:s.end};
   const existing=leaveMap.get(key);
   if(!existing||leavePriority[item.type]>leavePriority[existing.type])leaveMap.set(key,item);
 }
 // Also include approved vacation/flex records that are not registered using a shift type.
 for(const a of absences){
   const start=String(a.startDate).slice(0,10),end=String(a.endDate).slice(0,10);
   for(const columnDay of days()){
     const day=getDay(columnDay);
     if(day<start||day>end)continue;
     const key=leaveKey(day,a.employeeName),existing=leaveMap.get(key);
     if(existing)continue;
     const matching=shifts.find(s=>s.status==="filled"&&
       String(s.employeeName||"").trim().toLocaleLowerCase("da-DK")===String(a.employeeName||"").trim().toLocaleLowerCase("da-DK")&&
       shiftDateKey(new Date(s.start))===day);
     leaveMap.set(key,{day,name:a.employeeName,type:a.type,start:matching?.start||"",end:matching?.end||""});
   }
 }
 const leaveMatchesShift=(a,s)=>samePerson(a.employeeName,s.employeeName) &&
   shiftDateKey(new Date(s.start))>=String(a.startDate).slice(0,10) &&
   shiftDateKey(new Date(s.start))<=String(a.endDate).slice(0,10) &&
   (safeCategory(s)===a.category || !CATEGORIES.includes(a.category));
 build();
 let open=0,filled=0;
 const columns=[...document.querySelectorAll(".day")];
 for(const s of shifts.sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))){
   const day=shiftDateKey(new Date(s.start)), holder=columns.find(el=>el.dataset.day===day);
   if(!holder)continue;
   if(s.status==="filled" && leaveMap.has(leaveKey(day,s.employeeName)))continue;
   const category=safeCategory(s), isOpen=s.status==="open";
   let section=[...holder.querySelectorAll(".category-section")].find(x=>x.dataset.category===category);
   if(!section){
     section=document.createElement("section");section.className="category-section";section.dataset.category=category;
     const heading=document.createElement("h3");heading.className="category-heading";heading.textContent=category;
     const entries=document.createElement("div");entries.className="category-entries";section.append(heading,entries);
     const categoryOrder=CATEGORIES.indexOf(category);
     const next=[...holder.querySelectorAll(".category-section")].find(x=>CATEGORIES.indexOf(x.dataset.category)>categoryOrder);
     holder.querySelector(".items").insertBefore(section,next||null);
   }
   const box=document.createElement("div");box.className="item "+(isOpen?"open":"filled");
   const hours=document.createElement("div");hours.className="hours";hours.textContent=fmtShiftTime.format(new Date(s.start))+"–"+fmtShiftTime.format(new Date(s.end));
   const person=document.createElement("div");person.className="person";
   const name=String(s.employeeName||"").trim();
   person.textContent=isOpen?"LEDIG VAGT":name||"Besat · navn ikke tilgængeligt";
   const meta=document.createElement("div");meta.className="shift-meta";
   const ageFlag=category==="Café" && (s.over18===true || s.over18===false);
   if(ageFlag){const tag=document.createElement("span");tag.className="age-tag";tag.textContent=s.over18?"+18":"Under 18";meta.append(tag);}
   const roleText=String(s.role||"").trim();
   if(roleText && roleText.toLocaleLowerCase("da-DK")!==category.toLocaleLowerCase("da-DK") && !(category==="Café" && /caf[eé]/i.test(roleText))){
     const role=document.createElement("span");role.textContent=roleText.slice(0,60);meta.append(role);
   }
   box.append(hours,person);
   if(meta.childElementCount)box.append(meta);
   if(!isOpen && (s.punchIn||s.punchOut)){
     const punch=document.createElement("div");punch.className="punch";
     const hhmm=value=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(value||""))?String(value).slice(11,16):"";
     const entered=hhmm(s.punchIn),exited=hhmm(s.punchOut);
     if(entered||exited){punch.textContent="Stempelur: "+(entered||"—")+"–"+(exited||"—");box.append(punch)}
   }
   if(isOpen){const badge=document.createElement("span");badge.className="state";badge.textContent="LEDIG";box.append(badge);}section.querySelector(".category-entries").append(box);
   if(isOpen)open++;else filled++;
 }
 // Group all time off below working shifts, once per person and day.
 for(const leave of leaveMap.values()){
   const day=columns.find(x=>x.dataset.day===leave.day);
   if(!day)continue;
   const category="Fravær / Fri";
   let section=[...day.querySelectorAll(".category-section")].find(x=>x.dataset.category===category);
   if(!section){
     section=document.createElement("section");section.className="category-section";section.dataset.category=category;
     const heading=document.createElement("h3");heading.className="category-heading";heading.textContent=category;
     const entries=document.createElement("div");entries.className="category-entries";section.append(heading,entries);
     day.querySelector(".items").append(section);
   }
   const box=document.createElement("div");box.className="item vacation leave-"+leave.type;
   if(leave.start&&leave.end){
     const hours=document.createElement("div");hours.className="hours";
     hours.textContent=fmtShiftTime.format(new Date(leave.start))+"–"+fmtShiftTime.format(new Date(leave.end));
     box.append(hours);
   }
   const name=document.createElement("div");name.className="person";name.textContent=leave.name;
   const tag=document.createElement("div");tag.className="leave-label";tag.textContent=leaveLabels[leave.type]||"FRI";
   box.append(name,tag);
   section.querySelector(".category-entries").append(box);
 }
 for(const day of columns)if(!day.querySelector(".item")){const p=document.createElement("div");p.className="no-shifts";p.textContent="Ingen vagter";day.querySelector(".items").append(p)}
 $("openCount").textContent=String(open);$("filledCount").textContent=String(filled);
 $("notice").hidden=true;$("updated").textContent="Opdateret "+fmtTime.format(new Date(data.updatedAt||Date.now()));
 status("Planday opdateret","live");
}
async function load(){
 if(loading||!SOURCE)return;
 loading=true;
 try{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
  let response;try{response=await fetch(SOURCE,{cache:"no-store",signal:controller.signal})}finally{clearTimeout(timeout)}
  if(!response.ok)throw Error("HTTP "+response.status);
  const data=await response.json();
  if(!Array.isArray(data.shifts))throw Error("Uventede Planday-data");
  // An unexpectedly empty response should not wipe a previously populated plan.
  if(!data.shifts.length && lastGoodRoster?.shifts?.length)throw Error("Tomt Planday-svar");
  render(data);
  saveRoster(data);
 }catch(e){
  if(lastGoodRoster)staleRosterNotice();
  else{status("Planday kunne ikke hentes","error");message("Vagtplanen kunne ikke indlæses. Skærmen forsøger igen automatisk.")}
 }finally{loading=false}
}
const cache=cachedRoster();
if(cache){lastGoodRoster=cache;render(cache);status("Viser senest gemte vagtplan · opdaterer","");}
else{build();status("Henter vagtplan fra Planday","");}
time();setInterval(time,20000);
load();
const DATA_REFRESH_MS=5*60*1000;
setInterval(()=>{
 // Do not wipe the roster on a calendar-day change; render from the last good data first.
 if(getDay(new Date())!==document.querySelector(".day")?.dataset.day && lastGoodRoster)render(lastGoodRoster);
 load();
},DATA_REFRESH_MS);
// Deliberately no forced full-page reload. The external infoscreen already rotates
// the page every 3 minutes; a timed reload could otherwise interrupt a live slide.
