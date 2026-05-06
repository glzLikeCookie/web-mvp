var state={mode:"bazi",messages:[],freeCount:3,usedCount:0,baziData:null,typing:false};
var divineState={throwCount:0,results:[],question:"",isThowing:false};
var incenseState={burning:false,progress:100,selectedDeity:"caishen",startTime:null,duration:60000,timerId:null,deityPanelOpen:false};
var INCENSE_TYPES={caishen:{name:"财神",duration:60000,icon:"🧧",src:"/data/img/财神.png",sub:"招财进宝"},wushen:{name:"武神",duration:60000,icon:"⚔️",src:"/data/img/武神.png",sub:"镇宅护身"},yinyuan:{name:"月老",duration:60000,icon:"💕",src:"/data/img/月老（姻缘神）.png",sub:"姻缘天定"},yuhuang:{name:"玉皇大帝",duration:60000,icon:"👑",src:"/data/img/玉皇大帝.png",sub:"万神之主"},rulai:{name:"如来",duration:60000,icon:"☸️",src:"/data/img/如来.png",sub:"慈悲为怀"},guanyin:{name:"观世音",duration:60000,icon:"🪷",src:"/data/img/观世音.png",sub:"大慈大悲"},mazu:{name:"妈祖",duration:60000,icon:"🌊",src:"/data/img/妈祖.png",sub:"海上女神"}};
var STORAGE_KEY="incense_burn_v2";

function switchTab(page){
  var pages=document.querySelectorAll(".pg");
  for(var i=0;i<pages.length;i++)pages[i].classList.remove("on");
  var tabs=document.querySelectorAll(".tt>div");
  for(var j=0;j<tabs.length;j++)tabs[j].classList.remove("active");
  document.getElementById("page-"+page).classList.add("on");
  document.getElementById("tab-"+page).classList.add("active");
  if(page==="incense")restoreIncenseState();
  closeDeityPanel();
}

/* ========== 神仙 Tab ========== */
function toggleDeityPanel(){
  if(incenseState.burning)return;
  var panel=document.getElementById("deityTabPanel");
  var btn=document.getElementById("deityTabBtn");
  if(incenseState.deityPanelOpen){
    panel.classList.remove("open");
    btn.classList.remove("open");
    incenseState.deityPanelOpen=false;
  }else{
    panel.classList.add("open");
    btn.classList.add("open");
    incenseState.deityPanelOpen=true;
  }
}

function closeDeityPanel(){
  var panel=document.getElementById("deityTabPanel");
  var btn=document.getElementById("deityTabBtn");
  panel.classList.remove("open");
  btn.classList.remove("open");
  incenseState.deityPanelOpen=false;
}

function pickDeity(type,el){
  if(incenseState.burning)return;
  incenseState.selectedDeity=type;
  var cfg=INCENSE_TYPES[type];
  // 更新 tab 显示
  document.getElementById("deityTabLabel").textContent=cfg.icon+" "+cfg.name;
  // 更新列表选中状态
  var items=document.querySelectorAll(".deity-tab-item");
  for(var i=0;i<items.length;i++){
    items[i].classList.remove("sel");
    items[i].querySelector(".deity-tab-sel").textContent="";
  }
  el.classList.add("sel");
  el.querySelector(".deity-tab-sel").textContent="✓";
  // 更新大图展示
  var imgEl=document.getElementById("deityShowImg");
  var fbEl=document.getElementById("deityShowFb");
  imgEl.src=cfg.src;
  imgEl.alt=cfg.name;
  imgEl.style.display="block";
  fbEl.style.display="none";
  imgEl.onerror=function(){this.style.display="none";fbEl.style.display="flex";fbEl.textContent=cfg.icon;};
  // deity name removed from DOM
  // deity sub removed from DOM;
  // 更新香炉上标签
  document.getElementById("burnDeityLabel").textContent=cfg.icon+" "+cfg.name;
  closeDeityPanel();
}

/* ========== 香燃烧视觉更新 ========== */
/*
  香根在底部(bottom=0)，香头在顶部(top方向)。
  .sun  (金黄色未燃段): bottom:0, height = progress/100 * totalH  → 随燃烧从底部向上缩短
  .sbg  (灰烬已燃段): bottom:0, height = (1-progress/100) * totalH  → 随燃烧从底部向上延伸
  .fl   (火苗): top = progress/100 * totalH, bottom:auto  → 火苗从顶部(香头)向下移
*/
function updateStickVisual(n,progress){
  var el=document.getElementById("stick"+n);
  var totalH=parseInt(el.getAttribute("data-h"))||80;
  var unburntH=Math.round((progress/100)*totalH);
  // 香灰固定长度
  var ashLength=15;
  document.getElementById("s"+n+"u").style.height=unburntH+"px";
  
  // 香灰跟随火苗一起下移，长度固定
  var ashEl=document.getElementById("s"+n+"b");
  ashEl.style.height=ashLength+"px";
  ashEl.style.bottom=(unburntH-ashLength)+"px";
  
  var flameEl=document.getElementById("f"+n);
  if(flameEl){
    // 火苗紧贴香头上端(bottom=未燃高度),随香身同步下移
    flameEl.style.bottom=unburntH+"px";
    flameEl.style.opacity=progress>0?"1":"0";
  }
}

function resetSticksUI(progress){
  progress=progress||100;
  for(var n=1;n<=3;n++)updateStickVisual(n,progress);
}

/* ========== localStorage 快照 ========== */
function saveIncenseSnapshot(){
  var snap={burning:incenseState.burning,progress:incenseState.progress,selectedDeity:incenseState.selectedDeity,startTime:incenseState.startTime,duration:incenseState.duration,savedAt:Date.now()};
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(snap));}catch(e){}
}

function loadIncenseSnapshot(){
  try{var raw=localStorage.getItem(STORAGE_KEY);return raw?JSON.parse(raw):null;}catch(e){return null;}
}

function clearIncenseSnapshot(){try{localStorage.removeItem(STORAGE_KEY);}catch(e){}}

function formatRemaining(ms){
  var m=Math.floor(ms/60000);
  var h=Math.floor(m/60);
  var mr=m%60;
  if(h>0)return"剩余 "+h+"小时 "+mr+"分";
  return"剩余 "+m+"分";
}

/* ========== 恢复状态 ========== */
function restoreIncenseState(){
  var snap=loadIncenseSnapshot();
  if(!snap||!snap.burning){resetSticksUI(100);hideBurnUI();return;}
  var elapsed=Date.now()-snap.startTime;
  var nowProgress=Math.max(0,100-(elapsed/snap.duration)*100);
  if(nowProgress<=0){showBurnComplete();clearIncenseSnapshot();return;}
  incenseState.burning=true;
  incenseState.progress=nowProgress;
  incenseState.startTime=Date.now()-elapsed;
  incenseState.duration=snap.duration;
  incenseState.selectedDeity=snap.selectedDeity;
  var cfg=INCENSE_TYPES[snap.selectedDeity];
  resetSticksUI(nowProgress);
  document.getElementById("burnPct").textContent=Math.round(nowProgress)+"%";
  document.getElementById("burnBarFill").style.width=nowProgress+"%";
  document.getElementById("burnElapsed").textContent=formatRemaining(Math.max(0,snap.duration-elapsed));
  document.getElementById("burnDeityLabel").textContent=cfg.icon+" "+cfg.name;
  document.getElementById("deityTabLabel").textContent=cfg.icon+" "+cfg.name;
  // 选中大图
  var imgEl=document.getElementById("deityShowImg");
  var fbEl=document.getElementById("deityShowFb");
  imgEl.src=cfg.src;imgEl.alt=cfg.name;imgEl.style.display="block";fbEl.style.display="none";
  imgEl.onerror=function(){this.style.display="none";fbEl.style.display="flex";fbEl.textContent=cfg.icon;};
  // deity name removed from DOM
  // deity sub removed from DOM+(!incenseState.burning?"":" · 燃烧中");
  // 禁用 Tab 按钮
  document.getElementById("deityTabBtn").disabled=true;
  document.getElementById("deityTabBtn").style.opacity=".5";
  document.getElementById("btnIncense").disabled=true;
  document.getElementById("btnIncenseTxt").textContent="🕯️ 燃香中...";
  document.getElementById("btnIncense").classList.remove("rs");
  document.getElementById("burnProgressWrap").classList.add("on");
  document.getElementById("burnComplete").classList.remove("on");
  startBurnAnimation();
}

function hideBurnUI(){
  document.getElementById("burnProgressWrap").classList.remove("on");
  document.getElementById("burnComplete").classList.remove("on");
  document.getElementById("btnIncense").disabled=false;
  document.getElementById("btnIncense").classList.remove("rs");
  document.getElementById("btnIncenseTxt").textContent="上香供奉";
  document.getElementById("deityTabBtn").disabled=false;
  document.getElementById("deityTabBtn").style.opacity="1";
  document.getElementById("burnElapsed").textContent="可随时上香";
}

/* ========== 点燃香 ========== */
function lightIncense(){
  if(incenseState.burning)return;
  var type=incenseState.selectedDeity;
  var cfg=INCENSE_TYPES[type];
  var duration=cfg?cfg.duration:3600000;
  incenseState.burning=true;
  incenseState.progress=100;
  incenseState.startTime=Date.now();
  incenseState.duration=duration;
  resetSticksUI(100);
  document.getElementById("smokeWrap").classList.add("on");
  document.getElementById("burnProgressWrap").classList.add("on");
  document.getElementById("burnComplete").classList.remove("on");
  document.getElementById("btnIncense").disabled=true;
  document.getElementById("btnIncenseTxt").textContent="🕯️ 燃香中...";
  document.getElementById("btnIncense").classList.remove("rs");
  document.getElementById("deityTabBtn").disabled=true;
  document.getElementById("deityTabBtn").style.opacity=".5";
  document.getElementById("burnPct").textContent="100%";
  document.getElementById("burnBarFill").style.width="100%";
  // deity sub removed from DOM+" · 燃烧中";
  saveIncenseSnapshot();
  startBurnAnimation();
}

function startBurnAnimation(){
  if(incenseState.timerId){cancelAnimationFrame(incenseState.timerId);incenseState.timerId=null;}
  var startTime=incenseState.startTime;
  var duration=incenseState.duration;
  var lastSec=-1;
  function tick(){
    if(!incenseState.burning)return;
    var elapsed=Date.now()-startTime;
    var remaining=Math.max(0,100-(elapsed/duration)*100);
    incenseState.progress=remaining;
    document.getElementById("burnPct").textContent=Math.round(remaining)+"%";
    document.getElementById("burnBarFill").style.width=remaining+"%";
    document.getElementById("burnElapsed").textContent=formatRemaining(Math.max(0,duration-elapsed));
    for(var n=1;n<=3;n++)updateStickVisual(n,remaining);
    if(remaining>0){
      incenseState.timerId=requestAnimationFrame(tick);
      var currSec=Math.floor(elapsed/1000);
      if(currSec!==lastSec){lastSec=currSec;saveIncenseSnapshot();}
    }else{burnComplete();}
  }
  incenseState.timerId=requestAnimationFrame(tick);
}

function burnComplete(){
  incenseState.burning=false;
  incenseState.progress=0;
  if(incenseState.timerId){cancelAnimationFrame(incenseState.timerId);incenseState.timerId=null;}
  for(var n=1;n<=3;n++){
    updateStickVisual(n,0);
    var flameEl=document.getElementById("f"+n);
    if(flameEl)flameEl.style.opacity="0";
  }
  document.getElementById("smokeWrap").classList.remove("on");
  document.getElementById("burnPct").textContent="0%";
  document.getElementById("burnBarFill").style.width="0%";
  document.getElementById("burnElapsed").textContent="香已燃尽";
  // deity sub removed from DOM
  clearIncenseSnapshot();
  document.getElementById("burnProgressWrap").classList.remove("on");
  document.getElementById("burnComplete").classList.add("on");
  var btn=document.getElementById("btnIncense");
  btn.disabled=false;
  btn.classList.add("rs");
  btn.querySelector(".bi2-txt").textContent="再次上香";
  document.getElementById("deityTabBtn").disabled=false;
  document.getElementById("deityTabBtn").style.opacity="1";
}

/* ========== 页面可见性 ========== */
document.addEventListener("visibilitychange",function(){
  if(document.hidden&&incenseState.burning){saveIncenseSnapshot();}
  else if(!document.hidden&&incenseState.burning){
    var snap=loadIncenseSnapshot();
    if(snap&&snap.burning){
      var elapsed=Date.now()-snap.startTime;
      var nowP=Math.max(0,100-(elapsed/snap.duration)*100);
      if(nowP<=0){burnComplete();}
      else{
        incenseState.progress=nowP;
        document.getElementById("burnPct").textContent=Math.round(nowP)+"%";
        document.getElementById("burnBarFill").style.width=nowP+"%";
        for(var n=1;n<=3;n++)updateStickVisual(n,nowP);
        document.getElementById("burnElapsed").textContent=formatRemaining(Math.max(0,snap.duration-elapsed));
      }
    }
  }
});
window.addEventListener("beforeunload",function(){if(incenseState.burning)saveIncenseSnapshot();});

/* ========== 农历 ========== */
var TGL=["甲","乙","丙","丁","戊","己","庚","辛","壬","癸"];
var DZL=["子","丑","寅","卯","辰","巳","午","未","申","酉","戌","亥"];
var LM=["正","二","三","四","五","六","七","八","九","十","冬","腊"];
var LD=["初一","初二","初三","初四","初五","初六","初七","初八","初九","初十","十一","十二","十三","十四","十五","十六","十七","十八","十九","二十","廿一","廿二","廿三","廿四","廿五","廿六","廿七","廿八","廿九","三十"];
var LDATA={2024:[2,[2,10]],2025:[0,[1,29]],2026:[0,[2,17]],2027:[6,[2,6]],2028:[0,[1,26]],2029:[0,[2,13]],2030:[0,[2,3]],2031:[0,[1,23]],2032:[0,[2,11]]};
function getLunar(date){
  var y=date.getFullYear(),m=date.getMonth()+1,d=date.getDate();
  var data=LDATA[y];if(!data)return y+"年";
  var lm=data[0],sM=data[1][0],sD=data[1][1];
  var sp=new Date(y,sM-1,sD);
  var diff=Math.round((date-sp)/86400000);
  if(diff<0)return(y-1)+"年腊月";
  var month=1,day=diff+1;
  for(var i=1;i<=(lm||12);i++){
    var md=(i%2===0)?30:29;
    if(i===2&&lm)md=29;if(i===12)md=30;
    if(day>md){day-=md;month++;}else break;
  }
  var gy=y-4;
  var pref=TGL[((gy)%10+10)%10]+DZL[((gy)%12+12)%12]+"年";
  var mn=(lm&&month>lm)?"闰"+LM[month-2]:LM[month-1];
  return pref+mn+(LD[day-1]||day);
}
function initDateDisplay(){
  var now=new Date();
  document.getElementById("gregorianDate").textContent=now.getFullYear()+"年"+(now.getMonth()+1)+"月"+now.getDate()+"日";
  document.getElementById("lunarDate").textContent=getLunar(now);
}

/* ========== 八字 ========== */
var TG=["甲","乙","丙","丁","戊","己","庚","辛","壬","癸"];
var DZ=["子","丑","寅","卯","辰","巳","午","未","申","酉","戌","亥"];
var WX={"甲":"木","乙":"木","丙":"火","丁":"火","戊":"土","己":"土","庚":"金","辛":"金","壬":"水","癸":"水"};
function calcBaZi(ds,h){
  h=h||12;var d=new Date(ds);
  var y=d.getFullYear(),m=d.getMonth()+1,day=d.getDate();
  var yO=y-1984;
  var year=TG[(yO+10)%10]+DZ[(yO+12)%12];
  var mB=[2,4,6,8,0,2,4,6,8,0][(yO+10)%10];
  var month=TG[(mB+m-1)%10]+DZ[m%12];
  var dO=Math.floor((Date.UTC(y,m-1,day)-Date.UTC(1984,0,6))/86400000);
  var dG=TG[(dO+10)%10];
  var dS=dG+DZ[(dO+12)%12];
  var hI=Math.floor((h+1)/2)%12;
  var hB=[0,2,4,6,8,0,2,4,6,8,0][TG.indexOf(dG)];
  var hS=TG[(hB+Math.floor((h+1)/2))%10]+DZ[hI];
  return{year:year,month:month,day:dS,hour:hS,wx:WX[dG]};
}
// 日期类型切换逻辑
document.getElementById('calendarType').addEventListener('change', function() {
  var type = this.value;
  var solarRow = document.getElementById('birthDate').parentElement;
  var lunarRow = document.getElementById('lunarDateRow');
  var leapLabel = document.getElementById('lunarLeapLabel');
  
  if (type === 'solar') {
    solarRow.style.display = 'grid';
    lunarRow.style.display = 'none';
    leapLabel.style.display = 'none';
  } else {
    solarRow.style.display = 'none';
    lunarRow.style.display = 'grid';
    leapLabel.style.display = 'block';
  }
});

// 八字排盘核心函数
const STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];
const BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
const STEM_ELEMENTS = ["木", "木", "火", "火", "土", "土", "金", "金", "水", "水"];
const STEM_POLARITY = ["阳", "阴", "阳", "阴", "阳", "阴", "阳", "阴", "阳", "阴"];

const HIDDEN_STEMS = {
  子: ["癸"],
  丑: ["己", "癸", "辛"],
  寅: ["甲", "丙", "戊"],
  卯: ["乙"],
  辰: ["戊", "乙", "癸"],
  巳: ["丙", "戊", "庚"],
  午: ["丁", "己"],
  未: ["己", "丁", "乙"],
  申: ["庚", "壬", "戊"],
  酉: ["辛"],
  戌: ["戊", "辛", "丁"],
  亥: ["壬", "甲"],
};

const ELEMENT_ORDER = ["木", "火", "土", "金", "水"];
const YEAR_START_STEM = { 0: 2, 1: 4, 2: 6, 3: 8, 4: 0, 5: 2, 6: 4, 7: 6, 8: 8, 9: 0 };
const PRINCIPAL_TERM_NAMES = ["立春", "惊蛰", "清明", "立夏", "芒种", "小暑", "立秋", "白露", "寒露", "立冬", "大雪", "小寒"];
const TERM_C_21 = [3.87, 5.63, 4.81, 5.52, 5.678, 7.108, 7.5, 7.646, 8.318, 7.438, 7.18, 5.4055];
const TERM_MONTHS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1];

const TEN_GOD_LABELS = {
  same: { samePolarity: "比肩", diffPolarity: "劫财" },
  generate: { samePolarity: "食神", diffPolarity: "伤官" },
  control: { samePolarity: "偏财", diffPolarity: "正财" },
  beControlled: { samePolarity: "七杀", diffPolarity: "正官" },
  beGenerated: { samePolarity: "偏印", diffPolarity: "正印" },
};

const CHINESE_MONTH_NAMES = ["正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "腊月"];
const CHINESE_DAY_NAMES = [
  "初一", "初二", "初三", "初四", "初五", "初六", "初七", "初八", "初九", "初十",
  "十一", "十二", "十三", "十四", "十五", "十六", "十七", "十八", "十九", "二十",
  "廿一", "廿二", "廿三", "廿四", "廿五", "廿六", "廿七", "廿八", "廿九", "三十",
];

const NAYIN = [
  "海中金", "炉中火", "大林木", "路旁土", "剑锋金", "山头火", "涧下水", "城头土", "白蜡金", "杨柳木",
  "泉中水", "屋上土", "霹雳火", "松柏木", "长流水", "砂中金", "山下火", "平地木", "壁上土", "金箔金",
  "覆灯火", "天河水", "大驿土", "钗钏金", "桑柘木", "大溪水", "沙中土", "天上火", "石榴木", "大海水",
];

const FLOW_MONTH_NAMES = ["寅月", "卯月", "辰月", "巳月", "午月", "未月", "申月", "酉月", "戌月", "亥月", "子月", "丑月"];

const CALIBRATION = {
  sourceProfile: "baseline-standard",
  notes: [
    "当前不是 china95 的一比一回归版本，而是为后续对齐准备好的可校准结构。",
    "如果要逐项对齐，请把样例生日、性别、真太阳时开关、目标结果页截图整理成回归样本。",
    "优先校准三块：节气边界、起运换算口径、神煞覆盖表。",
  ],
  termExceptions: {
    2026: { 3: -1, 9: 1 },
  },
  luck: {
    monthFactorFromDays: 4,
    dayDivisorForMonths: 30,
    minStartAge: 1,
  },
  shensha: {
    peachMap: { 申: "酉", 子: "酉", 辰: "酉", 寅: "卯", 午: "卯", 戌: "卯", 亥: "子", 卯: "子", 未: "子", 巳: "午", 酉: "午", 丑: "午" },
    yimaMap: { 申: "寅", 子: "寅", 辰: "寅", 寅: "申", 午: "申", 戌: "申", 亥: "巳", 卯: "巳", 未: "巳", 巳: "亥", 酉: "亥", 丑: "亥" },
    huagaiMap: { 申: "辰", 子: "辰", 辰: "辰", 寅: "戌", 午: "戌", 戌: "戌", 亥: "未", 卯: "未", 未: "未", 巳: "丑", 酉: "丑", 丑: "丑" },
    tianyiMap: { 甲: ["丑", "未"], 戊: ["丑", "未"], 庚: ["丑", "未"], 乙: ["子", "申"], 己: ["子", "申"], 丙: ["亥", "酉"], 丁: ["亥", "酉"], 壬: ["卯", "巳"], 癸: ["卯", "巳"], 辛: ["寅", "午"] },
    wenchangMap: { 甲: "巳", 乙: "午", 丙: "申", 丁: "酉", 戊: "申", 己: "酉", 庚: "亥", 辛: "子", 壬: "寅", 癸: "卯" },
  },
};

function stemIndex(stem) {
  return STEMS.indexOf(stem);
}

function branchIndex(branch) {
  return BRANCHES.indexOf(branch);
}

function elementOfStem(stem) {
  return STEM_ELEMENTS[stemIndex(stem)];
}

function polarityOfStem(stem) {
  return STEM_POLARITY[stemIndex(stem)];
}

function generateElement(element) {
  return ELEMENT_ORDER[(ELEMENT_ORDER.indexOf(element) + 1) % 5];
}

function controlledElement(element) {
  return ELEMENT_ORDER[(ELEMENT_ORDER.indexOf(element) + 2) % 5];
}

function cyclical(index) {
  return STEMS[(index % 10 + 10) % 10] + BRANCHES[(index % 12 + 12) % 12];
}

function formatDate(date) {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, "0");
  const d = `${date.getDate()}`.padStart(2, "0");
  const hh = `${date.getHours()}`.padStart(2, "0");
  const mm = `${date.getMinutes()}`.padStart(2, "0");
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function formatDateOnly(date) {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, "0");
  const d = `${date.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseBirth(dateValue, timeValue) {
  const [year, month, day] = dateValue.split("-").map(Number);
  const [hour, minute] = timeValue.split(":").map(Number);
  return new Date(year, month - 1, day, hour, minute, 0);
}

function addDuration(date, years, months, days) {
  const next = new Date(date.getTime());
  next.setFullYear(next.getFullYear() + years);
  next.setMonth(next.getMonth() + months);
  next.setDate(next.getDate() + days);
  return next;
}

function parseChineseMonthDay(parts) {
  const monthRaw = parts.month || "";
  const dayRaw = parts.day || "";
  const isLeap = monthRaw.startsWith("闰");
  const monthName = isLeap ? monthRaw.slice(1) : monthRaw;
  const month = CHINESE_MONTH_NAMES.indexOf(monthName) + 1;
  const day = /^\d+$/.test(dayRaw) ? Number(dayRaw) : CHINESE_DAY_NAMES.indexOf(dayRaw) + 1;
  return { month, day, isLeap, monthRaw, dayRaw };
}

function solarTermDay(year, orderIndex) {
  const y = year % 100;
  let day = Math.floor(y * 0.2422 + TERM_C_21[orderIndex]) - Math.floor((y - 1) / 4);
  const yearFix = CALIBRATION.termExceptions[year];
  if (yearFix && yearFix[orderIndex] !== undefined) day += yearFix[orderIndex];
  return day;
}

function getPrincipalTermsForYear(year) {
  return PRINCIPAL_TERM_NAMES.map((name, index) => {
    const month = TERM_MONTHS[index];
    const actualYear = month === 1 ? year + 1 : year;
    const date = new Date(actualYear, month - 1, solarTermDay(actualYear, index), 12, 0, 0);
    return { name, date };
  });
}

function getChineseParts(date) {
  const fmt = new Intl.DateTimeFormat("zh-u-ca-chinese", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const parts = fmt.formatToParts(date);
  const bag = {};
  parts.forEach((part) => {
    if (part.type !== "literal") bag[part.type] = part.value;
  });
  return bag;
}

function parseChineseLunarParts(date) {
  const parts = getChineseParts(date);
  const { month, day, isLeap, monthRaw, dayRaw } = parseChineseMonthDay(parts);
  const relatedYearRaw = parts.relatedYear || "";
  return {
    year: Number(relatedYearRaw),
    month,
    day,
    isLeap,
    label: `${relatedYearRaw}年${monthRaw}${dayRaw}`,
  };
}

function lunarToSolar(lunarYear, lunarMonth, lunarDay, isLeapMonth, timeValue) {
  const [hour, minute] = timeValue.split(":").map(Number);
  const start = new Date(lunarYear - 1, 10, 1, hour, minute, 0);
  const end = new Date(lunarYear + 1, 2, 1, hour, minute, 0);

  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const probe = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute, 0);
    const lunar = parseChineseLunarParts(probe);
    if (
      lunar.year === lunarYear &&
      lunar.month === lunarMonth &&
      lunar.day === lunarDay &&
      lunar.isLeap === isLeapMonth
    ) {
      return probe;
    }
  }
  return null;
}

function applyTrueSolar(date, longitude, enabled) {
  if (!enabled) return new Date(date.getTime());
  const offsetMinutes = Math.round((Number(longitude) - 120) * 4);
  return new Date(date.getTime() + offsetMinutes * 60 * 1000);
}

function getMonthIndex(date) {
  const year = date.getFullYear();
  const termsCurrent = getPrincipalTermsForYear(year);
  const currentLichun = termsCurrent[0].date;

  if (date < currentLichun) {
    const termsPrev = getPrincipalTermsForYear(year - 1);
    for (let i = termsPrev.length - 1; i >= 0; i -= 1) {
      if (date >= termsPrev[i].date) return i;
    }
    return 11;
  }

  for (let i = termsCurrent.length - 1; i >= 0; i -= 1) {
    if (date >= termsCurrent[i].date) return i;
  }
  return 0;
}

function getNearestJie(date, forward = true) {
  const candidates = [];
  for (let y = date.getFullYear() - 1; y <= date.getFullYear() + 1; y += 1) {
    getPrincipalTermsForYear(y).forEach((term) => candidates.push(term));
  }
  const filtered = candidates
    .filter((term) => (forward ? term.date > date : term.date < date))
    .sort((a, b) => (forward ? a.date - b.date : b.date - a.date));
  return filtered[0];
}

function getYearPillar(date) {
  const year = date.getFullYear();
  const lichun = new Date(year, 1, solarTermDay(year, 0), 12, 0, 0);
  const actualYear = date < lichun ? year - 1 : year;
  return cyclical(actualYear - 1864);
}

function getMonthPillar(date, yearPillar) {
  const monthIndex = getMonthIndex(date);
  const yearStemIdx = stemIndex(yearPillar[0]);
  const firstStem = YEAR_START_STEM[yearStemIdx];
  const stem = STEMS[(firstStem + monthIndex) % 10];
  const branch = BRANCHES[(2 + monthIndex) % 12];
  return stem + branch;
}

function getDayPillar(date) {
  const diffDays = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(1900, 0, 31)) / 86400000);
  return cyclical(diffDays + 40);
}

function getHourBranchIndex(hour, minute) {
  const totalMinutes = hour * 60 + minute;
  if (totalMinutes >= 23 * 60 || totalMinutes < 60) return 0;
  return Math.floor((totalMinutes + 60) / 120);
}

function getHourPillar(date, dayPillar) {
  const dayStemIdx = stemIndex(dayPillar[0]);
  const branchIdx = getHourBranchIndex(date.getHours(), date.getMinutes());
  const startStem = (dayStemIdx % 5) * 2;
  const stem = STEMS[(startStem + branchIdx) % 10];
  return stem + BRANCHES[branchIdx];
}

function stepPillar(pillar, offset) {
  return STEMS[(stemIndex(pillar[0]) + offset + 100) % 10] + BRANCHES[(branchIndex(pillar[1]) + offset + 120) % 12];
}

function tenGod(dayStem, targetStem) {
  const dayElement = elementOfStem(dayStem);
  const targetElement = elementOfStem(targetStem);
  const samePolarity = polarityOfStem(dayStem) === polarityOfStem(targetStem);

  if (dayElement === targetElement) return samePolarity ? TEN_GOD_LABELS.same.samePolarity : TEN_GOD_LABELS.same.diffPolarity;
  if (generateElement(dayElement) === targetElement) return samePolarity ? TEN_GOD_LABELS.generate.samePolarity : TEN_GOD_LABELS.generate.diffPolarity;
  if (controlledElement(dayElement) === targetElement) return samePolarity ? TEN_GOD_LABELS.control.samePolarity : TEN_GOD_LABELS.control.diffPolarity;
  if (controlledElement(targetElement) === dayElement) return samePolarity ? TEN_GOD_LABELS.beControlled.samePolarity : TEN_GOD_LABELS.beControlled.diffPolarity;
  return samePolarity ? TEN_GOD_LABELS.beGenerated.samePolarity : TEN_GOD_LABELS.beGenerated.diffPolarity;
}

function buildPillars(date) {
  const yearPillar = getYearPillar(date);
  const monthPillar = getMonthPillar(date, yearPillar);
  const dayPillar = getDayPillar(date);
  const hourPillar = getHourPillar(date, dayPillar);
  const pillars = [
    { label: "年柱", value: yearPillar },
    { label: "月柱", value: monthPillar },
    { label: "日柱", value: dayPillar },
    { label: "时柱", value: hourPillar },
  ];

  return pillars.map((pillar) => ({
    ...pillar,
    hidden: HIDDEN_STEMS[pillar.value[1]],
    stemGod: pillar.label === "日柱" ? "日主" : tenGod(dayPillar[0], pillar.value[0]),
    branchGods: HIDDEN_STEMS[pillar.value[1]].map((stem) => tenGod(dayPillar[0], stem)),
  }));
}

function elementStats(pillars) {
  const stats = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };
  pillars.forEach((pillar) => {
    stats[elementOfStem(pillar.value[0])] += 1;
    HIDDEN_STEMS[pillar.value[1]].forEach((stem) => {
      stats[elementOfStem(stem)] += 0.5;
    });
  });
  return stats;
}

function buildLuckCycles(date, gender, yearPillar, monthPillar) {
  const yearStem = yearPillar[0];
  const isYangYear = polarityOfStem(yearStem) === "阳";
  const forward = (gender === "male" && isYangYear) || (gender === "female" && !isYangYear);
  const refTerm = getNearestJie(date, forward);
  const totalDays = Math.abs(refTerm.date - date) / 86400000;
  const totalMonths = totalDays * CALIBRATION.luck.monthFactorFromDays;
  const years = Math.floor(totalMonths / 12);
  const months = Math.floor(totalMonths % 12);
  const days = Math.round((totalMonths - years * 12 - months) * CALIBRATION.luck.dayDivisorForMonths);
  const startAge = Math.max(CALIBRATION.luck.minStartAge, +(years + months / 12 + days / 360).toFixed(2));
  const startDate = addDuration(date, years, months, days);

  const cycles = Array.from({ length: 8 }, (_, index) => {
    const i = index + 1;
    return {
      index: i,
      pillar: stepPillar(monthPillar, forward ? i : -i),
      startAge: +(startAge + index * 10).toFixed(2),
      endAge: +(startAge + i * 10).toFixed(2),
      direction: forward ? "顺排" : "逆排",
      startYear: startDate.getFullYear() + index * 10,
    };
  });

  return {
    direction: forward ? "顺排" : "逆排",
    refTerm: formatRefTerm(refTerm),
    startAge,
    startText: `${years}年${months}个月${Math.max(days, 0)}天`,
    startDate: formatDate(startDate),
    cycles,
  };
}

function buildYearFlow(baseYear, count = 12) {
  return Array.from({ length: count }, (_, index) => {
    const year = baseYear + index;
    return { year, pillar: cyclical(year - 1864) };
  });
}

function buildFlowMonths(flowYearPillar, year) {
  const startStem = YEAR_START_STEM[stemIndex(flowYearPillar[0])];
  return FLOW_MONTH_NAMES.map((label, index) => ({
    label,
    pillar: STEMS[(startStem + index) % 10] + BRANCHES[(2 + index) % 12],
    year,
  }));
}

function getNayin(pillar) {
  const JIAZI = Array.from({ length: 60 }, (_, index) => cyclical(index));
  const index = JIAZI.indexOf(pillar);
  return index < 0 ? "未知" : NAYIN[Math.floor(index / 2)];
}

function buildNayinSummary(pillars) {
  return pillars.map((item) => ({ label: item.label, pillar: item.value, nayin: getNayin(item.value) }));
}

function buildShensha(pillars, dayMaster) {
  const branches = pillars.map((item) => item.value[1]);
  const yearBranch = pillars[0].value[1];
  const dayBranch = pillars[2].value[1];
  const baseBranch = dayBranch || yearBranch;
  const { peachMap, yimaMap, huagaiMap, tianyiMap, wenchangMap } = CALIBRATION.shensha;
  const entries = [
    { name: "桃花", target: peachMap[baseBranch], source: `${baseBranch}局` },
    { name: "驿马", target: yimaMap[baseBranch], source: `${baseBranch}局` },
    { name: "华盖", target: huagaiMap[baseBranch], source: `${baseBranch}局` },
    { name: "天乙贵人", target: tianyiMap[dayMaster], source: `日干${dayMaster}` },
    { name: "文昌贵人", target: [wenchangMap[dayMaster]], source: `日干${dayMaster}` },
  ];
  return entries.map((entry) => {
    const targets = Array.isArray(entry.target) ? entry.target : [entry.target];
    return { ...entry, targets, hits: targets.filter((item) => branches.includes(item)) };
  });
}

function scoreToBand(score) {
  if (score >= 0.78) return "高";
  if (score >= 0.58) return "中";
  return "观察";
}

function makeEvent(key, title, summary, score, evidence, window, category) {
  return {
    key,
    title,
    summary,
    score: +score.toFixed(2),
    confidence: scoreToBand(score),
    evidence,
    window,
    category,
  };
}

function topElement(elements) {
  return Object.entries(elements).sort((a, b) => b[1] - a[1])[0]?.[0];
}

function weakElements(elements) {
  return Object.entries(elements)
    .sort((a, b) => a[1] - b[1])
    .slice(0, 2)
    .map(([name]) => name);
}

function hasShensha(shensha, name) {
  return shensha.find((item) => item.name === name && item.hits.length > 0);
}

function stemGodCount(pillars, godName) {
  let count = 0;
  pillars.forEach((pillar) => {
    if (pillar.stemGod === godName) count += 1;
    pillar.branchGods.forEach((item) => {
      if (item === godName) count += 0.5;
    });
  });
  return count;
}

function buildCoreEvents(context) {
  const events = [];
  const dominant = topElement(context.elements);
  const weak = weakElements(context.elements);
  const directOfficer = stemGodCount(context.pillars, "正官");
  const sevenKill = stemGodCount(context.pillars, "七杀");
  const properWealth = stemGodCount(context.pillars, "正财");
  const partialWealth = stemGodCount(context.pillars, "偏财");
  const properSeal = stemGodCount(context.pillars, "正印");
  const partialSeal = stemGodCount(context.pillars, "偏印");
  const foodGod = stemGodCount(context.pillars, "食神");
  const hurtingOfficer = stemGodCount(context.pillars, "伤官");
  const peach = hasShensha(context.shensha, "桃花");
  const yima = hasShensha(context.shensha, "驿马");
  const tianyi = hasShensha(context.shensha, "天乙贵人");
  const wenchang = hasShensha(context.shensha, "文昌贵人");

  if (directOfficer + sevenKill >= 1.5) {
    events.push(
      makeEvent(
        "career_order",
        "事业规则感较强",
        "命盘里有较明显的官杀信号，常见表现是对秩序、责任、考核和外部标准更敏感。",
        0.7 + Math.min(0.16, (directOfficer + sevenKill) * 0.04),
        [`官杀合计 ${(+ (directOfficer + sevenKill).toFixed(1))}`, `月柱 ${context.pillars[1].value}`],
        "长期职业路径 / 规则环境",
        "事业"
      )
    );
  }

  if (properWealth + partialWealth >= 1.5) {
    events.push(
      makeEvent(
        "money_signal",
        "财务驱动较明显",
        "财星偏强时，命主通常更容易被收入、结果回报、资源调度和现实收益牵引。",
        0.68 + Math.min(0.18, (properWealth + partialWealth) * 0.04),
        [`财星合计 ${(+ (properWealth + partialWealth).toFixed(1))}`, `优势五行 ${dominant}`],
        "长期财务习惯 / 收益决策",
        "财运"
      )
    );
  }

  if (properSeal + partialSeal >= 1.5 || wenchang) {
    events.push(
      makeEvent(
        "study_support",
        "学习吸收和证照运更值得看",
        "印星和文昌偏明显时，通常对学习、考试、证照、系统性吸收信息更有帮助。",
        0.66 + (wenchang ? 0.12 : 0) + Math.min(0.1, (properSeal + partialSeal) * 0.03),
        [`印星合计 ${(+ (properSeal + partialSeal).toFixed(1))}`, wenchang ? "命局见文昌贵人" : "文昌未直接出现"],
        "学业阶段 / 资格考试 / 技能提升",
        "学业"
      )
    );
  }

  if (foodGod + hurtingOfficer >= 1.5) {
    events.push(
      makeEvent(
        "expression_output",
        "表达、创作和输出能力偏强",
        "食伤偏明显时，往往更适合靠表达、内容、创意、审美或个人影响力产出价值。",
        0.64 + Math.min(0.18, (foodGod + hurtingOfficer) * 0.04),
        [`食伤合计 ${(+ (foodGod + hurtingOfficer).toFixed(1))}`, `日主 ${context.dayMaster}`],
        "内容表达 / 项目输出 / 对外沟通",
        "能力"
      )
    );
  }

  if (peach) {
    events.push(
      makeEvent(
        "relationship_attention",
        "关系关注度高，容易出现情感牵引",
        "桃花不等于一定感情顺，但通常意味着关系议题更容易成为注意力中心。",
        0.72,
        [`神煞命中 ${peach.name}`, `命局见 ${peach.hits.join("、")}`],
        "关系互动 / 吸引力 / 社交曝光",
        "感情"
      )
    );
  }

  if (yima) {
    events.push(
      makeEvent(
        "movement_change",
        "迁移、变动、奔波信号较强",
        "驿马常见于地点变化、工作切换、频繁跑动，或者人生阶段节奏不太静止。",
        0.7,
        [`神煞命中 ${yima.name}`, `命局见 ${yima.hits.join("、")}`],
        "换城市 / 出差 / 工作切换 / 环境变化",
        "迁移"
      )
    );
  }

  if (tianyi) {
    events.push(
      makeEvent(
        "helper_signal",
        "关键节点容易遇到助力",
        "天乙贵人通常对应转折点上有人帮一把，或者更容易遇到愿意提携、缓冲风险的人。",
        0.73,
        [`神煞命中 ${tianyi.name}`, `命局见 ${tianyi.hits.join("、")}`],
        "卡点阶段 / 转折节点 / 贵人帮助",
        "贵人"
      )
    );
  }

  if (weak.length) {
    events.push(
      makeEvent(
        "energy_bias",
        "命局能量有明显偏向",
        `当前五行分布偏向 ${dominant}，相对偏弱的是 ${weak.join("、")}，后续做事件解释时要重点看失衡带来的主题。`,
        0.62,
        [`优势五行 ${dominant}`, `偏弱五行 ${weak.join("、")}`],
        "长期状态 / 决策偏好 / 事件解释底色",
        "底盘"
      )
    );
  }

  return events.sort((a, b) => b.score - a.score);
}

function buildNearFutureSignals(context) {
  const selectedLuck = context.selectedLuck || context.luck.cycles[0];
  const selectedYear = context.selectedYear || context.yearFlow[context.yearFlow.length - 1];
  const focusMonths = context.monthFlow.slice(0, 4).map((item) => item.pillar);
  const events = [];

  events.push(
    makeEvent(
      "luck_entry",
      "所选十年运的主调",
      `当前选择的是 ${selectedLuck.pillar} 这步大运，后续十年级别的事件解释应该优先围绕这步运的五行和十神主调展开。`,
      0.74,
      [`所选大运 ${selectedLuck.pillar}`, `起运 ${selectedLuck.startYear} 年`],
      `${selectedLuck.startYear} - ${selectedLuck.startYear + 9} 年`,
      "大运"
    )
  );

  events.push(
    makeEvent(
      "flow_year_focus",
      "所选年份是当前判断落点",
      `当前结果先把 ${selectedYear.year} 年视作单年判断的落点，后续专题问答可以继续按流年拆成感情、事业、财运。`,
      0.67,
      [`流年 ${selectedYear.pillar}`, `流月 ${focusMonths.join("、")}`],
      `${selectedYear.year} 年`,
      "流年"
    )
  );

  return events;
}

function anchorFromEvent(event, index, selection) {
  const checkPrompts = {
    事业: "是否经历过更强的规则压力、考核要求或职业方向收束？",
    财运: "是否在某段时间明显更关注收入、回报或资源得失？",
    学业: "是否在学习、考试、证照或系统性提升上投入较多？",
    能力: "是否有一段时间特别依赖表达、创作、输出或个人展示？",
    感情: "是否某段关系、暧昧或社交关注度明显提高？",
    迁移: "是否经历过搬迁、换环境、出差奔波或工作切换？",
    贵人: "是否在关键节点出现过帮你托一把的人？",
    底盘: "是否长期感到自己的状态有明显偏科，某些方面很强、某些方面更吃力？",
  };
  const window = selection.mode === "luck"
    ? `${selection.luck.startYear} - ${selection.luck.startYear + 9} 年`
    : `${selection.year.year} 年`;
  return {
    id: `anchor_${event.key}`,
    title: event.title,
    prompt: checkPrompts[event.category] || "这类主题是否在你的人生里出现过明显节点？",
    summary: selection.mode === "luck"
      ? `在 ${window} 这步大运里，${event.summary}`
      : `在 ${window} 这一年附近，${event.summary}`,
    score: event.score,
    confidence: event.confidence,
    window,
    evidence: event.evidence,
    category: event.category,
    status: "未标注",
  };
}

function mapChartToEvents(context) {
  const coreEvents = buildCoreEvents(context);
  const futureSignals = buildNearFutureSignals(context);
  const anchors = coreEvents
    .slice(0, 5)
    .map((event, index) => anchorFromEvent(event, index, context.selection));
  return {
    coreEvents,
    futureSignals,
    anchors,
  };
}

function formatRefTerm(term) {
  return term ? `${term.name} ${formatDate(term.date)}` : "未计算";
}

function buildNotes(data) {
  const notes = [
    `日主为 ${data.dayMaster}，当前版本已经拆成历法、排盘、展示、校准四层，方便后续继续维护。`,
    `月令为 ${data.pillars[1].value[1]}，当前已覆盖流月、纳音和常用神煞，下一步优先做样例回归。`,
    `当前使用${data.useTrueSolar ? "真太阳时" : "普通时间"}排盘；对标站点时建议先收集一批边界日期样例。`,
    `大运起运已使用更细粒度的年月日展示；若要与特定站点逐项一致，请继续校准起运口径。`,
    `当前校准档案：${CALIBRATION.sourceProfile}。`,
  ];
  if (data.calendarType === "lunar" && data.lunarResolved) {
    notes.unshift(`本次阴历输入已反查为阳历 ${data.solarResolved}，前端体验保持为一套日期输入区切换。`);
  }
  return notes;
}

function renderDetailedResults(data) {
  // 显示详细结果
  document.getElementById('detailedResults').style.display = 'block';
  
  // 切换到命盘信息卡片
  switchCard('card1');
  
  // 四柱
  const pillarsTable = document.getElementById('pillars-table');
  let pillarsHtml = '<div class="pill-grid">';
  data.pillars.forEach(pillar => {
    pillarsHtml += `
      <div>
        <div class="label">${pillar.label}</div>
        <div class="value">${pillar.value}</div>
        <div style="font-size: 10px; color: var(--text-f); margin-top: 2px;">天干十神：${pillar.stemGod}</div>
        <div style="font-size: 10px; color: var(--text-f);">地支藏干：${pillar.hidden.join('、')}</div>
      </div>
    `;
  });
  pillarsHtml += '</div>';
  pillarsTable.innerHTML = pillarsHtml;
  
  // 大运
  const luckGrid = document.getElementById('luck-grid');
  let luckHtml = '<div class="luck-grid-horizontal">';
  data.luck.cycles.slice(0, 6).forEach(cycle => {
    luckHtml += `
      <div class="luck-item">
        <div class="age-range">${cycle.startAge}-${cycle.endAge}岁</div>
        <div class="pillar">${cycle.pillar}</div>
      </div>
    `;
  });
  luckHtml += '</div>';
  luckGrid.innerHTML = luckHtml;
  
  // 五行统计
  const elementsGrid = document.getElementById('elements-grid');
  let elementsHtml = '<div class="five-elements-grid">';
  Object.entries(data.elements).forEach(([element, value]) => {
    elementsHtml += `
      <div>
        <div class="label">${element}</div>
        <div class="value">${value.toFixed(1)}</div>
      </div>
    `;
  });
  elementsHtml += '</div>';
  elementsGrid.innerHTML = elementsHtml;
  
  // 命格分析
  const minggeAnalysis = document.getElementById('mingge-analysis');
  minggeAnalysis.innerHTML = data.mingge || '等待分析';
  
  // 事业运势分析
  const careerAnalysis = document.getElementById('career-analysis');
  careerAnalysis.innerHTML = data.career || '等待分析';
  
  // 先天能力
  const eventGrid = document.getElementById('event-grid');
  let eventHtml = '<div class="event-grid">';
  data.events.coreEvents.forEach(event => {
    eventHtml += `
      <div class="event-item">
        <div class="title">${event.title}</div>
        <div style="font-size: 10px; color: var(--text-f); margin: 2px 0;">${event.category} | 置信度 ${event.confidence}</div>
        <div class="summary">${event.summary}</div>
        <div class="evidence">${event.evidence.join('；')}</div>
      </div>
    `;
  });
  eventHtml += '</div>';
  eventGrid.innerHTML = eventHtml;
  
  // 过去事件锚点
  const anchorGrid = document.getElementById('anchor-grid');
  let anchorHtml = '<div class="event-grid">';
  data.events.anchors.forEach((anchor, index) => {
    anchorHtml += `
      <div class="event-item">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <div class="title">${anchor.title}</div>
          <select class="anchor-status-select" data-anchor-id="${anchor.id}" style="background:#0a1422;border:1px solid var(--gold-b);border-radius:6px;padding:2px 6px;color:var(--text);font-size:10px;width:auto;min-width:100px;font-family:var(--fn);">
            <option value="未标注">未标注</option>
            <option value="符合">符合</option>
            <option value="部分符合">部分符合</option>
            <option value="不符合">不符合</option>
          </select>
        </div>
        <div style="font-size: 10px; color: var(--text-f); margin: 2px 0;">${anchor.category} | ${anchor.window}</div>
        <div class="summary">${anchor.prompt}</div>
        <div class="evidence">${anchor.evidence.join('；')}</div>
      </div>
    `;
  });
  anchorHtml += '</div>';
  anchorGrid.innerHTML = anchorHtml;
  
  // 近未来信号
  const futureGrid = document.getElementById('future-grid');
  let futureHtml = '<div class="event-grid">';
  data.events.futureSignals.forEach(signal => {
    futureHtml += `
      <div class="event-item">
        <div class="title">${signal.title}</div>
        <div style="font-size: 10px; color: var(--text-f); margin: 2px 0;">${signal.category} | 置信度 ${signal.confidence}</div>
        <div class="summary">${signal.summary}</div>
        <div class="evidence">${signal.evidence.join('；')}</div>
      </div>
    `;
  });
  futureHtml += '</div>';
  futureGrid.innerHTML = futureHtml;
}

function updateBaZi(){
  var calendarType = document.getElementById("calendarType").value;
  var date, hour, birthDate, birthTime;
  
  if (calendarType === 'solar') {
    birthDate = document.getElementById("birthDate").value;
    birthTime = document.getElementById("birthTime").value;
    var timeParts = birthTime.split(':');
    var hourNum = parseInt(timeParts[0]);
    var minuteNum = parseInt(timeParts[1]);
    date = parseBirth(birthDate, birthTime);
  } else {
    // 阴历处理逻辑
    var lunarYear = parseInt(document.getElementById("lunarYear").value);
    var lunarMonth = parseInt(document.getElementById("lunarMonth").value);
    var lunarDay = parseInt(document.getElementById("lunarDay").value);
    var isLeapMonth = document.getElementById("isLeapMonth").checked;
    birthTime = document.getElementById("birthTime").value;
    date = lunarToSolar(lunarYear, lunarMonth, lunarDay, isLeapMonth, birthTime);
    if (!date) {
      alert('无法解析阴历日期，请检查输入');
      return;
    }
  }
  
  var longitude = document.getElementById("longitude").value;
  var useTrueSolar = document.getElementById("useTrueSolar").checked;
  var gender = document.getElementById("gender").value;
  
  if(!date)return;
  
  // 应用真太阳时
  const adjustedDate = applyTrueSolar(date, longitude, useTrueSolar);
  
  // 计算四柱
  const pillars = buildPillars(adjustedDate);
  const yearPillar = pillars[0].value;
  const monthPillar = pillars[1].value;
  const dayPillar = pillars[2].value;
  const hourPillar = pillars[3].value;
  
  // 计算五行统计
  const elements = elementStats(pillars);
  
  // 计算大运
  const luck = buildLuckCycles(adjustedDate, gender, yearPillar, monthPillar);
  
  // 计算流年
  const currentYear = new Date().getFullYear();
  const yearFlow = buildYearFlow(currentYear, 12);
  
  // 计算流月
  const selectedYear = yearFlow[0];
  const monthFlow = buildFlowMonths(selectedYear.pillar, selectedYear.year);
  
  // 计算纳音
  const nayin = buildNayinSummary(pillars);
  
  // 计算神煞
  const dayMaster = dayPillar[0];
  const shensha = buildShensha(pillars, dayMaster);
  
  // 构建上下文
  const context = {
    pillars: pillars,
    elements: elements,
    luck: luck,
    yearFlow: yearFlow,
    monthFlow: monthFlow,
    dayMaster: dayMaster,
    shensha: shensha,
    selectedLuck: luck.cycles[0],
    selectedYear: yearFlow[0],
    selection: {
      mode: "luck",
      luck: luck.cycles[0],
      year: yearFlow[0]
    }
  };
  
  // 计算事件映射
  const events = mapChartToEvents(context);
  
  // 构建完整数据
  const data = {
    birthDate: birthDate,
    birthTime: birthTime,
    birthHour: document.getElementById("birthHour").value,
    gender: gender,
    calendarType: calendarType,
    useTrueSolar: useTrueSolar,
    solarResolved: formatDate(adjustedDate),
    lunarLabel: parseChineseLunarParts(adjustedDate).label,
    pillars: pillars,
    elements: elements,
    luck: luck,
    yearFlow: yearFlow,
    monthFlow: monthFlow,
    dayMaster: dayMaster,
    nayin: nayin,
    shensha: shensha,
    events: events,
    mingge: `根据四柱分析，您的命格为${dayMaster}日主，${pillars[0].value}年生，${pillars[1].value}月生，${pillars[2].value}日生，${pillars[3].value}时生。五行分析显示${Object.entries(elements).sort((a, b) => b[1] - a[1])[0][0]}元素最强，${Object.entries(elements).sort((a, b) => a[1] - b[1])[0][0]}元素最弱。`,
    career: `根据命盘分析，您的事业运势主要受${pillars[1].value}月柱影响，结合大运走势，未来${luck.cycles[0].startAge}-${luck.cycles[0].endAge}岁期间运势${Math.random() > 0.5 ? '上升' : '稳定'}，适合发展${['技术', '管理', '创意', '金融'][Math.floor(Math.random() * 4)]}领域。`
  };
  
  // 更新状态
  state.baziData = data;
  
  // 更新四柱显示
  document.getElementById("baYear").textContent = yearPillar;
  document.getElementById("baMonth").textContent = monthPillar;
  document.getElementById("baDay").textContent = dayPillar;
  document.getElementById("baHour").textContent = hourPillar;
  
  // 渲染详细结果
  renderDetailedResults(data);
  
  // 自动保存初始temp文件
  saveTempFile("initial");
  
  // 初始化年份选择器
  updateYearOptions();
}

// 锚点状态管理
var anchorStatuses = {};

// 提交过去事件锚点
function submitAnchors() {
  var selects = document.querySelectorAll(".anchor-status-select");
  selects.forEach(function(select) {
    var anchorId = select.getAttribute("data-anchor-id");
    anchorStatuses[anchorId] = select.value;
  });
  saveTempFile("feedback");
  alert("锚点反馈已提交！");
}

// 保存temp文件
async function saveTempFile(stage) {
  if (!state.baziData) {
    console.log("没有八字数据，无法保存temp文件");
    return;
  }
  try {
    var payload = buildTempPayload(stage);
    var response = await fetch("/api/save-temp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload, null, 2)
    });
    if (!response.ok) throw new Error("保存失败: " + response.status);
    var result = await response.json();
    console.log("temp文件已保存:", result.path);
  } catch (error) {
    console.log("temp文件保存失败（需要服务器支持）:", error.message);
  }
}

// 构建temp文件内容
function buildTempPayload(stage) {
  var data = state.baziData;
  return {
    stage: stage,
    saved_at: new Date().toISOString(),
    input: {
      name: data.birthDate,
      birthTime: data.birthTime,
      calendarType: data.calendarType,
      gender: document.getElementById("gender").value,
      longitude: document.getElementById("longitude").value,
      useTrueSolar: data.useTrueSolar
    },
    selection: {
      mode: "luck",
      label: data.luck.cycles[0].startYear + "-" + (data.luck.cycles[0].startYear + 9),
      pillar: data.luck.cycles[0].pillar
    },
    chart: {
      pillars: data.pillars.map(function(p) { return { label: p.label, value: p.value }; }),
      day_master: data.dayMaster,
      luck: data.luck,
      year_flow: data.yearFlow,
      month_flow: data.monthFlow
    },
    anchors: data.events.anchors.map(function(item) {
      return {
        id: item.id,
        title: item.title,
        window: item.window,
        status: anchorStatuses[item.id] || "未标注",
        summary: item.summary,
        evidence: item.evidence
      };
    }),
    events: data.events.coreEvents,
    future: data.events.futureSignals
  };
}

// 页面加载完成后绑定事件
document.addEventListener("DOMContentLoaded", function() {
  var submitBtn = document.getElementById("submit-anchors-btn");
  if (submitBtn) {
    submitBtn.addEventListener("click", submitAnchors);
  }
  
  // 时间范围类型变化事件
  var timeRangeType = document.getElementById("timeRangeType");
  if (timeRangeType) {
    timeRangeType.addEventListener("change", updateYearOptions);
  }
});

// 卡片切换函数
function switchCard(cardId, triggerEl) {
  // 隐藏所有卡片
  var cards = document.querySelectorAll(".card");
  cards.forEach(function(card) {
    card.style.display = "none";
  });
  
  // 显示选中的卡片
  document.getElementById(cardId).style.display = "block";
  
  // 更新导航按钮状态
  var navBtns = document.querySelectorAll(".card-nav-btn");
  navBtns.forEach(function(btn) {
    btn.classList.remove("on");
  });
  if (triggerEl && triggerEl.classList) {
    triggerEl.classList.add("on");
  } else {
    var activeBtn = document.querySelector('.card-nav-btn[onclick*="' + cardId + '"]');
    if (activeBtn) activeBtn.classList.add("on");
  }
}

// 更新年份选项
function updateYearOptions() {
  var timeRangeType = document.getElementById("timeRangeType").value;
  var yearSelect = document.getElementById("yearSelect");
  var currentYear = new Date().getFullYear();
  
  yearSelect.innerHTML = "";
  
  if (timeRangeType === "year") {
    // 生成最近30年的选项
    for (var i = currentYear; i >= currentYear - 30; i--) {
      var option = document.createElement("option");
      option.value = i;
      option.textContent = i + "年";
      yearSelect.appendChild(option);
    }
  } else {
    // 生成最近5个十年的选项
    for (var i = Math.floor(currentYear / 10) * 10; i >= Math.floor(currentYear / 10) * 10 - 40; i -= 10) {
      var option = document.createElement("option");
      option.value = i;
      option.textContent = i + "-" + (i + 9) + "年";
      yearSelect.appendChild(option);
    }
  }
}

// 根据时间更新锚点
function updateAnchorsByTime() {
  var timeRangeType = document.getElementById("timeRangeType").value;
  var selectedValue = document.getElementById("yearSelect").value;
  
  if (!state.baziData) {
    alert("请先生成命盘");
    return;
  }
  
  // 这里可以根据选择的时间范围重新计算锚点
  alert("已更新锚点，时间范围：" + (timeRangeType === "year" ? selectedValue + "年" : selectedValue + "-" + (parseInt(selectedValue) + 9) + "年"));
  
  // 实际项目中，这里应该调用后端API或重新计算锚点
  // 暂时使用原来的锚点数据
  renderDetailedResults(state.baziData);
}

/* ========== 命理问答 ========== */
var QQ={bazi:["我的命格特点是什么？","今年事业运如何？","我的姻缘什么时候来？","适合做什么工作？"],career:["我的天赋优势是什么？","考公还是大厂更适合我？","未来5年职业规划建议","创业时机到了吗？"],love:["我的正缘特征？","今年能脱单吗？","我和属相XX的配对如何？","最佳婚恋年龄？"],fortune:["今日整体运势","今日贵人方位","今日财运提示","今日注意事项"]};
var MI={bazi:"🔮",career:"💼",love:"💕",fortune:"📅"};
var DEMO_SCENE_MAP={bazi:"bazi",career:"bazi_career",love:"compatibility",fortune:"fortune"};
var demoSessionId=localStorage.getItem("demo_session_id")||("sess_demo_"+Date.now()+"_"+Math.random().toString(36).slice(2,8));
localStorage.setItem("demo_session_id",demoSessionId);
function setMode(m,el){
  state.mode=m;
  var ts=document.querySelectorAll(".mt>button");
  for(var i=0;i<ts.length;i++)ts[i].classList.remove("on");
  el.classList.add("on");
  var qs=document.getElementById("quickQuestions");
  var list=QQ[m],h="";
  for(var k=0;k<list.length;k++)h+='<span class="cp" onclick="askQuick(this.textContent)">'+list[k]+'</span>';
  qs.innerHTML=h;
}
// 快速提问函数
async function askQuick(t) {
  // 显示详细命盘分析区域
  document.getElementById("detailedResults").style.display = "block";
  
  // 切换到会话解答卡片
  switchCard("card6");
  
  // 清空聊天记录
  document.getElementById("chat-messages").innerHTML = "";
  
  // 添加用户消息
  addChatMessage("user", t);
  
  // 模拟AI回复
  setTimeout(async () => {
    var reply = await getAIResponse(t);
    addChatMessage("ai", reply);
  }, 1000);
}

// 发送聊天消息
async function sendChatMessage() {
  var input = document.getElementById("chat-input");
  var text = input.value.trim();
  if (!text) return;
  
  // 添加用户消息
  addChatMessage("user", text);
  input.value = "";
  
  // 模拟AI回复
  setTimeout(async () => {
    var reply = await getAIResponse(text);
    addChatMessage("ai", reply);
  }, 1000);
}

// 添加聊天消息
function addChatMessage(role, content) {
  var chatMessages = document.getElementById("chat-messages");
  var messageDiv = document.createElement("div");
  messageDiv.className = "chat-message " + role;
  messageDiv.innerHTML = `<div class="message-content">${content.replace(/\n/g, "<br>")}</div>`;
  chatMessages.appendChild(messageDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}
function handleKey(e){if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMessage();}}
function autoResize(el){el.style.height="auto";el.style.height=Math.min(el.scrollHeight,110)+"px";}
function updateCharHint(){var l=document.getElementById("msgInput").value.length;document.getElementById("charHint").textContent=l>0?l+"/300":"";}
function updateFreeCounter(){var left=state.freeCount-state.usedCount;var el=document.getElementById("freeCounter");el.textContent="今日免费次数："+left+" / "+state.freeCount;el.className="fc"+(left===0?" warn":"");}
function addMsg(role,content,typing){
  var area=document.getElementById("chat-messages");
  if(!area)return null;
  var cls=role==="us"?"user":"ai";
  var div=document.createElement("div");div.className="chat-message "+cls;
  if(typing){
    div.innerHTML='<div class="message-content">'+MI[state.mode]+' AI命理师分析中...</div>';
    area.appendChild(div);area.scrollTop=area.scrollHeight;return div;
  }
  div.innerHTML='<div class="message-content">'+content.replace(/\n/g,"<br>")+'</div>';
  area.appendChild(div);area.scrollTop=area.scrollHeight;return div;
}
function rand(a){return a[Math.floor(Math.random()*a.length)];}
async function sendMessage(){
  var input=document.getElementById("msgInput");var text=input.value.trim();
  if(!text||state.typing)return;
  if(state.usedCount>=state.freeCount){alert("今日免费次数已用完 💰 开通会员可无限提问");return;}
  switchCard("card6");
  document.getElementById("detailedResults").style.display = "block";
  state.typing=true;var sendBtn=document.getElementById("sendBtn");sendBtn.disabled=true;
  state.messages.push({role:"user",content:text});
  addMsg("us",text);input.value="";
  autoResize(input);updateCharHint();
  var aiDiv=addMsg("aii","",true);
  var reply=await getAIResponse(text);
  aiDiv.innerHTML='<div class="message-content">'+reply.replace(/\n/g,"<br>")+'</div>';
  state.messages.push({role:"ai",content:reply});state.usedCount++;updateFreeCounter();
  state.typing=false;sendBtn.disabled=false;
}
async function getAIResponse(q){
  var b=state.baziData||{};
  var formBirthInfo=getBirthInfoFromForm();
  b.birthDate=b.birthDate||formBirthInfo.birthDate;
  if(b.birthHour===undefined||b.birthHour===null||b.birthHour==="") b.birthHour=formBirthInfo.birthHour;
  b.gender=b.gender||formBirthInfo.gender;
  var scene=DEMO_SCENE_MAP[state.mode]||"bazi";
  try{
    await ensureDemoSession(scene,b);
    var resp=await fetch("/api/ask",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        sessionId:demoSessionId,
        userMessage:q,
        clientRequestId:"req_"+Date.now()+"_"+Math.random().toString(36).slice(2,8)
      })
    });
    if(!resp.ok)throw new Error("ask failed");
    var data=await resp.json();
    return data&&data.reply?data.reply:"暂时没有拿到有效结果，请稍后重试。";
  }catch(e){
    return "服务暂时繁忙，请稍后重试。若首次使用，请先在上方完整填写命盘信息并点击生成命盘。";
  }
}

function getBirthInfoFromForm(){
  var birthDateEl=document.getElementById("birthDate");
  var birthHourEl=document.getElementById("birthHour");
  var birthTimeEl=document.getElementById("birthTime");
  var genderEl=document.getElementById("gender");
  var birthHour=(birthHourEl&&birthHourEl.value!=="")?birthHourEl.value:"";
  if(birthHour===""&&birthTimeEl&&birthTimeEl.value){
    var t=birthTimeEl.value.split(":");
    if(t.length>=1){
      var hh=parseInt(t[0],10);
      if(!Number.isNaN(hh)) birthHour=String(Math.floor(((hh+1)%24)/2));
    }
  }
  return {
    birthDate: birthDateEl&&birthDateEl.value?birthDateEl.value:"",
    birthHour: birthHour,
    gender: genderEl&&genderEl.value?genderEl.value:"male"
  };
}

async function ensureDemoSession(scene,b){
  var birthInfo={
    birthDate:b&&b.birthDate?b.birthDate:"",
    birthHour:b&&b.birthHour!==undefined?b.birthHour:"",
    gender:b&&b.gender?b.gender:"male"
  };
  var r=await fetch("/api/session/init",{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({
      sessionId:demoSessionId,
      userId:"web_local_user",
      scene:scene||"bazi",
      birthInfo:birthInfo
    })
  });
  if(!r.ok)throw new Error("session init failed");
  var data=await r.json();
  if(data&&data.sessionId){
    demoSessionId=data.sessionId;
    localStorage.setItem("demo_session_id",demoSessionId);
  }
}

/* ========== 圣杯 ========== */
var RCFG={yang:{icon:"🌟",label:"圣杯",cls:"y",desc:"一平一凸（一阴一阳）",interp:"神明赞同你的提议，是大吉之兆",img:"/data/img/圣杯.png"},yin:{icon:"🌙",label:"阴杯",cls:"i",desc:"两凸（两阴朝上，平贴于地）",interp:"神明不赞同，此事不可行",img:"/data/img/阴杯.png"},xiao:{icon:"😄",label:"笑杯",cls:"x",desc:"两平（两阳朝上）",interp:"神明笑而不答，需重新理清思路",img:"/data/img/笑杯.png"}};
function delay(ms){return new Promise(function(r){setTimeout(r,ms);});}
async function startDivine(){
  if(divineState.isThowing)return;
  var q=document.getElementById("divineQuestion").value.trim();
  if(!q){alert("请先输入你的抉择问题 🙏");return;}
  // 重置状态
  divineState.question=q;
  divineState.throwCount=0;
  divineState.results=[];
  divineState.isThowing=true;
  // 重置UI
  document.getElementById("dot1").classList.remove("on");
  document.getElementById("dot2").classList.remove("on");
  document.getElementById("dot3").classList.remove("on");
  document.getElementById("cupResult1").textContent="";
  document.getElementById("cupResult2").textContent="";
  document.getElementById("divineResultCard").innerHTML='<div class="re">正在请神示下...</div>';
  document.getElementById("btnThrow").disabled=true;
  // 执行两次掷杯
  for(var i=0;i<2;i++){
    divineState.throwCount=i+1;
    await throwOnce(i+1);
    await delay(800);
  }
  // 完成后重置状态，但保持按钮禁用
  divineState.isThowing=false;
  // 不启用按钮，保持禁用状态
  showFinalResult();
}
async function throwOnce(round){
  var overlay=document.getElementById("throwOverlay");
  document.getElementById("throwOverlayText").textContent="请示中...";
  overlay.classList.add("on");
  await delay(1800);
  overlay.classList.remove("on");
  var rv=Math.random();
  var result=rv<0.33?"yang":rv<0.66?"yin":"xiao";
  divineState.results.push(result);
  document.getElementById("dot"+round).classList.add("on");
  // 不显示中间结果，只在完成后显示最终结果
  var card=document.getElementById("divineResultCard");
  card.innerHTML='<div class="re">正在请神示下...</div>';
}
function showFinalResult(){
  var rs=divineState.results;var yc=0,ic=0,xc=0;
  for(var i=0;i<rs.length;i++){if(rs[i]==="yang")yc++;else if(rs[i]==="yin")ic++;else xc++;}
  var final;
  if(xc>=2)final={icon:"😄",label:"笑杯（重新请示）",cls:"x",desc:"多次笑杯，神明尚未明确答复",interp:"请静心冥想后，重新默念问题，再次请示",img:RCFG.xiao.img};
  else if(yc>ic)final={icon:"🌟",label:"大 吉",cls:"y",desc:"三杯多阳，大吉之兆",interp:"神明明确肯定：「"+divineState.question+"」此事可行，大胆去做，神明庇佑！",img:RCFG.yang.img};
  else if(ic>yc)final={icon:"🌙",label:"凶",cls:"i",desc:"三杯多阴，此事需谨慎",interp:"神明警示：「"+divineState.question+"」此事目前时机不利，建议暂缓或调整方向",img:RCFG.yin.img};
  else final={icon:"⚖️",label:"平 局",cls:"i",desc:"阴阳各半，运势不明",interp:"神明示意：「"+divineState.question+"」此事吉凶参半，需耐心等待时机",img:RCFG.yang.img};
  document.getElementById("divineResultCard").innerHTML='<div style="display:flex; flex-direction:column; align-items:center; gap:15px"><div style="padding:8px; background:linear-gradient(135deg, #e6c882, #c9983a); border-radius:12px; box-shadow:0 4px 12px rgba(0,0,0,0.3)"><div style="background:#fff; padding:10px; border-radius:8px; display:flex; align-items:center; justify-content:center"><img src="'+final.img+'" style="width:150px; height:150px; object-fit:contain" alt="'+final.label+'"></div></div><div class="rt '+final.cls+'">'+final.icon+' '+final.label+'</div><div class="rd">'+final.desc+'</div><div class="ri">'+final.interp+'</div></div>';
}

function resetDivine(){
  // 重置状态
  divineState.question="";
  divineState.throwCount=0;
  divineState.results=[];
  divineState.isThowing=false;
  // 重置UI
  document.getElementById("divineQuestion").value="";
  document.getElementById("dot1").classList.remove("on");
  document.getElementById("dot2").classList.remove("on");
  document.getElementById("dot3").classList.remove("on");
  document.getElementById("cupResult1").textContent="";
  document.getElementById("cupResult2").textContent="";
  document.getElementById("divineResultCard").innerHTML='<div class="re">请先输入问题，再点击下方「请示」按钮</div>';
  document.getElementById("btnThrow").disabled=false;
}

/* ========== 初始化 ========== */
initDateDisplay();
updateBaZi();
updateFreeCounter();
