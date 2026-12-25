const DATA_URL="./data/events.json",KEY="history-timeline-user-events-v1";
const $=s=>document.querySelector(s),scrollArea=$("#timeline-scroll"),canvas=$("#timeline-canvas"),axis=$("#axis"),lanesEl=$("#lanes"),search=$("#search"),period=$("#period-filter"),region=$("#region-filter"),count=$("#result-count"),empty=$("#empty-state"),zoom=$("#zoom"),zoomLabel=$("#zoom-label");
let baseEvents=[],userEvents=[],mode="normal",scale=1.5;
const CARD_W=170,CARD_H=92,GAP=10,LEFT_PAD=74,RIGHT_PAD=90,BASE_WIDTH=3000;
/* Drag navigation: mouse drag on desktop, two-finger swipe on touch screens. */
let mouseDrag=null,touchDragX=null,suppressClickUntil=0;
scrollArea.addEventListener("mousedown",ev=>{
 if(ev.button!==0||ev.target.closest("button,a,input,select,textarea"))return;
 mouseDrag={x:ev.clientX,left:scrollArea.scrollLeft,moved:false};
 scrollArea.classList.add("is-dragging");
});
window.addEventListener("mousemove",ev=>{
 if(!mouseDrag)return;
 const dx=ev.clientX-mouseDrag.x;
 if(Math.abs(dx)>4)mouseDrag.moved=true;
 if(mouseDrag.moved){scrollArea.scrollLeft=mouseDrag.left-dx;ev.preventDefault()}
});
window.addEventListener("mouseup",()=>{
 if(!mouseDrag)return;
 if(mouseDrag.moved)suppressClickUntil=Date.now()+180;
 mouseDrag=null;scrollArea.classList.remove("is-dragging");
});
scrollArea.addEventListener("touchstart",ev=>{
 if(ev.touches.length===2)touchDragX=(ev.touches[0].clientX+ev.touches[1].clientX)/2;
},{passive:true});
scrollArea.addEventListener("touchmove",ev=>{
 if(ev.touches.length!==2||touchDragX===null)return;
 const x=(ev.touches[0].clientX+ev.touches[1].clientX)/2;
 scrollArea.scrollLeft-=x-touchDragX;touchDragX=x;ev.preventDefault();
},{passive:false});
scrollArea.addEventListener("touchend",ev=>{if(ev.touches.length<2)touchDragX=null},{passive:true});
scrollArea.addEventListener("touchcancel",()=>{touchDragX=null},{passive:true});
scrollArea.addEventListener("click",ev=>{if(Date.now()<suppressClickUntil){ev.preventDefault();ev.stopPropagation()}},true);

const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const all=()=>[...baseEvents,...userEvents].filter(e=>Number.isFinite(Number(e.year))&&e.title).sort((a,b)=>Number(a.year)-Number(b.year)||String(a.title).localeCompare(String(b.title),"ja"));
// Compress ancient millennia and progressively expand later centuries.
const coord=y=>{
 y=Number(y);
 if(y<0)return y*0.12;
 if(y<1000)return y*0.5;
 if(y<1700)return 500+(y-1000);
 return 1200+(y-1700)*3;
};
function periods(){const values=[...new Set(all().map(e=>e.period).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ja"));const old=period.value;period.innerHTML='<option value="">すべての時代</option>'+values.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");if(values.includes(old))period.value=old}
function filtered(){const q=search.value.trim().toLocaleLowerCase();return all().filter(e=>(!q||[e.title,e.description,e.period,e.region,e.category].join(" ").toLocaleLowerCase().includes(q))&&(!period.value||e.period===period.value)&&(!region.value||e.region===region.value))}
function yearText(e){return e.dateLabel|| (Number(e.year)<0?"紀元前"+Math.abs(Number(e.year))+"年":e.year+"年")}
function axisTicks(min,max){const candidates=[-10000,-5000,-3000,-2000,-1000,-500,-300,-100,0,100,200,300,500,700,1000,1200,1400,1600,1700,1800,1900,1950,2000,2020];return candidates.filter(y=>y>=min&&y<=max)}
function position(year,minC,maxC,width){return LEFT_PAD+(coord(Number(year))-minC)/(maxC-minC)*width}
function render(){
 const events=filtered();count.textContent=events.length+" 件";empty.hidden=events.length!==0;
 if(!events.length){axis.innerHTML="";lanesEl.innerHTML="";canvas.style.width="100%";return}
 const years=events.map(e=>Number(e.year)),min=Math.min(...years),max=Math.max(...years);
 const minC=coord(min),maxC=coord(max===min?max+1:max),innerWidth=BASE_WIDTH*scale,width=innerWidth+LEFT_PAD+RIGHT_PAD;
 canvas.style.width=width+"px";
 const ticks=axisTicks(min,max);axis.innerHTML='<div class="axis-line"></div>'+ticks.map(y=>'<div class="axis-tick" style="left:'+position(y,minC,maxC,innerWidth)+'px"><i></i><span>'+(y<0?"紀元前"+Math.abs(y):y===0?"紀元":y)+"</span></div>").join("");
 const groups=[...new Set(events.map(e=>e.region||"その他"))].sort((a,b)=>{const order={"日本":0,"世界":1,"その他":2};return (order[a]??3)-(order[b]??3)||a.localeCompare(b,"ja")});
 const TRACKS=3,TRACK_H=100,LANE_PAD=10,CLUSTER_GAP=10;
 lanesEl.innerHTML=groups.map(group=>{
   const items=events.filter(e=>(e.region||"その他")===group).sort((a,b)=>Number(a.year)-Number(b.year));
   const tracks=Array.from({length:TRACKS},()=>({end:LEFT_PAD,clusters:[]}));
   for(const e of items){
     const x=position(e.year,minC,maxC,innerWidth),left=Math.max(LEFT_PAD,Math.min(width-RIGHT_PAD-CARD_W,x-CARD_W/2));
     let row=tracks.findIndex(t=>left>=t.end+CLUSTER_GAP);
     if(row>=0){
       tracks[row].clusters.push({left,events:[e]});
       tracks[row].end=left+CARD_W;
     }else{
       // If all three rows are occupied, fold the event into the nearest existing cluster.
       let best=null,bestDistance=Infinity;
       tracks.forEach((track,r)=>track.clusters.forEach(cluster=>{
         const distance=Math.abs(cluster.left-left);
         if(distance<bestDistance){bestDistance=distance;best={track,cluster,row:r}}
       }));
       if(best && bestDistance<=CARD_W+CLUSTER_GAP)best.cluster.events.push(e);
       else {
         const rowWithMostRoom=tracks.reduce((bestRow,t,r)=>t.end<tracks[bestRow].end?r:bestRow,0);
         const target=tracks[rowWithMostRoom];
         if(left>=target.end+CLUSTER_GAP){target.clusters.push({left,events:[e]});target.end=left+CARD_W}
         else if(best)best.cluster.events.push(e);
         else {target.clusters.push({left,events:[e]});target.end=left+CARD_W}
       }
     }
   }
   const cards=tracks.flatMap((track,row)=>track.clusters.map(cluster=>{
     const list=cluster.events;
     const first=list[0],hidden=list.slice(1);
     const date=mode==="blank-year"?"年代は？":yearText(first);
     const title=mode==="blank-title"?"この出来事は？":first.title;
     const extra=hidden.length?'<div class="cluster-extra" hidden>'+hidden.map(e=>'<div class="cluster-event"><span class="cluster-date">'+(mode==="blank-year"?"年代は？":esc(yearText(e)))+'</span><strong class="cluster-title">'+(mode==="blank-title"?"この出来事は？":esc(e.title))+'</strong>'+(e.description?'<small>'+esc(e.description)+'</small>':"")+(mode!=="normal"?'<button class="reveal-event" type="button" data-title="'+esc(e.title)+'" data-date="'+esc(yearText(e))+'">答えを見る</button>':"")+'</div>').join("")+'</div><button class="cluster-toggle" type="button" aria-expanded="false">ほか '+hidden.length+' 件を表示</button>':"";
     return '<article class="event-card'+(hidden.length?" has-cluster":"")+'" style="left:'+cluster.left+'px;top:'+(LANE_PAD+row*TRACK_H)+'px"><div class="event-date">'+esc(date)+'</div><h4 class="event-title">'+esc(title)+'</h4>'+(first.description&&mode!=="blank-title"?'<p class="event-description">'+esc(first.description)+'</p>':"")+'<div class="event-meta">'+(first.period?'<span class="tag period-tag">'+esc(first.period)+'</span>':"")+(first.category?'<span class="tag">'+esc(first.category)+'</span>':"")+'</div>'+(mode!=="normal"?'<button class="reveal-event" type="button" data-title="'+esc(first.title)+'" data-date="'+esc(yearText(first))+'">答えを見る</button>':"")+extra+'</article>';
   })).join("");
   return '<section class="lane compact-lane" style="height:'+(LANE_PAD*2+TRACKS*TRACK_H)+'px"><h3 class="lane-label">'+esc(group)+'</h3><div class="lane-rule"></div>'+cards+'</section>';
 }).join("");
 lanesEl.querySelectorAll(".reveal-event").forEach(button=>button.addEventListener("click",()=>{
   const card=button.closest(".event-card,.cluster-event");
   if(mode==="blank-title"){const title=card.querySelector(".event-title,.cluster-title");if(title)title.textContent=button.dataset.title}
   else{const date=card.querySelector(".event-date,.cluster-date");if(date)date.textContent=button.dataset.date}
   button.remove();
 }));
 lanesEl.querySelectorAll(".cluster-toggle").forEach(button=>button.addEventListener("click",()=>{
   const details=button.previousElementSibling,expanded=button.getAttribute("aria-expanded")==="true";
   details.hidden=expanded;button.setAttribute("aria-expanded",String(!expanded));button.textContent=expanded?"ほか "+details.children.length+" 件を表示":"閉じる";
 }));
}
function setMode(next){mode=next;document.querySelectorAll(".mode-button").forEach(b=>{const active=b.dataset.mode===mode;b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active))});render()}
function setZoom(value){scale=Math.max(1,Math.min(3,Number(value)));zoom.value=String(scale);zoomLabel.textContent=Math.round(scale*100)+"%";render()}
document.querySelectorAll(".mode-button").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.mode)));
[search,period,region].forEach(el=>el.addEventListener("input",render));
zoom.addEventListener("input",()=>setZoom(zoom.value));
$("#zoom-out").addEventListener("click",()=>setZoom(scale-.25));$("#zoom-in").addEventListener("click",()=>setZoom(scale+.25));
$("#fit").addEventListener("click",()=>{setZoom(1);scrollArea.scrollTo({left:0,behavior:"smooth"})});
$("#add-form").addEventListener("submit",ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget),year=Number(f.get("year")),title=String(f.get("title")).trim();if(!Number.isFinite(year)||!title)return;userEvents.push({id:"user-"+Date.now(),year,dateLabel:year<0?"紀元前"+Math.abs(year)+"年":year+"年",title,description:String(f.get("description")).trim(),period:String(f.get("period")).trim()||"時代未設定",region:String(f.get("region")),category:"自分で追加"});localStorage.setItem(KEY,JSON.stringify(userEvents));ev.currentTarget.reset();periods();render()});
async function init(){try{const response=await fetch(DATA_URL);if(!response.ok)throw Error("data load failed");baseEvents=await response.json();try{const stored=JSON.parse(localStorage.getItem(KEY)||"[]");userEvents=Array.isArray(stored)?stored:[]}catch{userEvents=[]}periods();setZoom(1.5)}catch(error){timelineError();console.error(error)}}
function timelineError(){lanesEl.textContent="年表データを読み込めませんでした。ローカルサーバー経由で開いてください。"}
init();