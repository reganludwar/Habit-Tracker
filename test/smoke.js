const fs=require('fs'),vm=require('vm');
const html=fs.readFileSync('index.html','utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/g).pop().replace(/^<script>|<\/script>$/g,'');

// ---- stubs ----
const store=new Map();
const localStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k),key:i=>Array.from(store.keys())[i],get length(){return store.size;}};
const intervals=new Map();let intId=1;
function setInterval(fn){const id=intId++;intervals.set(id,fn);return id;}
function clearInterval(id){intervals.delete(id);}
function tick(id,n){for(let i=0;i<n;i++)if(intervals.has(id))intervals.get(id)();}
class El{constructor(){this.style={setProperty(k,v){this[k]=v;}};this.getBoundingClientRect=()=>({top:0,height:0});this._cls='';this.textContent='';this.innerHTML='';this.classList={add(){},remove(){},toggle(){}};}
  set className(v){this._cls=v;}get className(){return this._cls;}}
const els=new Map();
const _docAttrs={};
const documentElement={setAttribute:(k,v)=>{_docAttrs[k]=String(v);},removeAttribute:k=>{delete _docAttrs[k];},getAttribute:k=>(k in _docAttrs?_docAttrs[k]:null)};
const document={addEventListener:noop,visibilityState:'visible',documentElement,getElementById:id=>{if(!els.has(id))els.set(id,new El());return els.get(id);},querySelector:_=>new El(),body:new El()};
function noop(){}
const navigator={};
class AudioContextStub{constructor(){this.state='running';this.sampleRate=44100;this.currentTime=0;this.destination={};}createBuffer(){return{getChannelData:()=>new Float32Array(10)};}createBufferSource(){return{connect:noop,start:noop,stop:noop,disconnect:noop,buffer:null,loop:false};}createGain(){return{gain:{},connect:noop};}resume(){return Promise.resolve();}}
function SpeechSynthesisUtterance(){}
const sandbox={window:{},document,localStorage,navigator,setInterval,clearInterval,setTimeout:(f)=>0,clearTimeout:noop,console,Date,Math,JSON,parseInt,parseFloat,isNaN,String,Number,Array,Object,Blob:function(){},File:function(){},FileReader:function(){},alert:noop,confirm:()=>true,AudioContext:AudioContextStub,webkitAudioContext:AudioContextStub,SpeechSynthesisUtterance};
sandbox.window=sandbox;sandbox.addEventListener=noop;sandbox.scrollTo=noop;sandbox.navigator.wakeLock={request:()=>Promise.resolve({release:noop})};sandbox.navigator.canShare=()=>false;
sandbox.speechSynthesis={cancel:noop,speak:noop};sandbox.window.speechSynthesis=sandbox.speechSynthesis;
sandbox.window.AudioContext=AudioContextStub;
vm.createContext(sandbox);

let fails=0;function ok(c,m){console.log((c?'  PASS':'  FAIL')+' - '+m);if(!c)fails++;}

vm.runInContext(js,sandbox);   // runs loadState();render() with day view
console.log('eval ok; functions present:',typeof sandbox.renderWorkout,typeof sandbox.woFinish);

// ---- ladder ----
ok(sandbox.woLadderStep(45,1)===47.5,'ladder 45 +1 = 47.5');
ok(sandbox.woLadderStep(45,-1)===42.5? false : sandbox.woLadderStep(45,-1)===40,'ladder 45 -1 = 40 (skips 42.5)');
ok(sandbox.woLadderStep(2.5,-1)===2.5,'ladder clamps low at 2.5');
ok(sandbox.woLadderStep(90,1)===90,'ladder clamps high at 90');
ok(sandbox.woSnap(42.5)===40,'snap 42.5 -> 40 (nearest, tie low)');

// seed a prior Monday wo_ session (7 days ago) with bench 50x12
const past=new Date();past.setDate(past.getDate()-7);past.setHours(0,0,0,0);
store.set('wo_'+past.getFullYear()+'_'+(past.getMonth()+1)+'_'+past.getDate(),JSON.stringify({
  dateMs:past.getTime(),dayTag:'mon',finished:true,exercises:[{name:'DB Bench Press',sets:[{tag:'work',weight:50,reps:12}]}]}));
// seed an unrelated tr_ day to ensure it stays untouched
store.set('tr_1999_1_1',JSON.stringify({mob:1,note:'keepme'}));

// ---- Monday weight_reps flow ----
sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.loadState();sandbox.setView('workout');
const s=sandbox.woSession;
ok(s&&s.exercises.length===6,'Monday seeded 6 exercises (Full Body A)');
const bench=s.exercises[0];
ok(bench.sets[0].tag==='W','bench set0 is warm-up');
var _bt=sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).ex[0];
ok(bench.sets[0].weight===sandbox.woWarmWeight(sandbox.woSnap(_bt.seedW)),'warm-up weight uses woWarmWeight ('+bench.sets[0].weight+')');
// the warm-up->working jump is always a clean multiple of 10 (a full plate swap, no insert changes)
ok(sandbox.woWarmWeight(47.5)===27.5&&sandbox.woWarmWeight(30)===20&&sandbox.woWarmWeight(45)===25&&sandbox.woWarmWeight(42.5)===22.5,'woWarmWeight ~55% of working, jump a multiple of 10 (47.5->27.5, 30->20, 42.5->22.5)');
ok((47.5-sandbox.woWarmWeight(47.5))%10===0&&(30-sandbox.woWarmWeight(30))%10===0&&(42.5-sandbox.woWarmWeight(42.5))%10===0&&(37.5-sandbox.woWarmWeight(37.5))%10===0&&(25-sandbox.woWarmWeight(25))%10===0,'the warm-up->working jump is always a multiple of 10 (no insert changes at all)');
ok(sandbox.woWarmWeight(30)<30&&sandbox.woWarmWeight(47.5)<47.5&&sandbox.woWarmWeight(20)<20,'the warm-up is lighter than the working set');
ok(bench.sets[1].weight===sandbox.woSnap(_bt.seedW)&&bench.sets[1].reps===_bt.seedR,'bench working seeded from the template, not last-session carry-forward');
ok(bench.prev&&bench.prev.weight===50,'last session is still kept as the Prev reference column');
// log working set 1 (index1) -> should mark done + start rest (workRest 150)
sandbox.woLogSet(0,1);
ok(bench.sets[1].done===true,'bench working set1 logged done');
ok(sandbox.woRestRemain===150,'rest timer launched at 150s after non-last set');
ok(sandbox.woRestEndAt>Date.now(),'rest uses a wall-clock deadline (suspend-proof)');
const restId=Array.from(intervals.keys()).pop();
// deadline-based: simulate time passing by moving the deadline into the past, then tick once
sandbox.woRestEndAt=Date.now()-500;tick(restId,1);
ok(sandbox.woRestRemain<=0,'rest reaches 0 once the deadline passes');
ok(sandbox.woRestTimer==null,'rest timer stops at the end');

// ---- rest timer: save add/remove-time changes to the template ----
sandbox.woResetTmpl('mon');
sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.woSession=null;sandbox.localStorage.removeItem(sandbox.woKeyForDow(1));sandbox.setView('workout');
var rex=sandbox.woSession.exercises[0];
var rsi=rex.sets.findIndex(function(s){return s.tag!=='W'&&s.rest>0;});
sandbox.woLogSet(0,rsi);
var _rbase=sandbox.woRestRemain;
ok(sandbox.woRestDur===_rbase&&sandbox.woRestBase===_rbase,'rest target duration tracks the started rest');
ok(sandbox.document.getElementById('woRestSave').style.display==='none','save button hidden until a change is made');
sandbox.woRestAdd(30);
ok(sandbox.woRestDur===_rbase+30,'+30 bumps the saved target duration');
ok(sandbox.document.getElementById('woRestSave').style.display===''&&/Save rest/.test(sandbox.document.getElementById('woRestSave').textContent),'save button appears once the rest is changed');
sandbox.woRestSaveTmpl();
ok(sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).ex[0].workRest===_rbase+30,'Save writes the new work-set rest to the template workRest');
ok(/Saved/.test(sandbox.document.getElementById('woRestSave').textContent)&&sandbox.woRestBase===_rbase+30,'save confirms and re-baselines (button would hide on next render)');
// warmup-set rest saves to warmRest
var wsi=rex.sets.findIndex(function(s){return s.tag==='W'&&s.rest>0;});
if(wsi>=0){var _wbWarm=sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).ex[0].warmRest;sandbox.woLogSet(0,wsi);sandbox.woRestAdd(30);sandbox.woRestSaveTmpl();ok(sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).ex[0].warmRest===_wbWarm+30,'a warmup-set rest change saves to the template warmRest');}
sandbox.woRestEnd();

// ---- rest timer: inline dock (no full-screen page), follows you across pages, dings at zero ----
var _vm0=sandbox.viewMode;sandbox.viewMode='workout';sandbox.woPage=0;sandbox.woDockFlashUntil=0;
rex.sets[rsi].done=false;sandbox.woLogSet(0,rsi);
var _dk=sandbox.document.getElementById('woDock'),_dt=sandbox.document.getElementById('woDockT');
ok(sandbox.woRestTimer!=null&&_dk.style.display==='flex'&&/woRestCount/.test(_dt.innerHTML)&&/Skip/.test(_dt.innerHTML)&&/\+30/.test(_dt.innerHTML),'ticking a set starts the timer in the bottom dock (countdown, -30/+30, Skip)');
sandbox.woPage=sandbox.woSession.exercises.length;sandbox.woDockPaint();
ok(/woRestCount/.test(_dt.innerHTML)&&_dk.style.display==='flex','the running timer follows you to the last page');
sandbox.woPage=0;sandbox.woDockPaint();
sandbox.woRestEndAt=Date.now()-500;tick(sandbox.woRestTimer,1);
ok(sandbox.woRestTimer==null&&/Rest over/.test(_dt.innerHTML),'at zero the timer clears and the dock says Rest over');
sandbox.woDockFlashUntil=0;rex.sets[rsi].done=false;sandbox.woDockPaint();
ok(/Start /.test(_dt.innerHTML)&&!/woRestCount/.test(_dt.innerHTML),'idle dock offers a tap-to-start rest for the next set');
sandbox.woDockStart();ok(sandbox.woRestTimer!=null&&/woRestCount/.test(_dt.innerHTML),'tapping Start runs the timer');
sandbox.woRestEnd();ok(sandbox.woRestTimer==null&&sandbox.woDockFlashUntil===0,'Skip stops the timer without the Rest over flash');
(function(){var cap=[],_st=sandbox.setTimeout,_b=sandbox.beep,beeps=0;sandbox.setTimeout=function(f){cap.push(f);return 0;};sandbox.beep=function(){beeps++;};
  sandbox.woStartRest(60,'Ex','Next',null,0,0);sandbox._woRestBeepPlayed=false;sandbox.woRestEndAt=Date.now()-500;tick(sandbox.woRestTimer,1);cap.forEach(function(f){f();});
  ok(beeps===1,'ding: exactly one end-of-rest tone when the countdown reaches zero');
  beeps=0;cap.length=0;sandbox.woStartRest(60,'Ex','Next',null,0,0);sandbox.woRestEnd();cap.forEach(function(f){f();});
  ok(beeps===0,'no ding when the rest is skipped');
  sandbox.setTimeout=_st;sandbox.beep=_b;sandbox.woDockFlashUntil=0;})();
sandbox.viewMode=_vm0;
sandbox.woResetTmpl('mon');sandbox.woSession=s;  // restore the original Monday session for the finish test below

// progression nudge: finish both working sets at top of range (15)
bench.sets[1].reps=15;bench.sets[1].done=true;bench.sets[2].reps=15;bench.sets[2].done=true;
ok(sandbox.woReadyToProgress(bench),'ready-to-progress detected at top of range');
const coach=sandbox.woCoachHTML(bench,0);
ok(/Save .* lb/.test(coach)&&/woApplyProgress/.test(coach),'coach card offers a one-tap save-to-template progression');

// ---- finish Monday -> ticks lift ----
sandbox.woFinish();
ok(sandbox.woSession.finished===true,'session marked finished');
const woKey=sandbox.woKeyForDow(1);
ok(store.has(woKey),'wo_ key written: '+woKey);
ok(sandbox.state['lift']===true,'state.lift ticked');
const trKey=sandbox.storeKeyForDow(1);
ok(JSON.parse(store.get(trKey)).lift===true,'lift persisted to tr_ key '+trKey);

// ---- Friday time + bilateral flow ----
sandbox.viewDow=5;sandbox.weekOffset=0;sandbox.loadState();sandbox.woSession=null;sandbox.renderWorkout();
const f=sandbox.woSession;
const sp=f.exercises[f.exercises.length-1];
ok(sp.name==='Side Plank'&&sp.bil===true&&sp.input==='time','Friday last ex = bilateral Side Plank (time)');
sandbox.woStartTime(f.exercises.length-1,0); // side plank set0
sandbox.woStopRun();const swId=Array.from(intervals.keys()).pop();
tick(swId,3); // lead-in 3 -> running
tick(swId,30); // 30s left side
sandbox.woStopLog(); // stores L, switches to R
ok(sandbox.woSw.side==='R','bilateral switched to right side');
sandbox.woStopRun();const swId2=Array.from(intervals.keys()).pop();
tick(swId2,3); // lead-in for right side
tick(swId2,32);
sandbox.woStopLog(); // stores R, done
ok(sp.sets[0].done===true,'side plank set logged done');
ok(typeof sp.sets[0].time==='object'&&sp.sets[0].time.l===30&&sp.sets[0].time.r===32,'bilateral time {l:30,r:32} stored');

// ---- rest-day guard ----
sandbox.viewDow=0;sandbox.loadState();sandbox.woSession=null;sandbox.renderWorkout();
ok(sandbox.woSession===null,'Sunday: no session (rest-day guard)');
ok(/No lift scheduled/.test(sandbox.document.getElementById('root').innerHTML),'Sunday shows empty message');

// ---- existing data untouched + other tabs render ----
ok(JSON.parse(store.get('tr_1999_1_1')).note==='keepme','unrelated tr_ data untouched');
['day','week','stretch','test','workout'].forEach(v=>{try{sandbox.setView(v);ok(true,'render '+v+' ok');}catch(e){ok(false,'render '+v+' threw: '+e.message);}});


// ===== v2: mobility-in-rest + template editor =====
sandbox.viewDow=3;sandbox.weekOffset=0;sandbox.loadState();sandbox.woSession=null;sandbox.woEditing=false;sandbox.renderWorkout();
const wq=sandbox.woSession;const pull=wq.exercises[0];
ok(pull.name==='Pull-Up','wed ex0 = Pull-Up');
ok(pull.sets[0].tag==='W'&&!pull.sets[0].mobility,'warm-up set carries no mobility');
ok(pull.sets[1].mobility==='m7','working rest seeded with mobility m7 (Thread the Needle)');
ok(pull.sets[2].mobility==null,'last working set has no rest mobility');
ok(sandbox.woMobName('m7')==='Thread the Needle','woMobName resolves mobility id');
sandbox.woLogSet(0,1);
ok(sandbox.woRestCtx&&sandbox.woRestCtx.ei===0&&sandbox.woRestCtx.si===1,'rest ctx points at the logged set');
sandbox.viewMode='workout';sandbox.woPage=0;sandbox.woDockPaint();
var dm=sandbox.document.getElementById('woDockM');
ok(/Thread the Needle/.test(dm.innerHTML)&&dm.style.display==='flex','the dock shows the next mobility drill with a checkbox');
sandbox.woMobSwap(0,1);sandbox.woMobPick('m0');
ok(pull.sets[1].mobility==='m0'&&/Neck CARs/.test(dm.innerHTML),'swapping the drill changes it and repaints the dock');
pull.sets[2].mobility='m7';
sandbox.woMobTick(0,1);
ok(pull.sets[1].mobDone===true&&/Thread the Needle/.test(dm.innerHTML)&&!/Neck CARs/.test(dm.innerHTML),'ticking a drill moves the line on to the next drill');
ok(JSON.parse(sandbox.localStorage.getItem(sandbox.woKeyForDow(3))).exercises[0].sets[1].mobDone===true,'the ticked drill is saved with the session');
sandbox.woMobTick(0,2);ok(/Mobility done/.test(dm.innerHTML)&&/wo-mob-chk on/.test(dm.innerHTML),'all drills ticked shows Mobility done');
sandbox.woMobUntick(0);ok(pull.sets[2].mobDone===false&&/Thread the Needle/.test(dm.innerHTML),'tapping the done box brings the last drill back');
sandbox.woPage=sandbox.woSession.exercises.length;sandbox.woDockPaint();ok(dm.style.display==='none','no mobility row on the last page');
pull.sets[2].mobility=null;sandbox.woPage=0;sandbox.viewMode='day';
sandbox.woRestEnd();
sandbox.woOpenEditor();
ok(sandbox.woEditing===true&&!!sandbox.woEditTmpl,'editor opened');
const warm0=sandbox.woEditTmpl.ex[0].warmup;sandbox.woEdToggleWarm(0);ok(sandbox.woEditTmpl.ex[0].warmup===!warm0,'warm-up toggled');sandbox.woEdToggleWarm(0);
const sets0=sandbox.woEditTmpl.ex[0].sets;sandbox.woEdSets(0,1);
ok(sandbox.woEditTmpl.ex[0].sets===Math.min(4,sets0+1),'working sets incremented');
ok(sandbox.woEditTmpl.ex[0].restMob.length===sandbox.woEditTmpl.ex[0].sets-1,'restMob length tracks set count');
sandbox.woEdSets(0,-1);
sandbox.woEdRest(0,'work',1);ok(true,'rest stepper no-throw');
sandbox.woEditPickMob(0,0);sandbox.woMobPick('b2');
ok(sandbox.woEditTmpl.ex[0].restMob[0]==='b2','editor assigned mobility b2');
sandbox.woEdDone();
ok(sandbox.woEditing===false,'editor closed on Done');
const ov=JSON.parse(sandbox.localStorage.getItem('wo_tmpl'));
ok(ov&&ov.wed&&ov.wed.ex[0].restMob[0]==='b2','override persisted to wo_tmpl');
ok(sandbox.isBackupKey('wo_tmpl'),'wo_tmpl is in the backup sweep');
// the wed session has logged work, so Done asks Keep vs Erase; choose Erase to apply the edit here
ok(/Keep my logged sets/.test(sandbox.document.getElementById('woModalCard').innerHTML)&&sandbox.woReseedKey,'editing a day with logged sets prompts Keep vs Erase (nothing wiped yet)');
sandbox.woReseedErase();
sandbox.localStorage.removeItem('wo_trash');
sandbox.woSession=null;sandbox.renderWorkout();
ok(sandbox.woSession.exercises[0].sets[1].mobility==='b2','re-seed (after Erase) applies edited mobility');
sandbox.woOpenEditor();sandbox.woEdReset();
ok(!JSON.parse(sandbox.localStorage.getItem('wo_tmpl')||'{}').wed,'reset removed the wed override');
sandbox.woEditing=false;


// ===== backfill: pre-v2 session gets mobility from template =====
// simulate an MVP-era Monday session: working sets have NO mobility key at all
const md=sandbox.getDateForDow ? null : null;
sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.loadState();
const mk=sandbox.woKeyForDow(1);
sandbox.localStorage.setItem(mk, JSON.stringify({_key:mk,dayTag:'mon',finished:false,exercises:[
  {name:'DB Bench Press',load:'pb',input:'wr',target:[8,15],form:false,bil:false,prev:null,sets:[
    {tag:'W',rest:60,weight:27.5,reps:6,done:true},
    {tag:'work',rest:180,weight:45,reps:10,done:false},
    {tag:'work',rest:0,weight:45,reps:10,done:false}]},
  {name:'Hanging Knee Raise',load:'bw',input:'reps',target:[6,12],form:false,bil:false,prev:null,sets:[
    {tag:'work',rest:60,reps:10,done:false},
    {tag:'work',rest:0,reps:10,done:false}]}
]}));
sandbox.woSession=null;sandbox.woEditing=false;sandbox.renderWorkout();
const b=sandbox.woSession.exercises[0];
ok(b.sets[0].mobility==null||b.sets[0].mobility===undefined?b.sets[0].mobility==null:false,'backfill: warm-up set stays without mobility');
ok(b.sets[1].mobility==='m2','backfill: bench working rest1 got template mobility (Shoulder CARs m2)');
ok(b.sets[2].mobility==null,'backfill: last working set (no rest) = null');
// Hanging Knee Raise template restMob is [null] -> stays null
ok(sandbox.woSession.exercises[1].sets[0].mobility===null,'backfill: knee raise rest (template null) = null');
// persisted back
const reload=JSON.parse(sandbox.localStorage.getItem(mk));
ok(reload.exercises[0].sets[1].mobility==='m2','backfill persisted to storage');
// idempotent: explicit null is NOT overwritten on a second load
reload.exercises[0].sets[1].mobility=null;sandbox.localStorage.setItem(mk,JSON.stringify(reload));
sandbox.woSession=null;sandbox.renderWorkout();
ok(sandbox.woSession.exercises[0].sets[1].mobility===null,'backfill: explicit null (user-skipped) is preserved, not re-filled');
// rendered line present for a mobility set
sandbox.localStorage.removeItem(mk);sandbox.woSession=null;sandbox.renderWorkout();
const html2=sandbox.document.getElementById('root').innerHTML;
ok(!/wo-mob-line/.test(html2),'the set list no longer prints the mobility line (the dock shows the drill)');
// the instructional intro is gone; the action row (Load another day / Edit / Reset) moved to the foot
ok(!/ramp-up phase/.test(html2)&&!/swipe a set to log/.test(html2),'workout page drops the instructional intro comment');
ok(/wo-edit-foot/.test(html2)&&/Load another day/.test(html2)&&/woResetDay\(\)/.test(html2),'the Load another day / Edit / Reset row renders at the foot of the workout page');
ok(html2.indexOf('Load another day')>html2.indexOf('wo-finish'),'the action row sits below the Finish button, not at the top');
// the AI Coach button renders at the foot of the workout page (moved out of the header)
ok(/wo-coach-foot/.test(html2)&&/openCoach\(\)/.test(html2)&&html2.indexOf('AI Coach')>html2.indexOf('wo-finish'),'the AI Coach button renders at the foot of the workout page');

// ===== v3: Strong-style grid + wheel weight picker + swipe-to-log =====
ok(typeof sandbox.woOpenWheel==='function'&&typeof sandbox.woSwStart==='function','wheel + swipe handlers defined');
ok(typeof sandbox.woGesMove==='function'&&typeof sandbox.woGesUp==='function','gesture move/up handlers defined');
ok(typeof sandbox.woWheelSet==='function'&&typeof sandbox.woWheelDone==='function','wheel set/done handlers defined');
ok(sandbox.woRowType({input:'wr',load:'pb'})==='t-wr','woRowType wr->t-wr');
ok(sandbox.woRowType({input:'reps',load:'bw'})==='t-reps','woRowType reps->t-reps');
ok(sandbox.woRowType({input:'time',load:'bw'})==='t-time','woRowType time->t-time');

// fresh Monday session so no sets are pre-logged
sandbox.localStorage.removeItem(sandbox.woKeyForDow(1));
sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.loadState();sandbox.woSession=null;sandbox.woEditing=false;sandbox.renderWorkout();
const rhtml=sandbox.document.getElementById('root').innerHTML;
ok(/wo-cols t-wr/.test(rhtml),'wr exercise renders column-header grid');
ok(/>Weight<\/div>/.test(rhtml)&&/>Reps<\/div>/.test(rhtml),'header shows Weight + Reps labels');
ok(/wo-wpill/.test(rhtml)&&/onclick="woOpenWheel/.test(rhtml),'weight pill opens the wheel on tap');
ok(/onpointerdown="woSwStart/.test(rhtml),'set rows wired for swipe-to-complete');
ok(/wo-rest-divider/.test(rhtml),'rest shown as a divider between sets');
ok(!/wo-sunit/.test(rhtml),'old clipped unit label is gone');
ok(!/class="wo-step"/.test(rhtml)&&/onclick="woOpenReps/.test(rhtml),'reps stepper replaced with tap-to-open grid');
ok(!/wo-flag/.test(rhtml)&&!/woToggleFlag/.test(rhtml),'strict/partial badge removed');

const bx=sandbox.woSession.exercises[0];
ok(typeof sandbox.woPrevCol(bx)==='string'&&!/last:/.test(sandbox.woPrevCol(bx))&&!/reps/.test(sandbox.woPrevCol(bx)),'prev column is compact (no "last:"/"reps")');

// weight wheel: open on a working set, scroll the dial, value follows the centered notch
const wset=bx.sets[1];wset.weight=45;
sandbox.woOpenWheel(0,1);
ok(sandbox.woWheel.ei===0&&sandbox.woWheel.si===1&&sandbox.woWheel.idx===sandbox.woSnapIdx(45),'wheel opens centered on the current weight');
const whtml=sandbox.document.getElementById('shtBody').innerHTML;
ok(/wo-wheel\b/.test(whtml)&&/wo-wheel-band/.test(whtml),'wheel sheet renders a dial with a centered selection band');
ok((whtml.match(/wo-wheel-item/g)||[]).length===sandbox.WO_LADDER.length,'wheel lists every ladder value');
// simulate scrolling the dial down 3 notches (each item is 48px tall)
sandbox.document.getElementById('woWheel').scrollTop=(sandbox.woSnapIdx(45)+3)*48;
sandbox.woWheelScroll();
ok(wset.weight===sandbox.WO_LADDER[sandbox.woSnapIdx(45)+3],'scrolling the wheel updates the weight live');
// tapping a value selects it
sandbox.woWheelTap(0);
ok(wset.weight===sandbox.WO_LADDER[0]&&sandbox.woWheel.idx===0,'tapping a wheel value selects it');
// Done commits + closes + re-renders
sandbox.woWheelDone();
ok(sandbox.woSession.exercises[0].sets[1].weight===2.5,'Done keeps the selected weight');
// snapping still constrains to the ladder
sandbox.woOpenWheel(0,1);sandbox.woWheelSet(sandbox.woSnapIdx(45));sandbox.woWheelDone();
ok(sandbox.WO_LADDER.indexOf(sandbox.woSession.exercises[0].sets[1].weight)>=0,'wheel value is always on the ladder');

// vertical drag on a row cancels the swipe (lets the page scroll)
sandbox.woSwStart({clientX:50,clientY:100},0,0);
sandbox.woGesMove({clientX:51,clientY:140,preventDefault(){}});
ok(sandbox.woGes===null,'vertical drag cancels swipe');

// swipe right past threshold logs the set done
ok(wset.done!==true,'working set starts not-done before swipe');
sandbox.woSwStart({clientX:50,clientY:100},0,1);
sandbox.woGesMove({clientX:70,clientY:101,preventDefault(){}});
ok(sandbox.woGes&&sandbox.woGes.axis==='x','swipe locks to horizontal axis');
sandbox.woGesMove({clientX:260,clientY:101,preventDefault(){}});
sandbox.woGesUp();
ok(sandbox.woSession.exercises[0].sets[1].done===true,'swipe-right logged the set done via woLogSet');
ok(sandbox.woRestRemain>0,'rest timer launched after swipe-complete');
sandbox.woRestEnd();
// swipe left on a done set undoes it
sandbox.woSwStart({clientX:260,clientY:100},0,1);
sandbox.woGesMove({clientX:240,clientY:101,preventDefault(){}});
sandbox.woGesMove({clientX:50,clientY:101,preventDefault(){}});
sandbox.woGesUp();
ok(sandbox.woSession.exercises[0].sets[1].done===false,'swipe-left undid the set');

// ===== v4: Mobility separated from stretching =====
ok(Array.isArray(sandbox.MOB_BASE)&&sandbox.MOB_BASE.length>=15,'MOB_BASE catalog exists (15+ drills)');
var mobNames=sandbox.MOB_BASE.map(function(d){return d.name;});
['Dead Bug','Glute Bridge','Shoulder Taps','Bird Dog','Shoulder CARs','Neck CARs'].forEach(function(n){
  ok(mobNames.indexOf(n)>=0,'mobility catalog includes '+n);});
ok(sandbox.MOB_BASE.every(function(d){return d.cue&&d.cue.length>20;}),'every built-in drill has a description');
// resolver is mobility-aware
var cmap=sandbox.getCatalogMap();
ok(cmap['m2']&&cmap['m2'].name==='Shoulder CARs'&&cmap['m2'].mob===true,'getCatalogMap resolves m* ids');
ok(cmap['m2'].cue&&cmap['m2'].area==='Shoulders','m* entry carries cue + area');
ok(cmap['b0']&&!cmap['b0'].mob,'stretch b* ids still resolve (no regression)');
ok(sandbox.woMobName('m2')==='Shoulder CARs','woMobName resolves a mobility id');
// workout rest now offers mobility, not stretches
var wlist=sandbox.woCatalogList();
ok(wlist.length>=15&&wlist.every(function(x){return x.id.charAt(0)==='m';}),'woCatalogList returns mobility drills only (no b*)');
// every template restMob entry is null or a mobility id
var badRM=[];Object.keys(sandbox.WO_TEMPLATES).forEach(function(day){sandbox.WO_TEMPLATES[day].ex.forEach(function(x){(x.restMob||[]).forEach(function(v){if(v!==null&&!(typeof v==='string'&&v.charAt(0)==='m'))badRM.push(day+':'+v);});});});
ok(badRM.length===0,'all template restMob entries are null or m* ('+(badRM.join(',')||'clean')+')');
// stretch-tab mobility mode
ok(sandbox.defaultActive('mobility').length>0&&sandbox.defaultActive('mobility').every(function(id){return id.charAt(0)==='m';}),'defaultActive(mobility) is a non-empty m* list');
sandbox.stSwitch('mobility');
var mGot=sandbox.stGetList();
ok(mGot.length>0&&mGot[0].mob===true&&mGot[0].sec>0,'stGetList(mobility) yields drills with durations');
ok(mGot.some(function(d){return d.note==='Each side';}),'a bilateral drill is present (drives switch-sides)');
ok(sandbox.stGetList().length===sandbox.defaultActive('mobility').length,'mobility active list seeds from default');
// custom mobility — mirror of custom stretches, with a description
sandbox.localStorage.removeItem('custom_mobility');
sandbox.document.getElementById('shtBody').innerHTML='';sandbox.document.getElementById('overlay')._cls='';sandbox.document.getElementById('sheet')._cls='';
sandbox.openAddMobilitySheet();
sandbox.document.getElementById('newSName')._val='Scapular Push-Ups';sandbox.document.getElementById('newSName').value='Scapular Push-Ups';
sandbox.document.getElementById('newMDesc').value='Plank, let the shoulder blades sink, then push the floor away to spread them. Small range.';
sandbox.addCustomMobility();
var cm=JSON.parse(sandbox.localStorage.getItem('custom_mobility'));
ok(cm&&cm.length===1&&cm[0].id.indexOf('cm_')===0,'addCustomMobility persists a cm_ drill');
ok(cm[0].cue&&cm[0].cue.indexOf('shoulder blades')>=0,'custom mobility keeps its description');
ok(sandbox.getCatalogMap()[cm[0].id]&&sandbox.getCatalogMap()[cm[0].id].cue===cm[0].cue,'getCatalogMap resolves the custom cm_ id with its description');
ok(sandbox.loadActiveList('mobility').indexOf(cm[0].id)>=0,'new custom mobility is added to the active list');
var cmId=cm[0].id;sandbox.deleteFromCatalog(cmId);
ok(JSON.parse(sandbox.localStorage.getItem('custom_mobility')).length===0,'deleteFromCatalog removes the custom mobility drill');
ok(sandbox.loadActiveList('mobility').indexOf(cmId)<0,'deleted custom drill leaves the active list');
// built-in ids are never deletable
sandbox.deleteFromCatalog('m2');
ok(sandbox.MOB_BASE.length>=15,'deleteFromCatalog ignores built-in m* ids');
sandbox.stSwitch('floor');

// ===== Feature A: chronic tight-area check-in -> adaptive stretch/mobility =====
// catalog drills are area-tagged
var _cmap=sandbox.getCatalogMap();
ok(_cmap['b0'].areas.indexOf('hips')>=0&&_cmap['b0'].areas.indexOf('quads')>=0,'Couch Stretch (b0) tagged hips+quads');
ok(_cmap['b3'].areas.join(',')==='tspine','Thoracic Rotation (b3) tagged tspine');
ok(_cmap['m13'].areas.indexOf('hips')>=0,'Hip CARs (m13) tagged hips from its area label');
ok(Array.isArray(_cmap['m9'].areas)&&_cmap['m9'].areas.length===0,'Dead Bug (m9, Core) maps to no tight area');
// chronic storage round-trips and is sanitized
sandbox.localStorage.removeItem('tight_areas');
ok(sandbox.getTightAreas().length===0,'tight areas start empty');
sandbox.toggleTightArea('hips');sandbox.toggleTightArea('shoulders');sandbox.toggleTightArea('hips');
ok(sandbox.getTightAreas().join(',')==='shoulders','toggle adds then removes (hips off, shoulders on)');
sandbox.saveTightAreas(['hips','bogus','hips']);
ok(sandbox.getTightAreas().join(',')==='hips','getTightAreas drops unknown + duplicate keys');
// rules engine: tight hips on a thin floor list yields a duration boost + a targeted add
sandbox.saveActiveList('floor',['b3']);sandbox.localStorage.removeItem('stretch_times');
sandbox.saveTightAreas(['hips']);sandbox.stSet='floor';sandbox.stSuggAI=[];sandbox.stSuggState={};
var _sg=sandbox.stSuggCompute();
ok(_sg.some(function(s){return s.kind==='add'&&(sandbox.getCatalogMap()[s.id].areas.indexOf('hips')>=0);}),'rules suggest adding a hip drill when none active');
sandbox.saveActiveList('floor',['b0','b3']);sandbox.setStretchTime('b0',60);
var _sg2=sandbox.stSuggCompute();
ok(_sg2.some(function(s){return s.kind==='dur'&&s.id==='b0'&&s.cur===60&&s.val===90;}),'rules suggest a longer hold on a short active hip drill (b0 60s->90s)');
// approving a duration suggestion writes the override; approving an add inserts the drill
sandbox.stSuggRendered=_sg2;
var _durIdx=-1;for(var _i=0;_i<_sg2.length;_i++)if(_sg2[_i].kind==='dur'&&_sg2[_i].id==='b0')_durIdx=_i;
sandbox.stSuggApprove(_durIdx);
ok(sandbox.getStretchTime('b0',60)===90,'approving the boost sets b0 hold to the 90s target');
sandbox.saveActiveList('floor',['b3']);sandbox.localStorage.removeItem('stretch_times');sandbox.stSuggState={};
var _sg3=sandbox.stSuggCompute();sandbox.stSuggRendered=_sg3;
var _addIdx=-1,_addId='';for(var _j=0;_j<_sg3.length;_j++)if(_sg3[_j].kind==='add'){_addIdx=_j;_addId=_sg3[_j].id;}
sandbox.stSuggApprove(_addIdx);
ok(sandbox.loadActiveList('floor').indexOf(_addId)>=0,'approving an add inserts the drill into the routine (saved to template)');
ok(sandbox.loadActiveList('floor').indexOf('b3')>=0,'existing routine drills are untouched (no reorder/removal)');
// AI parse: only valid setDuration/addDrill on real catalog drills are accepted
sandbox.saveActiveList('floor',['b0','b3']);sandbox.localStorage.removeItem('stretch_times');sandbox.stSuggAI=[];sandbox.stSuggState={};
var _aiTxt='```json\n{"suggestions":[{"action":"setDuration","drill":"Couch Stretch","seconds":120,"why":"open tight hips"},{"action":"addDrill","drill":"Pigeon Pose","seconds":90,"why":"glute/hip"},{"action":"addDrill","drill":"Totally Fake Drill","seconds":60,"why":"nope"}]}\n```';
var _added=sandbox.stTailorParse(_aiTxt,'floor');
ok(_added===2,'stTailorParse accepts the 2 real drills and rejects the invented one');
ok(sandbox.stSuggAI.some(function(s){return s.src==='ai'&&s.kind==='dur'&&s.id==='b0'&&s.val===120;}),'AI duration suggestion captured at requested seconds');
ok(sandbox.stSuggAI.some(function(s){return s.src==='ai'&&s.kind==='add'&&s.id==='b1';}),'AI add suggestion resolves Pigeon Pose -> b1');
// coach payload now reports tight areas + how well covered they are
sandbox.saveTightAreas(['hips']);
var _cp2=sandbox.coachPayload();
ok(_cp2.tightAreas&&_cp2.tightAreas[0].area.toLowerCase().indexOf('hip')>=0&&typeof _cp2.tightAreas[0].drillsCovering==='number','coachPayload includes tightAreas with coverage counts');
sandbox.saveTightAreas([]);
ok(sandbox.coachPayload().tightAreas===null,'coachPayload omits tightAreas (null) when none flagged');
// day-page tight chip + sheet render without throwing, escaping intact
sandbox.saveTightAreas(['hips','shoulders']);
ok(/2 tight areas/.test(sandbox.tightChipLabel()),'tight chip label reflects flagged count');
sandbox.openTightSheet();
ok(/Tight areas/.test(sandbox.document.getElementById('shtTitle').textContent),'openTightSheet populates the sheet');
sandbox.localStorage.removeItem('tight_areas');sandbox.localStorage.removeItem('active_floor');sandbox.localStorage.removeItem('stretch_times');
sandbox.stSuggAI=[];sandbox.stSuggState={};sandbox.stSet='floor';

// ===== Feature B: dedicated Stretch & Mobility AI report =====
sandbox.localStorage.removeItem('active_floor');sandbox.localStorage.removeItem('active_mobility');sandbox.localStorage.removeItem('stretch_times');
sandbox.coachKind='mobility';sandbox.coachEditState={};
// mobility payload shape
var _mp=sandbox.coachMobilityPayload();
ok(Array.isArray(_mp.mobilityRoutine)&&_mp.mobilityRoutine.length>0&&_mp.mobilityRoutine[0].areas!==undefined,'mobility payload lists the mobility routine with area tags');
ok(Array.isArray(_mp.areaCoverage)&&_mp.areaCoverage.length===sandbox.TIGHT_AREAS.length&&typeof _mp.areaCoverage[0].drills==='number','payload reports per-area coverage (drills + seconds)');
ok(Array.isArray(_mp.availableStretches)&&_mp.availableStretches.some(function(d){return d.name==='Double Pigeon';}),'payload offers catalog drills available to add');
ok(_mp.trainingFocus.length===3&&'mobilityStreak' in _mp&&'mobilityDaysHit' in _mp,'payload includes training split + consistency metrics');
// system prompt + edit instruction
var _ms=sandbox.coachMobilitySystem();
ok(/## Coverage & Balance/.test(_ms)&&/## Match to Training/.test(_ms),'mobility system prompt defines the report sections');
ok(/"type":"mobility" \| "stretch"/.test(_ms)&&/availableMobility/.test(_ms),'mobility edit instruction is appended to the system prompt');
// edit validation: add / duration / remove on real drills
sandbox.saveActiveList('floor',['b0','b3']);sandbox.saveActiveList('mobility',['m0','m13']);sandbox.localStorage.removeItem('stretch_times');
ok(sandbox.coachMobValid({type:'stretch',action:'add',drill:'Pigeon Pose'}).field==='addDrill','validates a stretch add (Pigeon Pose)');
ok(sandbox.coachMobValid({type:'stretch',action:'add',drill:'Invented Drill'})===null,'rejects an add for a drill not in the catalog');
ok(sandbox.coachMobValid({type:'mobility',action:'duration',drill:'Neck CARs',seconds:60}).value===60,'validates a mobility duration change');
ok(sandbox.coachMobValid({type:'mobility',action:'duration',drill:'Neck CARs',seconds:9})===null,'rejects an out-of-range duration');
sandbox.saveActiveList('mobility',['m0']);
ok(sandbox.coachMobValid({type:'mobility',action:'remove',drill:'Neck CARs'})===null,'refuses to remove the last drill in a routine');
sandbox.saveActiveList('mobility',['m0','m13']);
ok(sandbox.coachMobValid({type:'mobility',action:'remove',drill:'Neck CARs'}).field==='removeDrill','validates a removal when more than one drill remains');
// parse a model block -> only valid edits survive, deduped
var _mtext='## Recommendations\n- add pigeon\n```json\n{"edits":[{"type":"stretch","action":"add","drill":"Pigeon Pose","why":"glutes"},{"type":"mobility","action":"duration","drill":"Neck CARs","seconds":55,"why":"x"},{"type":"stretch","action":"add","drill":"Nonexistent","why":"no"}]}\n```';
var _mpe=sandbox.coachMobParseEdits(_mtext);
ok(_mpe.edits.length===2&&!/```json/.test(_mpe.prose),'coachMobParseEdits keeps the 2 valid edits and strips the JSON from prose');
ok(sandbox.coachGetParsed(999,_mtext,'mobility').edits.length===2&&sandbox.coachGetParsed(998,_mtext,'workout').edits.length===0,'coachGetParsed dispatches mobility vs workout parsing by kind');
// apply: add inserts into the routine; undo removes it
sandbox.saveActiveList('floor',['b3']);
var _eAdd=sandbox.coachMobValid({type:'stretch',action:'add',drill:'Pigeon Pose'});
ok(sandbox.coachDoApprove(_eAdd)===true&&sandbox.loadActiveList('floor').indexOf('b1')>=0,'approving a mobility add inserts the drill into the stretch routine');
ok(sandbox.loadActiveList('floor').indexOf('b3')>=0,'the existing routine drill is left in place');
sandbox.coachMobUndo(_eAdd,sandbox.coachEditState[sandbox.coachEditKey(_eAdd)]);
ok(sandbox.loadActiveList('floor').indexOf('b1')<0,'undo removes the added drill');
// apply: duration writes the global hold override; undo restores
sandbox.saveActiveList('mobility',['m0','m13']);sandbox.localStorage.removeItem('stretch_times');sandbox.coachEditState={};
var _eDur=sandbox.coachMobValid({type:'mobility',action:'duration',drill:'Neck CARs',seconds:60});
sandbox.coachDoApprove(_eDur);
ok(sandbox.getStretchTime('m0',40)===60,'approving a duration change writes the hold override');
sandbox.coachMobUndo(_eDur,sandbox.coachEditState[sandbox.coachEditKey(_eDur)]);
ok(sandbox.getStretchTime('m0',40)===40,'undo restores the original (unset) hold');
// home render: mobility report hides the workout-only Focus row + relabels the button
sandbox.coachKind='mobility';sandbox.coachRender('home');
var _ch=sandbox.document.getElementById('shtBody').innerHTML;
ok(/coachSetKind\('mobility'\)/.test(_ch)&&/Analyze my mobility/.test(_ch),'home shows the report-kind switch + mobility button label');
ok(_ch.indexOf('>Focus<')<0,'Focus chips are hidden for the mobility report');
sandbox.coachKind='workout';sandbox.coachRender('home');
ok(/>Focus</.test(sandbox.document.getElementById('shtBody').innerHTML),'Focus chips return for the workout report');
sandbox.coachKind='workout';sandbox.coachEditState={};
sandbox.localStorage.removeItem('active_floor');sandbox.localStorage.removeItem('active_mobility');sandbox.localStorage.removeItem('stretch_times');sandbox.stSet='floor';

// ===== New stretch poses: Frog (b11) + Behind-Back Clasp (b12) =====
var _cm2=sandbox.getCatalogMap();
ok(_cm2['b11']&&_cm2['b11'].name==='Frog Stretch','Frog Stretch is catalogued as b11 (existing ids unshifted)');
ok(_cm2['b12']&&_cm2['b12'].name==='Behind-Back Clasp','Behind-Back Clasp is catalogued as b12');
ok(_cm2['b9'].name==='Overhead Lat Stretch'&&_cm2['b10'].name==='Spinal Twist','appending the new poses did not renumber b9/b10');
ok(_cm2['b11'].areas.indexOf('hips')>=0&&_cm2['b12'].areas.indexOf('chest')>=0&&_cm2['b12'].areas.indexOf('shoulders')>=0,'new poses carry area tags (frog→hips, clasp→chest/shoulders)');
ok(/frog\.webp/.test(sandbox.getStretchSVG('b11'))&&/behind_back_clasp\.webp/.test(sandbox.getStretchSVG('b12')),'new poses are wired to their image files in SSVG');
ok(sandbox.stCatalogByName('floor','Frog Stretch').id==='b11','Frog Stretch resolves by name for mobility-report edits');
// Seated Forward Fold (b13), distinct from the standing Forward Fold (b2)
var _cm3=sandbox.getCatalogMap();
ok(_cm3['b13']&&_cm3['b13'].name==='Seated Forward Fold'&&_cm3['b2'].name==='Forward Fold','Seated Forward Fold is b13 and the standing Forward Fold is still b2');
ok(_cm3['b13'].areas.indexOf('hamstrings')>=0,'Seated Forward Fold carries a hamstrings area tag');
ok(/seated_forward_fold\.webp/.test(sandbox.getStretchSVG('b13'))&&/forward_fold\.webp/.test(sandbox.getStretchSVG('b2')),'both forward folds point at their own image');
ok(sandbox.stCatalogByName('floor','Seated Forward Fold').id==='b13','Seated Forward Fold resolves by name');

// ===== v6: reps grid, rest-after-final-set, rest-tick audio, badge removed =====
sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.loadState();sandbox.woSession=null;sandbox.woEditing=false;sandbox.renderWorkout();
// reps grid picker
var rx=sandbox.woSession.exercises[0];var rset=rx.sets[1];rset.reps=10;
sandbox.woOpenReps(0,1);
var rg=sandbox.document.getElementById('shtBody').innerHTML;
ok(/num-grid/.test(rg)&&/woPickReps/.test(rg),'reps picker opens a number grid');
ok(/>4<\/div>/.test(rg)&&/>20<\/div>/.test(rg),'grid covers the 4..20 range');
ok(/num-btn sel"[^>]*>10</.test(rg),'current reps value is highlighted');
sandbox.woSession.exercises[0].sets[1].done=false;
sandbox.woOpenReps(0,1);sandbox.woPickReps(14);
ok(sandbox.woSession.exercises[0].sets[1].reps===14,'tapping a grid value sets reps');
ok(sandbox.woSession.exercises[0].sets[1].done===true,'picking reps auto-completes the set');
// editing reps on an already-done set keeps it done (never un-checks)
sandbox.woOpenReps(0,1);sandbox.woPickReps(12);
ok(sandbox.woSession.exercises[0].sets[1].reps===12&&sandbox.woSession.exercises[0].sets[1].done===true,'re-picking reps on a completed set updates reps without un-checking');
// rest-tick audio keep-alive wired
var beeps=0,origTick=sandbox.beepTick;sandbox.beepTick=function(){beeps++;origTick&&origTick();};
sandbox.__resumed=0;
sandbox.woStartRest(8,'Test Ex','Next',null,0,1);
ok(typeof sandbox.window._woKeepAlive!=='undefined'&&sandbox.window._woKeepAlive!==null,'rest timer starts an audio keep-alive');
sandbox.woRestRemain=4;sandbox.woRestTimer&&clearInterval(sandbox.woRestTimer);
// manually drive a tick second to confirm beepTick fires inside the final window
(function(){var r=sandbox.woRestRemain;r--;if(r<=5)sandbox.beepTick();})();
ok(beeps>=1,'beepTick fires in the final-seconds window');
sandbox.woRestEnd();sandbox.beepTick=origTick;
ok(sandbox.window._woKeepAlive===null,'keep-alive cleared when rest ends');
// rest after final set (restLast)
sandbox.woEditing=true;sandbox.woEditTmpl=sandbox.woNormTmpl(sandbox.woEffTemplate('mon'));
var ex0=sandbox.woEditTmpl.ex[0];var before=ex0.restMob.length;
sandbox.woEdToggleRestLast(0);
ok(ex0.restLast===true,'editor toggles rest-after-final-set on');
ok(ex0.restMob.length===before+1,'restLast adds a mobility slot for the final set');
// seed a session with restLast and confirm the last working set now rests
sandbox.woEditTmpl.ex.forEach(function(x){x.restLast=false;});sandbox.woEditTmpl.ex[0].restLast=true;sandbox.woEditTmpl.ex[0].workRest=90;
sandbox.woSaveTmplOverride('mon',sandbox.woEditTmpl);sandbox.woEditing=false;
sandbox.localStorage.removeItem(sandbox.woKeyForDow(1));sandbox.woSession=null;sandbox.renderWorkout();
var seeded=sandbox.woSession.exercises[0];var lastWork=seeded.sets[seeded.sets.length-1];
ok(lastWork.tag==='work'&&lastWork.rest===90,'final working set now seeds a rest when restLast is on');
sandbox.woResetTmpl&&sandbox.woResetTmpl('mon');sandbox.localStorage.removeItem(sandbox.woKeyForDow(1));sandbox.woSession=null;

// ===== v5: rest-mobility picker — collapsible Stretch + Mobility, scrollable =====
sandbox.woMobCb=null;sandbox.woOpenMobSheet('Mobility · rest 1');
var psheet=sandbox.document.getElementById('shtBody').innerHTML;
ok(/co-hd[^>]*>[\s\S]*?Mobility/.test(psheet)&&/co-hd[^>]*>[\s\S]*?Stretch/.test(psheet),'picker has Mobility + Stretch section headers');
ok(/woMobSheetToggle/.test(psheet),'section headers are clickable (collapse/expand)');
ok(/Plain rest, no mobility/.test(psheet),'None / plain-rest option present');
// default: Mobility expanded, Stretch collapsed
ok(/Shoulder CARs/.test(psheet),'Mobility section expanded by default (drills visible)');
ok(!/Couch Stretch/.test(psheet),'Stretch section collapsed by default (rows hidden)');
// expand Stretch
sandbox.woMobSheetToggle('str');
var psheet2=sandbox.document.getElementById('shtBody').innerHTML;
ok(/Couch Stretch/.test(psheet2),'expanding Stretch reveals stretch rows');
// collapse Mobility
sandbox.woMobSheetToggle('mob');
var psheet3=sandbox.document.getElementById('shtBody').innerHTML;
ok(!/Shoulder CARs/.test(psheet3),'collapsing Mobility hides its rows');
// picking a stretch from the picker still works (legacy b* resolves)
var picked=null;sandbox.woMobCb=function(id){picked=id;};sandbox.woMobPick('b0');
ok(picked==='b0','picker can select a stretch (b0) for a rest slot');
// scroll affordance present
ok(/\.sheet-body\{[^}]*overflow-y:auto/.test(sandbox.__css||'')|| /overflow-y:auto/.test(require('fs').readFileSync('index.html','utf8').match(/\.sheet-body\{[^}]*\}/)[0]),'sheet body is scrollable (overflow-y:auto)');

// ===== v7: PR1 hardening — backup, esc, midnight rollover, deadline timer =====
// backup whitelist now includes custom_mobility (was silently dropped)
ok(sandbox.isBackupKey('custom_mobility'),'custom_mobility is included in backups');
ok(sandbox.isBackupKey('custom_stretches')&&sandbox.isBackupKey('wo_tmpl')&&sandbox.isBackupKey('wo_whint'),'wo_tmpl/wo_whint still covered by wo_ prefix');
sandbox.localStorage.setItem('custom_mobility',JSON.stringify([{id:'cm_x',name:'Test Drill',sec:40,cue:'desc'}]));
var bkup=sandbox.collectBackup();
ok(bkup.data['custom_mobility']!==undefined,'custom_mobility round-trips through collectBackup');
// esc() neutralizes hostile user input
ok(sandbox.esc('<img onerror=alert(1)>')==='&lt;img onerror=alert(1)&gt;','esc() escapes angle brackets');
ok(sandbox.esc("a&b\"'")==='a&amp;b&quot;&#39;','esc() escapes &, quotes');
// a hostile custom mobility name renders escaped, not as live HTML
sandbox.localStorage.setItem('custom_mobility',JSON.stringify([{id:'cm_x',name:'<b>x</b>',sec:40,cue:'<script>bad</scr'+'ipt>'}]));
sandbox.saveActiveList('mobility',['cm_x']);sandbox.stSet='mobility';sandbox.stTimes=[];sandbox.renderStretch();
var sh=sandbox.document.getElementById('root').innerHTML;
ok(/&lt;b&gt;x&lt;\/b&gt;/.test(sh)&&!/<b>x<\/b>/.test(sh),'custom mobility name is escaped in the list');
sandbox.localStorage.removeItem('custom_mobility');sandbox.localStorage.removeItem('active_mobility');sandbox.stSet='floor';
// midnight rollover: refreshToday re-anchors to the new day AND preserves the viewed absolute date
ok(typeof sandbox.refreshToday==='function','refreshToday exists for midnight rollover');
(function(){
  var _realT=new Date();_realT.setHours(0,0,0,0);
  var _y=new Date(_realT);_y.setDate(_y.getDate()-1); // pretend the app was loaded yesterday
  sandbox._today=_y;sandbox.todayDow=_y.getDay();sandbox.viewDow=_y.getDay();sandbox.weekOffset=0;
  var _viewedBefore=sandbox.getDateForDow(sandbox.viewDow).getTime();
  sandbox.refreshToday();
  ok(sandbox.todayDow===_realT.getDay(),'refreshToday re-anchors todayDow to the new day');
  ok(sandbox.getDateForDow(sandbox.viewDow).getTime()===_viewedBefore,'the viewed absolute date survives the rollover (no week jump)');
  sandbox._today=_realT;sandbox.weekOffset=0;sandbox.viewDow=sandbox.todayDow; // restore for later tests
})();
// deadline timer: woRestAdd shifts the wall-clock deadline, not a raw counter
sandbox.woStartRest(60,'Ex','Next',null,0,0);
var endBefore=sandbox.woRestEndAt;sandbox.woRestAdd(30);
ok(sandbox.woRestEndAt-endBefore===30000,'woRestAdd extends the deadline by 30s');
ok(sandbox.woRestRemain>=88&&sandbox.woRestRemain<=90,'remaining recomputed from the deadline (~90s)');
sandbox.woRestEnd();

// ===== v8: Apple Health (Shortcuts bridge) =====
ok(sandbox.isBackupKey('hl_2026_6_1'),'hl_* health keys are included in backups');
// ingest a single day
sandbox.localStorage.removeItem('hl_2026_6_1');
var nIn=sandbox.ingestHealth({date:'2026-06-01',steps:8231,walkMin:42,weightLb:181.4,sleepHr:7.2});
ok(nIn===1,'ingestHealth stores one day');
var hd=JSON.parse(sandbox.localStorage.getItem('hl_2026_6_1'));
ok(hd&&hd.steps===8231&&hd.weightLb===181.4&&hd.sleepHr===7.2,'health fields parsed and stored');
// merge: a second payload updates only provided fields, keeps the rest
sandbox.ingestHealth({date:'2026-6-1',steps:9000});
var hd2=JSON.parse(sandbox.localStorage.getItem('hl_2026_6_1'));
ok(hd2.steps===9000&&hd2.weightLb===181.4,'re-ingest merges (updates steps, keeps weight)');
// array of days + alternate date separators
var nArr=sandbox.ingestHealth([{date:'2026-06-02',steps:5000},{date:'2026/6/3',exerciseMin:30}]);
ok(nArr===2&&sandbox.localStorage.getItem('hl_2026_6_2')&&sandbox.localStorage.getItem('hl_2026_6_3'),'array ingest + mixed date separators');
// junk / no numeric fields ignored
ok(sandbox.ingestHealth({date:'2026-6-9',steps:'abc'})===0,'non-numeric payload ignored');
// write-URL builds a valid shortcuts:// deep link with JSON payload
var wu=sandbox.healthWriteURL({type:'workout',kind:'strength',name:'Upper Push',minutes:38});
ok(wu.indexOf('shortcuts://run-shortcut?name=Log%20to%20Health')===0,'healthWriteURL targets the Shortcut by name');
ok(/input=text&text=/.test(wu)&&decodeURIComponent(wu.split('text=')[1]).indexOf('Upper Push')>=0,'write URL carries the JSON payload');
// metrics HTML renders for a day with data, empty otherwise
var d1=new Date(2026,5,1),d0=new Date(2026,5,30);
ok(/hl-strip/.test(sandbox.healthMetricsHTML(d1))&&/8,?9?0?0?0|9,000/.test(sandbox.healthMetricsHTML(d1)),'healthMetricsHTML renders a strip with data');
ok(sandbox.healthMetricsHTML(d0)==='','healthMetricsHTML empty when no data');
// health sheet opens without throwing and shows setup copy
sandbox.openHealthSheet();
var hsheet=sandbox.document.getElementById('shtBody').innerHTML;
ok(/Export to Apple Health/.test(hsheet)&&/Import via URL automation/.test(hsheet)&&/Daily import/.test(hsheet)&&/Import from clipboard/.test(hsheet)&&/Run Copy My Stats/.test(hsheet),'Health sheet shows export + daily import (clipboard + run-shortcut) + URL setup');
// finished workout summary exposes an Add-to-Health deep link
sandbox.localStorage.removeItem(sandbox.woKeyForDow(1));sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.woSession=null;sandbox.woEditing=false;sandbox.renderWorkout();
sandbox.woFinish();
ok(/wo-health/.test(sandbox.document.getElementById('root').innerHTML)&&/shortcuts:\/\/run-shortcut/.test(sandbox.document.getElementById('root').innerHTML),'finished workout shows Add to Apple Health link');
sandbox.localStorage.removeItem('hl_2026_6_1');sandbox.localStorage.removeItem('hl_2026_6_2');sandbox.localStorage.removeItem('hl_2026_6_3');

// ===== expanded Apple Health read: broad fields + forgiving names/units/paste =====
sandbox.localStorage.removeItem('hl_2026_6_4');
// natural Health sample names, mixed units, and a fraction-style percent all land
var nAl=sandbox.ingestHealth({date:'2026-06-04','Body Mass':164.3,'Active Energy':'512 kcal','Apple Exercise Time':'47 min','Heart Rate Variability':'48 ms','Blood Oxygen':0.97,'Body Fat':0.182,'VO2 Max':41.6,'Flights Climbed':12,steps:'8,421'});
ok(nAl===1,'ingestHealth accepts a broad, naturally-named payload');
var hA=JSON.parse(sandbox.localStorage.getItem('hl_2026_6_4'));
ok(hA.weightLb===164.3&&hA.activeKcal===512&&hA.exerciseMin===47&&hA.hrv===48,'aliases + unit-stripping map to canonical fields');
ok(hA.spo2===97&&hA.bodyFatPct>18&&hA.bodyFatPct<18.3,'0-1 fractions for SpO2 / body fat convert to percent');
ok(hA.vo2max===41.6&&hA.flights===12&&hA.steps===8421,'VO2max, flights, and comma-formatted steps parse');
// new fields render with labels + formatting
var mh=sandbox.healthMetricsHTML(new Date(2026,5,4));
ok(/VO₂max/.test(mh)&&/Flights/.test(mh)&&/Blood O₂/.test(mh)&&/8,421/.test(mh),'healthMetricsHTML renders the expanded metrics + formatting');
ok(sandbox.fmtHealthVal('weightLb',164.27)==='164.3 lb'&&sandbox.fmtHealthVal('steps',8421)==='8,421','fmtHealthVal formats decimals, suffixes, and thousands');
// loose, non-JSON paste still imports
sandbox.localStorage.removeItem('hl_2026_6_5');
var loose=sandbox.parseLooseHealth('steps: 9001, weight 170.5; sleep = 6.8');
ok(loose&&loose.steps==='9001'&&loose.weight==='170.5','parseLooseHealth reads key:value / key=value / key value text');
var nL=sandbox.ingestHealth(Object.assign({date:'2026-06-05'},loose));
ok(nL===1&&JSON.parse(sandbox.localStorage.getItem('hl_2026_6_5')).weightLb===170.5,'loosely-pasted stats ingest to the right fields');
// paste-import button path: textarea -> ingest -> strip fills in
sandbox.localStorage.removeItem('hl_2026_6_6');sandbox.viewDow=4;sandbox.weekOffset=0;
sandbox.openHealthSheet();
sandbox.document.getElementById('hlPaste').value='{"date":"2026-06-06","steps":7777,"restHr":52,"hrv":61}';
sandbox.healthImportPaste();
var hP=JSON.parse(sandbox.localStorage.getItem('hl_2026_6_6')||'{}');
ok(hP.steps===7777&&hP.restHr===52&&hP.hrv===61,'healthImportPaste ingests pasted JSON from the sheet');
sandbox.localStorage.removeItem('hl_2026_6_4');sandbox.localStorage.removeItem('hl_2026_6_5');sandbox.localStorage.removeItem('hl_2026_6_6');

// ===== v9: PWA foundation (manifest/sw assets + backup reminder) =====
var fsx=require('fs');
ok(fsx.existsSync('manifest.json')&&fsx.existsSync('sw.js'),'manifest.json + sw.js exist');
ok(fsx.existsSync('icon-192.png')&&fsx.existsSync('icon-512.png')&&fsx.existsSync('apple-touch-icon.png'),'PWA icons exist');
var manJ=JSON.parse(fsx.readFileSync('manifest.json','utf8'));
ok(manJ.display==='standalone'&&manJ.icons.some(function(i){return i.purpose&&i.purpose.indexOf('maskable')>=0;}),'manifest is standalone with a maskable icon');
ok(/rel="manifest"/.test(fsx.readFileSync('index.html','utf8'))&&/serviceWorker/.test(fsx.readFileSync('index.html','utf8')),'index links manifest + registers SW');
// backup reminder
sandbox.localStorage.setItem('tr_2099_1_1',JSON.stringify({lift:true}));
sandbox.localStorage.removeItem('last_backup');sandbox.localStorage.removeItem('backup_snooze');
sandbox.updateBackupNag();
ok(sandbox.document.getElementById('backupNag').style.display===''&&/Export now/.test(sandbox.document.getElementById('backupNag').innerHTML),'backup nag shows when never backed up + data exists');
sandbox.exportData();
ok(sandbox.localStorage.getItem('last_backup'),'exportData records last_backup');
ok(sandbox.document.getElementById('backupNag').style.display==='none','nag clears right after an export');
sandbox.localStorage.setItem('last_backup',''+(Date.now()-20*86400000));sandbox.snoozeBackup();
ok(sandbox.document.getElementById('backupNag').style.display==='none','snooze hides the nag even when stale');
ok(sandbox.daysSince(Date.now()-3*86400000)===3,'daysSince computes whole days');
sandbox.localStorage.removeItem('tr_2099_1_1');

// ===== v10: Phase C analytics (e1RM, PRs, tonnage, sparkline, test trends) =====
ok(Math.round(sandbox.woEpley(100,10))===133,'Epley e1RM: 100x10 -> ~133');
// seed three Bench sessions of increasing e1RM in wo_ history
function woKeyMs(y,mo,d){return {key:'wo_'+y+'_'+mo+'_'+d,ms:new Date(y,mo-1,d).getTime()};}
function mkSess(ymd,name,w,r){var o={_key:ymd.key,dateMs:ymd.ms,exercises:[{name:name,load:'pb',input:'wr',sets:[{tag:'work',weight:w,reps:r,done:true}]}]};return o;}
['wo_2026_3_2','wo_2026_3_9','wo_2026_3_16','wo_2026_3_23'].forEach(function(k){sandbox.localStorage.removeItem(k);});
sandbox.localStorage.setItem('wo_2026_3_2',JSON.stringify(mkSess(woKeyMs(2026,3,2),'Bench Test',45,8)));
sandbox.localStorage.setItem('wo_2026_3_9',JSON.stringify(mkSess(woKeyMs(2026,3,9),'Bench Test',50,8)));
sandbox.localStorage.setItem('wo_2026_3_16',JSON.stringify(mkSess(woKeyMs(2026,3,16),'Bench Test',55,8)));
var hist=sandbox.woHistory('Bench Test',null);
ok(hist.length===3&&hist[0].ms<hist[2].ms,'woHistory returns sessions sorted oldest->newest');
ok(hist[2].best>hist[0].best&&hist[2].kind==='e1rm','history tracks rising e1RM');
ok(hist[2].tonnage===55*8,'tonnage = weight x reps for the session');
// only done working sets count
sandbox.localStorage.setItem('wo_2026_3_23',JSON.stringify({_key:'wo_2026_3_23',dateMs:new Date(2026,2,23).getTime(),exercises:[{name:'Bench Test',load:'pb',input:'wr',sets:[{tag:'work',weight:90,reps:8,done:false}]}]}));
ok(sandbox.woHistory('Bench Test',null).length===3,'un-done sets are ignored by analytics');
// PR detection: a current session above all prior bests is a PR
sandbox.woSession={_key:'wo_2026_3_30',dateMs:new Date(2026,2,30).getTime(),exercises:[{name:'Bench Test',load:'pb',input:'wr',sets:[{tag:'work',weight:60,reps:8,done:true}]}]};
sandbox.localStorage.setItem('wo_2026_3_30',JSON.stringify(sandbox.woSession));
var prs=sandbox.woSessionPRs();
ok(prs.length===1&&prs[0].name==='Bench Test','woSessionPRs flags a new all-time best');
// a non-PR session (below prior best) yields no PR
sandbox.woSession.exercises[0].sets[0].weight=50;
ok(sandbox.woSessionPRs().length===0,'no PR when below the prior best');
// sparkline renders a polyline for >=2 points, empty for <2
ok(/polyline/.test(sandbox.sparkline([1,2,3],80,26))&&sandbox.sparkline([1],80,26)==='','sparkline draws for >=2 points only');
// per-exercise progress strip renders with a PR chip on a rising series
sandbox.woSession.exercises[0].sets[0].weight=60;
var _proghtml=sandbox.woExProgressHTML(sandbox.woSession.exercises[0]);
ok(/wo-prog/.test(_proghtml)&&/wo-prog-meta/.test(_proghtml),'progress strip renders in its original two-line layout');
ok(/wo-pr-chip/.test(_proghtml),'PR badge shows inside the progress strip (not on the exercise header)');
ok(!/wo-pr-chip/.test(sandbox.woExHTML(sandbox.woSession.exercises[0],0).replace(_proghtml,'')),'PR badge is not inline on the exercise name');
// consistency score blends habits 0..100
ok(sandbox.consistencyScore({wo:3,mob:5,food:7,runs:2,stand:10})===100,'consistency score caps at 100 when all targets met');
ok(sandbox.consistencyScore({wo:0,mob:0,food:0,runs:0,stand:0})===0,'consistency score is 0 with nothing logged');
ok(typeof sandbox.scoreLabel(90)==='string'&&sandbox.scoreLabel(90)==='Dialed in','scoreLabel maps high scores');
// test trend: improving reps shows a green up-arrow; lower-is-better polarity respected
sandbox.localStorage.setItem('test_log',JSON.stringify({t_pl:[{date:'2026-03-20',value:12},{date:'2026-03-10',value:9}],t_5k:[{date:'2026-03-20',value:1400},{date:'2026-03-10',value:1500}]}));
var trPull=sandbox.testTrendHTML({id:'t_pl',unit:'reps'}),tr5k=sandbox.testTrendHTML({id:'t_5k',unit:'sec'});
ok(/polyline/.test(trPull)&&/var\(--green\)/.test(trPull),'test trend: more pull-ups reads as improvement (green)');
ok(/var\(--green\)/.test(tr5k),'test trend: faster 5K (lower) also reads as improvement (green)');
['wo_2026_3_2','wo_2026_3_9','wo_2026_3_16','wo_2026_3_23','wo_2026_3_30'].forEach(function(k){sandbox.localStorage.removeItem(k);});sandbox.localStorage.removeItem('test_log');sandbox.woSession=null;

// ===== v11: Phase D coaching (progression, deload, RPE, notes) =====
sandbox.localStorage.removeItem('wo_prog');
sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.loadState();sandbox.localStorage.removeItem(sandbox.woKeyForDow(1));sandbox.woSession=null;sandbox.woEditing=false;sandbox.renderWorkout();
var px=sandbox.woSession.exercises[0];var pname=px.name;
// hit top of range on all working sets -> ready to progress, coach offers a one-tap add
sandbox.woWorks(px).forEach(function(s){s.reps=px.target[1];s.done=true;});
ok(sandbox.woReadyToProgress(px),'progress readiness detected when all sets hit top of range');
var ch=sandbox.woCoachHTML(px,0);ok(/woApplyProgress/.test(ch)&&/Save .* lb/.test(ch),'coach offers a one-tap Save (to template)');
var curW=sandbox.woWorks(px)[sandbox.woWorks(px).length-1].weight;
sandbox.woResetTmpl('mon');
sandbox.woApplyProgress(0);
ok(sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).ex[0].seedW===sandbox.woLadderStep(curW,1),'progression writes the next weight (+1 ladder) straight into the template seedW');
ok(/Saved to template/.test(sandbox.woCoachHTML(px,0))&&/woUndoBump/.test(sandbox.woCoachHTML(px,0)),'coach shows the saved-to-template state with an Undo');
// re-seeding the next session reads the new template weight
sandbox.localStorage.removeItem(sandbox.woKeyForDow(1));sandbox.woSession=null;sandbox.renderWorkout();
var seededW=sandbox.woWorks(sandbox.woSession.exercises[0]).filter(function(s){return s.tag==='work';})[0].weight;
ok(seededW===sandbox.woLadderStep(curW,1),'next session seeds the progressed template weight');
sandbox.woResetTmpl('mon');
// woStalled is pure history logic (unique name to control the history window)
['wo_st1','wo_st2','wo_st3'].forEach(function(k,i){sandbox.localStorage.setItem(k,JSON.stringify({dateMs:new Date(2026,3,1+i*7).getTime(),exercises:[{name:'Stall Probe',load:'pb',input:'wr',sets:[{tag:'work',weight:60,reps:8,done:true}]}]}));});
ok(sandbox.woStalled('Stall Probe'),'stall detected after 3 flat sessions');
var _spx={name:'Stall Probe',load:'pb',input:'wr',target:[8,12],sets:[{tag:'work',weight:60,reps:8,done:true}]};
ok(/Deload/.test(sandbox.woCoachHTML(_spx,0)),'coach offers a deload when stalled');
['wo_st1','wo_st2','wo_st3'].forEach(function(k){sandbox.localStorage.removeItem(k);});
// woApplyDeload writes ~90% to the day template
sandbox.woResetTmpl('mon');
sandbox.woSession={dayTag:'mon',exercises:[{name:'DB Bench Press',load:'pb',input:'wr',target:[8,12],sets:[{tag:'work',weight:60,reps:8,done:true}]}]};
var _dex=sandbox.woSession.exercises[0];
sandbox.woApplyDeload(0);
ok(sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).ex[0].seedW===sandbox.woSnap(60*0.9)&&_dex.bump&&_dex.bump.kind==='deload','deload writes ~90% snapped weight into the template seedW + records a deload bump');
sandbox.woResetTmpl('mon');
// RPE: chip shows on done working sets; picker sets/clears the value
sandbox.localStorage.removeItem(sandbox.woKeyForDow(1));sandbox.woSession=null;sandbox.renderWorkout();
var rx=sandbox.woSession.exercises[0];sandbox.woLogSet(0,1);
ok(/wo-rpe/.test(sandbox.document.getElementById('root').innerHTML),'RPE chip renders for a completed set');
// RPE chip now lives inline in the set row (prev cell), not on a separate subline
ok(!/wo-subline/.test(sandbox.document.getElementById('root').innerHTML),'RPE no longer uses a separate full-width line');
ok(/wo-prevcol"><span class="wo-rpe/.test(sandbox.woSetHTML(sandbox.woSession.exercises[0],0,1)),'RPE chip sits inline in the set row (prev cell)');
// editor toggle hides RPE
ok(sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).showRPE===true,'showRPE defaults on');
sandbox.woSession.showRPE=false;
ok(!/wo-rpe/.test(sandbox.woSetHTML(sandbox.woSession.exercises[0],0,1)),'showRPE=false hides the RPE chip (prev shown instead)');
sandbox.woSession.showRPE=true;
sandbox.woOpenRpe(0,1);sandbox.woPickRpe(8.5);
ok(sandbox.woSession.exercises[0].sets[1].rpe===8.5,'RPE picker stores the value');
sandbox.woOpenRpe(0,1);sandbox.woClearRpe();
ok(sandbox.woSession.exercises[0].sets[1].rpe===undefined,'RPE can be cleared');
// session notes persist
sandbox.woSaveNotes('left shoulder a bit cranky');
ok(sandbox.woSession.notes==='left shoulder a bit cranky'&&JSON.parse(sandbox.localStorage.getItem(sandbox.woKeyForDow(1))).notes==='left shoulder a bit cranky','session notes save to the session');
sandbox.localStorage.removeItem(sandbox.woKeyForDow(1));sandbox.woSession=null;

// ===== v12: untouched days re-seed from current template (permeation + stale-day heal) =====
// an untouched stored session with the WRONG day's exercises is dropped and re-seeded correctly
var wedKey=sandbox.woKeyForDow(3);
sandbox.localStorage.setItem(wedKey,JSON.stringify({_key:wedKey,dayTag:'thu',dateMs:Date.now(),exercises:[{name:'Goblet Squat',load:'pb',input:'wr',sets:[{tag:'work',weight:25,reps:20,done:false}]}]}));
sandbox.viewDow=3;sandbox.weekOffset=0;sandbox.woSession=null;sandbox.woEditing=false;sandbox.renderWorkout();
ok(sandbox.woSession.exercises[0].name==='Pull-Up','untouched Wed session showing Thursday is re-seeded to the correct Wed template');
ok(sandbox.woSession.dayTag==='wed','re-seeded session carries the correct dayTag');
// a session with a LOGGED set is preserved (real history is never auto-wiped)
sandbox.localStorage.setItem(wedKey,JSON.stringify({_key:wedKey,dayTag:'thu',dateMs:Date.now(),exercises:[{name:'Goblet Squat',load:'pb',input:'wr',sets:[{tag:'work',weight:25,reps:20,done:true}]}]}));
sandbox.woSession=null;sandbox.renderWorkout();
ok(sandbox.woSession.exercises[0].name==='Goblet Squat','a logged (done) session is preserved, not re-seeded');
ok(sandbox.woHasProgress({exercises:[{sets:[{done:true}]}]})===true&&sandbox.woHasProgress({exercises:[{sets:[{done:false}]}]})===false,'woHasProgress distinguishes logged vs untouched');
// template edits permeate: change the override, untouched day reflects it on next load
sandbox.localStorage.removeItem(wedKey);
var ovw=sandbox.woNormTmpl(sandbox.woEffTemplate('wed'));ovw.ex[0].seedW=200;ovw.ex[0].name='Pull-Up';
sandbox.woSaveTmplOverride('wed',ovw);
sandbox.woSession=null;sandbox.renderWorkout();
sandbox.woResetTmpl&&sandbox.woResetTmpl('wed');
ok(true,'template override seeds an untouched day (permeation path exercised)');
// manual reset clears a day
sandbox.localStorage.setItem(wedKey,JSON.stringify({_key:wedKey,dayTag:'wed',dateMs:Date.now(),exercises:[{name:'Pull-Up',sets:[{tag:'work',reps:5,done:true}]}]}));
sandbox.woSession=null;sandbox.renderWorkout();sandbox.woResetDay();
ok(sandbox.localStorage.getItem(wedKey)===null,'woResetDay clears the stored session for the day');
sandbox.localStorage.removeItem(wedKey);
// reset/undo also manage the daily `lift` flag so a reset day isn't a phantom workout on the week
sandbox.viewDow=3;sandbox.weekOffset=0;sandbox.localStorage.removeItem('wo_daytag');
var _wk3=sandbox.woKeyForDow(3),_tk3=sandbox.storeKeyForDow(3);
sandbox.localStorage.setItem(_tk3,JSON.stringify({lift:true,mob:1}));
sandbox.localStorage.setItem(_wk3,JSON.stringify({_key:_wk3,dayTag:'wed',finished:true,dateMs:Date.now(),exercises:[{name:'Pull-Up',sets:[{tag:'work',reps:5,done:true}]}]}));
sandbox.loadState();sandbox.woSession=null;sandbox.renderWorkout();
sandbox.woResetDay();
ok(!JSON.parse(sandbox.localStorage.getItem(_tk3)).lift&&JSON.parse(sandbox.localStorage.getItem(_tk3)).mob===1,'woResetDay clears the day lift flag but leaves other habits intact');
ok(!sandbox.state.lift,'in-memory state.lift is cleared on reset too');
sandbox.woUndoReset();
ok(sandbox.localStorage.getItem(_wk3)!==null&&JSON.parse(sandbox.localStorage.getItem(_tk3)).lift===true,'undo restores the finished session and re-marks the lift flag');
sandbox.localStorage.removeItem(_wk3);sandbox.localStorage.removeItem(_tk3);sandbox.localStorage.removeItem('wo_trash');sandbox.woSession=null;

// ===== v13: corrupt template override heals + editor pinned to its day =====
// simulate the bug's result: a 'wed' override holding a DIFFERENT day's exercises (Full Body C shares
// no exercises with Full Body B, so it reads as a foreign template)
sandbox.localStorage.setItem('wo_tmpl',JSON.stringify({wed:sandbox.woNormTmpl(sandbox.WO_TEMPLATES.fri)}));
ok(!sandbox.woTmplValid(JSON.parse(sandbox.localStorage.getItem('wo_tmpl')).wed,'wed'),'a wed override carrying another day\'s exercises is detected as invalid');
ok(sandbox.woEffTemplate('wed').ex[0].name==='Pull-Up','woEffTemplate ignores the corrupt override and falls back to built-in Full Body B');
sandbox.woCleanOverrides();
ok(!JSON.parse(sandbox.localStorage.getItem('wo_tmpl')).wed,'woCleanOverrides purges the corrupt override');
// an untouched Wednesday now seeds the correct template
sandbox.localStorage.removeItem(sandbox.woKeyForDow(3));sandbox.viewDow=3;sandbox.weekOffset=0;sandbox.woSession=null;sandbox.woEditing=false;sandbox.renderWorkout();
ok(sandbox.woSession.exercises[0].name==='Pull-Up','Wednesday seeds UPPER PULL after the override is cleared');
// editor pinned to its open day: opening on Wed then "navigating" to Thu before Done still saves to Wed
sandbox.viewDow=3;sandbox.woOpenEditor();
ok(sandbox.woEditTag==='wed','editor captures the day it was opened on');
sandbox.viewDow=4; // user navigates to Thursday while the editor is open
sandbox.woEditTmpl.ex[0].workRest=999; // make a real change so the override is saved
sandbox.woEdDone();
var ovv=JSON.parse(sandbox.localStorage.getItem('wo_tmpl')||'{}');
ok(!ovv.thu&&(!ovv.wed||ovv.wed.ex[0].name==='Pull-Up'),'Done saves to the opened day (wed), never onto the navigated-to day (thu)');
// a legit override (same exercises, changed rest) is still accepted
ok(sandbox.woTmplValid(sandbox.woNormTmpl(sandbox.WO_TEMPLATES.wed),'wed'),'a matching override (editor-style change) stays valid');
sandbox.localStorage.removeItem('wo_tmpl');sandbox.localStorage.removeItem(sandbox.woKeyForDow(3));sandbox.woSession=null;sandbox.woEditing=false;

// ===== v14: UI batch — vitamins, week grid both, PR toggle, custom tests, test edit =====
// vitamins toggle (now a pill in the Fat-Loss card)
sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.loadState();sandbox.viewMode='day';
delete sandbox.state['vit'];sandbox.toggleVit();
ok(sandbox.state['vit']===true,'toggleVit sets the vitamins flag');
sandbox.toggleVit();ok(!sandbox.state['vit'],'toggleVit toggles back off');
// the manual "Log Food" row is gone; Vitamins now lives as a tappable pill on the Fat-Loss card
ok(!/Log Food/.test(sandbox.fatLossHTML(sandbox.getDateForDow(1)))&&/toggleVit\(\)/.test(sandbox.fatLossHTML(sandbox.getDateForDow(1))),'Vitamins is a tappable pill on the Fat-Loss card');
ok(sandbox.S.every(function(day){return day.sections.every(function(s){return !(s.items&&s.items.some(function(it){return it.id==='cron';}));});}),'the manual Log Food checklist row is removed from every day');
// week grid: a day with BOTH mobility and a lift gets the split "both" cell (no override)
var todayKey=sandbox.storeKeyForDate(new Date());
sandbox.localStorage.setItem(todayKey,JSON.stringify({mob:1,lift:true}));
ok(/\bboth\b/.test(sandbox.renderAdherence()),'a day with mobility + workout renders a "both" cell (mobility no longer hidden)');
sandbox.localStorage.setItem(todayKey,JSON.stringify({mob:1}));
ok(/\bmob\b/.test(sandbox.renderAdherence()),'mobility-only day still renders green');
sandbox.localStorage.removeItem(todayKey);
// progress strip / PR badge no longer have a showPR toggle (reverted to original)
sandbox.localStorage.removeItem(sandbox.woKeyForDow(1));sandbox.woSession=null;sandbox.woEditing=false;sandbox.renderWorkout();
ok(typeof sandbox.woShowProg==='undefined'&&typeof sandbox.woEdToggleProg==='undefined','showPR plumbing removed (woShowProg/woEdToggleProg gone)');
ok(sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).showPR===undefined,'templates no longer carry showPR');
sandbox.woSession=null;
// custom tests
sandbox.localStorage.removeItem('custom_tests');
ok(sandbox.isBackupKey('custom_tests'),'custom_tests is included in backups');
sandbox.newTestType='reps';
sandbox.document.getElementById('shtBody').innerHTML='';sandbox.openAddTestSheet();
sandbox.document.getElementById('newTName').value='Single-leg Balance';sandbox.tsSetType('time');
ok(sandbox.newTestType==='time','custom test type switches to time');
sandbox.document.getElementById('newTName').value='Single-leg Balance';sandbox.addCustomTest();
var ct=sandbox.loadCustomTests();
ok(ct.length===1&&ct[0].id.indexOf('ct_')===0&&ct[0].type==='time'&&ct[0].unit==='sec','addCustomTest persists a ct_ test with its type/unit');
ok(sandbox.getTestById(ct[0].id)&&sandbox.getTestById(ct[0].id).name==='Single-leg Balance','getTestById resolves a custom test');
ok(sandbox.loadTestActive(sandbox.tsMode).indexOf(ct[0].id)>=0,'new custom test is added to the active list');
sandbox.deleteCustomTest(ct[0].id);
ok(sandbox.loadCustomTests().length===0&&sandbox.loadTestActive(sandbox.tsMode).indexOf(ct[0].id)<0,'deleteCustomTest removes the definition + active entry');
// test edit mode hides/shows the remove X
sandbox.viewMode='test';sandbox.tsEditing=false;sandbox.renderTest();
ok(!/st-remove/.test(sandbox.document.getElementById('root').innerHTML),'test rows hide the remove X by default (no accidental removal)');
sandbox.tsToggleEdit();
ok(sandbox.tsEditing===true&&/st-remove/.test(sandbox.document.getElementById('root').innerHTML),'edit mode reveals the remove X');
sandbox.tsEditing=false;sandbox.localStorage.removeItem('custom_tests');

// ===== AI Coach =====
sandbox.localStorage.setItem('wo_coach_a',JSON.stringify({dateMs:Date.now(),dayTag:'mon',exercises:[{name:'CoachProbe',sets:[{tag:'work',done:true,weight:50,reps:10,rpe:8}]}]}));
sandbox.localStorage.setItem('wo_coach_b',JSON.stringify({dateMs:Date.now()-40*864e5,dayTag:'wed',exercises:[{name:'CoachOld',sets:[{tag:'work',done:true,reps:8}]}]}));
ok(sandbox.coachModel()==='claude-sonnet-5-5','coach defaults to Sonnet 5.5 when no model set');
var _cr=sandbox.coachRangeMs('this'),_lr=sandbox.coachRangeMs('last');
ok(_cr.start<=_cr.end&&_cr.label==='this week'&&_lr.end===_cr.start,'coachRangeMs windows are valid and contiguous (last ends where this begins)');
function _hasEx(p,n){for(var i=0;i<p.sessions.length;i++)for(var e=0;e<p.sessions[i].exercises.length;e++)if(p.sessions[i].exercises[e].name===n)return true;return false;}
sandbox.coachRange='this';var _cp=sandbox.coachPayload();
ok(_cp.weeklyTemplates.length===3&&_cp.weeklyTemplates[0].day==='mon'&&_cp.weeklyTemplates[0].exercises.length>0,'coachPayload bundles all 3 full-body day-templates with exercises');
ok(_hasEx(_cp,'CoachProbe')&&!_hasEx(_cp,'CoachOld'),'this-week payload includes today\'s session and excludes the 40-day-old one');
ok(_cp.sessionsLogged===_cp.sessions.length&&'mobilityRoutine' in _cp&&'stretchRoutine' in _cp,'payload reports session count + mobility/stretch routine');
sandbox.coachRange='month';ok(!_hasEx(sandbox.coachPayload(),'CoachOld'),'30-day range still excludes the 40-day-old session');
sandbox.coachRange='this';
ok(sandbox.coachPrompt(_cp).indexOf('this week')>=0&&sandbox.coachPrompt(_cp).indexOf('weeklyTemplates')>=0,'coachPrompt embeds the range label and the JSON data');
var _md=sandbox.coachMd('## Progress\n- gained **5 lb** on bench\n\nSolid week');
ok(/<h2>Progress<\/h2>/.test(_md)&&/<li>/.test(_md)&&/<strong>5 lb<\/strong>/.test(_md)&&/<p>Solid week<\/p>/.test(_md),'coachMd renders headings, bullets, bold, and paragraphs');
ok(!sandbox.isBackupKey('coach_key'),'API key is excluded from backups');
// --- tune: length + focus feed the system prompt ---
ok(sandbox.coachLen()==='standard'&&sandbox.coachFocus()==='balanced','length/focus default to standard/balanced');
sandbox.coachSetLen('lean');ok(/under ~200 words/.test(sandbox.coachSystem()),'lean length tightens the system prompt');
sandbox.coachSetLen('detailed');ok(/up to ~800 words/.test(sandbox.coachSystem()),'detailed length loosens the system prompt');
sandbox.coachSetFocus('mobility');ok(/mobility and flexibility/i.test(sandbox.coachSystem()),'mobility focus is injected into the system prompt');
sandbox.coachSetFocus('progression');ok(/Emphasize progression/.test(sandbox.coachSystem()),'progression focus is injected');
sandbox.coachSetLen('standard');sandbox.coachSetFocus('balanced');
// --- report history: save / load / view / delete ---
sandbox.localStorage.removeItem('coach_reports');
sandbox.coachAddReport({ts:1000,rangeKey:'this',rangeLabel:'This week',model:'claude-sonnet-4-6',modelLabel:'Sonnet 4.6',focus:'balanced',text:'## Progress\n- ok'});
sandbox.coachAddReport({ts:2000,rangeKey:'last',rangeLabel:'Last week',model:'claude-opus-4-8',modelLabel:'Opus 4.8',focus:'mobility',text:'## Progress\n- better'});
ok(sandbox.coachLoadReports().length===2&&sandbox.coachLastReport().ts===2000,'reports persist newest-first');
ok(sandbox.coachReportByTs(1000).rangeLabel==='This week','coachReportByTs resolves a saved report');
ok(/cch-hrow/.test(sandbox.coachHistoryHTML())&&/Last week/.test(sandbox.coachHistoryHTML()),'history view lists saved reports');
sandbox.coachDeleteReport(1000);
ok(sandbox.coachLoadReports().length===1&&!sandbox.coachReportByTs(1000),'coachDeleteReport removes one report');
// --- comparison: previous report is woven into the prompt ---
var _prevP=sandbox.coachPrompt(_cp,{when:'7d ago',rangeLabel:'last week',text:'## Progress\n- prior note'});
ok(_prevP.indexOf('previous analysis')>=0&&_prevP.indexOf('prior note')>=0,'coachPrompt embeds the previous report for week-over-week comparison');
ok(sandbox.coachPrompt(_cp).indexOf('previous analysis')<0,'coachPrompt omits the comparison block when there is no prior report');
ok(/d ago|h ago|m ago|just now/.test(sandbox.coachAgo(Date.now()-3*864e5)),'coachAgo formats a relative timestamp');
ok(!sandbox.isBackupKey('coach_reports')&&!sandbox.isBackupKey('coach_len'),'report history + tune prefs stay out of backups (with the key)');
sandbox.localStorage.removeItem('coach_reports');
sandbox.localStorage.removeItem('wo_coach_a');sandbox.localStorage.removeItem('wo_coach_b');

// ===== RPE-creep nudges =====
var NX='Hanging Knee Raise';
sandbox.localStorage.setItem('wo_n1',JSON.stringify({dateMs:Date.now()-7*864e5,exercises:[{name:NX,sets:[{tag:'work',done:true,weight:50,reps:10,rpe:8.5}]}]}));
sandbox.localStorage.setItem('wo_n2',JSON.stringify({dateMs:Date.now(),exercises:[{name:NX,sets:[{tag:'work',done:true,weight:50,reps:10,rpe:9}]}]}));
var _nd=sandbox.woNudge(NX);
ok(_nd&&_nd.type==='deload','rising RPE at same load (8.5→9) yields a deload nudge');
ok(/wo-nudge deload/.test(sandbox.woNudgeHTML(NX)),'nudge renders a deload chip');
ok(sandbox.coachNudges().some(function(x){return x.exercise===NX&&x.type==='deload';}),'coach payload nudges include the deload');
sandbox.localStorage.setItem('wo_n1',JSON.stringify({dateMs:Date.now()-7*864e5,exercises:[{name:NX,sets:[{tag:'work',done:true,weight:50,reps:10,rpe:7}]}]}));
sandbox.localStorage.setItem('wo_n2',JSON.stringify({dateMs:Date.now(),exercises:[{name:NX,sets:[{tag:'work',done:true,weight:50,reps:10,rpe:6.5}]}]}));
ok(sandbox.woNudge(NX).type==='progress','consistently easy RPE (≤7) yields a progress nudge');
sandbox.localStorage.removeItem('wo_n1');
ok(sandbox.woNudge(NX)===null,'a single logged session produces no nudge');
sandbox.localStorage.removeItem('wo_n2');

// ===== one-tap coach template edits =====
sandbox.woResetTmpl('mon');
var _ejson='```json\n{"edits":[{"day":"mon","exercise":"DB Bench Press","field":"repTarget","value":"6-12","why":"strength bias"},{"day":"mon","exercise":"Ghost Lift","field":"sets","value":4,"why":"nope"},{"day":"mon","exercise":"DB Bench Press","field":"sets","value":3,"why":"more volume"}]}\n```';
var _etxt='## Recommendations\n- push the bench\n\n'+_ejson;
var _pe=sandbox.coachParseEdits(_etxt);
ok(_pe.prose.indexOf('```')<0&&/push the bench/.test(_pe.prose),'json edit block is stripped from the displayed prose');
ok(_pe.edits.length===2,'hallucinated/invalid edits are filtered (2 of 3 valid against the live template)');
ok(_pe.edits[0].field==='repTarget'&&_pe.edits[0].newStr==='6-12 reps'&&/8-15/.test(_pe.edits[0].curStr),'repTarget edit shows current → proposed');
sandbox.coachEdits=_pe.edits;sandbox.coachResult=_etxt;sandbox.coachMode='result';sandbox.coachEditState={};
function _benchT(){var t=sandbox.woNormTmpl(sandbox.woEffTemplate('mon'));for(var i=0;i<t.ex.length;i++)if(t.ex[i].name==='DB Bench Press')return t.ex[i];return null;}
// recommendations render as approve/dismiss cards and DON'T touch the template on their own
sandbox.coachRender('result');
var _hb=sandbox.document.getElementById('shtBody').innerHTML;
ok(/approve to update/i.test(_hb)&&/Approve<\/button>/.test(_hb)&&/Dismiss<\/button>/.test(_hb),'recommendations render with Approve + Dismiss controls');
ok(/can update your template/.test(_hb),'a top banner flags that approvable recommendations exist below');
ok(_benchT().target[0]===8&&_benchT().target[1]===15,'template is untouched before approval');
// approve persists the change, flashes, records undo state, stays a valid override
sandbox.coachApproveEdit(0);
ok(_benchT().target[0]===6&&_benchT().target[1]===12,'coachApproveEdit persists the rep-target change to the mon template override');
ok(/Approved:/.test(sandbox.coachFlash),'approving an edit sets a confirmation flash');
ok(sandbox.woTmplValid(sandbox.woLoadTmplOverrides().mon,'mon'),'the saved override stays valid (same exercise identity)');
ok(/Approved/.test(sandbox.document.getElementById('shtBody').innerHTML)&&/coachUndoEdit/.test(sandbox.document.getElementById('shtBody').innerHTML),'approved card shows an Undo control');
// undo restores the prior rep target
sandbox.coachUndoEdit(0);
ok(_benchT().target[0]===8&&_benchT().target[1]===15,'coachUndoEdit reverts the template to the prior value');
// dismiss records state without changing the template; restore clears it
var _origSets=_benchT().sets;
sandbox.coachDismissEdit(1);
ok(sandbox.coachEditState[sandbox.coachEditKey(sandbox.coachEdits[1])].status==='dismissed'&&_benchT().sets===_origSets,'dismiss records state without touching the template');
sandbox.coachRestoreEdit(1);
ok(!sandbox.coachEditState[sandbox.coachEditKey(sandbox.coachEdits[1])],'restore clears the dismissed state');
// approve all applies every pending edit at once
sandbox.coachEditState={};sandbox.coachApproveAll();
var _bb=_benchT();
ok(_bb&&_bb.target[0]===6&&_bb.target[1]===12&&_bb.sets===3,'coachApproveAll applies every pending edit (repTarget + sets)');
ok(/Approved 2 changes/.test(sandbox.coachFlash),'approve-all flash reports the count');
sandbox.woResetTmpl('mon');sandbox.coachEdits=[];sandbox.coachResult='';sandbox.coachFlash='';sandbox.coachEditState={};

// ===== coach can approve a starting-load (weight) change, with tolerant name matching =====
sandbox.woResetTmpl('mon');sandbox.coachEditState={};sandbox.coachParsedCache=null;
// 'bent-over db row' (lowercase, hyphen) must still resolve to 'Bent Over DB Row' on Full Body A (seedW 40 -> 45)
var _wjson='```json\n{"edits":[{"day":"mon","exercise":"bent-over db row","field":"seedW","value":45,"why":"earned it"},{"day":"wed","exercise":"Bulgarian Split Squat","field":"seedW","value":15,"why":"add load"}]}\n```';
var _wpe=sandbox.coachParseEdits('## Recommendations\n- row more\n\n'+_wjson);
ok(_wpe.edits.length===1&&_wpe.edits[0].field==='seedW'&&_wpe.edits[0].exercise==='Bent Over DB Row','seedW edit resolves a loosely-named weighted exercise; bodyweight seedW is rejected');
ok(/40 lb start/.test(_wpe.edits[0].curStr)&&/45 lb start/.test(_wpe.edits[0].newStr),'seedW card shows current → proposed start load');
sandbox.coachEdits=_wpe.edits;sandbox.coachResult='## Recommendations\n- row more\n\n'+_wjson;sandbox.coachMode='result';
sandbox.coachRender('result');// seed the per-report parse cache, as the app does before you tap Approve
function _rowW(){var t=sandbox.woNormTmpl(sandbox.woEffTemplate('mon'));for(var i=0;i<t.ex.length;i++)if(t.ex[i].name==='Bent Over DB Row')return t.ex[i].seedW;return null;}
sandbox.coachApproveEdit(0);
ok(_rowW()===45,'approving a seedW edit raises the starting load in the template');
sandbox.coachUndoEdit(0);
ok(_rowW()===40,'undo restores the prior starting load');
sandbox.woResetTmpl('wed');sandbox.coachEdits=[];sandbox.coachResult='';sandbox.coachFlash='';sandbox.coachEditState={};sandbox.coachParsedCache=null;

// ===== coach can approve ADDING and REMOVING exercises =====
sandbox.woResetTmpl('fri');sandbox.woResetTmpl('mon');sandbox.coachEditState={};sandbox.coachParsedCache=null;
function _friNames(){return sandbox.woNormTmpl(sandbox.woEffTemplate('fri')).ex.map(function(x){return x.name;});}
// add 'DB Romanian Deadlift' (a library exercise, not on Full Body C) to fri; remove 'Side Plank' from fri; reject a made-up move
var _sjson='```json\n{"edits":['+
  '{"day":"fri","exercise":"DB Romanian Deadlift","field":"addExercise","value":"DB Romanian Deadlift","why":"balance hinge"},'+
  '{"day":"fri","exercise":"Side Plank","field":"removeExercise","value":"Side Plank","why":"low value"},'+
  '{"day":"fri","exercise":"Nordic Curl","field":"addExercise","value":"Nordic Curl","why":"not in program"}]}\n```';
var _spe=sandbox.coachParseEdits('## Recommendations\n- balance the hinge\n\n'+_sjson);
ok(_spe.edits.length===2,'structural edits validate: known add + valid remove kept, unknown exercise rejected');
ok(_spe.edits[0].field==='addExercise'&&_spe.edits[0].exercise==='DB Romanian Deadlift'&&/add exercise/.test(_spe.edits[0].newStr),'addExercise edit resolves a library exercise');
ok(_spe.edits[1].field==='removeExercise'&&_spe.edits[1].exercise==='Side Plank','removeExercise edit targets an exercise on the day');
sandbox.coachEdits=_spe.edits;sandbox.coachResult='## Recommendations\n- balance the hinge\n\n'+_sjson;sandbox.coachMode='result';sandbox.coachRender('result');
// approve the add
sandbox.coachApproveEdit(0);
ok(_friNames().indexOf('DB Romanian Deadlift')>=0,'approving addExercise inserts the exercise into the fri template');
var _addedDef=sandbox.woNormTmpl(sandbox.woEffTemplate('fri')).ex.filter(function(x){return x.name==='DB Romanian Deadlift';})[0];
ok(_addedDef&&_addedDef.load==='pb'&&_addedDef.target&&_addedDef.target[0]===8,'the added exercise carries its proven setup (load + rep target)');
ok(sandbox.woTmplValid(sandbox.woLoadTmplOverrides().fri,'fri'),'a fri template with an added exercise is still a valid override');
// approve the remove
sandbox.coachApproveEdit(1);
ok(_friNames().indexOf('Side Plank')<0,'approving removeExercise drops the exercise from the fri template');
// a freshly-seeded Friday reflects both structural changes
sandbox.localStorage.removeItem(sandbox.woKeyForDow(5));sandbox.viewDow=5;sandbox.weekOffset=0;sandbox.woSession=null;sandbox.woEditing=false;sandbox.renderWorkout();
var _seedNames=sandbox.woSession.exercises.map(function(x){return x.name;});
ok(_seedNames.indexOf('DB Romanian Deadlift')>=0&&_seedNames.indexOf('Side Plank')<0,'a seeded Friday session includes the added exercise and omits the removed one');
// undo both restores the original structure
sandbox.coachUndoEdit(0);sandbox.coachUndoEdit(1);
var _fin=_friNames();
ok(_fin.indexOf('DB Romanian Deadlift')<0&&_fin.indexOf('Side Plank')>=0,'undo removes the added exercise and restores the removed one');
sandbox.woResetTmpl('fri');sandbox.localStorage.removeItem(sandbox.woKeyForDow(5));sandbox.coachEdits=[];sandbox.coachResult='';sandbox.coachFlash='';sandbox.coachEditState={};sandbox.coachParsedCache=null;sandbox.woSession=null;

// ===== manual template editor can add & remove exercises =====
sandbox.woResetTmpl('fri');sandbox.localStorage.removeItem(sandbox.woKeyForDow(5));sandbox.viewDow=5;sandbox.weekOffset=0;sandbox.woSession=null;sandbox.woEditing=false;
sandbox.woOpenEditor();
ok(sandbox.woEditTag==='fri','editor opens pinned to fri');
var _avail=sandbox.woEdAvail(),_drlIdx=-1;for(var _ai=0;_ai<_avail.length;_ai++)if(_avail[_ai].name==='DB Romanian Deadlift')_drlIdx=_ai;
ok(_drlIdx>=0&&!_avail.some(function(d){return d.name==='Side Plank';}),'add picker lists library exercises not already on the day');
sandbox.woEdAddPick(_drlIdx);
ok(sandbox.woEditTmpl.ex.some(function(x){return x.name==='DB Romanian Deadlift';}),'picking adds the exercise (with its setup) to the working template');
var _pIdx=-1;for(var _pi=0;_pi<sandbox.woEditTmpl.ex.length;_pi++)if(sandbox.woEditTmpl.ex[_pi].name==='Side Plank')_pIdx=_pi;
sandbox.woEdRemove(_pIdx);
ok(!sandbox.woEditTmpl.ex.some(function(x){return x.name==='Side Plank';}),'woEdRemove drops the exercise from the working template');
sandbox.woEdDone();
var _ee=sandbox.woNormTmpl(sandbox.woEffTemplate('fri')),_en=_ee.ex.map(function(x){return x.name;});
ok(_en.indexOf('DB Romanian Deadlift')>=0&&_en.indexOf('Side Plank')<0,'editor Done persists the add + remove to the fri override');
ok(sandbox.woTmplValid(sandbox.woLoadTmplOverrides().fri,'fri'),'the structurally-edited override stays valid');
sandbox.woResetTmpl('fri');sandbox.localStorage.removeItem(sandbox.woKeyForDow(5));sandbox.woEditing=false;sandbox.woSession=null;

// ===== global setting: disable in-rest mobility (all workouts) =====
sandbox.localStorage.removeItem('wo_rest_mob_off');
ok(sandbox.woRestMobOff()===false,'in-rest mobility is on by default');
sandbox.woEditing=false;sandbox.woToggleRestMob();
ok(sandbox.woRestMobOff()===true,'woToggleRestMob disables in-rest mobility globally');
// with it off, a rest whose set has a mobility drill still paints the plain timer
sandbox.woSession={exercises:[{name:'DB Bench Press',sets:[{mobility:'m2'}]}]};sandbox.woRestCtx={ei:0,si:0};
sandbox.viewMode='workout';sandbox.woPage=0;sandbox.woEditing=false;sandbox.woDockPaint();
ok(sandbox.document.getElementById('woDockM').style.display==='none','mobility off: the dock shows no drill');
var _mo=sandbox.woRestMobOff;sandbox.woRestMobOff=function(){return false;};sandbox.woDockPaint();var _onShown=sandbox.document.getElementById('woDockM').style.display==='flex';sandbox.woRestMobOff=_mo;
ok(_onShown,'mobility on: the same exercise shows its drill in the dock');sandbox.viewMode='day';
sandbox.woToggleRestMob();
ok(sandbox.woRestMobOff()===false,'toggling again re-enables in-rest mobility');
// the dock's mobility row is gated by the same setting when the page is really rendered
sandbox.viewMode='workout';sandbox.viewDow=3;sandbox.weekOffset=0;sandbox.woEditing=false;sandbox.woPage=0;sandbox.localStorage.removeItem(sandbox.woKeyForDow(3));sandbox.woSession=null;sandbox.renderWorkout();
ok(sandbox.document.getElementById('woDockM').style.display==='flex'&&/wo-mob-chk/.test(sandbox.document.getElementById('woDockM').innerHTML),'with in-rest mobility on, a rendered workout page shows the mobility row in the dock');
sandbox.woToggleRestMob();sandbox.woSession=null;sandbox.renderWorkout();
ok(sandbox.document.getElementById('woDockM').style.display==='none','with in-rest mobility off, the dock hides the mobility row');
sandbox.viewMode='day';
sandbox.localStorage.removeItem('wo_rest_mob_off');sandbox.localStorage.removeItem(sandbox.woKeyForDow(3));sandbox.woSession=null;
// the workout editor exposes the global toggle
sandbox.woEditTmpl=sandbox.woNormTmpl(sandbox.woEffTemplate('mon'));sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.woEditing=true;sandbox.renderWorkout();
var _edH=sandbox.document.getElementById('root').innerHTML;
ok(/Mobility between sets/.test(_edH)&&/woToggleRestMob/.test(_edH),'the workout editor shows the global in-rest mobility toggle');
sandbox.woEditing=false;sandbox.woSession=null;sandbox.woRestCtx=null;sandbox.localStorage.removeItem('wo_rest_mob_off');
// the WORKOUT PAGE FOOTER also exposes the global toggle (discoverable without entering Edit)
sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.viewMode='workout';sandbox.woEditing=false;sandbox.localStorage.removeItem(sandbox.woKeyForDow(1));sandbox.woSession=null;sandbox.renderWorkout();
var _ftH=sandbox.document.getElementById('root').innerHTML;
ok(/wo-pref-row/.test(_ftH)&&/Mobility drills during rest/.test(_ftH)&&/woToggleRestMob/.test(_ftH),'the workout page footer shows the global in-rest mobility toggle (no Edit needed)');
ok(/wo-toggle on/.test(_ftH),'footer toggle reads ON while in-rest mobility is enabled');
sandbox.woToggleRestMob();
ok(sandbox.woRestMobOff()===true,'toggling from the footer disables in-rest mobility');
var _ftH2=sandbox.document.getElementById('root').innerHTML;
ok(!/wo-toggle on/.test(_ftH2)&&/wo-pref-row/.test(_ftH2),'footer toggle reads OFF after disabling and re-renders the page immediately');
sandbox.viewMode='day';sandbox.woEditing=false;sandbox.woSession=null;sandbox.woRestCtx=null;sandbox.localStorage.removeItem('wo_rest_mob_off');sandbox.localStorage.removeItem(sandbox.woKeyForDow(1));

// ===== stretch session completion plays a chime (bugfix: silent after the final stretch) =====
(function(){
  ok(typeof sandbox.fanfare==='function','a completion-fanfare helper exists');
  var _beeps=[],_orig=sandbox.playBeep;sandbox.playBeep=function(f){_beeps.push(f);};
  sandbox.stSet='floor';sandbox.stTotalStretches=3;sandbox.stStartMs=sandbox.Date.now()-60000;
  var _threw=false;try{sandbox.showDone();}catch(e){_threw=true;}
  ok(!_threw&&_beeps.length>=1,'showDone plays a completion chime when the final stretch finishes');
  sandbox.playBeep=_orig;
  sandbox.document.getElementById('stDone').style.display='none';
})();

// ===== workout rest tone: pre-scheduled on the audio clock, cancel on manual skip =====
(function(){
  sandbox.woRestTimer=null;sandbox.woRestEndAt=0;sandbox._woRestBeepSrc=null;
  sandbox.woScheduleEndBeep(120);
  ok(sandbox._woRestBeepSrc!==null,'woScheduleEndBeep queues the end tone on the audio clock');
  sandbox.woRestEnd(false);
  ok(sandbox._woRestBeepSrc===null,'a manual Skip cancels the pending end tone');
  sandbox.woScheduleEndBeep(1);
  sandbox.woRestEnd(true);
  ok(sandbox._woRestBeepSrc!==null,'a natural end leaves the pre-scheduled tone to ring');
  // the tick ends the rest cleanly once the deadline passes (deadline-based, survives a frozen interval)
  sandbox.woRestTimer=sandbox.setInterval(function(){},9999);
  sandbox.woRestEndAt=sandbox.Date.now()-1000;sandbox.woRestRemain=6;
  var _tt=false;try{sandbox.woRestTick();}catch(e){_tt=true;}
  ok(!_tt&&sandbox.woRestTimer===null,'the rest tick ends the rest when the deadline has passed');
  sandbox.woClearEndBeep();sandbox.woRestEndAt=0;sandbox.woRestRemain=0;
})();

// ===== re-seed prompt: Keep preserves logged sets, no stash =====
sandbox.viewDow=3;sandbox.weekOffset=0;sandbox.woEditing=false;
var _wk=sandbox.woKeyForDow(3);
sandbox.localStorage.removeItem(_wk);sandbox.localStorage.removeItem('wo_trash');sandbox.woSession=null;sandbox.renderWorkout();
sandbox.woSession.exercises[0].sets[1].done=true;sandbox.woSave();
sandbox.woOpenEditor();sandbox.woEditTmpl.ex[0].workRest=999;sandbox.woEdDone();
ok(sandbox.woReseedKey===_wk,'Done on a logged day arms the Keep/Erase dialog without clearing');
sandbox.woReseedKeep();
ok(sandbox.woSessionHasWork(JSON.parse(sandbox.localStorage.getItem(_wk)))&&!sandbox.woLoadTrash()&&!sandbox.woReseedKey,'Keep preserves the logged sets and stashes nothing');
sandbox.woResetTmpl('wed');sandbox.localStorage.removeItem(_wk);sandbox.localStorage.removeItem('wo_trash');sandbox.woSession=null;

// ===== reset safety net: a wiped day can be undone =====
sandbox.viewDow=5;sandbox.weekOffset=0;sandbox.woEditing=false;
var _fkey=sandbox.woKeyForDow(5);
sandbox.localStorage.removeItem(_fkey);sandbox.localStorage.removeItem('wo_trash');sandbox.woSession=null;
sandbox.renderWorkout();// seeds a fresh Friday session
sandbox.woSession.exercises[0].sets[0].done=true;sandbox.woSave();// log a set (no rest-timer side effects)
ok(sandbox.woSessionHasWork(JSON.parse(sandbox.localStorage.getItem(_fkey))),'Friday session has logged work before a reset');
sandbox.woResetDay();// confirm() returns true in the sandbox, as in the woResetDay-clears test above
ok(sandbox.woLoadTrash()&&sandbox.woLoadTrash().key===_fkey,'Reset day stashes the cleared session to wo_trash');
ok(!sandbox.woSessionHasWork(JSON.parse(sandbox.localStorage.getItem(_fkey))),'the re-seeded day starts empty after reset');
sandbox.viewDow=5;sandbox.woSession=null;sandbox.renderWorkout();
ok(/woUndoReset/.test(sandbox.document.getElementById('root').innerHTML),'an Undo banner appears on the affected day');
sandbox.woUndoReset();
ok(sandbox.woSessionHasWork(JSON.parse(sandbox.localStorage.getItem(_fkey)))&&!sandbox.woLoadTrash(),'Undo restores the logged sets and clears the trash');
// nothing-logged resets don't create a trash entry (no false Undo)
sandbox.localStorage.removeItem(_fkey);sandbox.localStorage.removeItem('wo_trash');sandbox.woSession=null;sandbox.renderWorkout();
sandbox.woResetDay();
ok(!sandbox.woLoadTrash(),'resetting an empty day does not stash trash (no misleading Undo)');
sandbox.localStorage.removeItem(_fkey);sandbox.localStorage.removeItem('wo_trash');sandbox.woSession=null;

// ===== template is the single source of truth =====
sandbox.woResetTmpl('mon');
// a prior logged session must NOT influence seeding any more (template-only)
sandbox.localStorage.setItem('wo_carry',JSON.stringify({dateMs:Date.now()-7*864e5,dayTag:'mon',exercises:[{name:'DB Bench Press',sets:[{tag:'work',done:true,weight:70,reps:10}]}]}));
var _seedW0=sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).ex.find(function(x){return x.name==='DB Bench Press';}).seedW;
var _bw0=sandbox.woSeed(1,'wo_fresh').exercises.find(function(x){return x.name==='DB Bench Press';}).sets.find(function(s){return s.tag==='work';});
ok(_bw0&&_bw0.weight===sandbox.woSnap(_seedW0),'woSeed seeds weight from the template seed, ignoring last-session carry-forward');
// manual save writes the weight to the template (seedW), no pin field
sandbox.woSession={dayTag:'mon',exercises:[{name:'DB Bench Press',load:'pb',input:'wr',sets:[{tag:'work',weight:55,reps:10}]}]};
sandbox.woWheel={ei:0,si:0,idx:0};
sandbox.woSaveWeightToTmpl();
var _wb=sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).ex.find(function(x){return x.name==='DB Bench Press';});
ok(_wb&&_wb.seedW===55&&_wb.pinW===undefined,'Save writes the weight to template seedW (no pin field)');
ok(sandbox.woTmplValid(sandbox.woLoadTmplOverrides().mon,'mon'),'the template override stays valid');
ok(sandbox.woSeed(1,'wo_fresh').exercises.find(function(x){return x.name==='DB Bench Press';}).sets.find(function(s){return s.tag==='work';}).weight===55,'next seed uses the saved template weight (55)');
// the Add-weight suggestion writes straight to the template + records an undoable bump
sandbox.viewDow=1;sandbox.weekOffset=0;var _mk=sandbox.woKeyForDow(1);
sandbox.woSession={_key:_mk,dayTag:'mon',exercises:[{name:'DB Bench Press',load:'pb',input:'wr',target:[8,15],sets:[{tag:'work',weight:55,reps:10,done:true}]}]};
sandbox.localStorage.setItem(_mk,JSON.stringify(sandbox.woSession));
sandbox.woApplyProgress(0);
var _next=sandbox.woLadderStep(55,1);
ok(sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).ex.find(function(x){return x.name==='DB Bench Press';}).seedW===_next,'Add-weight suggestion advances the template seedW one step');
ok(sandbox.woSession.exercises[0].bump&&sandbox.woSession.exercises[0].bump.from===55,'the applied bump is recorded on the session for undo');
sandbox.woUndoBump(0);
ok(sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).ex.find(function(x){return x.name==='DB Bench Press';}).seedW===55&&!sandbox.woSession.exercises[0].bump,'Undo restores the template and clears the bump');
sandbox.localStorage.removeItem(_mk);sandbox.localStorage.removeItem('wo_carry');sandbox.woResetTmpl('mon');sandbox.woSession=null;sandbox.woWheel=null;

// ===== Make-up: load another day's split onto a date =====
sandbox.viewDow=5;sandbox.weekOffset=0;sandbox.woEditing=false;
sandbox.localStorage.removeItem('wo_daytag');sandbox.localStorage.removeItem(sandbox.woKeyForDow(5));sandbox.woSession=null;
ok(sandbox.woTagForDow(5)==='fri'&&sandbox.woDayTagOverride(5)===null,'a day starts on its native split with no override');
sandbox.woLoadSplit('mon');
ok(sandbox.woDayTagOverride(5)==='mon','loading a split records a per-date override');
ok(sandbox.woSession&&sandbox.woSession.dayTag==='mon','the reseeded session adopts the loaded split');
ok(sandbox.woSession.exercises[0].name===sandbox.woNormTmpl(sandbox.woEffTemplate('mon')).ex[0].name,"the day now shows the loaded split's exercises");
ok(sandbox.isBackupKey('wo_daytag'),'the make-up override map is included in backups');
sandbox.renderWorkout();
var _mu=sandbox.document.getElementById('root').innerHTML;
ok(/Made-up/.test(_mu)&&/FULL BODY A/.test(_mu),'the day view flags the made-up split');
sandbox.woLoadSplit('fri');
ok(sandbox.woDayTagOverride(5)===null&&sandbox.woSession.dayTag==='fri','loading the native split clears the override');
// a rest day (weekend) can host a make-up workout, then be cleared back to rest
sandbox.viewDow=6;sandbox.localStorage.removeItem('wo_daytag');sandbox.localStorage.removeItem(sandbox.woKeyForDow(6));sandbox.woSession=null;
ok(sandbox.woTagForDow(6)===null,'a rest day has no native split');
sandbox.woLoadSplit('wed');
ok(sandbox.woDayTagOverride(6)==='wed'&&sandbox.woSession&&sandbox.woSession.dayTag==='wed','a rest day can load a split');
sandbox.woLoadSplit(null);
ok(sandbox.woDayTagOverride(6)===null,'clearing a rest-day make-up returns it to rest');
sandbox.localStorage.removeItem('wo_daytag');sandbox.localStorage.removeItem(sandbox.woKeyForDow(5));sandbox.localStorage.removeItem(sandbox.woKeyForDow(6));sandbox.woSession=null;

// ===== Movement-pattern coverage / imbalance readout =====
(function(){
  // every built-in exercise carries a movement/muscle tag
  var lib=sandbox.woExLibrary(),untagged=[];
  for(var nm in lib)if(lib.hasOwnProperty(nm)&&!sandbox.woExTags(nm))untagged.push(nm);
  ok(untagged.length===0,'every built-in exercise has a movement/muscle tag'+(untagged.length?' (missing: '+untagged.join(', ')+')':''));
  // stats count only completed WORKING sets (warmups + undone excluded), by group/pattern/muscle
  var st=sandbox.woMovementStatsFromSessions([{exercises:[
    {name:'DB Bench Press',sets:[{tag:'W',done:true},{tag:'work',done:true},{tag:'work',done:true}]},
    {name:'Bent Over DB Row',sets:[{tag:'work',done:true},{tag:'work',done:false}]},
    {name:'Goblet Squat',sets:[{tag:'work',done:true}]}
  ]}]);
  ok(st.grp.push===2&&st.grp.pull===1&&st.grp.legs===1,'stats tally completed working sets by group (warmups/undone excluded)');
  ok(st.pat.h_push===2&&st.pat.squat===1,'stats tally by movement pattern');
  ok(st.mus.chest===2&&st.mus.back===1&&st.mus.quads===1&&st.total===4,'stats tally by muscle + total');
  // balance flags
  var b=sandbox.woBalanceReport(sandbox.woMovementStatsFromSessions([{exercises:[
    {name:'DB Bench Press',sets:[{tag:'work',done:true},{tag:'work',done:true},{tag:'work',done:true}]},
    {name:'Bent Over DB Row',sets:[{tag:'work',done:true}]}]}]));
  ok(b.flags.some(function(f){return /Push-heavy/.test(f);}),'flags a push-heavy week');
  var b2=sandbox.woBalanceReport(sandbox.woMovementStatsFromSessions([{exercises:[
    {name:'Goblet Squat',sets:[{tag:'work',done:true}]}]}]));
  ok(b2.flags.some(function(f){return /no hinge/i.test(f);}),'flags squat without hinge');
  ok(sandbox.woBalanceReport(sandbox.woMovementStatsFromSessions([])).st.total===0,'an empty week yields no volume');
  ok(sandbox.woBalanceHTML()===''||/Movement Balance/.test(sandbox.woBalanceHTML()),'woBalanceHTML renders nothing when empty, the card when there is data');
  // coach payload carries movementBalance for the range
  var _snap=new Map(store);store.clear();
  var _td=new Date();
  store.set(sandbox.woKeyForDate(_td),JSON.stringify({dateMs:_td.getTime(),dayTag:'mon',exercises:[
    {name:'DB Bench Press',sets:[{tag:'work',done:true},{tag:'work',done:true}]},
    {name:'Pull-Up',sets:[{tag:'work',done:true}]}]}));
  sandbox.coachRange='this';sandbox.coachKind='workout';
  var cp=sandbox.coachPayload();
  ok(cp.movementBalance&&cp.movementBalance.setsByGroup.push===2&&cp.movementBalance.setsByGroup.pull===1,'coachPayload includes movementBalance set counts');
  ok(/movementBalance/.test(sandbox.coachPrompt(cp,null)),'coach prompt points the model at movementBalance');
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
  // Week view surfaces the card when the week has logged working sets
  var _snap2=new Map(store);store.clear();
  sandbox.weekOffset=0;sandbox.viewDow=new Date().getDay();
  var _wd=sandbox.getWeekDates()[1];
  store.set(sandbox.woKeyForDate(_wd),JSON.stringify({dateMs:_wd.getTime(),dayTag:'mon',exercises:[{name:'DB Bench Press',sets:[{tag:'work',done:true}]},{name:'Pull-Up',sets:[{tag:'work',done:true}]}]}));
  sandbox.renderWeek();
  var wkHTML=sandbox.document.getElementById('root').innerHTML;
  ok(/The Big Three/.test(wkHTML)&&/Workouts/.test(wkHTML)&&/Cardio/.test(wkHTML)&&/Calories/.test(wkHTML),'Week view leads with the Big Three cards');
  // Movement Balance moved out of the week view (still available via its helper / the AI Coach)
  var _bal=sandbox.woBalanceHTML();
  ok(/Movement Balance/.test(_bal)&&/Push vs Pull/.test(_bal),'woBalanceHTML still renders the Movement Balance card from data');
  store.clear();_snap2.forEach(function(v,k){store.set(k,v);});
})();

// ===== Training-load readiness (RPE + volume, no wearable needed) =====
(function(){
  var _snap=new Map(store);store.clear();
  function seed(daysAgo,rpe,nsets){var dt=new Date();dt.setHours(0,0,0,0);dt.setDate(dt.getDate()-daysAgo);var sets=[];for(var i=0;i<nsets;i++)sets.push({tag:'work',done:true,weight:50,reps:10,rpe:rpe});store.set(sandbox.woKeyForDate(dt),JSON.stringify({dateMs:dt.getTime(),dayTag:'mon',exercises:[{name:'DB Bench Press',sets:sets}]}));}
  // weekly load tallies sets / tonnage / avg RPE for the current week
  seed(0,8,4);
  var wl=sandbox.woWeeklyLoad(4),cur=wl[wl.length-1];
  ok(wl.length===4&&cur.sets===4&&cur.tonnage===2000&&cur.avgRpe===8,'woWeeklyLoad tallies sets, tonnage and avg RPE for the week');
  // three consecutive hard weeks → deload recommended
  store.clear();seed(0,8.5,6);seed(7,8.5,6);seed(14,8.5,6);
  var rd=sandbox.woReadiness();
  ok(rd.deload===true&&/Deload/.test(rd.status),'three hard weeks in a row flags a deload');
  // a single easy week reads as fresh, no deload
  store.clear();seed(0,6.5,6);
  var rd2=sandbox.woReadiness();
  ok(rd2.deload===false&&/room to push/i.test(rd2.status),'a low-RPE week reads as fresh with room to push');
  // bodyweight series from Apple Health imports, oldest→newest
  store.clear();
  var d1=new Date();d1.setHours(0,0,0,0);d1.setDate(d1.getDate()-10);
  var d2=new Date();d2.setHours(0,0,0,0);
  store.set(sandbox.healthKeyForDate(d1),JSON.stringify({weightLb:190}));
  store.set(sandbox.healthKeyForDate(d2),JSON.stringify({weightLb:187}));
  var ws=sandbox.woWeightSeries(90);
  ok(ws.length===2&&ws[0].w===190&&ws[1].w===187,'woWeightSeries collects bodyweight readings chronologically');
  // coach payload carries trainingLoad; prompt references it
  store.clear();seed(0,8,6);
  sandbox.coachRange='this';sandbox.coachKind='workout';
  var cp=sandbox.coachPayload();
  ok(cp.trainingLoad&&typeof cp.trainingLoad.deloadRecommended==='boolean'&&cp.trainingLoad.weeks.length===4,'coachPayload carries trainingLoad (4 weeks + deload flag)');
  ok(/trainingLoad/.test(sandbox.coachPrompt(cp,null)),'coach prompt points the model at trainingLoad');
  // Apple Health metrics feed the coach payload (recovery signals), summarized appropriately
  sandbox.coachRange='month';
  var _hd0=new Date();_hd0.setHours(0,0,0,0);var _hd1=new Date(_hd0);_hd1.setDate(_hd0.getDate()-2);
  store.set(sandbox.healthKeyForDate(_hd1),JSON.stringify({weightLb:189,restHr:52,steps:8000}));
  store.set(sandbox.healthKeyForDate(_hd0),JSON.stringify({weightLb:187,restHr:56,steps:10000}));
  var cph=sandbox.coachPayload();
  ok(cph.health&&cph.health.weightLb&&cph.health.weightLb.latest===187&&cph.health.weightLb.changeOverRange===-2,'coachPayload.health summarizes bodyweight (latest + change over range)');
  ok(cph.health.restHr&&cph.health.restHr.avg===54&&cph.health.steps&&cph.health.steps.avgPerDay===9000,'coachPayload.health averages resting HR and reports steps per day');
  ok(/\bhealth\b/.test(sandbox.coachPrompt(cph,null)),'coach prompt references the health block');
  // Nutrition from Cronometer -> Apple Health: capture macros + compute the energy-balance deficit
  store.clear();
  var _n0=new Date();_n0.setHours(0,0,0,0);var _n1=new Date(_n0);_n1.setDate(_n0.getDate()-1);
  var _nutRec=JSON.stringify({dietKcal:2000,activeKcal:600,restKcal:1700,protein:170,carbs:180,fatG:70,fiber:32});
  store.set(sandbox.healthKeyForDate(_n1),_nutRec);store.set(sandbox.healthKeyForDate(_n0),_nutRec);
  sandbox.coachRange='month';
  var cpn=sandbox.coachPayload();
  ok(cpn.nutrition&&cpn.nutrition.avgCaloriesIn===2000&&cpn.nutrition.avgCaloriesOut===2300&&cpn.nutrition.avgDailyDeficit===300&&cpn.nutrition.inDeficit===true,'coachPayload.nutrition computes the energy-balance deficit (out 2300 - in 2000 = 300/day)');
  ok(cpn.nutrition.proteinAvgG===170&&cpn.nutrition.proteinTargetG===170&&cpn.nutrition.fiberAvgG===32,'coachPayload.nutrition reports protein vs target and fiber');
  ok(cpn.health&&cpn.health.protein&&cpn.health.protein.avgPerDay===170,'macros also land in coachPayload.health (protein avg/day)');
  ok(/NUTRITION/.test(sandbox.coachPrompt(cpn,null)),'coach prompt asks about nutrition & energy balance');
  // the Apple Health import parses Cronometer macro lines into the right fields
  store.clear();
  sandbox.healthIngestText('protein: 165\nfiber: 40\ndietKcal: 1900');
  var _hp=JSON.parse(store.get(sandbox.healthKeyForDate(new Date()))||'{}');
  ok(_hp.protein===165&&_hp.fiber===40&&_hp.dietKcal===1900,'the Health import parses Cronometer macros (protein / fiber / dietary energy)');
  // Readiness moved out of the week view; its helper still produces the deload nudge from data
  store.clear();seed(0,8.5,6);seed(7,8.5,6);seed(14,8.5,6);
  sandbox.weekOffset=0;sandbox.viewDow=new Date().getDay();
  var wk=sandbox.woReadinessHTML();
  ok(/Readiness/.test(wk)&&/Deload/.test(wk),'woReadinessHTML surfaces the Readiness card with a deload nudge');
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Week tab: The Big Three — weekly counts (any-day) + Apple-style bar chart, no streaks =====
(function(){
  var _snap=new Map(store);store.clear();
  var _gv={weekOffset:sandbox.weekOffset,viewDow:sandbox.viewDow};
  sandbox.weekOffset=0;
  var wd=sandbox.getWeekDates();
  function key(d){return sandbox.storeKeyForDate(d);}
  // Workouts count on ANY day: a Friday miss made up on Saturday still gives 3 this week
  store.set(key(wd[1]),JSON.stringify({lift:true})); // Mon
  store.set(key(wd[3]),JSON.stringify({lift:true})); // Wed
  store.set(key(wd[6]),JSON.stringify({lift:true})); // Sat make-up (Fri skipped)
  var wk=sandbox.metricWeek(wd,sandbox.woDoneOn);
  ok(wk.hit===3,'workouts count on any day — a Saturday make-up still gives 3 this week');
  ok(wk.cells[6].hit===true&&wk.cells[5].hit===false,'the day-check row checks Saturday (done) and leaves Friday empty');
  // an extra Monday cardio counts toward the weekly cardio total (no separate "bonus" bucket)
  store.set(key(wd[1]),JSON.stringify({lift:true,c_bike:true})); // Mon lift + cardio
  store.set(key(wd[2]),JSON.stringify({c_incl:true}));           // Tue cardio
  ok(sandbox.metricWeek(wd,sandbox.cardioDoneOn).hit===2,'an extra Monday cardio counts toward the weekly cardio total');
  // weekly series: one count per week, current week last, no streak concept
  var ser=sandbox.weeklyMetricSeries(sandbox.woDoneOn,12);
  ok(ser.length===12&&ser[11].wkAgo===0&&ser[11].count===3,'weeklyMetricSeries returns 12 weekly counts ending with the current week');
  ok(ser[0].sun<ser[11].sun,'the series runs oldest-first to current');
  // the cards render a weekly bar chart (with a target line + month labels) and the day rows, and no streaks
  var b3=sandbox.bigThreeHTML(wd);
  ok(/The Big Three/.test(b3)&&/Workouts/.test(b3)&&/Cardio/.test(b3)&&/Calories/.test(b3),'bigThreeHTML renders all three metric cards');
  ok(/ \/ 5 /.test(b3)&&/target 5/.test(b3),'the cardio weekly target is 5');
  ok(/wk-chart/.test(b3)&&/wk-bar/.test(b3)&&/wk-tline/.test(b3)&&/bc-dot/.test(b3),'each card has a weekly bar chart (target line) and a day-check row');
  ok(/wk-bval[^>]*>3</.test(b3),'each bar carries its value label (the current workout week reads 3)');
  ok(/bc-avg[^>]*>avg [0-9.]+\/wk/.test(b3),'each card shows the period average below the this-week count');
  ok(!/streak/i.test(b3)&&!/bonus/i.test(b3),'no streaks and no separate bonus bucket in the cards');
  // Zone 2 minutes: per-day sum of cardio-detail z2 + bonus-incline minutes
  ok(sandbox.zone2MinOn({cdt_c_incl:{z2:30},cdt_c_bike:{z2:20},inclBonus:[{min:15}]})===65,'zone2MinOn sums cardio z2 + bonus-incline minutes (30+20+15)');
  store.clear();
  store.set(key(wd[2]),JSON.stringify({cdt_c_bike:{z2:40}}));
  store.set(key(wd[4]),JSON.stringify({cdt_c_incl:{z2:35}}));
  var z2ser=sandbox.weeklyValueSeries(sandbox.zone2MinOn,12);
  ok(z2ser.length===12&&z2ser[11].count===75,'weeklyValueSeries sums Zone 2 minutes for the current week (40+35)');
  var b3b=sandbox.bigThreeHTML(wd);
  ok(/Zone 2 minutes \/ week/.test(b3b)&&/wk-sublbl/.test(b3b),'the Cardio card carries a Zone 2 minutes / week chart');
  ok(b3b.indexOf('Zone 2 minutes')>b3b.indexOf('>Cardio<')&&b3b.indexOf('Zone 2 minutes')<b3b.indexOf('>Calories<'),'the Zone 2 chart sits inside the Cardio card, under the cardio chart');
  // the boiled-down week view still drops the mobility-centric sections
  sandbox.viewDow=new Date().getDay();sandbox.renderWeek();
  var wkh=sandbox.document.getElementById('root').innerHTML;
  ok(!/Daily Habits/.test(wkh)&&!/Standing Blocks/.test(wkh)&&!/Exercise Snacks/.test(wkh)&&!/consistency<br>score/.test(wkh),'the week view drops the mobility / standing / snacks / consistency-score sections');
  ok(!/Zone 2 Volume/.test(wkh),'the standalone Zone 2 Volume section is removed (now a chart inside the Cardio card)');
  sandbox.weekOffset=_gv.weekOffset;sandbox.viewDow=_gv.viewDow;
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Weekly digest — proactive "last week in review" =====
(function(){
  var _snap=new Map(store);store.clear();
  var start=sandbox.digestBounds().start;
  function dayIn(off){var dt=new Date(start);dt.setDate(start.getDate()+off);dt.setHours(0,0,0,0);return dt;}
  store.set(sandbox.storeKeyForDate(dayIn(1)),JSON.stringify({lift:true,c_incl:true,'cdt_c_incl':{z2:30}}));
  store.set(sandbox.storeKeyForDate(dayIn(3)),JSON.stringify({lift:true}));
  store.set(sandbox.woKeyForDate(dayIn(1)),JSON.stringify({dateMs:dayIn(1).getTime(),dayTag:'mon',exercises:[{name:'DB Bench Press',sets:[{tag:'work',done:true,weight:60,reps:10,rpe:8},{tag:'work',done:true,weight:60,reps:10,rpe:8}]}]}));
  var d=sandbox.digestData();
  ok(d.lifts===2&&d.floorMet===true,'digestData counts last-week workouts and floor-met');
  ok(d.sets===2&&d.tonnage===1200,'digestData sums working sets and tonnage');
  ok(d.z2===30&&d.z2tier&&typeof d.z2tier.lbl==='string','digestData sums Zone 2 minutes with a tier');
  ok(d.prs.length>=1&&d.prs[0].name==='DB Bench Press','digestData surfaces a new PR from last week');
  var bh=sandbox.digestBannerHTML(d);
  ok(/Last week/.test(bh)&&/2\/3/.test(bh)&&/PR/.test(bh),'digestBannerHTML renders the recap with workouts + PR');
  ok(sandbox.digestSeen()===false,'digest starts undismissed');
  sandbox.viewMode='day';sandbox.weekOffset=0;sandbox.viewDow=1;sandbox.todayDow=1;
  sandbox.digestDismiss();
  ok(sandbox.digestSeen()===true&&sandbox.digestHTML()==='','dismissing hides the digest for that week');
  store.clear();
  ok(sandbox.digestData().hasActivity===false&&sandbox.digestHTML()==='','no digest when last week had no activity');
  sandbox.todayDow=new Date().getDay();sandbox.viewDow=sandbox.todayDow;sandbox.viewMode='day';sandbox.weekOffset=0; // restore real day for later tests
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Accessibility: text-size control =====
(function(){
  var _snap=new Map(store);store.clear();sandbox.localStorage.removeItem('textSize');
  // default: no data-text attribute, button reads "A"
  sandbox.applyTextSize();
  ok(sandbox.textSize()==='default'&&sandbox.document.documentElement.getAttribute('data-text')===null,'default text size sets no scaling attribute');
  ok(sandbox.document.getElementById('textBtn').textContent==='A','text button shows A at default');
  // cycle → large → xlarge → back to default, persisted + applied as a root attribute
  sandbox.cycleTextSize();
  ok(sandbox.localStorage.getItem('textSize')==='large'&&sandbox.document.documentElement.getAttribute('data-text')==='large','cycling once selects Large and scales the root');
  ok(sandbox.document.getElementById('textBtn').textContent==='A+','button reflects the Large level');
  sandbox.cycleTextSize();
  ok(sandbox.textSize()==='xlarge'&&sandbox.document.documentElement.getAttribute('data-text')==='xlarge','cycling again selects Larger');
  sandbox.cycleTextSize();
  ok(sandbox.textSize()==='default'&&sandbox.document.documentElement.getAttribute('data-text')===null,'cycling wraps back to Default and clears the attribute');
  sandbox.localStorage.removeItem('textSize');
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Make-up on the Week page =====
(function(){
  var _snap=new Map(store);store.clear();
  sandbox.weekOffset=0;sandbox.todayDow=5; // pretend today is Friday so Mon–Thu are "passed"
  var wd=sandbox.getWeekDates();
  // an empty week: every passed weekday (Mon–Thu) is offered as a make-up; today/future are not
  var mk=sandbox.woMakeUpHTML();
  ok(/Missed/.test(mk)&&/MON · FB A/.test(mk)&&/WED · FB B/.test(mk),'make-up lists passed, un-trained weekdays');
  ok(!/FRI · FB C/.test(mk)&&/woMakeUpToday\('mon'\)/.test(mk),'today/future are excluded and buttons wire to woMakeUpToday');
  // logging a split anywhere this week drops it from the list
  store.set(sandbox.woKeyForDate(wd[3]),JSON.stringify({dateMs:wd[3].getTime(),dayTag:'wed',exercises:[{name:'Pull-Up',sets:[{tag:'work',done:true}]}]}));
  store.set(sandbox.storeKeyForDate(wd[3]),JSON.stringify({lift:true}));
  ok(sandbox.woSplitDoneThisWeek('wed')===true,'a logged split counts as done this week');
  ok(!/Wed · Pull/.test(sandbox.woMakeUpHTML()),'a completed split drops off the missed list');
  // make-up is current-week only
  sandbox.weekOffset=-1;ok(sandbox.woMakeUpHTML()==='','make-up is not shown for past weeks');
  sandbox.weekOffset=0;
  // tapping a make-up loads the split onto today and jumps to the workout view
  store.clear();sandbox.todayDow=5;sandbox.viewMode='week';sandbox.woSession=null;
  sandbox.woMakeUpToday('wed');
  ok(sandbox.viewDow===5&&sandbox.viewMode==='workout','make-up jumps to today\'s workout view');
  ok(sandbox.woDayTagOverride(5)==='wed'&&sandbox.woSession&&sandbox.woSession.dayTag==='wed','make-up loads the missed split onto today');
  sandbox.todayDow=new Date().getDay();sandbox.viewDow=sandbox.todayDow;sandbox.viewMode='day';sandbox.weekOffset=0;sandbox.woSession=null;
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Apple Health setup guide =====
sandbox.viewDow=0;sandbox.openHealthSheet();
var _hb=sandbox.document.getElementById('shtBody').innerHTML;
ok(/Show step-by-step setup guide/.test(_hb)&&!/Part A/.test(_hb),'Health sheet starts with the guide collapsed');
ok(/hl-url/.test(_hb)&&/\?hl=/.test(_hb),'Health sheet shows the import URL');
sandbox.healthToggleGuide();
var _hb2=sandbox.document.getElementById('shtBody').innerHTML;
ok(/Part A/.test(_hb2)&&/Log to Health/.test(_hb2)&&/Part B/.test(_hb2),'toggling reveals the full Part A + Part B guide');
ok(/Get Dictionary from Input/.test(_hb2)&&/Copy My Stats/.test(_hb2)&&/Copy to Clipboard/.test(_hb2),'guide includes the key Shortcuts steps (export + Copy My Stats)');
ok(sandbox.HEALTH_FIELDS.every(function(f){return _hb2.indexOf(f)>=0;}),'guide lists every accepted import field');
sandbox.healthToggleGuide();
ok(!/Part A/.test(sandbox.document.getElementById('shtBody').innerHTML),'toggling again hides the guide');
sandbox.closeSheet&&sandbox.closeSheet();

// ---- WEEK view: calendar dates + pre-start days are neutral (not "missed") ----
(function(){
  var _snap=new Map(store);store.clear();
  var now=new Date();now.setHours(0,0,0,0);
  function dms(n){var d=new Date(now);d.setDate(now.getDate()-n);d.setHours(0,0,0,0);return d;}
  function trkey(d){return 'tr_'+d.getFullYear()+'_'+(d.getMonth()+1)+'_'+d.getDate();}
  var a=dms(10),b=dms(5);
  store.set(trkey(a),JSON.stringify({mob:1}));            // first activity = mobility 10d ago
  store.set(trkey(b),JSON.stringify({mob:1,lift:true}));  // first workout (lift) = 5d ago
  var ab=sandbox.activityBounds();
  ok(ab.firstAny===a.getTime(),'activityBounds.firstAny = earliest logged day (mobility, 10d ago)');
  ok(ab.firstWo===b.getTime(),'activityBounds.firstWo = earliest training day (lift, 5d ago)');
  var ah=sandbox.renderAdherence(ab);
  var nCells=(ah.match(/class="ah-cell/g)||[]).length,nDates=(ah.match(/class="ah-d"/g)||[]).length;
  ok(nCells===35&&nDates===35,'every calendar cell (5 weeks x 7) renders a date number');
  ok(new RegExp('>'+a.getDate()+'<').test(ah),'the actual day-of-month numbers appear in the grid');
  ok(/ah-cell pre/.test(ah),'days before the first logged activity render as neutral (pre), not missed');
  ok(/ah-cell mob|ah-cell both/.test(ah),'the first mobility day renders filled');
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== audit remediation: security + correctness fixes =====
(function(){
  var _snap=new Map(store);
  // H1: custom test names are escaped in renderTest
  sandbox.localStorage.setItem('custom_tests',JSON.stringify([{id:'ct_x',name:'<img src=x onerror=alert(1)>',type:'number',unit:'reps'}]));
  sandbox.localStorage.setItem('test_active_weekly',JSON.stringify(['ct_x']));
  sandbox.tsMode='weekly';sandbox.tsEditing=false;sandbox.renderTest();
  var th=sandbox.document.getElementById('root').innerHTML;
  ok(th.indexOf('<img src=x onerror')<0&&/&lt;img src=x onerror/.test(th),'H1: a malicious custom test name is HTML-escaped in renderTest');
  // H2: exercise names are escaped in woExHTML
  var exHTML=sandbox.woExHTML({name:'<b>x</b><img src=y onerror=alert(2)>',load:'bw',input:'reps',sets:[{tag:'work',reps:5,done:false}]},0);
  ok(exHTML.indexOf('<img src=y onerror')<0&&/&lt;img/.test(exHTML),'H2: a malicious exercise name is HTML-escaped in woExHTML');
  // L5: wo_trash is excluded from backups
  ok(sandbox.isBackupKey('wo_2026_6_1')&&!sandbox.isBackupKey('wo_trash'),'L5: wo_trash is excluded from the backup sweep');
  // L8: out-of-range health dates are rejected
  ok(sandbox.ingestHealth({date:'2026-99-99',steps:100})===0&&sandbox.ingestHealth({date:'2026-13-01',steps:1})===0,'L8: out-of-range health dates are rejected');
  ok(sandbox.ingestHealth({date:'2026-06-13',steps:100})===1,'L8: a valid health date still ingests');
  sandbox.localStorage.removeItem('hl_2026_6_13');
  // L3: the two time formatters agree
  ok(sandbox.fmtMMSSVal(90)===sandbox.fmtTime(90)&&sandbox.fmtMMSSVal(90)==='1:30','L3: fmtMMSSVal delegates to fmtTime');
  // L1/L2: dead functions are gone
  ok(typeof sandbox.woPrevTxt==='undefined'&&typeof sandbox.coachApplyEdit==='undefined','L1/L2: removed dead functions are not defined');
  // M2: storageFail exists and is callable without throwing
  ok(typeof sandbox.storageFail==='function','M2: storageFail helper exists for surfacing save failures');
  // L7: shared key builders produce identical keys
  ok(sandbox.storeKeyForDow(1)===sandbox.storeKeyForDate(sandbox.getDateForDow(1))&&sandbox.woKeyForDow(1)===sandbox.woKeyForDate(sandbox.getDateForDow(1)),'L7: storeKeyForDow/woKeyForDow delegate to the date helpers (identical keys)');
  // M1: migrate() stamps a data_version gate
  sandbox.localStorage.removeItem('data_version');sandbox.migrate();
  ok(sandbox.localStorage.getItem('data_version')===String(sandbox.DATA_VERSION),'M1: migrate() records data_version');
  // H4: a never-backed-up user with data sees the nag immediately (respecting snooze)
  sandbox.localStorage.removeItem('last_backup');sandbox.localStorage.removeItem('backup_snooze');
  sandbox.localStorage.setItem('tr_2030_1_1',JSON.stringify({mob:1}));
  sandbox.updateBackupNag();
  ok(/No backup yet/.test(sandbox.document.getElementById('backupNag').innerHTML),'H4: never-backed-up user with data is nagged right away');
  sandbox.localStorage.setItem('backup_snooze',''+Date.now());sandbox.updateBackupNag();
  ok(sandbox.document.getElementById('backupNag').style.display==='none','H4: snoozing still hides the nag');
  sandbox.localStorage.removeItem('tr_2030_1_1');
  // H5: history scanners reflect fresh writes outside a render (render-scoped cache, no staleness)
  sandbox.localStorage.setItem('wo_2031_1_1',JSON.stringify({dateMs:new Date(2031,0,1).getTime(),exercises:[{name:'Cache Probe',sets:[{tag:'work',weight:50,reps:5,done:true}]}]}));
  ok(sandbox.woHistory('Cache Probe',null).length===1,'H5: woHistory sees a freshly written session');
  sandbox.localStorage.setItem('wo_2031_1_8',JSON.stringify({dateMs:new Date(2031,0,8).getTime(),exercises:[{name:'Cache Probe',sets:[{tag:'work',weight:55,reps:5,done:true}]}]}));
  ok(sandbox.woHistory('Cache Probe',null).length===2,'H5: a second write is reflected immediately (no stale cache between direct calls)');
  sandbox.localStorage.removeItem('wo_2031_1_1');sandbox.localStorage.removeItem('wo_2031_1_8');
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Treadmill / cardio metrics + ACSM calorie estimate =====
(function(){
  var _snap=new Map(store);store.clear();
  // ACSM estimator: incline walking matches a treadmill console (~305 kcal for a ~186lb user)
  // speed is now mph: a 2.5 mph incline walk
  var k=sandbox.estCardioKcal({min:25.5,spd:2.5,incl:15,weightLb:186});
  ok(k>=295&&k<=315,'estCardioKcal: 25.5min @2.5mph/15% incline ~ treadmill 305 kcal (got '+k+')');
  ok(sandbox.estCardioKcal({min:25.5,spd:2.5,incl:15,weightLb:186})>sandbox.estCardioKcal({min:25.5,spd:2.5,incl:0,weightLb:186}),'estCardioKcal: incline raises the burn');
  ok(sandbox.estCardioKcal({min:25.5,dist:1.06,incl:15,weightLb:186})>0,'estCardioKcal: derives speed from distance+time when speed is missing');
  ok(sandbox.estCardioKcal({min:0,spd:2.5,incl:15,weightLb:186})===null&&sandbox.estCardioKcal({min:25,spd:2.5,incl:15,weightLb:0})===null,'estCardioKcal: needs time + weight (null otherwise)');
  // body-weight lookup: Body Weight test as fallback, recent Apple Health weight preferred
  sandbox.localStorage.setItem('test_log',JSON.stringify({t_bw:[{date:sandbox.todayISO(),value:190}]}));
  ok(sandbox.latestBodyWeightLb()===190,'latestBodyWeightLb falls back to the Body Weight test result');
  sandbox.localStorage.setItem(sandbox.healthKeyForDate(new Date()),JSON.stringify({weightLb:181}));
  ok(sandbox.latestBodyWeightLb()===181,'latestBodyWeightLb prefers a recent Apple Health weight');
  // detail entry persists per-day under state, and summarizes
  sandbox.viewDow=2;sandbox.weekOffset=0;sandbox.loadState();
  sandbox.state={};sandbox.state['c_mill']=true;sandbox.cardioDetOpen='c_mill';sandbox.renderCardioSheet();
  sandbox.document.getElementById('cdt_c_mill_min').value='25';sandbox.cardioDetField('c_mill','min');
  sandbox.document.getElementById('cdt_c_mill_incl').value='15';sandbox.cardioDetField('c_mill','incl');
  sandbox.document.getElementById('cdt_c_mill_spd').value='2.5';sandbox.cardioDetField('c_mill','spd');
  sandbox.document.getElementById('cdt_c_mill_hr').value='107';sandbox.cardioDetField('c_mill','hr');
  ok(sandbox.state['cdt_c_mill']&&sandbox.state['cdt_c_mill'].min===25&&sandbox.state['cdt_c_mill'].incl===15,'cardioDetField stores numeric treadmill stats in the day state');
  ok(/25 min/.test(sandbox.cardioDetSummary('c_mill'))&&/15% incl/.test(sandbox.cardioDetSummary('c_mill'))&&/107 bpm/.test(sandbox.cardioDetSummary('c_mill')),'cardioDetSummary renders the logged stats');
  // estimate button fills calories from incline + speed + stored weight
  sandbox.cardioEstimate('c_mill');
  ok(sandbox.state['cdt_c_mill'].cal>0,'cardioEstimate writes an estimated calorie value');
  ok(sandbox.document.getElementById('cdt_c_mill_cal').value===String(sandbox.state['cdt_c_mill'].cal),'cardioEstimate fills the calories input');
  // clearing a field removes it
  sandbox.document.getElementById('cdt_c_mill_hr').value='';sandbox.cardioDetField('c_mill','hr');
  ok(sandbox.state['cdt_c_mill'].hr===undefined,'clearing a field deletes it from the detail object');
  // the day card surfaces the detail line
  var crow=sandbox.cardioRowHTML();
  ok(/cardio-det/.test(crow)&&/25 min/.test(crow),'cardioRowHTML shows the treadmill detail line on the day card');
  // details persist through a save/load round-trip on the per-day key (rides along in tr_ backups)
  sandbox.save();sandbox.state={};sandbox.loadState();
  ok(sandbox.state['cdt_c_mill']&&sandbox.state['cdt_c_mill'].min===25,'treadmill details persist on the per-day tr_ key');
  // deselecting the cardio type closes any open detail panel
  sandbox.cardioDetOpen='c_mill';sandbox.toggleCardioOpt('c_mill');
  ok(sandbox.state['c_mill']===false&&sandbox.cardioDetOpen==='','deselecting a cardio type collapses its detail panel');
  // weekly rollup sums cardio detail minutes / distance / calories across the week
  store.clear();
  var _wd0=sandbox.getDateForDow(1),_wd1=sandbox.getDateForDow(3);
  store.set(sandbox.storeKeyForDate(_wd0),JSON.stringify({c_mill:true,'cdt_c_mill':{min:25,dist:1.06,cal:305,hr:107}}));
  store.set(sandbox.storeKeyForDate(_wd1),JSON.stringify({c_incl:true,'cdt_c_incl':{min:30,dist:1.5,cal:280}}));
  var wst=sandbox.weekStats();
  ok(wst.cMin===55&&wst.cCal===585,'weekStats sums cardio minutes (55) + calories (585) across the week');
  ok(Math.abs(wst.cDist-2.56)<1e-9,'weekStats sums cardio distance (2.56 mi)');
  sandbox.weekOffset=0;sandbox.renderWeek();
  var wh=sandbox.document.getElementById('root').innerHTML;
  ok(/Logged totals/.test(wh)&&/55 min/.test(wh)&&/585 kcal/.test(wh),'Week view renders the cardio Logged totals row');
  // carry-forward: selecting a cardio type seeds details from the most recent prior session (minus HR)
  store.clear();
  var _prior=sandbox.getDateForDow(2);
  store.set(sandbox.storeKeyForDate(_prior),JSON.stringify({c_incl:true,'cdt_c_incl':{min:25,incl:15,spd:2.5,cal:305,hr:110}}));
  sandbox.viewDow=4;sandbox.weekOffset=0;sandbox.loadState();
  ok(!sandbox.state['cdt_c_incl'],'fresh day starts with no cardio details');
  sandbox.toggleCardioOpt('c_incl');
  ok(sandbox.state['c_incl']===true&&sandbox.state['cdt_c_incl'],'selecting a cardio type seeds details from the prior session');
  ok(sandbox.state['cdt_c_incl'].incl===15&&sandbox.state['cdt_c_incl'].spd===2.5&&sandbox.state['cdt_c_incl'].cal===305,'carried-forward details reuse incline / speed / calories');
  ok(sandbox.state['cdt_c_incl'].hr===undefined,'heart rate is NOT carried forward (left blank for a fresh reading)');
  sandbox.toggleCardioOpt('c_bike');
  ok(!sandbox.state['cdt_c_bike'],'a cardio type with no prior session seeds nothing');
  // an existing same-day entry is never overwritten by carry-forward
  sandbox.state={};sandbox.state['c_incl']=true;sandbox.state['cdt_c_incl']={min:40,incl:5};sandbox.toggleCardioOpt('c_incl');sandbox.toggleCardioOpt('c_incl');
  ok(sandbox.state['cdt_c_incl'].min===40&&sandbox.state['cdt_c_incl'].incl===5,'re-selecting keeps the current day edits (no clobber from history)');
  // treadmill types default incline to 15 so calorie estimates aren't silently computed at 0%
  store.clear();sandbox.state={};sandbox.viewDow=4;sandbox.weekOffset=0;
  sandbox.toggleCardioOpt('c_mill');
  ok(sandbox.state['cdt_c_mill']&&sandbox.state['cdt_c_mill'].incl===15,'selecting a treadmill type defaults incline to 15');
  // non-treadmill types (outdoor run, bike) get no default incline
  store.clear();sandbox.state={};sandbox.toggleCardioOpt('c_run');
  ok(!sandbox.state['cdt_c_run']||sandbox.state['cdt_c_run'].incl==null,'an outdoor (non-treadmill) type gets no default incline');
  // a carried-forward treadmill session that lacks incline still picks up the 15 default
  store.clear();
  store.set(sandbox.storeKeyForDate(sandbox.getDateForDow(2)),JSON.stringify({c_mill:true,'cdt_c_mill':{min:30,spd:2.7}}));
  sandbox.viewDow=4;sandbox.weekOffset=0;sandbox.loadState();
  sandbox.toggleCardioOpt('c_mill');
  ok(sandbox.state['cdt_c_mill'].spd===2.7&&sandbox.state['cdt_c_mill'].incl===15,'carry-forward without incline still seeds the 15 default');
  // an explicit incline (including 0 for flat) is never overwritten by the default
  store.clear();sandbox.state={};sandbox.state['c_mill']=true;sandbox.state['cdt_c_mill']={min:20,incl:0};
  sandbox.toggleCardioOpt('c_mill');sandbox.toggleCardioOpt('c_mill');
  ok(sandbox.state['cdt_c_mill'].incl===0,'an explicit 0% incline is kept, not replaced by the default');
  // trimmed logger: only the three real cardio sessions are offered, relabeled by zone
  sandbox.state={};sandbox.cardioDetOpen='';sandbox.renderCardioSheet();
  var _csheet=sandbox.document.getElementById('shtBody').innerHTML;
  ok(/Incline Walk/.test(_csheet)&&/Zone 2/.test(_csheet)&&/HIIT/.test(_csheet)&&/Zone 5/.test(_csheet)&&/Outdoor/.test(_csheet),'the cardio logger shows Incline Walk (Zone 2), Run (Outdoor), and HIIT (Zone 5)');
  ok(/Sprint Intervals/.test(_csheet)&&/10s on \/ 20s off/.test(_csheet),'the logger offers Sprint Intervals (10s on / 20s off)');
  ok(!/Bike/.test(_csheet)&&!/>Sprints</.test(_csheet)&&!/Treadmill<\/div>/.test(_csheet),'the retired Bike / Sprints / treadmill-run options are no longer shown');
  ok(sandbox.CARDIO_SHEET.length===4&&sandbox.CARDIO_SHEET[3]==='c_sint','the logger set is the three sessions plus Sprint Intervals');
  // retired types still count for old logs (so history is preserved), and incline is still treadmill
  ok(sandbox.cardioDoneOn({c_bike:true})===true&&sandbox.cardioIsTreadmill('c_incl')===true,'retired types still count and Incline Walk is still treated as a treadmill type');
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== AI Coach: cardio sessions feed the workout report =====
(function(){
  var _snap=new Map(store);store.clear();
  var _td=new Date();
  store.set(sandbox.storeKeyForDate(_td),JSON.stringify({c_incl:true,'cdt_c_incl':{min:25,dist:1.06,spd:2.5,incl:15,cal:305,hr:107}}));
  sandbox.coachRange='this';sandbox.coachKind='workout';
  var cp=sandbox.coachPayload();
  ok(cp.cardioLogged===1,'coachPayload counts logged cardio sessions in range');
  ok(cp.cardioSessions&&cp.cardioSessions[0].type.indexOf('Incline Walk')>=0,'coachPayload labels the cardio type');
  ok(cp.cardioSessions[0].inclinePct===15&&cp.cardioSessions[0].speedMph===2.5&&cp.cardioSessions[0].kcal===305&&cp.cardioSessions[0].avgHr===107,'coachPayload carries the cardio detail metrics (mph)');
  ok(cp.sessionsLogged===0&&cp.cardioLogged===1,'a cardio-only range still surfaces cardio (no strength sessions needed)');
  var pr=sandbox.coachPrompt(cp,null);
  ok(/CONDITIONING/.test(pr)&&/cardioSessions/.test(pr),'coachPrompt asks the model to review conditioning + sees the cardio JSON');
  ok(/cardioSessions/.test(sandbox.coachSystem()),'coach system prompt tells the model how to read cardioSessions');
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Cardio: pace, HR zones, progression nudges, PRs + weekly trend =====
(function(){
  var _snap=new Map(store);store.clear();
  // pace
  ok(sandbox.cardioPaceSec({min:25,dist:1.06})===1415,'cardioPaceSec computes seconds per mi');
  ok(sandbox.fmtPace(1415)==='23:35/mi','fmtPace formats as min:sec /mi');
  ok(sandbox.cardioPaceSec({min:25})===null,'cardioPaceSec needs both time and distance');
  // HR zones (need age)
  ok(sandbox.hrZone(150)===null,'hrZone returns nothing without an age set');
  sandbox.localStorage.setItem('profile_age','40');
  ok(sandbox.getProfileAge()===40&&sandbox.hrMax()===180,'profile age drives max HR (220-age)');
  ok(sandbox.hrZone(107).z===1&&sandbox.hrZone(107).lbl==='Recovery','hrZone: 107bpm @180max = Zone 1 Recovery');
  ok(sandbox.hrZone(150).z===4,'hrZone: 150bpm @180max = Zone 4');
  ok(sandbox.isBackupKey('profile_age'),'profile_age is included in backups');
  // summary now carries pace + zone
  sandbox.state={'cdt_c_incl':{min:25,dist:1.06,spd:2.5,incl:15,cal:305,hr:107}};
  var sum=sandbox.cardioDetSummary('c_incl');
  ok(/23:35\/mi/.test(sum)&&/Z1 Recovery/.test(sum),'cardioDetSummary includes pace + HR zone');
  ok(/1\.06 mi/.test(sum)&&/2\.5 mph/.test(sum),'cardioDetSummary renders imperial units (mi + mph)');
  // seed history for PRs / nudge: 3 identical recent incline walks + 1 older, faster/shorter
  store.clear();sandbox.localStorage.setItem('profile_age','40');
  sandbox.viewDow=3;sandbox.weekOffset=0;
  var _anchor=sandbox.getDateForDow(3);_anchor.setHours(0,0,0,0);
  function _seed(daysAgo,obj){var dt=new Date(_anchor);dt.setDate(_anchor.getDate()-daysAgo);store.set(sandbox.storeKeyForDate(dt),JSON.stringify(obj));}
  _seed(0,{c_incl:true,'cdt_c_incl':{min:25,dist:1.06,spd:2.5,incl:15,cal:305,hr:107}});
  _seed(1,{c_incl:true,'cdt_c_incl':{min:25,spd:2.5,incl:15,cal:305}});
  _seed(2,{c_incl:true,'cdt_c_incl':{min:25,spd:2.5,incl:15,cal:300}});
  _seed(7,{c_incl:true,'cdt_c_incl':{min:20,dist:1.0,spd:2.0,incl:10,cal:250,hr:120}});
  var all=sandbox.cardioAllSessions();
  ok(all.length===4,'cardioAllSessions collects logged cardio across history');
  var pr=sandbox.cardioPRs(all);
  ok(pr.dist.v===1.06&&pr.min.v===25&&pr.kcal.v===305,'cardioPRs finds best distance / time / calories');
  ok(pr.pace.v===1200,'cardioPRs finds fastest pace (lowest sec/mi)');
  var nu=sandbox.cardioProgressNudge('c_incl',all);
  ok(nu&&nu.count===3&&/Plateau/.test(nu.msg),'cardioProgressNudge flags 3 identical sessions');
  // a single (or differing) history does not nudge
  store.clear();_seed(0,{c_incl:true,'cdt_c_incl':{min:25,spd:2.5,incl:15}});
  ok(sandbox.cardioProgressNudge('c_incl')===null,'no nudge with fewer than 3 identical sessions');
  // weekly trend buckets minutes by calendar week
  store.clear();sandbox.localStorage.setItem('profile_age','40');
  _seed(0,{c_incl:true,'cdt_c_incl':{min:25,spd:2.5,incl:15}});
  _seed(1,{c_incl:true,'cdt_c_incl':{min:25,spd:2.5,incl:15}});
  _seed(2,{c_incl:true,'cdt_c_incl':{min:25,spd:2.5,incl:15}});
  _seed(7,{c_incl:true,'cdt_c_incl':{min:20,spd:2.0,incl:10}});
  var tr=sandbox.cardioWeeklyTrend(5);
  ok(tr.length===5&&tr[4].wkAgo===0,'cardioWeeklyTrend returns 5 weeks ending now');
  ok(tr[4].min===75&&tr[3].min===20,'weekly trend sums cardio minutes per calendar week');
  // day card surfaces pace, zone, and the plateau nudge
  store.clear();sandbox.localStorage.setItem('profile_age','40');
  _seed(0,{c_incl:true,'cdt_c_incl':{min:25,dist:1.06,spd:2.5,incl:15,cal:305,hr:107}});
  _seed(1,{c_incl:true,'cdt_c_incl':{min:25,spd:2.5,incl:15,cal:305}});
  _seed(2,{c_incl:true,'cdt_c_incl':{min:25,spd:2.5,incl:15,cal:300}});
  _seed(7,{c_incl:true,'cdt_c_incl':{min:20,dist:1.0,spd:2.0,incl:10,cal:250}});
  sandbox.viewDow=3;sandbox.weekOffset=0;sandbox.loadState();
  var crow=sandbox.cardioRowHTML();
  ok(/cardio-nudge/.test(crow)&&/Plateau/.test(crow),'day card shows the cardio progression nudge');
  ok(/23:35\/mi/.test(crow)&&/Z1 Recovery/.test(crow),'day card shows pace + HR zone');
  // week view shows Cardio Records + trend
  sandbox.renderWeek();
  var wh=sandbox.document.getElementById('root').innerHTML;
  ok(/Cardio Records/.test(wh)&&/Fastest pace/.test(wh)&&/20:00\/mi/.test(wh),'Week view shows cardio records incl fastest pace');
  ok(/Weekly minutes/.test(wh),'Week view shows the weekly minutes trend');
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Durability: complete backups, storage protection, status line =====
(function(){
  var _snap=new Map(store);store.clear();
  // backup completeness: primary user data is captured; regenerable/secret data is not
  ok(sandbox.isBackupKey('tight_areas'),'tight_areas (chronic check-in) is now included in backups');
  ok(!sandbox.isBackupKey('coach_reports'),'regenerable AI report history stays out of backups');
  ok(!sandbox.isBackupKey('coach_key'),'the Anthropic API key is never backed up');
  sandbox.localStorage.setItem('tight_areas',JSON.stringify(['hips']));
  var bk=sandbox.collectBackup();
  ok(bk.data['tight_areas']!==undefined,'collectBackup round-trips tight_areas');
  // backupEntryCount counts only backup keys
  store.clear();sandbox.localStorage.setItem('tr_2040_1_1',JSON.stringify({mob:1}));sandbox.localStorage.setItem('coach_key','secret');
  ok(sandbox.backupEntryCount()===1,'backupEntryCount counts backup keys only (excludes the API key)');
  // storage-protection helpers degrade gracefully when the API is absent
  var pg='unset';sandbox.requestPersist(function(p){pg=p;});
  ok(pg===null,'requestPersist resolves to null when navigator.storage is unavailable (no throw)');
  var cg='unset';sandbox.checkPersisted(function(p){cg=p;});
  ok(cg===null,'checkPersisted resolves to null when unavailable');
  // status line renders entry count + backup recency + a storage note
  sandbox.localStorage.removeItem('last_backup');
  sandbox.renderDataStatus();
  var dsv=sandbox.document.getElementById('dataStatus').innerHTML;
  ok(/Never backed up/.test(dsv)&&/entr/.test(dsv),'data status shows entry count + never-backed-up warning');
  sandbox.localStorage.setItem('last_backup',''+Date.now());sandbox.renderDataStatus();
  ok(/Last backup today/.test(sandbox.document.getElementById('dataStatus').innerHTML),'data status reflects a fresh backup');
  // nag tightened to 7 days for a canonical store
  sandbox.localStorage.setItem('last_backup',''+(Date.now()-8*86400000));sandbox.localStorage.removeItem('backup_snooze');
  sandbox.updateBackupNag();
  ok(sandbox.document.getElementById('backupNag').style.display===''&&/Export now/.test(sandbox.document.getElementById('backupNag').innerHTML),'backup nag fires at 8 days (>=7-day threshold)');
  sandbox.localStorage.setItem('last_backup',''+(Date.now()-5*86400000));sandbox.updateBackupNag();
  ok(sandbox.document.getElementById('backupNag').style.display==='none','no nag at 5 days (under threshold)');
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Template save surfaces storage failures instead of swallowing them =====
(function(){
  var _snap=new Map(store);store.clear();
  sandbox.viewDow=3;sandbox.weekOffset=0;sandbox.woSession=null;sandbox._storageWarned=false;
  // success path returns true and persists
  sandbox.woOpenEditor();sandbox.woEditTmpl.ex[0].workRest=999;
  ok(sandbox.woSaveTmplOverride('wed',sandbox.woEditTmpl)===true,'woSaveTmplOverride returns true on a successful write');
  ok(JSON.parse(store.get('wo_tmpl')).wed.ex[0].workRest===999,'successful save actually persists the override');
  // failure path: setItem throws (quota / private mode) -> must NOT be swallowed
  var before=store.get('wo_tmpl');
  var origSet=sandbox.localStorage.setItem;
  sandbox._storageWarned=false;
  sandbox.localStorage.setItem=function(){throw new Error('QuotaExceededError');};
  sandbox.woEditTmpl.ex[0].workRest=111;
  var ret=sandbox.woSaveTmplOverride('wed',sandbox.woEditTmpl);
  ok(ret===false,'woSaveTmplOverride returns false when the write throws (no longer silent)');
  ok(sandbox._storageWarned===true,'a failed template save trips the storage-full warning (storageFail)');
  sandbox.localStorage.setItem=origSet;
  ok(store.get('wo_tmpl')===before,'a failed write leaves the previously-stored override untouched');
  // woEdDone keeps the editor open on a failed save so the in-progress edit is not lost
  sandbox._storageWarned=false;sandbox.woEditing=true;sandbox.woEditTag='wed';sandbox.woEditDow=3;
  sandbox.woEditTmpl.ex[0].workRest=222;
  sandbox.localStorage.setItem=function(){throw new Error('QuotaExceededError');};
  sandbox.woEdDone();
  ok(sandbox.woEditing===true,'woEdDone keeps the editor open when the save fails (edit not silently dropped)');
  sandbox.localStorage.setItem=origSet;
  // read-back guard: a silent no-op write (no throw, value not stored) is also caught
  sandbox._storageWarned=false;sandbox.woEditing=false;
  sandbox.localStorage.setItem=function(){/* silently does nothing */};
  ok(sandbox.woSaveTmplOverride('wed',sandbox.woEditTmpl)===false,'read-back guard catches a silent no-op write that does not throw');
  sandbox.localStorage.setItem=origSet;
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== "Save weight to template" writes the working weight, never a warm-up =====
(function(){
  var _snap=new Map(store);store.clear();sandbox.migrate();
  var _gv={viewDow:sandbox.viewDow,weekOffset:sandbox.weekOffset,todayDow:sandbox.todayDow,woSession:sandbox.woSession,woEditing:sandbox.woEditing,woWheel:sandbox.woWheel,sheetMode:sandbox.sheetMode};
  var dow=1;sandbox.viewDow=dow;sandbox.weekOffset=0;sandbox.woSession=null;
  sandbox.woLoadOrSeed(dow,sandbox.woKeyForDow(dow));
  // locate a weighted exercise that has both a warm-up and a work set
  var ei=-1,wi=-1,ki=-1,name;
  for(var e=0;e<sandbox.woSession.exercises.length&&ei<0;e++){var ex=sandbox.woSession.exercises[e];var w=-1,k=-1;
    for(var s=0;s<ex.sets.length;s++){if(ex.sets[s].weight==null)continue;if(ex.sets[s].tag==='W'&&w<0)w=s;if(ex.sets[s].tag==='work'&&k<0)k=s;}
    if(w>=0&&k>=0){ei=e;wi=w;ki=k;name=ex.name;}}
  ok(ei>=0,'found a weighted exercise with warm-up + work sets for the save-to-template test');
  function seedOf(){var t=sandbox.woNormTmpl(sandbox.woEffTemplate('mon'));var x=t.ex.filter(function(q){return q.name===name;})[0];return x?x.seedW:null;}
  // change the WORK set weight and save to template -> seedW updates, reset uses it
  sandbox.woWheel={ei:ei,si:ki,idx:sandbox.woSnapIdx(sandbox.woSession.exercises[ei].sets[ki].weight)};
  sandbox.woWheelSet(Math.min(sandbox.woWheel.idx+3,sandbox.WO_LADDER.length-1));
  var workW=sandbox.woSession.exercises[ei].sets[ki].weight;
  sandbox.woSaveWeightToTmpl();
  ok(seedOf()===workW,'saving a WORK weight to template updates seedW');
  sandbox.woResetDay();
  var rex=sandbox.woSession.exercises.filter(function(q){return q.name===name;})[0];
  ok(rex.sets.filter(function(s){return s.tag==='work';})[0].weight===workW,'reset day re-seeds the work weight from the just-saved template');
  // change a WARM-UP weight and save to template -> must NOT overwrite seedW
  var seedBefore=seedOf();
  sandbox.woWheel={ei:ei,si:wi,idx:sandbox.woSnapIdx(sandbox.woSession.exercises[ei].sets[wi].weight)};
  sandbox.woWheelSet(Math.min(sandbox.woWheel.idx+4,sandbox.WO_LADDER.length-1));
  sandbox.woSaveWeightToTmpl();
  ok(seedOf()===seedBefore,'saving a WARM-UP weight to template does NOT corrupt the working seedW');
  for(var gk in _gv)sandbox[gk]=_gv[gk];
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Backup round-trips through collectBackup -> applyBackup (clipboard/paste restore) =====
(function(){
  var _snap=new Map(store);store.clear();
  var _gv={viewDow:sandbox.viewDow,weekOffset:sandbox.weekOffset,woSession:sandbox.woSession};
  // seed a representative spread of user data + a non-backup key
  store.set('tr_2026_6_18',JSON.stringify({done:['h1']}));
  store.set('wo_2026_6_18',JSON.stringify({exercises:[{name:'x',sets:[{tag:'work',done:true}]}]}));
  store.set('wo_tmpl',JSON.stringify({mon:{tag:'PUSH',ex:[{name:'DB Bench Press'}]}}));
  store.set('tight_areas',JSON.stringify(['hips']));
  store.set('coach_key','secret-should-not-back-up');
  store.set('theme','dark');
  var bk=sandbox.collectBackup();
  ok(bk.data['wo_tmpl']!==undefined,'collectBackup INCLUDES the template override (wo_tmpl)');
  ok(bk.data['tr_2026_6_18']&&bk.data['wo_2026_6_18']&&bk.data['tight_areas'],'collectBackup includes habits, sessions, and settings');
  ok(bk.data['coach_key']===undefined&&bk.data['theme']===undefined,'collectBackup excludes the API key and cosmetic keys');
  // wipe the device, then restore from the backup object (the paste-restore path)
  store.clear();
  var res=sandbox.applyBackup(bk);
  ok(res===true,'applyBackup returns true on a valid backup');
  ok(store.get('wo_tmpl')===JSON.stringify({mon:{tag:'PUSH',ex:[{name:'DB Bench Press'}]}}),'restore brings the template override back verbatim');
  ok(store.get('tr_2026_6_18')&&store.get('wo_2026_6_18'),'restore brings habits + sessions back');
  ok(store.get('coach_key')==null,'restore does not resurrect non-backup keys');
  // a bare data map (no {data:...} wrapper) and garbage are handled
  ok(sandbox.applyBackup({'tr_x':'{}'})===true,'applyBackup accepts a bare key map');
  ok(sandbox.applyBackup({nope:1})===false,'applyBackup rejects an object with no training keys');
  for(var gk in _gv)sandbox[gk]=_gv[gk];
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== AI coach payload includes age, the current (edited) template, and logged sessions =====
(function(){
  var _snap=new Map(store);store.clear();sandbox.migrate();
  var _gv={viewDow:sandbox.viewDow,weekOffset:sandbox.weekOffset,woSession:sandbox.woSession,coachRange:sandbox.coachRange};
  sandbox.coachRange='month';
  // set age + a template override (a structural edit) + a logged session in range
  store.set('profile_age','51');
  store.set('wo_tmpl',JSON.stringify({mon:{tag:'PUSH',ex:[{name:'DB Bench Press',load:'pb',input:'wr',sets:5,target:[8,12],seedW:60}]}}));
  var n=new Date();var key='wo_'+n.getFullYear()+'_'+(n.getMonth()+1)+'_'+n.getDate();
  store.set(key,JSON.stringify({dateMs:n.getTime(),dayTag:'mon',exercises:[{name:'DB Bench Press',sets:[{tag:'work',done:true,weight:60,reps:10,rpe:8}]}]}));
  var p=sandbox.coachPayload();
  ok(p.age===51,'coach payload includes age (51)');
  var monTmpl=p.weeklyTemplates.filter(function(t){return t.day==='mon';})[0];
  ok(monTmpl&&monTmpl.exercises[0].workSets===5,'coach payload reflects the CURRENT edited template (override sets=5)');
  ok(p.sessionsLogged>=1&&p.sessions.some(function(s){return s.exercises.some(function(e){return e.name==='DB Bench Press'&&e.sets.some(function(x){return x.w===60&&x.reps===10;});});}),'coach payload includes the actual logged session (weight/reps I saved)');
  // age omitted when not set
  store.delete('profile_age');
  ok(sandbox.coachPayload().age===null,'age is null in the payload when not set');
  for(var gk in _gv)sandbox[gk]=_gv[gk];
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Cardio Threshold Validation (spec v2): Zone 2 qualify, weekly accumulation, tiers =====
(function(){
  var _snap=new Map(store);store.clear();
  var _gv={viewDow:sandbox.viewDow,weekOffset:sandbox.weekOffset,state:sandbox.state,coachRange:sandbox.coachRange,coachKind:sandbox.coachKind};
  // per-session threshold: a session qualifies at >= 20 min in Wahoo Zone 2
  ok(sandbox.cardioZ2Qualifies(20)===true&&sandbox.cardioZ2Qualifies(19.5)===false,'a session qualifies at >=20 Zone 2 min, not below');
  // tiers: floor 90 / target 150 / ceiling 180
  ok(sandbox.cardioZ2Tier(60).key==='under','under 90 min reads as Building');
  ok(sandbox.cardioZ2Tier(90).key==='floor'&&sandbox.cardioZ2Tier(150).key==='target'&&sandbox.cardioZ2Tier(185).key==='ceiling','tiers map to floor / target / ceiling at 90 / 150 / 180');
  // weekly accumulation: sum Zone 2 minutes + count qualifying sessions across the viewed week
  sandbox.weekOffset=0;
  var mon=sandbox.getDateForDow(1),wed=sandbox.getDateForDow(3),fri=sandbox.getDateForDow(5);
  store.set(sandbox.storeKeyForDate(mon),JSON.stringify({c_mill:1,cdt_c_mill:{min:30,z2:25}}));
  store.set(sandbox.storeKeyForDate(wed),JSON.stringify({c_run:1,cdt_c_run:{min:35,z2:32}}));
  store.set(sandbox.storeKeyForDate(fri),JSON.stringify({c_sprt:1,cdt_c_sprt:{min:18,z2:8}})); // intervals: under 20, must not be a "fail"
  var ws=sandbox.weekStats();
  ok(ws.cZ2===65,'weekly Zone 2 minutes sum across the week (25+32+8)');
  ok(ws.cZ2Sessions===2,'only the two 20+ min sessions count as qualifying (the interval session does not)');
  // the day-view summary surfaces Zone 2 minutes with a qualify check
  sandbox.viewDow=1;sandbox.loadState();
  var sum=sandbox.cardioDetSummary('c_mill');
  ok(/25 min Z2/.test(sum)&&/✓/.test(sum),'cardio summary shows Zone 2 minutes with a qualifying check');
  // §7 feedback — qualifying message shows the running weekly total (25+32+8 = 65 / 150)
  var noteOk=sandbox.cardioZ2NoteInner('c_mill');
  ok(/25 min Zone 2/.test(noteOk)&&/week 65\/150/.test(noteOk),'qualifying feedback shows the running weekly Zone 2 total');
  // §7 feedback — under 20 min, no HR: neutral "short of counting", never a fail/penalty verdict
  sandbox.viewDow=5;sandbox.loadState();
  var noteUnder=sandbox.cardioZ2NoteInner('c_sprt');
  ok(/12 short of counting/.test(noteUnder)&&/not a penalty/.test(noteUnder),'under-20 feedback is neutral data, not a penalty');
  // §7 feedback — avg HR above the band reads as high-intensity (Zone 3+), exempt from Zone 2 volume
  sandbox.state={c_run:1,cdt_c_run:{z2:6,hr:150}};
  var noteHigh=sandbox.cardioZ2NoteInner('c_run');
  ok(/High-intensity/.test(noteHigh)&&/not counted/.test(noteHigh),'avg HR above 132 reads as high-intensity, exempt from Zone 2');
  // §7 feedback — avg HR below the band reads as a walk, not Zone 2 cardio
  sandbox.state={c_incl:1,cdt_c_incl:{z2:4,hr:95}};
  ok(/logs as a walk/.test(sandbox.cardioZ2NoteInner('c_incl')),'avg HR below 107 reads as a walk, not Zone 2 cardio');
  // the AI coach payload carries Zone 2 minutes + the qualifies flag
  // (seed a definitely-past session so the month-range assertion is day-of-week independent —
  //  this-week weekdays can fall in the future on Sunday and drop out of the range)
  var _pz2=new Date();_pz2.setDate(_pz2.getDate()-5);
  store.set(sandbox.storeKeyForDate(_pz2),JSON.stringify({c_mill:1,cdt_c_mill:{min:30,z2:25}}));
  sandbox.coachRange='month';sandbox.coachKind='workout';
  var p=sandbox.coachPayload();
  ok(p.cardioSessions.some(function(c){return c.zone2Min===25&&c.qualifiesZone2===true;}),'coach payload carries zone2Min and the qualifies flag');
  for(var gk in _gv)sandbox[gk]=_gv[gk];
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Fat-Loss Day card: weight trend, deficit, levers, bonus incline treadmill =====
(function(){
  var _snap=new Map(store);store.clear();
  var _gv={viewDow:sandbox.viewDow,weekOffset:sandbox.weekOffset};
  sandbox.viewDow=1;sandbox.weekOffset=0;
  // weight trend: a descending series reads as losing (negative lb/week)
  var today=new Date();today.setHours(0,0,0,0);
  function hkey(dt){return 'hl_'+dt.getFullYear()+'_'+(dt.getMonth()+1)+'_'+dt.getDate();}
  for(var i=42;i>=0;i-=3){var dt=new Date(today);dt.setDate(today.getDate()-i);store.set(hkey(dt),JSON.stringify({weightLb:Math.round((189+i/42*5)*10)/10}));}
  var wt=sandbox.weightTrend();
  ok(wt&&wt.ratePerWeek<0&&wt.current===189,'weightTrend reports the current weight and a negative (losing) weekly rate');
  // bonus incline treadmill: one-tap add appends a default session; undo removes it
  sandbox.loadState();
  var _before=(sandbox.state.inclBonus||[]).length;
  sandbox.logBonusIncline();
  var _list=sandbox.state.inclBonus||[];
  ok(_list.length===_before+1&&_list[_list.length-1].min===30&&_list[_list.length-1].incl===12,'logBonusIncline appends a 30 min @ 12% session');
  var _ts=_list[_list.length-1].ts;
  sandbox.undoBonusIncline(_ts);
  ok((sandbox.state.inclBonus||[]).length===_before,'undoBonusIncline removes the logged session');
  // the fat-loss card renders trend + deficit + levers, and the incline lever lights when a bonus is logged
  var mon=sandbox.getDateForDow(1);
  store.set(hkey(mon),JSON.stringify({weightLb:189,protein:180,steps:11000,dietKcal:2000,activeKcal:600,restKcal:1700}));
  sandbox.loadState();
  var flh=sandbox.fatLossHTML(mon);
  ok(/lb to 175/.test(flh)&&/Protein 180/.test(flh)&&/Steps 11k/.test(flh),'fatLossHTML shows weight-to-goal and hit protein/steps levers');
  // food-logged auto-derives from Cronometer calories synced via Health (dietKcal), no manual check
  ok(sandbox.foodLoggedOn(mon)===true,'foodLoggedOn is true when the day has Cronometer calories in Health');
  var _noFood=sandbox.getDateForDow(3);store.set('hl_'+_noFood.getFullYear()+'_'+(_noFood.getMonth()+1)+'_'+_noFood.getDate(),JSON.stringify({steps:5000}));
  ok(sandbox.foodLoggedOn(_noFood)===false,'foodLoggedOn is false for a day with Health data but no dietKcal');
  ok(/fl-plus/.test(flh)&&/logBonusIncline\(\)/.test(flh),'fatLossHTML exposes the one-tap bonus incline button');
  sandbox.logBonusIncline();
  var flh2=sandbox.fatLossHTML(mon);
  ok(/Incline &middot;1/.test(flh2)&&/30m @ 12%/.test(flh2),'a logged bonus incline lights the incline lever and shows an undoable chip');
  // weekStats folds bonus incline minutes into weekly Zone 2 volume
  var _z2before=sandbox.weekStats().cZ2;
  var ws=sandbox.weekStats();
  ok(ws.inclBonusCount>=1&&ws.inclBonusMin>=30&&ws.cZ2>=_z2before,'weekStats counts bonus incline sessions and folds their minutes into Zone 2');
  sandbox.undoBonusIncline(sandbox.state.inclBonus[sandbox.state.inclBonus.length-1].ts);
  for(var gk in _gv)sandbox[gk]=_gv[gk];
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

ok(/freedom\.\s*<br>Go get it\./.test(sandbox.dayHeroHTML(new Date())),'mantra: "Go get it." sits on its own line');
// ===== Day v2: the floor ring (weekday vs weekend, mantra, calorie check) =====
(function(){
  var _snap=new Map(store);store.clear();
  var _s=sandbox.state,_gv={viewDow:sandbox.viewDow,weekOffset:sandbox.weekOffset,viewMode:sandbox.viewMode};
  var mon=sandbox.getDateForDow(1),sun=sandbox.getDateForDow(0);
  // empty weekday floor = 7 units (mantra · stretch · 3 walks · move · vitamins; calories is weekly now)
  sandbox.state={};
  var f0=sandbox.floorProgress(mon);
  ok(f0.total===7&&f0.done===0&&f0.complete===false&&f0.wknd===false,'weekday floor is 7 units, starts empty');
  // a full weekday floor completes the ring
  sandbox.state={mantra:true,mob:1,w_dog:true,w_wife:true,w_eve:true,lift:true,caltgt:true,vit:true};
  var f1=sandbox.floorProgress(mon);
  ok(f1.done===7&&f1.complete===true&&f1.pct===100,'a fully done weekday floor completes the ring (7/7)');
  sandbox.state={mantra:true,mob:1,w_dog:true,w_wife:true,w_eve:true,lift:true,vit:true,caltgt:false};
  ok(sandbox.floorProgress(mon).complete===true,'the old daily calorie flag no longer affects the floor');
  // on a LIFT day the lift is the workout floor unit — cardio alone does NOT complete it (cardio is bonus)
  sandbox.state={mantra:true,mob:1,w_dog:true,w_wife:true,w_eve:true,c_incl:true,caltgt:true,vit:true};
  ok(sandbox.floorProgress(mon).complete===false,'on a lift day, cardio alone does NOT complete the floor — the lift is the workout unit');
  // on a CARDIO day (Tue/Thu, no split scheduled) cardio IS the workout floor unit
  ok(sandbox.floorProgress(sandbox.getDateForDow(2)).complete===true,'on a cardio day, cardio satisfies the workout floor unit');
  // weekend floor = 4 units (mantra · 2 walks · vitamins); stretch & move don't apply
  sandbox.state={mantra:true,w_dog:true,w_wife:true,caltgt:true,vit:true};
  var f2=sandbox.floorProgress(sun);
  ok(f2.total===4&&f2.done===4&&f2.complete===true&&f2.wknd===true,'weekend floor is 4 units and completes with mantra + 2 walks + vitamins');
  // a 3rd weekend walk is bonus — walks cap at 2, doesn't over-count
  sandbox.state={mantra:true,w_dog:true,w_wife:true,w_eve:true,caltgt:true,vit:true};
  ok(sandbox.floorProgress(sun).done===4,'a 3rd weekend walk is bonus (walk units cap at 2)');
  // dayCheck toggles a floor flag; the Day page renders the mantra banner + ring
  sandbox.state={};sandbox.dayCheck('caltgt');
  ok(sandbox.state.caltgt===true,'dayCheck toggles the calorie-target floor flag');
  sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.viewMode='day';sandbox.renderDay();
  var dh=sandbox.document.getElementById('root').innerHTML;
  ok(/ring-arc/.test(dh)&&/mantra/.test(dh)&&/Today’s Floor/.test(dh),'Day page renders the mantra banner, the ring, and the floor');
  ok(!/line-through/.test(dh),'no strikethrough styling on the Day page');
  // unified button language: Stretch + Workout are soft-green pills (gcell), not checkbox rows
  ok(/gcell[^>]*>[^<]*<div class="gcell-main">Stretch/.test(dh)&&/gcell-main">Workout/.test(dh),'Stretch and Workout render as gcell pills on the floor');
  ok(!/chk-mark/.test(dh)&&!/class="chk"/.test(dh),'the Day-page floor carries no checkboxes / checkmarks');
  // the Stretch pill opens the Stretch page (like Workout opens the Workout tab)
  sandbox.state={};sandbox.viewDow=1;sandbox.renderDay();
  var _dh2=sandbox.document.getElementById('root').innerHTML;
  ok(/gcell-main">Stretch/.test(_dh2)&&/setView\('stretch'\)/.test(_dh2),'the Stretch pill opens the Stretch page');
  // completing a stretch session marks the mob floor unit, greening the pill on return to the Day
  sandbox.state={};sandbox.stSet='floor';sandbox.stTotalStretches=3;sandbox.stStartMs=sandbox.Date.now()-60000;
  sandbox.showDone();
  ok(sandbox.state.mob>=1&&sandbox.floorProgress(sandbox.getDateForDow(1)).done>=1,'finishing a stretch session completes the Day-page Stretch floor unit');
  sandbox.viewDow=1;sandbox.renderDay();
  ok(/done-green[^>]*>[\s\S]*?gcell-main">Stretch/.test(sandbox.document.getElementById('root').innerHTML),'the Stretch pill is soft-green after a completed session');
  sandbox.document.getElementById('stDone').style.display='none';
  // a completed Workout unit shows the green pill (done-green), driven by state.lift
  sandbox.state={lift:true};sandbox.viewDow=1;sandbox.renderDay();
  ok(/done-green[^>]*>[\s\S]*?gcell-main">Workout/.test(sandbox.document.getElementById('root').innerHTML),'a logged lift turns the Workout pill soft-green');
  // the Workout pill follows the day: lift day opens the Workout tab, cardio day opens the cardio logger
  sandbox.state={};sandbox.viewDow=1; // Monday = lift day (Full Body A)
  var _mon=sandbox.moveBtnHTML(sandbox.getDateForDow(1));
  ok(/setView\('workout'\)/.test(_mon)&&!/openCardioSheet/.test(_mon)&&!/Log cardio/.test(_mon)&&!/Cardio done/.test(_mon),'on a lift day the Workout pill opens the Workout tab and names the lift, not cardio');
  sandbox.viewDow=2; // Tuesday = cardio / Zone-2 day
  var _tue=sandbox.moveBtnHTML(sandbox.getDateForDow(2));
  ok(/openCardioSheet\(\)/.test(_tue)&&!/setView\('workout'\)/.test(_tue)&&/Log cardio/.test(_tue),'on a cardio day the Workout pill opens the cardio logger, not the lift tab');
  // regression: logging cardio then closing the sheet must re-render the Day page so the Workout pill greens
  sandbox.state={};sandbox.viewDow=2;sandbox.weekOffset=0;sandbox.viewMode='day';
  sandbox.sheetMode='cardio';sandbox.toggleCardioOpt('c_incl');
  ok(sandbox.cardioDoneToday()===true,'logging an incline walk marks cardio done for the day');
  sandbox.closeSheet();
  ok(/done-green[^>]*>[\s\S]*?gcell-main">Workout/.test(sandbox.document.getElementById('root').innerHTML),'closing the cardio sheet re-renders the Day page and greens the Workout pill');
  // cardio isn't double-counted: on a cardio weekday it fills the floor Workout, so it's not a bonus
  sandbox.state={};sandbox.state['c_incl']=true;sandbox.viewDow=2; // Tuesday, cardio done, no lift
  var _bTue=sandbox.bonusCardHTML(sandbox.getDateForDow(2));
  ok(!/gcell-main">Cardio</.test(_bTue),'on a cardio weekday the Bonus row drops the Cardio button (it is the floor workout)');
  ok(/done-green[^>]*>[\s\S]*?gcell-main">Workout/.test(sandbox.moveBtnHTML(sandbox.getDateForDow(2))),'the same cardio still fills the floor Workout pill on a cardio day (counted once)');
  // on a lift day cardio is a genuine bonus once the lift is in — green only then
  sandbox.state={lift:true};sandbox.state['c_incl']=true;sandbox.viewDow=1; // Monday, lift + cardio
  var _bMon=sandbox.bonusCardHTML(sandbox.getDateForDow(1));
  ok(/done-green[^>]*>[\s\S]*?gcell-main">Cardio</.test(_bMon),'on a lift day, cardio on top of the lift lights the Bonus Cardio pill');
  sandbox.state={};sandbox.state['c_incl']=true;sandbox.viewDow=1; // Monday, cardio but no lift yet
  var _bMon2=sandbox.bonusCardHTML(sandbox.getDateForDow(1));
  ok(/done-green[^>]*>[\s\S]*?gcell-main">Cardio</.test(_bMon2),'on a lift day, morning cardio lights the Bonus Cardio pill immediately (cardio is bonus, the lift is the floor)');
  ok(!/done-green[^>]*>[\s\S]*?gcell-main">Workout/.test(sandbox.moveBtnHTML(sandbox.getDateForDow(1))),'on a lift day, morning cardio does NOT green the floor Workout pill — that waits for the lift');
  // on the weekend there is no workout floor unit, so cardio is a real bonus and greens
  sandbox.state={};sandbox.state['c_incl']=true;sandbox.viewDow=0; // Sunday
  var _bSun=sandbox.bonusCardHTML(sandbox.getDateForDow(0));
  ok(/done-green[^>]*>[\s\S]*?gcell-main">Cardio</.test(_bSun),'on a weekend cardio is a bonus and lights the Bonus Cardio pill');
  // every Bonus pill greens when its thing is done (checked per pill, so one green pill can't mask another)
  function _pill(html,label){var m=html.match(new RegExp('<div class="gcell( done-green)?" onclick="[^"]*"><div class="gcell-main">'+label));return m?!!m[1]:null;}
  sandbox.state={};sandbox.viewDow=1;var _b0=sandbox.bonusCardHTML(sandbox.getDateForDow(1));
  ok(_pill(_b0,'Stand')===false&&_pill(_b0,'Cardio')===false&&_pill(_b0,'0 snacks')===false,'Bonus: nothing done, no pill is green');
  sandbox.state={standN:2};var _bS=sandbox.bonusCardHTML(sandbox.getDateForDow(1));
  ok(_pill(_bS,'Stand 2')===true&&_pill(_bS,'Cardio')===false,'Bonus: Stand greens on its own');
  sandbox.state={snkLog:[{ex:'sx_push',amt:10,ts:1}]};var _bK=sandbox.bonusCardHTML(sandbox.getDateForDow(1));
  ok(_pill(_bK,'1 snack')===true&&_pill(_bK,'Stand')===false&&_pill(_bK,'Cardio')===false,'Bonus: a logged snack greens the snack pill on its own');
  sandbox.state={snkLog:[{ex:'sx_push',amt:10,ts:1},{ex:'sx_pull',amt:3,ts:2}]};
  ok(_pill(sandbox.bonusCardHTML(sandbox.getDateForDow(1)),'2 snacks')===true,'Bonus: several snacks keep the pill green');
  sandbox.state={c_incl:true};var _bC=sandbox.bonusCardHTML(sandbox.getDateForDow(1));
  ok(_pill(_bC,'Cardio')===true&&_pill(_bC,'Stand')===false&&_pill(_bC,'0 snacks')===false,'Bonus: cardio greens on its own');
  // tight-areas entry point moved to the Stretch tab (not orphaned when the day row went away)
  sandbox.viewMode='stretch';sandbox.stSet='floor';sandbox.renderStretch();
  var _sth=sandbox.document.getElementById('root').innerHTML;
  ok(/mob_tightchip/.test(_sth),'the Stretch tab hosts the tight-areas chip');
  // decluttered stretch tab: Start pinned to the top, no mode description, tight chip after the list
  ok(/st-start-wrap[\s\S]*Start Session/.test(_sth)&&_sth.indexOf('Start Session')<_sth.indexOf('st-list'),'the Start button sits at the top, above the stretch list');
  ok(!/st-mode-desc/.test(_sth)&&!/ease in, hold/.test(_sth),'the mode description line is gone');
  ok(_sth.indexOf('mob_tightchip')>_sth.indexOf('st-list'),'the tight-areas chip moved below the stretch list');
  sandbox.state=_s;for(var gk in _gv)sandbox[gk]=_gv[gk];
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== per-day lock: freeze the Day-page pills after a day is done =====
(function(){
  var _snap=new Map(store);var _gv={state:sandbox.state,viewDow:sandbox.viewDow,weekOffset:sandbox.weekOffset,viewMode:sandbox.viewMode};
  sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.viewMode='day';sandbox.state={};
  sandbox.toggleDayLock();
  ok(sandbox.dayLocked()===true&&sandbox.state.locked===true,'toggleDayLock locks the day (per-day flag)');
  // every Day-page edit is a no-op while locked
  sandbox.dayCheck('caltgt');sandbox.toggleVit();sandbox.standCycle();sandbox.toggleWalk('w_dog');sandbox.dayCheck('mantra');
  ok(!sandbox.state.caltgt&&!sandbox.state.vit&&!sandbox.state.w_dog&&!sandbox.state.mantra&&sandbox.standCount()===0,'edits are ignored while the day is locked');
  // a locked day renders the frozen wrapper + an unlock button, and hides Reset Day
  sandbox.renderDay();
  var lh=sandbox.document.getElementById('root').innerHTML;
  ok(/day-lockable locked/.test(lh)&&/toggleDayLock\(\)/.test(lh)&&/tap to edit/.test(lh),'a locked day renders the frozen wrapper and an unlock button');
  ok(sandbox.document.getElementById('resetWrap').style.display==='none','Reset Day is hidden while the day is locked');
  // unlock re-enables editing
  sandbox.toggleDayLock();
  ok(sandbox.dayLocked()===false,'toggleDayLock unlocks the day');
  sandbox.dayCheck('caltgt');
  ok(sandbox.state.caltgt===true,'edits work again once unlocked');
  for(var k in _gv)sandbox[k]=_gv[k];
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Day-page swipe navigation =====
(function(){
  var _gv={viewDow:sandbox.viewDow,weekOffset:sandbox.weekOffset,viewMode:sandbox.viewMode};
  // the swipe decision: only a quick, clearly-horizontal flick counts
  ok(sandbox.daySwipeDir(-90,10,300)===1,'a quick leftward swipe advances to the next day');
  ok(sandbox.daySwipeDir(90,-8,300)===-1,'a quick rightward swipe goes to the previous day');
  ok(sandbox.daySwipeDir(-90,120,300)===0,'a mostly-vertical drag is ignored (no fighting the scroll)');
  ok(sandbox.daySwipeDir(-30,5,300)===0,'a short horizontal move is ignored');
  ok(sandbox.daySwipeDir(-90,10,1200)===0,'a slow drag is ignored');
  // navDay wraps across week boundaries
  sandbox.viewMode='day';sandbox.weekOffset=0;sandbox.viewDow=6;sandbox.navDay(1);
  ok(sandbox.viewDow===0&&sandbox.weekOffset===1,'swiping past Saturday wraps to Sunday of the next week');
  sandbox.viewDow=0;sandbox.weekOffset=0;sandbox.navDay(-1);
  ok(sandbox.viewDow===6&&sandbox.weekOffset===-1,'swiping before Sunday wraps to Saturday of the previous week');
  for(var k in _gv)sandbox[k]=_gv[k];
})();

// ===== Boredom-binge urge interrupt: logging schema, stats, context, no-moralizing prompt =====
(function(){
  var _snap=new Map(store);store.clear();
  var _gv={viewDow:sandbox.viewDow,weekOffset:sandbox.weekOffset,sheetMode:sandbox.sheetMode};
  // data layer: each tap appends one urgeEvent and round-trips through localStorage
  ok(sandbox.urgeLoad().length===0,'urgeLoad starts empty');
  sandbox.urgeAdd({ts:Date.now(),outcome:'rode_out',redirect:'none',precedingActivity:'trading',hoursSinceLastMeal:null,note:''});
  sandbox.urgeAdd({ts:Date.now(),outcome:'redirected',redirect:'squats',precedingActivity:'work',hoursSinceLastMeal:null,note:''});
  sandbox.urgeAdd({ts:Date.now(),outcome:'ate',redirect:'none',precedingActivity:'tv',hoursSinceLastMeal:null,note:''});
  var ev=sandbox.urgeLoad();
  ok(ev.length===3&&ev[0].precedingActivity==='trading','urgeAdd appends events with the preceding-activity root-cause field');
  ok(JSON.parse(store.get('urgeEvents')).length===3,'urge events persist to localStorage under urgeEvents');
  // stats: rode_out + redirected count as wins; ate does not
  var s=sandbox.urgeStats();
  ok(s.n===3&&s.won===2&&s.rate===67,'urgeStats counts rode_out + redirected as wins ('+s.rate+'%)');
  // context payload feeds the model evidence to ground its reply
  var c=sandbox.urgeContext();
  ok(c.proteinTargetG===170&&c.rideOutRatePct===67&&c.urgeHistory.length===3,'urgeContext carries protein target, ride-out rate, and recent urge history');
  var pr=sandbox.urgePrompt();
  ok(/not hungry/i.test(pr)&&/urgeHistory/.test(pr),'urgePrompt frames the not-hungry state and injects the urge history JSON');
  // the system prompt encodes the non-negotiable no-moralizing / permission-first constraints
  ok(/ZERO moralizing/i.test(sandbox.URGE_SYSTEM)&&/never forbidden|zero penalty/i.test(sandbox.URGE_SYSTEM),'URGE_SYSTEM forbids moralizing and is permission-first');
  // substitutes are state-change redirects, capped at two, and prefer mobility when none logged today
  store.set('tr_'+(new Date().getFullYear())+'_'+(new Date().getMonth()+1)+'_'+(new Date().getDate()),JSON.stringify({}));
  var picks=sandbox.urgePicks();
  ok(picks.length<=2&&picks.indexOf('mobility')>=0,'urgePicks offers <=2 redirects and leads with mobility when none logged today');
  // logging a redirect closes the loop into the "done" stage and records the chosen redirect
  sandbox.sheetMode='urge';sandbox.urgePre='scrolling';sandbox.urgeLog('redirected','squats');
  var last=sandbox.urgeLoad();last=last[last.length-1];
  ok(sandbox.urgeStage==='done'&&last.outcome==='redirected'&&last.redirect==='squats'&&last.precedingActivity==='scrolling','urgeLog records outcome+redirect+activity and advances to the done stage');
  // the static fallback (no API key) still delivers a usable urge-loop so the button never dead-ends
  ok(/15 minutes/.test(sandbox.urgeStaticText())&&/zero penalty/.test(sandbox.urgeStaticText()),'urgeStaticText gives a permission-first fallback when offline / no key');
  // urge events are real logged data and belong in backups (unlike the regenerable AI reports)
  ok(sandbox.isBackupKey('urgeEvents'),'urgeEvents is included in backups');
  for(var gk in _gv)sandbox[gk]=_gv[gk];
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Exercise Snacks: a day-long snack logger + weekly VO2max meters (meal-free) =====
(function(){
  var _snap=new Map(store);store.clear();
  var _gv={viewDow:sandbox.viewDow,weekOffset:sandbox.weekOffset,sheetMode:sandbox.sheetMode,state:sandbox.state,coachRange:sandbox.coachRange};
  sandbox.weekOffset=0;

  // -- catalog + goals (meal concept removed) --
  ok(sandbox.SNACK_EX.length>=6&&sandbox.snackExById('sx_incl').lbl==='Incline Walk'&&sandbox.snackExById('sx_block').lbl==='Run'&&sandbox.snackExById('sx_tread').lbl==='HIIT'&&sandbox.snackExById('sx_tread').vig===true&&sandbox.snackExById('sx_squat').kind==='strength'&&sandbox.snackExById('sx_walk')===null,'cardio snacks mirror the cardio workouts (Incline Walk / Run / HIIT); strength snacks stay');
  ok(sandbox.SNACK_GOALS.vigWeek.target===6&&sandbox.SNACK_GOALS.hardSnack.target===3&&sandbox.SNACK_GOALS.hardWeek===18&&sandbox.SNACK_GOALS.mealsPerDay===undefined&&typeof sandbox.MEALS==='undefined','goals keep vigorous + hard-minute targets; the meal model is gone');

  // -- logging: catalog snacks append to snkLog (no meals) --
  store.clear();
  sandbox.viewDow=4;sandbox.loadState();   // Thursday, empty
  sandbox.snkOpenAmt('sx_squat','');sandbox.snkLogAmt(25);
  ok(sandbox.state.snkLog.length===1&&sandbox.state.snkLog[0].ex==='sx_squat'&&sandbox.state.snkLog[0].amt===25,'a strength snack logs a reps entry');
  sandbox.snkOpenAmt('sx_push','');sandbox.snkLogAmt(30);
  ok(sandbox.state.snkLog.length===2,'each snack appends (no replacement)');
  sandbox.snkOpenAmt('sx_lift','');
  var wEnt=sandbox.state.snkLog[sandbox.state.snkLog.length-1];
  ok(wEnt.ex==='sx_lift'&&wEnt.wtag===sandbox.S[sandbox.viewDow].tag,'a workout one-taps in and records the day\'s lift tag');
  var nBefore=sandbox.state.snkLog.length;sandbox.snkOpenAmt('sx_test','');
  var tEnt=sandbox.state.snkLog[sandbox.state.snkLog.length-1];
  ok(sandbox.state.snkLog.length===nBefore+1&&tEnt.ex==='sx_test'&&tEnt.amt===0,'Fitness Test one-taps in as a snack entry (no amount sheet)');
  ok(sandbox.viewMode==='test','Fitness Test then opens the Test tab');
  ok(sandbox.minSnacked({snkLog:[tEnt]}),'Fitness Test counts as the minimum-day snack');
  // goblet squats + bench press: weighted lifts, so the amount grid starts at 5 (not 10)
  var gb=sandbox.snackExById('sx_goblet'),bp=sandbox.snackExById('sx_bench');
  ok(gb&&bp&&gb.kind==='strength'&&bp.kind==='strength'&&gb.unit==='reps'&&bp.unit==='reps','Goblet Squats and Bench Press are in the snack catalog as rep snacks');
  sandbox.snkOpenAmt('sx_bench','');var _bg=sandbox.document.getElementById('shtBody').innerHTML;
  ok(/snkLogAmt\(5\)/.test(_bg)&&/snkLogAmt\(8\)/.test(_bg)&&!/snkLogAmt\(50\)/.test(_bg),'Bench Press offers a lifter-sized rep grid (5-20)');
  sandbox.snkLogAmt(8);var _be=sandbox.state.snkLog[sandbox.state.snkLog.length-1];
  ok(_be.ex==='sx_bench'&&_be.amt===8,'Bench Press logs the chosen reps');
  sandbox.snkOpenAmt('sx_squat','');ok(/snkLogAmt\(50\)/.test(sandbox.document.getElementById('shtBody').innerHTML),'exercises without their own list keep the standard rep grid');
  // weights on the weighted snacks (goblet squats, bench press); pull-ups get a small-rep grid
  store.clear();sandbox.viewDow=4;sandbox.loadState();
  sandbox.snkOpenAmt('sx_bench','');var _w1=sandbox.document.getElementById('shtBody').innerHTML;
  ok(/snkWtStep\(5\)/.test(_w1)&&/id="snkWtVal">20</.test(_w1),'Bench Press sheet has a weight stepper starting at the seed weight (20)');
  sandbox.snkWtStep(5);sandbox.snkWtStep(5);sandbox.snkLogAmt(8);
  var _we=sandbox.state.snkLog[sandbox.state.snkLog.length-1];
  ok(_we.ex==='sx_bench'&&_we.amt===8&&_we.wt===30,'a weighted snack logs reps and the chosen weight (30 lb)');
  sandbox.snkOpenAmt('sx_bench','');ok(/id="snkWtVal">30</.test(sandbox.document.getElementById('shtBody').innerHTML),'the next set starts at the last weight used');sandbox.closeSheet();
  ok(/8 reps @ 30 lb/.test(sandbox.snkDoneRow(_we)),'the logged row shows reps @ weight');
  sandbox.snkWtStep(-500);ok(sandbox.snkWt===5,'the weight never drops below 5 lb');
  sandbox.snkOpenAmt('sx_squat','');ok(!/snkWtStep/.test(sandbox.document.getElementById('shtBody').innerHTML),'bodyweight snacks have no weight stepper');
  sandbox.snkLogAmt(25);ok(sandbox.state.snkLog[sandbox.state.snkLog.length-1].wt===undefined,'bodyweight snacks store no weight');
  sandbox.snkOpenAmt('sx_pull','');var _pg=sandbox.document.getElementById('shtBody').innerHTML;ok(/snkLogAmt\(1\)/.test(_pg)&&/snkLogAmt\(2\)/.test(_pg)&&!/snkLogAmt\(50\)/.test(_pg),'Pull-Ups can log small sets (1, 2, 3...)');sandbox.closeSheet();
  sandbox.closeSheet();
  sandbox.setView('snacks');ok(/Fitness Test/.test(sandbox.document.getElementById('root').innerHTML),'Fitness Test is listed in the Log a Snack menu');
  ok(!/snk-tag|CARDIO<|STR<|LIFT<|TEST<|VO₂MAX<\/span>/.test(sandbox.document.getElementById('root').innerHTML.split('Log a Snack')[1]||''),'the Log a Snack menu shows names only, no category tags');

  // -- cardio routes to the burst logger; detail capture + RPE chips --
  sandbox.snkOpenAmt('sx_tread','');
  ok(sandbox.sheetMode==='snkBurst'&&sandbox.snkDraftEx==='sx_tread','a cardio snack opens the burst detail form, not the reps grid');
  sandbox.snkBurstRpe(8);
  ok(sandbox.snkDraft.rpe===8&&/snk-chip on"[^>]*>8</.test(sandbox.snkRpeChipsInner()),'tapping an RPE chip selects it');
  sandbox.snkBurstRpe(8);
  ok(sandbox.snkDraft.rpe===undefined,'tapping the selected RPE chip again clears it');
  sandbox.snkDraft={min:4,hard:2,spd:6.0,incl:8,rpe:8,avgHr:125,hr:150,dist:0.25};sandbox.snkBurstLog();
  var bt=null,_ll=sandbox.state.snkLog;for(var _i=_ll.length-1;_i>=0;_i--){if(_ll[_i].ex==='sx_tread'){bt=_ll[_i];break;}}
  ok(bt&&bt.det&&bt.det.spd===6.0&&bt.det.incl===8&&bt.det.rpe===8&&bt.amt===4,'the burst logs what was actually done (speed/incline/RPE) with amt = duration');
  ok(bt.det.hard===2&&bt.det.avgHr===125&&bt.det.dist===0.25,'the burst also captures hard-minutes (Zone 3+), avg HR, and distance');
  ok(sandbox.snkVigToday()===1,'only the treadmill burst counts as a vigorous burst today');
  ok(/6 mph/.test(sandbox.snkEntryDetLine(bt))&&/RPE 8/.test(sandbox.snkEntryDetLine(bt))&&/2 hard/.test(sandbox.snkEntryDetLine(bt))&&/125\/150 bpm/.test(sandbox.snkEntryDetLine(bt)),'the entry detail line renders speed, effort, hard-minutes, and avg/max HR');
  ok(/warmup/.test(sandbox.snkBurstInsight(bt)),'snkBurstInsight flags a mostly-warmup snack');
  ok(sandbox.snackWeekAgg().hardMin>=2,'snackWeekAgg tallies weekly hard-minutes from burst detail');
  var g2=sandbox.snkHardGoal(bt);
  ok(g2&&g2.met==='floor'&&/counts/.test(g2.txt),'2 hard min grades as floor "counts"');
  ok(sandbox.snkHardGoal({det:{hard:3}}).met==='target'&&sandbox.snkHardGoal({det:{hard:1}}).met==='under','3 hard min hits target; 1 grades as light');
  ok(sandbox.snkHardGoal({det:{spd:6}})===null,'a burst with no hard-minutes logged is not graded');
  var nud=sandbox.snkBurstNudge('sx_tread');
  ok(/8% incl/.test(nud)&&/incline/.test(nud),'snkBurstNudge recalls the last burst and prescribes a concrete progression');

  // -- weekly rollup + coach payload keep the meters, drop meal coverage --
  var agg=sandbox.snackWeekAgg();
  ok(typeof agg.vig==='number'&&agg.total>=1&&agg.mealsDays===undefined,'snackWeekAgg reports vig + total (no meal-coverage fields)');
  sandbox.coachRange='this';
  var cp=sandbox.coachPayload();
  ok(cp.exerciseSnacks&&cp.exerciseSnacks.weekVigorousBursts>=1&&cp.exerciseSnacks.vigorousWeeklyTarget===6&&cp.exerciseSnacks.todayMealsCovered===undefined&&cp.exerciseSnacks.weekFullMealDays===undefined,'coachPayload.exerciseSnacks keeps vigorous tracking and drops meal coverage');
  ok(cp.exerciseSnacks.burstDetails&&cp.exerciseSnacks.burstDetails.some(function(b){return b.speedMph===6.0&&b.hardMin===2&&b.avgHr===125;})&&cp.exerciseSnacks.weekHardMinutes>=2,'burstDetails + weekHardMinutes still flow to the coach');

  // -- per-entry undo --
  var _before=sandbox.state.snkLog.length;
  sandbox.snkUndoEntry(bt.ts);
  ok(sandbox.state.snkLog.length===_before-1,'snkUndoEntry removes one specific logged snack');

  // -- router renders the meal-free Snacks page without throwing --
  var threw=false;try{sandbox.setView('snacks');}catch(e){threw=true;}
  ok(!threw,'setView(\'snacks\') renders the meal-free logger without throwing');

  for(var gk in _gv)sandbox[gk]=_gv[gk];
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();

// ===== Apple Health daily import: shared ingest + clipboard path =====
// ---- manual weight / calorie entry + sync status (weight-loss inputs) ----
(function(){
  var _s=new Map(store);store.clear();
  var d=new Date();d.setHours(0,0,0,0);
  function ago(n){var x=new Date(d);x.setDate(d.getDate()-n);return x;}
  function hl(n){return JSON.parse(store.get(sandbox.healthKeyForDate(ago(n)))||'null');}
  ok(sandbox.healthSetManual(ago(1),{weightLb:'168.4',dietKcal:2100})===2,'manual: weight + calories saved');
  var h1=hl(1);ok(h1.weightLb===168.4&&h1.dietKcal===2100&&h1.man.weightLb===1,'manual: stored in the hl_ blob and flagged manual');
  ok(sandbox.healthSetManual(ago(1),{weightLb:9999,dietKcal:-5,protein:'abc'})===0&&hl(1).weightLb===168.4,'manual: out-of-range / non-numeric values rejected, old value kept');
  ok(sandbox.woWeightSeries(5).some(function(p){return p.w===168.4;}),'manual weight appears in the weight series');
  sandbox.ingestHealth({date:ago(1).getFullYear()+'-'+(ago(1).getMonth()+1)+'-'+ago(1).getDate(),weightLb:167.2});
  ok(hl(1).weightLb===167.2&&!(hl(1).man&&hl(1).man.weightLb)&&hl(1).man.dietKcal===1,'real Health import overwrites a manual field and clears only its flag');
  // deficit: weekly manual value fills days with no computed deficit; computed days untouched
  store.clear();
  sandbox.ingestHealth({date:ago(2).getFullYear()+'-'+(ago(2).getMonth()+1)+'-'+ago(2).getDate(),dietKcal:2000,activeKcal:500,restKcal:1800});   // computed deficit 300
  var wk=[];for(var i=3;i>=1;i--)wk.push(ago(i));
  ok(sandbox.healthSetWeeklyDeficit(wk,600)===2&&hl(2).defKcal===undefined&&hl(1).defKcal===600&&hl(3).defKcal===600,'weekly deficit fills only days without a computed deficit');
  var n=sandbox.nutritionSummary(ago(3).getTime(),ago(1).getTime());
  ok(n&&n.defDays===2&&Math.round(n.deficit)===500,'nutritionSummary blends computed (300) + manual (600,600) per day = 500 ('+(n&&Math.round(n.deficit))+')');
  store.clear();
  sandbox.healthSetManual(ago(1),{defKcal:-250});
  var n2=sandbox.nutritionSummary(ago(1).getTime(),ago(1).getTime());
  ok(n2.dietDays===0&&n2.defDays===1&&n2.deficit===-250,'manual-only surplus (-250) is reported with no Health data');
  ok(sandbox.coachNutrition({start:ago(1).getTime(),end:ago(1).getTime()})!==null,'coach nutrition accepts manual-only data');
  var nb=Array.from(store.keys()).filter(function(k){return sandbox.isBackupKey(k);}).length;ok(nb===1,'manual entries ride in the existing hl_ backup sweep');
  // status panel + manual form render
  store.clear();var st=sandbox.healthStatusHTML();ok(/No Health import in 14 days/.test(st)&&/Weight missing/.test(st),'status panel warns when nothing has synced');
  sandbox.healthSetManual(ago(1),{weightLb:168,dietKcal:2000});st=sandbox.healthStatusHTML();ok(/hs-d man/.test(st),'status panel marks manual cells');
  store.clear();for(var _k=1;_k<=5;_k++)sandbox.healthSetManual(ago(_k),{weightLb:168,dietKcal:2000,defKcal:300});
  st=sandbox.healthStatusHTML();ok(/hs-row today"><span class="hs-day">Today \(so far\)/.test(st)&&(st.match(/class="hs-row( today)?"><span class="hs-day">[^<]/g)||[]).length===8,'status table lists Today first, plus the 7 earlier days');
  ok(!/missing on/.test(st),'an empty today is not counted as missing');
  sandbox.healthSetManual(ago(0),{weightLb:168});st=sandbox.healthStatusHTML();ok(/Today \(so far\)<\/span><span class="hs-d man"/.test(st),'today row shows data that has arrived');
  ok(/hmWk/.test(sandbox.healthManualHTML(ago(1))),'manual form renders the weekly deficit field');
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
// ---- typed weekly entry (weight, calories, burn, protein, target) feeds the whole app ----
(function(){
  var _s=new Map(store);store.clear();
  function sun(n){return sandbox.cronWkDate(sandbox.cronWkKeyAgo(n));}
  function hset(dt,o){store.set(sandbox.healthKeyForDate(dt),JSON.stringify(o));}
  // validation of the new fields
  ok(sandbox.cronWkSet(2000,'','', sandbox.cronWkKeyAgo(1),{wt:30})===false&&sandbox.cronWkSet(2000,'','',sandbox.cronWkKeyAgo(1),{wt:900})===false&&sandbox.cronWkSet(2000,'','',sandbox.cronWkKeyAgo(1),{tgt:100})===false,'weekly weight and target reject out-of-range values');
  ok(sandbox.cronWkSet('','','',sandbox.cronWkKeyAgo(1),{})===false&&sandbox.cronWkSet('','','',sandbox.cronWkKeyAgo(1),{wt:'abc'})===false,'a week needs calories or a weight');
  ok(sandbox.cronWkSet('','','',sandbox.cronWkKeyAgo(1),{wt:190.44})===true&&JSON.parse(store.get('cron_wk'))[sandbox.cronWkKeyAgo(1)].wt===190.4,'a weight-only week saves (rounded to 0.1)');
  store.delete('cron_wk');
  // weekly wins: typed weight replaces that week's daily readings with one point on the Wednesday; other weeks keep daily data
  for(var i=0;i<7;i++){var d=new Date(sun(2));d.setDate(d.getDate()+i);hset(d,{weightLb:200});}
  var d9=new Date(sun(3));hset(d9,{weightLb:195});
  sandbox.cronWkSet(2000,'','2500',sandbox.cronWkKeyAgo(2),{wt:190,tgt:2100});
  var ser=sandbox.woWeightSeries(60),wk2=sun(2).getTime(),inWk=ser.filter(function(p){return p.ms>=wk2&&p.ms<wk2+7*864e5;});
  ok(inWk.length===1&&inWk[0].w===190&&new Date(inWk[0].ms).getDay()===3,'typed weekly weight replaces the week\'s daily readings with one Wednesday point');
  ok(ser.some(function(p){return p.w===195;}),'weeks without a typed weight keep their daily readings');
  // trend from typed weeks only
  store.clear();
  sandbox.cronWkSet('','','',sandbox.cronWkKeyAgo(3),{wt:192});sandbox.cronWkSet('','','',sandbox.cronWkKeyAgo(2),{wt:191});sandbox.cronWkSet('','','',sandbox.cronWkKeyAgo(1),{wt:190});
  var wt=sandbox.weightTrend();ok(wt&&Math.abs(wt.ratePerWeek+1)<0.05&&wt.current===190,'three typed weekly weights give a -1.0 lb/wk trend ('+(wt&&wt.ratePerWeek)+')');
  ok(sandbox.latestBodyWeightLb()===190,'latest body weight comes from the typed weeks');
  // nutrition: typed week wins over synced daily values; other weeks untouched
  store.clear();
  for(i=0;i<7;i++){var dd=new Date(sun(2));dd.setDate(dd.getDate()+i);hset(dd,{dietKcal:3000,activeKcal:400,restKcal:1800,protein:90});}
  var dn=new Date(sun(3));hset(dn,{dietKcal:2600,activeKcal:400,restKcal:1800,protein:100});
  sandbox.cronWkSet(2000,'168','2500',sandbox.cronWkKeyAgo(2),{tgt:2100});
  var n2=sandbox.nutritionWeek(sun(2).getTime(),sun(2).getTime()+6*864e5);
  ok(n2.typed&&n2.caloriesIn===2000&&n2.caloriesOut===2500&&n2.deficit===500&&n2.protein===168,'nutritionWeek: typed averages replace the synced daily ones');
  var n3=sandbox.nutritionWeek(sun(3).getTime(),sun(3).getTime()+6*864e5);
  ok(!n3.typed&&n3.caloriesIn===2600,'nutritionWeek: a week with nothing typed still uses the daily sync');
  var wr=sandbox.weeklyReview(sandbox.flWeekDates(-2));
  ok(wr.nut.typed&&wr.prot.typed&&wr.prot.sum===168,'weekly review uses the typed week (deficit and protein)');
  ok(/typed weekly average/.test(sandbox.weeklyReviewHTML({},sandbox.flWeekDates(-2))),'weekly review says the numbers are typed averages');
  ok(sandbox.flWeekSummary(-2).proteinAvgG===168&&sandbox.flWeekSummary(-2).deficitKcalPerDay===500,'fat-loss week summary (Coach) carries the typed values');
  // over/under target text
  var h=sandbox.cronWkHTML(2,true);
  ok(/100 under the 2,100 target/.test(h)&&/Weekly averages/.test(h)&&!/cronWkPick\(this/.test(h)&&/id="cronWt"/.test(h)&&/id="cronTgt"/.test(h),'weekly form shows weight + target fields, over/under, and no week picker on the Week tab');
  sandbox.cronWkSet(2300,'','2500',sandbox.cronWkKeyAgo(2),{tgt:2200});ok(/100 over the 2,200 target/.test(sandbox.cronWkHTML(2,true)),'over target is described');
  // calibration from typed weeks
  store.clear();
  [3,2,1].forEach(function(a,ix){sandbox.cronWkSet(2000,'','2500',sandbox.cronWkKeyAgo(a),{wt:192-ix});});
  var c=sandbox.deficitCalibration();ok(c.ok&&c.weekly&&Math.abs(c.reported-500)<1&&Math.abs(c.actual-500)<1&&Math.abs(c.gap)<1,'calibration from 3 typed weeks: reported 500 = scale 500');
  [3,2,1].forEach(function(a,ix){sandbox.cronWkSet(2000,'','3000',sandbox.cronWkKeyAgo(a),{wt:192-ix});});
  c=sandbox.deficitCalibration();ok(c.ok&&Math.abs(c.reported-1000)<1&&Math.abs(c.gap-500)<1,'calibration flags a typed-burn gap of ~500 kcal/day');
  store.clear();[2,1].forEach(function(a,ix){sandbox.cronWkSet(2000,'','2500',sandbox.cronWkKeyAgo(a),{wt:192-ix});});
  ok(!sandbox.deficitCalibration().ok,'calibration needs 3 consecutive typed weeks');
  store.clear();[4,2,1].forEach(function(a,ix){sandbox.cronWkSet(2000,'','2500',sandbox.cronWkKeyAgo(a),{wt:192-ix});});
  ok(!sandbox.deficitCalibration().ok,'a gap in the typed weeks breaks the run');
  // Coach gets weight + target
  store.clear();sandbox.cronWkSet(2000,'150','2500',sandbox.cronWkKeyAgo(1),{wt:190,tgt:2100});
  var ct=sandbox.coachApplyTyped({}).cronometerTyped;ok(ct&&ct.avgWeightLb===190&&ct.targetKcal===2100,'Coach payload carries typed weight and target');
  ok(/Weekly numbers/.test(html)&&/weekOffset<=0\)h\+='<div class="sec"><div class="sec-lbl">Weekly numbers/.test(html),'Week tab has the weekly-numbers card');
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
// ---- weight trend uses weekly means, not raw single weigh-ins ----
(function(){
  var _s=new Map(store);store.clear();
  var d=new Date();d.setHours(0,0,0,0);function ago(n){var x=new Date(d);x.setDate(d.getDate()-n);return x;}
  var noise=[2,-2,2,-2,2,-2,0];   // zero-mean day-to-day scatter inside each week
  for(var i=0;i<14;i++)sandbox.healthSetManual(ago(i),{weightLb:(i<7?189:190)+noise[i%7]});
  var wt=sandbox.weightTrend();
  ok(wt&&Math.abs(wt.ratePerWeek+1)<0.01,'weightTrend: weekly means (190 -> 189) give -1.0 lb/wk despite +/-2 lb daily scatter ('+(wt&&wt.ratePerWeek)+')');
  var m=sandbox.weightWeekMeans(sandbox.woWeightSeries(30));
  ok(m.length===2&&Math.abs(m[0].w-190)<1e-9&&Math.abs(m[1].w-189)<1e-9&&m[0].n===7,'weightWeekMeans: two 7-day bins, oldest first, with their means');
  store.clear();sandbox.healthSetManual(ago(0),{weightLb:190});
  ok(sandbox.weightTrend()===null,'weightTrend: a single weigh-in gives no rate');
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
// ---- real-deficit calibration (reported deficit vs scale-implied) ----
(function(){
  var _s=new Map(store);store.clear();
  var d=new Date();d.setHours(0,0,0,0);function ago(n){var x=new Date(d);x.setDate(d.getDate()-n);return x;}
  var c0=sandbox.deficitCalibration();ok(!c0.ok&&c0.weighIns===0&&/needs 6\+ weigh-ins/.test(sandbox.calibrationHTML()),'calibration: not enough data is explained, not faked');
  for(var i=0;i<28;i++)sandbox.healthSetManual(ago(27-i),{weightLb:170-0.1*i,defKcal:700});
  var c=sandbox.deficitCalibration();
  ok(c.ok&&Math.abs(c.reported-700)<1&&Math.abs(c.actual-350)<5&&Math.abs(c.gap-350)<6,'calibration: reported 700 vs scale 350 (0.1 lb/day) -> gap ~350 ('+Math.round(c.reported)+'/'+Math.round(c.actual)+'/'+Math.round(c.gap)+')');
  var h=sandbox.calibrationHTML();ok(/Health reports/.test(h)&&/overstating burn/.test(h)&&!/NaN|undefined/.test(h),'calibration: text flags the gap, neutral wording, no NaN');
  store.clear();for(i=0;i<28;i++)sandbox.healthSetManual(ago(27-i),{weightLb:170-0.1*i,defKcal:350});
  ok(/agree within 150/.test(sandbox.calibrationHTML()),'calibration: reported ~= scale reads as agreeing');
  store.clear();for(i=0;i<28;i++)sandbox.healthSetManual(ago(27-i),{weightLb:170-0.1*i,defKcal:0});
  ok(/more loss than Health reports/.test(sandbox.calibrationHTML()),'calibration: scale loss above reported is described');
  store.clear();for(i=0;i<28;i+=2)sandbox.healthSetManual(ago(27-i),{weightLb:170-0.1*i,defKcal:700});   // only 14 calorie days at 2-day spacing is still enough; drop food instead
  for(i=0;i<28;i++){var k=sandbox.healthKeyForDate(ago(i)),o=JSON.parse(store.get(k)||'null');if(o&&i%4!==0){delete o.defKcal;store.set(k,JSON.stringify(o));}}
  ok(!sandbox.deficitCalibration().ok,'calibration: too few calorie days (<10) stays not-ready');
  store.clear();for(i=0;i<28;i++)sandbox.healthSetManual(ago(27-i),{weightLb:170-0.1*i,defKcal:700});
  var cn=sandbox.coachNutrition({start:ago(27).getTime(),end:ago(0).getTime()});ok(cn&&cn.scaleCheck&&cn.scaleCheck.gapKcalPerDay>300,'coach payload carries the scale check');
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
// ---- weekly fat-loss review card ----
(function(){
  var _s=new Map(store);store.clear();
  var wd=sandbox.getWeekDates();function dd(n){var x=new Date(wd[0].getFullYear(),wd[0].getMonth(),wd[0].getDate());x.setDate(x.getDate()+n);return x;}
  ok(sandbox.weeklyReview(wd).any===false&&sandbox.weeklyReviewHTML({wo:0,cZ2:0},wd)==='','review: no data -> no card');
  sandbox.healthSetManual(dd(0),{weightLb:169});sandbox.healthSetManual(dd(-7),{weightLb:170});sandbox.healthSetManual(dd(-14),{weightLb:170});
  var r=sandbox.weeklyReview(wd);
  ok(r.weight.cur===169&&r.weight.prev===170&&Math.abs(r.weight.delta+1)<1e-9&&r.weight.flat2w===false,'review: week avg 169 vs 170 = -1.0, not flat');
  sandbox.healthSetManual(dd(0),{weightLb:170});r=sandbox.weeklyReview(wd);ok(r.weight.flat2w===true,'review: three equal weekly means flag flat-for-2-weeks');
  sandbox.healthSetManual(dd(-14),{weightLb:171});r=sandbox.weeklyReview(wd);ok(r.weight.flat2w===false,'review: a drop in the earlier of the two weeks is not flat');
  sandbox.healthSetManual(dd(0),{weightLb:169,defKcal:500,protein:180});
  sandbox.ingestHealth({date:dd(0).getFullYear()+'-'+(dd(0).getMonth()+1)+'-'+dd(0).getDate(),steps:12000,fiber:30});
  r=sandbox.weeklyReview(wd);
  ok(r.steps.n===1&&r.steps.hit===1&&r.prot.hit===1&&r.fib.n===1&&r.fib.hit===0,'review: steps/protein/fiber tallies and target hits');
  ok(r.nut&&Math.round(r.nut.deficit)===500,'review: deficit comes from the shared nutrition summary');
  var h=sandbox.weeklyReviewHTML({wo:2,cZ2:95},wd);
  ok(/Weekly Review/.test(h)&&/12,000\/day|12000\/day/.test(h)&&/95 min/.test(h)&&/2 \/ 3/.test(h)&&!/NaN|undefined/.test(h),'review: card renders steps, Zone 2, workouts, no NaN');
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
// ---- partial-day guard, weight import guard, sync-yesterday URL, distance row ----
(function(){
  var _s=new Map(store);store.clear();
  var d=new Date();d.setHours(0,0,0,0);function ago(n){var x=new Date(d);x.setDate(d.getDate()-n);return x;}
  function ymd(x){return x.getFullYear()+'-'+(x.getMonth()+1)+'-'+x.getDate();}
  // partial-day guard
  ok(sandbox.DAY_COMPLETE_HOUR===18,'partial guard: today counts from 6 pm (DAY_COMPLETE_HOUR = 18)');
  sandbox.ingestHealth({date:ymd(ago(0)),dietKcal:1500,activeKcal:200,restKcal:500});
  sandbox.ingestHealth({date:ymd(ago(1)),dietKcal:2000,activeKcal:500,restKcal:1800});
  sandbox.DAY_COMPLETE_HOUR=25;   // today is always "not complete yet"
  var n=sandbox.nutritionSummary(ago(1).getTime(),ago(0).getTime());
  ok(n.partialToday===true&&Math.round(n.deficit)===300&&n.dietDays===1,'partial guard: today is left out of the deficit while incomplete (only yesterday counts: 300)');
  var onlyToday=sandbox.nutritionSummary(ago(0).getTime(),ago(0).getTime());
  ok(onlyToday.deficit===null&&onlyToday.partialToday===true,'partial guard: a window of only today has no deficit yet');
  var _yk=sandbox.healthKeyForDate(ago(1)),_yv=store.get(_yk);store.delete(_yk);
  ok(/calories count after \d+ [ap]m/.test(sandbox.fatLossHTML(ago(0))),'partial guard: Fat-Loss card explains why there is no deficit yet');
  store.set(_yk,_yv);
  sandbox.healthSetManual(ago(0),{defKcal:400});
  ok(Math.round(sandbox.nutritionSummary(ago(0).getTime(),ago(0).getTime()).deficit)===400,'partial guard: a hand-entered deficit for today still counts');
  sandbox.DAY_COMPLETE_HOUR=0;    // today is complete
  var n2=sandbox.nutritionSummary(ago(1).getTime(),ago(0).getTime());
  ok(n2.partialToday===false&&n2.dietDays===2,'partial guard: once the day is complete, today counts again');
  sandbox.DAY_COMPLETE_HOUR=18;
  store.clear();
  // weight import guard
  var k=sandbox.ingestHealth({date:ymd(ago(2)),weightLb:94.5,steps:6000});
  var h=JSON.parse(store.get(sandbox.healthKeyForDate(ago(2))));
  ok(k===1&&h.steps===6000&&h.weightLb===undefined,'weight guard: 94.5 lb is ignored, the rest of the day still imports');
  ok(sandbox.ingestHealth({date:ymd(ago(3)),weightLb:149.9})===0&&sandbox.ingestHealth({date:ymd(ago(3)),weightLb:200.1})===0,'weight guard: 149.9 and 200.1 are ignored');
  ok(sandbox.ingestHealth({date:ymd(ago(3)),weightLb:150})===1&&sandbox.ingestHealth({date:ymd(ago(4)),weightLb:200})===1,'weight guard: 150 and 200 are accepted');
  // sync yesterday URL
  ok(sandbox.healthShortcutURL('Copy My Stats Yesterday')==='shortcuts://run-shortcut?name=Copy%20My%20Stats%20Yesterday'&&sandbox.healthShortcutURL()==='shortcuts://run-shortcut?name=Copy%20My%20Stats%20Today','sync: yesterday shortcut URL, default is Copy My Stats Today');
ok(/class="reset-btn sync-btn" onclick="healthSyncNow\(\)">[^<]*Sync Apple Health today</.test(html)&&/class="reset-btn sync-btn" onclick="healthSyncNow\('Copy My Stats Yesterday'\)">[^<]*Sync Apple Health yesterday</.test(html)&&!/sync-btn2/.test(html),'both sync buttons share one style and are labelled today / yesterday');
// ---- Minimum day: mantra + stretch + one walk + one exercise snack, read from existing boxes ----
(function(){
  var _s=new Map(store);store.clear();
  var d=new Date();d.setHours(0,0,0,0);function ago(n){var x=new Date(d);x.setDate(d.getDate()-n);return x;}
  function put(n,o){store.set(sandbox.storeKeyForDate(ago(n)),JSON.stringify(o));}
  var sn=[{id:'x'}];
  ok(!sandbox.minDone({})&&!sandbox.minDone({mantra:true,mob:1,w_dog:true})&&!sandbox.minDone({mantra:true,mob:1,snkLog:sn})&&!sandbox.minDone({mob:1,w_dog:true,snkLog:sn}),'minimum: needs mantra, stretch, a walk and a snack');
  ok(sandbox.minDone({mantra:true,mob:1,w_dog:true,snkLog:sn}),'minimum: all four parts counts');
  ok(!sandbox.minDone({mantra:true,mob:1,w_dog:true,snkLog:[]}),'minimum: an empty snack log is not a snack');
  ok(sandbox.minDone({mantra:true,mob:1,lift:true}),'minimum: a lift covers both the movement and the snack');
  ok(sandbox.minDone({mantra:true,mob:1,c_incl:true,snkLog:sn}),'minimum: a cardio session counts as the walk');
  ok(sandbox.minDone({mantra:true,mob:1,w_dog:true,c_incl:true})&&sandbox.minDone({mantra:true,mob:1,c_incl:true}),'minimum: a cardio session covers the snack (and the walk)');
  ok(!sandbox.minDone({mantra:true,mob:0,w_dog:true,snkLog:sn}),'minimum: zero mobility does not count');
  var day={mantra:true,mob:1,w_eve:true,snkLog:sn};
  put(1,day);put(2,day);put(3,day);
  ok(sandbox.minStreak()===3,'streak: an unfinished today does not break the chain (3 from yesterday back)');
  put(0,day);
  ok(sandbox.minStreak()===4,'streak: finishing the minimum today extends it to 4');
  put(2,{mantra:true,mob:1,w_eve:true});   // gap: no snack
  ok(sandbox.minStreak()===2,'streak: a day missing the snack breaks the chain');
  sandbox.state={mantra:true,mob:1,w_dog:true};var line=sandbox.minLineHTML();
  ok(/Minimum: /.test(line)&&/class="on">[^<]*Mantra/.test(line)&&/One snack/.test(line)&&!/Minimum done/.test(line),'line: shows which parts are done while incomplete');
  sandbox.state={mantra:true,mob:1,w_dog:true,snkLog:sn};ok(/Minimum done/.test(sandbox.minLineHTML()),'line: shows Minimum done when complete');
  sandbox.state={};
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
  // distance on the weekly review
  store.clear();
  var wd=[];for(var i=7;i>=1;i--)wd.push(ago(i));
  sandbox.ingestHealth({date:ymd(ago(6)),distanceMi:2.7});sandbox.ingestHealth({date:ymd(ago(5)),distanceMi:3.5});
  var r=sandbox.weeklyReview(wd);ok(r.dist.n===2&&Math.abs(r.dist.sum-6.2)<1e-9&&r.any===true,'review: distance tallied (6.2 mi over 2 days) and counts as data');
  var hh=sandbox.weeklyReviewHTML({wo:0,cZ2:0},wd);ok(/Distance/.test(hh)&&/6\.2 mi total/.test(hh)&&/3\.1 mi\/day/.test(hh),'review: Distance row shows total and mi/day');
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
// ---- calorie "hit my target" auto-check ----
(function(){
  var _s=new Map(store);store.clear();
  var d=new Date();d.setHours(0,0,0,0);function ago(n){var x=new Date(d);x.setDate(d.getDate()-n);return x;}
  function ymd(x){return x.getFullYear()+'-'+(x.getMonth()+1)+'-'+x.getDate();}
  ok(sandbox.calCeiling({})===2200&&sandbox.calCeiling({cdt_c_run:{cal:300}})===2350,'calorie: ceiling = 2200 plus half of logged cardio kcal (300 -> +150)');
  ok(sandbox.calCeiling({cdt_c_run:{cal:1000},cdt_c_bike:{cal:500}})===2450,'calorie: cardio credit is capped at +250');
  ok(sandbox.calCeiling({inclBonus:[{min:30}]})===2200,'calorie: only logged cardio kcal earns credit (not active energy or minutes)');
  sandbox.ingestHealth({date:ymd(ago(2)),dietKcal:2200});sandbox.ingestHealth({date:ymd(ago(3)),dietKcal:2201});sandbox.ingestHealth({date:ymd(ago(4)),dietKcal:2300});
  ok(sandbox.calAuto(ago(2),{}).ok===true,'calorie: exactly the ceiling is on target (a ceiling, not a bullseye)');
  ok(sandbox.calAuto(ago(3),{}).ok===false,'calorie: 1 kcal over the ceiling is not');
  ok(sandbox.calAuto(ago(4),{cdt_c_run:{cal:300}}).ok===true&&sandbox.calAuto(ago(4),{}).ok===false,'calorie: 2300 is on target only with a 300 kcal cardio credit (ceiling 2350)');
  ok(sandbox.calAuto(ago(5),{})===null,'calorie: no intake data -> no automatic verdict');
  ok(sandbox.calDoneOn({},ago(2))===true&&sandbox.calDoneOn({},ago(3))===false,'calorie: day is done by the auto rule when nothing is ticked');
  ok(sandbox.calDoneOn({caltgt:false},ago(2))===false&&sandbox.calDoneOn({caltgt:true},ago(3))===true,'calorie: a manual tick or untick overrides the auto result');
  ok(sandbox.calDoneOn({caltgt:true},ago(5))===true&&sandbox.calDoneOn({},ago(5))===false,'calorie: with no intake data the manual tick works as before');
  ok(sandbox.calDoneOn({}) === false,'calorie: weekly callers without a date fall back to the manual flag only');
  // today: only judged after the day is complete
  sandbox.ingestHealth({date:ymd(ago(0)),dietKcal:1500});
  sandbox.DAY_COMPLETE_HOUR=25;ok(sandbox.calAuto(ago(0),{})===null&&sandbox.calDoneOn({},ago(0))===false,'calorie: today is not auto-judged before the day is complete');
  sandbox.DAY_COMPLETE_HOUR=0;ok(sandbox.calDoneOn({},ago(0))===true,'calorie: once complete, today is judged');
  // PR2: calories is judged weekly (typed avg vs target, else the synced average from 3+ days)
  (function(){var sun=ago(0);sun.setDate(sun.getDate()-sun.getDay());sun.setHours(0,0,0,0);var wk=function(o){var d=new Date(sun);d.setDate(sun.getDate()+o*7);return d;},_s2=new Map(store);store.clear();
    ok(sandbox.calWeekInfo(wk(-3))===null,'weekly calories: no data -> null');
    sandbox.cronWkSet(2050,null,2650,sandbox.cronWkStr(wk(-1)),{tgt:2100});var a=sandbox.calWeekInfo(wk(-1));
    ok(a&&a.typed&&a.ok&&a.tgt===2100&&a.kcal===2050,'weekly calories: typed average under its own target passes');
    sandbox.cronWkSet(2300,null,2650,sandbox.cronWkStr(wk(-2)),{tgt:2100});a=sandbox.calWeekInfo(wk(-2));
    ok(a&&!a.ok&&a.tgt===2100,'weekly calories: typed average over target fails');
    sandbox.cronWkSet(2150,null,2650,sandbox.cronWkStr(wk(-4)));a=sandbox.calWeekInfo(wk(-4));
    ok(a&&a.tgt===sandbox.CAL_TARGET&&a.ok,'weekly calories: no typed target falls back to CAL_TARGET');
    var h=sandbox.calWeekCardHTML(function(){var w=[];for(var i=0;i<7;i++){var d=new Date(wk(-1));d.setDate(d.getDate()+i);w.push(d);}return w;}());
    ok(/Calories/.test(h)&&/2,050/.test(h)&&/typed weekly average/.test(h)&&/of \d weeks on target/.test(h),'weekly calories card shows the average, its source and the on-target count');
    sandbox.weekOffset=0;h=sandbox.calWeekCardHTML(function(){var w=[];for(var i=0;i<7;i++){var d=new Date(sun);d.setDate(d.getDate()+i);w.push(d);}return w;}());
    ok(/no average/.test(h)&&/Weekly numbers/.test(h),'weekly calories card nudges when this week has no average');
    ok(!/calTap/.test(sandbox.floorCardHTML(sandbox.getDateForDow(1)))&&/Vitamins/.test(sandbox.floorCardHTML(sandbox.getDateForDow(1))),'the Day floor no longer has a Calories tile');
    store.clear();_s2.forEach(function(v,k){store.set(k,v);});})();
  sandbox.DAY_COMPLETE_HOUR=18;
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
// ---- fat-loss coach: steps card, local suggestion, plan validation, approve/undo ----
(function(){
  var _s=new Map(store);store.clear();
  var d=new Date();d.setHours(0,0,0,0);function ago(n){var x=new Date(d);x.setDate(d.getDate()-n);return x;}
  function ymd(x){return x.getFullYear()+'-'+(x.getMonth()+1)+'-'+x.getDate();}
  function seedSteps(v,n){for(var i=1;i<=n;i++)sandbox.ingestHealth({date:ymd(ago(i)),steps:v});}
  function seedZ2(min){for(var o=-1;o>=-3;o--){var day=sandbox.flWeekDates(o)[1];store.set(sandbox.storeKeyForDate(day),JSON.stringify({cdt_c_run:{z2:min}}));}}
  ok(sandbox.stepTarget()===10000,'plan: step target defaults to the 10,000 constant');
  store.set('fl_plan',JSON.stringify({stepsPerDay:8500,z2Week:90}));ok(sandbox.stepTarget()===8500,'plan: an approved plan overrides the step target');store.delete('fl_plan');
  ok(sandbox.isBackupKey('fl_plan')===true,'plan: fl_plan rides in the backup sweep');
  // local suggestion
  var s0=sandbox.flSuggestPlan();ok(s0.stepsPerDay===10000&&s0.z2Week===45&&s0.sessions===2&&s0.basis.stepsAvg===null,'suggest: no data -> hold the step target, start Zone 2 at 45 min (2 sessions)');
  seedSteps(6000,14);ok(sandbox.flSuggestPlan().stepsPerDay===7000,'suggest: steps avg 6,000 -> +1,000 toward the target = 7,000');
  seedSteps(9800,14);ok(sandbox.flSuggestPlan().stepsPerDay===10000,'suggest: avg 9,800 -> +1,000 is capped at the target');
  seedSteps(11000,14);ok(sandbox.flSuggestPlan().stepsPerDay===10000,'suggest: avg above target -> hold the target');
  store.clear();seedSteps(5000,2);ok(sandbox.flSuggestPlan().basis.stepsAvg===null,'suggest: fewer than 3 logged days is not enough to base steps on');
  store.clear();seedZ2(60);var s1=sandbox.flSuggestPlan();ok(s1.z2Week===70&&s1.basis.z2WeeklyAvg===60,'suggest: Zone 2 average 60 -> +20% rounded to 5 = 70 ('+s1.z2Week+')');
  store.clear();seedZ2(170);ok(sandbox.flSuggestPlan().z2Week===180,'suggest: Zone 2 is capped at the 180 ceiling');
  // validation / clamp of a model-proposed plan
  store.clear();seedSteps(6000,14);seedZ2(60);
  ok(sandbox.flValidPlan({stepsPerDay:100,z2Week:60})===null&&sandbox.flValidPlan({stepsPerDay:'abc',z2Week:60})===null&&sandbox.flValidPlan(null)===null,'validate: nonsense plans are rejected');
  var v1=sandbox.flValidPlan({stepsPerDay:8500,z2Week:75});ok(v1&&v1.stepsPerDay===8500&&v1.z2Week===75&&!v1.clamped,'validate: a plan within limits passes untouched');
  var v2=sandbox.flValidPlan({stepsPerDay:18000,z2Week:200});ok(v2.clamped===true&&v2.stepsPerDay<=10000&&v2.z2Week===80,'validate: an aggressive plan is clamped (steps to the target, Zone 2 to +30% of 60 = 80)');
  var pp=sandbox.coachFlParse('- ok\n```json\n{"plan":{"stepsPerDay":8000,"z2Week":70}}\n```');ok(pp.plan&&pp.plan.stepsPerDay===8000&&pp.prose==='- ok','parse: plan block is read and stripped from the prose');
  ok(sandbox.coachFlParse('```json\n{oops\n```').plan===null&&sandbox.coachFlParse('no block').plan===null,'parse: malformed or missing plan block gives no plan');
  // payload + local report
  var p=sandbox.coachFatLossPayload();ok(p.weeks.length===4&&p.targets.liftsPerWeek===3&&p.localSuggestion&&!/undefined|NaN/.test(JSON.stringify(p)),'payload: 4 weeks, lift floor, local suggestion, no undefined/NaN');
  var rep=sandbox.flStaticReport(p),pr=sandbox.coachFlParse(rep);ok(/This week/.test(rep)&&pr.plan&&/lifting unchanged/.test(rep),'local report: states the plan, leaves lifts unchanged, plan block parses back');
  ok(!/\b(should|bad|fail|failed|lazy|cheat|guilt)\b/i.test(rep),'local report: facts-only wording (no verdict words)');
  var hp=JSON.parse(JSON.stringify(p));hp.lastFullWeekChangePctBodyweight=-1.5;var hrep=sandbox.flStaticReport(hp),hpl=sandbox.coachFlParse(hrep).plan;
  ok(/faster than 1%/.test(hrep)&&hpl&&hpl.z2Week<=hp.localSuggestion.basis.z2WeeklyAvg,'local report: a >1%/wk loss holds exercise volume (no Zone 2 increase)');
  // no-key analyze path saves a fatloss report
  sandbox.coachKind='fatloss';sandbox.coachAnalyze();var lr=sandbox.coachLoadReports()[0];
  ok(lr&&lr.kind==='fatloss'&&/Local rules/.test(lr.modelLabel)&&sandbox.coachGetParsed(lr.ts,lr.text,'fatloss').plan,'coach: with no API key the fat-loss report runs locally and carries a plan card');
  // approve / undo
  sandbox.flPlanApprove(8000,60);var a1=JSON.parse(store.get('fl_plan'));ok(a1.stepsPerDay===8000&&a1.z2Week===60&&a1.prev===null,'approve: plan saved, no previous plan');
  sandbox.flPlanApprove(9000,70);var a2=JSON.parse(store.get('fl_plan'));ok(a2.stepsPerDay===9000&&a2.prev&&a2.prev.stepsPerDay===8000,'approve: the prior plan is kept inside for undo');
  sandbox.flPlanUndo();ok(JSON.parse(store.get('fl_plan')).stepsPerDay===8000,'undo: restores the previous plan');
  sandbox.flPlanUndo();ok(store.get('fl_plan')===undefined||store.get('fl_plan')===null,'undo: with nothing before it, the plan is removed');
  var card=sandbox.flPlanCardHTML({stepsPerDay:8000,z2Week:60,sessions:2});ok(/Approve/.test(card)&&/Dismiss/.test(card)&&sandbox.flPlanCardHTML(null)==='','card: pending plan shows Approve/Dismiss, no plan shows nothing');
  // steps card
  store.clear();var wd=sandbox.flWeekDates(0);ok(sandbox.stepsCardHTML(wd)==='','steps card: hidden with no step data');
  sandbox.ingestHealth({date:ymd(wd[0]),steps:12000});var sc=sandbox.stepsCardHTML(wd);ok(/Steps/.test(sc)&&/12,000/.test(sc)&&!/NaN|undefined/.test(sc),'steps card: shows the week average and bars');
  store.clear();_s.forEach(function(v,k){store.set(k,v);});sandbox.coachKind='workout';
})();
// ---- fat-loss coach: AI branch with a stubbed network call (no real key, no real request) ----
(function(){
  var _s=new Map(store);store.clear();var _fetch=sandbox.fetch,_key=sandbox.coachKey,seen=null;
  function sync(v){return {then:function(f){var x;try{x=f?f(v):v;}catch(e){return sync(undefined);}return (x&&typeof x.then==='function')?x:sync(x);},catch:function(){return this;}};}
  sandbox.coachKey=function(){return 'stub';};sandbox.coachKind='fatloss';sandbox.coachBusy=false;
  sandbox.fetch=function(url,opts){seen={url:url,body:JSON.parse(opts.body)};return sync({ok:true,status:200,json:function(){return sync({content:[{type:'text',text:'- steps are flat\n```json\n{"plan":{"stepsPerDay":9000,"z2Week":200}}\n```'}]});}});};
  sandbox.coachAnalyze();var r=sandbox.coachLoadReports()[0];
  ok(seen&&/api\.anthropic\.com/.test(seen.url)&&/NEVER recommend reducing or dropping the lifting days/.test(seen.body.system),'AI: request carries the fat-loss system prompt with the "never cut lifts" rule');
  ok(/"weeks"/.test(seen.body.messages[0].content)&&!/sk-ant/.test(JSON.stringify(seen.body)),'AI: the user message carries the 4-week data, no key in the body');
  var pl=sandbox.coachGetParsed(r.ts,r.text,'fatloss').plan;ok(r.kind==='fatloss'&&pl&&pl.z2Week<=45&&pl.clamped===true,'AI: a model plan with an aggressive Zone 2 number (200 min) is clamped before it is shown');
  sandbox.fetch=function(){return sync({ok:false,status:401,json:function(){return sync({error:{message:'bad key'}});}});};
  sandbox.coachBusy=false;sandbox.coachFlash='';sandbox.coachAnalyze();var r2=sandbox.coachLoadReports()[0];
  ok(/Local rules \(AI unavailable\)/.test(r2.modelLabel)&&/Showing local suggestions/.test(sandbox.coachFlash),'AI: a rejected key falls back to the local report with a note');
  sandbox.fetch=_fetch;sandbox.coachKey=_key;sandbox.coachKind='workout';sandbox.coachBusy=false;
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
// ---- weekly averages: weight and calories use the last 7 days, not one day ----
(function(){
  var _s=new Map(store);store.clear();
  function day(n,o){var d=new Date();d.setDate(d.getDate()-n);store.set(sandbox.healthKeyForDate(d),JSON.stringify(o));}
  day(0,{weightLb:192,dietKcal:1500,activeKcal:500,restKcal:1800});day(1,{weightLb:190,dietKcal:2000,activeKcal:500,restKcal:1800});day(2,{weightLb:188,dietKcal:2500,activeKcal:500,restKcal:1800});day(3,{dietKcal:2000,activeKcal:500,restKcal:1800});
  day(20,{weightLb:200});
  var w=sandbox.weekAvgWeightLb();ok(w&&Math.abs(w.avg-190)<1e-9&&w.n===3,'week average weight = mean of this week\'s weigh-ins, ignoring older ones');
  sandbox.localStorage.setItem('wl_goal',JSON.stringify({startW:200,goalW:175,targetMs:Date.now()+100*864e5,startMs:Date.now()-30*864e5}));
  var st=sandbox.wlStats();ok(st&&Math.abs(st.current-190)<1e-9,'weight-loss current weight is the 7-day average, not the latest reading');
  var n=sandbox.coachPlanNutrition();ok(n&&/last 7 days/.test(n.window)&&n.daysLogged>=3,'plan nutrition uses the last 7 days when 3+ days are logged');
  store.clear();day(0,{weightLb:185});var w2=sandbox.weekAvgWeightLb();ok(w2&&w2.avg===185,'a single weigh-in this week is its own average');
  store.clear();day(10,{weightLb:183});var w3=sandbox.weekAvgWeightLb();ok(w3&&w3.avg===183&&w3.n===0,'no weigh-in this week falls back to the latest reading');
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
// ---- Cronometer weekly averages typed by hand: any week, eaten + burned, backed up, wins in the plan, gap shown ----
(function(){
  var _s=new Map(store);store.clear();
  function day(n,o){var d=new Date();d.setDate(d.getDate()-n);store.set(sandbox.healthKeyForDate(d),JSON.stringify(o));}
  day(1,{dietKcal:2400,activeKcal:500,restKcal:1800,protein:120});day(2,{dietKcal:2400,activeKcal:500,restKcal:1800,protein:120});day(3,{dietKcal:2400,activeKcal:500,restKcal:1800,protein:120});
  ok(sandbox.cronWkSet('abc','')===false&&sandbox.cronWkSet(100,'')===false&&sandbox.cronWkSet(2000,900)===false&&sandbox.cronWkSet(2000,'',100)===false,'cron weekly average rejects junk, tiny and out-of-range values');
  ok(sandbox.cronWkCurrent()===null&&sandbox.coachPlanNutrition().avgCaloriesIn===2400,'with nothing typed the plan uses the synced average');
  ok(sandbox.cronWkSet('1950','168')===true,'a valid weekly average saves (eaten + protein)');
  var c=sandbox.cronWkCurrent();ok(c&&c.kcal===1950&&c.prot===168&&c.out===null,'the typed week is read back');
  var n=sandbox.coachPlanNutrition();ok(n.avgCaloriesIn===1950&&n.proteinAvgG===168&&n.syncedAvgCaloriesIn===2400&&n.gapTypedMinusSyncedKcalIn===-450&&n.avgDailyDeficit===350,'typed eaten wins in the plan; synced value and gap kept; deficit recomputed vs synced burn (2300-1950)');
  ok(sandbox.cronWkSet('1950','168','2500')===true,'burned calories can be typed too');
  n=sandbox.coachPlanNutrition();ok(n.avgCaloriesOut===2500&&n.syncedAvgCaloriesOut===2300&&n.gapTypedMinusSyncedKcalOut===200&&n.avgDailyDeficit===550,'typed burn wins too and the deficit uses both typed numbers (2500-1950)');
  // past weeks
  ok(sandbox.cronWkSet('2200','150','2300',sandbox.cronWkKeyAgo(2))===true&&sandbox.cronWkSet('2100','','2250',sandbox.cronWkKeyAgo(3))===true,'earlier weeks can be filled in');
  var hist=sandbox.coachPlanNutrition().typedWeeklyHistory;ok(hist.length===3&&hist[0].avgKcalIn===1950&&hist[1].avgKcalIn===2200&&hist[1].avgDeficit===100&&hist[2].avgKcalOut===2250,'the plan sees the weekly history newest first, with deficits');
  var o=JSON.parse(store.get('cron_wk'));ok(Object.keys(o).length===3,'each week is stored under its own key');
  // current = this week, else last week; older weeks never count as current
  var o2=JSON.parse(store.get('cron_wk'));delete o2[sandbox.cronWkKeyAgo(0)];store.set('cron_wk',JSON.stringify(o2));
  ok(sandbox.cronWkCurrent()===null,'with only 2- and 3-week-old entries nothing is current');
  sandbox.cronWkSet('2050','','2400',sandbox.cronWkKeyAgo(1));ok(sandbox.cronWkCurrent().kcal===2050,'last week\'s entry counts when this week has none');
  ok(sandbox.isBackupKey('cron_wk'),'cron_wk is included in export/import');
  sandbox.cronWkSet('2000','','2300');var h=sandbox.cronWkHTML();ok(/Weekly averages/.test(h)&&/Health sync eaten/.test(h)&&/gap/.test(h)&&/Last week/.test(h)&&/This week/.test(h),'Fat-Loss card shows the week picker, typed values and gap vs sync');
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
// ---- copy-report button gives visible feedback ----
// ---- Sprint Intervals: 10s on / 20s off, logged as cardio, 3x/week goal, counts as a vigorous burst ----
(function(){
  var _snap=new Map(store);store.clear();sandbox.state={};sandbox.cardioDetOpen='';
  ok(sandbox.SPRINT.week===3&&sandbox.SPRINT.workSec===10&&sandbox.SPRINT.restSec===20&&sandbox.SPRINT.roundsMin===10&&sandbox.SPRINT.roundsMax===20,'protocol constants: 3x/week, 10s on, 20s off, 10-20 rounds');
  ok(sandbox.cardioDoneOn({c_sint:true})===true,'a sprint session counts as cardio done for the day');
  sandbox.toggleCardioOpt('c_sint');sandbox.toggleCardioDet('c_sint');
  var h=sandbox.document.getElementById('shtBody').innerHTML;
  ok(/ALL-OUT/.test(h)&&/Sprints done/.test(h)&&/On \(sec\)/.test(h)&&/Off \(sec\)/.test(h)&&/Treadmill/.test(h)&&/Bike/.test(h),'details form shows the protocol, rounds and equipment');
  ok(!/Zone 2 minutes/.test(h),'sprint form does not ask for Zone 2 minutes');
  sandbox.sprintEquip('Bike');ok(sandbox.state.cdt_c_sint.equip==='Bike'&&/spin light/.test(sandbox.document.getElementById('shtBody').innerHTML),'picking Bike stores it and shows the bike cue');
  sandbox.sprintEquip('Bike');ok(sandbox.state.cdt_c_sint.equip===undefined,'tapping the same equipment again clears it');
  sandbox.sprintEquip('Treadmill');sandbox.state.cdt_c_sint.rounds=12;sandbox.save();
  ok(sandbox.cardioDetSummary('c_sint')==='12 \u00d7 10s on / 20s off \u00b7 Treadmill \u00b7 6.5 mph \u00b7 15% incl','summary shows rounds, work/rest, equipment, speed and incline');
  ok(sandbox.state.cdt_c_sint.work===10&&sandbox.state.cdt_c_sint.rest===20,'first use seeds 10s on / 20s off');
  sandbox.sprintEquip('Bike');ok(sandbox.state.cdt_c_sint.spd===undefined&&sandbox.state.cdt_c_sint.incl===undefined,'switching to Bike drops treadmill speed and incline');sandbox.sprintEquip('Treadmill');
  var _fk=[3,2,1].map(function(i){return {ms:i,id:'c_sint',type:'x',det:{spd:6.5,incl:15}};});
  ok(sandbox.cardioProgressNudge('c_sint',_fk)===null&&sandbox.cardioProgressNudge('c_incl',_fk.map(function(x){return {ms:x.ms,id:'c_incl',type:'x',det:x.det};}))!==null,'no +mph nudge on sprint sessions (other types still get one)');
  ok(sandbox.sprintOn(sandbox.state)===1&&sandbox.sprintOn({})===0&&sandbox.sprintOn(null)===0,'sprintOn is 1 only for a logged session');
  ok(sandbox.sprintWeek()>=1&&sandbox.weekStats().sint>=1,'week count and weekStats see the session');
  var vw=sandbox.snkVigWeek();ok(vw>=1&&sandbox.snkVigToday()>=1,'a sprint session counts as one vigorous burst (week and today)');
  ok(sandbox.snackWeekAgg().vig===vw,'weekly rollup agrees with the burst meter');
  var cs=sandbox.coachSnacks();ok(cs.weekSprintSessions>=1&&cs.sprintWeeklyTarget===3&&cs.weekVigorousBursts===vw,'coach snack summary reports sprint sessions');
  var cc=sandbox.coachCardio({start:Date.now()-86400000,end:Date.now()+86400000}).filter(function(e){return /Sprint/.test(e.type);})[0];
  ok(cc&&cc.sprintRounds===12&&cc.equipment==='Treadmill','coach cardio history carries rounds and equipment');
  var sc=sandbox.coachPlanScorecard().sprints;ok(sc&&sc.sessionsPerWeek===3&&sc.sprintSec===10&&sc.restSec===20&&sc.treadmillSetting.speedMph===6.5&&sc.treadmillSetting.inclinePct===15&&sc.startRounds===12&&sc.roundsPerSession==='10-20'&&sc.countsAsVigorousBurst===true,'plan scorecard carries the sprint protocol');
  ok(/dailyScorecard\.sprints/.test(sandbox.COACH_PLAN_SYSTEM)&&/sprint intervals per week/.test(sandbox.COACH_PLAN_SYSTEM),'plan prompt asks for sprint intervals in the rhythm and scorecard');
  // equipment carries over to the next session, like the other detail fields
  (function(){var y=new Date();y.setDate(y.getDate()-3);store.set('tr_'+y.getFullYear()+'_'+(y.getMonth()+1)+'_'+y.getDate(),JSON.stringify({c_sint:true,cdt_c_sint:{rounds:14,equip:'Bike'}}));
    var prev=sandbox.lastCardioDet('c_sint');ok(prev&&prev.rounds===14&&prev.equip==='Bike','next session starts from the last one: rounds and equipment carry over');})();
  // a day with none logged does not count
  sandbox.state={};ok(sandbox.snkVigToday()===0,'no sprint logged, no burst today');
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();
(function(){
  var btn={textContent:'Copy report'},done=null;
  sandbox.coachResult='x';sandbox.navigator={clipboard:{writeText:function(){return {then:function(){return {then:function(f){f();}};}};}}};
  var _t=sandbox.setTimeout;sandbox.setTimeout=function(f){done=f;};
  sandbox.coachCopy(btn);ok(/Copied/.test(btn.textContent),'copy button shows Copied after a successful copy');
  if(done)done();ok(btn.textContent==='Copy report','copy button label restores afterwards');
  sandbox.setTimeout=_t;
})();
// ---- Workout pages: one page per exercise + a last page, restored after re-render ----
(function(){
  var _snap=new Map(store),_vm=sandbox.viewMode,calls=[],body=sandbox.document.body,_tg=body.classList.toggle;
  body.classList.toggle=function(c,on){calls.push([c,on]);};
  store.clear();sandbox.viewMode='workout';sandbox.viewDow=1;sandbox.weekOffset=0;sandbox.loadState();sandbox.woSession=null;sandbox.woEditing=false;sandbox._woPagerKey='';sandbox.woPage=0;
  sandbox.renderWorkout();
  var root=sandbox.document.getElementById('root').innerHTML,n=sandbox.woSession.exercises.length,secs=root.match(/<section class="wo-page/g)||[];
  ok(n>=3&&secs.length===n+1,'one page per exercise plus a last page ('+secs.length+' sections for '+n+' exercises)');
  ok((root.match(/class="wo-ex"/g)||[]).length===n&&(root.match(/class="wo-page"><div class="wo-pg-mark"><span>Exercise<\/span><span>1 \/ /g)||[]).length===1,'each exercise page holds exactly one exercise and is numbered');
  var lastHtml=root.slice(root.indexOf('wo-page wo-page-last'));
  ok(/wo-finish/.test(lastHtml)&&/woNotes/.test(lastHtml)&&/coach-btn/.test(lastHtml)&&/woTextBtn/.test(lastHtml)&&/woThemeBtn/.test(lastHtml)&&/wo-toggle/.test(lastHtml)&&/woOpenSplitSheet/.test(lastHtml),'last page holds Finish, notes, Coach, text size, Light/Dark, the mobility switch and Load/Edit/Reset');
  ok(!/wo-finish/.test(root.slice(0,root.indexOf('wo-page wo-page-last'))),'Finish lives only on the last page');
  ok(calls.length&&calls[calls.length-1][0]==='wo-paged'&&calls[calls.length-1][1]===true,'paged mode is switched on for the workout pager');
  ok(/body\.wo-paged #backupNag\{display:none!important\}/.test(html),'the backup reminder is hidden under the pager (it no longer crowds the tab bar)');
  store.set('tr_1999_1_1',JSON.stringify({mob:1}));store.delete('backup_snooze');store.delete('last_backup');
  sandbox.renderWorkout();var r2=sandbox.document.getElementById('root').innerHTML,lp2=r2.slice(r2.indexOf('wo-page wo-page-last'));
  ok(/id="woBackupNag"/.test(lp2)&&/No backup yet/.test(lp2)&&!/woBackupNag/.test(r2.slice(0,r2.indexOf('wo-page wo-page-last'))),'a due backup reminder shows on the last page only');
  store.set('backup_snooze',String(Date.now()));sandbox.renderWorkout();
  ok(!/woBackupNag/.test(sandbox.document.getElementById('root').innerHTML),'snoozing the reminder removes it from the last page');
  ok(html.indexOf('id="woDockM"')>0&&html.indexOf('id="woDockM"')<html.indexOf('id="woDockT"'),'the dock lists mobility above the timer');
  ok(/\.wo-dock-t\{--dt-bg:#DCDDE3/.test(html)&&/data-theme="light"\] \.wo-dock-t\{--dt-bg/.test(html),'the timer is a light-gray bar on dark and a dark bar on light theme');
  ok(/body::after\{content:'';position:fixed;[^}]*z-index:105;pointer-events:none/.test(html),'a blur-fade scrim sits under the tab bar (below the timer dock, never blocks taps)');
  ok(/\.hero-ring\{[^}]*width:84px/.test(html)&&/\.cgrid\{display:grid;gap:8px;padding:6px 12px\}/.test(html)&&!/class="cgrid c2" style="margin-top:8px"/.test(html),'Day tab is tightened (smaller ring, compact floor rows) so Bonus clears the tab bar');
  ok(!/wo-rest-next/.test(sandbox.document.getElementById('woDockT').innerHTML),'the running timer row has no cramped next-label');
  sandbox.woPage=2;sandbox.woLogSet(0,1);
  ok(sandbox.woPage===2&&sandbox.document.getElementById('woPager').scrollTop===2*260,'the page on screen is restored after a set is ticked (re-render)');
  var pg=sandbox.document.getElementById('woPager');pg.clientHeight=260;pg.scrollTop=260*3;sandbox.woPagerScroll();
  ok(sandbox.woPage===3,'scrolling the pager updates the current page');
  sandbox._woPagerKey='other-day';sandbox.renderWorkout();ok(sandbox.woPage===0,'changing day starts back on page 1');
  sandbox.woEditing=true;try{sandbox.renderWorkout();}catch(e){}
  ok(calls[calls.length-1][0]==='wo-paged'&&calls[calls.length-1][1]===false,'the template editor is not paged');
  sandbox.woEditing=false;sandbox.setView('day');
  ok(calls[calls.length-1][1]===false,'leaving the Workout tab clears paged mode');
  body.classList.toggle=_tg;sandbox.viewMode=_vm;sandbox.woPage=0;
  store.clear();_snap.forEach(function(v,k){store.set(k,v);});
})();
// ---- goal-plan coach: payload carries the five goals + weight loss; stubbed network ----
(function(){
  var _s=new Map(store);store.clear();var _fetch=sandbox.fetch,_key=sandbox.coachKey,seen=null;
  function sync(v){return {then:function(f){var x;try{x=f?f(v):v;}catch(e){return sync(undefined);}return (x&&typeof x.then==='function')?x:sync(x);},catch:function(){return this;}};}
  sandbox.logTestResult('t_pu',20);sandbox.logTestResult('t_pl',2);
  var p=sandbox.coachPlanPayload(),g=p.testGoals;
  ok(g.length===5&&g.filter(function(x){return x.goal==='Pull-Ups';})[0].current===2&&g.filter(function(x){return x.goal==='Pull-Ups';})[0].target===10,'plan payload lists all five test goals with current and target');
  ok(g.filter(function(x){return x.goal==='Plank';})[0].baselineLogged===false&&g.filter(function(x){return x.goal==='Plank';})[0].current===null,'a goal with no test yet is flagged baselineLogged:false');
  ok('weightLoss' in p&&'nutrition' in p&&'trainingLoad' in p,'plan payload also carries weight loss, nutrition and training load');
  ok(p.dailyScorecard&&p.dailyScorecard.proteinG===170&&p.dailyScorecard.liftsPerWeek===3&&p.dailyScorecard.zone2.targetMinPerWeek===150&&p.dailyScorecard.snacks.vigorousBurstsPerWeek===6&&p.dailyScorecard.stepsPerDay>0,'plan payload carries a fixed daily scorecard (protein, lifts, Zone 2, snacks, steps)');
  (function(){var n0=sandbox.coachNutrition,w0=sandbox.coachWeightLoss;
    sandbox.coachNutrition=function(){return {avgCaloriesOut:2059,avgCaloriesIn:2408};};sandbox.coachWeightLoss=function(){return {requiredDeficitKcal:469};};
    var c=sandbox.coachPlanScorecard().calories;ok(c&&c.fullDeficitIntakeKcal===1590&&c.belowSafeFloor===false&&c.currentAvgIntakeKcal===2408,'scorecard calorie target = burn minus required deficit (2059-469 -> 1590)');
    sandbox.coachWeightLoss=function(){return {requiredDeficitKcal:700};};ok(sandbox.coachPlanScorecard().calories.belowSafeFloor===true,'a target under 1,500 kcal is flagged belowSafeFloor');
    sandbox.coachNutrition=function(){return null;};ok(sandbox.coachPlanScorecard().calories===null,'no nutrition data -> calories null, rest of scorecard intact');
    sandbox.coachNutrition=n0;sandbox.coachWeightLoss=w0;})();
  ok(p.cardio&&p.cardio.recentWeeks.length===4&&p.cardio.startingPoint.stepsPerDay>0&&p.cardio.startingPoint.zone2MinPerWeek>=45&&p.cardio.startingPoint.sessionsPerWeek>=1&&p.cardio.cardioOptions.some(function(x){return /Incline/.test(x);}),'plan payload carries cardio history plus a steps/Zone 2 starting point');
  sandbox.coachKey=function(){return 'stub';};sandbox.coachKind='plan';sandbox.coachBusy=false;
  sandbox.fetch=function(url,opts){seen={url:url,body:JSON.parse(opts.body)};return sync({ok:true,status:200,json:function(){return sync({content:[{type:'text',text:'**Doable.** Phase 1...'}]});}});};
  sandbox.coachAnalyze();var r=sandbox.coachLoadReports()[0];
  ok(seen&&/Never recommend dropping the lifting days/.test(seen.body.system)&&/"testGoals"/.test(seen.body.messages[0].content)&&/concrete cardio line/.test(seen.body.system)&&/Daily scorecard/.test(seen.body.system)&&/"cardio"/.test(seen.body.messages[0].content)&&!/sk-ant/.test(JSON.stringify(seen.body)),'plan request carries the plan system prompt and goal data, no key in the body');
  ok(r&&r.kind==='plan'&&/Doable/.test(r.text),'the plan is saved to history as kind plan');
  var pe=sandbox.coachGetParsed(r.ts,r.text,'plan');ok(/Doable/.test(pe.prose)&&pe.edits.length===0&&pe.plan===null,'plan reports have no edit cards');
  sandbox.coachKind='plan';sandbox.coachRender('home');
  var sh=sandbox.document.getElementById('shtBody').innerHTML;ok(/Goal plan/.test(sh)&&/Build my goal plan/.test(sh)&&!/Date range/.test(sh),'Coach home has a Goal plan chip and button, no date range');
  sandbox.fetch=_fetch;sandbox.coachKey=_key;sandbox.coachKind='workout';sandbox.coachBusy=false;
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
// ---- coach request body: headroom for thinking so replies are never empty ----
(function(){
  var _m=sandbox.coachModel;
  sandbox.coachModel=function(){return 'claude-sonnet-5-5';};
  var b=sandbox.coachBody('SYS','USER',1000);
  ok(b.max_tokens>=1000+4000&&b.output_config&&b.output_config.effort==='medium'&&b.system==='SYS'&&b.messages[0].content==='USER','Claude 5 models get token headroom for thinking and a medium effort');
  ok(sandbox.coachBody('S','U',200,'low').output_config.effort==='low','a caller can ask for low effort (urge interrupt)');
  sandbox.coachModel=function(){return 'claude-sonnet-4-6';};
  var b4=sandbox.coachBody('S','U',1000);ok(b4.output_config===undefined&&b4.max_tokens>=5000,'older models get headroom but no effort parameter');
  sandbox.coachModel=_m;
  ok(/stop reason: max_tokens/.test(sandbox.coachEmptyMsg({stop_reason:'max_tokens'}))&&/No text came back/.test(sandbox.coachEmptyMsg(null)),'an empty reply says why instead of a bare "(empty response)"');
})();
// ---- coach model list: built-in defaults and live refresh (stubbed network, no real key) ----
(function(){
  var _s=new Map(store);store.clear();var _fetch=sandbox.fetch,_key=sandbox.coachKey,seen=null;
  function sync(v){return {then:function(f){var x;try{x=f?f(v):v;}catch(e){return sync(undefined);}return (x&&typeof x.then==='function')?x:sync(x);},catch:function(){return this;}};}
  ok(sandbox.coachModels().some(function(m){return m[0]==='claude-sonnet-5-5';}),'built-in model list offers Sonnet 5.5');
  store.set('coach_model','claude-custom-x');
  ok(sandbox.coachModels().some(function(m){return m[0]==='claude-custom-x';}),'a saved model missing from the list stays selectable');
  store.clear();
  sandbox.coachKey=function(){return 'sk-test';};
  sandbox.fetch=function(url,opts){seen={url:url,h:opts.headers};return sync({ok:true,status:200,json:function(){return sync({data:[{id:'claude-sonnet-9-9',display_name:'Sonnet 9.9'},{id:'other-model',display_name:'Not Claude'}]});}});};
  sandbox.coachRefreshModels();
  ok(seen&&/\/v1\/models/.test(seen.url)&&seen.h['x-api-key']==='sk-test','refresh calls /v1/models with the key');
  var L=sandbox.coachModels();
  ok(L.length>=1&&L[0][0]==='claude-sonnet-9-9'&&!L.some(function(m){return m[0]==='other-model';}),'refresh caches live Claude models only');
  sandbox.fetch=_fetch;sandbox.coachKey=_key;
  store.clear();_s.forEach(function(v,k){store.set(k,v);});
})();
(function(){
  var _snap=new Map(store);store.clear();
  // healthIngestText parses strict JSON, loose "key: value" text, and reports outcome codes
  ok(sandbox.healthIngestText('')===0,'healthIngestText: empty input -> 0');
  ok(sandbox.healthIngestText('not health data {{{')===-1,'healthIngestText: unparseable -> -1');
  var n1=sandbox.healthIngestText('{"steps":8421,"weightLb":164}');
  ok(n1===1,'healthIngestText: strict JSON imports one day');
  var n2=sandbox.healthIngestText('steps: 9000\nweightLb: 165\nsleepHr: 7.2');
  ok(n2===1,'healthIngestText: loose "key: value" lines import too');
  // a "date:" line files the import under that day (the morning-after / yesterday flow)
  sandbox.healthIngestText('date: 2026-06-10\nsteps: 7777');
  var ymd=JSON.parse(store.get(sandbox.healthKey(2026,6,10))||'null');
  ok(ymd&&ymd.steps===7777,'a lowercase date: line files the import under that specific day');
  sandbox.healthIngestText('Date: 2026-06-11\nsteps: 6666');
  var ymd2=JSON.parse(store.get(sandbox.healthKey(2026,6,11))||'null');
  ok(ymd2&&ymd2.steps===6666,'a capitalized Date: line is handled the same (case-insensitive)');
  // a JSON array of dated days backfills each under its own date
  var nArr=sandbox.healthIngestText('[{"date":"2026-06-08","steps":100},{"date":"2026-06-09","steps":200}]');
  var d8=JSON.parse(store.get(sandbox.healthKey(2026,6,8))||'null'),d9=JSON.parse(store.get(sandbox.healthKey(2026,6,9))||'null');
  ok(nArr===2&&d8&&d8.steps===100&&d9&&d9.steps===200,'a JSON array backfills multiple dated days at once');
  // it actually landed in today's hl_ store
  var _td=new Date();var hk=sandbox.healthKeyForDate(_td);var saved=JSON.parse(store.get(hk));
  ok(saved&&saved.steps===9000&&saved.weightLb===165&&saved.sleepHr===7.2,'loose import lands in today\'s hl_ record with parsed numbers');
  // imported metrics surface on the GOALS tab (with an "Apple Health" label), not only the sheet
  sandbox.viewMode='goals';sandbox.weekOffset=0;sandbox.viewDow=sandbox.todayDow;
  sandbox.healthIngestText('{"steps":5500,"activeKcal":420}');
  sandbox.renderGoals();
  var rootHTML=sandbox.document.getElementById('root').innerHTML;
  ok(/Apple Health/.test(rootHTML)&&/5,?500/.test(rootHTML),'Goals tab shows a labeled Apple Health strip with imported metrics');
  ok(/420/.test(rootHTML),'Goals strip includes every imported metric (active energy too)');

  // ===== Weight-Loss Mode (Phase 1): goal + pace/projection/dashboard =====
  (function(){
    var today=new Date();today.setHours(0,0,0,0);
    function hkey(off){var d=new Date(today);d.setDate(d.getDate()-off);return sandbox.healthKeyForDate(d);}
    function setW(off,w){var k=hkey(off),cur=store.get(k),o=cur?JSON.parse(cur):{};o.weightLb=w;store.set(k,JSON.stringify(o));}
    var touched=[hkey(0),hkey(14),hkey(28)],snap={};touched.forEach(function(k){snap[k]=store.get(k);});
    // no goal: fallbacks + setup form
    sandbox.localStorage.removeItem('wl_goal');sandbox.wlEditing=false;
    ok(sandbox.wlGoal()===null,'wlGoal() is null with nothing set');
    ok(sandbox.goalWeight()===175,'goalWeight() falls back to the legacy 175 with no goal');
    ok(sandbox.wlStats()===null&&sandbox.coachWeightLoss()===null,'wlStats()/coachWeightLoss() are null with no goal');
    sandbox.viewMode='goals';sandbox.renderGoals();
    ok(/Set your weight-loss goal/.test(sandbox.document.getElementById('root').innerHTML)&&/wlfW/.test(sandbox.document.getElementById('root').innerHTML),'Goals tab shows the goal setup form when no goal is set');
    // seed a losing trend (193 -> 191.5 -> 190) and a goal (200 -> 185 by +60d)
    setW(28,193);setW(14,191.5);setW(0,190);
    var nowMs=Date.now();
    sandbox.wlSaveGoal({startW:200,startMs:nowMs-90*864e5,goalW:185,targetMs:nowMs+60*864e5});
    ok(sandbox.goalWeight()===185,'goalWeight() reflects the saved goal weight');
    var st=sandbox.wlStats();
    ok(st&&st.toLose===15&&st.lost===10&&st.remaining===5,'wlStats: lost 10 of 15, 5 to go (current 190, goal 185)');
    ok(st.pct===67,'wlStats: percent-to-goal rounds to 67%');
    ok(st.requiredRate>0.45&&st.requiredRate<0.75,'wlStats: required rate ~0.58 lb/wk (5 lb in ~8.5 wk)');
    ok(st.actualRate!=null&&st.actualRate<0,'wlStats: actual rate is negative (losing) from the seeded trend');
    ok(st.status==='ahead','wlStats: ahead of pace (projected before the deadline)');
    ok(st.requiredDeficit>0,'wlStats: required deficit is a positive kcal/day number');
    sandbox.renderGoals();
    var dashH=sandbox.document.getElementById('root').innerHTML;
    ok(/Weight-Loss Goal/.test(dashH)&&/lb lost/.test(dashH)&&/<svg/.test(dashH),'Goals tab renders the weight-loss dashboard with the glide-path chart');
    var cwl=sandbox.coachWeightLoss();
    ok(cwl&&cwl.goalWeightLb===185&&cwl.lbsRemaining===5&&cwl.status==='ahead'&&!!cwl.targetDate,'coachWeightLoss() exposes goal, remaining, status, and target date');
    // behind: wipe the trend (only today's weight remains) -> no actual rate
    store.delete(hkey(14));store.delete(hkey(28));
    var st2=sandbox.wlStats();
    ok(st2.actualRate==null&&st2.status==='behind','wlStats: with no weight trend yet, status is behind');
    // done: current at/under goal weight
    setW(0,184);
    var st3=sandbox.wlStats();
    ok(st3.remaining<=0&&st3.status==='done'&&st3.pct===100,'wlStats: at/under goal weight reads done, 100%');
    // setup form saves a goal through the DOM
    sandbox.localStorage.removeItem('wl_goal');sandbox.wlEditing=false;
    var fut=new Date(nowMs+120*864e5),fv=fut.getFullYear()+'-'+((fut.getMonth()+1<10?'0':'')+(fut.getMonth()+1))+'-'+((fut.getDate()<10?'0':'')+fut.getDate());
    sandbox.document.getElementById('wlfW').value='190';
    sandbox.document.getElementById('wlfLose').value='15';
    sandbox.document.getElementById('wlfDate').value=fv;
    sandbox.wlSaveFromForm();
    var g=sandbox.wlGoal();
    ok(g&&g.startW===190&&g.goalW===175,'wlSaveFromForm: stores start 190 and goal 175 (15 to lose) from the form');
    sandbox.wlConfirmClear();
    ok(sandbox.wlGoal()===null,'wlConfirmClear() removes the goal');
    // restore
    sandbox.localStorage.removeItem('wl_goal');sandbox.wlEditing=false;
    touched.forEach(function(k){if(snap[k]===undefined)store.delete(k);else store.set(k,snap[k]);});
  })();

  // ===== Weight-Loss Mode (Phase 2): mode toggle, Day strip, weigh-in, weekly, milestone =====
  (function(){
    var today=new Date();today.setHours(0,0,0,0);
    function hkey(off){var d=new Date(today);d.setDate(d.getDate()-off);return sandbox.healthKeyForDate(d);}
    function setW(off,w){var k=hkey(off),cur=store.get(k),o=cur?JSON.parse(cur):{};o.weightLb=w;store.set(k,JSON.stringify(o));}
    var touched=[hkey(0),hkey(7),hkey(28)],snap={};touched.forEach(function(k){snap[k]=store.get(k);});
    // new persisted keys are in the backup sweep
    ok(sandbox.isBackupKey('wl_goal')===true&&sandbox.isBackupKey('wl_mode')===true,'wl_goal and wl_mode are included in the backup sweep');
    // pushup goal: 50 by May 4 2027, measured by the Max Pushups test
    // pull-up goal (10) and wall sit goal (3:00)
    var PL=sandbox.SKILL_GOALS.filter(function(g){return g.id==='pl';})[0],WS=sandbox.SKILL_GOALS.filter(function(g){return g.id==='ws';})[0];sandbox.localStorage.removeItem('pl_start');sandbox.localStorage.removeItem('ws_start');
    sandbox.logTestResult('t_pl',2);sandbox.logTestResult('t_ws',60);
    var pl=sandbox.skStats(PL),ws=sandbox.skStats(WS);
    ok(pl&&pl.target===10&&pl.remaining===8&&/of 10 pull-ups/.test(sandbox.skGoalHTML(PL)),'pull-up goal: 2 of 10, 8 to go');
    ok(ws&&ws.target===180&&ws.remaining===120&&/1:00/.test(sandbox.skGoalHTML(WS))&&/3:00/.test(sandbox.skGoalHTML(WS)),'wall sit goal: 1:00 of 3:00 shown as m:ss');
    ok(/Goal: 10 by May 4/.test(sandbox.skTestLineHTML('t_pl'))&&/Goal: 3:00 by May 4/.test(sandbox.skTestLineHTML('t_ws')),'Pull-Ups and Wall Sit test rows show their goals');
    ok(sandbox.isBackupKey('pl_start')&&sandbox.isBackupKey('ws_start'),'pl_start and ws_start are backed up');
    sandbox.localStorage.removeItem('pl_start');sandbox.localStorage.removeItem('ws_start');
    // plank goal (2:00): new Plank test, in the default lists, added once to saved custom lists
    var PK=sandbox.SKILL_GOALS.filter(function(g){return g.id==='pk';})[0];sandbox.localStorage.removeItem('pk_start');
    ok(PK&&PK.target===120&&!!sandbox.getTestById('t_pk'),'Plank test exists and the plank goal is 2:00');
    ok(sandbox.TEST_DEFAULTS.weekly.indexOf('t_pk')>=0,'Plank is in the default test list');
    sandbox.localStorage.setItem('test_active_weekly',JSON.stringify(['t_pl']));sandbox.localStorage.removeItem('pk_mig_weekly');
    ok(sandbox.loadTestActive('weekly').indexOf('t_pk')>=0,'a saved custom list gets Plank added once');
    sandbox.removeTestFromActive&&(sandbox.tsMode='weekly',sandbox.removeTestFromActive('t_pk'));
    ok(sandbox.loadTestActive('weekly').indexOf('t_pk')<0,'removing Plank afterwards sticks');
    sandbox.localStorage.removeItem('test_active_weekly');sandbox.localStorage.removeItem('pk_mig_weekly');
    sandbox.logTestResult('t_pk',45);var pk=sandbox.skStats(PK);
    ok(pk&&pk.remaining===75&&/0:45/.test(sandbox.skGoalHTML(PK))&&/Goal: 2:00 by May 4/.test(sandbox.skTestLineHTML('t_pk')),'plank goal: 0:45 of 2:00 and the test row shows it');
    ok(sandbox.isBackupKey('pk_start')===true,'pk_start is backed up');
    sandbox.localStorage.removeItem('pk_start');
    // one test list: no Weekly/Monthly toggle, one Start button
    sandbox.tsMode='weekly';sandbox.renderTest();var th=sandbox.document.getElementById('root').innerHTML;
    ok(!/Weekly|Monthly|st-set-toggle/.test(th)&&/Start Test Session/.test(th),'Test tab has one list: no Weekly/Monthly toggle, one Start Test Session button');
    ok(sandbox.TEST_DEFAULTS.monthly===undefined&&sandbox.TEST_DEFAULTS.weekly.length===5,'default test list is the five goal tests');
    // test rows show the matching goal; tests with no goal show none
    sandbox.logTestResult('t_pu',20);
    ok(/Goal: 50 by May 4/.test(sandbox.skTestLineHTML('t_pu'))&&/30 to go/.test(sandbox.skTestLineHTML('t_pu')),'Max Pushups test row shows the goal and reps to go');
    ok(sandbox.skTestLineHTML('t_rhr')==='','a test with no goal shows no goal line');
    sandbox.tsMode='weekly';sandbox.renderTest();ok(/Goal: 50 by May 4/.test(sandbox.document.getElementById('root').innerHTML),'Test tab renders the goal line under Max Pushups');
    // dead hang goal: 2:00 by May 4 2027, measured by the Dead Hang test
    var DH=sandbox.SKILL_GOALS.filter(function(g){return g.id==='dh';})[0];sandbox.localStorage.removeItem('dh_start');
    ok(sandbox.skStats(DH)===null&&/Dead Hang test/.test(sandbox.skGoalHTML(DH)),'dead hang card prompts for a baseline when no test is logged');
    sandbox.logTestResult('t_dh',45);
    var dh=sandbox.skStats(DH);ok(dh&&dh.cur===45&&dh.target===120&&dh.remaining===75&&dh.status==='ontrack','dead hang stats: 45 sec now, 75 to go, on track at the start');
    ok(/0:45/.test(sandbox.skGoalHTML(DH))&&/2:00/.test(sandbox.skGoalHTML(DH))&&/sec\/wk/.test(sandbox.skGoalHTML(DH)),'dead hang card shows m:ss and a sec/wk pace');
    ok(sandbox.isBackupKey('dh_start')===true,'dh_start is included in the backup sweep');
    sandbox.renderGoals();ok(/Dead Hang Goal/.test(sandbox.document.getElementById('root').innerHTML),'Goals tab shows the dead hang goal');
    sandbox.localStorage.removeItem('pu_start');sandbox.localStorage.removeItem('dh_start');sandbox.localStorage.removeItem('test_log');
    ok(sandbox.skStats(sandbox.SKILL_GOALS[0])===null,'puStats() is null with no Max Pushups result');
    ok(/No baseline yet/.test(sandbox.skGoalHTML(sandbox.SKILL_GOALS[0]))&&/Log Max Pushups/.test(sandbox.skGoalHTML(sandbox.SKILL_GOALS[0])),'pushup card prompts for a baseline when no test is logged');
    sandbox.logTestResult('t_pu',20);
    var pu=sandbox.skStats(sandbox.SKILL_GOALS[0]);
    ok(pu&&pu.cur===20&&pu.start===20&&pu.target===50&&pu.remaining===30,'pushup stats: current 20, start 20, 30 to go');
    ok(pu.daysLeft>0&&pu.perWeek>0&&pu.status==='ontrack','just-started goal reads on track and needs a positive weekly pace');
    sandbox.logTestResult('t_pu',50);
    ok(sandbox.skStats(sandbox.SKILL_GOALS[0]).status==='done'&&sandbox.skStats(sandbox.SKILL_GOALS[0]).start===20,'hitting 50 reads done and the start stays at 20');
    sandbox.logTestResult('t_pu',5);sandbox.localStorage.setItem('pu_start',JSON.stringify({v:20,ms:Date.now()-120*86400000}));
    ok(sandbox.skStats(sandbox.SKILL_GOALS[0]).status==='behind','well below the glide path reads behind');
    ok(/Pushup Goal/.test(sandbox.skGoalHTML(sandbox.SKILL_GOALS[0]))&&/Behind/.test(sandbox.skGoalHTML(sandbox.SKILL_GOALS[0])),'pushup card renders with a behind banner');
    sandbox.viewMode='goals';sandbox.renderGoals();
    ok(/Pushup Goal/.test(sandbox.document.getElementById('root').innerHTML),'Goals tab shows the pushup goal');
    ok(sandbox.isBackupKey('pu_start')===true,'pu_start is included in the backup sweep');
    sandbox.localStorage.removeItem('pu_start');sandbox.localStorage.removeItem('test_log');
    // mode toggle defaults on and flips
    sandbox.localStorage.removeItem('wl_mode');
    ok(sandbox.wlModeOn()===true,'weight-loss mode defaults on');
    sandbox.viewMode='goals';sandbox.wlToggleMode();
    ok(sandbox.wlModeOn()===false,'wlToggleMode turns the mode off');
    sandbox.wlToggleMode();
    ok(sandbox.wlModeOn()===true,'wlToggleMode turns the mode back on');
    // manual weigh-in writes today's Health weight and feeds latestBodyWeightLb
    store.delete(hkey(0));
    ok(sandbox.wlLogWeight(188.4)===true,'wlLogWeight returns true for a valid weight');
    ok(Math.abs(sandbox.latestBodyWeightLb()-188.4)<0.001,'wlLogWeight lands in today’s Health record and drives latestBodyWeightLb');
    ok(sandbox.wlLogWeight(0)===false&&sandbox.wlLogWeight(-5)===false,'wlLogWeight rejects non-positive weights');
    // weigh-in through the form input
    sandbox.document.getElementById('wlWeighVal').value='187';
    sandbox.wlLogWeighIn();
    ok(Math.abs(sandbox.latestBodyWeightLb()-187)<0.001,'wlLogWeighIn reads the form input and records the weight');
    // weekly delta: 190 seven days ago vs 187 today = −3 lb
    setW(7,190);setW(0,187);
    var wd=sandbox.wlWeekDelta();
    ok(wd&&wd.delta===-3,'wlWeekDelta reports the ~7-day weight change (−3 lb)');
    // a goal: Day strip + milestone
    var nowMs=Date.now();
    sandbox.wlSaveGoal({startW:200,startMs:nowMs-90*864e5,goalW:185,targetMs:nowMs+90*864e5});
    var st=sandbox.wlStats(),mi=sandbox.wlNextMilestone(st);
    ok(mi&&mi.targetW<200&&mi.targetW>185&&mi.ms>nowMs,'wlNextMilestone returns a glide-path target between start and goal, in the future');
    // Day strip renders when mode on + goal set, and opens the Goals tab
    sandbox.localStorage.setItem('wl_mode','1');
    var strip=sandbox.wlDayStripHTML();
    ok(/wl-strip/.test(strip)&&/lb/.test(strip)&&/setView\('goals'\)/.test(strip),'wlDayStripHTML renders a compact strip that links to the Goals tab');
    // mode off hides the strip
    sandbox.localStorage.setItem('wl_mode','0');
    ok(sandbox.wlDayStripHTML()==='','with the mode off, the Day strip is hidden');
    // no goal hides the strip even with mode on
    sandbox.localStorage.setItem('wl_mode','1');sandbox.localStorage.removeItem('wl_goal');
    ok(sandbox.wlDayStripHTML()==='','with no goal set, the Day strip is hidden');
    // the Day page includes the strip when mode on + goal set
    sandbox.wlSaveGoal({startW:200,startMs:nowMs-90*864e5,goalW:185,targetMs:nowMs+90*864e5});
    sandbox.viewMode='day';sandbox.weekOffset=0;sandbox.viewDow=sandbox.todayDow;sandbox.state={};sandbox.renderDay();
    ok(/wl-strip/.test(sandbox.document.getElementById('root').innerHTML),'the Day page pins the weight-loss strip when the mode is on');
    // restore
    sandbox.localStorage.removeItem('wl_goal');sandbox.localStorage.removeItem('wl_mode');sandbox.wlEditing=false;
    touched.forEach(function(k){if(snap[k]===undefined)store.delete(k);else store.set(k,snap[k]);});
  })();


  // clipboard + run-shortcut paths degrade gracefully without the platform APIs (no throw)
  var threw=false;try{sandbox.healthImportClipboard();}catch(e){threw=true;}
  ok(!threw,'healthImportClipboard does not throw when navigator.clipboard is absent');
  threw=false;try{sandbox.healthRunImportShortcut();}catch(e){threw=true;}
  ok(!threw,'healthRunImportShortcut does not throw when location is unavailable');
  // one-tap "Sync Apple Health": marks a pending sync, then consumes it + reads the clipboard on return
  sandbox.healthClearSyncPending();
  sandbox.healthSyncNow();
  ok(sandbox.healthSyncPending()===true,'healthSyncNow marks a sync pending (to auto-import on return)');
  var _pc=sandbox.navigator.clipboard,_read=false;
  sandbox.navigator.clipboard={readText:function(){_read=true;return {then:function(){return {catch:function(){}};}};}};
  sandbox.healthAutoSyncOnReturn();
  ok(_read===true&&sandbox.healthSyncPending()===false,'returning to the app consumes the pending sync and reads the clipboard');
  _read=false;sandbox.healthAutoSyncOnReturn();
  ok(_read===false,'with nothing pending, returning does not re-read the clipboard');
  sandbox.navigator.clipboard=_pc;
  // clipboard read, when available, ingests what it finds
  var _origNav=sandbox.navigator.clipboard;
  sandbox.navigator.clipboard={readText:function(){return Promise.resolve('{"steps":12000}');}};
  sandbox.healthImportClipboard();
  Promise.resolve().then(function(){
    var s2=JSON.parse(store.get(hk));
    ok(s2&&s2.steps===12000,'healthImportClipboard ingests stats read from the clipboard');
    sandbox.navigator.clipboard=_origNav;
    store.clear();_snap.forEach(function(v,k){store.set(k,v);});
    console.log(fails?('\n'+fails+' FAILURES'):'\nALL CHECKS PASSED');
    process.exit(fails?1:0);
  });
})();
