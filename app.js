{
const CATS=[["일기","#5b8def","#eaf1ff","#2a4a8a"],["독서","#e08a3c","#fff1e3","#8a4c14"],["영화","#d9534f","#ffe9ea","#8f2a2e"],["식사","#2f9d78","#e3f6ef","#1d5e48"]];
const $=i=>document.getElementById(i);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const pad=n=>String(n).padStart(2,"0");
const ymd=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const dot=s=>s.replace(/-/g,". ");
const today=ymd(new Date());
const CFG=window.OURDAYS_CONFIG||{};

const S={rooms:[],room:null,roomMembers:null,legacy:false,view:"home",sel:today,ym:today.slice(0,7),posts:[],comments:[],members:{},me:null,urls:{},
  cat:"일기",editId:null,img:"",newBlob:null,newUrl:"",busy:false,loaded:false};
let sb=null;

function toast(m){const t=$("toast");t.textContent=m;t.style.display="block";clearTimeout(toast.t);toast.t=setTimeout(()=>t.style.display="none",2600)}
function banner(m){const b=$("banner");b.textContent=m||"";b.style.display=m?"block":"none"}

/* ---------- photos (private bucket → signed URLs) ---------- */
let signQ=new Set(),signT=0;
function urlOf(path){
  if(!path)return "";
  const u=S.urls[path];
  if(u&&u.exp>Date.now())return u.url;
  if(!signQ.has(path)){signQ.add(path);clearTimeout(signT);signT=setTimeout(signAll,30)}
  return u?.url||"";
}
async function signAll(){
  const paths=[...signQ];signQ.clear();if(!paths.length)return;
  const {data,error}=await sb.storage.from("photos").createSignedUrls(paths,60*60*6);
  if(error||!data)return;
  data.forEach(d=>{if(d.signedUrl&&/^https:\/\//.test(d.signedUrl))S.urls[d.path]={url:d.signedUrl,exp:Date.now()+1000*60*60*5}});
  render();
}

function nameOf(uid){return S.members[uid]?.nick||"친구"}
function avHTML(uid,cls=""){
  const u=urlOf(S.members[uid]?.img);
  return `<div class="av ${cls}">${u?`<img src="${esc(u)}" alt="">`:esc(nameOf(uid).slice(0,1))}</div>`;
}

/* ---------- render ---------- */
function render(){renderRoom();renderFaces();renderCal();renderFeed();renderAlbum();renderMe()}

const curRoom=()=>S.rooms.find(r=>r.id===S.room);
function roomLabel(r){
  if(!r)return "Our Days";
  if(r.label)return r.label;
  const others=(r.uids||[]).filter(u=>u!==S.me).map(u=>S.members[u]?.nick).filter(Boolean);
  if(others.length)return others.length>3?others.slice(0,3).join(" · ")+` 외 ${others.length-3}명`:others.join(" · ");
  return r.name;
}
function renderRoom(){
  const r=curRoom();
  $("rname").textContent=roomLabel(r);
  $("rchev").toggleAttribute("hidden",S.legacy);
  document.title=r?roomLabel(r)+" · Our Days":"Our Days";
}
function renderRoomSheet(){
  const r=curRoom();
  $("rlist").innerHTML=S.rooms.map(x=>`<button type="button" data-room="${esc(x.id)}" class="${x.id===S.room?"on":""}"><span>${esc(roomLabel(x))}</span>${x.id===S.room?"<small>보는 중</small>":""}</button>`).join("");
  $("rcode").textContent=r?.code||"";
  if(document.activeElement!==$("rnm"))$("rnm").value=r?.label||"";
  $("rnm").placeholder=roomLabel({...r,label:""});
}
function openRooms(){if(S.legacy)return;renderRoomSheet();$("roomw").classList.add("open")}
function closeRooms(){$("roomw").classList.remove("open")}
function switchRoom(id){
  if(id===S.room)return closeRooms();
  S.room=id;try{localStorage.setItem("ourdays.room",id)}catch(e){}
  S.posts=[];S.roomMembers=[];S.loaded=false;render();closeRooms();loadAll();
}

function renderFaces(){
  const pool=S.roomMembers||Object.keys(S.members);
  const others=pool.filter(i=>i!==S.me&&S.members[i]).slice(0,4);
  $("faces").innerHTML=others.map(i=>avHTML(i)).join("")+(S.me?`<button aria-label="내 정보" data-go="me" style="padding:0">${avHTML(S.me,"me")}</button>`:"");
}

function renderCal(){
  const [y,m]=S.ym.split("-").map(Number);
  $("mon").textContent=`${y}년 ${m}월`;
  const first=new Date(y,m-1,1).getDay(),n=new Date(y,m,0).getDate();
  const has=new Set(S.posts.map(p=>p.day));
  let h="SMTWTFS".split("").map(c=>`<div class="wd">${c}</div>`).join("");
  for(let i=0;i<first;i++)h+=`<div class="d x"></div>`;
  for(let d=1;d<=n;d++){
    const k=`${y}-${pad(m)}-${pad(d)}`;
    h+=`<button class="d${k===S.sel?" on":""}${k===today?" today":""}" data-day="${k}" aria-label="${m}월 ${d}일${has.has(k)?", 기록 있음":""}">${d}${has.has(k)?"<i></i>":""}</button>`;
  }
  $("grid").innerHTML=h;
}

function renderFeed(){
  $("seld").textContent=dot(S.sel);
  const f=$("feed");
  const keep={};let foc=null;
  f.querySelectorAll("input[data-cm]").forEach(i=>{keep[i.dataset.cm]=i.value;if(i===document.activeElement)foc=[i.dataset.cm,i.selectionStart]});
  const list=S.posts.filter(p=>p.day===S.sel);
  if(!S.loaded&&!list.length){f.innerHTML=`<div class="empty">불러오는 중…</div>`;return}
  if(!list.length){f.innerHTML=`<div class="empty"><b>이 날의 기록이 아직 없어요</b>오른쪽 아래 + 버튼으로 첫 기록을 남겨보세요</div>`;return}
  f.innerHTML=list.map(p=>{
    const cat=CATS.find(c=>c[0]===p.cat)||CATS[0],mine=p.uid===S.me,u=urlOf(p.img);
    const cms=S.comments.filter(c=>c.post===p.id);
    return `<article class="post" id="p-${esc(p.id)}">
      <div class="ph">${avHTML(p.uid)}<div class="who"><b>${esc(nameOf(p.uid))}</b><span class="tag" style="background:light-dark(${cat[2]},${cat[1]}26);color:light-dark(${cat[3]},${cat[1]})">${esc(cat[0])}</span><small>${esc(dot(p.day))}${p.edited?" · 수정됨":""}</small></div>
      ${mine?`<details class="more"><summary aria-label="더보기">···</summary><div class="menu"><button data-edit="${esc(p.id)}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>수정</button><button class="dz" data-del="${esc(p.id)}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>삭제</button></div></details>`:""}</div>
      ${p.img?(u?`<img class="pimg" src="${esc(u)}" alt="" loading="lazy">`:`<div class="pimg"></div>`):""}
      ${p.text?`<p class="ptxt">${esc(p.text)}</p>`:""}
      <div class="cms">${cms.map(c=>`<div class="cm">${avHTML(c.uid,"sm")}<div><b>${esc(nameOf(c.uid))}</b>${esc(c.text)}</div>${c.uid===S.me?`<button data-dcm="${esc(c.id)}" aria-label="댓글 삭제">×</button>`:""}</div>`).join("")}
      <form class="cmf" data-post="${esc(p.id)}"><input data-cm="${esc(p.id)}" placeholder="댓글 달기…" aria-label="댓글" maxlength="500"><button class="send" aria-label="보내기"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/></svg></button></form></div>
    </article>`}).join("");
  f.querySelectorAll("input[data-cm]").forEach(i=>{if(keep[i.dataset.cm])i.value=keep[i.dataset.cm];if(foc&&foc[0]===i.dataset.cm){i.focus();try{i.setSelectionRange(foc[1],foc[1])}catch(e){}}});
}

function renderAlbum(){
  const ps=S.posts.filter(p=>p.img).sort((a,b)=>b.day.localeCompare(a.day)||b.at-a.at);
  $("album").innerHTML=ps.length?ps.map(p=>{const u=urlOf(p.img);return `<button data-open="${esc(p.id)}" aria-label="${esc(dot(p.day))} 사진">${u?`<img src="${esc(u)}" alt="" loading="lazy">`:""}<span>${esc(p.day.slice(5).replace("-","."))}</span></button>`}).join("")
    :`<div class="empty" style="grid-column:1/-1"><b>아직 사진이 없어요</b>기록에 사진을 붙이면 여기에 모여요</div>`;
}

function renderMe(){
  $("myav").outerHTML=avHTML(S.me,"lg").replace('class="av','id="myav" class="av');
  const nk=$("nick");if(document.activeElement!==nk&&!nk.dataset.dirty)nk.value=S.members[S.me]?.nick||"";
  const mine=S.posts.filter(p=>p.uid===S.me),max=Math.max(1,...CATS.map(c=>mine.filter(p=>p.cat===c[0]).length));
  $("stats").innerHTML=CATS.map(c=>{const n=mine.filter(p=>p.cat===c[0]).length;return `<div class="bar">${c[0]}<div><i style="width:${n/max*100}%;background:${c[1]}"></i></div><span>${n}</span></div>`}).join("");
}

function setView(v){
  S.view=v;
  ["home","album","me"].forEach(k=>$("v-"+k).hidden=k!==v);
  document.querySelectorAll("nav.tabs button").forEach(b=>b.classList.toggle("on",b.dataset.v===v));
  $("fab").hidden=v==="me";
  const h=v==="home"?"":"#"+v;if(location.hash!==h)history.replaceState(null,"",h||location.pathname+location.search);
  scrollTo(0,0);
}

/* ---------- data ---------- */
async function loadRooms(){
  const rr=await sb.from("rooms").select("id,name,code,created_at").order("created_at");
  if(rr.error){S.legacy=true;S.rooms=[];return true}
  S.legacy=false;
  const rm=await sb.from("room_members").select("room_id,uid,label");
  const rows=rm.data||[];
  S.rooms=rr.data.map(r=>({...r,uids:rows.filter(x=>x.room_id===r.id).map(x=>x.uid),label:(rows.find(x=>x.room_id===r.id&&x.uid===S.me)?.label)||""}));
  if(!S.rooms.length)return false;
  if(!S.rooms.some(r=>r.id===S.room)){
    let saved=null;try{saved=localStorage.getItem("ourdays.room")}catch(e){}
    S.room=S.rooms.some(r=>r.id===saved)?saved:S.rooms[0].id;
  }
  if($("roomw").classList.contains("open"))renderRoomSheet();
  return true;
}
async function loadAll(){
  if(!(await loadRooms())){showGate("들어가 있는 일기장이 없어요. 입장 코드를 넣어주세요.");return}
  const room=S.room;
  let pq=sb.from("posts").select("*").order("created_at",{ascending:false}).limit(2000);
  if(!S.legacy)pq=pq.eq("room_id",room);
  S.roomMembers=S.legacy?null:(curRoom()?.uids||[]);
  const [p,c,m]=await Promise.all([
    pq,
    sb.from("comments").select("*").order("created_at",{ascending:true}).limit(5000),
    sb.from("members").select("*")
  ]);
  if(room!==S.room)return;
  if(p.error||c.error||m.error){const er=p.error||c.error||m.error;banner("기록을 불러오지 못했어요. ("+(er.code||"")+" "+(er.message||"")+")");S.loaded=true;render();return}
  S.posts=p.data.map(r=>({id:r.id,uid:r.author,cat:r.cat,text:r.body,img:r.img,day:r.day,at:Date.parse(r.created_at),edited:r.edited_at}));
  S.comments=c.data.map(r=>({id:r.id,post:r.post_id,uid:r.author,text:r.body,at:Date.parse(r.created_at)}));
  S.members={};m.data.forEach(r=>S.members[r.id]={nick:r.nick,img:r.img});
  S.loaded=true;banner("");render();
}
let reloadT=0;const reload=()=>{clearTimeout(reloadT);reloadT=setTimeout(loadAll,250)};

/* ---------- composer ---------- */
function renderChips(){$("chips").innerHTML=CATS.map(c=>`<button type="button" class="chip${c[0]===S.cat?" on":""}" data-cat="${c[0]}">${c[0]}</button>`).join("")}
function renderDrop(){
  const u=S.newUrl||urlOf(S.img);
  $("drop").innerHTML=(u||S.img)?`${u?`<img src="${esc(u)}" alt="첨부한 사진">`:`<div style="height:140px"></div>`}<button type="button" class="rm" id="rmimg" aria-label="사진 빼기">✕</button>`
    :`<label for="file">＋ 사진 추가</label>`;
}
function openSheet(p){
  S.editId=p?.id||null;S.newBlob=null;if(S.newUrl)URL.revokeObjectURL(S.newUrl);S.newUrl="";
  if(p){S.cat=p.cat;S.img=p.img||"";$("txt").value=p.text||"";$("pday").value=p.day}
  else{S.img="";$("pday").value=S.sel}
  $("submit").textContent=p?"수정 완료":"친구들과 공유하기";
  renderChips();renderDrop();$("sheetw").classList.add("open");
}
function closeSheet(){$("sheetw").classList.remove("open");if(S.editId){$("txt").value="";S.editId=null}}

async function shrink(file,max=1600){
  const url=URL.createObjectURL(file);
  try{
    const im=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=url});
    const k=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight));
    const c=document.createElement("canvas");c.width=Math.round(im.naturalWidth*k);c.height=Math.round(im.naturalHeight*k);
    c.getContext("2d").drawImage(im,0,0,c.width,c.height);
    return await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(),"image/jpeg",.85));
  }finally{URL.revokeObjectURL(url)}
}
async function upload(blob){
  const path=`${S.me}/${crypto.randomUUID()}.jpg`;
  const {error}=await sb.storage.from("photos").upload(path,blob,{contentType:"image/jpeg",cacheControl:"31536000"});
  if(error)throw error;
  return path;
}
const removeFile=path=>path&&path.startsWith(S.me+"/")?sb.storage.from("photos").remove([path]).catch(()=>{}):null;

async function submit(e){
  e.preventDefault();if(S.busy)return;
  const text=$("txt").value.trim(),day=$("pday").value||S.sel;
  if(!text&&!S.newBlob&&!S.img){toast("내용이나 사진을 넣어주세요");return}
  S.busy=true;$("submit").disabled=true;$("submit").textContent="올리는 중…";
  try{
    const old=S.editId&&S.posts.find(p=>p.id===S.editId);
    let img=S.img;
    if(S.newBlob)img=await upload(S.newBlob);
    const row={cat:S.cat,body:text,img:img||"",day};
    if(!S.legacy&&!old)row.room_id=S.room;
    const r=old?await sb.from("posts").update({...row,edited_at:new Date().toISOString()}).eq("id",old.id)
               :await sb.from("posts").insert(row);
    if(r.error)throw r.error;
    if(old&&old.img&&old.img!==img)removeFile(old.img);
    $("txt").value="";S.editId=null;S.img="";S.newBlob=null;
    $("sheetw").classList.remove("open");
    S.sel=day;S.ym=day.slice(0,7);setView("home");toast(old?"수정했어요":"친구들과 공유했어요!");
    await loadAll();
  }catch(err){toast("저장하지 못했어요. 다시 시도해 주세요")}
  finally{S.busy=false;$("submit").disabled=false;$("submit").textContent=S.editId?"수정 완료":"친구들과 공유하기"}
}

let confirmFn=null;
function ask(q,fn,yes="삭제"){$("confq").textContent=q;$("confyes").textContent=yes;confirmFn=fn;$("confw").classList.add("open")}

/* ---------- events ---------- */
document.addEventListener("click",e=>{
  document.querySelectorAll("details.more[open]").forEach(d=>{if(!d.contains(e.target)||e.target.closest(".menu"))d.open=false});
  const t=e.target.closest("button,[data-go]");if(!t)return;
  if(t.dataset.room){switchRoom(t.dataset.room);return}
  if(t.dataset.day){S.sel=t.dataset.day;renderCal();renderFeed();return}
  if(t.dataset.v){setView(t.dataset.v);return}
  if(t.dataset.go){setView(t.dataset.go);return}
  if(t.dataset.cat){S.cat=t.dataset.cat;renderChips();return}
  if(t.dataset.edit){openSheet(S.posts.find(p=>p.id===t.dataset.edit));return}
  if(t.dataset.del){const p=S.posts.find(x=>x.id===t.dataset.del);ask("이 기록을 삭제할까요?",async()=>{const r=await sb.from("posts").delete().eq("id",p.id);if(r.error)return toast("삭제하지 못했어요");removeFile(p.img);toast("삭제했어요");loadAll()});return}
  if(t.dataset.dcm){const id=t.dataset.dcm;ask("댓글을 삭제할까요?",async()=>{const r=await sb.from("comments").delete().eq("id",id);if(r.error)return toast("삭제하지 못했어요");loadAll()});return}
  if(t.dataset.open){const p=S.posts.find(x=>x.id===t.dataset.open);if(!p)return;S.sel=p.day;S.ym=p.day.slice(0,7);setView("home");renderCal();renderFeed();setTimeout(()=>document.getElementById("p-"+p.id)?.scrollIntoView({behavior:"smooth",block:"start"}),60);return}
  if(t.id==="rmimg"){S.img="";S.newBlob=null;if(S.newUrl)URL.revokeObjectURL(S.newUrl);S.newUrl="";renderDrop()}
});
$("prev").onclick=()=>{const[y,m]=S.ym.split("-").map(Number);S.ym=ymd(new Date(y,m-2,1)).slice(0,7);renderCal()};
$("next").onclick=()=>{const[y,m]=S.ym.split("-").map(Number);S.ym=ymd(new Date(y,m,1)).slice(0,7);renderCal()};
$("fab").onclick=()=>openSheet(null);
$("cancel").onclick=closeSheet;
$("sheetw").addEventListener("click",e=>{if(e.target===$("sheetw"))closeSheet()});
$("form").addEventListener("submit",submit);
$("file").addEventListener("change",async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;try{S.newBlob=await shrink(f)}catch(err){return toast("이 사진은 열 수 없어요")}if(S.newUrl)URL.revokeObjectURL(S.newUrl);S.newUrl=URL.createObjectURL(S.newBlob);renderDrop()});
$("confno").onclick=()=>$("confw").classList.remove("open");
$("confyes").onclick=()=>{$("confw").classList.remove("open");confirmFn?.();confirmFn=null};
addEventListener("keydown",e=>{if(e.key==="Escape"){closeRooms();$("confw").classList.remove("open");if($("sheetw").classList.contains("open"))closeSheet()}});
$("feed").addEventListener("submit",async e=>{
  e.preventDefault();const f=e.target.closest(".cmf");if(!f)return;
  const inp=f.querySelector("input"),text=inp.value.trim();if(!text)return;
  inp.value="";
  const r=await sb.from("comments").insert({post_id:f.dataset.post,body:text});
  if(r.error){inp.value=text;toast("댓글을 남기지 못했어요")}else loadAll();
});
$("nick").addEventListener("input",()=>$("nick").dataset.dirty=1);
$("savenick").onclick=async()=>{
  const v=$("nick").value.trim().slice(0,16);
  const r=await sb.from("members").update({nick:v}).eq("id",S.me);
  if(r.error)return toast("저장하지 못했어요");
  delete $("nick").dataset.dirty;toast("저장했어요");loadAll();
};
$("avfile").addEventListener("change",async e=>{
  const f=e.target.files[0];e.target.value="";if(!f)return;
  try{toast("사진 올리는 중…");const old=S.members[S.me]?.img;const path=await upload(await shrink(f,600));
    const r=await sb.from("members").update({img:path}).eq("id",S.me);if(r.error)throw r.error;removeFile(old);toast("프로필 사진을 바꿨어요");loadAll()}
  catch(err){toast("올리지 못했어요")}
});
addEventListener("hashchange",()=>setView(["album","me"].includes(location.hash.slice(1))?location.hash.slice(1):"home"));
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&S.me&&S.loaded)reload()});

/* ---------- rooms ---------- */
$("roomb").onclick=openRooms;
$("rclose").onclick=closeRooms;
$("roomw").addEventListener("click",e=>{if(e.target===$("roomw"))closeRooms()});
$("renamef").addEventListener("submit",async e=>{
  e.preventDefault();const v=$("rnm").value.trim();
  const {error}=await sb.rpc("set_room_label",{p_room:S.room,p_label:v});
  if(error)return toast("이름을 바꾸지 못했어요");
  $("rnm").blur();toast(v?"이름을 바꿨어요 (나한테만 보여요)":"친구 이름으로 보이게 했어요");await loadRooms();renderRoom();renderRoomSheet();
});
$("newroomf").addEventListener("submit",async e=>{
  e.preventDefault();const name="",code=$("nrcode").value.trim();
  if(code.length<4)return toast("입장 코드는 4글자 이상으로 해주세요");
  $("nrbtn").disabled=true;
  const {data,error}=await sb.rpc("create_room",{p_name:name,p_code:code});
  $("nrbtn").disabled=false;
  if(error)return toast(/code taken/.test(error.message)?"이미 쓰고 있는 코드예요. 다른 코드로 해주세요":"만들지 못했어요");
  $("nrcode").value="";toast("새 일기장을 만들었어요! 친구에게 코드를 알려주세요");
  await loadRooms();switchRoom(data);
});
$("joinroomf").addEventListener("submit",async e=>{
  e.preventDefault();const code=$("jrcode").value.trim();if(!code)return;
  $("jrbtn").disabled=true;
  const {data,error}=await sb.rpc("join_room",{p_code:code,p_nick:S.members[S.me]?.nick||""});
  $("jrbtn").disabled=false;
  if(error)return toast(/wrong code/.test(error.message)?"코드가 맞지 않아요":"들어가지 못했어요");
  $("jrcode").value="";toast("일기장에 들어갔어요!");await loadRooms();switchRoom(data);
});
$("leave").onclick=()=>{
  const r=curRoom();if(!r)return;
  ask(`'${roomLabel(r)}' 일기장에서 나갈까요? 내가 쓴 글은 남아 있어요.`,async()=>{
    const {error}=await sb.rpc("leave_room",{p_room:r.id});
    if(error)return toast("나가지 못했어요");
    S.room=null;closeRooms();toast("일기장에서 나갔어요");loadAll();
  },"나가기");
};

/* ---------- link devices ---------- */
$("mklink").onclick=async()=>{
  const {data,error}=await sb.rpc("make_link_code");
  if(error)return toast(/make_link_code|function/i.test(error.message)?"Supabase에 연결 코드 SQL을 먼저 실행해 주세요":"코드를 만들지 못했어요 ("+(error.message||"")+")");
  const el=$("linkcode");el.textContent=data;el.hidden=false;toast("10분 안에 다른 기기에서 넣어주세요");
};
$("uselink").addEventListener("submit",e=>{
  e.preventDefault();
  const code=$("lcode").value.trim().toUpperCase();
  if(code.length!==6)return toast("코드 6자리를 넣어주세요");
  ask("예전 기기의 기록을 이 기기로 합칠까요?",async()=>{
    $("lbtn").disabled=true;
    const {error}=await sb.rpc("use_link_code",{p_code:code});
    $("lbtn").disabled=false;
    if(error&&/use_link_code|function/i.test(error.message))return toast("Supabase에 연결 코드 SQL을 먼저 실행해 주세요");
    if(error)return toast(/bad code/.test(error.message)?"코드가 맞지 않거나 시간이 지났어요":/same device/.test(error.message)?"같은 기기에서 만든 코드예요":"합치지 못했어요");
    $("lcode").value="";delete $("nick").dataset.dirty;toast("계정을 합쳤어요!");loadAll();
  },"합치기");
});

/* ---------- join ---------- */
$("joinf").addEventListener("submit",async e=>{
  e.preventDefault();
  const code=$("jcode").value.trim(),nick=$("jnick").value.trim();
  if(!code||!nick){$("jerr").textContent="코드와 닉네임을 모두 넣어주세요";return}
  $("jbtn").disabled=true;$("jerr").textContent="";
  try{
    if(!S.me){const {data,error}=await sb.auth.signInAnonymously();if(error)throw error;S.me=data.user.id}
    const {data,error}=await sb.rpc("join_room",{p_code:code,p_nick:nick});
    if(!error&&typeof data==="string"){S.room=data;try{localStorage.setItem("ourdays.room",data)}catch(e){}}
    if(error){$("jerr").textContent=/wrong code/.test(error.message)?"코드가 맞지 않아요":"들어가지 못했어요. 잠시 후 다시 시도해 주세요";return}
    startApp();
  }catch(err){$("jerr").textContent="연결하지 못했어요. 인터넷 연결을 확인해 주세요"}
  finally{$("jbtn").disabled=false}
});

function showGate(msg){$("app").hidden=true;$("gate").hidden=false;if(msg)$("gatemsg").textContent=msg}
function startApp(){
  $("gate").hidden=true;$("app").hidden=false;
  setView(["album","me"].includes(location.hash.slice(1))?location.hash.slice(1):"home");
  render();loadAll();
  if(!startApp.sub){startApp.sub=1;sb.channel("ourdays").on("postgres_changes",{event:"*",schema:"public"},reload).subscribe()}
}

/* ---------- boot ---------- */
(async()=>{
  if(!CFG.url||!CFG.anonKey||!window.supabase){showGate("아직 설정이 끝나지 않았어요. config.js 에 Supabase 주소와 키를 넣어주세요.");$("joinf").hidden=true;return}
  sb=window.supabase.createClient(CFG.url,CFG.anonKey,{auth:{persistSession:true,autoRefreshToken:true}});
  const {data:{session}}=await sb.auth.getSession();
  if(!session){showGate();return}
  S.me=session.user.id;
  const {data,error}=await sb.from("members").select("id").eq("id",S.me).maybeSingle();
  if(error&&!data){
    // offline or temporary error: still try to open the app
    startApp();banner("인터넷 연결이 불안정해요.");return;
  }
  data?startApp():showGate();
})();

if("serviceWorker" in navigator)addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
}
