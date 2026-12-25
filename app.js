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
// 定数をスリムなカードサイズに合わせる
const CARD_W = 168, CARD_H = 58, GAP = 8, LEFT_PAD = 74, RIGHT_PAD = 90, BASE_WIDTH = 3000;
let selectedEventId = null;

// 詳細パネルをHTMLに自動挿入する（index.htmlを編集しなくても動くように）
const detailPanel = document.createElement("div");
detailPanel.className = "event-detail-panel";
detailPanel.hidden = true;
scrollArea.insertAdjacentElement("afterend", detailPanel);

function showDetail(ev) {
  selectedEventId = ev.id || ev.title + ev.year;
  detailPanel.hidden = false;
  detailPanel.innerHTML = `
    <div>
      <div class="detail-header">
        <span class="detail-date">${esc(yearText(ev))}</span>
        ${ev.region ? `<span class="tag">${esc(ev.region)}</span>` : ""}
        ${ev.period ? `<span class="tag period-tag">${esc(ev.period)}</span>` : ""}
        ${ev.category ? `<span class="tag">${esc(ev.category)}</span>` : ""}
      </div>
      <h3 class="detail-title">${esc(ev.title)}</h3>
      <p class="detail-desc">${ev.description ? esc(ev.description) : "説明文は登録されていません。"}</p>
    </div>
    <button type="button" class="detail-close" id="close-detail">閉じる</button>
  `;
  detailPanel.querySelector("#close-detail").addEventListener("click", () => {
    detailPanel.hidden = true;
    selectedEventId = null;
    lanesEl.querySelectorAll(".event-card.is-selected").forEach(el => el.classList.remove("is-selected"));
  });
}

function render() {
  const events = filtered();
  count.textContent = events.length + " 件";
  empty.hidden = events.length !== 0;
  if (!events.length) {
    axis.innerHTML = "";
    lanesEl.innerHTML = "";
    canvas.style.width = "100%";
    detailPanel.hidden = true;
    return;
  }

  const years = events.map(e => Number(e.year)), min = Math.min(...years), max = Math.max(...years);
  const minC = coord(min), maxC = coord(max === min ? max + 1 : max), innerWidth = BASE_WIDTH * scale, width = innerWidth + LEFT_PAD + RIGHT_PAD;
  canvas.style.width = width + "px";

  const ticks = axisTicks(min, max);
  axis.innerHTML = '<div class="axis-line"></div>' + ticks.map(y => '<div class="axis-tick" style="left:' + position(y, minC, maxC, innerWidth) + 'px"><i></i><span>' + (y < 0 ? "紀元前" + Math.abs(y) : y === 0 ? "紀元" : y) + "</span></div>").join("");

  const groups = [...new Set(events.map(e => e.region || "その他"))].sort((a, b) => {
    const order = { "日本": 0, "世界": 1, "その他": 2 };
    return (order[a] ?? 3) - (order[b] ?? 3) || a.localeCompare(b, "ja");
  });

  const TRACK_H = CARD_H + 8, LANE_PAD = 12;

  lanesEl.innerHTML = groups.map((group, gIdx) => {
    const items = events.filter(e => (e.region || "その他") === group).sort((a, b) => Number(a.year) - Number(b.year));
    const tracks = []; // 各段の右端座標（endX）を保持する配列
    const placed = [];

    for (const e of items) {
      // カードの左端を正確な年代位置に合わせる（右端はみ出しのみ防止）
      const x = position(e.year, minC, maxC, innerWidth);
      const left = Math.max(LEFT_PAD, Math.min(width - RIGHT_PAD - CARD_W, x));

      // 重ならない最初の段を探す
      let row = tracks.findIndex(endX => left >= endX + GAP);
      if (row === -1) {
        row = tracks.length;
        tracks.push(left + CARD_W);
      } else {
        tracks[row] = left + CARD_W;
      }
      placed.push({ event: e, left, row });
    }

    const rowCount = Math.max(1, tracks.length);
    const cards = placed.map(({ event: e, left, row }, idx) => {
      const uid = e.id || e.title + e.year;
      const isHiddenMode = mode !== "normal";
      const date = mode === "blank-year" ? "年代は？" : yearText(e);
      const title = mode === "blank-title" ? "この出来事は？" : e.title;
      const selectedClass = selectedEventId === uid ? " is-selected" : "";
      const hiddenClass = isHiddenMode ? " is-hidden-answer" : "";

      return `<article class="event-card${selectedClass}${hiddenClass}" data-group="${gIdx}" data-idx="${idx}" style="left:${left}px;top:${LANE_PAD + row * TRACK_H}px">
        <div class="event-date">
          <span>${esc(date)}</span>
          ${isHiddenMode ? '<span class="reveal-badge">タップで表示</span>' : ""}
        </div>
        <h4 class="event-title">${esc(title)}</h4>
      </article>`;
    }).join("");

    // 実際の段数に合わせてレーンの高さを自動調整
    const laneHeight = LANE_PAD * 2 + rowCount * TRACK_H;
    return `<section class="lane" style="height:${laneHeight}px"><h3 class="lane-label">${esc(group)}</h3><div class="lane-rule"></div>${cards}</section>`;
  }).join("");

  // カードクリック時の処理（学習モードなら答え表示、通常時は詳細パネル表示）
  const groupedItems = groups.map(g => events.filter(e => (e.region || "その他") === g).sort((a, b) => Number(a.year) - Number(b.year)));
  lanesEl.querySelectorAll(".event-card").forEach(card => {
    card.addEventListener("click", () => {
      const ev = groupedItems[Number(card.dataset.group)][Number(card.dataset.idx)];
      if (!ev) return;

      // 学習モードでまだ隠れている場合は、まずカード上の答えを開く
      if (card.classList.contains("is-hidden-answer")) {
        card.classList.remove("is-hidden-answer");
        card.querySelector(".reveal-badge")?.remove();
        if (mode === "blank-title") card.querySelector(".event-title").textContent = ev.title;
        if (mode === "blank-year") card.querySelector(".event-date span").textContent = yearText(ev);
      }

      // 選択状態を更新して下に詳細を表示
      lanesEl.querySelectorAll(".event-card.is-selected").forEach(el => el.classList.remove("is-selected"));
      card.classList.add("is-selected");
      showDetail(ev);
    });
  });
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
