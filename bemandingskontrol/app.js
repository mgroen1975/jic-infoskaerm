/* Protected 30-day staff audit – visible only when API IP rules permit. */
const SOURCE="https://api.jic.dk/jic-bemandingskontrol.php",TZ="Europe/Copenhagen",$=id=>document.getElementById(id);
const clockFmt=new Intl.DateTimeFormat("da-DK",{hour:"2-digit",minute:"2-digit",hour12:false,timeZone:TZ});
const dateFmt=new Intl.DateTimeFormat("da-DK",{weekday:"long",day:"numeric",month:"long",timeZone:TZ});
function clock(){const n=new Date();$("clock").firstChild.textContent=clockFmt.format(n);$("today").textContent=dateFmt.format(n)}
function render(data){
 const c=data.conventus||{};
 $("missing").textContent=String((data.suggestions||[]).length);
 $("bookings").textContent=String(data.bookingCount??0);
 $("shifts").textContent=String(data.shiftsCount??0);
 const range=data.range||{};$("period").textContent=(range.start||"")+" – "+(range.endExclusive||"")+" · kontrol 30 dage frem";
 const verified=data.status==="ready"&&c.ok===true;
 $("notice").className="notice"+(verified?"":" error");
 $("notice").textContent=verified?"Begge datakilder kontrolleret. Bemærk at forslag altid kræver menneskelig vurdering.":"IKKE VERIFICERET: "+(c.error||"Conventus-data kunne ikke valideres")+". Forslag nedenfor er kun foreløbige og må ikke bruges som en komplet bemandingskontrol.";
 $("status").textContent=verified?"Kilder verificeret":"Kontrol kræver validering";
 const feed=c.feedInfo||null;
 let diagnostic=$("feedDiagnostic");
 if(!diagnostic){diagnostic=document.createElement("div");diagnostic.id="feedDiagnostic";diagnostic.className="notice";$("notice").insertAdjacentElement("afterend",diagnostic);}
 if(!verified){
   diagnostic.hidden=false;
   diagnostic.textContent=feed
     ? "Conventus teknisk diagnose: "+feed.bytes+" bytes · "+feed.responseType+" · tabel="+(feed.tableTag?"ja":"nej")+" · rækker="+(feed.rowTag?"ja":"nej")+" · script-write="+(feed.jsWrite?"ja":"nej")+" · HTML-element="+(feed.markupTags||"ukendt")+" · svarstart: "+String(feed.prefix||"(tomt)").slice(0,240)
     : "Conventus teknisk diagnose: serveren returnerede ingen kildeoplysninger.";
 }else diagnostic.hidden=true;
 $("updated").textContent="Opdateret "+clockFmt.format(new Date(data.updatedAt||Date.now()));
 const root=$("items");root.replaceChildren();
 const suggestions=Array.isArray(data.suggestions)?data.suggestions:[];
 if(!suggestions.length){
   const el=document.createElement("div");el.className="empty";
   const h=document.createElement("h2");h.textContent=verified?"Ingen forslag til manglende vagter":"Ingen verificerede bemandingsforslag endnu";
   const p=document.createElement("p");p.textContent=verified?"Der er ikke fundet manglende dækning efter de valgte regler.":"Datakilderne skal verificeres, inden der kan konkluderes noget om bemandingen.";
   el.append(h,p);root.append(el);return;
 }
 for(const s of suggestions){
  const card=document.createElement("article");card.className="card";
  const date=document.createElement("div");date.className="date";date.textContent=String(s.date||"")+" · "+String(s.time||"");
  const title=document.createElement("div");title.className="booking";title.textContent=String(s.title||"Arrangement");
  const role=document.createElement("div");role.className="role";role.textContent="Kontrollér "+String(s.role||"bemanding");
  const reason=document.createElement("div");reason.className="reason";reason.textContent=String(s.reason||"Kontrollér vagtplanen");
  card.append(date,title,role,reason);root.append(card);
 }
}

// Conventus's public display feed creates a DOM table through JavaScript in the browser.
// This is the same working embedding used by JIC's foyer screen.
const MONTHS={"januar":1,"februar":2,"marts":3,"april":4,"maj":5,"juni":6,"juli":7,"august":8,"september":9,"oktober":10,"november":11,"december":12};
const normalizeText=s=>String(s||"").replace(/\s+/g," ").trim();
function bookingDate(text){
 const s=normalizeText(text);
 let m=s.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
 if(m)return m[1]+"-"+m[2]+"-"+m[3];
 m=s.match(/\b(\d{1,2})[.\/-](\d{1,2})[.\/-](20\d{2})\b/);
 if(m)return m[3]+"-"+String(m[2]).padStart(2,"0")+"-"+String(m[1]).padStart(2,"0");
 m=s.toLocaleLowerCase("da-DK").match(/\b(\d{1,2})\.?\s+(januar|februar|marts|april|maj|juni|juli|august|september|oktober|november|december)\s+(20\d{2})\b/);
 if(m)return m[3]+"-"+String(MONTHS[m[2]]).padStart(2,"0")+"-"+String(m[1]).padStart(2,"0");
 return "";
}
const extractTime=value=>{
 const m=String(value||"").match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(?:-|–|—|til)\s*([01]?\d|2[0-3])[:.]([0-5]\d)\b/i);
 return m?m[1].padStart(2,"0")+":"+m[2]+"–"+m[3].padStart(2,"0")+":"+m[4]:"";
};
function readConventus(){
 const frame=$("conventus-frame");
 if(!frame)return {ready:false,reason:"Conventus-rammen mangler"};
 let doc;
 try{doc=frame.contentDocument||frame.contentWindow?.document;}catch(e){return {ready:false,reason:"Kan ikke læse Conventus-rammen"}}
 if(!doc)return {ready:false,reason:"Conventus-rammen indlæses"};
 const host=doc.getElementById("feed")||doc;
 // Conventus may document.write its tables outside #feed in an embedded document.
 const tables=[...doc.querySelectorAll("table")];
 if(!tables.length)return {ready:false,reason:"Conventus-rammen har endnu ingen tabeller",domNodes:doc.querySelectorAll("*").length,iframeState:doc.readyState,iframeTextLength:(doc.body?.textContent||"").length};
 const bookings=new Map(), first=dayKeyCopenhagen(),end=new Date(first+"T12:00:00Z");
 end.setUTCDate(end.getUTCDate()+30);
 const last=end.toISOString().slice(0,10);
 for(const table of tables){
   // Date may be on a previous heading or in the first table row.
   let date=bookingDate(table.closest("section")?.querySelector("h1,h2,h3,h4")?.textContent)||"";
   let preceding=table.previousElementSibling;
   for(let j=0;preceding&&j<5&&!date;j++,preceding=preceding.previousElementSibling)date=bookingDate(preceding.textContent);
   if(!date){let p=table.parentElement;for(let j=0;p&&j<3&&!date;j++,p=p.parentElement){let s=p.previousElementSibling;if(s)date=bookingDate(s.textContent)}}
   let headings={};
   for(const row of table.querySelectorAll("tr")){
     const cells=[...row.children].filter(x=>x.matches("td,th"));
     if(!cells.length)continue;
     const values=cells.map(x=>normalizeText(x.textContent));
     const text=values.join(" ");
     const candidate=bookingDate(text);
     if(candidate)date=candidate;
     if(cells.every(x=>x.tagName==="TH")){
       values.forEach((v,i)=>{const s=v.toLowerCase();if(/tid/.test(s))headings.time=i;if(/titel|aktivitet|booking/.test(s))headings.title=i;if(/ressource|lokale/.test(s))headings.resource=i});
       continue;
     }
     if(!date||date<first||date>=last)continue;
     const timeIndex=headings.time??values.findIndex(v=>extractTime(v));
     const time=timeIndex>=0?extractTime(values[timeIndex]):"";
     if(!time)continue;
     const titleIndex=headings.title??(timeIndex+1);
     let title=values[titleIndex]||"";
     if(!title||title===time||bookingDate(title))title=values.find((v,i)=>i!==timeIndex&&v.length>2&&!bookingDate(v)&&!extractTime(v))||"";
     if(!title)continue;
     const resource=values[headings.resource??(timeIndex+3)]||"";
     const key=[date,time,title,resource].join("|").toLocaleLowerCase("da-DK");
     bookings.set(key,{date,time,title:title.slice(0,110),resource:resource.slice(0,80)});
   }
 }
 return {ready:true,tables:tables.length,rows:tables.reduce((n,t)=>n+t.querySelectorAll("tr").length,0),bookings:[...bookings.values()].sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))};
}
function dayKeyCopenhagen(){
 return new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:TZ}).format(new Date());
}
function auditConventus(data){
 const read=readConventus();
 if(!read.ready)return null;
 const coverage=Array.isArray(data.coverageShifts)?data.coverageShifts:null;
 if(!coverage)return null;
 const findings=[];
 for(const b of read.bookings){
   const text=(b.title+" "+b.resource).toLocaleLowerCase("da-DK");
   const roles=[];
   if(/fødselsdag|selskab|fællesspisning|buffet|bespisning/.test(text))roles.push("Café");
   if(/svømmehal|svømning|bassin|pool/.test(text))roles.push("Livredder");
   if(/stævne|turnering|messe|koncert|stort arrangement/.test(text))roles.push("Halassistent");
   if(!roles.length)continue;
   const [startTime,endTime]=b.time.split("–");
   const start=b.date+"T"+startTime,end=b.date+"T"+endTime;
   for(const role of roles){
     // Requiring a single covering shift is conservative: review may resolve as a handover.
     const covered=coverage.some(s=>s.category===role&&String(s.start)<=start&&String(s.end)>=end);
     if(!covered)findings.push({date:b.date,time:b.time,title:b.title,role,state:"review",reason:"Ingen enkelt "+role+"-vagt dækker hele bookingperioden. Kontrollér behov og eventuelle vagtbytter."});
   }
 }
 return {bookings:read.bookings.length,findings,tables:read.tables,rows:read.rows};
}
function renderBrowserAudit(data){
 const result=auditConventus(data);
 if(!result)return false;
 const combined={...data,bookingCount:result.bookings,suggestions:result.findings,
   conventus:{ok:false,error:"Bookinger hentet via browser fra Conventus. Kontroller udvalgte datoer/titler mod Conventus før fuld godkendelse.",
     feedInfo:{bytes:0,responseType:"browser",tableTag:true,rowTag:true,jsWrite:true,markupTags:"table"}}};
 render(combined);
 $("status").textContent="Conventus indlæst · kontrollér forslag";
 $("notice").textContent=result.bookings?"Conventus-browserfeedet har leveret "+result.bookings+" bookingrækker fra "+result.tables+" tabeller. Bemandingsforslag er foreløbige og bør kontrolleres mod Planday.":"Conventus-tabellerne er indlæst, men ingen gyldige bookinger er udlæst. Datoformatet/kolonnerne skal kontrolleres; 0 er IKKE en godkendt bemandingskontrol.";
 const diagnostic=$("feedDiagnostic");if(diagnostic){diagnostic.textContent="Datakilde: Conventus tabel i browseren · "+result.tables+" tabeller · "+result.rows+" tabelrækker · "+result.bookings+" udlæste bookinger · Planday: "+(data.shiftsCount||0)+" vagter."}
 return true;
}
let lastApiData=null;
function refreshBrowserAudit(){
 let diagnostic=$("feedDiagnostic");
 if(!diagnostic){diagnostic=document.createElement("div");diagnostic.id="feedDiagnostic";diagnostic.className="notice";$("notice").insertAdjacentElement("afterend",diagnostic)}
 diagnostic.hidden=false;
 let read;
 try{read=readConventus()}
 catch(e){diagnostic.textContent="Conventus-aflæsning stoppede: "+String(e.message||e);return}
 if(!read.ready){
  diagnostic.textContent="Conventus browserkontrol: "+read.reason+" · DOM-elementer: "+(read.domNodes??"—")+" · dokumentstatus: "+(read.iframeState||"—")+" · teksttegn: "+(read.iframeTextLength??"—");
  return;
 }
 if(!lastApiData){diagnostic.textContent="Conventus-browser: "+read.tables+" tabeller indlæst; afventer Planday API-data.";return}
 try{renderBrowserAudit(lastApiData)}catch(e){diagnostic.textContent="Conventus-sammenligning stoppede: "+String(e.message||e)}
}

async function load(){
 try{const c=new AbortController(),timer=setTimeout(()=>c.abort(),45000);
 let response;try{response=await fetch(SOURCE,{cache:"no-store",signal:c.signal})}finally{clearTimeout(timer)}
 const type=response.headers.get("content-type")||"";
 if(!type.includes("application/json"))throw Error("API'et returnerer ikke JSON (HTTP "+response.status+")");
 const result=await response.json();
 if(!response.ok)throw Error(String(result.detail||result.error||("HTTP "+response.status)).slice(0,200));
 if(!Array.isArray(result.suggestions))throw Error("Uventet API-format");
 lastApiData=result;
 if(!renderBrowserAudit(result)){render(result);refreshBrowserAudit()}
 }catch(e){$("status").textContent="Datakilde utilgængelig";$("notice").className="notice error";$("notice").textContent="Kan ikke hente bemandingskontrol: "+e.message+". Skærmen må ikke tolkes som godkendt bemanding.";}
}
clock();setInterval(clock,20000);refreshBrowserAudit();load();setInterval(load,5*60*1000);
setInterval(refreshBrowserAudit,10000);
setTimeout(()=>{const u=new URL(location.href);u.searchParams.set("_refresh",Date.now().toString());location.replace(u.toString())},10*60*1000);
