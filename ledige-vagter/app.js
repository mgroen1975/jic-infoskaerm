/* Public screen: never put Planday credentials in this file. The secure server returns only non-personal open-shift details. */
const SOURCE = ""; // Set to the HTTPS URL of the secured server-side data endpoint after deployment.
const dateLong = new Intl.DateTimeFormat("da-DK",{weekday:"long",day:"numeric",month:"long",timeZone:"Europe/Copenhagen"});
const dateShort = new Intl.DateTimeFormat("da-DK",{day:"numeric",month:"short",timeZone:"Europe/Copenhagen"});
const weekday = new Intl.DateTimeFormat("da-DK",{weekday:"long",timeZone:"Europe/Copenhagen"});
const timeFmt = new Intl.DateTimeFormat("da-DK",{hour:"2-digit",minute:"2-digit",hour12:false,timeZone:"Europe/Copenhagen"});
const $ = id => document.getElementById(id);
function tick(){const d=new Date();$("clock").textContent=timeFmt.format(d);$("today").textContent=dateLong.format(d)}
function updateStatus(message,mode){$("statusText").textContent=message;$("status").className="status "+(mode||"")}
function render(items,updated){
  const grid=$("shifts");grid.replaceChildren();
  $("count").textContent=String(items.length);
  const filtered=items.filter(s=>s && typeof s.start==="string" && typeof s.end==="string" && new Date(s.end)>new Date())
    .sort((a,b)=>new Date(a.start)-new Date(b.start)).slice(0,48);
  for(const s of filtered){
    const start=new Date(s.start),end=new Date(s.end);
    if(isNaN(start)||isNaN(end))continue;
    const c=document.createElement("article");c.className="shift";
    const top=document.createElement("div");top.className="shift-top";
    const d=document.createElement("div");
    const day=document.createElement("div");day.className="weekday";day.textContent=weekday.format(start);
    const date=document.createElement("div");date.className="date";date.textContent=dateShort.format(start);
    d.append(day,date);
    const label=document.createElement("span");label.className="pill";label.textContent=String(s.department||"Ledig vagt").slice(0,70);
    top.append(d,label);
    const lower=document.createElement("div");
    const t=document.createElement("div");t.className="time";t.textContent=timeFmt.format(start)+" – "+timeFmt.format(end);
    const role=document.createElement("div");role.className="role";role.textContent=String(s.role||"Ledig vagt").slice(0,90);
    lower.append(t,role);c.append(top,lower);grid.append(c);
  }
  $("count").textContent=String(grid.children.length);
  $("empty").hidden=grid.children.length>0;
  if(!grid.children.length){$("empty").querySelector("h2").textContent="Ingen ledige vagter";$("empty").querySelector("p").textContent="Der er i øjeblikket ingen åbne vagter i den valgte periode."}
  $("updated").textContent=updated?"Opdateret "+timeFmt.format(new Date(updated)):"Opdateret nu";
  updateStatus("Forbundet til Planday","live");
}
async function load(){
  if(!SOURCE){updateStatus("Afventer sikker API-forbindelse");return;}
  try{
    const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),12000);
    let response;try{response=await fetch(SOURCE,{cache:"no-store",signal:controller.signal})}finally{clearTimeout(timeout)}
    if(!response.ok)throw Error("HTTP "+response.status);
    const data=await response.json();
    if(!data || !Array.isArray(data.shifts))throw Error("Ugyldigt dataformat");
    render(data.shifts,data.updatedAt);
  }catch(e){updateStatus("Forbindelsen kunne ikke opdateres","error");if(!$("shifts").children.length){$("empty").querySelector("h2").textContent="Dataforbindelse mangler";$("empty").querySelector("p").textContent="Vagterne kan ikke indlæses lige nu. Kontakt administratoren."}}
}
tick();setInterval(tick,20000);load();setInterval(load,300000);
