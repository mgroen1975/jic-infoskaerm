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
const ACCESS_KEY="jic-bemandingskontrol-remote-access";
function authBox(){
 let box=$("remoteAccess");
 if(box)return box;
 box=document.createElement("section");box.id="remoteAccess";box.className="remote-access";
 const heading=document.createElement("h2");heading.textContent="Fjernadgang til bemandingskontrol";
 const expl=document.createElement("p");expl.textContent="Du er uden for JIC's netværk. Indtast adgangskoden for at se bemandingskontrollen. Koden gemmes kun i denne browser-session.";
 const input=document.createElement("input");input.type="password";input.id="remoteCode";input.autocomplete="off";input.placeholder="Adgangskode";input.setAttribute("aria-label","Adgangskode");
 const btn=document.createElement("button");btn.type="button";btn.textContent="Log ind";btn.addEventListener("click",()=>{const code=input.value.trim();if(code.length<24){input.setCustomValidity("Indtast hele adgangskoden");input.reportValidity();return;}input.setCustomValidity("");sessionStorage.setItem(ACCESS_KEY,code);input.value="";load()});
 input.addEventListener("keydown",event=>{if(event.key==="Enter")btn.click()});
 box.append(heading,expl,input,btn);
 $("notice").insertAdjacentElement("afterend",box);
 return box;
}
function showAuth(){authBox().hidden=false;$("notice").className="notice error";$("notice").textContent="Beskyttet fjernadgang: Log ind for at hente data."; $("status").textContent="Login kræves";}
async function load(){
 try{const c=new AbortController(),timer=setTimeout(()=>c.abort(),45000);
 let response;try{const key=sessionStorage.getItem(ACCESS_KEY)||"";response=await fetch(SOURCE,{cache:"no-store",signal:c.signal,headers:key?{"X-JIC-Access":key}:{}})}finally{clearTimeout(timer)}
 if(response.status===403){sessionStorage.removeItem(ACCESS_KEY);showAuth();return;}
 const type=response.headers.get("content-type")||"";
 if(!type.includes("application/json"))throw Error("API'et returnerer ikke JSON (HTTP "+response.status+")");
 const result=await response.json();
 if(!response.ok)throw Error(String(result.detail||result.error||("HTTP "+response.status)).slice(0,200));
 if(!Array.isArray(result.suggestions))throw Error("Uventet API-format");
 const auth=$('remoteAccess');if(auth)auth.hidden=true;
 render(result);
 }catch(e){$("status").textContent="Datakilde utilgængelig";$("notice").className="notice error";$("notice").textContent="Kan ikke hente bemandingskontrol: "+e.message+". Skærmen må ikke tolkes som godkendt bemanding.";}
}
clock();setInterval(clock,20000);load();setInterval(load,5*60*1000);
setTimeout(()=>{const u=new URL(location.href);u.searchParams.set("_refresh",Date.now().toString());location.replace(u.toString())},10*60*1000);
