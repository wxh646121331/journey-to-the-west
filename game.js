'use strict';
const $=id=>document.getElementById(id),canvas=$('game');
let ctx=canvas.getContext('2d');
const W=960,H=540, SAVE='west-stone-monkey-v1';
const SCENE_SCALE=2;
const PROGRESS=SAVE+'-chapters';
const CHAPTER_COUNT=7;
const progress=loadGameProgress();

function loadGameProgress(){
  const empty={unlocked:1,active:1,slots:{}};
  try{
    const saved=JSON.parse(localStorage.getItem(PROGRESS));
    if(saved?.slots&&Number.isInteger(saved.unlocked)){
      if(saved.slots[4]?.phase||saved.unlocked>=5){
        saved.skills??={};
        saved.skills.summon=true;
      }
      const old=saved.slots[5];
      if(old&&['duel','furnace'].includes(old.phase)){
        saved.slots[6]??={...old,chapter:6};
        saved.slots[5]={...old,phase:'invasion',checkpoint:90,fifthComplete:false};
        saved.unlocked=Math.max(6,saved.unlocked);
        if(saved.active===5)saved.active=6;
      }
      if(saved.slots[6]?.fifthComplete||saved.slots[6]?.complete)saved.unlocked=7;
      return migrateMansionRewards(saved);
    }
  }catch{}
  try{
    const legacy=JSON.parse(localStorage.getItem(SAVE));
    if(legacy&&typeof legacy==='object'){
      const n=Math.max(1,Math.min(CHAPTER_COUNT,Number(legacy.chapter)||1));
      const unlocked=n===2&&legacy.flightTrialDone?3:n;
      return migrateMansionRewards({unlocked,active:n,slots:{[n]:{...legacy,chapter:n}}});
    }
  }catch{}
  return empty;
}
function migrateMansionRewards(saved){
  const claimed=new Set(saved.rewards?.mansions??[]);
  for(const slot of Object.values(saved.slots)){
    for(const index of slot.mansionClaimed??[])if(index===0||index===1)claimed.add(index);
  }
  if(saved.skills?.powerUp)claimed.add(0);
  // Older saves already include the reward in their stored maximum health.
  if(claimed.has(1))for(const slot of Object.values(saved.slots)){
    if(slot.mansionBonus===undefined&&
        (slot.mansionClaimed?.includes(1)||slot.maxHealth>=190+(slot.armorBonus??0)))slot.mansionBonus=40;
  }
  saved.rewards??={};
  saved.rewards.mansions=[...claimed];
  if(claimed.has(0)){saved.skills??={};saved.skills.powerUp=true;}
  return saved;
}
function mansionHealthBonus(){return progress.rewards?.mansions?.includes(1)?40:0;}
function claimedMansionRewards(){return new Set(progress.rewards?.mansions??[]);}
function persistProgress(){
  $('continue').hidden=!progress.slots[progress.active];
  try{
    localStorage.setItem(PROGRESS,JSON.stringify(progress));
    return true;
  }catch{return false;}
}
function writeGameSave(state){
  progress.slots[state.chapter]=state;
  progress.unlocked=Math.max(progress.unlocked,state.chapter);
  progress.active=state.chapter;
  return persistProgress();
}
function unlockNextChapter(n,initial){
  progress.unlocked=Math.max(progress.unlocked,n);
  progress.slots[n]??={chapter:n,...initial};
  progress.active=n;
  persistProgress();
}

const questNames=['寻找猴群并交谈','穿越瀑布，查看洞中石碑','返回瀑布前，再次与猴群交谈','带猴群进入水帘洞，在石王座前集合'];
const THRONE_X=3375;
let seatedAt=null;
const followerStarts=[1845,1890,1950];
const followers=followerStarts.map(x=>({x,y:418,vy:0,ground:true,face:1,moving:false,landing:null}));
let escort=false, afterTalk=null, stepAt=0, noiseBuffer=null;
let mode='cover',paused=false,t=0,last=0,cam=0,storyIndex=0,score=0,activeQuiz=null,quizDone=false,burst=0,checkpoint=90,found=false,challenged=false,ending=false,muted=false,audio=null,toastUntil=0,saveTime=0;
let jumpRequestedUntil=-1, death=null, airJumpReady=false, airFlipAt=-Infinity;
const keys=new Set(),player={x:90,y:360,vx:0,vy:0,w:23,h:34,ground:false,face:1};
const platforms=[{x:-100,y:452,w:450},{x:390,y:420,w:140},{x:560,y:382,w:145},{x:740,y:425,w:260},{x:1050,y:404,w:115},{x:1210,y:365,w:140},{x:1400,y:410,w:100},{x:1540,y:452,w:530},{x:2120,y:412,w:180},{x:2340,y:392,w:160},{x:2525,y:432,w:420},{x:2975,y:405,w:150},{x:3150,y:432,w:350}];
const peaches=[{x:215,y:408},{x:440,y:376},{x:610,y:338},{x:790,y:380},{x:960,y:382},{x:1090,y:360},{x:1260,y:321},{x:1435,y:365},{x:1740,y:408},{x:2185,y:368},{x:2405,y:348},{x:3025,y:361}].map(p=>({...p,taken:false}));
const lines=[['天地初开','东胜神洲的海外，有一座花果山。'],['天地初开','山顶有一块仙石，日日承受天地精华。'],['天地初开','日月轮转，仙石之中渐渐孕育出生命。'],['灵石有知','山风吹过，林间鸟鸣，一场奇遇即将开始。'],['仙石初醒','一日，仙石忽然迸裂，产下一枚石卵。'],['仙石初醒','石卵见风，化作一只石猴，五官俱备，四肢皆全。'],['仙石初醒','石猴睁开双眼，两道金光直冲天际。'],['你的旅程','这一次，由你走进花果山，去寻找瀑布背后的秘密。']];
const quizzes={3:{q:'花果山位于哪一洲？',a:['东胜神洲','南赡部洲','西牛贺洲'],right:0,why:'花果山坐落于东胜神洲傲来国的海外。'},7:{q:'石猴由什么孕育而来？',a:['一株千年桃树','花果山顶的仙石','东海的一滴水'],right:1,why:'山顶仙石受天地精华，产下石卵，见风化作石猴。'},final:{q:'猴群为什么愿意拜石猴为王？',a:['他找到了许多仙桃','他打败了山中猛虎','他探明水帘洞，并平安返回'],right:2,why:'石猴兑现了探明水源、平安返回的约定，还为猴群寻到安居之所。'}};
function enableGameAudio(){
  if(muted)return;
  try{
    const AudioEngine=window.AudioContext||window.webkitAudioContext;
    if(!AudioEngine)return;
    audio??=new AudioEngine();
    if(audio.state==='suspended')audio.resume().catch(()=>{});
  }catch{}
}
document.addEventListener('pointerdown',enableGameAudio);
document.addEventListener('keydown',enableGameAudio);
function tone(f=440,d=.12){if(muted)return;try{audio??=new (window.AudioContext||window.webkitAudioContext)();audio.resume();const o=audio.createOscillator(),g=audio.createGain();o.type='triangle';o.frequency.value=f;g.gain.setValueAtTime(.045,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+d);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+d);}catch{}}
function toast(s){$('toast').textContent=s;toastUntil=t+3.5;}
function save(){
  if(mode!=='play')return false;
  return writeGameSave({
    chapter:1,x:checkpoint,score,taken:peaches.map(p=>p.taken),found,challenged,escort,...vitalSave()
  });
}
function placePlayerOnGround(route,x){
  airJumpReady=false;
  airFlipAt=-Infinity;
  slamActive=false;
  slamGiant=false;
  staffWaves.length=0;
  combatClones.length=0;
  screenImpact=null;
  const floor=route.find(p=>x>=p.x&&x+player.w<=p.x+p.w)??route[0];
  const safeX=Math.max(floor.x,Math.min(floor.x+floor.w-player.w,x));
  Object.assign(player,{x:safeX,y:floor.y-player.h,vx:0,vy:0,ground:true});
  jumpRequestedUntil=-1;
}
function reset(){
  skyShot='';thirdDream=null;armorConfiscated=false;
  clearGuardControl();
  clearNezhaFire();
  erlangStunUntil=0;
  energy=0;learned=false;hasStaff=false;combo=0;swingAt=-Infinity;
  player.face=1;
  $('toast').textContent='';toastUntil=0;
  $('dialog').classList.remove('sky-dialog');frostFrozenUntil=0;frostSlowUntil=0;$('heavenBossHud').classList.remove('elite-health');powerUpUntil=0;$('armyBossHud').hidden=true;death=null;$('dialog').classList.remove('orchard-dialog');$('giantStaffButton').hidden=true;$('cloneButton').hidden=true;$('bindButton').hidden=true;$('deathPanel').hidden=true;$('cloudButton').hidden=true;$('heavenBossHud').hidden=true;$('heavenWarning').hidden=true;$('practiceNext').hidden=true;clearTransformation();slamActive=false;slamImpact=null;health=100;maxHealth=100;lives=3;immuneUntil=0;damageNumbers.length=0;effectRings.length=0;$('stamina').hidden=true;stamina=100;flightTrialDone=false;$('health').hidden=true;$('staffButton').hidden=true;$('flightDown').hidden=true;jumpRequestedUntil=-1;chapter=1;$('chapterLabel').textContent='CHAPTER 01 / 花果山';$('energy').hidden=true;$('spellButton').hidden=true;seatedAt=null;escort=false;afterTalk=null;followers.forEach((monkey,i)=>Object.assign(monkey,{x:followerStarts[i],y:418,vy:0,ground:true,face:1,moving:false,landing:null}));$('quest').hidden=true;particles.length=0;storyIndex=0;score=0;activeQuiz=null;found=false;challenged=false;ending=false;checkpoint=90;cam=0;peaches.forEach(p=>p.taken=false);placePlayerOnGround(platforms,90);$('ending').hidden=true;$('pausePanel').hidden=true;$('chapterPanel').hidden=true;$('dialog').hidden=true;$('hud').hidden=true;$('touch').hidden=true;paused=false;keys.clear();}
function start(){reset();restoreVitals();mode='story';$('cover').hidden=true;$('pause').hidden=false;$('status').textContent='序章 · 灵根育孕源流出';showLine();tone(392);}
function showLine(){$('dialog').classList.toggle('sky-dialog',true);const l=lines[storyIndex];$('dialog').hidden=false;$('dialog').innerHTML=`<div class="speaker">第一回 · ${l[0]}</div><div class="line">${l[1]}</div><span class="next">点击屏幕 / 空格 继续 ▾</span>`;}
function showQuiz(q,final=false,next=null){$('dialog').classList.remove('sky-dialog');activeQuiz={...q,final,next};quizDone=false;mode='quiz';$('touch').hidden=true;$('dialog').hidden=false;$('dialog').innerHTML=`<div class="speaker">山海问答 · ${final?'最后一问':'读到这里，考考你'}</div><div class="line">${q.q}</div>${q.a.map((a,i)=>`<button class="option" data-answer="${i}">${'ABC'[i]} &nbsp; ${a}</button>`).join('')}`;$('dialog').querySelectorAll('[data-answer]').forEach(b=>b.onclick=e=>{e.stopPropagation();answer(Number(b.dataset.answer));});}
function answer(i){
  if(quizDone||!activeQuiz)return;
  quizDone=true;
  const correct=i===activeQuiz.right;
  const oldHealth=health, oldEnergy=energy;
  if(correct){
    if(!activeQuiz.next)score++;
    if(health<maxHealth){
      health=Math.min(maxHealth,roundHealth(health+30));
      energy=Math.min(10,energy+1);
    }
    tone(660);
  }else{
    energy=Math.max(0,energy-1);
    tone(180,.2);
  }
  refreshHealth();
  renderEnergy();
  const rewards=[];
  if(health>oldHealth)rewards.push('生命 +'+roundHealth(health-oldHealth));
  if(energy!==oldEnergy)rewards.push('灵气 '+(energy>oldEnergy?'+':'−')+Math.abs(energy-oldEnergy).toFixed(1));
  $('dialog').innerHTML=`<div class="speaker">山海问答</div><div class="line">${correct?'✦ 回答正确！':'正确答案：'+ 'ABC'[activeQuiz.right]+' · '+activeQuiz.a[activeQuiz.right]}</div><div class="feedback ${correct?'correct':''}">${activeQuiz.why}${rewards.length?'<br>'+rewards.join('　'):''}</div><span class="next">点击继续 ▾</span>`;
}
function advance(){if(paused)return;if(mode==='story'){storyIndex++;if(quizzes[storyIndex])showQuiz(quizzes[storyIndex]);else if(storyIndex>=lines.length)startBurst();else showLine();}else if(mode==='quiz'&&quizDone){const {final,next}=activeQuiz;activeQuiz=null;if(next){$('dialog').hidden=true;mode='play';next();}else if(final)talk('猴群 · 拜见美猴王','多亏你找到了这处洞天！我们说话算数，从今往后，你便是我们的美猴王！',approachThrone);else{mode='story';showLine();}}else if(mode==='talk'){closeDialog();}}
function startBurst(){$('dialog').classList.remove('sky-dialog');mode='burst';burst=0;$('dialog').hidden=true;$('hint').textContent='仙石迸裂，石猴初生。';tone(110,.8);}
function beginPlay(){mode='play';showHealth();$('stamina').hidden=false;renderStamina();$('stage').focus?.({preventScroll:true});$('dialog').hidden=true;$('hud').hidden=false;$('touch').hidden=false;showQuest();$('hint').textContent='方向键移动，空格跳跃；靠近猴群按 E 交谈';toast('你成为了石猴。向右走，沿溪流寻找猴群。');save();}
function showQuest(){
  const card=$('quest');
  card.hidden=false;
  $('questTitle').textContent=questNames[escort?3:found?2:challenged?1:0];
  card.classList.remove('arrival');
  const stage=$('stage');
  if(stage.clientWidth){
    card.style.setProperty('--quest-x', (stage.clientWidth/2-card.offsetLeft-card.offsetWidth/2)+'px');
    card.style.setProperty('--quest-y', (stage.clientHeight/2-card.offsetTop-card.offsetHeight/2)+'px');
    void card.offsetWidth;
    card.classList.add('arrival');
  }
}
function closeDialog(){
  jumpRequestedUntil=-1;
  mode='play';
  $('dialog').hidden=true;
  $('dialog').classList.remove('orchard-dialog','sky-dialog');
  $('touch').hidden=false;
  keys.clear();
  const next=afterTalk;
  afterTalk=null;
  if(next)next();
}
function talk(title,text,next){
  mode='talk';
  $('dialog').classList.toggle('sky-dialog',chapter<=3||chapter===7||!!skyShot||
    (chapter===4&&['stable','clouds','escape'].includes(fourthScene))||
    (chapter===5&&!orchardEncounter&&['garden','banquet','alchemy'].includes(fifthScene)));
  afterTalk=next;
  keys.clear();
  $('touch').hidden=true;
  $('dialog').classList.toggle('orchard-dialog',chapter===5&&orchardEncounter);
  $('dialog').hidden=false;
  $('dialog').innerHTML=`<div class="speaker">${title}</div><div class="line">${text}</div><span class="next">点击屏幕继续 ▾</span>`;
  if(title.startsWith('猴群'))chatter();
}
function interact(preview=false){
  if(mode!=='play'||paused||playerFrozen())return;
  if(chapter===2)return interactChapterTwo(preview);
  if(chapter===3)return interactChapterThree(preview);
  if(chapter===7)return interactSeventh(preview);
  if(chapter>=5)return interactChapterFive(preview);
  if(chapter===4)return interactChapterFour(preview);
  if(player.x>1780&&player.x<2070&&!escort){
    if(preview)return '交谈';
    if(!found){
      talk('猴群 · 瀑布前的约定','谁能穿过瀑布，探明水源，再平安回来，我们就拜他为王！',()=>{
        challenged=true;
        checkpoint=1810;
        save();
        showQuest();
      });
    }else{
      talk('猴群 · 一同入洞','瀑布后面有石桥和一处宽敞洞府？好！你在前面带路，我们跟你去。',()=>{
        escort=true;
        checkpoint=1810;
        save();
        showQuest();
      });
    }
    return;
  }
  if(player.x>3210&&!found&&challenged){
    if(preview)return '查看石碑';
    talk('洞中石碑','花果山福地，水帘洞洞天。这里能遮风避雨，快回去告诉猴群！',()=>{
      found=true;
      checkpoint=3190;
      save();
      showQuest();
    });
    return;
  }
  if(escort&&player.x>3260){
    if(followers.some(monkey=>monkey.x<3090||!monkey.ground)){if(!preview)toast('等猴群都进洞，再到石王座前互动。');return;}
    if(preview)return '登上王座';
    showQuiz(quizzes.final,true);
    return;
  }
  if(!preview)toast($('questTitle').textContent);
}
function approachThrone(){
  mode='coronation';
  $('quest').hidden=true;
  $('touch').hidden=true;
  $('status').textContent='美猴王 · 登上石王座';
}
function updateCoronation(dt){
  const gap=THRONE_X-(player.x+12);
  if(Math.abs(gap)>1){
    player.face=Math.sign(gap);
    player.vx=player.face*105;
    player.x+=player.face*Math.min(Math.abs(gap),105*dt);
    player.y=398;
    player.ground=true;
    return;
  }
  player.vx=0;
  if(seatedAt===null){
    seatedAt=t;
    chirp(392,392,.45,0,.055,'triangle');
  }
  if(t-seatedAt>2.25)finish();
}
function finish(){markChapterComplete(1);$('health').hidden=true;$('stamina').hidden=true;$('quest').hidden=true;mode='end';ending=true;$('dialog').hidden=true;$('hud').hidden=true;$('touch').hidden=true;$('pause').hidden=true;const n=peaches.filter(p=>p.taken).length;$('ending').hidden=false;$('ending').innerHTML=`<div class="ending-summary"><span class="eyebrow">CHAPTER COMPLETE</span><h2>美 猴 王</h2><div class="cn-title">第一关 · 石破天惊，圆满完成</div><p>你为猴群寻得洞天，也赢得了他们的信任。</p><div class="stats"><div><strong>${n} / 12</strong><span>林间仙桃</span></div><div><strong>${score} / 3</strong><span>山海问答</span></div><div><strong>已发现</strong><span>水帘洞天</span></div></div></div><div class="ending-actions"><button class="primary next-chapter" id="nextChapter">第二关 · 漂洋寻仙 →</button><button class="subtle" id="again">再游花果山 ↻</button></div>`;$('again').onclick=start;$('nextChapter').onclick=()=>startChapterTwo();$('status').textContent='第一关完成 · 美猴王诞生';$('hint').textContent='第一段旅程已完成，感谢你走进花果山。';unlockNextChapter(2,{phase:'cave',intro:true});tone(523,.3);setTimeout(()=>tone(784,.5),220);}
const pauseMessages={
  invasion:'花果山战鼓未歇，且稳住阵脚。',
  mountain:'花果山上山风正好，且歇一歇。',
  cave:'水帘洞里听飞瀑，孩儿们等大王回来。',
  coast:'海风渐起，且等一阵顺风。',
  shore:'方寸山上云深，歇足了再赶路。',
  hall:'斜月三星洞中，静坐片刻也是修行。',
  bridge:'小桥下流水不歇，且在桥边歇脚。',
  sea:'东海幽深，且随水波歇一歇。',
  palace:'水晶宫里珠光摇曳，且在殿中歇息。',
  underworld:'幽冥路上火光明灭，定一定神再走。',
  tribunal:'森罗殿前，且把生死簿合上片刻。',
  clouds:'云阶之上天风轻，站稳了再往前。',
  stable:'御马监里马儿正歇，弼马温也歇一歇。',
  escape:'南天门就在前头，且缓一口气。',
  giant:'巨灵神脚步如雷，且稳住阵脚。',
  nezha:'风火轮犹在转，且缓一缓再迎战。',
  garden:'蟠桃园里桃香正浓，且歇片刻。',
  banquet:'瑶池仙宴正热闹，且歇一盏茶。',
  alchemyRoad:'云路通向兜率宫，且在此歇脚。',
  alchemy:'兜率宫里丹香未散，且停一停。',
  gate:'南天门外云海茫茫，且看一眼来路。',
  duel:'二郎真君就在前头，且稳住心神。',
  furnace:'八卦炉中炉火未歇，且定一定神。'
};
function pauseScene(){
  if(chapter===1)return player.x>=2525?'cave':'mountain';
  if(chapter===2)return region==='cave'?(player.x<600?'cave':'coast'):region;
  if(chapter===3){
    if(thirdDream)return mode==='underworldDescent'?'underworld':'mountain';
    if(thirdScene==='mountain')return player.x>=981&&player.x<=1221?'bridge':'cave';
    if(thirdScene==='palace')return hallEntered?'palace':'sea';
    return hallEntered?'tribunal':'underworld';
  }
  if(chapter===4)return fourthScene;
  return fifthScene;
}
function pause(){
  jumpRequestedUntil=-1;
  if(['cover','end','gameover','dying'].includes(mode))return;
  if(paused&&!$('chapterPanel').hidden){closeChapterSelect();return;}
  paused=!paused;
  keys.clear();
  $('pausePanel').hidden=!paused;
  $('saveResult').textContent='';
  if(paused){
    $('pauseTitle').textContent=chapter===7?seventhPause():pauseMessages[pauseScene()]??pauseMessages.mountain;
    $('resume').focus?.();
  }
  else $('stage').focus?.({preventScroll:true});
}
function manualSave(){
  if(mode==='play')return saveCurrentCheckpoint();
  if(mode==='story')return writeGameSave({chapter:1,intro:true});
  return writeGameSave(progress.slots[chapter]??{chapter,intro:true});
}
function loadChapter(n){
  const saved=progress.slots[n];
  if(n===7){startChapterSeven(saved);return;}
  if(n===6){startChapterFive(saved??{chapter:6,intro:true});return;}
  if(n===5){startChapterFive(saved);return;}
  if(n===4){startChapterFour(saved);return;}
  if(n===3){startChapterThree(saved);return;}
  if(n===2){startChapterTwo(saved);return;}
  if(!saved||saved.intro){start();return;}
  reset();
  restoreVitals(saved);
  score=saved.score||0;
  challenged=!!saved.challenged;
  found=!!saved.found;
  escort=!!saved.escort;
  checkpoint=saved.x||90;
  placePlayerOnGround(platforms,checkpoint);
  cam=Math.max(0,Math.min(2540,player.x-330));
  peaches.forEach((p,i)=>p.taken=!!saved.taken?.[i]);
  $('cover').hidden=true;
  $('pause').hidden=false;
  tone(392);
  beginPlay();
}
function openChapterSelect(){
  if(!paused)return;
  for(let n=1;n<=CHAPTER_COUNT;n++){
    const button=$('selectChapter'+n);
    button.disabled=n>progress.unlocked;
    const saved=progress.slots[n];
    $('chapterState'+n).textContent=button.disabled?'未解锁':(saved?.complete||saved?.fifthComplete||saved?.fourthComplete)?'已通关 · 重玩':saved&&!saved.intro?'有存档':'已解锁';
  }
  $('pausePanel').hidden=true;
  $('chapterPanel').hidden=false;
  $('chapterBack').focus?.();
}
function closeChapterSelect(){
  $('chapterPanel').hidden=true;
  $('pausePanel').hidden=false;
  $('chapterSelect').focus?.();
}
function startChapterFresh(n,carry={}){
  writeGameSave({chapter:n,intro:true,...carry});
  loadChapter(n);
}
function markChapterComplete(n){
  if(progress.slots[n])progress.slots[n].complete=true;
  persistProgress();
}
function selectChapter(n){
  if(!paused||$('chapterPanel').hidden||n>progress.unlocked)return;
  manualSave();
  progress.active=n;
  persistProgress();
  const saved=progress.slots[n];
  if(saved?.complete||saved?.fifthComplete||saved?.fourthComplete)startChapterFresh(n);
  else loadChapter(n);
}
$('start').onclick=start;$('restart').onclick=()=>{if(paused)startChapterFresh(chapter);};$('resume').onclick=pause;$('pause').onclick=pause;
$('sound').onclick=()=>{muted=!muted;$('sound').textContent='♫ 声音：'+(muted?'关':'开');tone(523);};
$('continue').hidden=!progress.slots[progress.active];
$('continue').onclick=()=>loadChapter(progress.active);
$('saveNow').onclick=()=>{
  $('saveResult').textContent=manualSave()?'已保存 · 下次从本关存档点继续':'无法保存到此浏览器';
};
$('chapterSelect').onclick=openChapterSelect;
$('chapterBack').onclick=closeChapterSelect;
for(let n=1;n<=CHAPTER_COUNT;n++)$('selectChapter'+n).onclick=()=>selectChapter(n);
$('stage').addEventListener('click',e=>{if(e.target.closest('button, #touch'))return;advance();});
const fullscreenStage=$('stage');
const fullscreenButton=$('fullscreen');
let expandedGame=false;

function setGameFullscreen(active){
  expandedGame=active;
  fullscreenStage.classList.toggle('is-fullscreen',active);
  document.body?.classList.toggle('game-expanded',active);
  fullscreenButton.textContent=active?'退出全屏':'全屏';
  fullscreenButton.setAttribute?.('aria-label',active?'退出全屏':'进入全屏');
  fullscreenButton.setAttribute?.('aria-pressed',String(active));
}
fullscreenButton.onclick=()=>{
  setGameFullscreen(!expandedGame);
  fullscreenStage.focus?.({preventScroll:true});
};
window.addEventListener('keydown',e=>{
  if(e.code==='Escape'&&expandedGame){
    e.preventDefault();
    setGameFullscreen(false);
    return;
  }
  if(e.target===fullscreenButton&&(e.code==='Space'||e.code==='Enter'))return;
  if(paused&&e.code!=='Escape')return;if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)||e.key===' ')e.preventDefault();if(e.repeat)return;if(mode==='book'&&!paused&&['ArrowLeft','ArrowRight'].includes(e.code)){flipBook(e.code==='ArrowLeft'?-1:1);return;}if(e.code==='Escape'){pause();return;}if(paused)return;if((e.code==='Space'||e.key===' ')&&['story','quiz','talk'].includes(mode)){advance();return;}if(e.code==='KeyD'&&hasGiantStaffSkill()){castGiantStaff();return;}keys.add(e.code);if(e.code==='Space'||e.code==='ArrowUp'||e.code==='KeyW'||e.key===' '||e.key==='ArrowUp'||e.key?.toLowerCase()==='w')jump();if(e.code==='KeyE')interact();if(e.code==='KeyF')castTransform();if(e.code==='KeyS')handleWeatherKey();if(e.code==='KeyA')swingStaff();if(e.code==='KeyG')castCombatClones();if(e.code==='KeyH')castBinding();if(e.code==='KeyJ')togglePowerUp();if(e.code==='KeyK')castDemonSummon();});window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>{keys.clear();if(!paused&&!['cover','end','gameover','dying'].includes(mode))pause();});document.addEventListener('visibilitychange',()=>{if(document.hidden&&!paused&&!['cover','end','gameover','dying'].includes(mode))pause();});
document.querySelectorAll('[data-key]').forEach(b=>{b.addEventListener('pointerdown',e=>{e.preventDefault();if(b.hasPointerCapture&&!b.hasPointerCapture(e.pointerId)){try{b.setPointerCapture(e.pointerId);}catch{}}keys.add(b.dataset.key);if(b.dataset.key==='Space')jump();if(b.dataset.key==='KeyE')interact();if(b.dataset.key==='KeyF')castTransform();if(b.dataset.key==='KeyS')handleWeatherKey();if(b.dataset.key==='KeyA')swingStaff();if(b.dataset.key==='KeyD')castGiantStaff();if(b.dataset.key==='KeyG')castCombatClones();if(b.dataset.key==='KeyH')castBinding();});if(b.dataset.key==='Space')b.addEventListener('click',e=>{if(e.detail===0)jump();});for(const ev of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,()=>keys.delete(b.dataset.key));});
function erlangChaseActive(){
  return mode==='capture'&&erlangCapture?.caughtAt===null;
}
function jump(){
  if(chapter===7&&(['doorCross','furnaceLeap'].includes(seventhPhase)||(seventhPhase==='furnaceWalk'&&!seventhOpened)))return;
  if(chapter===7&&seventhFlights.includes(seventhPhase)){flipSeventh();return;}
  if((mode!=='play'&&!erlangChaseActive())||paused||playerFrozen()||slamActive||transformedForm?.flight)return;
  if(transformedForm?.id==='squirrel'&&nearClimbTree())return;
  if(!player.ground&&airJumpReady&&progress.skills?.doubleJump){
    airJumpReady=false;
    jumpRequestedUntil=-1;
    airFlipAt=t;
    player.vy=-465;
    scatter(player.x+12,player.y+29,24,['#fff0ad','#cbdfb7','#a5be9a'],105);
    chirp(290,700,.22,0,.09,'triangle');
    return;
  }
  jumpRequestedUntil=t+.18;
  applyJumpRequest();
}
function applyJumpRequest(){
  if(!player.ground||t>jumpRequestedUntil)return;
  jumpRequestedUntil=-1;
  if(chapter===1)scatter(player.x+12,player.y+34,12,['#d5bf8c','#81975d']);
  else emitGroundParticles('jump');
  airJumpReady=true;
  player.vy=-510;
  player.ground=false;
  noiseHit(.17,.12,850,220);
}
function update(dt){updateAmbience();
if(paused)return;
if(mode==='dying'){updateDeath(dt);return;}
updateParticles(dt);
if(mode==='play'&&chapter>=3){updateStaffWaves(dt);updateCombatClones(dt);}
if(chapter===2){updateChapterTwo(dt);return;}
if(chapter===3){updateChapterThree(dt);return;}
if(chapter===7){updateChapterSeven(dt);return;}
if(chapter>=5){updateChapterFive(dt);return;}
if(chapter===4){updateChapterFour(dt);return;}
if(mode==='coronation'){updateCoronation(dt);return;}
if(mode==='burst'){
  if(burst<1.5&&burst+dt>=1.5){
    scatter(478,383,180,['#ffe6a5','#c5b487','#8b9471','#fff6d3'],230);
    noiseHit(.075,.62,6700,950);
    noiseHit(.92,.63,380,42,.018);
    chirp(91,35,.68,.025,.22);
    for(let i=1;i<=9;i++){
      noiseHit(.07+i*.013,.24-i*.018,2500-i*185,190,i*.048);
    }
  }
  burst+=dt;if(burst>3.7)beginPlay();return;}if(mode!=='play')return;const p=player;updateRun(dt);const wasGrounded=p.ground,oldX=p.x;p.x=Math.max(0,Math.min(3430,p.x+p.vx*dt));if(!challenged&&p.x>2245){p.x=2245;if(oldX<2245)toast('先和猴群交谈，完成瀑布前的约定。');}
if(escort)moveFollowers(dt);
resolvePlayerVertical(platforms,dt);if(p.ground&&p.vx&&t>=stepAt){stepAt=t+.26;footstep();}
if(!wasGrounded&&p.ground){footstep(true);}
if(!wasGrounded&&p.ground)scatter(p.x+12,p.y+p.h,10,['#d5bf8c','#81975d']);
if((oldX<2317)!==(p.x<2317))scatter(2317,p.y+15,60,['#d4fff0','#8fcfc4','#f5f9db'],130);
applyJumpRequest();
if(p.y>600){fallAndRespawn(platforms);if(mode!=='play')return;}if(p.ground&&p.x>1540&&p.x<1790)checkpoint=1580;if(p.ground&&p.x>2525&&challenged&&!found)checkpoint=2570;for(const f of peaches){if(!f.taken&&Math.abs(p.x+12-f.x)<27&&Math.abs(p.y+17-f.y)<34){f.taken=true;healFromPeach();scatter(f.x,f.y,36,['#ffd39a','#f1a785','#f9edbd'],100);tone(740,.09);save();}}cam+=((Math.max(0,Math.min(2540,p.x-330)))-cam)*Math.min(1,dt*7);$('area').textContent=p.x<650?'花果山 · 灵石台':p.x<1550?'花果山 · 青石涧':p.x<2320?'花果山 · 飞瀑前':'水帘洞 · 别有洞天';$('counts').textContent=`仙桃 ${peaches.filter(f=>f.taken).length}/12　✦ ${score}`;$('status').textContent=escort?'目标 · 带猴群到石王座前':found?'目标 · 返回猴群，带大家入住水帘洞':challenged?'目标 · 穿过瀑布，调查洞内石碑':'目标 · 沿溪流寻找猴群';if(t>saveTime){save();saveTime=t+4;}}
function rect(x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(Math.round(x*2)/2,Math.round(y*2)/2,Math.round(w*2)/2,Math.round(h*2)/2);}
function poly(points,c){ctx.fillStyle=c;ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.fill();}
function mountain(x,y,w,h,c){poly([[x,y+h],[x+w*.12,y+h*.56],[x+w*.25,y+h*.56],[x+w*.25,y+h*.28],[x+w*.36,y+h*.28],[x+w*.36,y+h*.12],[x+w*.47,y],[x+w*.6,y+h*.06],[x+w*.6,y+h*.26],[x+w*.72,y+h*.26],[x+w*.8,y+h*.6],[x+w*.92,y+h*.6],[x+w,y+h]],c);}
// Foreground, distant ridges and the orchard share one branching pattern.
const pineBoughs=[[-47,-85,1.04],[39,-99,.96],[-37,-123,.91],[25,-137,.88],[-3,-158,1]];
function leafCrown(index,blossom){
  const colors=blossom?['#563e56','#895469','#b97588','#e398a2','#fac3b4','#fff1c9']:
    ['#133736','#195146','#2e7353','#55934e','#8cb556','#d7da7a'];
  // Unequal sprays fan out from each branch. No random choices during frames.
  for(const [i,[px,py,s]] of [[-26,-3,.68],[26,-6,.68],[6,-16,.82],[-9,-8,.98],[11,0,.74]].entries()){
    const x=px+Math.sin(index*4+i)*4,y=py+Math.cos(index+i*2)*3;
    sevenAt(x,y,s);
    poly([[-29,3],[-21,-3],[-18,-9],[-5,-12],[2,-16],[19,-13],[22,-4],[30,1],[17,7],[8,6],[1,11],[-9,7],[-22,8],[-16,5]],colors[0]);
    poly([[-27,2],[-19,-5],[-14,-11],[-1,-13],[6,-18],[16,-15],[21,-5],[29,0],[17,3],[12,1],[7,6],[-6,4],[-20,6],[-15,2]],colors[1]);
    poly([[-25,0],[-17,-8],[-11,-9],[1,-17],[16,-15],[21,-6],[26,-3],[12,-4],[7,0],[-6,-2],[-15,1]],colors[2]);
    poly([[-22,-3],[-14,-11],[-7,-11],[2,-19],[13,-17],[22,-7],[8,-10],[0,-6],[-11,-6]],colors[3]);
    poly([[-16,-9],[-6,-12],[3,-19],[13,-17],[18,-13],[9,-14],[5,-11],[-4,-10]],colors[4]);
    for(let j=0;j<11;j++){
      const u=(j*17+i*5)%42-21,v=(j*7+index*3)%14-14+Math.abs(u)*.25;
      const tint=colors[v<-10?5:j%2?3:4];
      if(blossom){
        rect(u-2,v,5,2,tint);rect(u,v-1,2,4,colors[4]);rect(u,v,1,1,colors[5]);
      }else{
        poly([[u-4,v+1],[u,v-1],[u+4,v],[u+1,v+1]],tint);
        rect(u-1,v-1,2,1,tint);
      }
    }
    ctx.restore();
  }
}
function pineTrunk(){
  const bark='#283934';
  poly([[-26,1],[-12,-9],[-6,-58],[-15,-92],[-8,-124],[-4,-159],[2,-162],[3,-119],[-3,-91],[10,-57],[6,-12],[24,1],[7,-2],[0,0],[-8,-3]],bark);
  poly([[-18,-3],[-8,-9],[-2,-54],[-11,-92],[-3,-132],[-6,-89],[8,-57],[3,-12],[15,-3],[2,-7],[-3,-3]],'#795039');
  poly([[-9,-5],[3,-48],[2,-20],[5,-10],[13,-3],[0,-9]],'#ae7b48');
  poly([[6,-55],[-9,-90],[-3,-113],[-5,-89],[9,-58]],'#bd9158');
  for(const [i,[x,y]] of pineBoughs.entries()){
    const base=[-41,-58,-91,-110,-122][i];
    const root=[2,3,-9,-6,-3][i];
    const k=(x+root)*.53;
    poly([[root-5,base],[k-4,y+17],[x-7,y],[x+1,y-6],[k+4,y+12],[root+5,base-4]],bark);
    poly([[root,base-3],[k,y+14],[x,y-2],[k+3,y+15],[root+2,base-5]],'#956744');
    poly([[k,y+15],[x*.58,y-7],[x*.55+4,y-2],[k+2,y+16]],bark);
  }
}
function tree(x,y,s=1,blossom=false,grass=true){
  if(x<-115*s||x>W+115*s)return;
  const mirror=!blossom&&Math.floor(100*s)%3===1;
  sevenAt(x,y,s,mirror?-1:1);
  artLayer('trunk',pineTrunk,138,184,69,174);
  const wind=t*1.55+y*.019;
  for(const [i,[u,v,r]] of pineBoughs.entries()){
    const phase=wind+i*.85;
    sevenAt(u+Math.sin(phase)*(1+i*.24),v+Math.cos(phase)*.55,r,1,Math.sin(phase)*.021);
    artLayer((blossom?'flowers':'needles')+i,()=>leafCrown(i,blossom),124,68,62,43);
    ctx.restore();
  }
  ctx.restore();
  if(grass)drawWindGrass(x-16*s,y,34*s);
}

function karst(x,y,w,h,shade,lit,rim){
  if(x+w<0||x-w>W)return;
  sevenAt(x,y);ctx.scale(w/100,h/200);
  poly([[-104,200],[-66,136],[-58,87],[-45,80],[-37,32],[-21,26],[-16,5],[4,0],[17,9],[26,57],[43,68],[56,134],[73,144],[103,200]],shade);
  poly([[-16,5],[4,0],[16,9],[25,57],[43,68],[53,124],[39,101],[21,95],[12,48],[5,99],[-4,115],[1,37],[-10,17]],lit);
  poly([[-43,82],[-37,32],[-21,26],[-24,51],[-34,60]],lit);
  poly([[-15,6],[4,0],[16,9],[4,7],[-3,12]],rim);
  poly([[27,61],[43,68],[47,91],[36,73]],rim);
  for(let i=0;i<5;i++){
    const u=i*11-28,v=32+(i*37)%66;
    poly([[u,v],[u+3,v-6],[u+1,v+53],[u-6,v+61]],'#0b394624');
  }
  ctx.restore();
}
function mistFalls(x,y,w,h){
  rect(x,y,w,h,lightGradient(x,y,x+w,y,[[0,'#78cfd794'],[.55,'#faffefdc'],[1,'#a6e7e891']]));
  for(let j=0;j<12;j++){
    const yy=(t*(55+j%4*15)+j*57)%h;
    rect(x+j*w/12,y+yy,w/19,Math.min(h-yy,20+j%4*11),'#edfffab0');
  }
  for(let j=0;j<6;j++)sevenOval(x+j*w/5,y+h-2+Math.sin(t*3+j)*3,w*.31,5,'#d2f8ef96');
}
function riverSurface(y,c,deep){
  rect(0,y,W,H-y,lightGradient(0,y,0,H,[[0,'#b5e6d7'],[.14,'#4ba69e'],[1,deep?'#145978':'#174b4d']]));
  for(let j=0;j<84;j++){
    const u=((j*197-c*.52+t*(9+j%8)+3000)%1100)-70;
    const v=y+((j*41)%(H-y));
    rect(u,v,6+(j*43)%54,j%3?1:2,j%3?'#a6ebdb70':'#fff5ce9c');
  }
}
function riverscape(c,scene){
  const dawn=scene==='summit',ocean=scene==='sea',temple=scene==='shore';
  const sun=dawn?714:747-c*.038;
  rect(0,0,W,H,lightGradient(0,0,0,H,[[0,dawn?'#4d6190':temple?'#507eaa':'#358abd'],[.34,dawn?'#f09772':'#a8dedc'],[.64,dawn?'#ffdc90':'#fff0b0'],[1,'#75b89b']]));
  glow(sun,130,202,'#ffdb79dd');sevenDisc(sun,130,dawn?57:34,'#fffad7');
  for(let i=0;i<7;i++){
    const x=((i*227-c*.09+t*(3+i%3)+2400)%1200)-120;
    sevenCloud(x,68+(i*71)%150,.48+i%3*.22,dawn?'#ffceaa7a':'#d1f2e77d','#fff8dfa6');
  }
  if(ocean){
    for(let j=0;j<3;j++)karst(125+j*408-c*.14,297+28*Math.sin(j*8),149,94,'#58908b','#79b4a1','#a9ceae');
    riverSurface(367,c,true);
    for(let j=0;j<23;j++)rect(sun-56+Math.sin(t*2+j)*39,368+j*7,32+j%6*8,2,'#ffefad95');
  }else{
    const shades=dawn?[['#998596','#d4998a','#efb884'],['#595f77','#918082','#dfaa73'],['#274457','#516471','#b08c6b']]:
      [['#74a7ad','#94c2b7','#d6dcac'],['#407e7c','#66a287','#acc97e'],['#215750','#37806a','#80a964']];
    for(let k=0;k<3;k++){
      const offset=c*(.07+k*.12),gap=197+51*k;
      for(let i=Math.floor(offset/gap)-1;i<(W+offset)/gap+1;i++){
        const x=i*gap-offset+k*63, y=144+k*85+Math.sin(i*5.1+k*8)*59;
        karst(x,y,184+k*40,560-y,...shades[k]);
        if(k===1&&i%2===0)mistFalls(x+12,y+23,8,202);
        if(k===2){
          sevenAt(x,y+2,.52);
          artLayer('needles0',()=>leafCrown(0,false),124,68,62,43);
          ctx.restore();
          if(temple&&i%2===0){
            poly([[x-35,y],[x+35,y],[x+23,y+20],[x-17,y+25]],shades[k][0]);
            drawPalaceTower(x,y+5,.34,2,true);
          }
        }
      }
      const fog=236+79*k;
      rect(0,fog,W,170,lightGradient(0,fog,0,fog+170,[[0,'#fffadc00'],[.52,dawn?'#ffdda960':'#f5ffe775'],[1,'#cbe1b600']]));
    }
    riverSurface(454,c,false);
  }
  for(let j=0;j<5;j++){
    const x=((t*17+280+j*24-c*.13+1300)%1300)-110,y=124+Math.abs(j-2)*10+Math.sin(t+j)*6;
    const flap=Math.sin(t*3+j)*6;
    poly([[x-12,y-flap],[x-6,y-3],[x,y],[x+5,y-4],[x+11,y-flap],[x+5,y-2],[x,y+2],[x-6,y-1]],'#28435aab');
  }
  for(let i=0;i<3;i++)lightShaft(sun+48*i,124,360,41,'#fff0b442');
}
function grotto(left,width,c){
  if(left>W||left+width<0)return;
  ctx.save();ctx.beginPath();ctx.rect(left,0,width,H);ctx.clip();
  rect(0,0,W,H,lightGradient(0,0,0,H,[[0,'#0d2330'],[.52,'#17585e'],[.8,'#3c8881'],[1,'#153332']]));
  const offset=c*.38%320;
  for(let i=-1;i<5;i++){
    const x=i*320-offset;
    glow(x+153,227,146,'#92ffe977');
    mistFalls(x+132,60,41,327);
    karst(x+12,159+34*Math.sin(i),172,356,'#123a41','#205955','#518770');
    sevenOval(x+150,392,101,4,'#b6f9d244');
    lightShaft(x+166,38,392,80,'#ceffbd62');
  }
  rect(0,0,W,62,'#102e32');
  for(let i=0;i<18;i++){
    const x=i*68-c*.72%68-12,h=76+34*Math.sin((i+Math.floor(c*.72/68))*9)+(i+Math.floor(c*.72/68))%3*21;
    poly([[x-38,49],[x+45,44],[x+46,h],[x+19,h+8],[x+5,h+66],[x-4,h+19],[x-35,h]],'#122e32');
    poly([[x+5,h+66],[x+7,h],[x+32,h-12],[x+20,h+7]],'#285145');
    rect(x-9,h-13,3,48+i%5*13,'#397252');
    for(let j=0;j<4;j++)rect(x-12+j%2*5,h+j*10,5,7,'#5b9860');
  }
  for(let i=0;i<65;i++)rect((i*103+t*6)%W,399+i%8*5,27,1,'#9fe4be55');
  sevenMotes(0,156,W,259,64,'#e2ff91',.09);
  ctx.restore();
}

function outdoorWind(){
  if(skyShot)return ['prisoner','escort','corridor','river','duel','vanguard','orchard','challenge','victory'].includes(skyShot);
  if(chapter===7)return ['out','back','battle','pillars','fall','epilogue'].includes(seventhPhase);
  if(chapter===1)return player.x<2525;
  if(chapter===2)return region==='shore'||(region==='cave'&&player.x>620);
  if(chapter===3)return thirdScene==='mountain'&&player.x>620;
  if(chapter===4)return ['clouds','escape','giant','nezha'].includes(fourthScene);
  return ['garden','gate','alchemyRoad','duel','invasion'].includes(fifthScene);
}
function drawWindGrass(x,y,width){
  const start=Math.max(0,Math.floor(-x/13)*13);
  const end=Math.min(width,W-x+13);
  for(let i=start;i<end;i+=13){
    const phase=t*2.2+(x+i)*.018;
    const lean=Math.sin(phase)*2.7+Math.sin(t*.7)*1.8;
    const h=4+Math.abs(Math.floor(x+i)%6);
    poly([[x+i-2,y],[x+i-1+lean,y-h],[x+i+1,y-2],[x+i+4+lean*.6,y-h*.68],[x+i+3,y]],'#719455');
    rect(x+i,y-1,2,1,'#b9be7e');
  }
}
// All actors share the scene's faceted silhouettes and fine pixel highlights.
// Keep only static layers. Motion, expression and costume are selected at draw time.
const artLayers=new Map();
function artLayer(key,draw,w=80,h=80,ox=40,oy=40){
  if(!document.createElement){draw();return;}
  let layer=artLayers.get(key);
  if(!layer){
    layer=document.createElement('canvas');
    const density=SCENE_SCALE*2;
    layer.width=w*density;layer.height=h*density;
    const paint=layer.getContext('2d');
    if(!paint){draw();return;}
    const stage=ctx;
    try{
      ctx=paint;
      ctx.scale(density,density);
      ctx.translate(ox,oy);
      draw();
    }finally{ctx=stage;}
    artLayers.set(key,layer);
  }
  ctx.drawImage(layer,-ox,-oy,w,h);
}
const monkeyCoats=[
  ['#75402c','#af5627','#e99132','#ffcf69'],
  ['#593638','#884b35','#bf7451','#eaae70'],
  ['#743a2b','#b45c2e','#da8740','#f8cf81'],
  ['#514855','#807978','#bab19f','#f5e6c7'],
  ['#422936','#733e38','#a55836','#e9a465']
];
const furInk='#352635';
function monkeyFace(coat,closed,crowned){
  const [shade,fur,lit,edge]=monkeyCoats[coat];
  const ink=furInk,old=coat===3,hero=coat===0;
  const skin=old?'#f0c395':'#efac72',cream=old?'#fff1cc':'#ffdaa0';
  for(const d of [-1,1]){
    sevenAt(d*10,6,d<0?1:.8,d);
    sevenOval(0,0,4.7,5.2,ink);
    sevenOval(0,0,3.8,4.3,lit);
    sevenOval(.3,.3,2.7,3,shade);
    sevenOval(.7,1,1.8,1.9,'#de825b');
    rect(0,-4,2,1,edge);
    ctx.restore();
  }
  poly([[-11,4],[-9,-2],[-5,-4],[2,-5],[9,-2],[12,4],[11,9],[13,11],[7,16],[-3,16],[-11,12],[-9,10],[-12,9]],ink);
  poly([[-10,4],[-7,-2],[-1,-4],[7,-2],[11,3],[10,9],[11,11],[6,15],[-2,15],[-9,12],[-7,10],[-10,9]],shade);
  poly([[-9,3],[-4,-3],[5,-3],[10,2],[10,10],[3,13],[-7,10],[-9,7]],fur);
  poly([[-10,6],[-8,1],[-3,-3],[5,-2],[10,1],[7,6],[-2,3],[-8,8],[-7,4]],lit);
  if(!crowned){
    if(hero){
      poly([[-9,3],[-14,-3],[-8,-2],[-10,-7],[-3,-4],[5,-10],[4,-6],[11,-7],[9,-4],[13,-2],[8,2],[4,2],[2,5],[-4,1]],ink);
      poly([[-8,2],[-11,-2],[-5,0],[-8,-5],[-2,-2],[4,-8],[2,-4],[9,-6],[7,-3],[11,-2],[3,1],[2,4],[-3,0]],lit);
      poly([[-7,-4],[-2,-2],[4,-8],[0,-1],[-3,-1]],edge);
      poly([[-9,1],[-4,-1],[2,2],[8,-3],[5,2],[2,5],[-3,2]],fur);
    }else{
      const rise=[0,2,5,1,4][coat];
      poly([[-10,3],[-7,-3],[-2,-4-rise],[0,-4],[5,-4-rise],[9,0],[3,2]],shade);
      poly([[-9,2],[-6,-2],[-3,-2-rise],[0,-2],[4,-3-rise],[8,0],[4,-1],[2,1],[-4,0]],lit);
      poly([[-7,0],[-3,-2-rise],[-3,-1],[3,-3],[-1,0]],edge);
    }
  }
  // The same eye line and tapered jaw in every costume.
  poly([[-7,5],[-4,1],[0,2],[3,5],[7,1],[10,2],[11,8],[13,11],[10,15],[6,17],[-2,16],[-6,12]],shade);
  poly([[-6,5],[-4,2],[0,3],[3,6],[7,2],[10,3],[10,8],[12,11],[9,14],[6,16],[-2,15],[-5,12]],hero?'#d46642':skin);
  poly([[-5,6],[-3,3],[0,4],[3,7],[7,3],[9,4],[10,10],[-4,10]],cream);
  poly([[-5,10],[1,9],[5,10],[9,9],[12,11],[9,14],[3,15],[-3,13]],skin);
  poly([[0,10],[9,10],[11,11],[8,13],[2,13]],cream);
  rect(4,9,2.5,1.3,shade);rect(2,12,6,1,shade);
  if(!closed)rect(1,11,1.5,1.5,shade);
  if(old){
    poly([[-9,8],[-4,11],[1,13],[6,14],[10,12],[8,17],[4,21],[0,18],[-3,18],[-7,13]],lit);
    poly([[-4,13],[2,15],[8,14],[4,19],[3,17],[1,18]],edge);
    poly([[-6,13],[3,10],[5,12],[0,12]],edge);
  }
  for(const [x,d] of [[-.5,1],[7.5,-1]]){
    sevenAt(x,7,1,d);
    if(!closed){
      rect(-1.5,-1,3,2,'#fff6d4');
      rect(-1,-1.5,2,3,ink);
      rect(-.5,-1,.7,.7,'#ffefd6');
    }else rect(-1.5,0,3,1,ink);
    if(old)poly([[-5,-1],[-2,-4],[2,-3],[2,-1],[-1,-2]],edge);
    else if(hero&&!closed)poly([[-4,-4],[-1,-3],[2,-1],[2,0],[-2,-1.5]],ink);
    ctx.restore();
  }
}

function monkeyDiadem(armored){
  const ink='#532331',gold='#ffac1c',light='#fff49d';
  for(const d of [-1,1]){
    sevenAt(1,0,1,d);
    poly([[0,-8],[5,-5],[13,-7],[11,1],[0,3]],ink);
    poly([[0,-7],[5,-4],[12,-6],[10,0],[0,1]],gold);
    rect(4,-3,7,1,light);rect(5,-1,5,1,'#ae411a');
    rect(7,-4,2,3,light);
    ctx.restore();
  }
  sevenAt(1,0);
  poly([[-6,-3],[-4,-8],[0,-13],[4,-8],[6,-3],[0,3]],ink);
  poly([[-5,-3],[-3,-8],[0,-11],[5,-3],[0,2]],gold);
  poly([[-4,-4],[0,-10],[4,-4],[0,1]],light);
  poly([[-3,-4],[0,-8],[3,-4],[0,-1]],armored?'#bb1538':'#087e78');
  rect(-1,-6,2,2,'#fff3c8');
  ctx.restore();
}
function pheasantPlume(){
  poly([[0,0],[2,-9],[6,-15],[11,-19],[20,-22],[27,-21],[33,-15],[30,-14],[31,-10],[23,-10],[20,-14],[12,-13],[6,-8],[3,1]],'#582337');
  poly([[1,-1],[4,-10],[9,-16],[17,-20],[25,-20],[31,-15],[28,-15],[30,-11],[23,-12],[20,-16],[12,-14],[6,-10],[3,-3]],'#d62236');
  poly([[3,-5],[7,-14],[15,-19],[24,-20],[18,-17],[11,-15]],'#ff8731');
  poly([[2,-3],[7,-13],[14,-17],[23,-18],[13,-15],[7,-11]],'#ffdf63');
  rect(22,-17,6,5,'#641f3c');rect(23,-16,5,3,'#298893');rect(23,-16,3,1,'#87ffce');
  rect(8,-16,2,3,'#792136');rect(15,-20,2,3,'#91222b');
}
function monkeyTunic(coat,armored){
  const [shade,fur,lit,edge]=monkeyCoats[coat],ink=furInk;
  poly([[-8,13],[7,13],[10,20],[8,27],[4,29],[-7,28],[-10,22]],ink);
  if(coat){
    poly([[-6,14],[6,14],[8,20],[7,25],[2,27],[-6,26],[-8,21]],fur);
    poly([[-3,16],[5,15],[7,20],[5,25],[0,26],[-4,23]],coat===3?edge:'#ffcb88');
    rect(-1,17,5,2,coat===3?'#fff8db':'#ffe4a7');
    rect(-8,20,3,4,shade);rect(-8,18,2,2,lit);
    return;
  }
  // Scarf and tiger pelt remain visible under the gold breastplate.
  rect(-8,15,16,9,'#c34a1d');
  poly([[-9,21],[8,21],[11,28],[4,28],[2,31],[-3,28],[-11,29]],ink);
  poly([[-8,22],[7,22],[9,27],[4,26],[2,29],[-3,27],[-10,28]],'#ffac25');
  for(const x of [-7,-2,4])poly([[x,22],[x+3,22],[x+2,26]],'#622423');
  rect(-9,20,18,3,'#16354b');rect(-6,20,12,1,'#367b82');
  if(armored){
    rect(-9,16,18,10,'#843320');
    for(const d of [-1,1]){
      sevenAt(0,0,1,d);
      for(const h of [16,19,22]){
        poly([[0,h],[8,h-2],[8,h+1],[0,h+3]],'#ee8419');
        poly([[0,h],[8,h-2],[8,h-1],[0,h+2]],'#ffde56');
      }
      poly([[5,14],[10,12],[16,14],[13,17],[15,20],[9,23],[5,21]],ink);
      poly([[7,15],[10,13],[14,14],[11,17],[14,19],[9,22],[6,20]],'#f9a023');
      poly([[6,17],[9,13],[14,14],[10,15],[8,17]],'#fff7a2');
      rect(9,17,3,3,'#9e3619');rect(9,17,2,2,'#ffda5b');
      ctx.restore();
    }
    rect(-9,24,18,3,'#8c1430');rect(-8,24,16,1,'#ef3c26');
  }
  const belt=armored?23:20;
  rect(-2,belt,6,4,'#ffde68');rect(-1,belt+1,4,2,'#087879');rect(0,belt+1,2,1,'#85fdd6');
  poly([[-10,13],[10,13],[8,17],[1,20],[-10,17]],'#771e30');
  poly([[-9,14],[10,14],[6,17],[1,19],[-8,16]],'#f43124');
  rect(-7,15,8,1,'#ff8c3d');
}
function monkeyTail(coat){
  const [shade,fur,lit]=monkeyCoats[coat];
  poly([[2,-2],[-8,-2],[-13,-5],[-17,-11],[-16,-16],[-12,-19],[-6,-19],[-3,-16],[-3,-11],[-6,-8],[-10,-8],[-12,-11],[-10,-14],[-8,-13],[-8,-14],[-11,-14],[-13,-12],[-11,-8],[-6,-6],[2,-6]],furInk);
  poly([[2,-3],[-8,-3],[-12,-6],[-16,-11],[-15,-15],[-12,-18],[-6,-18],[-4,-16],[-4,-11],[-6,-9],[-10,-9],[-11,-11],[-9,-13],[-9,-11],[-7,-12],[-7,-15],[-11,-15],[-14,-12],[-12,-8],[-6,-5],[2,-5]],fur);
  rect(-12,-18,6,1,lit);rect(-15,-15,2,3,lit);rect(-10,-4,4,1,shade);
}

function monkey(x,y,face=1,walk=false,scale=1,crown=false,armored=false,pose={}){
  const troop=pose.troop||0,coat=troop?1+(troop-1)%4:0;
  armored=armored&&!troop&&!armorConfiscated;
  const crowned=armored||crown;
  const [shade,fur,lit,edge]=monkeyCoats[coat];
  const foot=troop?36:33,air=pose.air??0,sprint=pose.sprint;
  const phase=t*(sprint?21:14)+troop*.89;
  const pace=air?0:pose.stride??(walk?1:0);
  const step=Math.sin(phase)*pace, lift=Math.abs(step)*(sprint?2:1);
  const idle=pose.sleep?0:Math.sin(t*3+troop)*.46;
  sevenAt(x,y,scale,face);
  sevenAt(-6,28-lift,1,1,Math.sin(t*4+troop)*.12+(sprint?-.57:0)+air*.21);
  artLayer('tail'+coat,()=>monkeyTail(coat));
  ctx.restore();
  for(const d of [-1,1]){
    const hip=d*4, swing=d*step;
    const toe=pose.seated?d*8:hip+swing*(sprint?10:6)+air*d*3;
    const sole=foot+(pose.seated?2:0)-Math.max(0,d*Math.cos(phase))*pace*(sprint?6:3)-Math.abs(air)*(d>0?4:2);
    const knee=(hip+toe)*.5+2+Math.max(0,swing)*2;
    poly([[hip-4,22-lift],[hip+4,22-lift],[knee+4,sole-6],[toe+3,sole-4],[toe+6,sole-3],[toe+6,sole],[toe-4,sole],[toe-4,sole-4],[knee-4,sole-6]],furInk);
    poly([[hip-3,24-lift],[hip+3,24-lift],[knee+2,sole-6],[toe+2,sole-4],[toe-2,sole-4]],armored?'#267184':troop?fur:'#93312a');
    rect(toe-3,sole-5,6,2,armored?'#ca6421':shade);
    rect(toe-3,sole-3,8,2,armored?'#ffc034':troop?lit:'#f69a50');
    rect(toe+1,sole-3,3,1,armored?'#fff7ad':edge);
  }
  ctx.translate(0,24-lift);ctx.rotate((pose.lean??0)*face);ctx.translate(0,-24);
  if(!troop){
    const end=-21-pace*7;
    const flutter=Math.sin(t*7)*2;
    poly([[-5,14],[-14,15+flutter],[end,12+flutter],[end+4,17+flutter],[end-1,21+flutter],[-13,20],[-5,18]],'#8c1532');
    poly([[-7,15],[-16,16+flutter],[end,13+flutter],[end+5,18+flutter],[-14,18]],'#ff4125');
    rect(-13,14,5,2,'#ff8e43');
  }
  artLayer('coat'+(armored?'gold':coat),()=>monkeyTunic(coat,armored));
  ctx.translate(sprint?2:0,idle);ctx.rotate(air*.08);
  if(armored)for(const d of [-1,1]){
    sevenAt(1,-6,1,d,Math.sin(t*4+d)*.09+step*.06);
    artLayer('plume',pheasantPlume);
    ctx.restore();
  }
  const closed=!!pose.sleep||(t+.71*troop)%4.1>4;
  ctx.scale(.94,1);
  artLayer('head'+coat+closed+crowned,()=>monkeyFace(coat,closed,crowned));
  if(crowned)artLayer('crown'+armored,()=>monkeyDiadem(armored));
  ctx.restore();
}

function drawTroopMember(x,floor,face,walk,scale,troop){
  monkey(x,floor-36*scale,face,walk,scale,false,false,{troop});
}
const GIANT_BODY_SCALE=1.76;
function drawPlayerMonkey(x,y,face,walk,scale=1,crown=false,armored=false){
  if(powerUpActive()){y-=33*(GIANT_BODY_SCALE-1)*scale;scale*=GIANT_BODY_SCALE;}
  const comboFlip=combo===4&&t-swingAt<staffMoves[3].time;
  const spin=comboFlip?(t-swingAt)/staffMoves[3].time:(t-airFlipAt)/.36;
  const live=mode==='play'||erlangChaseActive();
  const stride=walk?Math.min(1,Math.abs(player.vx)/170):0;
  const air=live&&!player.ground?Math.max(-1,Math.min(1,player.vy/300)):0;
  const attackAge=(t-swingAt)/.34;
  const strike=live&&armored&&combo>0&&attackAge>=0&&attackAge<1?Math.sin(Math.PI*attackAge):0;
  const lift=live&&slamActive?heavenEase((t-swingAt)/(slamGiant?GIANT_STAFF_WINDUP:SLAM_WINDUP)):0;
  const slamSwing=live&&slamActive?staffSlamSwing():0;
  const sprint=live&&walk&&Math.abs(player.vx)>=SPRINT_SPEED;
  const pose={stride,sprint,air,lean:face*((sprint?.19:0)+air*-.12+strike*.2-lift*.17+slamSwing*.43)};
  if(!live||spin>=1||(!comboFlip&&player.ground)){
    monkey(x,y,face,walk,scale,crown,armored,pose);
    return;
  }
  ctx.save();
  ctx.translate(x,y+17*scale);
  ctx.rotate(heavenEase(spin)*Math.PI*2*(comboFlip?swingFacing:face));
  monkey(0,-17*scale,face,false,scale,crown,armored,{air:-1});
  ctx.restore();
}
// Offset the drawing only. Camera motion and moving platforms never enter the phase.
function peachLift(time){return 3*Math.sin(time*Math.PI/2.7);}
function peach(x,y,floating=true){
  if(floating&&(x<-30||x>W+30))return;
  sevenAt(x,y+(floating?peachLift(t):0));
  if(floating)glow(0,0,21,'#ffe5906b');
  poly([[-9,0],[-7,-6],[-2,-8],[1,-6],[6,-7],[9,-3],[8,3],[4,6],[0,9],[-6,6]],'#a14350');
  poly([[-8,-1],[-6,-5],[-2,-7],[1,-5],[6,-6],[8,-2],[6,3],[0,7],[-6,4]],'#ff9077');
  poly([[-7,0],[-5,-5],[-2,-6],[0,-4],[1,2],[4,-4],[7,-4],[5,2],[0,6],[-4,4]],'#ffdc96');
  rect(-5,-3,3,3,'#fffece');
  poly([[-1,-5],[-7,-8],[-10,-12],[-3,-11],[0,-7],[5,-12],[11,-11],[5,-7]],'#2d7450');
  poly([[1,-7],[5,-12],[11,-11],[5,-10]],'#a8dd56');
  ctx.restore();
}

function lightGradient(x0,y0,x1,y1,stops){
  const gradient=ctx.createLinearGradient(x0,y0,x1,y1);
  for(const [at,color] of stops)gradient.addColorStop(at,color);
  return gradient;
}
function glow(x,y,r,color){
  if(x+r<0||x-r>W||y+r<0||y-r>H)return;
  const g=ctx.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);
  g.addColorStop(1,color.slice(0,7)+'00');
  rect(x-r,y-r,r*2,r*2,g);
}
function lightShaft(x,y,length,spread,color){
  const end=x-length*.37;
  const g=lightGradient(x,y,end,y+length,[[0,color],[.58,color.slice(0,7)+'14'],[1,color.slice(0,7)+'00']]);
  poly([[x-7,y],[x+7,y],[end+spread,y+length],[end-spread,y+length]],g);
}
function contactShadow(x,y,width=26,sunlit=false){
  if(x+width<0||x-width>W)return;
  const left=x-width*(sunlit?1.35:.6);
  const right=x+width*.44;
  const g=lightGradient(left,y,right,y,[[0,'#14262400'],[.75,'#14262466'],[1,'#14262422']]);
  poly([[x-width*.24,y-1],[right,y],[x+width*.22,y+4],[left,y+7],[left+width*.15,y+3]],g);
}
function drawBackground(){
  const c=(['cover','story','burst'].includes(mode)||mode==='quiz'&&!activeQuiz?.final&&!activeQuiz?.next||mode==='voyage')?0:cam;
  const sunX=741-c*.018;
  rect(0,0,W,H,lightGradient(0,0,0,H,[[0,'#519fcd'],[.38,'#a9dae1'],[.68,'#f5eac4'],[1,'#b1cbbb']]));
  glow(sunX,87,173,'#fff1baca');
  poly([[sunX-24,77],[sunX-11,64],[sunX+11,64],[sunX+24,77],
    [sunX+24,97],[sunX+11,110],[sunX-11,110],[sunX-24,97]],'#fff9d6');
  for(let i=0;i<7;i++){
    const x=((i*203+t*(2+i%3)-c*.065)%1250+1250)%1250-140;
    const y=112+i%3*51;
    rect(x,y,105,5,'#fffbeb9c');
    rect(x+18,y-6,55,6,'#fffbebad');
    rect(x+31,y+5,66,2,'#a4cdd683');
  }
  const ranges=[
    [110,285,.08,'#8dafad','#bbcec2'],
    [180,295,.17,'#689990','#8db8a1'],
    [257,290,.28,'#447968','#669b7f']
  ];
  for(const [base,spacing,parallax,shade,lit] of ranges){
    const offset=c*parallax;
    for(let i=Math.floor(offset/spacing)-1;i<=Math.floor((W+offset)/spacing);i++){
      const x=i*spacing-offset,y=base+Math.sin(i*2)*33,w=390,h=340;
      mountain(x,y,w,h,shade);
      poly([[x+w*.47,y],[x+w*.60,y+h*.06],[x+w*.60,y+h*.26],
        [x+w*.72,y+h*.26],[x+w*.80,y+h*.60],[x+w*.92,y+h*.60],
        [x+w,y+h],[x+w*.58,y+h],[x+w*.65,y+h*.60],[x+w*.52,y+h*.35]],lit);
    }
    rect(0,base+65,W,175,lightGradient(0,base+65,0,base+240,[[0,'#f1f4ce00'],[.64,'#f1f4ce38'],[1,'#f1f4ce00']]));
  }
  for(let i=0;i<3;i++)lightShaft(sunX+24+i*65,85,355,38+i*4,'#fff3c637');
  return c;
}
function drawCover(){
  riverscape(0,'summit');
  for(const d of [-1,1]){
    sevenAt(480,0,1,d);
    karst(430,109,286,482,'#112d35','#25514c','#809256');
    karst(300,273,169,315,'#133438','#286050','#92a262');
    mistFalls(288,287,30,235);
    tree(409,392,1.36);
    poly([[146,540],[244,448],[352,424],[364,389],[480,363],[480,540]],'#102e30');
    for(let i=0;i<5;i++)sevenPine(263+52*i,455-i*13,.72+i*.13);
    ctx.restore();
  }
  poly([[107,283],[234,283],[211,311],[197,372],[132,355]],'#163432');
  drawPalaceTower(172,281,.54,2);
  if(mode==='cover'){
    sevenMotes(72,243,823,285,74,'#ffe79a',.10);
    return;
  }
  glow(478,377,132,'#ffcf617a');
  poly([[303,540],[368,483],[389,440],[420,431],[431,417],[527,417],[546,448],[585,460],[645,540]],'#1a3434');
  poly([[478,540],[511,436],[527,418],[550,453],[585,460],[530,470]],'#395348');
  for(let i=0;i<17;i++)rect(412+i*8,421+Math.abs(i-8)*.7,11,5,i%3?'#809849':'#c7b75f');
  drawWindGrass(422,420,117);
  if(mode!=='burst'||burst<1.5){
    poly([[453,419],[436,384],[443,350],[463,330],[488,328],[509,343],[520,384],[504,420]],'#475d58');
    poly([[449,385],[457,349],[478,333],[494,338],[509,367],[489,410],[467,417]],'#708473');
    poly([[460,336],[489,328],[509,343],[515,361],[490,344],[475,347]],'#ffe49a');
    poly([[509,343],[520,384],[504,420],[493,418],[506,382],[500,352]],'#c29e61');
    poly([[478,331],[472,362],[489,378],[474,411],[481,379],[463,364]],'#ffdb73');
    poly([[468,364],[454,374],[446,395],[459,375]],'#ffd36d');
    glow(479,370,45,'#ffe28078');
  }else monkey(478,Math.min(374,250+(burst-1.5)*90),1,false,1.4);
  sevenMotes(80,232,803,280,64,'#fff29a',.096);
  if(mode==='burst')rect(0,0,W,H,'rgba(255,242,189,'+Math.max(0,1-Math.abs(burst-1.5)*3)+')');
}
function drawWorld(){
  const c=cam,cave=2525-c;
  if(cave>0)riverscape(c,'hills');
  for(let i=1;i<8;i++){
    const x=i*295;
    const floor=platforms.find(p=>x>=p.x+9&&x<p.x+p.w-9);
    if(floor)tree(x-c,floor.y,.8+i%3*.22);
  }
  grotto(cave,1010,c);
  if(cave<W+220){
    karst(cave-110,12,192,548,'#143739','#285149','#62905c');
    mistFalls(cave-230,0,62,441);
    for(let i=0;i<3;i++)sevenPine(cave+9+i*20,432,.92-i*.07);
    poly([[cave-64,0],[cave+204,0],[cave+112,119],[cave+52,167],[cave-25,317]],'#11383a');
    for(let j=0;j<8;j++){
      const x=cave+18*j,h=115+63*Math.sin(j*.62);
      rect(x,12,3,h,'#286543');
      for(let k=0;k<7;k++)rect(x-6+k%2*7,h-k*10,8,8,k%2?'#609747':'#428048');
    }
  }
  for(const f of platforms)drawSurfaceFloor(f,c,'stone');

for(let i=0;i<9;i++){
  const worldX=i*295;
  const floor=platforms.find(p=>worldX>=p.x+9&&worldX<p.x+p.w-9);
  if(floor)contactShadow(worldX-c,floor.y,Math.min(61,worldX-floor.x)/1.35,true);
}
rect(2005-c,411,7,41,'#543729');
rect(1973-c,399,71,21,'#634532');rect(1976-c,401,65,16,'#d6b679');
ctx.fillStyle='#304b35';ctx.font='10px serif';ctx.fillText('水帘洞 →',1984-c,413);
for(const [i,follower] of followers.entries()){
  if(follower.ground)contactShadow(follower.x-c,follower.y+34,21,follower.x<2525);
  drawTroopMember(follower.x-c,follower.y+34,escort?follower.face:i%2?-1:1,follower.ground&&follower.moving,.85,i+1);
}
if(!challenged){
  for(let i=0;i<14;i++)rect(2250-c,280+i*10,2,4,'#f3d991');
}
drawStoneFurniture(c);

rect(2670-c,404,54,12,'#7b8660');rect(2680-c,414,9,18,'#7b8660');rect(2706-c,414,9,18,'#7b8660');rect(2760-c,416,25,16,'#7b8660');
peaches.filter(p=>!p.taken).forEach(p=>peach(p.x-c,p.y));if(seatedAt!==null){
  const x=THRONE_X-c;
  monkey(x,379,1,false,1,true,false,{seated:true});
}else{
  if(player.ground)contactShadow(player.x+12-c,player.y+player.h,25,player.x<2525);
  drawPlayerMonkey(player.x+12-c,player.y+1,player.face,player.ground&&!!player.vx,1,mode==='coronation');
}
const fx=2280-c;
glow(fx+43,435,83,'#dcfff24c');
rect(fx,0,75,458,lightGradient(fx,0,fx+75,0,[[0,'#74aeb46c'],[.7,'#bee9dfa9'],[1,'#edfff6bb']]));for(let i=0;i<15;i++){const yy=(t*190+i*47)%450;rect(fx+i%6*13,yy,4,29+i%4*15,'#d3efda99');}for(let i=0;i<18;i++){const a=i*2.3;rect(fx+37+Math.sin(a+t)*48,451+Math.cos(a+t*2)*13,5,4,'#e1edce99');}if(player.x>2090&&player.x<2350&&!found){ctx.fillStyle='#f1e1ac';ctx.font='13px sans-serif';ctx.fillText('向右跃入水帘 →',2100-c,300);}if(mode==='play'){let label='';let x=0;if(player.x>1780&&player.x<2070){label='[ E ] '+(found?'告诉猴群你的发现':'与猴群交谈');x=1880;}if(player.x>3210&&(!found||escort)){label=escort?'[ E ] 石王座':'[ E ] 读石碑';x=3280;}if(label){ctx.textAlign='center';ctx.font='13px sans-serif';ctx.fillStyle='#f5deb0';ctx.fillText(label,x-c,306);ctx.textAlign='left';}}}
function moveFollowers(dt){
  followers.forEach((follower,i)=>{
    const target=Math.max(1810,player.x-42-i*42);
    const current=platforms.findIndex(p=>follower.x>=p.x&&follower.x<p.x+p.w);
    const direction=Math.sign(target-follower.x);
    if(follower.ground&&current>=0&&direction){
      const platform=platforms[current];
      const next=platforms[current+direction];
      const edge=direction>0?platform.x+platform.w:platform.x;
      if(next&&direction*(target-edge)>=0&&Math.abs(edge-follower.x)<19){
        follower.face=direction;
        follower.landing=next.x+next.w/2;
        follower.vy=-510;
        follower.ground=false;
      }
    }
    const goal=follower.landing??target;
    const gap=goal-follower.x;
    follower.moving=Math.abs(gap)>1;
    if(follower.moving)follower.face=Math.sign(gap);
    follower.x+=Math.sign(gap)*Math.min(Math.abs(gap),205*dt);
    const oldBottom=follower.y+34;
    follower.vy+=1170*dt;
    follower.y+=follower.vy*dt;
    follower.ground=false;
    for(const platform of platforms){
      if(follower.x<platform.x||follower.x>=platform.x+platform.w)continue;
      if(follower.vy>=0&&oldBottom<=platform.y+3&&follower.y+34>=platform.y){
        follower.y=platform.y-34;
        follower.vy=0;
        follower.ground=true;
        follower.landing=null;
        break;
      }
    }
  });
}

function drawStoneFurniture(camera){
  for(const x of [2810,2870]){
    const top=x-camera;
    rect(top+5,412,6,20,'#526750');
    rect(top+32,412,6,20,'#526750');
    rect(top,406,44,10,'#879477');
    rect(top,406,44,3,'#a7ab87');
  }
  drawThirdThrone(THRONE_X-camera,432,'#597367','#a5ba8e');
  const tablet=3296-camera;
  glow(tablet,386,68,'#d6ff9150');
  poly([[tablet-36,432],[tablet-30,352],[tablet-15,338],[tablet+19,342],[tablet+33,354],[tablet+36,432]],'#2d4842');
  rect(tablet-29,350,58,82,'#9baa79');rect(tablet-28,352,56,2,'#dee4a0');
  rect(tablet-35,427,70,5,'#687b52');rect(tablet+21,407,4,11,'#a24a31');
  ctx.fillStyle='#1d4138';ctx.font='bold 12px serif';
  for(let i=0;i<5;i++){
    ctx.fillText('水帘洞洞天'[i],tablet-16,367+i*13);
    ctx.fillText('花果山福地'[i],tablet+4,367+i*13);
  }
}

function makeNoise(){
  if(noiseBuffer)return noiseBuffer;
  noiseBuffer=audio.createBuffer(1,audio.sampleRate*2,audio.sampleRate);
  const samples=noiseBuffer.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
  return noiseBuffer;
}
let gameAudioBus;
function gameAudioOutput(){
  if(!gameAudioBus&&audio.createDynamicsCompressor){
    gameAudioBus=audio.createDynamicsCompressor();
    gameAudioBus.threshold.value=-13;
    gameAudioBus.knee.value=14;
    gameAudioBus.ratio.value=4;
    gameAudioBus.attack.value=.003;
    gameAudioBus.release.value=.14;
    gameAudioBus.connect(audio.destination);
  }
  return gameAudioBus??audio.destination;
}
function noiseHit(duration,volume,frequency,endFrequency=frequency,delay=0,output=null,attack=.015){
  if(muted||!audio||audio.state!=='running')return;
  const source=audio.createBufferSource();
  source.buffer=makeNoise();
  const filter=audio.createBiquadFilter();
  filter.type='lowpass';
  const now=audio.currentTime+delay;
  filter.frequency.setValueAtTime(frequency,now);
  filter.frequency.exponentialRampToValueAtTime(endFrequency,now+duration);
  const gain=audio.createGain();
  gain.gain.setValueAtTime(.001,now);
  gain.gain.linearRampToValueAtTime(volume,now+Math.min(attack,duration*.8));
  gain.gain.exponentialRampToValueAtTime(.001,now+duration);
  source.connect(filter).connect(gain).connect(output??gameAudioOutput());
  source.start(now,Math.random());
  source.stop(now+duration);
}
function footstep(landing=false){
  noiseHit(landing?.14:.095,landing?.19:.12,420+Math.random()*330,130);
}
function chirp(from,to,duration,delay,volume,type='sine',output=null){
  if(muted||!audio||audio.state!=='running')return;
  const now=audio.currentTime+delay;
  const voice=audio.createOscillator();
  const gain=audio.createGain();
  voice.type=type;
  voice.frequency.setValueAtTime(from,now);
  voice.frequency.exponentialRampToValueAtTime(to,now+duration);
  gain.gain.setValueAtTime(.001,now);
  gain.gain.linearRampToValueAtTime(volume,now+duration*.24);
  gain.gain.exponentialRampToValueAtTime(.001,now+duration);
  voice.connect(gain).connect(output??gameAudioOutput());
  voice.start(now);
  voice.stop(now+duration);
}
function playWeaponWhoosh(weight=1){
  if(muted||!audio||audio.state!=='running')return;
  const now=audio.currentTime;
  const duration=.14+Math.min(2,weight)*.035;
  // A fast pressure pulse followed by the thin hiss at the weapon's tip.
  for(const [index,delay] of [0,.026].entries()){
    const source=audio.createBufferSource();
    source.buffer=makeNoise();
    const filter=audio.createBiquadFilter();
    filter.type='bandpass';
    filter.Q.value=index?1.05:.85;
    const onset=now+delay;
    filter.frequency.setValueAtTime(index?4200:1250+weight*190,onset);
    filter.frequency.exponentialRampToValueAtTime(index?1750:260,onset+duration);
    const gain=audio.createGain();
    gain.gain.setValueAtTime(.001,onset);
    gain.gain.exponentialRampToValueAtTime(index?.085:.25+weight*.035,onset+.014);
    gain.gain.exponentialRampToValueAtTime(.025,onset+duration*.55);
    gain.gain.exponentialRampToValueAtTime(.001,onset+duration);
    source.connect(filter).connect(gain).connect(gameAudioOutput());
    source.start(onset,index*.21);
    source.stop(onset+duration+.01);
  }
}
function playStaffSwing(stage){playWeaponWhoosh(stage/3);}
function playStaffContact(heavy,critical){
  noiseHit(.09,.27,critical?4500:2600,360);
  noiseHit(heavy?.29:.17,heavy?.32:.22,920,85,.012);
  chirp(heavy?132:176,heavy?39:69,.16,.006,.14,'triangle');
  if(critical)chirp(1260,520,.22,.012,.08,'triangle');
}
function playEnemyStrike(kind){
  switch(kind){
    case 'shrimp':
      noiseHit(.14,.19,5200,720);
      chirp(590,250,.11,.018,.065,'triangle');
      break;
    case 'crab':
      noiseHit(.08,.23,4300,670);
      noiseHit(.12,.19,2900,320,.047);
      chirp(155,70,.16,.02,.10,'triangle');
      break;
    case 'ghost':
    case 'warden':
      noiseHit(.22,.21,kind==='warden'?1500:2800,190);
      chirp(kind==='warden'?106:194,62,.19,0,.11,'triangle');
      break;
    default:
      noiseHit(.18,.18,5100,550);
      chirp(kind==='ice'?1040:kind==='wood'?265:640,180,.17,.015,.09,'triangle');
  }
}
function playErlangSkillCue(kind,giant){
  switch(kind){
    case 'grow':
    case 'shrink':
      chirp(kind==='grow'?64:178,kind==='grow'?173:62,.59,0,.16,'triangle');
      noiseHit(.49,.17,1450,210);
      break;
    case 'tiger':
      chirp(112,45,.43,0,.17,'sawtooth');
      noiseHit(.33,.18,1400,195,.08);
      break;
    case 'horse':
      chirp(510,225,.37,0,.13,'triangle');
      for(let i=0;i<3;i++)noiseHit(.095,.14,720,124,.12+i*.14);
      break;
    case 'clones':
    case 'summon':
      [294,392,588].forEach((note,i)=>chirp(note,note*1.5,.34,i*.13,.105,'triangle'));
      noiseHit(.35,.12,3600,530,.16);
      break;
    case 'slam':
      chirp(giant?98:155,46,.57,0,.19,'triangle');
      noiseHit(.34,.16,1550,260);
      break;
    default:
      noiseHit(.18,.18,kind==='thrust'?6900:4700,420);
      chirp(giant?150:310,83,.21,.025,.10,'triangle');
  }
}
function chatter(){
  for(let i=0;i<6;i++)chirp(230+Math.random()*150,120+Math.random()*190,.09+i%2*.07,i*.13,.035,'triangle');
}
// Music follows the live opponent. A route can also contain ordinary guards,
// a challenge dialogue, or a reward pickup with no boss left to fight.
function activeBossScore(){
  if(mode!=='play'||paused||muted||health<=0)return null;
  if(chapter===4){
    if(fourthScene==='escape'&&heavenBossEngaged&&heavenGuards.at(-1)?.hp>0)return 'heaven';
    if(fourthScene==='giant'&&giantBoss?.hp>0)return 'giant';
    if(fourthScene==='nezha'&&!fourthLootSequence&&nezhaBoss?.hp>0)return 'nezha';
  }
  if(chapter===5&&fifthScene==='invasion'&&!mansionLoot&&invasionEnemies.some(enemy=>enemy.hp>0))
    return armyGroupIndex()===2?'kings':'stars';
  if(chapter===6&&fifthScene==='duel'&&erlangBoss?.hp>0&&!erlangBoss.playerReachedThreshold)return 'erlang';
  if(chapter===7&&seventhPhase==='battle'&&seventhRingAt===null){
    const boss=seventhEnemies.at(-1);
    if(boss?.engaged&&boss.hp>LINGGUAN_STALEMATE_HP&&seventhEnemies.every(enemy=>enemy===boss||enemy.hp<=0))
      return 'lingguan';
  }
  return null;
}

// Shots override the route beneath a cutscene (for instance, the court
// flashback while the chapter's saved location is still the furnace).
const shotAmbience={
  alliance:'cave',edict:'cave',flag:'cave',return:'cave',refusal:'cave',
  challenge:'field',victory:'field',vanguard:'field',duel:'field',river:'field',
  orchard:'garden',arrival:'banquet',scout:'banquet',imprison:'furnace',consult:'furnace',
  prisoner:'clouds',escort:'clouds',corridor:'clouds'
};
function ambientScene(){
  if(muted||paused||['cover','end','dying','gameover'].includes(mode))return null;
  if(mode==='voyage')return 'coast';
  if(chapter===3&&thirdDream){
    return mode==='underworldDescent'&&t-underworldDescentAt>1.6?'underworld':'field';
  }
  if(skyShot)return shotAmbience[skyShot]??'court';
  if(chapter===7){
    if(seventhShot==='report'||seventhShot==='order')return 'court';
    if(seventhShot==='temple')return 'hall';
    if(seventhShot==='execution'||seventhShot==='journey')return 'clouds';
    if(seventhPhase==='execution'||seventhRooms.includes(seventhPhase))return 'furnace';
    if(seventhFlights.includes(seventhPhase)||seventhPhase==='pillars')return 'flight';
    if(seventhPhase==='feast')return 'banquet';
    if(seventhPhase==='embers')return seventhImpact?'furnace':'field';
    if(seventhPhase==='fall')return seventhImpact?'field':'flight';
    if(['seal','epilogue'].includes(seventhPhase))return 'field';
    return 'clouds';
  }
  const scene=pauseScene();
  if(['escape','gate','alchemyRoad'].includes(scene))return 'clouds';
  if(['giant','nezha','invasion','duel'].includes(scene))return 'field';
  return scene;
}

// Each layer has a filter cutoff (Hz) and gain. A separate clock per
// texture keeps gusts, bird calls, surf and crackling from falling in sync.
const ambientLayers={
  stream:[2450,.031], wind:[430,.043], trees:[3200,.009], falls:[1150,.082],
  surf:[800,.044], deep:[320,.068], embers:[540,.048], draft:[470,.022],
  sky:[680,.048], rush:[940,.078], rain:[6200,.027]
};
const soundscapes={
  mountain:['stream','wind','trees','birds'], cave:['falls','drops'], bridge:['falls','stream','drops'],
  coast:['wind','surf'], shore:['wind','trees','birds'], hall:['draft','wood'],
  sea:['deep','bubbles'], palace:['deep','bubbles','drops'],
  underworld:['embers','lava'], tribunal:['draft','lava'],
  clouds:['sky','banner'], stable:['draft','hooves'], field:['wind','trees'],
  garden:['draft','trees','petals'], court:['draft','banner'], banquet:['draft','cups'],
  alchemy:['draft','fire'], furnace:['embers','fire'], flight:['rush']
};
let environment=null;
function fadeChannel(channel,seconds){
  const now=audio.currentTime;
  channel.output.gain.setTargetAtTime(0,now,seconds/6);
  for(const layer of channel.layers??[])layer.source?.stop(now+seconds);
}
function startEnvironment(scene,raining){
  const output=audio.createGain();
  output.gain.value=0;
  output.connect(gameAudioOutput());
  const layers=[];
  const textures=raining?[...soundscapes[scene],'rain']:soundscapes[scene];
  for(const name of textures){
    const layer={name,next:t+.35+Math.random()*1.5};
    layers.push(layer);
    const params=ambientLayers[name];
    if(!params)continue;
    const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();
    source.buffer=makeNoise();
    source.loop=true;
    source.playbackRate.value=.88+Math.random()*.2;
    filter.type='lowpass';
    filter.frequency.value=params[0];
    gain.gain.value=params[1];
    source.connect(filter).connect(gain).connect(output);
    source.start(audio.currentTime,Math.random()*1.9);
    Object.assign(layer,{source,filter,gain,phase:Math.random()*6});
  }
  return {scene,raining,output,layers,next:t};
}
function ambientEvent(name,scene,out){
  const noise=(length,level,from,to,delay=0,attack=.012)=>noiseHit(length,level,from,to,delay,out,attack);
  const call=(from,to,length,delay,level)=>chirp(from,to,length,delay,level,'sine',out);
  const random=(min,max)=>min+Math.random()*(max-min);
  switch(name){
    case 'birds':{
      const pitch=random(1640,2480);
      for(let i=0,count=Math.random()<.5?2:4;i<count;i++){
        const f=pitch*random(.94,1.12),at=i*.155;
        call(f,f*1.37,.075,at,.018);
        call(f*1.37,f*random(.74,1.12),.09,at+.056,.014);
      }
      return random(3.8,8.8);
    }
    case 'drops':{
      const f=random(540,1020);
      call(f,f*1.62,.09,0,.024);
      call(f,f*1.6,.15,.14,.007);
      return random(1.4,4.6);
    }
    case 'bubbles':
    case 'stream':{
      const submerged=name==='bubbles';
      for(let i=0;i<4;i++){
        const f=submerged?random(145,440):random(480,1180);
        call(f,f*random(1.5,2.2),submerged ? .12 : .045,i*random(.06,.15),submerged ? .022 : .005);
      }
      return submerged?random(.65,2.1):random(.24,.65);
    }
    case 'lava':
      noise(.68,.16,350,62,0,.1);call(105,42,.41,.08,.052);
      noise(.16,.06,2300,190,.28);
      return random(.85,2.7);
    case 'fire':
      noise(.82,scene==='furnace' ? .099 : .046,820,280,0,.21);
      for(let i=0;i<4;i++)noise(random(.03,.09),random(.026,.057),random(2200,5300),510,random(0,.63),.003);
      return random(.38,.94);
    case 'hooves':
      for(const delay of [0,.19]){
        noise(.13,.18,800,160,delay);call(147,67,.09,delay,.052);
      }
      noise(.63,.065,1740,350,.55,.14);
      return random(3.2,6.7);
    case 'wood':
      noise(.48,.067,540,195,0,.14);noise(.1,.047,1170,210,.31);
      return random(5,10);
    case 'cups':{
      const f=random(2150,2750);
      noise(.052,.038,5200,680);call(f,f*.99,.17,0,.011);call(f*1.56,f*1.54,.12,0,.005);
      return random(4,8);
    }
    case 'banner':
      for(const delay of [0,.09,.27])noise(.19,.036,1520,330,delay,.047);
      return random(3,7);
    case 'surf':
      noise(3.3,.13,830,2600,0,1.32);noise(2.1,.041,3700,740,1.22,.44);
      return random(3.5,5.7);
    case 'petals':
      for(let i=0;i<6;i++)noise(random(.09,.28),.017,5100,1600,random(0,.9),.055);
      return random(1.7,4.5);
    case 'trees':
      noise(2.8,.032,1700,4300,0,1.13);
      return random(3,7);
  }
}
function updateEnvironment(scene,inBattle){
  const raining=!!scene&&isNoonRain();
  if(environment&&(environment.scene!==scene||environment.raining!==raining)){
    fadeChannel(environment,scene ? .46 : .08);
    environment=null;
  }
  if(!scene)return;
  environment??=startEnvironment(scene,raining);
  const mix=environment;
  if(t<mix.next)return;
  mix.next=t+.09;
  const now=audio.currentTime;
  mix.output.gain.setTargetAtTime(inBattle ? .42 : 1,now,.13);
  for(const layer of mix.layers){
    const {name,phase}=layer;
    if(layer.source){
      const [hz,level]=ambientLayers[name];
      const gust=.5+.3*Math.sin(t*.83+phase)+.2*Math.sin(t*1.57+phase);
      if(['wind','sky','rush','draft'].includes(name)){
        layer.filter.frequency.setTargetAtTime(hz*(.72+.95*gust),now,.23);
        layer.gain.gain.setTargetAtTime(level*(.52+gust),now,.2);
      }else if(name==='stream'||name==='falls'){
        const proximity=chapter===1?Math.max(0,1-Math.abs(player.x-2317)/930):0;
        layer.gain.gain.setTargetAtTime(level*(.9+.2*gust)+.103*proximity,now,.2);
      }
    }
    if(t>=layer.next){
      const interval=ambientEvent(name,scene,mix.output);
      layer.next=interval===undefined?Infinity:t+interval;
    }
  }
}
function updateAmbience(){
  if(!audio||audio.state!=='running')return;
  const style=activeBossScore();
  if(bossScoreVoice&&bossScoreVoice.style!==style){
    fadeChannel(bossScoreVoice,.08);
    bossScoreVoice=null;
  }
  if(style)playBossScore(style);
  const scene=ambientScene();
  updateEnvironment(scene,!!style);
  updateNezhaFireBed(scene&&chapter===4&&mode==='play'&&fourthScene==='nezha');
  if(scene&&chapter===7&&seventhPhase==='battle'&&mode==='play'&&t>=seventhSoundAt){
    seventhSoundAt=t+.46;
    if(seventhEnemies.some(enemy=>enemy.hp>0&&enemy.walkAmount>.3&&Math.abs(enemy.x-player.x)<165))
      noiseHit(.11,.055,1070,220);
  }
}


const particles=[];
const effectRings=[];
function scatter(x,y,count,colors,speed=65){
  if(count>=35){
    effectRings.push({x,y,age:0,reach:20+speed*.32,color:colors[0]});
    if(effectRings.length>12)effectRings.shift();
  }
  for(let i=0;i<count;i++){
    const angle=Math.random()*Math.PI*2;
    const force=speed*(.2+Math.random()*.8);
    const life=.3+Math.random()*.85;
    particles.push({
      x,y,vx:Math.cos(angle)*force,vy:Math.sin(angle)*force-speed*.45,
      life, duration:life, size:.5+Math.floor(Math.random()*5)*.5,
      color:colors[i%colors.length],spark:i%3===0
    });
  }
  if(particles.length>480)particles.splice(0,particles.length-480);
}

function updateParticles(dt){
  for(let i=effectRings.length-1;i>=0;i--){
    effectRings[i].age+=dt;
    if(effectRings[i].age>.52)effectRings.splice(i,1);
  }
  for(let i=particles.length-1;i>=0;i--){
    const p=particles[i];
    p.life-=dt;
    if(p.life<=0){particles.splice(i,1);continue;}
    p.x+=p.vx*dt;
    p.y+=p.vy*dt;
    p.vy+=(p.gravity??125)*dt;
    if(p.groundY!==undefined&&p.y>=p.groundY&&p.vy>0){
      p.y=p.groundY;
      p.vx*=.32;
      p.vy=0;
      p.life=Math.min(p.life,.09);
    }
  }
}

function drawEffects(){
  const inWorld=mode==='play'||mode==='talk'||mode==='coronation'||mode==='end'||(mode==='quiz'&&(activeQuiz?.final||activeQuiz?.next));
  const offset=inWorld?cam:0;
  const waterfall=inWorld?2317-cam:696;
  if(waterfall>-60&&waterfall<W+60){
    for(let i=0;i<84;i++){
      const phase=(t*(.65+i%7*.07)+i*.618)%1;
      const spread=12+phase*69;
      const x=waterfall+Math.sin(i*8.79)*spread;
      const y=(inWorld?449:519)-Math.sin(phase*Math.PI)*(8+i%31);
      ctx.globalAlpha=(1-phase)*.58;
      rect(x,y,.5+i%4*.5,.5+i%3*.5,'#d5f7e0');
    }
  }
  if(mode==='burst'&&burst>1.5&&burst<2.35){
    const age=(burst-1.5)/.85;
    ctx.globalAlpha=(1-age)*.65;
    for(let i=0;i<90;i++){
      const angle=i*Math.PI*2/90;
      const radius=13+age*155;
      rect(478+Math.cos(angle)*radius,383+Math.sin(angle)*radius*.61,1.5,1,'#fff1b5');
    }
  }
  drawParticles(offset);
}
function drawParticles(camera){
  for(const ring of effectRings){
    const progress=ring.age/.52;
    const radius=5+ring.reach*Math.sqrt(progress);
    ctx.globalAlpha=(1-progress)*.72;
    for(let i=0;i<29;i++){
      const angle=i*Math.PI*2/29;
      rect(ring.x-camera+Math.cos(angle)*radius,ring.y+Math.sin(angle)*radius*.67,2.4,1.7,ring.color);
    }
  }
  for(const p of particles){
    const life=Math.max(0,Math.min(1,p.life/p.duration));
    const alpha=life*(2-life);
    const x=p.x-camera;
    if(x<-32||x>W+32||p.y<-32||p.y>H+32)continue;
    if(p.surface){
      drawGroundParticle(p,x,alpha);
      continue;
    }
    if(p.spark){
      const tailX=x-p.vx*.047, tailY=p.y-p.vy*.047;
      ctx.globalAlpha=alpha*.55;
      poly([[x,p.y-p.size*.35],[x+p.size,p.y+p.size*.65],[tailX,tailY]],p.color);
      ctx.globalAlpha=alpha*.16;
      rect(x-1,p.y-1,p.size+2,p.size+2,p.color);
    }
    ctx.globalAlpha=alpha;
    rect(x,p.y,p.size,p.size,p.color);
    if(p.spark&&p.size>1.3){
      ctx.globalAlpha=alpha*.9;
      rect(x,p.y,.8,.8,'#fff6da');
    }
  }
  ctx.globalAlpha=1;
}
function drawStoneFace(x,y,width,glint){
  if(x+width<0||x>W)return;
  const start=Math.max(8,Math.floor(-x/23)*23);
  const end=Math.min(width-7,W-x+22);
  for(let i=start;i<end;i+=23){
    const seam=12+(Math.floor(i/23)*13)%24;
    rect(x+i,y+seam,13,1,'#10252854');
    rect(x+i+9,y+seam+1,1,5,'#10252840');
    rect(x+i+2,y+seam-2,5,1,glint);
    if(Math.floor(i/23)%3===0){
      rect(x+i+5,y+46,11,1,'#10252842');
      rect(x+i+9,y+47,1,5,'#10252842');
    }
  }
}
const NOON_RAIN_SAVE=SAVE+'-rain-stopped';
let rainStoppedDay='';
try{rainStoppedDay=localStorage.getItem(NOON_RAIN_SAVE)||'';}catch{}
function localRainDay(now){
  return [now.getFullYear(),now.getMonth()+1,now.getDate()].join('-');
}
function isNoonRain(now=new Date()){
  if(mode!=='play'||now.getHours()!==12||rainStoppedDay===localRainDay(now))return false;
  if(chapter===1)return player.x<2525;
  if(chapter===2)return region==='shore'||(region==='cave'&&player.x>620);
  return chapter===4&&fourthScene==='clouds';
}
function stopNoonRain(now=new Date()){
  if(paused||!isNoonRain(now))return false;
  rainStoppedDay=localRainDay(now);
  keys.delete('KeyS');
  try{localStorage.setItem(NOON_RAIN_SAVE,rainStoppedDay);}catch{}
  $('rainStop').hidden=true;
  toast('雨停了');
  return true;
}
function handleWeatherKey(){
  if(transformedForm?.id==='cloud'||!stopNoonRain())castCloud();
}
$('rainStop').onclick=()=>stopNoonRain();
function drawNoonRain(){
  const active=isNoonRain();
  const button=$('rainStop');
  if(button.hidden===active)button.hidden=!active;
  if(!active)return;
  rect(0,0,W,H,'#29475937');
  for(let i=0;i<96;i++){
    const x=((i*109-t*(95+i%4*15))%W+W)%W;
    const y=(i*83+t*(310+i%5*25))%H;
    const length=9+i%4*4;
    poly([[x,y],[x+1.5,y],[x-4,y+length],[x-5,y+length]],
      i%3===0?'#d9e9f19f':'#b4d4e085');
  }
}
function drawAtmosphere(){
  const sea=chapter===3&&thirdScene==='palace';
  const ember=chapter===3&&thirdScene==='underworld';
  const color=sea?'#b8f2e4':ember?'#ffb982':'#e9efbc';
  const cover=['cover','story','burst'].includes(mode)||(mode==='quiz'&&!activeQuiz?.final&&!activeQuiz?.next);
  const camera=cover?0:cam;
  const sky=chapter>=4;
  if(outdoorWind())for(let layer=0;layer<2;layer++){
    for(let cloud=0;cloud<5;cloud++){
      const x=((cloud*247+t*(layer?9:4)-camera*(layer?.12:.045))%(W+240)+W+240)%(W+240)-160;
      const y=59+cloud%3*31+layer*38;
      rect(x,y,94+cloud%2*38,3,layer?'#edf3db20':'#f6eedb2b');
      rect(x+16,y-3,48,3,'#fff8e51a');
    }
  }
  if(outdoorWind()){
    ctx.save();
    for(let ray=0;ray<3;ray++){
      const x=110+ray*325+Math.sin(t*.18+ray)*22;
      poly([[x-28,0],[x+8,0],[x+190,H],[x+45,H]],'#fff1c50a');
    }
    ctx.restore();
  }
  const fill=sea?'#75d4cf27':ember?'#ed754d30':sky?'#ffdaa12d':'#ffe9b124';
  const light=lightGradient(0,0,W*.55,H,[[0,fill],[.57,'#ffffff00'],[1,'#11293325']]);
  rect(0,0,W,H,light);
  ctx.save();
  const drift=Math.sin(t*.36)*65;
  glow(W*.71+drift,H*.26,330,sea?'#70dbc720':ember?'#f1765724':'#ffe2a51c');
  const shade=ctx.createRadialGradient(W*.52,H*.45,H*.25,W*.52,H*.45,W*.62);
  shade.addColorStop(0,'#12202b00');
  shade.addColorStop(1,'#10253045');
  rect(0,0,W,H,shade);
  ctx.restore();
  for(let i=0;i<44;i++){
    const phase=(i*.17+t*(.09+i%4*.017))%1;
    const x=((i*89+Math.sin(t*.72+i)*23-camera*.16)%W+W)%W;
    const y=55+i*47%428+Math.sin(t*.54+i)*13;
    ctx.globalAlpha=.07+Math.sin(phase*Math.PI)*.27;
    rect(x,y,i%6===0?2.5:1.25,i%6===0?2.5:1.25,color);
    if(i%9===0){
      ctx.globalAlpha*=.45;
      rect(x-2,y+1,7,.5,color);
      rect(x+1,y-2,.5,7,color);
    }
  }
  ctx.globalAlpha=1;
}
function frame(now){const dt=Math.min(.032,(now-last)/1000||.016);last=now;if(!paused)t+=dt;update(dt);ctx.setTransform(SCENE_SCALE,0,0,SCENE_SCALE,0,0);ctx.imageSmoothingEnabled=false;ctx.save();applyImpactShake();const drunken=drunkenView();if(drunken)swayDrunkenView();if(['cover','story','burst'].includes(mode)||(mode==='quiz'&&!activeQuiz?.final&&!activeQuiz?.next))drawCover();else if(chapter===2)drawChapterTwo();else if(chapter===3)drawChapterThree();else if(chapter===4)drawChapterFour();else if(chapter===7)drawChapterSeven();else if(chapter>=5)drawChapterFive();else drawWorld();if(chapter===1)drawEffects();drawAtmosphere();drawNoonRain();if(!skyShot&&chapter>=3&&!(chapter===7&&seventhShot)){drawStaffWaves(cam);drawCombatClones(cam);drawBoundEnemies(cam);}if(!skyShot&&chapter>=4){woodCages=woodCages.filter(cage=>t<cage.ends);drawWoodCages(cam);if(chapter===4&&t<frozenUntil)drawFrozenWukong(cam);}if(mode==='play'&&t<frostSlowUntil)drawMovementSlow(cam);if(!skyShot&&!(chapter===7&&seventhShot))drawDamageNumbers();ctx.restore();if(drunken)drawDrunkenEcho();if(t>toastUntil)$('toast').textContent='';requestAnimationFrame(frame);}requestAnimationFrame(frame);

let stamina=100, flightTrialDone=false;
let chapter=1, region='cave', energy=0, learned=false, transformedUntil=0, voyageTime=0, dockWait=0;
const forms=[
  {id:'crane',name:'飞鹤',flight:true,speed:315,vertical:200,hint:'方向键高速飞行，触屏用跳跃键上升、▼ 下降。敌人仍会发现你。'},
  {id:'fly',name:'苍蝇',flight:true,speed:110,vertical:90,hint:'方向键慢速飞行，触屏用跳跃键上升、▼ 下降。敌人会忽略你。'},
  {id:'tiger',name:'老虎',speed:230,hint:'靠近敌人可吓退它们，按 A 撕咬：30 点基础伤害，间隔 1.4 秒。'},
  {id:'squirrel',name:'松鼠',speed:345,hint:'快速移动，靠近树干按 ↑ 或空格爬树。'}
];
let transformedForm=null, climbingTree=null;
let tigerBite=null, tigerBiteReady=0;
const TIGER_BITE_DAMAGE=30, TIGER_BITE_COOLDOWN=1.4;
const climbTrees={
  shore:[{x:284,y:442},{x:540,y:411},{x:901,y:415},{x:1152,y:386},{x:1666,y:400}],
  mountain:[{x:191,y:434},{x:500,y:434},{x:708,y:404},{x:930,y:434},{x:1280,y:434}]
};
function currentClimbTrees(){
  if(chapter===2&&region==='shore')return climbTrees.shore;
  if(chapter===3&&thirdScene==='mountain')return climbTrees.mountain;
  if(chapter===5&&fifthScene==='garden')return orchardPeaches;
  return [];
}
function nearClimbTree(){
  return currentClimbTrees().find(trunk=>Math.abs(player.x+12-trunk.x)<=24&&
    player.y+player.h>=trunk.y-121&&player.y+player.h<=trunk.y+5);
}
const bodhiHall={door:1750,entry:98,teacher:808,floor:426,width:1120};
const secondRoutes={
  cave:[
    {x:-70,y:432,w:690},{x:650,y:425,w:145},{x:835,y:389,w:140},
    {x:1015,y:422,w:150},{x:1205,y:385,w:135},{x:1380,y:432,w:410}
  ],
  shore:[
    {x:-80,y:442,w:450},{x:480,y:411,w:112},{x:650,y:379,w:111,motion:{center:657,range:45,phase:0}},
    {x:850,y:415,w:168},{x:1102,y:386,w:164},{x:1361,y:427,w:153,motion:{center:1361,range:22,phase:1.8}},
    {x:1600,y:400,w:320}
  ],
  hall:[{x:0,y:bodhiHall.floor,w:bodhiHall.width}]
};
const secondPeaches={
  cave:[[300,394],[704,389],[888,351],[1070,385],[1259,349],[1470,394]],
  shore:[[221,402],[530,375],[56,341],[873,375],[1140,350],[49,390],[1640,363],[1810,363]],
  hall:[]
};
const shoreTraps=[
  {x:928,y:415,w:54,offset:0},
  {x:1180,y:386,w:54,offset:1.15}
];
const shoreLifts=secondRoutes.shore.filter(floor=>floor.motion);
let collected=new Set();
let secondDialogueLine=0, skyShot='', skyShotAt=0;
// Keep a location on each beat, including quizzes, so inserting a line never changes the cast.
function dialogueLines(beats){
  return beats.map(([,line,...rest])=>typeof line==='string'?[line,...rest]:line);
}
function skyDialogue(beats,done){
  chapterTwoDialogue(dialogueLines(beats),()=>{
    skyShot='';
    done();
  },index=>{
    const shot=beats[index][0];
    if(shot!==skyShot)skyShotAt=t;
    skyShot=shot;
  });
}
let caveMonkeyGone=false;

function chapterTwoSave(){
  ensureLessonPeaches();
  return writeGameSave({
    chapter:2,phase:region,energy,learned,flightTrialDone,complete:flightTrialDone,peaches:[...collected],checkpoint,...vitalSave()
  });
}
function chapterTwoQuest(title){
  const card=$('quest');
  card.hidden=false;
  $('questTitle').textContent=title;
  card.classList.remove('arrival');
  const stage=$('stage');
  if(stage.clientWidth){
    card.style.setProperty('--quest-x',(stage.clientWidth/2-card.offsetLeft-card.offsetWidth/2)+'px');
    card.style.setProperty('--quest-y',(stage.clientHeight/2-card.offsetTop-card.offsetHeight/2)+'px');
    void card.offsetWidth;
    card.classList.add('arrival');
  }
  $('status').textContent=title;
}
let dialogueBeatAt=0;
function chapterTwoDialogue(lines,done,onBeat){
  let index=0;
  function next(){
    if(index===lines.length){done();return;}
    secondDialogueLine=index;
    onBeat?.(index);
    dialogueBeatAt=t;
    const beat=lines[index++];
    if(Array.isArray(beat)){
      const [speaker,line,after]=beat;
      talk(speaker,line,()=>{after?.();next();});
    }else showQuiz(beat,false,next);
  }
  next();
}
function startChapterTwo(saved){
  reset();
  chapter=2;
  caveMonkeyGone=Boolean(saved?.checkpoint);
  restoreVitals(saved);
  region=saved?.phase==='hall'||saved?.phase==='shore'?saved.phase:'cave';
  energy=Math.max(0,Math.min(10,saved?.energy||0));
  learned=region!=='cave'&&!!saved?.learned;
  flightTrialDone=!!saved?.flightTrialDone;
  collected=new Set(saved?.peaches||[]);
  transformedUntil=0;
  voyageTime=0;
  dockWait=0;
  checkpoint=region==='hall'?bodhiHall.entry:(saved?.checkpoint??90);
  if(region==='shore'&&checkpoint===1550)checkpoint=1640;
  placePlayerOnGround(secondRoutes[region],checkpoint);
  cam=Math.max(0,Math.min(1010,player.x-320));
  $('cover').hidden=true;
  $('pause').hidden=false;
  $('chapterLabel').textContent='CHAPTER 02 / 漂洋寻仙';
  $('hud').hidden=false;
  $('energy').hidden=false;
  $('spellButton').hidden=!learned;
  $('area').textContent=region==='shore'?'西牛贺洲 · 登岸':'花果山 · 水帘洞';
  $('counts').textContent='';
  $('hint').textContent='仙桃补充元气。学会变化后，可按 F 施法。';
  renderEnergy();
  if(region!=='cave'){
    openSecondRoute(bodhiQuest());
    return;
  }
  if(saved?.checkpoint){
    openSecondRoute('找到海边的帆船');
    return;
  }
  chapterTwoDialogue([
    ['水帘洞 · 一日','美猴王正和群猴玩耍，洞里满是笑声。'],
    ['水帘洞 · 忽然','一只猴子倒下，再也没有醒来。群猴围拢过来，洞中渐渐安静。'],
    ['猴群','我们今日虽快乐，可总有一天也会死。想到这里，大家都慌了。'],
    ['美猴王','可有谁知道，怎样才能不死？'],
    ['老猴','我听说，神仙和佛能够超脱生死。大王若想求个明白，可以出海去访一访。'],
    ['美猴王','那我便渡海去寻师，求个长生之法。']
  ],()=>openSecondRoute('找到海边的帆船'),index=>{if(index===1)caveMonkeyGone=true;});
}
function ensureLessonPeaches(){
  // A cloud ride or reloading mid-lesson can spend the last available spirit.
  if(chapter!==2||region!=='shore'||!learned||flightTrialDone||transformedForm||energy>=2)return;
  let available=energy;
  for(let i=0;i<secondPeaches.shore.length;i++)if(!collected.has('shore'+i))available++;
  for(let i=secondPeaches.shore.length-1;available<2&&i>=0;i--){
    if(collected.delete('shore'+i))available++;
  }
}
function openSecondRoute(quest){
  mode='play';
  $('spellButton').hidden=!learned||region==='hall';
  $('cloudButton').hidden=!learned||region==='hall';
  $('practiceNext').hidden=!flightTrialDone||region==='hall';
  $('practiceNext').onclick=()=>{
    if(chapter===2&&region==='shore'&&mode==='play'&&!paused&&flightTrialDone)startChapterThree();
  };
  showHealth();
  $('stamina').hidden=false;renderStamina();
  $('stage').focus?.({preventScroll:true});
  $('touch').hidden=false;
  chapterTwoQuest(quest);
  chapterTwoSave();
}
function renderEnergy(){
  $('energyMeter').value=energy;
  $('energyValue').textContent=energy+'/10';
}
function arriveAcrossSea(){
  region='shore';
  checkpoint=90;
  cam=0;
  placePlayerOnGround(secondRoutes.shore,90);
  chapterTwoSave();
  chapterTwoDialogue([
    ['海上','一叶帆船乘风破浪。美猴王漂过南赡部洲，又渡西海，终于来到西牛贺洲。'],
    {q:'美猴王渡过西海后到了哪里？',a:['东胜神洲','西牛贺洲','天庭'],right:1,why:'悟空先到了南赡部洲，又渡西海，才抵达西牛贺洲。'},
    ['西牛贺洲','岸边有人指向远山。山中有一处洞府，名为斜月三星洞。']
  ],()=>openSecondRoute('拜见菩提祖师'));
}
function bodhiQuest(){
  if(region==='hall')return learned?'出观练习七十二变':'向右走，拜见菩提祖师';
  if(flightTrialDone)return '继续修炼 · F 施展七十二变';
  return learned?'拾桃补充元气，按 F 施展七十二变':'拜见菩提祖师';
}
function nearBodhiDoor(){
  return player.ground&&Math.abs(player.x+12-bodhiHall.door)<=36;
}
function nearBodhiExit(){
  return player.ground&&Math.abs(player.x+12-bodhiHall.entry)<=48;
}
function enterBodhiArea(next,x){
  region=next;
  checkpoint=x;
  placePlayerOnGround(secondRoutes[next],x);
  cam=next==='hall'?0:Math.min(1010,x-320);
  keys.clear();
  jumpRequestedUntil=-1;
  particles.length=0;
  $('area').textContent=next==='hall'?'斜月三星洞 · 祖师内堂':'西牛贺洲 · 灵台方寸山';
  $('hint').textContent=next==='hall'?'向右走可见祖师，左侧大门可离开。':'在观外按 F 变化，按 S 消耗 5 点灵气驾云。';
  openSecondRoute(bodhiQuest());
}
function interactChapterTwo(preview=false){
  if(transformedForm){if(!preview)toast('恢复原形后即可互动。');return;}
  if(region==='shore'&&nearBodhiDoor()){
    if(preview)return '进入道观';
    enterBodhiArea('hall',bodhiHall.entry);
  }else if(region==='hall'&&nearBodhiExit()){
    if(preview)return '离开道观';
    enterBodhiArea('shore',bodhiHall.door-68);
  }
}
function meetBodhi(){
  chapterTwoDialogue([
    ['菩提祖师','你越海寻来，求的是什么？'],
    ['美猴王','弟子愿拜您为师，学习长生与变化之道。'],
    ['菩提祖师','好。赐你姓孙，法名悟空。我传你七十二变和驾云之法。出观后按 F 变化，按 S 唤筋斗云。'],
    {q:'菩提祖师给美猴王起了什么法名？',a:['悟净','悟能','悟空'],right:2,why:'菩提祖师赐他姓孙，法名悟空。'}
  ],()=>{
    learned=true;
    openSecondRoute(bodhiQuest());
  });
}
let frostFrozenUntil=0, frostSlowUntil=0;
let powerUpUntil=0;
function powerUpActive(){return powerUpUntil>0&&t<powerUpUntil;}
function togglePowerUp(){
  if(chapter===7&&seventhPhase!=='battle')return;
  if(chapter<2||mode!=='play'||paused||!progress.skills?.powerUp)return;
  if(powerUpActive()){powerUpUntil=0;toast('已解除巨化');return;}
  if(transformedForm||slamActive||playerFrozen())return;
  if(energy<3){toast('巨化需要 3.0 灵气');return;}
  energy-=3;
  renderEnergy();
  powerUpUntil=t+15;
  saveCurrentCheckpoint();
  scatter(player.x+12,player.y+16,36,['#ffdf88','#fff5c6'],100);
  chirp(132,530,.45,0,.16,'triangle');
  toast('巨化 · 15 秒');
}
function canCastTravelSpell(allowPowerUp=false){
  return chapter>=2&&(chapter!==7||seventhPhase==='battle')&&mode==='play'&&!paused&&!playerFrozen()&&!slamActive&&(allowPowerUp||!powerUpActive())&&learned&&!transformedForm;
}
function castTransform(){
  if(mode==='play'&&!paused&&transformedForm&&transformedForm.id!=='cloud'){
    if(endTravelSpell())return;
    toast('已解除七十二变');
    return;
  }
  if(!canCastTravelSpell())return;
  if(chapter===2&&region==='hall'){toast('到观外再练习七十二变。');return;}
  if(chapter===4&&fourthScene==='stable')return;
  if(energy<2){toast('元气不足。沿路拾两颗仙桃再来试。');return;}
  // Four equal intervals give every form a 25% chance on each cast.
  const form=forms[Math.floor(Math.random()*forms.length)];
  startTravelSpell(form,2,10);
  toast('七十二变 · 化作'+form.name);
}
const cloudForm={
  id:'cloud',name:'筋斗云',flight:true,speed:450,vertical:290,
  hint:'驾筋斗云 · 方向键飞行，空格上升，再按 S 解除。'
};
function castCloud(){
  if(playerFrozen())return;
  if(mode==='play'&&!paused&&transformedForm?.id==='cloud'){
    endTravelSpell();
    toast('已解除筋斗云');
    return;
  }
  if(!canCastTravelSpell(true))return;
  if((chapter===2&&region==='hall')||(chapter===4&&fourthScene==='stable')){
    toast('到屋外再驾筋斗云。');
    return;
  }
  if(energy<5){toast('驾筋斗云需要 5 点灵气。');return;}
  startTravelSpell(cloudForm,5,20);
  $('cloudButton').textContent='下云';
  $('cloudButton').setAttribute?.('aria-label','解除筋斗云');
  chirp(230,930,.42,0,.13,'triangle');
  toast('筋斗云 · 20 秒自由飞行');
}
function startTravelSpell(form,cost,duration){
  energy-=cost;
  renderEnergy();
  transformedUntil=t+duration;
  transformedForm=form;
  $('flightDown').hidden=!form.flight&&form.id!=='squirrel';
  $('hint').textContent=form.hint;
  if(form.id==='tiger'){$('staffButton').hidden=false;$('staffButton').textContent='撕咬';}
  if(form.flight){player.vy=0;player.ground=false;airJumpReady=false;airFlipAt=-Infinity;}
  scatter(player.x+12,player.y+15,42,['#fff0af','#efb767','#c4e3ac'],115);
  chirp(370,720,.35,0,.09,'triangle');
  saveCurrentCheckpoint();
}
function updateChapterTwo(dt){
  if(mode==='voyage'){
    voyageTime+=dt;
    if(voyageTime>=4)arriveAcrossSea();
    return;
  }
  if(mode!=='play')return;
  const p=player;
  const route=secondRoutes[region];
  if(region==='shore')moveShoreLifts();
  const traveling=updateTransformation(dt,route);
  if(mode!=='play')return;
  if(!traveling){
    updateRun(dt);
    moveOnPlatforms(route,dt);
  }
  if(p.y>590){fallAndRespawn(route);if(mode!=='play')return;}
  if(region==='shore'){
    checkShoreTraps(route);
    if(mode!=='play')return;
    if(p.ground&&p.x>1640&&checkpoint<1600){checkpoint=1640;chapterTwoSave();}
  }else if(region==='cave'&&p.ground&&p.x>1430&&p.x<1510&&checkpoint<1430){
    checkpoint=1440;
    chapterTwoSave();
  }
  secondPeaches[region].forEach(([baseX,y],i)=>{
    const lift=region==='shore'&&(i===2?shoreLifts[0]:i===5?shoreLifts[1]:null);
    const x=lift?lift.x+baseX:baseX;
    const id=region+i;
    const touchesPeach=p.x+p.w+7>=x-7&&p.x-7<=x+7&&p.y+p.h+8>=y-10&&p.y-8<=y+7;
    if(collected.has(id)||!touchesPeach)return;
    collected.add(id);
    healFromPeach();
    energy=Math.min(10,energy+1);
    renderEnergy();
    scatter(x,y,26,['#ffd39a','#f1a785','#f9edbd'],90);
    tone(740,.09);
    chapterTwoSave();
  });
  if(traveling)return;
  if(region==='hall'){
    cam+=(Math.max(0,Math.min(bodhiHall.width-W,p.x-490))-cam)*Math.min(1,dt*7);
    $('area').textContent='斜月三星洞 · 祖师内堂';
    if(!learned&&p.ground&&Math.abs(p.x+12-bodhiHall.teacher)<=78)meetBodhi();
    return;
  }
  cam+=(Math.max(0,Math.min(1010,p.x-320))-cam)*Math.min(1,dt*7);
  $('area').textContent=region==='shore'?'西牛贺洲 · 灵台方寸山':p.x<600?'花果山 · 水帘洞':'花果山 · 出海山道';
  if(region==='cave'&&p.x>1580&&p.ground){
    dockWait+=dt;
    if(dockWait<dt*2)toast('登船准备中，稍候片刻。');
    if(dockWait>=1.25){
      mode='voyage';
      $('touch').hidden=true;
      $('quest').hidden=true;
      $('status').textContent='渡海寻仙';
    }
  }else if(dockWait){
    dockWait=0;
  }
}
function moveShoreLifts(){
  for(const lift of shoreLifts){
    const previous=lift.x;
    const {center,range,phase}=lift.motion;
    lift.x=center+Math.sin(t*1.2+phase)*range;
    if(player.ground&&player.y+player.h===lift.y&&player.x+player.w>previous&&player.x<previous+lift.w){
      player.x+=lift.x-previous;
    }
  }
}
function trapPhase(trap){return (t+trap.offset)%3.1;}
function checkShoreTraps(route){
  if(t<immuneUntil)return;
  for(const trap of shoreTraps){
    if(trapPhase(trap)<1.8||player.x+player.w<=trap.x||player.x>=trap.x+trap.w)continue;
    if(player.y+player.h<trap.y-13||player.y>=trap.y)continue;
    hurtPlayer(15,true);
    immuneUntil=t+.95;
    player.vy=-235;
    player.ground=false;
    noiseHit(.13,.18,1300,120);
    if(health===0)loseLife(route);else saveCurrentCheckpoint();
    break;
  }
}
function drawShoreTraps(camera){
  for(const trap of shoreTraps){
    const phase=trapPhase(trap);
    const height=phase>=1.8?15:3;
    const color=phase>=1.8?'#ead8aa':phase>=1.22?'#e5a65e':'#83947a';
    for(let x=trap.x;x<trap.x+trap.w;x+=9){
      poly([[x-camera,trap.y],[x+4-camera,trap.y-height],[x+8-camera,trap.y]],color);
    }
  }
}
function renderStamina(){
  const shown=Math.floor(stamina);
  $('staminaMeter').value=shown;
  $('staminaValue').textContent=shown+'/100';
}
const SPRINT_SPEED=326;
function updateRun(dt){
  const right=keys.has('ArrowRight')||(!hasGiantStaffSkill()&&keys.has('KeyD'));
  const left=keys.has('ArrowLeft')||(chapter<3&&keys.has('KeyA'));
  const direction=Number(right)-Number(left);
  const sprint=!transformedForm&&direction!==0&&keys.has('KeyZ')&&stamina>=27*dt;
  stamina=Math.max(0,Math.min(100,stamina+(sprint?-27:(!direction||!keys.has('KeyZ')?19:0))*dt));
  player.vx=direction*(transformedForm?.speed??(sprint?SPRINT_SPEED:205))*(t<frostSlowUntil?.5:1);
  if(direction)player.face=direction;
  renderStamina();
}
function clearTransformation(){
  transformedUntil=0;
  transformedForm=null;
  tigerBite=null;
  tigerBiteReady=0;
  $('staffButton').textContent='挥棒';
  if(chapter<3)$('staffButton').hidden=true;
  climbingTree=null;
  $('flightDown').hidden=true;
  $('cloudButton').textContent='驾云';
  $('cloudButton').setAttribute?.('aria-label','驾筋斗云');
}
function endTravelSpell(){
  const lesson=chapter===2&&region==='shore'&&learned&&!flightTrialDone&&transformedForm&&transformedForm.id!=='cloud';
  clearTransformation();
  $('counts').textContent=chapter>=3&&hasStaff?'如意金箍棒':'';
  $('hint').textContent='F 七十二变，S 驾筋斗云，长按 Z 疾跑。';
  if(lesson){
    flightTrialDone=true;
    finishChapterTwo();
    return true;
  }
  ensureLessonPeaches();
  return false;
}
function updateTransformation(dt,route){
  if(!transformedForm)return false;
  if(t>=transformedUntil)return endTravelSpell();
  updateTigerBite();
  $('counts').textContent=transformedForm.name+' '+Math.ceil(transformedUntil-t)+' 秒';
  const direction=Number(keys.has('ArrowRight')||(!hasGiantStaffSkill()&&keys.has('KeyD')))-Number(keys.has('ArrowLeft')||(chapter<3&&keys.has('KeyA')));
  const climb=keys.has('ArrowUp')||keys.has('KeyW')||keys.has('Space');
  const descend=keys.has('ArrowDown')||(transformedForm.id!=='cloud'&&keys.has('KeyS'));
  if(transformedForm.flight){
    if(direction)player.face=direction;
    player.x=Math.max(0,Math.min(route.at(-1).x+route.at(-1).w-24,player.x+direction*transformedForm.speed*dt));
    player.y=Math.max(62,Math.min(350,player.y+(Number(descend)-Number(climb))*transformedForm.vertical*dt));
  }else if(transformedForm.id==='squirrel'&&!direction&&(climbingTree||(climb&&nearClimbTree()))){
    climbingTree ||= nearClimbTree();
    player.x=climbingTree.x-12;
    const bottom=climbingTree.y-player.h;
    player.y=Math.min(bottom,Math.max(bottom-115,player.y+(Number(descend)-Number(climb))*185*dt));
    player.vy=0;
    player.ground=player.y===bottom;
    if(player.ground)climbingTree=null;
  }else{
    climbingTree=null;
    return false;
  }
  const cameraLimit=chapter===3?930:route.at(-1).x+route.at(-1).w-W;
  cam+=(Math.max(0,Math.min(cameraLimit,player.x-315))-cam)*Math.min(1,dt*7);
  return true;
}
function resolvePlayerVertical(route,dt){
  const p=player;
  const oldTop=p.y;
  const oldBottom=p.y+p.h;
  p.vy+=1170*dt;
  const nextTop=p.y+p.vy*dt;
  p.ground=false;
  let collision=p.vy>=0?Infinity:-Infinity;
  for(const floor of route){
    if(p.x+p.w<=floor.x||p.x>=floor.x+floor.w)continue;
    if(p.vy>=0){
      if(oldBottom<=floor.y+3&&nextTop+p.h>=floor.y)collision=Math.min(collision,floor.y);
    }else{
      const underside=floor.y+(floor.depth??22);
      if(oldTop>=underside&&nextTop<=underside)collision=Math.max(collision,underside);
    }
  }
  if(Number.isFinite(collision)){
    p.ground=p.vy>=0;
    if(p.ground){airJumpReady=false;airFlipAt=-Infinity;}
    p.y=p.ground?collision-p.h:collision;
    p.vy=0;
  }else p.y=nextTop;
}
function bridgeStepAt(x){
  return caveBridge.find(step=>x>=step.x&&x<step.x+step.w);
}
function moveOnPlatforms(route,dt,limit=Infinity){
  const p=player;
  const onGround=p.ground;
  const oldX=p.x;
  p.x=Math.max(0,Math.min(Math.min(limit,route.at(-1).x+route.at(-1).w-24),p.x+p.vx*dt));
  const arch=route===mountainBridgeRoute;
  if(arch&&onGround&&p.y+p.h!==454){
    const nextStep=bridgeStepAt(p.x+12);
    const oldStep=bridgeStepAt(oldX+12);
    if(nextStep&&Math.abs(nextStep.y-(p.y+p.h))<=11){
      p.y=nextStep.y-p.h;
    }else if(oldStep&&!nextStep&&Math.abs(434-(p.y+p.h))<=11){
      p.y=434-p.h;
    }
  }
  const collisionRoute=arch?route.filter(floor=>!floor.bridge||(
    p.ground&&p.y+p.h!==454
      ? floor===bridgeStepAt(p.x+12)
      : true
  )):route;
  resolvePlayerVertical(collisionRoute,dt);
  if(p.ground&&!onGround){footstep(true);emitGroundParticles('land');}
  else if(p.ground&&Math.abs(p.x-oldX)>.01&&t>=stepAt){
    stepAt=t+(Math.abs(p.vx)>230?.17:.25);
    footstep();
    emitGroundParticles('step');
  }
  applyJumpRequest();
}
function finishChapterTwo(){
  $('practiceNext').hidden=true;
  mode='end';
  $('health').hidden=true;
  $('stamina').hidden=true;
  $('quest').hidden=true;
  $('touch').hidden=true;
  $('pause').hidden=true;
  $('ending').hidden=false;
  $('ending').innerHTML='<div class="ending-summary"><span class="eyebrow">CHAPTER COMPLETE</span><h2>孙 悟 空</h2><div class="cn-title">第二关完成 · 拜师学艺</div><p>习得七十二变</p></div><div class="ending-actions"><button class="primary next-chapter" id="nextThird">第三关 · 龙宫取宝 →</button><button class="subtle" id="freeSecond">继续练习七十二变</button><button class="subtle" id="replaySecond">再游第二关 ↻</button><button class="subtle" id="replayFirst">返回第一关</button></div>';
  $('nextThird').onclick=()=>startChapterThree();
  $('freeSecond').onclick=()=>{ $('ending').hidden=true;$('pause').hidden=false;openSecondRoute('继续修炼 · F 施展七十二变'); };
  $('replaySecond').onclick=()=>startChapterTwo();
  $('replayFirst').onclick=start;
  $('status').textContent='第二关完成 · 习得七十二变';
  chapterTwoSave();
  markChapterComplete(2);
  unlockNextChapter(3,{scene:'mountain',intro:true,health:100,maxHealth:100,lives:3});
}
function drawSailboat(x,y){
  sevenAt(x,y);
  sevenOval(0,17,75,6,'#92eac7a3');
  poly([[-69,-9],[-32,-3],[30,-4],[67,-14],[44,15],[-39,15]],'#522f2a');
  poly([[-59,-5],[18,-1],[62,-10],[42,9],[-36,11]],'#b96437');
  rect(-43,3,89,3,'#f3bb64');
  for(let i=0;i<6;i++)rect(i*14-37,3,4,4,'#59332e');
  rect(-3,-119,5,118,'#63362b');
  poly([[0,-117],[33,-113+Math.sin(t*3)*3],[22,-110],[31,-105],[0,-108]],'#dd482e');
  for(let i=0;i<6;i++){
    const v=-102+i*14,r=31+Math.sin(i*.5)*20;
    poly([[-6,v],[r-4,v+6],[r+2,v+18],[-6,v+14]],i%2?'#f7d69a':'#ffedb9');
    poly([[-7,v],[r,v+6],[r,v+8],[-7,v+2]],'#9a5637');
  }
  poly([[-7,-91],[-9,-26],[-50,-18]],'#bd6139');
  poly([[-8,-89],[-50,-18],[-55,-17]],'#ffe492');
  ctx.restore();
}
function drawChapterTwo(){
  if(region==='hall'){drawBodhiHall();return;}
  const sailing=mode==='voyage';
  const c=sailing?0:cam;
  riverscape(c,sailing||region==='cave'?'sea':'shore');

  if(sailing){
    const x=145+voyageTime*155;
    const y=451+Math.sin(t*3)*4;
    drawSailboat(x,y);
    monkey(x-25,y-33*.85,1,false,.85);
    for(let i=0;i<17;i++)rect(x-63-i*6,y+9+i%3*4,4,1,'#c0e8d0');
    return;
  }
  if(region==='cave'){
    grotto(-c,605,c);
    drawThirdThrone(69-c,432,'#52675e','#a6b993');
    poly([[431-c,0],[744-c,0],[663-c,41],[647-c,106],[608-c,127],[582-c,252],[537-c,176]],'#13363b');
    poly([[635-c,26],[727-c,0],[647-c,67],[607-c,170]],'#456c58');
    for(let i=0;i<6;i++){
      const x=593-c+i*15,h=77+Math.sin(i)*35;
      rect(x,23,3,h,'#306443');
      for(let k=0;k<6;k++)rect(x-5+k%2*6,20+h-k*9,6,7,'#75a354');
    }
    sevenBand(557-c,111,41,321,['#183f40','#799676','#345250']);
    rect(548-c,109,58,18,'#819c77');
    lightShaft(600-c,80,369,78,'#ffeec07a');
    if(mode==='talk'){
      rect(568-c,235,63,197,'#506b55');
      rect(573-c,242,6,184,'#71866a');
      rect(624-c,242,5,184,'#304d40');
      for(let i=0;i<5;i++)rect(574-c,255+i*32,52,3,'#334e46');
      sevenDisc(600-c,330,17,'#264340');
      sevenDisc(600-c,330,14,'#c4b06d');
      sevenDisc(600-c,330,10,'#466853');
    }else{
      rect(615-c,350,3,65,'#b6d3a67a');
    }
    for(let i=0;i<3;i++){
      const x=155+i*58-c;
      if(i===1&&caveMonkeyGone)continue;
      drawTroopMember(x,432,i%2?-1:1,mode==='talk'&&i!==1,.78,i+1);
    }
    rect(342-c,396,68,9,'#84947a');
    rect(340-c,393,72,4,'#b7c083');
    sevenOval(373-c,390,19,3,'#dfb561');
    peach(365-c,383,false);peach(380-c,383,false);
    rect(351-c,405,9,27,'#657960');
    rect(392-c,405,9,27,'#657960');
    drawSailboat(1728-c,450+Math.sin(t*3)*2);
  }else if(bodhiHall.door-c<W+130){
    drawBodhiExterior(bodhiHall.door-c,400);
  }
  for(const floor of secondRoutes[region]){
    const x=floor.x-c;
    drawSurfaceFloor(floor,c,floor.motion?'timber':'stone');
    if(floor.motion){
      rect(x+10,floor.y+14,floor.w-20,4,'#b58e55');
      for(let i=0;i<4;i++)rect(x+18+i*23,floor.y+20,5,5,'#d6af70');
      for(const d of [14,floor.w-14]){
        rect(x+d-6,floor.y+2,12,35,'#653a29');
        rect(x+d-4,floor.y+3,7,33,'#c29658');
        sevenDisc(x+d,floor.y+20,4,'#fee2a5');
      }
      sevenCloud(x+floor.w/2,floor.y+42,.54,'#c7ece5ba','#fffcebda');
    }
  }
  if(region==='shore'){
    for(const trunk of climbTrees.shore)tree(trunk.x-c,trunk.y,trunk.x>1600?.68:1.1);
    drawShoreTraps(c);
  }
  secondPeaches[region].forEach(([baseX,y],i)=>{
    const lift=region==='shore'&&(i===2?shoreLifts[0]:i===5?shoreLifts[1]:null);
    const x=lift?lift.x+baseX:baseX;
    if(!collected.has(region+i))peach(x-c,y);
  });
  if(transformedForm){
    drawTransformation(c);
  }else{
    drawPlayerMonkey(player.x+12-c,player.y+1,player.face,player.ground&&!!player.vx);
  }
  drawParticles(c);
  if(mode==='play'&&region==='shore'&&nearBodhiDoor()&&!transformedForm){
    drawBodhiLabel('[ E ] 进入道观',bodhiHall.door-c,277);
  }
}

function drawBodhiLabel(label,x,y){
  ctx.save();
  ctx.font='14px sans-serif';
  ctx.textAlign='center';
  const width=Math.ceil(ctx.measureText(label).width)+20;
  rect(x-width/2,y-17,width,25,'#243d35ee');
  rect(x-width/2,y-17,width,1,'#c4a66d');
  ctx.fillStyle='#fff0c5';
  ctx.fillText(label,x,y);
  ctx.restore();
}

function drawBodhiExterior(x,floor,title='斜月三星洞'){
  for(const d of [-1,1]){
    sevenAt(x,floor,1,d);
    rect(84,-65,62,65,'#ad8560');
    drawBodhiRoof(107,-66,45,32);
    for(let i=0;i<3;i++)rect(105+i*13,-60,5,56,'#663728');
    rect(100,-22,46,5,'#754a34');
    rect(97,-9,52,9,'#b1ad91');
    ctx.restore();
  }
  rect(x-106,floor-118,212,109,'#d8c6a0');
  rect(x-106,floor-115,212,12,'#ad906c');
  rect(x-111,floor-17,222,13,'#64756d');
  for(const dx of [-99,-48,40,91]){
    rect(x+dx,floor-123,9,113,'#713f37');
    rect(x+dx+6,floor-121,2,106,'#a3634b');
    rect(x+dx-2,floor-20,13,8,'#a9a08a');
  }
  for(const dx of [-86,56]){
    rect(x+dx,floor-86,29,44,'#365852');
    rect(x+dx+3,floor-82,23,36,'#d1a66f');
    for(let i=0;i<4;i++)rect(x+dx+5+i*6,floor-82,2,36,'#674736');
    for(let i=0;i<3;i++)rect(x+dx+3,floor-77+i*10,23,2,'#674736');
  }
  rect(x-29,floor-87,58,77,'#5a3932');
  rect(x-22,floor-81,44,71,'#233630');
  rect(x-22,floor-81,6,71,'#835342');
  rect(x+16,floor-81,6,71,'#9f6f50');
  rect(x-44,floor-10,88,4,'#acaa91');
  rect(x-51,floor-6,102,6,'#808c7e');
  // The stepped ridge and raised corners outline the two tiled eaves.
  drawBodhiRoof(x,floor-116,126,54);
  drawBodhiRoof(x,floor-154,75,32);
  rect(x-36,floor-110,72,22,'#694638');
  rect(x-33,floor-108,66,18,'#243e36');
  ctx.save();
  ctx.font='bold 12px serif';
  ctx.textAlign='center';
  ctx.fillStyle='#e9ca87';
  ctx.fillText(title,x,floor-95);
  ctx.restore();
  for(const dx of [-58,58])drawBodhiLantern(x+dx,floor-109);
}

function drawBodhiRoof(x,y,half,height){
  const ridge=y-height;
  poly([[x-half-8,y-10],[x-half+10,y-5],[x-half+37,y-15],[x-25,ridge],
    [x+24,ridge],[x+half-37,y-15],[x+half-10,y-5],[x+half+8,y-10],
    [x+half-4,y],[x-half+4,y]],'#1d393a');
  for(let i=1;i<=3;i++){
    const reach=24+(half-35)*i/4;
    const row=ridge+(height-7)*i/4;
    rect(x-reach,row,reach*2,2,i%2?'#4d7771':'#3c625e');
    for(let j=-reach+8;j<reach-5;j+=12)rect(x+j,row+2,2,5,'#304f50');
  }
  rect(x-27,ridge-2,54,4,'#87a492');
  rect(x-half+5,y-2,half*2-10,4,'#aa8b65');
}

function drawBodhiLantern(x,y){
  rect(x-1,y,2,12,'#b79866');
  rect(x-7,y+11,14,15,'#803c37');
  rect(x-5,y+13,10,11,'#de8050');
  rect(x-2,y+13,4,11,'#f5b368');
  rect(x-5,y+25,10,2,'#e0ae65');
  rect(x-1,y+27,2,6,'#d4744f');
}

function drawBodhiMaster(x,y){
  glow(x-4,y-85,86,'#fff8be66');
  sevenAt(x,y,1.32);
  const ink='#382e36',pearl='#fff3d1',jade='#428983',robe='#18424c';
  sevenOval(0,-5,43,7,'#542e24');sevenOval(0,-8,41,6,'#d39745');
  sevenOval(0,-9,34,5,'#ffdb7e');
  const breath=Math.sin(t*2)*.7;
  ctx.translate(0,breath);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[0,-54],[19,-49],[27,-27],[38,-16],[37,-10],[6,-8],[0,-17]],ink);
    poly([[0,-53],[18,-47],[25,-25],[36,-16],[34,-11],[0,-12]],robe);
    poly([[8,-51],[18,-46],[21,-30],[13,-25],[10,-30]],jade);
    poly([[19,-24],[33,-19],[35,-14],[23,-14],[6,-18]],'#599d8e');
    poly([[12,-21],[27,-17],[12,-18],[-1,-14]],'#f4c77d');
    ctx.restore();
  }
  poly([[-14,-48],[10,-50],[8,-26],[-9,-27]],'#ead6a5');
  poly([[9,-49],[15,-44],[-9,-26],[-14,-30]],jade);
  for(let i=0;i<9;i++)sevenOval(i*2.7-12,-37+8*Math.sin(i*.39),1.7,1.7,'#b15b32');
  for(const side of [-1,1]){
    sevenAt(0,0,1,side);
    poly([[4,-15],[20,-20],[29,-17],[36,-15],[31,-12],[12,-11]],'#277271');
    poly([[5,-14],[20,-18],[31,-15],[22,-15],[14,-13]],'#f7db89');
    sevenDisc(20,-37,4,'#e5bc67');sevenDisc(20,-37,2,'#85fff1');
    ctx.restore();
  }
  sevenOval(-5,-65,16,16,ink);
  sevenOval(1,-85,7,7,ink);sevenOval(1,-85,5,6,pearl);
  rect(-7,-81,16,4,'#b98435');rect(-13,-81,28,1,'#ffe9a3');
  sevenOval(-2,-65,16,15,'#c0c5b4');
  sevenOval(-3,-68,15,11,pearl);
  sevenOval(-6,-62,12,12,'#e3a573');sevenOval(-8,-65,10,8,'#ffcf90');
  sevenOval(5,-60,3,5,'#f7bd80');
  for(const xx of [-16,-7]){
    rect(xx,-62,5,1.5,ink);
    poly([[xx-1,-64],[xx+1,-67],[xx+9,-68],[xx+5,-65]],pearl);
  }
  rect(-11,-60,2,2,'#ba7354');
  rect(-12,-72,10,1,'#da9368');rect(-9,-70,8,1,'#eaa170');
  poly([[2,-75],[8,-81],[14,-77],[10,-69],[6,-71]],'#e7bd62');
  sevenDisc(9,-76,3,'#256f75');rect(8,-78,2,2,'#b9ffed');
  poly([[10,-70],[17,-65],[23,-46],[16,-55],[14,-47],[10,-60]],'#8aaba7');
  poly([[-17,-55],[-11,-58],[-4,-55],[3,-58],[1,-44],[-7,-33],[-11,-29],[-15,-33],[-16,-42]],'#bec7b6');
  poly([[-17,-54],[-11,-57],[-5,-54],[1,-55],[-5,-40],[-13,-30],[-10,-43],[-15,-38]],pearl);
  const sway=Math.sin(t*2.4)*1.5;
  poly([[-16,-51],[-10,-42],[-11+sway,-30],[-16+sway,-25],[-14,-36]],'#fef8dd');
  poly([[-7,-51],[-4,-44],[-9+sway,-30],[-6,-41]],'#8fb4ae');
  poly([[-12,-57],[-4,-58],[1,-62],[-2,-56],[5,-51],[-1,-51]],'#fffbe9');
  rect(-13,-53,5,1,'#a57253');
  poly([[6,-70],[11,-68],[12,-48],[20,-34],[9,-39],[5,-53]],pearl);
  poly([[-20,-38],[-9,-31],[-2,-31],[0,-23],[-17,-21],[-24,-27]],jade);
  rect(-9,-30,12,5,'#ffca89');
  // Bamboo-handled whisk tucked into the sleeve.
  poly([[20,-22],[17,-22],[-21,-48],[-21,-51]],'#ab6436');
  poly([[-21,-51],[-28,-47],[-29,-29],[-39,-17],[-31,-19],[-24,-28],[-19,-47]],pearl);
  for(let i=0;i<3;i++)poly([[-23,-48],[-26-i,-30],[-36-i*2+sway,-19],[-30-i*2,-28]],'#ccdac7');
  rect(-24,-49,6,4,'#dfaa48');rect(10,-30,6,6,'#ffd194');
  ctx.restore();
}
function drawBodhiHall(){
  const c=cam,floor=bodhiHall.floor,door=bodhiHall.entry+12-c,master=bodhiHall.teacher-c;
  rect(0,0,W,H,lightGradient(0,0,0,H,[[0,'#1f2c34'],[.43,'#80533e'],[.84,'#c79355'],[1,'#593639']]));
  for(let i=0;i<6;i++){
    const x=-38+i*190-c;
    rect(x,101,177,300,'#603930');rect(x+4,104,169,275,'#c19362');
    rect(x+8,108,161,264,'#dab079');
    if(i>0&&i!==4){
      sevenDisc(x+88,235,76,'#773b29');
      ctx.save();ctx.beginPath();ctx.arc(x+88,235,69,0,Math.PI*2);ctx.clip();
      rect(x+13,160,150,150,'#f4d993');
      karst(x+65,175+i%3*26,77,159,'#719a89','#95b695','#c6cb94');
      sevenPine(x+(i%2?135:39),314,.74+i%3*.21);
      for(let j=-2;j<=2;j++)rect(x+86+j*26,164,3,145,'#5b412c');
      rect(x+16,207,144,3,'#5b412c');rect(x+16,267,144,3,'#5b412c');
      ctx.restore();
      lightShaft(x+120,159,312,66,'#fff1b064');
    }
    sevenBand(x+172,90,20,336,['#3b2224','#a85730','#743730','#391f23']);
    for(const y of [99,112,379,405])rect(x+168,y,28,6,'#deac5e');
    for(let j=0;j<9;j++)rect(x+j*21,0,11,97,'#49292a');
    rect(x,80,196,24,'#69362d');rect(x,85,196,4,'#d89948');
    rect(x,384,174,20,'#643928');
  }
  for(const i of [1,3,5])drawBodhiLantern(-38+i*190-c,102);
  rect(door-34,241,68,185,'#533128');
  rect(door-29,248,58,178,'#f6daa0');
  for(let j=0;j<5;j++)rect(door-29+14*j,247,4,179,'#73412a');
  rect(door-39,238,78,6,'#dcac64');
  rect(0,floor,W,114,lightGradient(0,floor,0,H,[[0,'#d7a467'],[.15,'#97563c'],[1,'#341e28']]));
  for(let j=0;j<6;j++){
    const y=floor+j*19;rect(0,y,W,2,'#44232a');rect(0,y+2,W,1,'#ffda8788');
    for(let i=0;i<8;i++)rect(i*161-c%161+j%2*70,y,2,20,'#613436');
  }
  rect(master-47,109,94,190,'#375655');rect(master-39,117,78,174,'#ffedb3');
  for(const y of [107,293])rect(master-56,y,112,6,'#59302b');
  ctx.save();ctx.textAlign='center';ctx.font='bold 42px serif';ctx.fillStyle='#314445';ctx.fillText('道',master,212);ctx.restore();
  rect(master+18,270,9,14,'#ae412e');
  for(const d of [-1,1]){
    const x=master+d*105;
    rect(x-23,363,46,63,'#60342b');rect(x-26,359,52,6,'#945434');
    sevenOval(x,347,16,13,'#a47039');rect(x-20,337,40,5,'#e9b852');
    for(let j=-1;j<=1;j++)rect(x+j*5,316,2,23,'#8e3428');
    for(let j=0;j<12;j++)sevenOval(x+Math.sin(t+j*.35)*6,313-j*5,3+j*.5,4,'#fff2c637');
  }
  glow(master,339,117,'#ffe09d87');drawBodhiMaster(master,floor);
  sevenMotes(0,120,W,296,43,'#fff1ab',.09);

  contactShadow(player.x+12-c,player.y+player.h,24);
  drawPlayerMonkey(player.x+12-c,player.y+1,player.face,player.ground&&!!player.vx);
  drawParticles(c);
  if(mode==='play'&&nearBodhiExit())drawBodhiLabel('[ E ] 离开道观',door,232);
}

function drawTransformation(camera){
  const {x,y,face,vx}=player;
  if(transformedForm.id==='cloud'){
    const center=x+12-camera, base=y+33, bob=Math.sin(t*13)*2;
    const stream=keys.has('ArrowLeft')||keys.has('ArrowRight')||keys.has('KeyA')||keys.has('KeyD');
    glow(center,base,56,'#f4d47b4c');
    poly([[center-39,base+4+bob],[center-34,base-1+bob],[center-20,base-3+bob],
      [center-13,base-10+bob],[center+3,base-10+bob],[center+11,base-6+bob],
      [center+25,base-6+bob],[center+34,base+1+bob],[center+27,base+9+bob],
      [center-24,base+10+bob]],'#ba8e59');
    rect(center-34,base+1+bob,61,6,'#ebbe67');
    rect(center-21,base-3+bob,47,6,'#ffe6a4');
    rect(center-11,base-8+bob,23,5,'#fff2c7');
    for(let i=0;i<5;i++){
      const trail=center-face*(33+(i*13+t*220)%67);
      rect(trail,base+3+i%3*3,stream?16:7,2,i%2?'#ffdd92a8':'#fff0c0b0');
    }
    const riderScale=powerUpActive()?GIANT_BODY_SCALE:1;
    sevenAt(center,base-7+bob,riderScale,face);
    monkey(0,-33,1,false,1,false,hasStaff);
    if(hasStaff)drawHeldStaff();
    ctx.restore();
    return;
  }
  if(transformedForm.id==='crane'){
    drawCrane(x+12-camera,y+15,face);
    return;
  }
  ctx.save();
  ctx.translate(Math.round(x+12-camera),Math.round(y+(transformedForm.flight?15:34)));
  ctx.scale(face,1);
  switch(transformedForm.id){
    case 'fly':{
      const wing=Math.round(Math.sin(t*42)*3);
      poly([[-4,0],[-11,-4-wing],[-12,-7-wing],[-6,-7-wing],[1,-2]],'#365460');
      poly([[-4,-1],[-10,-4-wing],[-10,-6-wing],[-6,-6-wing],[-1,-2]],'#b3dbd5');
      poly([[-3,0],[-9,4+wing],[-5,6+wing],[2,2]],'#719c9e');
      rect(-7,-2,10,6,'#262b3c');
      rect(-6,-2,7,3,'#4f7481');
      rect(-4,0,1,4,'#354957');
      rect(-6,3,2,2,'#2d3544');rect(-2,3,2,2,'#2d3544');
      rect(1,-3,6,6,'#422a38');
      rect(3,-2,4,4,'#bd5360');rect(4,-2,2,1,'#f3a491');
      break;
    }
    case 'tiger':{
      const bite=tigerBite?Math.min(1,(t-tigerBite.at)/.8):null;
      if(tigerBite&&tigerBite.face!==face)ctx.scale(-1,1);
      if(bite!==null){
        const crouch=Math.sin(Math.PI*Math.min(1,bite/.375));
        ctx.translate(12*Math.sin(Math.PI*bite),3*crouch);
        ctx.rotate(-.05*crouch+.05*Math.sin(bite*Math.PI*2));
      }
      drawTigerBody(vx,bite);break;
    }
    case 'squirrel':{
      const tail=climbingTree?3:Math.round(Math.sin(t*13)*2);
      const stride=vx?Math.round(Math.sin(t*24)*3):0;
      const dark='#512f30', russet='#bf613e', amber='#e98b51', cream='#f1cc97';
      poly([[-8,-3],[-20,-6],[-28,-14-tail],[-28,-23-tail],[-22,-29-tail],
        [-14,-28-tail],[-9,-22-tail],[-12,-16-tail],[-15,-13-tail],[-8,-9]],dark);
      poly([[-9,-6],[-20,-9],[-26,-15-tail],[-26,-22-tail],[-21,-27-tail],
        [-15,-26-tail],[-11,-22-tail],[-14,-17-tail],[-19,-15-tail],[-15,-11]],russet);
      poly([[-25,-21-tail],[-21,-26-tail],[-16,-25-tail],[-13,-22-tail],
        [-19,-23-tail],[-22,-19-tail],[-21,-15-tail]],amber);
      poly([[-11,-4],[-10,-13],[-4,-17],[5,-15],[9,-8],[8,-2],[-7,-1]],dark);
      poly([[-9,-5],[-7,-13],[-3,-15],[4,-13],[7,-8],[5,-3],[-5,-3]],russet);
      poly([[0,-12],[6,-16],[9,-12],[8,-6],[5,-4],[2,-6]],cream);
      poly([[3,-17],[3,-24],[7,-25],[9,-20],[13,-20],[16,-16],[18,-13],[14,-10],[6,-11]],dark);
      rect(5,-22,2,4,'#dd986f');rect(6,-18,8,6,amber);
      rect(11,-14,6,3,cream);rect(11,-17,2,2,dark);rect(12,-17,1,1,'#fff2cc');
      rect(-8+stride,-4,6,4,dark);rect(5-stride,-4,6,4,dark);
      rect(-7+stride,-2,5,1,amber);rect(6-stride,-2,4,1,cream);
      break;
    }
  }
  ctx.restore();
}

function drawCrane(x,y,face){
  ctx.save();
  ctx.translate(Math.round(x),Math.round(y));
  ctx.scale(face,1);
  const wing=Math.round(Math.sin(t*14)*13);
  const farWing=Math.round(Math.sin(t*14-.45)*10);
  const ink='#313341', shadow='#a5adad', white='#f9efd9';
  poly([[-9,-4],[-21,farWing-13],[-14,farWing-17],[1,farWing-5],[6,-4]],'#687786');
  poly([[-9,-2],[-18,farWing-12],[-14,farWing-15],[-1,farWing-6],[5,-3]],'#d9ddd1');
  poly([[-9,3],[-23,7],[-32,7],[-33,9],[-20,9],[-6,5]],'#805f4c');
  poly([[-24,-4],[-13,-5],[1,-4],[9,-10],[16,-14],[23,-14],[27,-10],
    [24,-6],[17,-7],[11,0],[3,6],[-13,7],[-22,3]],ink);
  poly([[-21,-3],[-10,-3],[2,-2],[10,-8],[16,-12],[23,-12],[25,-10],
    [22,-8],[17,-9],[10,-1],[2,4],[-11,5],[-19,2]],white);
  poly([[-17,1],[-6,2],[4,0],[1,4],[-11,5]],shadow);
  rect(20,-14,5,2,'#b84340');rect(23,-11,1,1,ink);
  poly([[25,-11],[35,-9],[25,-8]],'#edbe69');
  poly([[-13,2],[-25,wing-12],[-28,wing-19],[-24,wing-19],[-14,wing-12],
    [-7,wing-8],[3,0],[-5,6]],ink);
  poly([[-12,1],[-23,wing-12],[-25,wing-17],[-20,wing-14],[-12,wing-9],
    [-6,wing-6],[1,0],[-5,4]],white);
  poly([[-21,wing-11],[-17,wing-9],[-11,wing-4],[-5,1],[-12,0]],shadow);
  ctx.restore();
}

const thirdRoutes={
  mountain:[
    {x:-90,y:434,w:680},{x:630,y:404,w:185},{x:855,y:434,w:153},
    {x:1008,y:454,w:207},{x:1215,y:434,w:635}
  ],
  palace:[
    {x:-80,y:441,w:440},{x:398,y:403,w:165},{x:603,y:373,w:174}
  ],
  underworld:[
    {x:-80,y:440,w:415},{x:371,y:408,w:155},{x:566,y:381,w:190},
    {x:794,y:427,w:205},{x:1040,y:390,w:178},{x:1260,y:430,w:590}
  ]
};
const caveBridge=Array.from({length:25},(_,i)=>({
  x:981+i*10,y:Math.round(434-Math.sin(i*Math.PI/24)*56),w:10,depth:12,bridge:true
}));
const mountainBridgeRoute=[...caveBridge,...thirdRoutes.mountain];
const royalHalls={
  palace:{door:694,throne:965,floor:373,inside:[{x:640,y:430,w:1212}],name:'水晶宫'},
  underworld:{door:1355,throne:1640,floor:430,inside:[{x:1300,y:430,w:550}],name:'森罗殿'}
};
let hallEntered=false;
let thirdScene='mountain', hasStaff=false, namesCleared=false, trained=false, dragonSpoken=false, returnedFromUnderworld=false;
const SLAM_WINDUP=.36;
const SLAM_STAMINA_COST=50;
let slamActive=false, slamGiant=false, slamImpact=null, slamStartY=0;
const GIANT_STAFF_WINDUP=.92;
const staffWaves=[];
let health=100, maxHealth=100, lives=3, immuneUntil=0, combo=0, swingAt=-Infinity, swingFacing=1;
let bookPage=0, demons=[];
const damageNumbers=[];
let thirdPeachesTaken=new Set();
const thirdPeaches={mountain:[[470,398],[920,398]],palace:[[476,369],[229,407],[625,338]],underworld:[[456,374],[888,391],[1330,395]]};
const staffDamage=[7,10,12,18,26];
const staffMoves=[
  {start:-2.35,end:.85,reach:50,time:.34},
  {start:2.55,end:-.32,reach:59,time:.35},
  {start:-2.57,end:.67,reach:66,time:.38},
  {start:-1.95,end:1.3,reach:61,time:.43},
  {start:-2.65,end:1.36,reach:71,time:.55}
];
let staffFinisher=false;
const monkeyNames=['孙悟空','通背猿猴','赤尻马猴','山中猕猴'];
const deathBook=[
  ['羽族名册',['白鹭','山雀','苍鹰']],
  ['走兽名册',['山鹿','白狐','野兔']],
  ['猴属名册',monkeyNames],
  ['水族名册',['鲤鱼','河蟹','青虾']]
];

function saveChapterThree(){
  return writeGameSave({
    defeated:demons.filter(d=>d.hp<=0).map(d=>d.spawnId),
    chapter:3,scene:thirdScene,hallEntered,hasStaff,energy,thirdPeaches:[...thirdPeachesTaken],trained,dragonSpoken,namesCleared,returnedFromUnderworld,checkpoint,...vitalSave()
  });
}
function resetDemons(defeated=[]){
  const spawns=thirdScene==='palace'&&hasStaff?[
    {x:637,min:616,max:670,y:373,dir:1,kind:'shrimp'},
    {x:521,min:477,max:553,y:403,dir:1,kind:'crab'},
    {x:447,min:407,max:478,y:403,dir:1,kind:'shrimp'},
    {x:308,min:263,max:346,y:441,dir:1,kind:'crab'},
    {x:237,min:189,max:273,y:441,dir:1,kind:'shrimp'},
    {x:162,min:117,max:204,y:441,dir:1,kind:'crab'}
  ]:[
    {x:861,min:822,max:985,y:427,dir:1,kind:'ghost',red:false},
    {x:1120,min:1060,max:1192,y:390,dir:-1,kind:'ghost',red:true},
    {x:1375,min:1285,max:1455,y:430,dir:1,kind:'warden',red:true},
    {x:300,min:228,max:321,y:440,dir:-1,kind:'ghost',red:true},
    {x:442,min:385,max:510,y:408,dir:1,kind:'ghost'},
    {x:610,min:576,max:659,y:381,dir:-1,kind:'ghost',red:true},
    {x:730,min:676,max:743,y:381,dir:-1,kind:'ghost'},
    {x:972,min:905,max:984,y:427,dir:-1,kind:'ghost',red:true},
    {x:1194,min:1137,max:1202,y:390,dir:-1,kind:'ghost'}
  ];
  const stats={
    ghost:{hp:50,damage:20,speed:102,windup:.32,recovery:.95,reach:37},
    warden:{hp:66,damage:28,speed:132,windup:.25,recovery:.72,reach:37},
    shrimp:{hp:60,damage:20,speed:121,windup:.38,recovery:.85,reach:78},
    crab:{hp:70,damage:30,speed:81,windup:.63,recovery:1.42,reach:46}
  };
  demons=spawns.map(demon=>{
    const spec=stats[demon.kind];
    const spawnId=demon.kind+'-'+demon.x;
    return {...demon,...spec,spawnId,hp:defeated.includes(spawnId)?0:spec.hp,maxHp:spec.hp,strikeAt:0,readyAt:0,vy:0,ground:true,aggro:false,landing:null};
  });
}
function startChapterThree(saved){
  const previousEnergy=chapter===2?energy:0;
  reset();
  chapter=3;
  learned=true;
  energy=Math.max(0,Math.min(10,saved?.energy??previousEnergy));
  thirdPeachesTaken=new Set(saved?.thirdPeaches||[]);
  transformedUntil=0;
  renderEnergy();
  thirdScene=saved?.intro?'mountain':(saved?.scene??'mountain');
  if(!thirdRoutes[thirdScene])thirdScene='mountain';
  hasStaff=!saved?.intro&&(thirdScene==='underworld'||!!saved?.hasStaff);
  trained=!!saved?.trained;
  dragonSpoken=!!saved?.dragonSpoken||hasStaff;
  returnedFromUnderworld=thirdScene==='mountain'&&!saved?.intro&&!!saved?.returnedFromUnderworld;
  namesCleared=(thirdScene==='underworld'||returnedFromUnderworld)&&!!saved?.namesCleared;
  const hall=royalHalls[thirdScene];
  const savedX=saved?.intro?90:(saved?.checkpoint??90);
  hallEntered=!!hall&&!saved?.intro&&(
    saved?.hallEntered??(thirdScene==='palace'?dragonSpoken:namesCleared||savedX>=1490)
  );
  checkpoint=hall&&!hallEntered?Math.min(savedX,hall.door-24):savedX;
  restoreVitals(saved,hasStaff?150:100);
  immuneUntil=0;
  swingAt=-Infinity;
  combo=0;
  bookPage=0;
  resetDemons(saved?.defeated);
  placePlayerOnGround(currentThirdRoute(),checkpoint);
  cam=Math.max(0,Math.min(930,player.x-315));
  $('cover').hidden=true;
  $('hud').hidden=false;
  $('pause').hidden=false;
  $('chapterLabel').textContent='CHAPTER 03 / 龙宫与幽冥';
  $('hint').textContent='← → 移动，空格跳跃，E 互动，取得金箍棒后按 A 攻击，空中按 A 消耗 50 体力砸地。';
  if(saved&&!saved.intro){openThirdRoute();return;}
  chapterTwoDialogue([
    ['水帘洞','悟空学艺归来，见群猴用竹竿木刀练武，便想给它们弄些真兵器。'],
    ['傲来国','他驾风越海，从傲来国的武库取走一批刀枪剑戟，带回花果山。'],
    ['孙悟空','小的们，且随我列阵练练！']
  ],openThirdRoute);
}
// Narrative equipment state is independent of permanent unlocks. Replaying the
// duel restores the suit; replaying the furnace or loading chapter 7 never does.
let armorConfiscated=false;
function goldArmorBonus(){return !armorConfiscated&&progress.skills?.goldArmor?30:0;}
function confiscateArmor(){
  armorConfiscated=true;
  maxHealth=100+mansionHealthBonus();
  health=Math.min(health,maxHealth);
  refreshHealth();
}
function goldStaffBonus(){return progress.skills?.goldStaff?2:0;}
function roundHealth(value){
  return Math.round((value+Number.EPSILON)*100)/100;
}
function healthText(value){
  const rounded=roundHealth(value);
  return Number.isInteger(rounded)?String(rounded):rounded.toFixed(2);
}
function vitalSave(){return {health:roundHealth(health),maxHealth:roundHealth(maxHealth),lives,armorBonus:goldArmorBonus(),mansionBonus:mansionHealthBonus()};}
function restoreVitals(saved,fallbackMax=100){
  const additional=goldArmorBonus()-(saved?.armorBonus??0)+mansionHealthBonus()-(saved?.mansionBonus??0);
  const base=saved?.maxHealth??fallbackMax;
  // Pre-update saves may include both the 50 HP suit and the 30 HP upgrade.
  maxHealth=armorConfiscated?100+mansionHealthBonus():roundHealth(base+additional);
  const restored=armorConfiscated?(saved?.health??maxHealth)+mansionHealthBonus()-(saved?.mansionBonus??0):
    (saved?.health??base)+additional;
  health=roundHealth(Math.min(maxHealth,Math.max(1,restored)));
  lives=Math.min(3,Math.max(1,saved?.lives??3));
}
function showHealth(){
  $('health').hidden=false;
  refreshHealth();
}
function refreshHealth(){
  $('healthMeter').max=maxHealth;
  $('healthMeter').value=health;
  $('healthValue').textContent=healthText(health)+'/'+healthText(maxHealth);
  $('livesValue').textContent='命 '+lives+'/3';
}
function saveCurrentCheckpoint(){
  if(chapter===1)return save();
  if(chapter===2)return chapterTwoSave();
  if(chapter===3)return saveChapterThree();
  if(chapter===7)return saveChapterSeven();
  return chapter===4?saveChapterFour():saveChapterFive();
}
function showDamage(x,y,amount,isPlayer=false,critical=false){
  damageNumbers.push({x,y,amount,isPlayer,critical,at:t});
}
// Flying forms stop descending at y=350. Let the bottom of the cloud
// brush low fruit without increasing pickup range above or to either side.
function withinPeachHeight(y,radius){
  const dy=y-(player.y+17);
  return dy>=-radius&&dy<=(transformedForm?.flight?41:radius);
}
function healFromPeach(){
  const amount=roundHealth(Math.min(20,maxHealth-health));
  health=roundHealth(health+amount);
  refreshHealth();
  toast(amount>0?'仙桃 · 生命 +'+amount:'拾取仙桃');
}
function hurtPlayer(amount,combat=false){
  const base=combat&&!armorConfiscated&&[150,190].includes(maxHealth-goldArmorBonus())?Math.round(amount*.9):amount;
  const applied=combat&&powerUpActive()?roundHealth(base*.7):base;
  health=Math.max(0,roundHealth(health-applied));
  showDamage(player.x+12,player.y-8,applied,true);
  refreshHealth();
}
function respawnPlayer(route){
  clearGuardControl();
  frostFrozenUntil=frostSlowUntil=erlangStunUntil=0;
  if(chapter===4&&fourthScene==='nezha')clearNezhaFire();
  if(chapter===7){
    clearSeventhCombat();
    placePlayerOnGround(seventhCourt,seventhCourtCheckpoint);
    cam=seventhCamera(player.x);
    const boss=seventhEnemies.at(-1);
    boss.next=t+1.25;boss.y=430;boss.strikeAt=0;boss.whipAt=-Infinity;
    for(const enemy of seventhEnemies){enemy.castAt=0;enemy.frost=null;enemy.strikeAt=0;}
    if(seventhRingAt!==null)startSeventhRing(thunderDefeated());
    immuneUntil=t+1;
    return;
  }
  if(transformedForm){
    clearTransformation();
    $('counts').textContent=chapter>=3&&hasStaff?'如意金箍棒':'';
  }
  placePlayerOnGround(route,checkpoint);
  ensureLessonPeaches();
  const maxCam=chapter===1?2540:chapter===2?1010:chapter===3?930:chapter===4?fourthCameraLimit():fifthCameraLimit();
  cam=Math.max(0,Math.min(maxCam,player.x-315));
  immuneUntil=t+.85;
}
function fallAndRespawn(route){
  hurtPlayer(20);
  if(health===0){loseLife(route);return;}
  respawnPlayer(route);
  toast('坠落 · 生命 −20');
  saveCurrentCheckpoint();
}
function loseLife(route){
  if(death||mode==='gameover')return;
  powerUpUntil=0;
  lives=Math.max(0,lives-1);
  refreshHealth();
  clearTransformation();
  jumpRequestedUntil=-1;
  keys.clear();
  mode='dying';
  death={route,left:1.9};
  $('touch').hidden=true;
  $('pause').hidden=true;
  $('deathLives').textContent='剩余 '+lives+' 条命';
  $('deathPanel').hidden=false;
  chirp(151,62,.48,0,.10,'triangle');
}
function updateDeath(dt){
  death.left-=dt;
  if(death.left>0)return;
  const {route}=death;
  death=null;
  $('deathPanel').hidden=true;
  function revive(){
    health=maxHealth;
    refreshHealth();
    respawnPlayer(route);
    $('ending').hidden=true;
    $('touch').hidden=false;
    $('pause').hidden=false;
    keys.clear();
    mode='play';
    $('stage').focus?.({preventScroll:true});
    saveCurrentCheckpoint();
  }
  if(lives>0){revive();return;}
  mode='gameover';
  $('ending').hidden=false;
  $('ending').innerHTML='<div class="ending-summary"><span class="eyebrow">TRY AGAIN</span><h2>三条命已用完</h2></div><div class="ending-actions"><button id="retryCheckpoint" class="primary">重启本关 →</button></div>';
  $('retryCheckpoint').onclick=()=>{
    const restartChapter=chapter;
    writeGameSave({chapter:restartChapter,intro:true});
    loadChapter(restartChapter);
  };
}
function drawDamageNumbers(){
  for(let i=damageNumbers.length-1;i>=0;i--){
    const damage=damageNumbers[i];
    const age=t-damage.at;
    if(age>=.85){damageNumbers.splice(i,1);continue;}
    ctx.globalAlpha=1-age/.85;
    ctx.font='bold 16px system-ui';
    ctx.fillStyle=damage.isPlayer?'#ff9b87':damage.critical?'#ffad64':'#ffe29a';
    ctx.fillText((damage.critical?'暴击 ':'')+'−'+healthText(damage.amount),damage.x-cam-10,damage.y-age*34);
  }
  ctx.globalAlpha=1;
}
function openThirdRoute(){
  mode='play';
  $('stage').focus?.({preventScroll:true});
  $('touch').hidden=false;
  $('staffButton').hidden=!hasStaff;
  $('giantStaffButton').hidden=!hasGiantStaffSkill();
  $('cloneButton').hidden=!hasGiantStaffSkill()||!clonesAllowed();
  $('bindButton').hidden=!progress.skills?.binding;
  $('spellButton').hidden=false;
  $('cloudButton').hidden=false;
  $('energy').hidden=false;
  $('stamina').hidden=false;
  renderStamina();
  showHealth();
  $('area').textContent={mountain:'花果山 · 水帘洞',palace:'东海 · 水晶宫',underworld:'幽冥 · 森罗殿'}[thirdScene];
  $('counts').textContent=hasStaff?'如意金箍棒':'';
  refreshHealth();
  const quest=thirdScene==='mountain'
    ? returnedFromUnderworld?'从桥边走回猴群，告诉它们幽冥的事':trained?'走上小拱桥，按 E 下到河边，再潜入东海':'找到猴群，带它们操练兵器'
    : thirdScene==='palace'
      ? hasStaff?(hallEntered?'往左走，按 E 离开水晶宫':'击退宫外的虾兵蟹将，返回花果山'):dragonSpoken?'前往海藏，取定海神针':'走近龙王的宝座'
      : namesCleared?(hallEntered?'往左走，按 E 离开森罗殿':'原路返回幽冥入口，回花果山'):'穿过幽冥，去阎王宝座前';
  const hall=royalHalls[thirdScene];
  chapterTwoQuest(hall&&awaitingHallEntry()?'走到'+hall.name+'门前，按 E 入殿':quest);
  saveChapterThree();
}
function switchThirdScene(scene,x=90){
  thirdScene=scene;
  hallEntered=false;
  checkpoint=x;
  cam=Math.max(0,Math.min(930,x-315));
  placePlayerOnGround(thirdRoutes[scene],x);
}
// The body stays under the pine; only the spirit crosses the gate.
let thirdDream=null,underworldDescentAt=0,underworldSoundStep=0;
const UNDERWORLD_DESCENT_TIME=5.6;
function returnFromPalace(){
  switchThirdScene('mountain');
  combatClones.length=staffWaves.length=damageNumbers.length=particles.length=0;
  swingAt=-Infinity;slamActive=slamGiant=staffFinisher=false;
  $('area').textContent='花果山 · 水帘洞';
  $('quest').hidden=true;
  chapterTwoDialogue([
    ['水帘洞 · 庆功宴','悟空把金箍棒变大变小，逗得群猴齐声喝彩。众猴捧来椰酒，为大王接风。'],
    ['花果山 · 松阴下','日头正高，酒过数巡，悟空已有了几分醉意。他往松阴下一靠，不一会儿就睡着了。'],
    ['梦中 · 勾魂小鬼','文书上写得明白，花果山水帘洞，孙悟空。就是他了！'],
    ['梦中 · 另一只小鬼','时辰到了！快套上勾魂索，带他回幽冥交差。']
  ],()=>{
    mode='underworldDescent';
    underworldDescentAt=t;
    $('touch').hidden=true;
    for(const id of ['hud','health','energy','stamina'])$(id).hidden=true;
    $('hint').textContent='梦中 · 两个小鬼正把悟空的魂魄牵往鬼门关';
    keys.clear();jumpRequestedUntil=-1;
    noiseHit(.65,.10,1900,100);
    for(let i=0;i<4;i++){
      noiseHit(.085,.075,7800,1700,.83+i*.14);
      chirp(1540-i*91,690,.105,.85+i*.14,.045,'triangle');
    }
    underworldSoundStep=0;
  },i=>{thirdDream=[null,'sleep','summons','chains'][i];});
}
function drawDreamPine(wake){

  riverscape(0,'hills');
  for(let i=0;i<8;i++)sevenPine(i*148-38,439,1.1+(i%3)*.45);
  rect(0,335,W,111,lightGradient(0,335,0,446,[[0,'#c1ebc700'],[1,'#487658']]));
  for(const x of [463,752,878])lightShaft(x+Math.sin(t*.4)*7,0,448,68,'#fff8b64d');
  tree(236,429,2.13);tree(958,443,1.74);
  rect(0,426,W,114,lightGradient(0,426,0,540,[[0,'#9cba59'],[.24,'#739346'],[1,'#34634a']]));
  sevenOval(211,439,215,19,'#193f3a64');
  sevenOval(121,454,165,13,'#193f3a45');
  for(let i=0;i<97;i++){
    const x=i*109%966, yy=427+(i*41)%70;
    rect(x,yy,7+i%7*4,2,i%2?'#d4e58990':'#4c7642');
    if(x<260||x>750)poly([[x-3,yy],[x-7+Math.sin(t+i)*3,yy-8-i%11],[x+2,yy]],'#629769');
  }
  sevenMotes(20,210,910,223,36,'#fff4b9',.17);
  sevenOval(307,427,84,9,'#101b309c');
  poly([[182,428],[227,408],[246,382],[267,401],[296,407],[326,427]],'#332e31');
  poly([[206,421],[234,408],[240,396],[241,410]],'#584338');
  poly([[252,398],[261,406],[284,412],[294,420],[269,413]],'#77543b');
  // Plant the sleeping body on the roots, with his staff resting in the grass.
  sevenAt(336,435,1.43,1,1.55);drawStaffShaft(-46,88);ctx.restore();
  if(!wake){
    poly([[261,416],[278,403],[305,400],[332,415],[342,427],[251,427]],'#28393a');
    poly([[261,415],[277,403],[307,399],[323,412],[294,407]],'#516445');
  }
  sevenAt(327,wake?422:417,1.7,1,wake?-.23:-.96+.025*Math.sin(t*2.4));
  monkey(0,-33,1,false,1,false,true,{sleep:!wake});ctx.restore();
  if(!wake){
    for(let i=0;i<3;i++){
      const u=(t*.41+i/3)%1;
      ctx.save();ctx.globalAlpha*=.7*Math.sin(Math.PI*u);
      sevenOval(301+u*25,361-41*u,3+u*3,2+u*3,'#c4ffebaa');ctx.restore();
    }
  }
}
function drawSoulChain(x1,y1,x2,y2,sag){
  const count=Math.max(2,Math.ceil(Math.hypot(x2-x1,y2-y1)/7));
  const point=u=>[x1+(x2-x1)*u,y1+(y2-y1)*u+sag*4*u*(1-u)];
  for(let i=0;i<count;i++){
    const [x,y]=point(i/count),[xx,yy]=point((i+1)/count);
    sevenAt((x+xx)/2,(y+yy)/2,1,1,Math.atan2(yy-y,xx-x));
    rect(-5,-3,10,6,'#142139');rect(-4,-2,8,4,i%2?'#7899b2':'#c8e9e9');
    if(i%2===0)rect(-2,-1,5,2,'#17283c');
    ctx.restore();
  }
}
function drawDreamGate(){
  for(const d of [-1,1]){
    sevenAt(807,440,1,d);
    poly([[74,0],[91,-140],[122,-191],[134,-132],[180,-105],[210,26]],'#251c34');
    sevenBand(57,-178,27,179,['#341729','#974337','#532537','#211b33']);
    rect(54,-155,33,6,'#c18350');rect(49,-20,44,20,'#3a2c3b');
    glow(74,-83,46,'#ff743e91');drawNezhaFlameTongue(74,-61,18,47,d+1);
    rect(61,-63,26,6,'#db8945');ctx.restore();
  }
  rect(750,261,114,181,'#0b0d1b');
  for(let i=0;i<6;i++){
    const w=58+i*10;
    rect(807-w,431+i*6,w*2,6,'#372337');rect(807-w,431+i*6,w*2,1,'#b46850');
    rect(805,433+i*6,3,4,'#692f43');
  }
  for(let j=0;j<13;j++){
    const xx=710+j*16;
    rect(xx,239-Math.abs(j-6)*1.4,4,13,'#3d2633');
    rect(xx,251,8,4,'#a5543d');
  }
  for(const d of [-1,1]){
    sevenAt(807,438,1,d);
    poly([[58,0],[58,-169],[43,-152],[43,-18]],'#551d32');
    for(let j=0;j<5;j++)rect(48,-140+j*24,4,5,'#e0a55d');
    for(let j=0;j<3;j++)rect(55,-109+j*22,30,4,'#a2684f');
    rect(91,-179,2,53,'#ac8160');
    rect(85,-134,15,22,'#912e2e');rect(88,-133,9,19,'#ff8649');
    rect(90,-111,3,9,'#ce7437');
    ctx.restore();
  }
  glow(807,405,95,'#ea4e3980');
  poly([[685,224],[725,227],[807,199],[889,227],[929,224],[897,252],[715,252]],'#1d1728');
  poly([[688,224],[726,225],[807,197],[888,225],[926,224],[887,230],[807,205],[727,230]],'#de955b');
  rect(710,253,194,6,'#9e5839');rect(751,233,112,39,'#bc7448');rect(754,236,106,33,'#27192b');
  ctx.save();ctx.textAlign='center';ctx.fillStyle='#ffdd8b';ctx.font='bold 21px serif';ctx.fillText('鬼 门 关',807,260);ctx.restore();
  sevenMotes(740,275,128,160,33,'#ffc07d',.42);
}
function drawUnderworldDescent(){
  const travel=mode==='underworldDescent';
  const age=travel?t-underworldDescentAt:0;
  const wake=thirdDream==='wake';
  drawDreamPine(wake);
  if(wake||thirdDream==='sleep')return;
  const rise=heavenEase((age-.18)/1.26);
  const crossing=heavenEase((age-1.6)/3.5);
  const veil=heavenEase((age-1.4)/1.9);
  const appear=thirdDream==='summons'?heavenEase((t-dialogueBeatAt)/.8):1;
  if(veil>0){
    ctx.save();ctx.globalAlpha=veil;
    drawDepths(crossing*610,false);
    rect(0,434,W,106,'#211a2b');
    for(let i=0;i<27;i++)rect(i*54-crossing*313,435+i%3*9,49,4,'#815057');
    for(let i=0;i<9;i++){
      const x=i*161-crossing*458;
      sevenCloud(x,360+(i%3)*20,1,'#592d485c','#ab576641');
      if(x<673){
        rect(x,395,13,39,'#211427');rect(x-3,392,19,6,'#843a34');
        glow(x+7,381,34,'#ff592586');drawNezhaFlameTongue(x+6,393,12,28,i);
      }
    }
    sevenMotes(0,276,W,153,64,'#ffbb76',.29);
    drawDreamGate();ctx.restore();
  }
  // Retreat into the depth of the arch while keeping both shackles attached.
  const recede=heavenEase((age-3.78)/1.38);
  const sx=291+229*rise+287*crossing,sy=395-18*rise+47*crossing+Math.sin(4*t)*4;
  const rear=425+95*(1-appear)+296*crossing,front=615+198*(1-appear)+273*crossing;
  const floor=426+8*crossing,step=travel?Math.sin(t*14)*Math.sin(crossing*Math.PI):0;
  ctx.save();ctx.globalAlpha=appear*(1-heavenEase((age-4.95)/.45));
  ctx.translate(807,434-39*recede);
  ctx.scale(1-recede*.64,1-recede*.64);
  ctx.translate(-807,-434);
  for(const [x,face,isRed] of [[rear,1,false],[front,-1,true]]){
    sevenOval(x,floor,33,5,'#130d2b91');
    glow(x,floor-46,61,isRed?'#ff715335':'#70fffb39');
    drawJailer(x,floor,face,1.66,isRed,'escort',step*face);
  }
  if(thirdDream==='summons'){
    sevenAt(front-40,floor-46,1,1,-.08);
    rect(-15,-40,30,55,'#f8deb0');rect(-18,-41,36,4,'#aa6642');rect(-18,13,36,4,'#aa6642');
    ctx.save();ctx.font='bold 12px serif';ctx.fillStyle='#70312e';ctx.textAlign='center';
    [...'孙悟空'].forEach((ch,i)=>ctx.fillText(ch,0,-24+i*14));ctx.restore();ctx.restore();
  }else{
    if(rise>0){
      ctx.save();ctx.globalAlpha*=rise*.86;
      glow(sx,sy-53,76,'#9cf6ffac');
      sevenMotes(sx-43,sy-131,87,146,29,'#b7fffa',.63);
      sevenAt(sx,sy,1.58,1,-.43*(1-rise)-.15*step);
      monkey(0,-33,1,false,1,false,true,{sleep:true,air:-.7});ctx.restore();ctx.restore();
    }
    const clasp=heavenEase((age-.58)/.81);
    const cx=522+(sx-522)*clasp,cy=390+(sy-25-390)*clasp;
    drawSoulChain(rear+32,floor-37,cx,cy,25-18*clasp);
    drawSoulChain(cx,cy,front-32,floor-37,25-18*clasp);
    if(clasp>.5){
      rect(cx-20,cy-4,40,8,'#20314b');rect(cx-19,cy-2,38,3,'#c3e5eb');
      rect(cx-4,cy-6,9,11,'#edb657');rect(cx-1,cy-3,3,5,'#623f37');
    }
  }
  ctx.restore();
  if(travel){
    ctx.save();ctx.globalAlpha=heavenEase((age-4.83)/.77);rect(0,0,W,H,'#171020');ctx.restore();
  }
}


function meetDragon(){
  chirp(138,196,.58,0,.06,'triangle');
  chapterTwoDialogue([
    ['东海龙王','上仙到水晶宫来，有何贵干？'],
    ['孙悟空','我来借一件称手的兵器。你先前拿来的刀枪画戟，分量都太轻。'],
    ['东海龙王','海藏里有一根定海神铁。你沿殿向右走，若能拿得动，便试试它。'],
    {q:'龙王让悟空去海藏试什么？',a:['定海神铁','一把宝剑','一面宝镜'],right:0,why:'普通兵器太轻，龙王便指点悟空去试定海神铁。'}
  ],()=>{dragonSpoken=true;checkpoint=850;openThirdRoute();});
}
function interactChapterThree(preview=false){
  if(t<transformedUntil){if(!preview)toast('恢复原形后即可互动。');return;}
  if(thirdScene==='mountain'){
    if(returnedFromUnderworld){
      if(player.x>=235&&player.x<=490){
        if(preview)return '和猴群交谈';
        chapterTwoDialogue([
          ['猴群','大王回来了！方才你在松阴下睡得好沉。'],
          ['孙悟空','我到了幽冥，把咱们猴属的名字从生死簿上划去了。'],
          ['水帘洞','群猴听罢齐声欢呼。龙宫与冥司也各自上表，奏闻天庭。']
        ],finishChapterThree);
      }else if(!preview)toast($('questTitle').textContent);
      return;
    }
    if(!trained&&player.x>=235&&player.x<=490){
      if(preview)return '操练兵器';
      chapterTwoDialogue([
        ['猴群','列阵！举刀！挺枪！出剑！'],
        ['孙悟空','这些凡间兵器给孩儿们练手还行，我一用力就觉得太轻，根本不趁手。'],
        ['老猴','洞中小拱桥下的河水通着东海。大王何不去龙宫求一件宝物？']
      ],()=>{trained=true;openThirdRoute();});
    }else if(!returnedFromUnderworld&&trained&&player.x>=1010&&player.x<=1192&&player.ground&&player.y+player.h===454){
      if(preview)return '潜入东海';
      switchThirdScene('palace');
      openThirdRoute();
    }else if(trained&&standingAboveRiver()){
      if(preview)return '下到桥边';
      player.y=454-player.h;
      player.vy=0;
      toast('来到桥下。再按 E 潜入东海。');
    }else if(!preview)toast($('questTitle').textContent);
    return;
  }
  const hall=royalHalls[thirdScene];
  if(hall&&awaitingHallEntry()){
    if(atRoyalDoor(hall)){
      if(preview)return '入殿';
      hallEntered=true;
      checkpoint=hall.door;
      placePlayerOnGround(currentThirdRoute(),checkpoint);
      noiseHit(.25,.10,620,170);
      openThirdRoute();
    }else if(!preview)toast($('questTitle').textContent);
    return;
  }
  if(hallEntered&&(hasStaff&&thirdScene==='palace'||namesCleared)&&player.ground&&player.x<=hall.door+30){
    if(preview)return '离开大殿';
    hallEntered=false;
    checkpoint=hall.door-24;
    placePlayerOnGround(currentThirdRoute(),checkpoint);
    if(thirdScene==='palace')resetDemons();
    openThirdRoute();
    return;
  }
  if(thirdScene==='palace'){
    if(!dragonSpoken&&atRoyalThrone(hall)){if(preview)return '拜见龙王';meetDragon();return;}
    if(hasStaff&&!hallEntered&&player.x<180){
      if(demons.some(demon=>demon.hp>0)){if(!preview)toast('先击退龙宫追兵，再返回花果山。');return;}
      if(preview)return '返回花果山';
      returnFromPalace();return;
    }
    if(hallEntered&&dragonSpoken&&!hasStaff&&player.x>=1550){
      if(preview)return '取金箍棒';
      chapterTwoDialogue([
        ['海藏','金纹从巨柱上亮起，照亮了殿底。铁柱上刻着「如意金箍棒」。'],
        ['孙悟空','再细些！再短些！'],
        ['海藏','神铁应声缩小，落入悟空掌中。龙王们又送来一身披挂。']
      ],()=>{
        hasStaff=true;
        maxHealth=150+goldArmorBonus()+mansionHealthBonus();
        health=maxHealth;
        checkpoint=1480;
        scatter(player.x+12,player.y,68,['#fff2ab','#d6a654','#f2c778'],145);
        tone(587,.24);
        openThirdRoute();
      });
    }else if(!preview)toast($('questTitle').textContent);
    return;
  }
  if(!namesCleared&&atRoyalThrone(hall)){
    if(preview)return '拜见阎王';
    meetUnderworldKing();
    return;
  }
  if(namesCleared&&!hallEntered&&player.x<=155){
    if(preview)return '返回花果山';
    returnedFromUnderworld=true;
    switchThirdScene('mountain',1260);
    thirdDream='wake';
    talk('花果山 · 梦醒','悟空猛地睁开双眼，仍在老松树下。听见洞中群猴唤他，便起身回到铁板桥边。',()=>{
      thirdDream=null;
      $('hint').textContent='沿铁板桥向左走，回到猴群身边。';
      openThirdRoute();
    });
    return;
  }
  if(!preview)toast($('questTitle').textContent);
}
function meetUnderworldKing(){
  chirp(98,59,.65,0,.085,'triangle');
    chapterTwoDialogue([
      ['孙悟空','俺老孙早已修得长生，怎么还有两个小鬼，趁俺睡着来勾俺的魂？'],
      ['阎王','大圣息怒！想是同名同姓，鬼差勾错了人。且待我查一查名册。'],
      ['孙悟空','把生死簿拿来。我自己翻。'],
      {q:'悟空要翻开哪一册来查名字？',a:['功德簿','生死簿','兵器谱'],right:1,why:'生死簿记载姓名与寿数，悟空想亲自查阅。'}
    ],openDeathBook);
}
function openDeathBook(){
  mode='book';
  keys.clear();
  $('touch').hidden=true;
  $('dialog').hidden=false;
  bookPage=0;
  renderDeathBook();
}
function flipBook(direction){
  if(mode!=='book'||paused)return;
  bookPage=Math.max(0,Math.min(deathBook.length-1,bookPage+direction));
  renderDeathBook();
}
function renderDeathBook(){
  const [title,names]=deathBook[bookPage];
  const correctPage=bookPage===2;
  $('dialog').innerHTML=`<div class="speaker">生死簿 · 第 ${bookPage+1} / ${deathBook.length} 页</div>
    <div id="bookPage"><b>${title}</b><div class="${namesCleared&&correctPage?'crossed':''}">${names.join('　')}</div></div>
    <div id="bookActions"><button id="bookPrev" ${bookPage===0?'disabled':''}>← 上一页</button>
    <button id="bookNext" ${bookPage===deathBook.length-1?'disabled':''}>下一页 →</button>
    <button id="bookCross" ${correctPage&&!namesCleared?'':'disabled'}>划掉这一页姓名</button>
    <button id="bookClose" ${namesCleared?'':'disabled'}>合上生死簿</button></div>`;
  $('bookPrev').onclick=()=>flipBook(-1);
  $('bookNext').onclick=()=>flipBook(1);
  $('bookCross').onclick=()=>{
    if(paused||bookPage!==2||namesCleared)return;
    namesCleared=true;
    noiseHit(.21,.08,3100,690);
    checkpoint=1440;
    saveChapterThree();
    tone(392,.2);
    renderDeathBook();
  };
  $('bookClose').onclick=()=>{
    if(paused||!namesCleared)return;
    $('dialog').hidden=true;
    openThirdRoute();
  };
}
function startTigerBite(){
  if(transformedForm?.id!=='tiger'||mode!=='play'||paused||playerFrozen()||slamActive||t<tigerBiteReady)return;
  tigerBite={at:t,face:player.face,hit:false};
  tigerBiteReady=t+TIGER_BITE_COOLDOWN;
  noiseHit(.22,.12,900,160);
  chirp(115,65,.24,0,.08,'triangle');
}
function updateTigerBite(){
  if(!tigerBite||transformedForm?.id!=='tiger')return;
  if(playerFrozen()){tigerBite=null;return;}
  const age=t-tigerBite.at;
  if(!tigerBite.hit&&age>=.3){
    tigerBite.hit=true;
    const face=tigerBite.face;
    const target=(chapter>=3?staffTargets():[]).filter(enemy=>{
      const ahead=(enemy.x-player.x-12)*face;
      return enemy.hp>0&&ahead>=-5&&ahead<=88&&Math.abs(enemy.y-player.y-player.h)<46&&allyCanHit(enemy);
    }).sort((a,b)=>Math.abs(a.x-player.x-12)-Math.abs(b.x-player.x-12))[0];
    if(target){
      hitEnemy(target,TIGER_BITE_DAMAGE);
      scatter(target.x,target.y-22,24,['#fff0bf','#e5b379','#c88959'],95);
      noiseHit(.13,.17,1500,180);
    }
  }
  if(age>=.8)tigerBite=null;
}
function swingStaff(){
  if(transformedForm?.id==='tiger'){startTigerBite();return;}
  if(chapter<3||mode!=='play'||paused||playerFrozen()||!hasStaff||t<transformedUntil||slamActive||t-swingAt<Math.max(.40,staffMoves[combo-1]?.time??0))return;
  if((chapter===4&&!['escape','giant','nezha'].includes(fourthScene))||(chapter>=5&&!fifthCombat()))return;
  const finishCombo=!powerUpActive()&&combo===4&&t-swingAt<1.02;
  const airSlam=!player.ground&&!finishCombo;
  if(airSlam||finishCombo){
    if(powerUpActive()){toast('巨化期间只能普攻、分身或驾云');return;}
    if(stamina<SLAM_STAMINA_COST){toast('上跳下砸需要 '+SLAM_STAMINA_COST+' 点体力。');return;}
    stamina-=SLAM_STAMINA_COST;
    renderStamina();
  }
  if(airSlam){
    staffFinisher=false;
    slamActive=true;
    slamGiant=false;
    slamStartY=player.y;
    combo=0;
    swingAt=t;
    swingFacing=player.face;
    jumpRequestedUntil=-1;
    player.vy=0;
    playStaffSwing(5);
    return;
  }
  combo=t-swingAt<1.02?combo%(powerUpActive()?4:5)+1:1;
  swingAt=t;
  swingFacing=player.face;
  playStaffSwing(combo);
  if(combo===3){
    staffWaves.push({x:player.x+12,y:player.y+player.h-13,dir:swingFacing,
      left:.82,hits:new Set(),slash:true,damage:9});
  }
  if(combo===4){
    player.vy=-280;
    player.ground=false;
    player.vx=swingFacing*150;
  }
  if(combo===5){
    staffFinisher=true;
    slamActive=true;
    slamGiant=false;
    slamStartY=player.y;
    player.ground=false;
    player.vy=0;
    jumpRequestedUntil=-1;
    emitGroundParticles('jump');
    return;
  }
  if(powerUpActive())emitPowerWaves(player.x+12,player.y+player.h);
  const critical=rollStaffCritical();
  const damage=(staffDamage[combo-1]+goldStaffBonus())*(critical?2:1);
  for(const demon of staffTargets()){
    const ahead=(demon.x-(player.x+12))*swingFacing;
    if(demon.hp<=0||ahead< -14||ahead>(83+combo*8)*(powerUpActive()?1.55:1)||Math.abs(demon.y-player.y-34)>44)continue;
    hitEnemy(demon,damage,critical);
  }
}
function hasGiantStaffSkill(){
  return chapter>=3&&hasStaff&&!!progress.skills?.goldStaff&&!!progress.skills?.goldArmor;
}
function castGiantStaff(){
  if(powerUpActive())return;
  if(!hasGiantStaffSkill()||mode!=='play'||paused||playerFrozen()||transformedForm||slamActive||(chapter===4&&fourthLootSequence)||(chapter>=5&&!fifthCombat()))return;
  if(!player.ground){toast('巨化棍棒需要从地面起跳。');return;}
  if(energy<1||stamina<100){toast('巨化棍棒需要 1 点灵气和满体力。');return;}
  energy-=1;
  stamina=0;
  renderEnergy();
  renderStamina();
  emitGroundParticles('jump');
  slamActive=true;
  staffFinisher=false;
  slamGiant=true;
  slamStartY=player.y;
  player.ground=false;
  player.vx=0;
  player.vy=0;
  combo=0;
  swingFacing=player.face;
  swingAt=t;
  jumpRequestedUntil=-1;
  chirp(155,560,.64,0,.19,'triangle');
  noiseHit(.48,.16,600,3300);
  saveCurrentCheckpoint();
}
function rollStaffCritical(){
  return !!progress.skills?.critical&&Math.random()<.1;
}
function hitEnemy(demon,damage,critical=false,attacker=player,damageAlreadyBoosted=false){
  if(chapter===7&&demon.id==='seven-lingguan'&&!allyCanHit(demon)){
    if(attacker===player&&t>=seventhHintAt){
      seventhHintAt=t+1;
      toast(seventhRingAt!==null?'王灵官仍在阵中，先击退雷兵':'先击退守门天兵，再与王灵官交手');
      noiseHit(.12,.11,3500,700);
    }
    return;
  }
  if(attacker===player&&powerUpActive()&&!damageAlreadyBoosted)damage=roundHealth(damage*1.2);
  let applied=roundHealth(damage*(1-(demon.armor??0)));
  if(chapter===6&&demon===erlangBoss){
    if(Math.random()<.10){
      demon.blockAt=t;
      const reflected=roundHealth(damage*.10);
      if(attacker===player)hurtPlayer(reflected);
      else damageCombatClone(attacker,reflected,false);
      scatter(demon.x,demon.y-25,22,['#fff3d4','#e1ba77','#c2e7ec'],100);
      noiseHit(.13,.26,5100,1250);
      chirp(840,340,.19,0,.12,'triangle');
      return;
    }
    if(attacker!==player)applied=Math.min(applied,Math.max(0,roundHealth(demon.hp-100)));
    else if(roundHealth(demon.hp-applied)<=100)demon.playerReachedThreshold=true;
  }
  if(chapter===7&&demon.id==='seven-lingguan')applied=Math.min(applied,Math.max(0,demon.hp-(demon.reinforced?LINGGUAN_STALEMATE_HP:LINGGUAN_HALF_HP)));
  if(applied<=0)return;
  demon.hp=Math.max(0,roundHealth(demon.hp-applied));
  showDamage(demon.x,demon.y-48,applied,false,critical);
  if(demon.id==='heaven-boss'&&demon.hp===0)startHeavenBossDefeat(demon);
  demon.aggro=true;
  const facingLocked=(demon.id==='seven-lingguan'&&(seventhStrike||demon.strikeAt))||(demon.id==='heaven-boss'&&heavenBossMove)||(chapter===6&&demon===erlangBoss&&erlangBoss.move);
  if(!facingLocked)demon.dir=Math.sign(player.x+12-demon.x)||demon.dir;
  if(demon.id!=='seven-lingguan')demon.strikeAt=0;
  demon.readyAt=t+.34;
  scatter(demon.x,demon.y-18,damage>=30?48:20+combo*5,['#f6c575','#fcdfae','#aa6975'],85);
  playStaffContact(damage>=26,critical);
  if(chapter===3&&demon.spawnId&&demon.hp===0)saveChapterThree();
}
function landStaffSlam(){
  const giant=slamGiant;
  slamActive=false;
  slamGiant=false;
  swingAt=t;
  slamImpact={x:player.x+12,y:player.y+player.h,at:t,giant};
  scatter(slamImpact.x,slamImpact.y-3,giant?108:74,['#fff0b0','#e7aa65','#9a7657'],165);
  emitGroundParticles('slam');
  noiseHit(.38,.48,720,45);
  noiseHit(.13,.29,3400,360,.025);
  chirp(92,38,.27,0,.20);
  playStaffContact(true,false);
  const critical=rollStaffCritical();
  const reach=giant?122:powerUpActive()?145:94;
  const damage=giant?50:(staffFinisher?staffDamage[4]:30)+goldStaffBonus();
  staffFinisher=false;
  for(const demon of staffTargets()){
    if(demon.hp>0&&Math.abs(demon.x-slamImpact.x)<=reach&&Math.abs(demon.y-slamImpact.y)<=37)hitEnemy(demon,damage*(critical?2:1),critical);
  }
  if(giant){
    for(const dir of [-1,1])staffWaves.push({x:slamImpact.x,y:slamImpact.y,dir,left:1.18,damage:giant?10:20,exactDamage:!giant,hits:new Set()});
    playBossGroundImpact('heaven');
    shakeOnImpact(slamImpact.x,8,.27);
  }
}
function staffTargets(){
  if(chapter<3)return [];
  if(chapter===7)return seventhPhase==='battle'?seventhEnemies:[];
  if(chapter>=5)return fifthScene==='invasion'?invasionEnemies.concat(armyFootmen):fifthScene==='duel'?[erlangBoss,...erlangRetinue]:fifthScene==='banquet'&&drankWine?banquetGuards:[];
  if(chapter===4)return fourthScene==='escape'?heavenGuards:fourthScene==='giant'&&giantBoss?[giantBoss,...giantGuards]:fourthScene==='nezha'&&nezhaBoss?[nezhaBoss]:[];
  return thirdCombatActive()?demons:[];
}
function thirdCombatActive(){
  return !hallEntered&&((thirdScene==='underworld'&&!namesCleared)||(thirdScene==='palace'&&hasStaff));
}
function updateDemons(dt,route=thirdRoutes[thirdScene],enemies=demons){
  for(const demon of enemies){
    if(demon.hp<=0||enemyBound(demon))continue;
    const victim=closestEnemyVictim(demon);
    const aimX=victim?victim.x:player.x+12;
    const aimY=victim?victim.y:player.y+34;
    const gap=aimX-demon.x;
    const heightGap=Math.abs(aimY-demon.y);
    const sameHeight=heightGap<36;
    const invisible=!victim&&transformedForm?.id==='fly';
    if(!victim&&transformedForm?.id==='tiger'&&Math.abs(gap)<145&&heightGap<65){
      demon.fearUntil=t+.9;
      demon.fearDirection=-Math.sign(gap)||-demon.dir;
    }
    const fleeing=t<(demon.fearUntil??0);
    if(invisible||fleeing){
      demon.aggro=false;
      demon.strikeAt=0;
    }else if(demon.reinforcement||Math.abs(gap)<155&&heightGap<(transformedForm?.id==='crane'?140:75)){
      demon.aggro=true;
    }
    if(demon.kind==='shrimp'&&demon.strikeAt&&demon.strikeAt-t<=.15){
      const floor=route.find(f=>demon.x>=f.x&&demon.x<f.x+f.w);
      const thrust=Math.max(0,Math.min(320*dt,gap*demon.dir-11));
      if(floor)demon.x=Math.max(floor.x+2,Math.min(floor.x+floor.w-2,demon.x+demon.dir*thrust));
    }
    if(demon.strikeAt&&t>=demon.strikeAt){
      demon.lastBlow=t;
      demon.strikeAt=0;
      demon.readyAt=t+demon.recovery;
      playEnemyStrike(demon.kind);
      if(demon.kind==='shrimp')scatter(demon.x,demon.y-14,10,['#d7f7dd','#a5d1c0'],75);
      const attackGap=(aimX-demon.x)*demon.dir;
      if(sameHeight&&attackGap>=-10&&attackGap<demon.reach+11){
        if(victim){
          damageCombatClone(victim,demon.damage);
        }else if(t>=immuneUntil){
          hurtPlayer(demon.damage,true);
          immuneUntil=t+.7;
        }
        noiseHit(.17,.19,780,95);
        chirp(122,57,.14,0,.10);
      }
    }
    if(demon.ground&&!demon.strikeAt&&sameHeight&&Math.abs(gap)<demon.reach&&demon.aggro){
      demon.dir=Math.sign(gap)||demon.dir;
      if(t>=demon.readyAt)demon.strikeAt=t+demon.windup;
      continue;
    }
    const index=route.findIndex(f=>demon.x>=f.x&&demon.x<f.x+f.w);
    if(demon.aggro&&demon.ground&&!demon.strikeAt){
      demon.dir=Math.sign(gap)||demon.dir;
      const floor=route[index];
      const next=route[index+demon.dir];
      if(floor){
        const edge=demon.dir>0?floor.x+floor.w:floor.x;
        if(next&&Math.abs(edge-demon.x)<15&&demon.dir*(aimX-edge)>0){
          demon.vy=-490;
          demon.ground=false;
          demon.landing=next.x+next.w/2;
        }
      }
    }else if(fleeing){
      demon.dir=demon.fearDirection;
    }else if(!demon.aggro&&(demon.x<=demon.min||demon.x>=demon.max)){
      demon.dir=demon.x<=demon.min?1:-1;
    }
    if(!demon.strikeAt){
      const target=demon.landing??(fleeing?demon.x+demon.dir*100:demon.aggro?aimX:demon.dir>0?demon.max:demon.min);
      const distance=target-demon.x;
      const speed=demon.landing!==null?186:fleeing?164:demon.aggro?demon.speed:65;
      demon.x+=Math.sign(distance)*Math.min(Math.abs(distance),speed*dt);
      if(demon.ground&&index>=0){
        const floor=route[index];
        demon.x=Math.max(floor.x+2,Math.min(floor.x+floor.w-2,demon.x));
      }
    }
    const oldY=demon.y;
    demon.vy+=1170*dt;
    demon.y+=demon.vy*dt;
    demon.ground=false;
    for(const floor of route){
      if(demon.x>=floor.x&&demon.x<floor.x+floor.w&&oldY<=floor.y+3&&demon.y>=floor.y&&demon.vy>=0){
        demon.y=floor.y;
        demon.vy=0;
        demon.ground=true;
        demon.landing=null;
        break;
      }
    }
    if(demon.y>570){demon.x=demon.min+8;demon.y=318;demon.vy=0;demon.landing=null;}
  }
}
function awaitingHallEntry(){
  return !hallEntered&&(thirdScene==='palace'?!hasStaff:thirdScene==='underworld'&&!namesCleared);
}
function currentThirdRoute(){
  return hallEntered?royalHalls[thirdScene].inside:thirdScene==='mountain'?mountainBridgeRoute:thirdRoutes[thirdScene];
}
function atRoyalDoor(hall){
  return player.ground&&Math.abs(player.x+player.w-hall.door)<=47;
}
function atRoyalThrone(hall){
  return hallEntered&&player.ground&&Math.abs(player.x+12-hall.throne)<=64;
}
function updateChapterThree(dt){
  if(mode==='underworldDescent'){
    const elapsed=t-underworldDescentAt;
    if(underworldSoundStep===0&&elapsed>=2.3){
      chirp(186,46,1.65,0,.12,'triangle');underworldSoundStep++;
    }
    if(underworldSoundStep===1&&elapsed>=3.75){
      noiseHit(1.3,.13,950,90);underworldSoundStep++;
    }
    if(elapsed>=UNDERWORLD_DESCENT_TIME){
      thirdDream=null;
      $('hud').hidden=false;
      $('hint').textContent='鬼门关前，悟空猛然惊醒，挣断勾魂索。向右穿过幽冥，找阎王问个明白。';
      switchThirdScene('underworld');
      scatter(player.x+12,player.y+15,30,['#cff8ff','#a7b6ba','#6d7b9b'],119);
      noiseHit(.17,.18,5600,490);
      toast('悟空惊醒，挣断了勾魂索！');
      resetDemons();
      openThirdRoute();
    }
    return;
  }
  if(mode!=='play')return;
  const route=currentThirdRoute();
  const hall=royalHalls[thirdScene];
  const doorLimit=hall&&!hallEntered?hall.door-player.w:Infinity;
  const traveling=updateTransformation(dt,route);
  if(traveling){
    player.x=Math.max(hallEntered?hall.door-24:0,Math.min(player.x,doorLimit));
    if(thirdScene==='palace'&&!dragonSpoken)player.x=Math.min(player.x,1020);
  }else{
    const limit=Math.min(doorLimit,thirdScene==='palace'&&!dragonSpoken?1030:Infinity);
    moveStaffPlayer(route,dt,limit,hallEntered?hall.door-24:0);
    if(!transformedForm&&thirdScene==='palace'&&!dragonSpoken&&atRoyalThrone(hall)){meetDragon();return;}
    if(!transformedForm&&thirdScene==='underworld'&&!namesCleared&&atRoyalThrone(hall)){meetUnderworldKing();return;}
  }
  if(thirdCombatActive())updateDemons(dt);
  if(health<=0){loseLife(route);return;}
  thirdPeaches[thirdScene].forEach(([x,y],i)=>{
    const id=thirdScene+i;
    if(hallEntered||thirdPeachesTaken.has(id)||Math.abs(player.x+12-x)>26||!withinPeachHeight(y,37))return;
    thirdPeachesTaken.add(id);
    healFromPeach();
    energy=Math.min(10,energy+1);
    renderEnergy();
    scatter(x,y,24,['#ffd39a','#f1a785','#f9edbd'],85);
    tone(740,.09);
    saveChapterThree();
  });
  if(traveling)return;
  if(player.y>590){fallAndRespawn(route);if(mode!=='play')return;}
  if(thirdScene==='underworld'&&!hallEntered&&player.ground&&player.x>=1282&&player.x<1400&&checkpoint<1282){
    checkpoint=1305;
    saveChapterThree();
  }
  cam+=(Math.max(0,Math.min(930,player.x-315))-cam)*Math.min(1,dt*7);
}
function moveStaffPlayer(route,dt,limit=Infinity,minX=0){
  const windup=slamGiant?GIANT_STAFF_WINDUP:SLAM_WINDUP;
  const charging=slamActive&&t-swingAt<windup;
  if(charging){
    const progress=Math.max(0,Math.min(1,(t-swingAt)/windup));
    const lift=slamGiant?92*heavenEase(progress/.53):(staffFinisher?61:32)*heavenEase(progress);
    player.y=Math.max(0,slamStartY-lift);
    player.vx=0;
    player.vy=0;
  }else{
    if(slamActive){
      player.vx=swingFacing*(slamGiant?42:65);
      if(player.vy===0){
        player.vy=slamGiant?760:105;
        noiseHit(.27,.23,3600,310);
      }
    }else{
      updateRun(dt);
      if(combo===4&&t-swingAt<staffMoves[3].time)player.vx=swingFacing*150;
    }
    if(player.x<=minX&&player.vx<0)player.vx=0;
    moveOnPlatforms(route,dt,limit);
  }
  if(slamActive&&player.ground)landStaffSlam();
}
function finishChapterThree(){
  mode='end';
  $('stamina').hidden=true;$('health').hidden=true;$('energy').hidden=true;
  $('quest').hidden=true;
  $('hud').hidden=true;
  $('touch').hidden=true;
  $('pause').hidden=true;
  $('ending').hidden=false;
  $('ending').innerHTML='<div class="ending-summary"><span class="eyebrow">CHAPTER COMPLETE</span><h2>龙宫与幽冥</h2><div class="cn-title">第三关完成 · 九幽除名</div><p>获得如意金箍棒 · 生死簿已除名</p></div><div class="ending-actions"><button class="primary next-chapter" id="nextFourth">第四关 · 官封弼马温 →</button><button class="subtle" id="replayThird">再游第三关 ↻</button></div>';
  const fourthStart={energy,health:maxHealth,maxHealth,lives:3,armorBonus:goldArmorBonus(),mansionBonus:mansionHealthBonus()};
  $('nextFourth').onclick=()=>startChapterFour(fourthStart);
  $('replayThird').onclick=()=>startChapterThree();
  saveChapterThree();
  markChapterComplete(3);
  unlockNextChapter(4,{intro:true,...fourthStart});
  $('status').textContent='第三关完成 · 四海千山皆拱伏';
  tone(523,.24);
}
function drawChapterThree(){
  if(thirdDream){drawUnderworldDescent();return;}
  const sea=thirdScene==='palace';
  const mountainScene=thirdScene==='mountain';
  const c=cam;
  if(!hallEntered&&!mountainScene)drawDepths(c,sea);
  if(mountainScene){
    grotto(-c,1900,c);
    for(const x of [82,579,1442]){
      sevenBand(x-c,42,27,392,['#133734','#658666','#214a44']);
      rect(x-9-c,111,45,10,'#749273');
      rect(x-12-c,403,51,31,'#345646');
      drawBodhiLantern(x+12-c,126);
    }
    drawThirdThrone(120-c,434,'#5f7461','#9da782');
    drawCaveBridge(c);
  }
  const hall=royalHalls[thirdScene];
  if(hall)drawRoyalHall(hall,c,sea);
  const floorRoute=mountainScene?thirdRoutes.mountain:currentThirdRoute();
  for(const floor of floorRoute){
    const x=floor.x-c;
    const river=mountainScene&&floor.y===454;
    if(river){
      rect(x,439,floor.w,101,'#326a65');
      for(let i=0;i<18;i++){
        const ripple=(i*31+t*28)%floor.w;
        rect(x+ripple,442+i%6*12,Math.min(22,floor.w-ripple),2,'#8ec9b189');
      }
      continue;
    }
    if(hallEntered){
      rect(0,floor.y,W,110,sea?'#28585a':'#553945');
      rect(0,floor.y,W,5,sea?'#d6c18d':'#b68267');
      rect(0,floor.y+5,W,80,lightGradient(0,floor.y+5,0,floor.y+85,[[0,sea?'#96d3bf44':'#dd9b6744'],[1,'#17252d48']]));
      for(let i=-1;i<13;i++){
        const tile=i*86-c%86;
        rect(tile,floor.y+15,80,2,sea?'#6c9990':'#8a5c68');
        rect(tile+8,floor.y+34,65,1,sea?'#98b4a795':'#be897b7a');
        rect(tile+47,floor.y+35,2,29,sea?'#284e596e':'#422c3b75');
        rect(tile+5,floor.y+63,82,1,sea?'#86aca276':'#9a67697f');
      }
      continue;
    }
    drawSurfaceFloor(floor,c,mountainScene?'stone':sea?'jade':'ember');
  }
  if(mountainScene){
    for(const trunk of climbTrees.mountain)tree(trunk.x-c,trunk.y,1.1);
    for(let i=0;i<4;i++){
      const x=263+i*43-c;
      const face=i%2?-1:1;
      drawTroopMember(x,434,face,trained,.8,i+1);
      const angle=trained?.36+Math.sin(t*8+i)*.57:.28;
      drawTrainingWeapon(x+face*9,422,face,angle,i%3);
    }
  }else if(hallEntered&&sea){
    drawRoyalAudience(hall,c,true);
    if(!hasStaff){
      const shrinking=dragonSpoken&&player.x>=1550&&mode==='talk'&&secondDialogueLine===2;
      ctx.save();
      if(shrinking){ctx.translate(0,431*.66);ctx.scale(1,.34);}
      drawDivineIron(1605-c);
      ctx.restore();
    }
  }else if(hallEntered){
    drawRoyalAudience(hall,c,false);
    rect(1705-c,394,47,36,'#63495a');
    rect(1707-c,383,43,13,namesCleared?'#a99480':'#e7d8ac');
    rect(1728-c,383,2,13,'#806b60');
    if(namesCleared)rect(1710-c,390,35,2,'#a24d49');

  }
  if(hallEntered)drawHallGuards(hall,c,sea);
  else if(sea)drawPalaceGrounds(c);
  if(thirdCombatActive())for(const demon of demons)if(demon.hp>0&&demon.x>=c-90&&demon.x<=c+W+90)drawDemon(demon,c);
  thirdPeaches[thirdScene].forEach(([x,y],i)=>{
    if(!hallEntered&&!thirdPeachesTaken.has(thirdScene+i))peach(x-c,y);
  });
  if(transformedForm){
    drawTransformation(c);
  }else{
    const x=player.x+12-c;
    if(t>=immuneUntil||Math.floor(t*22)%2===0){
      drawPlayerMonkey(x,player.y+1,player.face,player.ground&&!!player.vx,1,false,hasStaff);
      if(hasStaff)drawStaff(c);
    }
  }
  if(slamImpact&&t-slamImpact.at<.42){
    const phase=(t-slamImpact.at)/.42;
    ctx.globalAlpha=1-phase;
    for(let i=0;i<31;i++){
      const offset=(i-15)*(2+phase*6);
      rect(slamImpact.x-c+offset,slamImpact.y-3-Math.sin(i*.61)*phase*14,5,3,'#ffe1a0');
    }
    ctx.globalAlpha=1;
  }
  drawParticles(c);
  let label='';
  if(mountainScene){
    if(returnedFromUnderworld&&player.x>=235&&player.x<=490)label='与猴群交谈';
    if(!returnedFromUnderworld&&!trained&&player.x>=235&&player.x<=490)label='操练猴群';
    if(!returnedFromUnderworld&&trained&&standingAboveRiver())label='下到桥底';
    if(!returnedFromUnderworld&&trained&&player.x>=1010&&player.x<=1192&&player.ground&&player.y+player.h===454)label='潜入小河';
  }else if(awaitingHallEntry()){
    if(atRoyalDoor(hall))label='进入'+hall.name;
  }else if(hallEntered&&(sea?hasStaff:namesCleared)&&player.x<=hall.door+30){
    label='离开'+hall.name;
  }else if(sea){
    if(hallEntered&&dragonSpoken&&!hasStaff&&player.x>=1550)label='取定海神针';
    if(hasStaff&&!hallEntered&&player.x<180)label='返回花果山';
  }else{
    if(!namesCleared&&atRoyalThrone(hall))label='拜见阎王';
    if(namesCleared&&!hallEntered&&player.x<=155)label='回花果山';
  }
  if(label&&mode==='play'){
    ctx.fillStyle='#ffe5b3';
    ctx.font='14px sans-serif';
    ctx.fillText('[ E ] '+label,Math.max(12,Math.min(810,player.x-c-25)),295);
  }
}
function standingAboveRiver(){
  const step=bridgeStepAt(player.x+12);
  return player.ground&&player.x>=1040&&player.x<=1160&&step&&Math.abs(player.y+player.h-step.y)<=6;
}
function drawTrainingWeapon(x,y,face,angle,kind){
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(face,1);
  ctx.rotate(angle);
  const edge='#e1e5ce', steel='#a4b5b2', dark='#33434a', gold='#d8aa69';
  rect(-1.5,-5,3,11,'#503631');
  rect(-1.5,4,3,2,gold);
  if(kind===1){
    rect(-1.5,-29,3,37,'#6e4834');
    rect(.5,-29,1,36,'#a97850');
    poly([[-4,-28],[-3,-33],[0,-41],[3,-33],[4,-28],[0,-25]],dark);
    poly([[-2,-29],[0,-38],[2,-30],[0,-27]],edge);
    rect(-2.5,-27,5,2,gold);
  }else if(kind===0){
    poly([[-2,-6],[-3,-18],[0,-26],[5,-31],[7,-25],[6,-18],[2,-6]],dark);
    poly([[-1,-8],[-2,-18],[1,-25],[5,-28],[5,-20],[1,-8]],steel);
    poly([[0,-9],[2,-20],[5,-28],[5,-21],[2,-12]],edge);
    rect(-4,-7,8,2,gold);
  }else{
    poly([[-3,-6],[-3,-24],[0,-32],[3,-24],[3,-6]],dark);
    poly([[-2,-8],[-2,-24],[0,-29],[2,-24],[2,-8]],steel);
    rect(0,-24,1,16,edge);
    rect(-5,-7,10,2,gold);
  }
  rect(-2,0,4,3,'#bd8c59');
  ctx.restore();
}

function drawDepths(c,sea){
  rect(0,0,W,H,lightGradient(0,0,0,H,sea?
    [[0,'#318fac'],[.27,'#105674'],[.65,'#123654'],[1,'#278384']]:
    [[0,'#251735'],[.5,'#8e3542'],[.79,'#fa783f'],[1,'#4b1a2a']]));
  if(sea){
    for(let i=0;i<45;i++)rect((i*197+t*9)%1120-95,i%7*6,46+i%9*9,2,'#98ffe732');
    for(let i=0;i<6;i++)lightShaft(i*224-c*.09+Math.sin(t*.5+i)*26,0,541,75,'#b4ffe783');
    for(let i=0;i<21;i++){
      const x=((i*83-t*28-c*.28)%1160+1160)%1160-80,y=150+Math.sin(i*.5+t*.57)*31+i%4*14;
      sevenAt(x,y,.72+i%3*.22);
      poly([[-11,0],[-4,-4],[3,-3],[7,-1],[13,-5],[12,4],[7,1],[-3,4]],'#1338588c');
      rect(-6,-1,1,1,'#85ece1');ctx.restore();
    }
  }else{
    glow(656,181,179,'#f44036a1');sevenDisc(656,181,57,'#f69463');
    sevenDisc(672,169,48,'#8d3245');
    for(let i=0;i<7;i++)sevenCloud(i*199-c*.11,149+Math.sin(t*.25+i)*40,.97,'#45223da4','#d968566c');
  }
  for(let layer=0;layer<2;layer++){
    for(let i=-1;i<9;i++){
      const x=i*213-c*(.16+.19*layer)+76*layer, y=177+layer*137+66*Math.sin(i*4+layer);
      if(x<-200||x>1160)continue;
      karst(x,y,180,560-y,...(sea?['#102e48','#245574','#32818b']:['#23162c','#411f38','#8d3b45']));
      if(!layer){
        ctx.save();ctx.globalAlpha*=.52;
        poly([[x-55,y],[x+55,y],[x+28,y+22],[x+14,y+84],[x-29,y+89],[x-40,y+23]],sea?'#284865':'#42233b');
        drawPalaceTower(x,y+5,.5,1+Math.abs(i%2));ctx.restore();
      }else if(sea){
        for(let j=0;j<3;j++){
          const u=x+j*24,v=y+43-j*7;
          poly([[u-12,H],[u-10,v],[u,v-25],[u+11,v+2],[u+15,H]],'#14627a');
          poly([[u-10,v],[u,v-25],[u+3,v+15],[u+1,v+49]],'#62c7bf');
        }
      }else{
        for(let j=0;j<2;j++){
          rect(x+12*j,y+3,7,158,'#a33939');rect(x+12*j+1,y+4,3,122,'#f36c38');
        }
      }
    }
    if(!layer)rect(0,0,W,H,sea?'#1d859e57':'#76273957');
  }
  if(!sea){
    rect(0,472,W,68,lightGradient(0,472,0,H,[[0,'#fff3a7'],[.1,'#fe8e27'],[.6,'#b52c2e'],[1,'#5a1727']]));
    for(let i=0;i<47;i++)rect((i*77+t*21)%1100-72,477+i%8*8,16+i%6*11,3,'#ffbc4fba');
    sevenMotes(0,237,W,245,72,'#ffd371',.17);
  }else{
    for(let i=0;i<42;i++){
      const x=(i*83+Math.sin(i+t)*9+2*W-c*.2)%W,y=522-(i*53+t*(16+i%6))%534;
      sevenOval(x,y,2+i%4,2+i%4,'#96f4eb4d');rect(x-1,y-2,2,1,'#e7fffdbb');
    }
  }
}
function drawThirdPortal(x,floor,sea,label){
  const wall=sea?'#143a51':'#37152d',light=sea?'#6bd9cb':'#ee6341',trim='#ffcd79';
  sevenAt(x,floor);
  // The last ledge carries the doorway. The outer wings run all the way to the seabed.
  rect(-27,-158,407,158,wall);
  rect(0,-8,393,H-floor+8,wall);
  for(let i=0;i<6;i++){
    rect(80,5+7*i,315,2,i%2?light:trim);
    for(let j=0;j<4;j++)rect(92+j*79+i%2*39,57+19*i,71,15,i%2?'#ffffff12':'#02052133');
  }
  for(let j=0;j<4;j++){
    const u=70+j*81;
    sevenBand(u,-158,18,H-floor+158,[wall,light,wall]);
    rect(u,-156,76,6,trim);
    rect(u+18,-122,56,80,sea?'#226877':'#742939');
    for(let k=0;k<5;k++)rect(u+22+k*10,-119,3,74,wall);
    rect(u+18,-91,53,3,trim);
    rect(u+15,-30,54,3,light);
    if(sea){
      sevenDisc(u+6,-82,5,trim);
    }
  }
  drawPalaceRoof(180,-159,1.85);
  rect(-26,-175,94,175,wall);
  for(let d of [-1,1]){
    const u=19+d*39;
    sevenBand(u-7,-165,15,165,[wall,light,wall]);
    for(let y of [-153,-144,-21,-9])rect(u-9,y,18,5,trim);
    rect(20+d*15-14,-111,27,111,sea?'#276779':'#8a2c32');
    for(let j=0;j<4;j++)for(let k=0;k<2;k++)rect(20+d*15-9+15*k,-104+j*26,3,3,trim);
    sevenDisc(20+d*8,-60,5,trim);
  }
  drawPalaceRoof(19,-161,.68);
  rect(-19,-148,76,28,trim);rect(-17,-146,72,24,wall);
  ctx.save();ctx.font='bold 16px serif';ctx.fillStyle=trim;ctx.textAlign='center';ctx.fillText(label,19,-128);ctx.restore();
  for(const u of [-23,59]){
    rect(u,-167,2,48,trim);
    sevenDisc(u,-120,9,light);sevenDisc(u,-122,6,'#fff0b2');
    rect(u-2,-111,4,13,trim);
  }
  ctx.restore();
}
function drawThirdVault(c,sea){
  const ink=sea?'#102f46':'#27172b',shine=sea?'#3d9894':'#a53b37';
  for(let i=-1;i<10;i++){
    const x=i*123-c%123;
    poly([[x,0],[x+64,78],[x+123,0]],shine);
    poly([[x+11,0],[x+64,65],[x+112,0]],ink);
    rect(x+59,47,8,72,ink);
    rect(x+61,46,3,69,'#d39a50');
    sevenDisc(x+62,91,16,ink);sevenDisc(x+62,91,12,shine);
    poly([[x+55,91],[x+62,81],[x+69,91],[x+62,101]],'#ffe698');
    if(sea)glow(x+62,91,67,'#66fff38f');
  }
  for(let i=0;i<4;i++){
    const x=320*i-c%320;
    rect(x,300,320,2,shine);rect(x,305,320,4,ink);
    for(let j=0;j<15;j++){
      const u=x+j*22;
      poly([[u,394],[u+9,369],[u+18,394]],shine);
      rect(u,395,20,2,'#c98d56');
    }
  }
}

function drawCaveBridge(camera){
  const left=caveBridge[0].x-camera;
  for(const [i,step] of caveBridge.entries()){
    const x=step.x-camera,y=step.y;
    const depth=17+Math.pow((i-12)/12,4)*26;
    poly([[x,y],[x+11,y],[x+11,y+depth],[x,y+depth]],i%2?'#374950':'#53615c');
    rect(x,y+depth-3,11,3,'#b49357');
    rect(x,y,11,step.depth,'#87917a');
    rect(x,y,11,3,'#c2c4a5');
    rect(x,y+10,11,2,'#596c5e');
    rect(x,y-16,11,3,'#85967f');
    if(i%3===0)rect(x+4,y-16,3,17,'#a5ae8f');
  }
  rect(left,424,19,14,'#657761');
  rect(left+231,424,19,14,'#657761');
}
function drawRoyalHall(hall,c,sea){
  const door=hall.door-c;
  const floor=hall.floor;
  const trim=sea?'#e3c486':'#d5a26e';
  const wall=sea?'#234a53':'#492d3b';
  const column=sea?'#548b86':'#8e5760';
  if(!hallEntered){
    drawThirdPortal(door,floor,sea,hall.name);
    return;
  }
  rect(0,0,W,H,lightGradient(0,0,0,H,[[0,sea?'#172e3e':'#231c30'],
    [.48,wall],[1,sea?'#326469':'#754557']]));
  glow(hall.throne-c,319,237,sea?'#d3c99552':'#ef9d6652');
  rect(0,117,W,11,trim);
  rect(0,134,W,5,sea?'#749e8a':'#915c64');
  for(let i=-1;i<11;i++){
    const x=i*110-c%110;
    glow(x+42,212,74,sea?'#f1df9b51':'#ffb87269');
    rect(x,145,14,283,column);
    rect(x+10,155,3,251,sea?'#95aaa275':'#cc947073');
    rect(x-4,147,22,7,trim);
    rect(x-3,410,20,7,trim);
    rect(x+41,139,3,61,trim);
    rect(x+32,196,20,20,sea?'#80bdb0':'#b56f61');
    rect(x+35,200,14,11,'#f2ca8c');
    rect(x+22,239,69,57,sea?'#1e414b':'#382637');
    for(const d of [-1,1]){
      sevenAt(x+56,267,1,d);
      for(let k=0;k<3;k++){
        const xx=6+k*10;
        poly([[xx,26],[xx,-16],[xx+7,-25],[xx+2,-13],[xx+2,26]],column);
      }
      ctx.restore();
    }
    rect(x+24,290,65,2,trim);
    rect(x+29,195,26,3,trim);rect(x+29,215,26,3,trim);
    rect(x+40,218,4,10,trim);
    glow(x+42,206,45,sea?'#81f2e686':'#ff932a8a');
  }
  drawThirdVault(c,sea);
  // Side galleries run behind the player, with the attendants on the upper tread.
  rect(0,410,W,20,sea?'#164852':'#392136');
  rect(0,410,W,2,trim);rect(0,418,W,2,column);rect(0,426,W,2,trim);
  for(let i=0;i<14;i++){
    const x=i*80-c%80;
    poly([[x-7,419],[x,414],[x+7,419],[x,424]],trim);
    rect(x-2,417,4,4,wall);
  }
  const gateTone=sea?'#1b3542':'#2e1c2e';
  rect(door-26,293,39,137,gateTone);
  rect(door-29,286,45,7,trim);
  for(const d of [-1,1]){
    const x=door-6+d*23;
    sevenBand(x-4,291,8,139,[wall,column,trim,wall]);
    rect(x-6,298,12,4,trim);rect(x-6,422,12,7,trim);
  }
  poly([[door-46,285],[door-6,268],[door+34,285]],gateTone);
  rect(door-43,284,74,3,trim);
  if(sea){
    for(let i=0;i<3;i++)lightShaft(i*415+113+Math.sin(t*.54+i)*14,0,410,79,'#a3f8ee38');
    for(let i=0;i<38;i++){
      const x=(i*111+Math.sin(i+t)*6-c*.09+W)%W,y=401-(i*59+t*15)%239;
      sevenDisc(x,y,2+i%3,'#89dace49');rect(x-1,y-2,2,1,'#ceffeaa6');
    }
  }else{
    for(let i=-1;i<7;i++){
      const x=186*i-c%186;
      poly([[x-30,135],[x+30,135],[x+30,216],[x,241],[x-30,216]],'#45152a');
      poly([[x-23,136],[x+23,136],[x+23,211],[x,233],[x-23,211]],'#902d38');
      poly([[x-16,183],[x,153],[x+16,183],[x,213]],trim);
      poly([[x-12,183],[x,161],[x+12,183],[x,205]],wall);
      poly([[x,168],[x+6,189],[x,196],[x-5,187]],'#eba766');
    }
    sevenMotes(0,264,W,150,49,'#ff9f62',.22);
  }
}
function drawPalaceSentry(x,y,dir,crab){
  const ink='#102c3b',gold='#e6af59',light='#fff0ac',jade='#238987';
  const shell=crab?'#c34636':'#d7684e',rim=crab?'#ff9160':'#ffbd82';
  const wave=Math.sin(t*2.6+x*.015);
  sevenAt(x,y,1.1,dir);
  if(crab){
    for(const d of [-1,1]){
      sevenAt(0,0,1,d);
      for(let j=0;j<3;j++){
        const u=4+j*6;
        poly([[u,-17],[u+8,-11],[u+11,0],[u+7,-2],[u+5,-8],[u-2,-10]],ink);
        poly([[u,-15],[u+6,-10],[u+9,-2],[u+4,-9]],shell);
        rect(u+2,-11,4,2,rim);
      }
      ctx.restore();
    }
  }else{
    // Curved segmented tail and fan.
    poly([[-10,-16],[-21,-12],[-25,-17],[-29,-14],[-25,-5],[-10,-5]],ink);
    poly([[-9,-14],[-22,-10],[-25,-14],[-23,-7],[-8,-7]],shell);
    for(let j=0;j<3;j++)rect(-21+j*4,-10-j,2,4,rim);
    poly([[-24,-14],[-33,-15],[-30,-18],[-33,-23],[-26,-20],[-25,-24]],rim);
    for(const d of [-1,1]){
      rect(6*d-4,-13,8,13,ink);rect(6*d-3,-10,6,5,jade);
      rect(6*d-3,-6,7,2,gold);rect(6*d-3,-3,11,3,ink);
    }
  }
  ctx.translate(0,wave*.7);
  poly([[-12,-8],[-16,-27],[-7,-33],[11,-31],[15,-19],[11,-7],[1,-4]],ink);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[0,-30],[12,-28],[17,-23],[11,-21],[9,-13],[3,-9]],jade);
    poly([[6,-26],[16,-30],[18,-25],[10,-22]],gold);
    for(let j=0;j<3;j++){
      rect(2,-22+j*4,8,2,'#164959');rect(2,-22+j*4,6,1,'#80ceb3');
    }
    ctx.restore();
  }
  rect(-10,-13,21,3,gold);rect(-3,-15,7,7,ink);rect(-2,-14,5,5,light);rect(-1,-13,3,3,jade);
  if(crab){
    poly([[-18,-27],[-21,-35],[-12,-42],[11,-42],[21,-35],[17,-27],[7,-23],[-8,-23]],ink);
    poly([[-16,-28],[-18,-34],[-12,-40],[12,-40],[18,-34],[15,-28],[7,-25],[-8,-25]],shell);
    rect(-10,-30,21,4,rim);rect(-4,-29,9,2,ink);
    for(const d of [-1,1]){
      sevenAt(0,0,1,d);
      rect(7,-47,4,10,ink);rect(6,-47,7,7,ink);rect(7,-46,4,4,light);
      rect(8,-46,2,3,ink);
      poly([[3,-39],[16,-42],[14,-38],[6,-36]],gold);
      sevenAt(18,-20,1,1,.18+wave*.07);
      poly([[-4,5],[-6,-7],[-3,-14],[2,-20],[8,-20],[5,-12],[2,-8],[7,-9],[11,-16],[14,-8],[12,0],[5,6]],ink);
      poly([[-2,3],[-4,-6],[0,-14],[6,-18],[-1,-6],[8,-7],[11,-12],[11,-4],[6,3]],shell);
      poly([[-3,-5],[0,-14],[5,-17],[0,-10]],rim);
      rect(2,-4,6,2,rim);rect(-3,1,10,3,gold);
      ctx.restore();ctx.restore();
    }
    poly([[-7,-40],[-4,-47],[0,-51],[5,-47],[7,-40]],gold);
    rect(-2,-46,5,5,jade);
  }else{
    for(let i=0;i<2;i++){
      const u=wave*(i?3:-2);
      poly([[4,-38],[12,-53-i*6],[1,-64-i*5],[-18+u,-65-i*4],[-26+u,-57-i*5],[-17+u,-63-i*4],[1,-62-i*5],[10,-53-i*6],[1,-38]],rim);
    }
    poly([[-13,-34],[-9,-44],[4,-48],[11,-43],[12,-38],[23,-35],[13,-31],[7,-26],[-8,-26]],ink);
    poly([[-11,-34],[-8,-42],[8,-42],[12,-37],[20,-35],[10,-33],[6,-28],[-7,-28]],shell);
    poly([[-13,-36],[-12,-47],[-4,-53],[8,-47],[11,-40]],jade);
    poly([[-14,-36],[-4,-42],[12,-43],[9,-40],[-14,-33]],gold);
    rect(-6,-47,4,5,light);
    rect(2,-38,7,5,ink);rect(5,-37,3,2,light);
    rect(-6,-31,13,2,rim);
    for(let i=0;i<3;i++)rect(-9+i*3,-35,1,6,ink);
    sevenAt(17,-20,1,1,.08);
    rect(-2,-43,4,63,ink);rect(-1,-43,2,63,'#c99b60');
    poly([[-5,-42],[0,-61],[5,-42],[0,-37]],'#a3cec8');
    poly([[0,-60],[4,-42],[0,-38]],'#fbffda');
    rect(-4,-40,8,3,gold);
    poly([[-2,-37],[-9,-28],[-6,-29],[-10,-21],[-2,-28]],'#c93336');
    rect(-4,-3,8,7,ink);rect(-3,-2,6,4,shell);rect(-3,-2,5,1,rim);
    ctx.restore();
  }
  ctx.restore();
}
function drawHallGuards(hall,c,sea){
  // Sentries occupy the raised gallery and never join the combat target list.
  const offsets=sea?[-190,-114,115,195,274,354]:[-222,-142,127,177];
  for(const [i,offset] of offsets.entries()){
    const x=hall.throne+offset-c, y=hall.inside[0].y-20;
    if(x<-40||x>W+40)continue;
    const face=offset<0?1:-1;
    sevenOval(x,y,26,4,'#120e224f');
    if(sea)drawPalaceSentry(x,y,face,i===1||i===2||i===4);
    else drawJailer(x,y,face,1.15,i===1||i===2,'watch');
  }
}

function drawPalaceGrounds(c){
  for(const floor of thirdRoutes.palace){
    for(const offset of [30,75,125]){
      if(offset+18>=floor.w||floor.x+offset>royalHalls.palace.door-44)continue;
      const x=floor.x+offset-c;
      const y=floor.y;
      const coral=offset===75?'#b47f70':'#609b8c';
      rect(x-3,y-21,6,21,coral);
      rect(x-10,y-15,11,4,coral);rect(x-11,y-22,4,8,coral);
      rect(x+3,y-11,10,4,coral);rect(x+10,y-17,4,8,coral);
      rect(x-11,y-2,24,2,'#a5baa0');
    }
  }
}
function drawRoyalAudience(hall,c,dragon){
  const x=hall.throne-c, floor=hall.inside[0].y;
  const gold=dragon?'#e8c479':'#d69459',dark=dragon?'#10303e':'#2c1b30',stone=dragon?'#337171':'#6d3445';
  glow(x,floor-125,185,dragon?'#59ffe379':'#fc653957');
  sevenAt(x,floor);
  // Layered carved screen, pearl / flame mandorla and a stepped dais.
  for(let j=0;j<7;j++){
    const u=(j-3)*28,h=169-12*Math.abs(j-3);
    rect(u-14,-h,28,h-18,dark);rect(u-12,-h+4,24,h-30,stone);
    rect(u-12,-h+2,24,2,gold);
    for(let i=0;i<3;i++)rect(u-9+i*8,-h+9,2,h-38,dark);
    poly([[u-15,-h],[u,-h-9],[u+15,-h]],gold);
  }
  sevenDisc(0,-117,73,gold);sevenDisc(0,-117,70,dark);sevenDisc(0,-117,65,stone);
  for(let i=0;i<28;i++){
    const a=i*Math.PI/14;
    sevenAt(Math.sin(a)*62,-117-Math.cos(a)*62,1,1,a);
    poly([[0,-5],[3,1],[0,9],[-3,1]],i%2?gold:dragon?'#8fc9ac':'#db7951');
    ctx.restore();
  }
  sevenDisc(0,-117,53,dark);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    sevenBand(78,-147,15,123,[dark,stone,gold,stone,dark]);
    rect(74,-146,23,5,gold);rect(76,-138,19,3,gold);
    if(dragon){
      glow(85,-158,37,'#77fff4ad');
      sevenDisc(85,-157,10,'#49c3bd');sevenDisc(85,-159,7,'#c8fff1');rect(80,-164,4,3,'#ffffff');
    }else{
      glow(85,-161,42,'#ff834aab');drawNezhaFlameTongue(85,-147,15,35,d+2);
    }
    ctx.restore();
  }
  for(let j=0;j<4;j++){
    const w=77+11*j;
    rect(-w,-26+j*6,w*2,7,j%2?dark:stone);rect(-w,-26+j*6,w*2,2,gold);
  }
  sevenAt(0,-25,1.72);
  if(dragon)drawEastSeaDragonKing();else drawYama();
  ctx.restore();ctx.restore();
}
function drawEastSeaDragonKing(){
  const ink='#102135',jade='#177570',deep='#114453',mint='#65d5ae',pearl='#d6fae5';
  const gold='#e6a243',shine='#ffe7a3',ruby='#be4431';
  const drift=Math.sin(t*2.35)*2;
  // Paired coral antlers, a sea-green court robe and gilt wave borders.
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[8,-55],[17,-69],[18,-84],[22,-78],[20,-70],[29,-74],[32,-82],[34,-73],[29,-68],[22,-66],[15,-56]],gold);
    poly([[12,-59],[20,-72],[18,-80],[22,-73],[32,-75],[27,-70],[20,-69]],shine);
    poly([[2,-37],[19,-33],[32,-23],[35,-6],[26,-1],[5,-1]],ink);
    poly([[4,-35],[20,-31],[29,-22],[32,-7],[21,-5],[5,-4]],jade);
    poly([[4,-30],[15,-26],[24,-6],[14,-4],[8,-12]],deep);
    for(let j=0;j<3;j++){
      const xx=14+5*j;
      poly([[xx-2,-29+j*2],[xx+7,-33+j*2],[xx+3,-27+j*2],[xx+7,-24+j*2],[xx,-23+j*2]],gold);
      rect(xx+1,-28+j*2,3,1,shine);
    }
    for(let i=0;i<4;i++){
      const u=5+i*6;
      poly([[u-3,-4],[u+1,-10],[u+4,-10],[u+2,-6],[u+4,-4]],mint);
      rect(u-3,-4,6,2,gold);
    }
    poly([[7,-31],[20,-26],[23,-19],[25,-12],[18,-10],[10,-19]],ink);
    poly([[9,-29],[19,-24],[22,-15],[18,-13],[12,-20]],deep);
    rect(16,-17,9,3,gold);rect(17,-14,9,4,mint);
    for(let i=0;i<3;i++)rect(18+i*3,-13,1,4,pearl);
    // Swept ear fins and a layered mane behind the long muzzle.
    poly([[7,-57],[27,-60],[22,-53],[33,-54],[23,-44],[29,-41],[17,-36],[21,-29],[9,-32]],ink);
    poly([[10,-55],[24,-58],[16,-50],[29,-52],[19,-44],[24,-41],[14,-38],[17,-33],[9,-37]],jade);
    poly([[11,-50],[22,-55],[15,-46],[23,-48],[14,-41]],mint);
    poly([[11,-44],[24,-45],[18,-39],[22,-35],[12,-29],[15,-35],[8,-36]],pearl);
    ctx.restore();
  }
  rect(-12,-24,24,20,deep);rect(-11,-10,23,3,gold);
  sevenDisc(0,-11,5,gold);sevenDisc(0,-11,3,ruby);
  sevenAt(0,-43+drift*.35);
  poly([[-16,-7],[-10,-18],[10,-18],[17,-7],[13,5],[7,12],[-8,12],[-13,4]],ink);
  poly([[-14,-7],[-8,-16],[9,-16],[15,-6],[10,4],[4,10],[-7,10],[-12,2]],jade);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[1,-11],[15,-15],[12,-6],[4,-3]],ink);
    poly([[3,-8],[12,-11],[9,-5],[5,-4]],shine);rect(6,-9,2,5,ink);rect(7,-8,1,1,pearl);
    poly([[1,-10],[4,-15],[18,-18],[11,-13],[21,-14],[10,-10],[4,-9]],pearl);
    poly([[5,-1],[15,-6],[11,0],[6,3]],mint);
    poly([[3,8],[13,4],[11,13],[16+drift,17],[9,15],[7,21+drift],[4,13]],'#77bfb4');
    poly([[1,7],[10,8],[7,14],[9,18],[3,14],[1,25+drift]],pearl);
    ctx.restore();
  }
  rect(-9,4,19,6,ink);rect(-6,7,13,2,ruby);
  for(const u of [-8,6])poly([[u,4],[u+3,4],[u+1,9]],shine);
  poly([[-10,1],[-4,-5],[4,-5],[11,0],[10,5],[0,6],[-10,5]],deep);
  poly([[-9,0],[-4,-4],[4,-4],[10,0],[9,4],[-9,4]],mint);
  rect(-6,0,4,2,ink);rect(4,0,4,2,ink);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[7,4],[19,6],[31,-2+drift],[38,1+drift],[41,8+drift],[36,3+drift],[31,0+drift],[20,8],[8,6]],shine);
    ctx.restore();
  }
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[10,2],[22,0],[30,-11],[34,-9],[29,-9],[23,2],[14,4]],pearl);
    poly([[15,6],[22,13],[25+drift,25],[20,20],[18,10]],mint);
    poly([[10,-8],[20,-12],[17,-8],[24,-7],[13,-4]],gold);
    sevenDisc(14,-2,2,shine);
    ctx.restore();
  }
  // Dragon crown with a central sea pearl.
  poly([[-15,-15],[-18,-24],[-9,-20],[-7,-27],[0,-33],[7,-27],[9,-20],[17,-24],[14,-15]],gold);
  poly([[-9,-18],[0,-30],[9,-18]],shine);
  sevenDisc(0,-23,5,deep);sevenDisc(0,-23,3,'#79ffec');rect(-2,-25,2,2,pearl);
  for(const side of [-1,1]){
    sevenAt(0,0,1,side);
    poly([[7,-20],[14,-29],[15,-24],[23,-26],[20,-21],[11,-18]],gold);
    rect(11,-22,7,1,shine);
    for(let i=0;i<3;i++)rect(18+drift*.3,-21+i*3,2,2,pearl);
    ctx.restore();
  }
  rect(-14,-18,29,3,gold);rect(-12,-17,24,1,shine);rect(-2,-18,5,4,ruby);
  ctx.restore();
}
function drawYama(){
  const ink='#171526',robe='#8b1e38',red='#c93b35',shadow='#491e36';
  const gold='#df9945',light='#ffe3a0',face='#ac4130',skin='#eb8050';
  const wave=Math.sin(t*2)*1.5;
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[0,-39],[19,-35],[30,-27],[35,-8],[30,-2],[0,0]],ink);
    poly([[1,-37],[18,-33],[28,-26],[33,-9],[29,-5],[0,-2]],robe);
    poly([[5,-34],[23,-29],[30,-18],[15,-24]],red);
    poly([[6,-34],[11,-34],[4,-19],[9,-7],[7,-4],[0,-9]],gold);
    poly([[17,-29],[24,-24],[29,-11],[17,-12],[12,-20]],shadow);
    poly([[10,-22],[15,-27],[27,-19],[21,-12]],ink);
    poly([[12,-21],[15,-25],[26,-18],[24,-15]],gold);
    rect(17,-16,8,6,face);rect(17,-16,7,3,skin);
    for(let i=0;i<4;i++){
      const xx=7+i*6;
      rect(xx,-8,5,4,gold);rect(xx+2,-8,2,3,shadow);
    }
    sevenDisc(17,-31,4,gold);sevenDisc(17,-31,2,red);
    ctx.restore();
  }
  rect(-12,-12,25,7,ink);rect(-5,-13,10,8,gold);rect(-3,-11,6,4,'#69b4a0');
  // Judge's robes and the vermilion brush.
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[13,-32],[23,-30],[31,-20],[24,-24],[23,-21],[16,-26]],gold);
    poly([[18,-29],[25,-26],[28,-22],[19,-27]],light);
    rect(21,-15,9,2,gold);rect(20,-13,11,2,shadow);
    ctx.restore();
  }
  sevenAt(-22,-15,1,1,-.38);
  rect(-2,-24,4,31,ink);rect(-1,-23,2,29,gold);
  poly([[-2,-22],[-3,-28],[0,-35],[3,-28],[2,-22]],light);rect(-1,-34,2,5,'#e54031');
  rect(-4,-2,8,5,skin);ctx.restore();
  // Red face, severe eyes and a tapered black beard.
  sevenAt(0,-44+wave*.35);
  poly([[-17,-14],[17,-14],[18,4],[12,14],[5,19],[-10,15],[-18,6]],ink);
  rect(-15,-12,31,17,face);
  poly([[-12,-10],[12,-10],[14,0],[6,8],[-7,8],[-13,1]],skin);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    rect(15,-6,4,9,face);rect(16,0,2,4,gold);
    poly([[1,-4],[7,-9],[17,-10],[12,-6],[3,-2]],ink);
    poly([[2,-3],[13,-6],[10,-1],[4,-1]],'#fff1cc');
    rect(5,-4,3,3,ink);rect(6,-4,1,1,light);
    poly([[5,1],[13,-1],[10,3]],face);
    poly([[0,5],[6,4],[15,8],[19,4],[16,11],[10,11],[4,7],[0,8]],ink);
    poly([[0,10],[12,8],[15,15],[11,14],[9+wave,23],[7,19],[0,29+wave]],ink);
    poly([[4,11],[9,10],[6,19],[6,15],[2,23]],'#463249');
    ctx.restore();
  }
  poly([[-2,-2],[3,-2],[4,3],[-3,3]],face);rect(-3,8,7,2,'#f0ac68');
  // A flat judicial crown with hanging bead strings and gold seals.
  rect(-13,-26,27,14,ink);rect(-10,-24,21,9,robe);
  rect(-16,-15,33,4,gold);rect(-14,-15,28,1,light);
  for(let i=-2;i<=2;i++)rect(i*5-1,-22,2,6,gold);
  poly([[-26,-25],[-20,-32],[19,-32],[26,-25],[24,-22],[-24,-22]],ink);
  rect(-23,-26,47,2,gold);rect(-18,-30,36,1,robe);
  for(const d of [-1,1])for(let j=0;j<3;j++){
    const xx=d*(14+j*4),len=9+j*2;
    rect(xx,-23,1,len*2,gold);
    for(let k=0;k<len;k++)rect(xx-.5,-22+k*2,2,1.5,k%3?light:'#b74e31');
    rect(xx-1,-23+len*2,3,4,red);
  }
  rect(-4,-21,9,9,ink);rect(-3,-20,7,7,gold);rect(-1,-19,3,5,red);
  ctx.restore();
  // A brush and the red-edged register lie on the judge's desk.
  rect(-37,-13,74,13,ink);rect(-38,-14,76,3,'#a85439');rect(-38,-12,76,1,gold);
  rect(-34,-9,68,6,shadow);rect(-34,-8,68,1,gold);rect(-6,-10,13,7,gold);
  rect(-4,-9,9,5,robe);rect(-1,-9,3,5,light);
  rect(-18,-18,23,4,'#ebc48a');rect(-19,-19,25,2,'#b12b36');
  sevenAt(20,-17,1,1,.46);rect(-1,-14,2,19,gold);
  poly([[-2,4],[2,4],[1,9],[-1,11],[-2,7]],'#fff1c7');ctx.restore();
}

function drawThirdThrone(x,floor,stone,trim){
  sevenAt(x,floor);
  const ink='#1b3839',rim='#d5ba69';
  poly([[-26,-15],[-28,-59],[-19,-68],[-11,-69],[0,-78],[12,-69],[20,-68],[28,-59],[25,-14]],ink);
  poly([[-23,-17],[-24,-57],[-14,-65],[0,-73],[21,-60],[23,-17]],trim);
  poly([[-19,-18],[-20,-55],[0,-69],[19,-56],[18,-18]],stone);
  sevenDisc(0,-48,15,ink);sevenDisc(0,-48,13,rim);sevenDisc(0,-48,10,stone);
  poly([[-9,-49],[-3,-53],[4,-53],[7,-47],[3,-43],[-3,-44],[2,-47],[1,-50]],rim);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    sevenBand(19,-39,13,36,[ink,stone,trim,stone]);
    rect(18,-37,15,5,rim);
    sevenDisc(25,-41,6,trim);sevenDisc(25,-42,3,rim);
    rect(15,-14,20,6,trim);
    ctx.restore();
  }
  rect(-21,-24,42,17,ink);rect(-21,-23,42,6,'#bd5637');rect(-22,-17,44,3,rim);
  rect(-37,-9,74,9,stone);rect(-37,-9,74,3,trim);rect(-34,-5,68,2,ink);
  ctx.restore();
}

function drawDivineIron(x){
  const glow=.25+Math.sin(t*3)*.09;
  ctx.globalAlpha=glow;
  rect(x-17,179,46,249,'#f4c974');
  ctx.globalAlpha=1;
  rect(x,189,13,242,'#805240');
  rect(x+3,189,4,242,'#bd8558');
  rect(x-3,185,19,16,'#d59a53');
  rect(x-3,413,19,18,'#d59a53');
  rect(x-2,190,17,4,'#fff1a1');
  rect(x-2,418,17,4,'#fff1a1');
  for(let i=0;i<8;i++){
    rect(x+3,219+i*23,8,2,'#f3c36b');
    rect(x+5,218+i*23,2,6,'#f3c36b');
  }
  ctx.fillStyle='#ffe295';
  ctx.font='11px serif';
  [...'如意金箍棒'].forEach((glyph,i)=>ctx.fillText(glyph,x+21,250+i*16));
}
function staffSlamSwing(){
  const windup=slamGiant?GIANT_STAFF_WINDUP:SLAM_WINDUP;
  return heavenEase((t-swingAt-windup)/(slamGiant?.105:.23));
}
function drawStaff(camera){
  const x=player.x+12-camera;
  const sizeFactor=powerUpActive()?GIANT_BODY_SCALE:1;
  const y=player.y+player.h-17*sizeFactor;
  if(powerUpActive())glow(x,y,66,'#ffdb7771');
  if(slamActive){
    ctx.save();
    const lift=Math.min(1,(t-swingAt)/(slamGiant?GIANT_STAFF_WINDUP:SLAM_WINDUP));
    const size=slamGiant?1+lift*2.15:1+lift*.8;
    if(slamGiant)glow(x,y-27,80+lift*39,'#ffd38070');
    const charging=lift<1;
    const drop=staffSlamSwing();
    ctx.translate(x+swingFacing*(12-5*lift+8*drop),y-4-13*lift+22*drop);
    ctx.rotate(swingFacing*(1.28-1.48*heavenEase(lift)+2.1*drop));
    ctx.scale(size,slamGiant?size:1+lift*.55);
    drawStaffShaft(-51+28*drop,61);
    ctx.restore();
    if(charging){
      ctx.globalAlpha=.4+lift*.45;
      rect(x+swingFacing*7-2,y-32,4,4,'#fff2b3');
      ctx.globalAlpha=1;
      return;
    }
    for(let i=0;i<6;i++){
      ctx.globalAlpha=(6-i)/12;
      rect(x-22+i*9,y-16-i*6,2,10+i*2,'#ffdea1');
    }
    ctx.globalAlpha=1;
    return;
  }
  const move=staffMoves[combo-1];
  const age=(t-swingAt)/(move?.time??.34);
  if(age>=1||!move){
    sevenAt(x,player.y+player.h,sizeFactor,player.face);
    drawHeldStaff();
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(swingFacing,1);
  const direction=Math.sign(move.end-move.start);
  const angle=move.start+(move.end-move.start)*heavenEase(age)+(combo===4?heavenEase(age)*Math.PI*2:0);
  const reach=move.reach*(powerUpActive()?1.45:1);
  if(combo===2)ctx.scale(1,.32);
  ctx.beginPath();
  ctx.arc(0,0,reach,angle-.8,angle+.48);
  ctx.strokeStyle='rgba(255,215,118,'+((1-age)*.64)+')';
  ctx.lineWidth=2+combo;
  ctx.stroke();
  for(let i=0;i<14;i++){
    const trailAngle=angle-i*.10*direction;
    ctx.globalAlpha=(1-age)*(1-i/14)*.85;
    rect(Math.cos(trailAngle)*reach,Math.sin(trailAngle)*reach,6+combo,4,'#ffd478');
  }
  ctx.globalAlpha=1;
  ctx.rotate(angle);
  ctx.rotate(-Math.PI/2);
  drawStaffShaft(-9,reach+15);
  ctx.restore();
}
// One grip height and staff length, in local pixels relative to the feet.
function drawHeldStaff(angle=.21){
  sevenAt(14,-13,1,1,angle);
  drawStaffShaft(-33,46);
  rect(-6,-2,10,6,furInk);rect(-5,-1,8,4,'#bb5726');
  rect(-4,-1,7,3,'#ffac58');rect(-3,-1,5,1,'#ffe7a3');
  rect(-4,-2,3,2,'#ffcf80');rect(0,1,3,1,'#c55e32');
  ctx.restore();
}
function drawStaffShaft(top,length){
  rect(-2.4,top,5,length,'#401d27');
  rect(-1.5,top+1,3,length-2,'#ae2026');
  rect(-1,top+2,1,length-4,'#ff7340');
  for(const end of [top,top+length-9]){
    rect(-3,end,6,9,'#623020');
    rect(-2.5,end+1,5,7,'#dc8019');
    rect(-2,end+1,2,7,'#ffd348');
    for(const dy of [1,6])rect(-2.5,end+dy,5,1.5,'#fff3a1');
    rect(-1,end+3,3,2,'#a54616');rect(0,end+3,1,1,'#fff4b7');
  }
  for(const yy of [top+10,top+length-11])rect(-2,yy,4,1,'#fed65a');
}
// The same horned jailers escort the soul, stand watch and patrol the road.
// Only road imps are part of the combat simulation.
function drawJailer(x,y,dir,size,red,role,step=0,charge=0,hit=0){
  const ink='#181529',bone='#ffe5ab',gold='#e69a4e',armor='#36304c';
  const shadow=red?'#78273e':'#204664',skin=red?'#ca443c':'#348e96',rim=red?'#ff9061':'#89e5ce';
  const breath=Math.sin(t*3.6+(red?1:4));
  sevenAt(x,y,size,dir);
  const sway=breath*1.8+step*3;
  // Ragged sash, split hooves and shackles.
  poly([[-4,-19],[-17,-18],[-25,-11+sway],[-20,-12+sway],[-24,-6+sway],[-13,-10],[-6,-16]],'#922c44');
  for(const d of [-1,1]){
    const foot=d*(7+4*step),lift=Math.max(0,step*d)*4;
    poly([[d*5-4,-14],[d*5+4,-14],[foot+3,-2-lift],[foot-3,-2-lift]],ink);
    rect(foot-2,-10-lift,5,6,skin);rect(foot-3,-7-lift,7,2,gold);
    rect(foot-4,-4-lift,10,4,ink);rect(foot+2,-2-lift,4,1,bone);
  }
  ctx.translate(-2*charge+4*hit,-.5*breath+1.4*charge);
  poly([[-11,-8],[-9,-19],[-15,-24],[-8,-30],[7,-30],[14,-24],[9,-18],[12,-9],[2,-6]],ink);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[1,-26],[12,-28],[16,-23],[12,-20],[8,-22],[5,-16]],armor);
    poly([[6,-25],[11,-28],[16,-24],[10,-25]],gold);
    poly([[2,-15],[8,-15],[10,-10],[4,-9]],shadow);
    rect(5,-13,2,2,gold);ctx.restore();
  }
  rect(-10,-18,21,3,'#b73e36');rect(-3,-19,7,5,gold);rect(-1,-18,3,3,ink);
  // Raised temples, horns, pointed ears and two ivory fangs.
  sevenAt(0,-27,1,1,-charge*.16+hit*.18);
  poly([[-12,0],[-13,-9],[-8,-16],[6,-17],[13,-12],[14,-3],[8,4],[0,6],[-7,4]],ink);
  poly([[-10,-1],[-10,-9],[-6,-14],[6,-15],[12,-10],[12,-3],[7,2],[0,4]],skin);
  poly([[-9,-8],[-5,-14],[6,-14],[10,-10],[5,-11],[-4,-11]],rim);
  for(const d of [-1,1]){
    sevenAt(1,0,1,d);
    poly([[8,-4],[18,-11],[16,-5],[10,0]],shadow);
    poly([[11,-4],[17,-10],[14,-5]],rim);
    poly([[4,-12],[11,-23],[12,-15],[9,-10]],ink);
    poly([[6,-13],[11,-22],[10,-14],[8,-12]],bone);
    rect(7,-14,4,2,gold);
    poly([[1,-7],[10,-10],[8,-4],[3,-4]],ink);
    poly([[3,-6],[8,-8],[7,-5]],'#ffda5f');
    rect(5,-7,1,2,'#fff6c3');
    poly([[5,-3],[12,-5],[8,-2]],shadow);
    ctx.restore();
  }
  poly([[-5,-2],[1,-1],[9,-3],[6,2],[1,3],[-4,1]],ink);
  for(const xx of [-3,6])poly([[xx,-2],[xx+2,-2],[xx+1,2]],bone);
  poly([[-2,-13],[1,-18],[4,-13],[1,-10]],'#e54f26');rect(0,-14,2,2,'#fff492');
  rect(-12,-2,3,4,gold);ctx.restore();
  if(role==='escort'){
    drawBracedArm(9,-22,15,-18,19,-22,ink,skin,gold);
    rect(17,-24,6,5,rim);
  }else{
    const hx=role==='watch'?16:12+hit*5-charge*4;
    const hy=-17-12*charge+hit*3;
    const angle=role==='watch' ? .08 : .31+.095*breath-1.4*charge+1.35*hit;
    drawBracedArm(9,-22,14-charge*4,-17-charge*7,hx,hy,ink,skin,gold);
    sevenAt(hx,hy,1,1,angle);
    rect(-2,-22,4,role==='watch'?39:31,ink);rect(-1,-22,2,role==='watch'?39:31,'#ab6353');
    if(role==='watch'){
      poly([[-2,-35],[-1,-53],[2,-46],[2,-35]],bone);
      for(const d of [-1,1]){
        sevenAt(0,0,1,d);
        poly([[0,-29],[7,-37],[8,-46],[11,-37],[4,-29]],'#a2aace');ctx.restore();
      }
      rect(-2,-34,4,15,'#88695e');rect(-4,-31,8,4,gold);
      poly([[-3,-27],[-7,-16],[-4,-18],[-6,-10],[0,-20]],'#c73836');
    }else{
      poly([[-3,-12],[-7,-25],[0,-31],[7,-25],[4,-12]],ink);
      rect(-5,-24,10,10,'#665473');rect(-4,-24,3,10,'#aea5ae');
      for(let j=0;j<3;j++)for(const d of [-1,1]){
        const yy=-25+j*4;
        poly([[4*d,yy],[9*d,yy-3],[5*d,yy+3]],bone);
      }
      rect(-5,-15,10,3,gold);rect(-4,-26,8,2,gold);
    }
    rect(-4,-3,8,6,ink);rect(-3,-2,6,4,skin);rect(-3,-2,5,1,rim);ctx.restore();
  }
  ctx.restore();
}
function drawRoadImp(demon,x,y){
  const wind=demon.strikeAt?1-(demon.strikeAt-t)/demon.windup:0;
  const after=t-(demon.lastBlow??-Infinity);
  const charge=heavenEase(wind/.72)*(1-heavenEase((wind-.72)/.28));
  const hit=demon.strikeAt?heavenEase((wind-.72)/.28):1-heavenEase(after/.28);
  const step=demon.strikeAt?0:demon.ground?Math.sin(t*12+demon.min):.68;
  contactShadow(x,y,33);
  const captain=demon.kind==='warden';
  if(captain){
    glow(x,y-33,42,'#fa653766');
    sevenAt(x,y,1,demon.dir);
    poly([[-7,-40],[-22,-37],[-28,-7],[-16,-14],[-17,-5],[4,-13]],'#5e1e36');
    poly([[-7,-39],[-22,-35],[-26,-14],[-17,-21]],'#bd4033');
    ctx.restore();
  }
  drawJailer(x,y,demon.dir,captain?1.22:1,demon.red,'mace',step,charge,hit);
}

function drawDemon(demon,camera){
  const x=demon.x-camera,y=demon.y;
  if(demon.kind==='shrimp'||demon.kind==='crab'){
    drawSeaGuard(demon,x,y);
    drawEnemyHealth(demon,x,y);
    return;
  }
  drawRoadImp(demon,x,y);
  drawEnemyHealth(demon,x,y);
}
function drawEnemyHealth(demon,x,y){
  const barY=y-(demon.kind==='ghost'?57:46);
  if(t<(demon.fearUntil??0)){
    ctx.fillStyle='#f6dc9e';
    ctx.font='bold 11px sans-serif';
    ctx.fillText('!',x-2,barY-6);
  }
  rect(x-11,barY,22,3,'#47313d');
  rect(x-11,barY,22*demon.hp/demon.maxHp,3,'#cf7969');
}
function drawSeaGuard(demon,x,y){
  const shrimp=demon.kind==='shrimp';
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(demon.dir,1);
  const ink='#4a2c37', shell=shrimp?'#ca7157':'#b7534c', shine=shrimp?'#f9b785':'#ee9575';
  const stride=demon.ground&&!demon.strikeAt?Math.round(Math.sin(t*13+x*.12)*3):0;
  for(let i=0;i<4;i++){
    const root=-13+i*7;
    const foot=root+(i<2?-6:4)+(i%2?stride:-stride);
    poly([[root,-11],[root+4,-9],[foot+4,-4],[foot+3,0],[foot,0],[foot,-3],[root,-7]],ink);
    rect(foot+1,-4,2,3,shell);
  }
  poly([[-17,-11],[-14,-23],[-5,-28],[8,-28],[15,-24],[18,-17],[14,-8],[-12,-7]],ink);
  poly([[-15,-11],[-12,-22],[-5,-26],[8,-26],[13,-23],[16,-17],[12,-10],[-11,-9]],shell);
  rect(-8,-25,14,2,shine);
  poly([[-10,-14],[-5,-17],[9,-17],[13,-13],[10,-10],[-8,-10]],'#d59b74');
  rect(-6,-22,4,4,ink);rect(6,-22,4,4,ink);
  rect(-4,-22,2,2,'#fff0c7');rect(8,-22,2,2,'#fff0c7');
  if(shrimp){
    poly([[-9,-21],[-19,-20],[-24,-15],[-22,-8],[-16,-9],[-12,-14]],ink);
    poly([[-10,-20],[-18,-18],[-22,-15],[-21,-10],[-17,-11],[-13,-16]],shell);
    rect(-19,-17,2,5,shine);rect(-16,-19,2,4,'#a94d4d');
    poly([[0,-26],[-2,-32],[-7,-35],[-13,-35],[-13,-37],[-6,-37],[1,-33],[3,-26]],shine);
    poly([[8,-26],[10,-33],[7,-37],[2,-39],[3,-41],[10,-38],[13,-33],[11,-26]],'#df956d');
    rect(-1,-18,4,7,'#48746e');rect(0,-17,2,5,'#b7b07e');
    ctx.translate(8,-16);
    const charging=demon.strikeAt&&demon.strikeAt-t<=.15;
    if(charging){
      ctx.globalAlpha=.72;
      rect(23,-2,29,3,'#d9f9eb');
      rect(32,-5,18,1,'#a2ddd3');
      rect(-40,-4,23,2,'#a2ddd3');
      rect(-36,4,19,1,'#d9f9eb');
      ctx.globalAlpha=1;
    }
    ctx.rotate(demon.strikeAt&&!charging?-.28:0);
    rect(-16,-2,43,4,ink);
    rect(-15,-2,42,2,'#be9966');
    rect(22,-3,5,6,'#c29a68');
    poly([[26,-6],[39,0],[26,6]],'#53696e');
    poly([[26,-5],[37,0],[26,2]],'#dce6d2');
    rect(-3,-3,6,7,shell);rect(-2,-3,4,2,shine);
  }else{
    for(const sign of [-1,1]){
      const raised=sign===1&&demon.strikeAt?6:0;
      ctx.save();
      ctx.scale(sign,1);
      rect(10,-18,12,7,ink);rect(11,-17,9,4,shell);
      ctx.translate(18,-16-raised);
      poly([[-1,3],[-4,-5],[1,-13],[8,-16],[13,-15],[14,-11],[8,-8],[6,-5],
        [10,-4],[15,-8],[16,-2],[11,4],[4,6]],ink);
      poly([[0,2],[-2,-5],[2,-12],[8,-14],[12,-13],[12,-12],[6,-8],[4,-5],
        [9,-2],[14,-5],[14,-2],[10,2],[4,4]],shell);
      rect(5,-13,6,2,shine);rect(8,0,4,2,shine);
      ctx.restore();
    }
  }
  ctx.restore();
}

// 第四回：招安、御马监、南天门与齐天大圣。
const HEAVEN_ARENA_LEFT=1354;
const HEAVEN_ARENA_RIGHT=2254;
const fourthRoutes={
  clouds:[{x:0,y:422,w:300},{x:345,y:387,w:154},{x:550,y:347,w:148},
    {x:749,y:377,w:164},{x:965,y:335,w:153},{x:1170,y:369,w:175},{x:1400,y:402,w:360}],
  stable:[{x:0,y:428,w:1080}],
  escape:[{x:0,y:428,w:535},{x:588,y:398,w:213},{x:848,y:369,w:188},
    {x:1083,y:402,w:223},{x:HEAVEN_ARENA_LEFT,y:428,w:HEAVEN_ARENA_RIGHT-HEAVEN_ARENA_LEFT}],
  cave:[{x:0,y:432,w:960}],
  giant:[{x:0,y:432,w:1440}],
  nezha:[{x:0,y:432,w:1440}]
};
const fourthArea={clouds:'天庭 · 云阶',stable:'天庭 · 御马监',escape:'天庭 · 南天门外廊',cave:'花果山 · 水帘洞',giant:'花果山 · 齐天旗前',nezha:'花果山 · 哪吒来战'};
const heavenPeaches=[[212,388],[408,353],[631,311],[833,343],[1040,299],[1262,333],[1492,366]];
const heavenlyHorses=[
  {x:289,coat:'#b27954',mane:'#604337',light:'#d8a471',shade:'#80583f'},
  {x:518,coat:'#ddd0ac',mane:'#514359',maneLight:'#8a728d',light:'#f6e7c2',shade:'#b1a283'},
  {x:747,coat:'#797d86',mane:'#464a5c',light:'#a9acaf',shade:'#5b5f71'}
];
const HEAVEN_GATE=2165;
const HEAVEN_CHARGE_WARNING=1;
const HEAVEN_LIGHTNING_WARNING=1.5;
const HEAVEN_SLAM_RISE=.42;
const HEAVEN_SLAM_HOLD=1;
const HEAVEN_SLAM_DIVE=.34;
const HEAVEN_SLAM_TOTAL=HEAVEN_SLAM_RISE+HEAVEN_SLAM_HOLD+HEAVEN_SLAM_DIVE;
function heavenEase(value){
  const x=Math.max(0,Math.min(1,value));
  return x*x*(3-2*x);
}
const heavenSword={windup:.32,recovery:.68,reach:56};
const guardVariants={
  ice:{kind:'ice',maxHp:70,damage:20},
  wood:{kind:'wood',maxHp:75,damage:20}
};
function rollGuardVariant(post){
  const roll=Math.random();
  if(roll>=.30)return post;
  return {...post,armor:0,...guardVariants[roll<.15?'ice':'wood']};
}
const heavenPosts=[
  {id:'keeper',x:402,min:315,max:509,y:428,kind:'keeper',maxHp:48,damage:12,windup:.62,recovery:1.05,speed:88,reach:48},
  {id:'guard1',x:692,min:613,max:784,y:398,kind:'thunder',maxHp:80,armor:.10,damage:25,speed:91,...heavenSword},
  {id:'guard2',x:947,min:865,max:1014,y:369,kind:'flame',maxHp:65,damage:20,speed:80,...heavenSword},
  {id:'guard3',x:1190,min:1103,max:1283,y:402,kind:'flame',maxHp:65,damage:20,speed:91,...heavenSword},
  {id:'heaven-boss',x:1642,y:428,kind:'general',maxHp:410}
];
let fourthScene='clouds', fedHorses=new Set(), takenHeavenPeaches=new Set(), heavenGuards=[], fourthComplete=false;
let heavenFireballs=[], heavenBolts=[], heavenBossMove=null, heavenBossReady=0;
let heavenBossEngaged=false, heavenImpact=null;
function saveChapterFour(){
  return writeGameSave({
    chapter:4,phase:fourthScene,checkpoint,energy,fourthComplete,lootX:fourthLootSequence?fourthLootX:null,fed:[...fedHorses],peaches:[...takenHeavenPeaches],
    defeated:heavenGuards.filter(guard=>guard.hp<=0).map(guard=>guard.id),...vitalSave()
  });
}
function resetHeavenGuards(defeated=[]){
  $('heavenBossMeter').setAttribute?.('aria-label','天将生命值');
  heavenGuards=heavenPosts.map((base,i)=>{
    const post=i>0&&i<heavenPosts.length-1?rollGuardVariant(base):base;
    return {...post,hp:defeated.includes(post.id)?0:post.maxHp,
    dir:-1,ground:true,vy:0,landing:null,strikeAt:0,readyAt:t+.6,aggro:false,
    castAt:0,spellReadyAt:t+.8};
  });
  heavenBossDefeat=null;
  clearHeavenCombat();
}
function clearHeavenCombat(){
  heavenSkillBag=[];
  clearGuardControl();
  groundWaves=[];
  heavenFireballs=[];
  heavenBolts=[];
  heavenBossMove=null;
  heavenBossEngaged=false;
  heavenImpact=null;
  heavenBossReady=t+1.1;
  for(const guard of heavenGuards)guard.castAt=0;
  const boss=heavenGuards.at(-1);
  if(boss)boss.y=428;
  $('heavenBossHud').hidden=true;
  $('heavenWarning').hidden=true;
}
function fourthCameraLimit(){
  const end=fourthRoutes[fourthScene].at(-1);
  return Math.max(0,end.x+end.w-W);
}
function fourthQuest(){
  if(fourthLootSequence)return '走到奖励前，按 E 拾取'+(progress.skills?.goldStaff?'金盔甲':'金箍棒强化');
  if(fourthScene==='nezha')return '迎战哪吒，留意冲刺方向';
  if(fourthScene==='giant')return '避开巨灵神的重击，用金箍棒攻击双脚';
  if(fourthScene==='clouds')return '跳过云阶，到御马监门前按 E';
  if(fourthScene==='stable')return fedHorses.size<heavenlyHorses.length
    ? '靠近天马按 E 喂食 · '+fedHorses.size+'/'+heavenlyHorses.length : '到马厩右侧，按 E 与监官交谈';
  if(fourthScene==='escape'&&heavenGuards.every(guard=>guard.hp===0))return heavenRewards.some(reward=>!progress.skills?.[reward.id])
    ?'拾取天将掉落的二段跳和暴击':'前往南天门，按 E 返回花果山';
  if(fourthScene==='escape')return heavenGuards[0].hp>0
    ? '按 A 挥棒，打退拦路的监官' : '打退天兵天将，前往南天门';
  return '回水帘洞，按 E 和老猴交谈';
}
function openFourthRoute(){
  mode='play';
  $('stage').focus?.({preventScroll:true});
  $('touch').hidden=false;
  $('staffButton').hidden=!['escape','giant','nezha'].includes(fourthScene);
  $('giantStaffButton').hidden=!hasGiantStaffSkill();
  $('cloneButton').hidden=!hasGiantStaffSkill()||!clonesAllowed();
  $('bindButton').hidden=!progress.skills?.binding;
  $('spellButton').hidden=fourthScene==='stable';
  $('cloudButton').hidden=fourthScene==='stable';
  $('area').textContent=fourthArea[fourthScene];
  $('counts').textContent=['escape','giant','nezha'].includes(fourthScene)?'如意金箍棒':'';
  $('hint').textContent={
    clouds:'方向键移动，空格跳跃，E 进入御马监。',
    stable:'走近天马或监官，按 E 互动。',
    escape:'A 挥棒，空中按 A 砸地。看到守卫头上的叹号时，及时跳开。',
    cave:'向右走，靠近老猴后按 E 交谈。',
    giant:'A 挥棒，跳过巨斧落地后的震荡波。',
    nezha:'A 挥棒。等哪吒冲刺结束，再靠近反击。'
  }[fourthScene];
  showHealth();
  chapterTwoQuest(fourthQuest());
  saveChapterFour();
}
function switchFourthScene(scene){
  clearHeavenCombat();
  fourthScene=scene;
  checkpoint=90;
  cam=0;
  keys.clear();
  jumpRequestedUntil=-1;
  clearTransformation();
  particles.length=0;
  effectRings.length=0;
  damageNumbers.length=0;
  placePlayerOnGround(fourthRoutes[scene],checkpoint);
  if(scene==='escape')resetHeavenGuards();
  if(scene==='giant')resetGiantBoss();
  if(scene==='nezha')resetNezhaBoss();
  openFourthRoute();
}
function startChapterFour(saved){
  reset();
  chapter=4;
  restoreVitals(saved,150);
  learned=true;
  hasStaff=true;
  swingAt=-Infinity;
  combo=0;
  energy=Math.max(0,Math.min(10,saved?.energy??4));
  fourthScene=Object.hasOwn(fourthRoutes,saved?.phase)?saved.phase:'clouds';
  fourthComplete=!!saved?.fourthComplete;
  fourthFlagSequence=false;
  fourthLootSequence=false;
  resetGiantBoss();
  resetNezhaBoss();
  fedHorses=new Set(saved?.fed||[]);
  takenHeavenPeaches=new Set(saved?.peaches||[]);
  resetHeavenGuards(saved?.defeated);
  checkpoint=saved?.checkpoint??90;
  placePlayerOnGround(fourthRoutes[fourthScene],checkpoint);
  cam=Math.max(0,Math.min(fourthCameraLimit(),player.x-310));
  $('cover').hidden=true;
  $('pause').hidden=false;
  $('hud').hidden=false;
  $('energy').hidden=false;
  $('stamina').hidden=false;
  $('chapterLabel').textContent='CHAPTER 04 / 官封弼马';
  $('hint').textContent='← → 移动，空格跳跃，E 互动，A 挥棒，Z 疾跑。';
  renderEnergy();
  renderStamina();
  showHealth();
  if(fourthComplete){
    if(fourthScene==='nezha'){
      nezhaBoss.hp=0;
      if(!progress.skills?.goldStaff||!progress.skills?.goldArmor)startFourthLoot();
      else finishChapterFour();
    }
    else if(fourthScene==='giant'){fourthComplete=false;giantBoss.hp=0;startNezhaArrival();}
    else{fourthComplete=false;startFourthFlagSequence();}
    return;
  }
  if(fourthScene==='nezha'&&Number.isFinite(saved?.lootX)){startFourthLoot(saved.lootX);return;}
  if(saved?.phase){openFourthRoute();return;}
  fourthScene='cave';
  placePlayerOnGround(fourthRoutes.cave,90);
  skyDialogue([
    ['alliance','花果山 · 妖王结盟','悟空与牛魔王等六位妖王结为兄弟。群山响应，花果山的势力一日比一日大。',unlockDemonSummon],
    ['invite','凌霄宝殿 · 太白金星','陛下，花果山与众妖结盟，若兴兵讨伐，恐怕难以收场。不如招他上天，授个官职，也好约束。'],
    ['invite','玉帝','准奏。太白金星，你带诏书去请孙悟空上天。'],
    ['edict','太白金星 · 花果山','美猴王，玉帝请你上天任职，随我驾云去吧。'],
    ['edict',{q:'玉帝派谁到花果山请孙悟空上天？',a:['托塔李天王','太白金星','巨灵神'],right:1,why:'太白金星先提出招安，又奉玉帝之命到花果山宣诏。'}]
  ],()=>switchFourthScene('clouds'));
}
function nearFourth(x,radius=55){
  return player.ground&&Math.abs(player.x+12-x)<=radius;
}
function interactChapterFour(preview=false){
  if(fourthLootSequence){
    if(preview)return nearFourth(fourthLootX,49)&&!transformedForm?'拾取奖励':undefined;
    pickFourthLoot();
    return;
  }
  if(transformedForm){if(!preview)toast('恢复原形后即可互动。');return;}
  if(fourthScene==='clouds'&&nearFourth(1584)){
    if(preview)return '进入御马监';
    switchFourthScene('stable');
    chapterTwoDialogue([
      ['御马监 · 监官','这里是御马监。玉帝封你做弼马温，天马就交给你照料了。'],
      ['孙悟空','既接了差事，先去看看这些天马！'],
      {q:'弼马温在御马监负责什么？',a:['照管天马','巡视南天门','掌管蟠桃园'],right:0,why:'御马监管养天马，弼马温的差事就是照料这些马。'}
    ],openFourthRoute);
  }else if(fourthScene==='stable'){
    const horse=heavenlyHorses.findIndex(entry=>nearFourth(entry.x,52));
    if(horse>=0){
      if(fedHorses.has(horse)){if(!preview)toast('这匹天马已经喂过了。');return;}
      if(preview)return '喂天马';
      fedHorses.add(horse);
      tone(600+horse*80,.16);
      scatter(heavenlyHorses[horse].x+21,395,18,['#f1d99a','#b2cb81'],48);
      chapterTwoQuest(fourthQuest());
      saveChapterFour();
    }else if(nearFourth(929)){
      if(fedHorses.size<heavenlyHorses.length){if(!preview)toast('先把三匹天马都喂好。');return;}
      if(preview)return '与监官交谈';
      chapterTwoDialogue([
        ['御马监 · 半月后','悟空把天马养得膘肥体壮。监官们备酒相贺，悟空便问弼马温是什么品级。'],
        ['监官','弼马温只管养马，连品级也没有。'],
        ['孙悟空','我在花果山好歹也是个大王，玉帝就给我封这么小的官？这差事，老孙不做了！'],
        ['监官','擅自离开御马监？且慢！'],
        {q:'悟空为什么不愿再当弼马温？',a:['天马跑丢了','他想去守南天门','他得知弼马温没有品级'],right:2,why:'监官告诉悟空，弼马温连品级也没有。悟空觉得受了轻视，便辞官离开。'}
      ],()=>switchFourthScene('escape'));
    }
  }else if(fourthScene==='escape'&&nearFourth(HEAVEN_GATE,72)){
    if(heavenGuards.some(guard=>guard.hp>0)){if(!preview)toast('还有天兵天将拦路，先打退他们！');return;}
    if(heavenRewards.some(reward=>!progress.skills?.[reward.id])){if(!preview)toast('先拾取天将掉落的二段跳和暴击。');return;}
    if(preview)return '出南天门';
    chapterTwoDialogue([
      ['南天门','悟空打退追来的天兵天将，冲出南天门，驾云返回花果山。']
    ],()=>switchFourthScene('cave'));
  }else if(fourthScene==='cave'&&nearFourth(655,77)){
    if(preview)return '与老猴交谈';
    chapterTwoDialogue([
      ['老猴','大王回来啦！天宫封了个什么官？'],
      ['孙悟空','玉帝真小气，就封我一个小小的弼马温，叫我在天上养马。'],
      ['猴群','大王本领这般高强，何必受他的气？咱们就在凡间奉你为齐天大圣，和天一样威风！'],
      ['孙悟空','好！从今日起，老孙就是齐天大圣！']
    ],startFourthFlagSequence);
  }
}
function updateChapterFour(dt){
  if(mode!=='play')return;
  const route=fourthRoutes[fourthScene];
  if(fourthScene==='nezha')updateNezhaRelic(dt);
  const escaping=fourthScene==='escape';
  const limit=escaping&&heavenGuards[0].hp>0?496:Infinity;
  if(playerFrozen()){
    if(!player.ground)resolvePlayerVertical(route,dt);
  }else if(updateTransformation(dt,route))player.x=Math.min(player.x,limit);
  else moveStaffPlayer(route,dt,limit);
  const cage=activeNezhaCage??(nezhaRelic?.kind==='cage'?nezhaRelic:null);
  if(fourthScene==='nezha'&&cage?.caught&&t<cage.until){
    player.x=Math.max(cage.x-69,Math.min(cage.x+69-player.w,player.x));
    const ceiling=300;
    if(player.y<ceiling){player.y=ceiling;player.vy=Math.max(0,player.vy);}
    nezhaDazeUntil=0;nezhaRibbonUntil=0;
  }
  if(player.y>590){if(escaping)clearHeavenCombat();else groundWaves=[];if(fourthScene==='nezha')clearNezhaFire();fallAndRespawn(route);return;}
  if(escaping||fourthScene==='giant'){
    updateGroundWaves(dt);
    if(health<=0){clearHeavenCombat();if(fourthScene==='giant'){giantBoss.attack=null;giantBoss.next=t+3;}loseLife(route);return;}
  }
  if(fourthScene==='clouds'){
    for(const [i,[x,y]] of heavenPeaches.entries()){
      if(takenHeavenPeaches.has(i)||Math.abs(player.x+12-x)>26||!withinPeachHeight(y,33))continue;
      takenHeavenPeaches.add(i);
      healFromPeach();
      energy=Math.min(10,energy+1);
      renderEnergy();
      scatter(x,y,24,['#ffd39a','#f1a785','#f9edbd'],85);
      tone(740,.09);
      saveChapterFour();
    }
  }
  if(escaping){
    updateHeavenFireballs(dt);
    const beforeX=heavenGuards.map(guard=>guard.x);
    const soldiers=heavenGuards.slice(0,-1);
    updateGuardControlSpells(soldiers,route);
    updateDemons(dt,route,soldiers.filter(guard=>!guard.frost));
    updateHeavenBoss(dt);
    collectHeavenRewards();
    for(const [i,guard] of heavenGuards.entries()){
      const canWalk=guard.kind==='general'?!heavenBossMove&&guard.y===428:guard.ground;
      const distance=canWalk?Math.abs(guard.x-beforeX[i]):0;
      const speed=dt>0?Math.min(1,distance/(dt*70)):0;
      guard.walkAmount=(guard.walkAmount??0)+(speed-(guard.walkAmount??0))*Math.min(1,dt*18);
      guard.walkPhase=(guard.walkPhase??0)+distance*.17;
    }
    if(health<=0){clearHeavenCombat();loseLife(route);return;}
    const quest=fourthQuest();
    if($('questTitle').textContent!==quest)chapterTwoQuest(quest);
    const defeated=heavenGuards.filter(guard=>guard.hp===0);
    if(defeated.some(guard=>!guard.recorded)){
      for(const guard of defeated)guard.recorded=true;
      saveChapterFour();
    }
  }
  if(fourthScene==='giant'){
    updateGiantBoss(dt,route);
    if(mode!=='play')return;
    if(giantBoss.hp>0){
      updateHeavenFireballs(dt,giantGuards);
      updateFifthGuards(dt,route,giantGuards);
      if(health<=0){
        clearHeavenCombat();
        giantBoss.attack=null;
        giantBoss.next=t+3;
        loseLife(route);
        return;
      }
    }
  }
  if(fourthScene==='nezha'&&!fourthLootSequence){
    updateNezhaBoss(dt,route);
    if(mode!=='play')return;
  }
  if((escaping||fourthScene==='clouds')&&player.ground){
    const safe=route.find(floor=>player.x>=floor.x+18&&player.x+player.w<=floor.x+floor.w-18);
    if(safe&&safe.x+18>checkpoint){
      checkpoint=safe.x+18;
      saveChapterFour();
    }
  }
  cam+=(Math.max(0,Math.min(fourthCameraLimit(),player.x-310))-cam)*Math.min(1,dt*7);
}
function finishChapterFour(){
  fourthComplete=true;
  fourthLootSequence=false;
  clearHeavenCombat();
  mode='end';
  for(const id of ['stamina','health','energy','quest','hud','touch','pause','dialog'])$(id).hidden=true;
  $('ending').hidden=false;
  $('ending').innerHTML='<div class="ending-summary"><span class="eyebrow">CHAPTER COMPLETE</span><h2>齐 天 大 圣</h2><div class="cn-title">第四关完成 · 花果山立旗</div><p>击退巨灵神与哪吒，守住齐天大圣旗。</p><p>习得巨化棍棒（D）与分身术（G）</p></div><div class="ending-actions"><button class="primary next-chapter" id="nextFifth">第五关 · 大闹天宫 →</button><button class="subtle" id="replayFourth">再游第四关 ↻</button></div>';
  $('nextFifth').onclick=()=>startChapterFresh(5,{energy,...vitalSave(),health:maxHealth,lives:3});
  $('replayFourth').onclick=()=>startChapterFour({energy,maxHealth,health:maxHealth,lives:3,armorBonus:goldArmorBonus(),mansionBonus:mansionHealthBonus()});
  $('status').textContent='第四关完成 · 齐天大圣';
  saveChapterFour();
  markChapterComplete(4);
  unlockNextChapter(5,{intro:true,energy,...vitalSave(),health:maxHealth,lives:3});
  tone(523,.3);
}

function drawChapterFour(){
  if(courtParties[skyShot]){drawHeavenAudience(skyShot);return;}
  const c=cam;
  if(skyShot==='challenge'){drawGiantArena(0);drawPlayerMonkey(357,399,1,false,1,false,true);return;}
  if(fourthScene==='stable')drawHeavenStable(c);
  else if(fourthScene==='cave')drawFourthCave(c);
  else if(fourthScene==='giant'||fourthScene==='nezha')drawGiantArena(c);
  else drawCloudRoad(c);
  if(transformedForm)drawTransformation(c);
  else{
    const x=player.x+12-c;
    if(t>=immuneUntil||Math.floor(t*22)%2===0){
      drawPlayerMonkey(x,player.y+1,player.face,player.ground&&!!player.vx,1,false,true);
      if(hasStaff)drawStaff(c);
    }
  }
  if(fourthScene==='nezha'){
    drawNezhaBurn(c);
    if(t<nezhaRibbonUntil)drawNezhaRibbonWrap(c);
    if(t<nezhaDazeUntil)drawStunnedWukong(c,nezhaDazeUntil);
  }
  if(fourthLootSequence)drawFourthLoot(c);
  drawParticles(c);
}
// The same dais, officers and scale follow the court across chapters.
const courtParties={
  invite:['taibai','envoy'], command:['general','lijing'],
  petition:['lijing','taibai'], appointment:['wukong','taibai'],
  complaint:['queen','lao'], recommend:['guanyin','envoy'],
  sentence:['prisoner','lao'], report:['general','lao'], order:['envoy','general']
};
function drawCourtGuest(role,x,y,face){
  contactShadow(x,y,86);
  switch(role){
    case 'guanyin':
      sevenAt(x,y-18,1.56,face);drawGuanyin(0,0);ctx.restore();
      break;
    case 'lijing':
      sevenAt(x,y,2,-face);drawLiJing(0,0);ctx.restore();
      break;
    case 'wukong':
      drawStoryMonkey(x,y,face,2.25);
      break;
    case 'prisoner':
      sevenAt(x,y,1.65);
      drawHeavenOfficer(-40,0,'thunder',1,false);
      drawHeavenOfficer(40,0,'flame',-1,false);
      drawBoundPrisoner(0,0,false);
      ctx.restore();
      break;
    default:drawCourtPortrait(x,y,1.64,face,role);
  }
}
function drawHeavenAudience(shot){
  const [left,right]=courtParties[shot];
  drawPalaceHall('court');
  drawImperialThrone(492,384);
  for(const d of [-1,1]){
    sevenAt(488+d*356,390,1.9,-d);drawHeavenOfficer(0,0,'thunder',1,false);ctx.restore();
  }
  drawCourtGuest(left,280,429,1);
  drawCourtGuest(right,696,433,-1);
}
function drawJadeEmperor(x,y){
  const gold='#e6ba70', ink='#3f343c';
  ctx.save();
  ctx.translate(x,y);
  poly([[-38,1],[-32,-21],[-25,-36],[-14,-42],[14,-42],[25,-36],[32,-21],[38,1]],ink);
  poly([[-35,-1],[-29,-20],[-23,-34],[-13,-39],[13,-39],[23,-34],[29,-20],[35,-1]],'#9b5540');
  poly([[-30,-3],[-25,-20],[-17,-35],[-8,-35],[-12,-19],[-19,-3]],'#c5874e');
  poly([[30,-3],[25,-20],[17,-35],[8,-35],[12,-19],[19,-3]],'#d49958');
  poly([[-16,-36],[-5,-29],[6,-29],[16,-36],[14,-26],[6,-18],[-6,-18],[-14,-26]],gold);
  rect(-30,-4,60,2,gold);
  for(const side of [-1,1]){
    const dx=side*24;
    rect(dx-6,-20,12,7,'#b77a4e');
    rect(dx-6,-15,12,2,'#f1d38a');
    rect(dx-4,-13,8,4,'#d6ab85');
  }
  poly([[-9,-17],[0,-23],[9,-17],[9,-10],[0,-6],[-9,-10]],'#b17c4c');
  rect(-5,-16,10,3,gold);rect(-1,-20,2,11,'#f8d98d');
  drawImperialCrownAndFace();
  ctx.restore();
}
function drawStandingEmperor(x,y){
  sevenAt(x,y,1.39);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    rect(5,-6,12,6,'#352337');
    poly([[0,-4],[26,-4],[21,-42],[31,-25],[36,-31],[23,-56],[11,-63],[0,-63]],'#512837');
    poly([[0,-7],[23,-7],[17,-41],[14,-58],[0,-61]],'#a45639');
    poly([[4,-10],[18,-10],[13,-37],[8,-37]],'#d38941');
    poly([[11,-58],[22,-53],[31,-34],[20,-28],[13,-36]],'#df9556');
    poly([[19,-34],[28,-40],[31,-35],[20,-28]],'#ffd477');
    rect(24,-31,5,5,'#e1ab76');
    rect(0,-10,23,2,'#ffd67a');rect(0,-41,19,5,'#603338');
    rect(0,-41,19,1,'#ffd475');
    ctx.restore();
  }
  sevenDisc(0,-38,6,'#e1a444');sevenDisc(0,-38,3,'#a1d1b5');
  ctx.translate(0,-22);
  drawImperialCrownAndFace();
  ctx.restore();
}
function drawImperialCrownAndFace(){
  const gold='#e6ba70',ink='#3f343c';
  poly([[-14,-59],[-10,-65],[12,-63],[14,-55],[13,-37],[1,-30],[-12,-38]],ink);
  poly([[-12,-56],[11,-56],[11,-43],[6,-37],[-5,-37],[-11,-44]],'#d2835c');
  rect(-8,-55,17,12,'#ffbe84');
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[1,-50],[6,-53],[11,-52],[7,-51],[2,-48]],ink);
    rect(3,-49,6,2,'#fff5d1');rect(4,-49,3,2,ink);
    poly([[0,-43],[7,-44],[13,-40],[17,-44],[15,-37],[10,-37],[4,-41],[0,-40]],ink);
    poly([[0,-38],[11,-40],[9,-30],[6,-32],[5,-25],[0,-19]],ink);
    poly([[4,-38],[7,-37],[2,-24]],'#72505a');
    ctx.restore();
  }
  rect(-2,-46,4,2,'#be704e');rect(-3,-40,6,1,'#feab80');
  rect(-11,-69,22,10,'#352737');rect(-9,-67,18,6,'#a6462e');
  rect(-22,-65,44,6,ink);rect(-21,-64,42,2,'#f9cd6a');
  sevenDisc(0,-63,5,gold);sevenDisc(0,-63,3,'#3e9984');rect(-2,-65,2,2,'#c6ffe8');
  for(let i=-5;i<=5;i++){
    const h=3+Math.abs(i)*1.4;
    rect(i*4,-59,1,h,gold);
    rect(i*4-1,-59+h,3,2,i%2?'#ebc25e':'#fff4b9');
    if(Math.abs(i)===5)for(let j=0;j<6;j++)rect(i*4-1,-48+j*3,3,2,j%2?'#75bea2':'#ffe8a7');
  }
}
function drawTaibai(x,y){
  contactShadow(x,y,56);
  drawCourtPortrait(x,y,.95,-1,'taibai');
}
function drawCloudRoadBackground(c,route){
  drawHeavenSkyline(c);
  drawCloudBank(c,496,true);
  drawCloudPlatforms(c,route);
}
function drawCelestialGate(x,y,label){
  if(x<-160||x>W+160)return;
  const south=label==='南天门';
  sevenAt(x,y,south?1:.87);
  // Recessed passage, a second tier of eaves, gilded brackets and suspended lanterns.
  rect(-72,-160,144,159,'#493345');
  rect(-52,-132,104,131,'#ac6547');
  rect(-48,-129,96,129,'#332337');
  rect(-42,-122,84,122,lightGradient(0,-122,0,0,[[0,'#24435b'],[.43,'#5b95a0'],[1,'#fff3bb']]));
  glow(0,-27,65,'#fff3ba6b');
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    rect(23,-121,19,121,'#833539');
    rect(24,-120,3,120,'#e89e57');
    for(let j=0;j<6;j++)rect(32,-107+16*j,4,4,'#ffd777');
    drawPalaceColumn(63,-147,0,11);
    rect(64,-143,43,8,'#693737');rect(64,-137,43,2,'#eabb69');
    drawPalaceLamp(96,-137,.62);
    ctx.restore();
  }
  rect(-90,-7,180,7,'#ac805e');rect(-90,-7,180,2,'#fff2c7');
  rect(-78,-173,156,31,'#9e423c');
  for(let i=-4;i<=4;i++)rect(i*16-5,-170,10,26,'#612e37');
  drawPalaceRoof(0,-168,.72);
  drawPalaceRoof(0,-134,.96);
  rect(-45,-150,90,30,'#4c2c39');rect(-42,-148,84,25,'#ffd37a');
  rect(-40,-146,80,21,'#1c464d');
  ctx.fillStyle='#fff0ad';ctx.font='bold 15px serif';ctx.textAlign='center';
  ctx.fillText(label,0,-130);
  ctx.restore();
}
function drawSouthHeavenGate(x,y){
  drawCelestialGate(x,y,'南天门');
}
function drawCloudRoad(c){
  drawCloudRoadBackground(c,fourthRoutes[fourthScene]);
  const escaping=fourthScene==='escape';
  const gate=(escaping?HEAVEN_GATE:1584)-c;
  const ground=escaping?428:402;
  if(escaping)drawSouthHeavenGate(gate,ground);
  else drawCelestialGate(gate,ground,'御马监');
  if(escaping){
    drawHeavenHazards(c);
    drawGroundWaves(c);
    for(const guard of heavenGuards)if(guard.hp>0)drawHeavenGuard(guard,c);
    drawHeavenRewards(c);
  }
  if(!escaping){
    for(const [i,[x,y]] of heavenPeaches.entries())if(!takenHeavenPeaches.has(i))peach(x-c,y);
  }
  if(mode==='play'&&nearFourth(gate+c,escaping?72:55))drawBodhiLabel(escaping?'[ E ] 出南天门':'[ E ] 进入御马监',gate,ground-229);
}
function drawHeavenStable(c){
  drawHeavenSkyline(c);
  rect(0,0,W,168,'#563935');
  rect(0,298,W,130,lightGradient(0,298,0,428,[[0,'#a86244'],[1,'#4d3337']]));
  rect(0,297,W,12,'#61363b');rect(0,300,W,3,'#d79059');
  rect(0,128,W,8,'#75543d');
  rect(0,123,W,4,'#b1885e');
  for(let i=0;i<12;i++){
    const x=i*114-c*.58;
    poly([[x-32,0],[x+30,0],[x+103,125],[x+73,125]],'#483e35');
    rect(x+73,119,35,4,'#a7875c');
  }
  drawSurfaceFloor(fourthRoutes.stable[0],c,'timber');
  for(let i=0;i<5;i++){
    const x=40+i*228-c;
    rect(x-37,167,40,132,'#5f3737');rect(x+163,167,25,132,'#5f3737');
    for(const dx of [0,153])rect(x+dx,168,10,131,'#834236');
    for(const dy of [168,288]){
      rect(x,dy,163,10,'#652f37');rect(x,dy,163,2,'#efb46b');
    }
    for(let j=0;j<7;j++){
      const xx=x+18+j*21;
      rect(xx,175,3,114,'#843e37');
      rect(xx-5,181,13,13,'#914038');rect(xx-3,183,9,9,'#dca867');
    }
    for(const h of [193,271])rect(x,h,163,3,'#753d38');
    drawPalaceColumn(x+189,124,428,13,true);
    drawPalaceLamp(x+139,129,.79);
    lightShaft(x+118,180,248,48,'#ffe4a94a');
    rect(x+4,445,97,2,'#a08962');
  }
  for(const [i,horse] of heavenlyHorses.entries()){
    const x=horse.x-c;
    rect(x-67,335,122,7,'#694e38');
    rect(x-63,342,7,80,'#7f5a3a');rect(x+48,342,7,80,'#7f5a3a');
    drawHeavenHorse(horse,x,426,fedHorses.has(i));
    rect(x+25,410,36,16,'#654b37');rect(x+26,410,33,3,'#a17c51');
    if(fedHorses.has(i))rect(x+29,407,26,5,'#b9ab5f');
    if(mode==='play'&&nearFourth(horse.x,52))drawBodhiLabel(fedHorses.has(i)?'已喂食':'[ E ] 喂天马',x,312);
  }
  const keeper=929-c;
  drawHeavenOfficer(keeper,428,'keeper',-1,false);
  if(mode==='play'&&nearFourth(929))drawBodhiLabel('[ E ] 与监官交谈',keeper,327);
}
function drawHeavenHorse(horse,x,y,fed,gallop=null){
  const ink='#4a403c', dip=gallop!==null?Math.round(Math.sin(gallop)*2):fed?Math.round(5+Math.sin(t*4)*3):Math.round(Math.sin(t*3));
  contactShadow(x,y,46);
  const tail=Math.sin(t*3.4)*3;
  poly([[x-24,y-34],[x-38,y-30],[x-48,y-19+tail],[x-50,y-9+tail],
    [x-42,y-14+tail],[x-34,y-24],[x-26,y-26]],ink);
  poly([[x-27,y-32],[x-39,y-27],[x-47,y-16+tail],[x-43,y-15+tail],[x-34,y-25]],horse.mane);
  for(const [i,dx] of [-23,-12,8,18].entries()){
    if(gallop!==null){
      const phase=gallop+i*1.52, stride=Math.round(Math.sin(phase)*13);
      const hoofY=y-Math.round(Math.max(0,Math.cos(phase))*12);
      const kneeX=x+dx+Math.round(stride*.43), hoofX=x+dx+stride;
      const shade=i%2?horse.shade:horse.coat;
      poly([[x+dx-1,y-25],[x+dx+7,y-24],[kneeX+5,y-12],[hoofX+6,hoofY-3],[hoofX-1,hoofY-3],[kneeX-1,y-12]],ink);
      poly([[x+dx+1,y-23],[x+dx+5,y-22],[kneeX+3,y-13],[hoofX+4,hoofY-4],[hoofX+1,hoofY-4],[kneeX+1,y-12]],shade);
      rect(hoofX-1,hoofY-4,8,4,ink);
      rect(hoofX,hoofY-4,5,1,'#d0b896');
      continue;
    }
    rect(x+dx,y-22,6,21,ink);
    rect(x+dx+1,y-21,4,15,dx===-12||dx===18?horse.shade:horse.coat);
    rect(x+dx-1,y-5,8,4,ink);rect(x+dx,y-5,5,1,'#8f7e69');
  }
  poly([[x-31,y-25],[x-29,y-42],[x-16,y-48],[x+15,y-45],[x+26,y-34],
    [x+20,y-19],[x-18,y-18]],ink);
  poly([[x-29,y-26],[x-27,y-41],[x-15,y-46],[x+15,y-43],[x+23,y-34],
    [x+18,y-22],[x-17,y-20]],horse.coat);
  poly([[x-25,y-29],[x-14,y-24],[x+13,y-24],[x+21,y-32],[x+17,y-21],
    [x-16,y-20]],horse.shade);
  poly([[x-25,y-39],[x-15,y-45],[x+14,y-42],[x+18,y-37],[x+8,y-39],[x-13,y-40]],horse.light);
  poly([[x+6,y-39],[x+13,y-59+dip],[x+23,y-69+dip],[x+32,y-59+dip],
    [x+29,y-42],[x+24,y-24],[x+13,y-25]],horse.mane);
  poly([[x+12,y-37],[x+19,y-58+dip],[x+28,y-64+dip],[x+37,y-56+dip],
    [x+42,y-48+dip],[x+37,y-44+dip],[x+26,y-49+dip],[x+21,y-33]],horse.coat);
  rect(x+26,y-66+dip,3,7,ink);rect(x+32,y-56+dip,2,2,ink);
  poly([[x+22,y-57+dip],[x+28,y-63+dip],[x+35,y-56+dip],[x+37,y-51+dip],
    [x+34,y-52+dip],[x+28,y-57+dip]],horse.light);
  rect(x+32,y-56+dip,1,1,'#fff1cd');
  rect(x+35,y-49+dip,6,2,horse.mane);rect(x+25,y-58+dip,2,12,horse.maneLight??'#c69b64');
  rect(x+35,y-51+dip,2,2,'#e5bd77');rect(x+25,y-50+dip,13,1,'#8f6247');
}
// Deep cloth, metal, raised plates, piping and the spell gem.
const heavenUniforms={
  sword:['#173c43','#22716b','#6fa490','#ffe4a1','#59ebd1'],
  thunder:['#203453','#386398','#79a9c4','#d5e4de','#71eeff'],
  flame:['#542239','#a83e2e','#db7438','#ffcc77','#ffe753'],
  ice:['#204058','#388caa','#89d3e1','#ecffff','#bafcff'],
  wood:['#273d37','#447252','#8caa56','#e4c684','#b8f58b'],
  retinue:['#312d4c','#605887','#908abc','#e0c799','#87edcf'],
  foot:['#243342','#456273','#759098','#ecc589','#f2b674'],
  keeper:['#49313b','#805043','#c08351','#f1c078','#e2814b'],
  general:['#452737','#8f3239','#c97342','#f9cb70','#fff5af']
};
const guardInk='#1b2333';
function guardHelm(kind){
  const [cloth,metal,raised,trim,gem]=heavenUniforms[kind],ink=guardInk;
  // Helmet skirts, cheek guards and a sunlit, three-quarter face.
  poly([[-11,-41],[-9,-49],[0,-53],[10,-48],[11,-37],[9,-29],[-11,-29]],ink);
  poly([[-7,-42],[7,-44],[10,-40],[9,-34],[5,-30],[-3,-31],[-6,-35]],'#b46a4b');
  poly([[-4,-41],[8,-42],[9,-36],[6,-32],[2,-31],[-3,-35]],'#efb47d');
  poly([[4,-40],[7,-40],[9,-36],[6,-35]],'#ffdda2');
  for(const x of [0,7]){
    rect(x-2,-39,4,1.5,'#ffedc7');rect(x,-39,1.5,2,ink);
    sevenAt(x,-39,1,x===0?1:-1);
    poly([[-4,-3],[0,-2],[2,0],[-2,-1]],ink);
    ctx.restore();
  }
  rect(2,-34,4,1,'#863f34');
  if(kind==='keeper'||kind==='general'){
    poly([[-5,-37],[0,-34],[4,-35],[9,-34],[5,-33],[3,-28],[-2,-30]],'#432e32');
  }else{
    poly([[-6,-37],[2,-34],[9,-36],[8,-31],[3,-29],[-4,-32]],cloth);
    poly([[-4,-36],[3,-34],[8,-35],[4,-32]],metal);
  }
  if(kind==='keeper'){
    poly([[-14,-42],[-8,-46],[-7,-53],[6,-53],[9,-46],[14,-43],[12,-41]],cloth);
    rect(-8,-47,17,3,metal);rect(-10,-44,21,1,trim);
    rect(-2,-51,5,5,raised);rect(0,-50,2,2,trim);
    return;
  }
  poly([[-12,-42],[-9,-49],[-2,-54],[6,-52],[11,-46],[12,-41],[3,-43],[-6,-41]],ink);
  poly([[-10,-43],[-8,-48],[-2,-52],[6,-50],[10,-44],[4,-45]],metal);
  poly([[-7,-46],[-2,-51],[5,-50],[8,-46],[3,-47]],raised);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    if(kind==='thunder'||kind==='general'){
      // Stacked thunder wings with a cut-out lightning silhouette.
      poly([[5,-46],[21,-57],[17,-49],[20,-50],[14,-43],[17,-43],[9,-38]],ink);
      poly([[7,-45],[19,-54],[14,-47],[17,-48],[10,-41]],trim);
      poly([[9,-43],[14,-45],[12,-42],[15,-42],[9,-39]],raised);
      poly([[10,-46],[18,-52],[13,-46]],gem);
    }else if(kind==='wood'){
      poly([[6,-43],[10,-58],[13,-55],[12,-52],[20,-56],[16,-48],[13,-48],[10,-41]],'#674635');
      poly([[8,-43],[11,-56],[11,-50],[18,-54],[13,-48]],trim);
      poly([[10,-42],[15,-47],[21,-46],[16,-42]],raised);
      poly([[8,-43],[13,-49],[16,-49],[14,-45]],gem);
    }else if(kind==='ice'){
      poly([[6,-44],[9,-57],[11,-51],[18,-55],[14,-43],[9,-40]],metal);
      poly([[8,-45],[9,-54],[11,-48],[17,-53],[12,-45]],trim);
      poly([[9,-43],[16,-52],[14,-45]],gem);
    }else{
      poly([[6,-46],[14,-51],[13,-44],[10,-40]],ink);
      poly([[8,-46],[13,-49],[10,-43]],trim);
    }
    ctx.restore();
  }
  if(kind==='flame'||kind==='general'||kind==='retinue'||kind==='foot'){
    const plume=kind==='retinue'?'#9887d2':'#e35435';
    poly([[-4,-50],[-9,-55],[-16,-53],[-13,-58],[-7,-61],[1,-59],[5,-52]],ink);
    poly([[-2,-51],[-7,-56],[-14,-55],[-7,-60],[1,-58],[3,-52]],plume);
    poly([[-9,-58],[-5,-60],[1,-58],[2,-55]],trim);
    if(kind==='flame')poly([[-6,-47],[-9,-54],[-4,-52],[-2,-61],[3,-53],[7,-56],[6,-48]],'#ffa337');
  }
  if(kind==='sword'){
    poly([[-8,-46],[-5,-53],[1,-60],[8,-53],[10,-46]],ink);
    poly([[-7,-46],[-3,-53],[1,-57],[7,-51],[9,-46]],raised);
    poly([[-2,-50],[1,-57],[4,-50],[1,-46]],trim);
    rect(-7,-47,15,1,trim);
  }
  if(kind==='ice'){
    poly([[-5,-48],[1,-62],[6,-48],[1,-44]],trim);
    poly([[1,-59],[5,-49],[1,-46]],raised);
  }
  poly([[-12,-42],[-1,-47],[11,-45],[13,-41],[4,-43],[-5,-41]],trim);
  poly([[-4,-45],[1,-53],[6,-45],[2,-40]],ink);
  poly([[-3,-45],[1,-51],[5,-45],[2,-41]],trim);
  poly([[-1,-45],[1,-49],[4,-45],[2,-42]],gem);
  poly([[-10,-43],[-5,-41],[-4,-35],[-7,-29],[-11,-33]],metal);
  poly([[-9,-41],[-6,-40],[-6,-36],[-8,-33]],trim);
  rect(-9,-38,2,2,gem);
}
function guardCuirass(kind){
  const [cloth,metal,raised,trim,gem]=heavenUniforms[kind],ink=guardInk;
  poly([[-14,-8],[-11,-29],[-6,-34],[8,-33],[13,-28],[11,-17],[16,-7],[5,-4],[-4,-6]],ink);
  poly([[-12,-9],[-10,-28],[1,-32],[11,-27],[9,-17],[14,-8],[6,-6],[-3,-8]],cloth);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    for(const y of [-17,-13,-9]){
      poly([[2,y],[10,y-2],[13,y+1],[4,y+3]],metal);
      poly([[3,y],[9,y-1],[11,y],[5,y+1]],raised);
      rect(8,y,1,1,trim);
    }
    poly([[0,-27],[10,-31],[11,-24],[1,-19]],metal);
    poly([[1,-26],[10,-30],[9,-27],[2,-23]],raised);
    poly([[0,-27],[10,-32],[9,-30],[1,-24]],trim);
    poly([[6,-29],[13,-34],[20,-29],[17,-24],[11,-22],[8,-25]],ink);
    poly([[8,-29],[13,-33],[19,-29],[15,-25],[11,-24]],raised);
    poly([[8,-28],[13,-30],[18,-29],[14,-24],[10,-25]],metal);
    poly([[9,-29],[13,-33],[19,-29],[13,-31]],trim);
    rect(12,-28,3,2,gem);
    ctx.restore();
  }
  rect(-10,-20,21,3,ink);rect(-9,-20,18,1,trim);
  poly([[-3,-20],[1,-23],[5,-20],[2,-16]],trim);
  rect(0,-21,3,3,metal);
  poly([[-4,-27],[0,-31],[5,-28],[1,-23]],cloth);
  poly([[-2,-27],[0,-30],[3,-28],[1,-25]],gem);
  if(kind==='keeper'){
    poly([[-8,-30],[0,-27],[9,-31],[7,-28],[0,-23]],trim);
    rect(-3,-15,7,9,metal);rect(-3,-8,7,1,trim);
  }
  // Silhouettes and badges remain identifiable even in a dense formation.
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    if(kind==='ice'){
      poly([[7,-29],[17,-36],[16,-31],[21,-30],[14,-23],[10,-24]],cloth);
      poly([[9,-29],[16,-35],[14,-30],[19,-30],[13,-25]],trim);
      poly([[10,-29],[16,-30],[14,-27]],raised);
      poly([[2,-18],[9,-17],[7,-8],[4,-4]],metal);
      poly([[3,-17],[7,-15],[4,-5]],gem);
    }else if(kind==='wood'){
      poly([[7,-28],[16,-33],[22,-28],[14,-26],[16,-22],[10,-24]],cloth);
      poly([[9,-28],[16,-32],[20,-28],[13,-28],[14,-24]],raised);
      poly([[10,-28],[15,-31],[13,-28]],trim);
      poly([[5,-18],[11,-17],[16,-6],[7,-9]],cloth);
      poly([[7,-17],[11,-16],[14,-8],[9,-12]],raised);
      poly([[9,-16],[14,-8],[11,-11]],gem);
    }else if(kind==='thunder'){
      poly([[9,-25],[20,-28],[16,-23],[13,-24],[9,-22]],trim);
      poly([[2,-16],[7,-17],[4,-13],[7,-13],[2,-7],[4,-12],[1,-12]],gem);
    }else if(kind==='flame'||kind==='general'){
      poly([[7,-28],[10,-34],[13,-31],[19,-34],[16,-29],[19,-28],[13,-25]],cloth);
      poly([[8,-29],[11,-32],[13,-29],[17,-32],[14,-28],[17,-28],[13,-26]],trim);
      poly([[2,-6],[3,-15],[6,-11],[8,-16],[11,-9],[8,-6]],raised);
      poly([[4,-7],[5,-11],[7,-9],[8,-13],[9,-8]],trim);
    }else if(kind==='retinue'||kind==='sword'){
      poly([[2,-18],[8,-18],[11,-6],[4,-3]],cloth);
      poly([[4,-17],[7,-17],[9,-7],[5,-5]],metal);
      rect(5,-13,2,5,trim);
      poly([[9,-26],[17,-26],[16,-20],[12,-22]],cloth);
      rect(12,-25,4,1,trim);
    }
    ctx.restore();
  }
  if(kind==='general'){
    poly([[-9,-29],[0,-34],[9,-28],[1,-20]],ink);
    poly([[-7,-28],[0,-32],[7,-28],[1,-22]],trim);
    poly([[-3,-27],[1,-30],[4,-27],[1,-24]],metal);
    rect(0,-28,2,2,gem);
  }
  guardHelm(kind);
}

function guardSword(kind){
  const [,metal,raised,trim,gem]=heavenUniforms[kind];
  const general=kind==='general', w=general?6:kind==='flame'?4:3;
  const length=general?42:kind==='sword'?34:kind==='wood'?26:29;
  const steel=kind==='ice'?'#a3edff':kind==='flame'?'#e7a45b':'#9cbac7';
  poly([[-w,-6],[-w,-length],[0,-length-8],[w,-length],[w,-6]],guardInk);
  poly([[-w+1,-7],[-w+1,-length],[0,-length-6],[w-1,-length],[w-1,-7]],steel);
  poly([[-w+1,-7],[-w+1,-length],[0,-length-6],[0,-7]],'#eef2df');
  poly([[0,-length],[1,-length+1],[1,-9],[0,-7]],raised);
  for(let i=0;i<3;i++)rect(-1,-13-i*3,2,1,metal);
  poly([[-w-4,-10],[-2,-8],[0,-10],[2,-8],[w+4,-10],[w+2,-5],[0,-4],[-w-2,-5]],guardInk);
  poly([[-w-3,-9],[0,-7],[w+3,-9],[w+1,-6],[0,-5],[-w-1,-6]],trim);
  rect(-1,-8,2,3,gem);
}
function drawHeavenOfficer(x,y,kind,face,attacking,bladeScale=1,swordAngle=attacking?-.8:.21,gait){
  const [cloth,metal,raised,trim,gem]=heavenUniforms[kind];
  const ink=guardInk,general=kind==='general',keeper=kind==='keeper';
  const pace=attacking?0:(gait?.walkAmount??0);
  const phase=gait?.walkPhase??0,step=Math.sin(phase)*pace;
  const spell=gait?.frost||gait?.castAt;
  let wind=0,cut=0;
  if(!general&&gait?.strikeAt&&gait.windup>0){
    const u=1-(gait.strikeAt-t)/gait.windup;
    wind=heavenEase(u/.66);cut=heavenEase((u-.66)/.34);
  }else if(!general&&!spell&&gait?.lastBlow!==undefined){
    wind=cut=1-heavenEase((t-gait.lastBlow)/.28);
  }
  if(wind||cut)swordAngle=.21-1.11*wind+2.35*cut;
  sevenAt(x,y,1,face);
  const flutter=Math.sin(t*5+x*.03)*2-step*3;
  const hem=general?-34:-24;
  poly([[-8,-32],[-20,-29],[hem+flutter,-7],[hem+10,-11],[-16,-5],[-7,-20]],cloth);
  poly([[-11,-30],[-18,-27],[hem+flutter+2,-11],[-17,-17]],metal);
  poly([[-10,-29],[-14,-22],[hem+flutter,-20],[hem+2,-23],[hem-4,-26],[-18,-25]],general?'#d8462e':raised);
  for(const d of [-1,1]){
    const toe=d*(6+step*7),foot=-Math.max(0,d*Math.cos(phase))*6*pace;
    poly([[d*6-4,-16],[d*6+4,-16],[toe+3,foot-5],[toe+6,foot],[toe-4,foot]],ink);
    rect(toe-3,foot-9,6,5,metal);rect(toe-2,foot-8,4,1,trim);
    rect(toe-3,foot-2,8,1,raised);
  }
  ctx.translate(0,-Math.abs(step)*1.7);
  ctx.rotate(-wind*.10+cut*.22);
  const aim=spell?1:0;
  const backX=-14-step*4-aim*7, backY=-18-aim*15;
  drawBracedArm(-9,-27,-15,-22,backX,backY,ink,metal,trim);
  rect(backX-2,backY-1,5,4,'#e4a875');
  artLayer('guard-'+kind,()=>guardCuirass(kind),56,68,28,65);
  const handX=general?11+Math.sin(swordAngle)*8:15+3*wind+3*cut;
  const handY=general?-20-(1-Math.cos(swordAngle))*8:-20-21*wind+22*cut-aim*10;
  drawBracedArm(11,-26,13+handX*.28,handY+2,handX,handY,ink,metal,trim);
  if(spell){
    if(kind==='flame')drawHeavenFire(backX,backY,7+Math.sin(t*25),0);
    const pulse=4+Math.sin(t*15);
    glow(backX,backY,pulse*3,gem+'a0');
    sevenDisc(backX,backY,3,gem);
    for(let i=0;i<4;i++)rect(backX+Math.cos(i*1.57+t*4)*8,backY+Math.sin(i*1.57+t*4)*8,2,2,trim);
  }
  ctx.translate(handX,handY);
  ctx.rotate(spell ? .57 : swordAngle+step*.14);
  if(keeper){
    rect(-2,-28,4,36,ink);rect(-1,-28,2,35,'#be8451');
    for(const yy of [-28,-23,-8,5])rect(-2,yy,4,2,trim);
  }else if(bladeScale>0){
    rect(-1.5,-6,3,13,cloth);rect(-2,5,4,2,trim);
    ctx.save();ctx.scale(bladeScale,bladeScale);
    artLayer('blade-'+kind,()=>guardSword(kind),24,56,12,53);
    if(general)rect(-5,-(8+(t*21)%34),5,2,'#fff6ca');
    ctx.restore();
  }
  rect(-3,-3,6,6,ink);rect(-2,-2,5,4,'#eeb181');rect(-1,-2,3,1,'#fff1b5');
  ctx.restore();
}
function guardHealth(guard,x){
  const y=guard.y-72;
  rect(x-15,y,30,3,guardInk);
  rect(x-15,y,30*guard.hp/guard.maxHp,3,heavenUniforms[guard.kind][3]);
  if(guard.strikeAt){
    poly([[x,y-19],[x+8,y-10],[x,y-2],[x-8,y-10]],'#863625');
    rect(x-1,y-15,2,6,'#ffeda0');rect(x-1,y-8,2,2,'#fff0bb');
  }
}

function drawBossAura(x,y,r,color,age){
  if(x+r<0||x-r>W)return;
  glow(x,y,r,color);
  const pulse=heavenEase(age);
  ctx.save();
  for(let i=0;i<9;i++){
    const angle=t*2.1+i*Math.PI*2/9;
    const radius=r*(.55+i%3*.13);
    const px=x+Math.cos(angle)*radius, py=y+Math.sin(angle)*radius*.65;
    ctx.globalAlpha=(.22+.65*pulse)*(1-i%3*.18);
    poly([[px,py-4],[px+2,py],[px,py+5],[px-2,py]],'#fff2cf');
  }
  ctx.restore();
}
function drawBossImpactRing(x,y,at,r,color){
  const age=(t-at)/.48;
  if(age<0||age>=1||x+r<0||x-r>W)return;
  ctx.save();
  ctx.globalAlpha=(1-age)**2;
  for(let i=0;i<3;i++){
    const spread=r*(.2+.8*heavenEase(age))*(1-i*.18);
    ctx.beginPath();
    ctx.ellipse(x,y,spread,spread*.19,0,0,Math.PI*2);
    ctx.lineWidth=3-i*.65;
    ctx.strokeStyle=i===0?'#fff3c4':color;
    ctx.stroke();
  }
  ctx.restore();
}
let bossScoreVoice=null;
function orchestraNote(midi,length,voice,volume,delay=0){
  if(muted||!audio||audio.state!=='running'||!midi)return;
  const now=audio.currentTime+delay;
  const frequency=440*2**((midi-69)/12);
  const output=audio.createGain();
  const filter=audio.createBiquadFilter();
  filter.type='lowpass';
  filter.frequency.setValueAtTime(voice==='brass'?1900:voice==='strings'?2800:3800,now);
  filter.frequency.exponentialRampToValueAtTime(voice==='pluck'?650:1400,now+length);
  output.gain.setValueAtTime(.001,now);
  output.gain.linearRampToValueAtTime(volume,now+(voice==='strings'?.045:voice==='brass'?.026:.007));
  output.gain.exponentialRampToValueAtTime(Math.max(.002,volume*.48),now+length*.65);
  output.gain.exponentialRampToValueAtTime(.001,now+length+.09);
  filter.connect(output).connect(bossScoreVoice.output);
  const harmonics=voice==='pluck'?[1,2,3]:[1,1];
  harmonics.forEach((harmonic,index)=>{
    const oscillator=audio.createOscillator();
    const mix=audio.createGain();
    oscillator.type=voice==='bass'?'triangle':voice==='pluck'?'sine':'sawtooth';
    oscillator.frequency.value=frequency*harmonic;
    oscillator.detune.value=voice==='strings'?(index?6:-6):voice==='brass'?(index?3:-3):0;
    mix.gain.value=voice==='pluck'?[.65,.24,.11][index]:.38;
    oscillator.connect(mix).connect(filter);
    oscillator.start(now);
    oscillator.stop(now+length+.11);
  });
}
function playBossScore(style){
  if(!audio||muted||audio.state!=='running')return;
  const profiles={
    giant:{tempo:116,meter:12,voice:'brass',chords:[[38,45,50],[41,48,53],[36,43,48],[37,44,49]]},
    nezha:{tempo:172,meter:16,voice:'pluck',chords:[[57,60,64],[53,57,60],[55,59,62],[52,56,59]]},
    heaven:{tempo:144,meter:16,voice:'brass',chords:[[45,52,57],[48,55,60],[43,50,55],[44,51,56]]},
    stars:{tempo:104,meter:16,voice:'brass',chords:[[43,46,50],[39,43,46],[41,44,48],[38,42,45]]},
    kings:{tempo:96,meter:16,voice:'brass',chords:[[38,45,50],[34,41,46],[36,43,48],[33,40,45]]},
    lingguan:{tempo:126,meter:16,voice:'pluck',chords:[[38,45,50],[41,48,53],[43,50,55],[36,43,48]]},
    erlang:{tempo:136,meter:16,voice:'strings',chords:[[50,57,62],[46,53,58],[48,55,60],[49,56,61]]}
  };
  const profile=profiles[style];
  const step=60/profile.tempo/4;
  if(!bossScoreVoice){
    const output=audio.createGain();
    output.connect(gameAudioOutput());
    bossScoreVoice={style,at:audio.currentTime,step:0,output};
  }
  const score=bossScoreVoice;
  if(audio.currentTime-score.at>.4)score.at=audio.currentTime;
  while(score.at<audio.currentTime+.075){
    const tick=score.step++, slot=tick%profile.meter, bar=Math.floor(tick/profile.meter)%16;
    const delay=Math.max(0,score.at-audio.currentTime);
    const transpose=style==='erlang'?-2:style==='stars'?3:style==='kings'?-5:0;
    const chord=profile.chords[bar%4];
    const themes={
      giant:[[50,0,50,53,0,55,0,50,58,0,57,55,53,0,0,0],[50,53,55,0,57,0,60,58,57,55,53,50,49,0,0,0]],
      nezha:[[81,84,88,0,86,84,81,79,81,0,84,88,89,88,84,0],[84,0,86,88,91,0,89,86,88,84,81,79,81,0,0,0]],
      heaven:[[69,0,76,74,72,0,71,69,76,0,79,77,76,74,72,0],[72,76,79,0,81,79,76,74,72,0,71,68,69,0,0,0]],
      lingguan:[[62,0,69,0,72,74,0,69,67,0,65,0,62,0,57,60],[74,72,69,0,77,74,72,69,67,65,0,60,62,0,0,0]],
      erlang:[[74,81,0,79,77,76,0,73,74,0,86,84,81,79,77,0],[81,0,79,77,76,73,0,69,74,77,81,84,86,0,0,0]],
      stars:[[62,0,65,0,69,0,73,70,69,0,67,65,66,0,0,0],[62,0,67,70,0,74,73,0,70,69,67,0,66,0,62,0]],
      kings:[[62,0,69,0,65,67,0,70,69,0,65,0,64,62,61,0],[65,69,0,72,74,0,72,69,70,0,67,65,64,61,62,0]]
    };
    const melody=themes[style][Math.floor(bar/2)%2][(slot+(bar%2)*4)%16];
    if(melody)orchestraNote(melody+transpose,step*(slot%4===0?2.8:1.65),bar<8?profile.voice:profile.voice==='brass'?'strings':'brass',.105,delay);
    if(slot%4===0){
      for(const note of chord)orchestraNote(note+transpose,step*3.5,'strings',.034,delay);
      orchestraNote(chord[0]-12+transpose,step*2.7,'bass',.15,delay);
    }
    if(slot%2===0){
      const note=chord[(slot/2)%3]+12+transpose;
      orchestraNote(note,step*1.35,'pluck',.07,delay);
    }
    if((style==='kings'?[0,8]:style==='stars'?[0,6]:[0,6,10]).includes(slot)){
      chirp(132,36,.16,delay,.19,'sine',score.output);
      noiseHit(.05,.045,1900,220,delay,score.output);
    }
    if((style==='kings'?[12]:style==='stars'?[6]:[4,12]).includes(slot)){noiseHit(.11,.14,5200,1100,delay,score.output);chirp(190,115,.07,delay,.055,'triangle',score.output);}
    noiseHit(.025,slot%2?.028:.045,8700,4100,delay,score.output);
    if(bar%4===3&&slot>12)noiseHit(.065,.07,2100+(slot-12)*650,370,delay,score.output);
    score.at+=step;
  }
}
function drawHeavenGuard(guard,c){
  const x=guard.x-c;
  drawGuardSpellWarning(guard,c);
  if(guard.kind==='general'){
    const move=heavenBossMove;
    if(heavenImpact?.kind==='slam')drawBossImpactRing(heavenImpact.x-c,428,heavenImpact.at,145,'#eab476');
    if(move?.kind==='charge'&&move.rushing){
      drawHeavenFire(x,394,36,guard.dir<0?Math.PI:0,true);
      return;
    }
    contactShadow(x,428,60);
    if(move){
      const electric=move.kind==='lightning';
      drawBossAura(x,guard.y-55,85,electric?'#b6def576':'#ffc17b66',(t-move.at)/.7);
      for(let i=0;i<11;i++){
        const turn=t*5+i*Math.PI*2/11;
        const radius=30+(i%3)*10+Math.sin(t*8+i)*6;
        const px=x+Math.cos(turn)*radius, py=guard.y-51+Math.sin(turn)*radius*.62;
        rect(px,py,i%3?3:7,i%3?2:1,electric?'#e4f6ff':'#ffe4a4');
      }
    }
    ctx.save();
    ctx.translate(x,guard.y);
    ctx.scale(1.52,1.52);
    const follow=heavenImpact?.kind==='slam'?Math.max(0,1-(t-heavenImpact.at)/.42):0;
    const isSlam=move?.kind==='slam';
    const age=isSlam?t-move.at:0;
    const toss=isSlam?heavenEase(age/HEAVEN_SLAM_RISE):0;
    const windup=isSlam?heavenEase(age/(HEAVEN_SLAM_RISE+HEAVEN_SLAM_HOLD)):0;
    const dive=isSlam?heavenEase(1-(move.ends-t)/HEAVEN_SLAM_DIVE):0;
    const growth=isSlam?1+2.55*windup:1;
    const wind=move?heavenEase((t-move.at)/.32):0;
    const charge=move?.kind==='charge'?heavenEase((t-move.at)/HEAVEN_CHARGE_WARNING):0;
    const angle=move?.kind==='lightning'?.21-1.04*wind+Math.sin(t*12)*wind*.07:
      isSlam?.21-2.05*toss+1.2*heavenEase((age-HEAVEN_SLAM_RISE)/.42):
      move?.kind==='charge'?.21-.72*charge:.21+1.51*heavenEase(follow)+Math.sin(t*5)*.055;
    ctx.rotate(guard.dir*(charge*.16-toss*.12));
    if(follow)ctx.scale(1+follow*.07,1-follow*.10);
    if(isSlam&&!move.swordReleased&&toss>.25)glow(11,-57,36+windup*27,'#ffe4a966');
    drawHeavenOfficer(0,0,'general',guard.dir,!!move,isSlam&&move.swordReleased?0:growth,angle,guard);
    ctx.restore();
    if(isSlam&&move.swordReleased){
      if(move.dropping)drawFallingHeavenSword(move.target-c,dive);
      else drawTossedHeavenSword(move,c,age);
    }
    return;
  }
  drawHeavenOfficer(x,guard.y,guard.kind,guard.dir,!!(guard.strikeAt||guard.castAt||guard.frost),1,guard.frost?-.58:undefined,guard);
  guardHealth(guard,x);
}
function drawTossedHeavenSword(move,c,age){
  const flight=Math.max(0,Math.min(1,(age-HEAVEN_SLAM_RISE)/HEAVEN_SLAM_HOLD));
  const x=move.from-c+(move.target-move.from)*heavenEase(flight);
  const y=329-300*(1-(1-flight)**3);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(move.dir*(.4+flight*Math.PI*2));
  glow(0,0,78,'#ffe0a77a');
  poly([[-10,42],[10,42],[12,-57],[0,-93],[-12,-57]],'#f5dbad');
  rect(-2,-56,4,94,'#fff8d6');
  rect(-19,40,38,7,'#e7a85d');
  rect(-5,46,10,19,'#7a4b4c');
  ctx.restore();
}
function drawFallingHeavenSword(x,drop){
  const tip=428-318*(1-drop);
  glow(x,tip-55,122,'#ffc47d76');
  poly([[x-29,tip-85],[x-51,tip-227],[x+45,tip-240],[x+28,tip-80],[x,tip]],'#e9a15158');
  poly([[x-17,tip-176],[x+17,tip-176],[x+15,tip-40],[x,tip],[x-15,tip-40]],'#62768a');
  poly([[x-12,tip-171],[x+12,tip-171],[x+10,tip-40],[x,tip-7],[x-10,tip-40]],'#f8deb0');
  rect(x-2,tip-171,4,147,'#fff9dc');
  rect(x-29,tip-183,58,9,'#e7a85d');
  rect(x-5,tip-213,10,31,'#7a4b4c');
  for(let i=0;i<8;i++){
    const streak=(t*760+i*29)%183;
    rect(x+(i%2?1:-1)*(23+i*4),tip-streak-12,2,11+i*2,'#ffe8aa');
  }
}
// Stepped flame silhouettes, drawn as pixel runs at the projectile's scale.
const heavenFireLayers=[
  ['#8b393c',[[0,6,9],[1,3,12],[2,-2,14],[3,1,15],[4,-6,16],[5,-9,17],[6,-4,17],
    [7,-11,17],[8,-7,16],[9,-3,15],[10,1,14],[11,-1,12],[12,5,10]]],
  ['#d9503e',[[1,6,10],[2,3,12],[3,-1,14],[4,0,15],[5,-6,16],[6,-2,16],
    [7,-8,16],[8,-4,15],[9,-1,14],[10,3,13],[11,5,10]]],
  ['#f48946',[[2,7,10],[3,4,12],[4,3,14],[5,-2,15],[6,1,15],[7,-4,15],
    [8,0,14],[9,3,13],[10,5,11]]],
  ['#ffd277',[[3,8,10],[4,6,12],[5,5,14],[6,2,14],[7,4,14],[8,5,13],[9,7,11]]],
  ['#fff3bb',[[4,9,11],[5,8,13],[6,7,13],[7,8,12],[8,9,11]]]
];
function drawHeavenFire(x,y,r,angle=0,large=false){
  glow(x,y,r*2.1,large?'#ff954c73':'#ff9d564a');
  ctx.save();
  ctx.translate(Math.round(x),Math.round(y));
  ctx.rotate(Math.round(angle/(Math.PI/8))*Math.PI/8);
  const unit=r/7;
  ctx.scale(unit,unit);
  const flicker=Math.floor(t*22)%3;
  for(const [color,rows] of heavenFireLayers){
    for(const [row,start,end] of rows){
      const tail=start<2?start-(row+flicker)%3:start;
      rect(tail-10,row-6,end-tail,1,color);
    }
  }
  for(let i=0;i<(large?10:4);i++){
    const trail=(i*7+t*58)%34;
    const yy=Math.round(Math.sin(i*2+t*12)*(3+trail*.13));
    rect(-10-trail,yy,i%3===0?3:2,1,i%2?'#ffb663':'#dc664b');
  }
  if(large){
    rect(4,-3,2,1,'#fffbe1');rect(5,1,2,1,'#fffbe1');
    rect(0,4,3,1,'#ffb65c');
  }
  ctx.restore();
}
function drawHeavenHazards(c){
  const hazard=heavenBossMove;
  if(hazard&&['vines','icicles'].includes(hazard.kind)){
    const age=hazard.released===undefined?0:t-hazard.released;
    for(const offset of [-95,0,95]){
      const x=hazard.target+offset-c;
      if(hazard.released===undefined)rect(x-25,426,50,3,'#a9e6d7');
      if(hazard.kind==='icicles'){
        const index=(offset+95)/95;
        const fromX=hazard.from+offset*.55;
        const fromY=heavenGuards.at(-1).y-124;
        const progress=hazard.released===undefined?0:Math.min(1,age/.58);
        const toX=hazard.iceTargets?.[index]??hazard.target+offset*.35;
        const worldX=fromX+(toX-fromX)*progress;
        const y=fromY+(428-fromY)*progress;
        if(progress>=1)continue;
        ctx.save();
        ctx.translate(worldX-c,y);
        ctx.rotate(-Math.atan2(toX-fromX,428-fromY));
        const growth=hazard.released===undefined?heavenEase((t-hazard.at)/.7):1;
        ctx.scale(growth,growth);
        glow(0,-20,37,'#a3eaff66');
        poly([[-17,-53],[-10,-71],[10,-64],[18,-42],[0,25]],'#397b9b');
        poly([[-11,-54],[0,-64],[10,-43],[0,20]],'#bdefff');
        poly([[0,-64],[10,-43],[0,20]],'#78bedb');
        rect(-2,-50,2,45,'#efffff');
        if(hazard.released!==undefined){
          ctx.globalAlpha=.38;
          poly([[-10,-58],[0,-112],[12,-55]],'#bdefff');
        }
        ctx.restore();
        if(hazard.released===undefined)rect(toX-c-17,426,34,3,'#d3f5ff');
      }else if(hazard.released!==undefined){
        const growth=heavenEase(age/.65);
        const height=126*growth;
        const width=29*growth;
        poly([[x-width,430],[x-width*.78,430-height*.55],[x-9,430-height*.84],
          [x+5,430-height],[x+14,430-height*.68],[x+width,430]],'#385b39');
        poly([[x-width*.62,429],[x-width*.35,430-height*.55],[x+5,430-height],
          [x+8,430-height*.54],[x+width*.65,429]],'#78995a');
        poly([[x+5,430-height],[x+2,430-height*.55],[x-7,426],[x+6,426]],'#b0bd7b');
        for(let thorn=0;thorn<3;thorn++){
          const y=427-height*(.2+thorn*.19);
          poly([[x-16,y],[x-34*growth,y-15],[x-13,y-9]],'#557644');
        }
        drawBossImpactRing(x,428,hazard.released,59,'#c5a775');
      }
    }
  }

  const move=heavenBossMove;
  const alpha=.15+.12*Math.sin(t*11);
  if(heavenImpact){
    const age=t-heavenImpact.at;
    if(age<.64){
      const x=heavenImpact.x-c;
      if(heavenImpact.kind==='slam'){
        const reach=32+age*233;
        glow(x,419,reach,`#ffd78b${Math.round(120*(1-age/.64)).toString(16).padStart(2,'0')}`);
        ctx.save();
        ctx.globalAlpha=1-age/.64;
        poly([[x-reach,428],[x-reach*.65,421],[x-24,423],[x-7,405],
          [x+11,423],[x+reach*.6,417],[x+reach,428],[x+18,433],[x-20,431]],'#ffc780');
        for(let i=0;i<9;i++){
          const side=i%2?1:-1;
          const dx=side*(12+i*5+age*(62+i*8));
          const dy=Math.max(0,(70+i*12)*age-140*age*age);
          rect(x+dx,424-dy,5+i%3,3+i%2,'#b07e61');
        }
        ctx.restore();
      }else if(age<.19){
        rect(0,0,W,H,`rgba(201,229,255,${.22*(1-age/.19)})`);
      }
    }
  }
  if(move?.kind==='lightning'){
    for(const x of move.columns){
      rect(x-c-24,138,48,290,`rgba(147,209,242,${alpha})`);
      rect(x-c-24,425,48,4,'#bbebfa');
      rect(x-c-1,138,2,273,'#def4ee72');
    }
  }
  if(move?.kind==='charge'&&!move.rushing){
    const end=Math.max(HEAVEN_ARENA_LEFT+24,Math.min(HEAVEN_ARENA_RIGHT-24,move.from+move.dir*580*.74));
    const x=Math.min(move.from,end)-c;
    rect(x,418,Math.abs(move.from-end),8,`rgba(255,139,69,${alpha+.17})`);
  }
  if(move?.kind==='slam'){
    rect(move.target-c-79,409,158,19,`rgba(251,113,75,${alpha+.15})`);
    rect(move.target-c-79,425,158,4,'#ffc072');
  }
  drawHeavenGuardSpells(c);
}
function drawHeavenGuardSpells(c){
  for(const shot of heavenFireballs)drawHeavenFire(shot.x-c,shot.y,10,Math.atan2(shot.vy,shot.vx));
  for(const bolt of heavenBolts){
    if(t-bolt.at>=.32)continue;
    const x=bolt.x-c;
    const floor=bolt.floor??428;
    const zig=[[x-12,0],[x+5,floor*.26],[x-9,floor*.41],[x+17,floor*.56],[x-4,floor*.75],[x+2,floor-2]];
    poly([...zig,...zig.slice().reverse().map(([a,b])=>[a+6,b])],'#b9e8fd');
    poly([...zig,...zig.slice().reverse().map(([a,b])=>[a+2,b])],'#ffffe5');
    const age=t-bolt.at;
    for(const [height,side] of zig.slice(1,-1).map((point,i)=>[point[1],i%2?1:-1])){
      const reach=43+(height%5)*5+Math.sin(t*30+height)*9;
      poly([[x,height],[x+side*reach*.52,height+15],[x+side*reach,height+11],
        [x+side*reach*.54,height+19],[x,height+4]],'#c1e7ff');
    }
    glow(x,floor-12,68,'#a1dfff65');
    rect(x-(12+age*90),floor-4,24+age*180,2,'#e5f8ffc0');
  }
}
function drawFourthCave(c){
  rect(0,0,W,H,lightGradient(0,0,0,H,[[0,'#203a34'],[.73,'#52715b'],[1,'#2f493c']]));
  for(let i=0;i<14;i++){
    const x=i*77-c;
    poly([[x-23,0],[x+55,0],[x+42,103+i%3*18],[x+23,151+i%3*13]],'#20352f');
    rect(x+19,43,6,54+i%3*15,'#456051');
  }
  glow(628-c,304,162,'#f4dd9555');
  for(let i=0;i<4;i++){
    const x=72+i*241-c;
    poly([[x-55,432],[x-48,296],[x-20,249],[x+39,249],[x+63,298],[x+71,432]],'#30483d');
    poly([[x-46,432],[x-38,302],[x-12,261],[x+31,261],[x+52,302],[x+59,432]],'#385548');
    rect(x-46,306,12,94,'#506953');
    lightShaft(x+27,252,180,48,'#dbe6b428');
  }
  drawSurfaceFloor(fourthRoutes.cave[0],c,'stone');
  drawThirdThrone(755-c,432,'#59695c','#99a283');
  for(const [i,troop] of [1,2,4,1].entries())drawTroopMember(467+i*44-c,432,i%2?-1:1,false,.8,troop);
  const elder=655-c;
  drawTroopMember(elder,432,-1,false,1,3);
  rect(elder-12,413,3,19,'#592d27');rect(elder-11,414,1,18,'#d89144');
  rect(elder-13,411,6,4,'#b6632a');rect(elder-12,411,3,1,'#ffdf84');
  if(skyShot==='alliance'){
    const robes=['#815b57','#615573','#607c74','#8c714d','#527177','#836353'];
    for(let i=0;i<robes.length;i++){
      const x=248+i*61-c,y=432;
      poly([[x-17,y],[x-15,y-27],[x-8,y-33],[x+8,y-33],[x+16,y-23],[x+17,y]],'#2d3534');
      rect(x-12,y-26,24,24,robes[i]);rect(x-11,y-11,22,3,'#ad8c5f');
      rect(x-9,y-44,18,16,i%2?'#a97b64':'#82695c');
      poly([[x-9,y-42],[x-15,y-48],[x-16,y-55],[x-11,y-51],[x-5,y-44]],'#d1bc94');
      poly([[x+5,y-44],[x+12,y-51],[x+16,y-55],[x+15,y-48],[x+9,y-42]],'#e1c79a');
      rect(x-5,y-38,3,2,'#f4cf88');rect(x+3,y-38,3,2,'#f4cf88');
    }
  }
  if(skyShot==='edict')drawTaibai(333-c,432);
  if(mode==='play'&&nearFourth(655,77))drawBodhiLabel('[ E ] 和老猴交谈',elder,364);
  if(chapter===5||fourthComplete||fourthFlagSequence){
    rect(748-c,238,4,190,'#c6a172');
    rect(752-c,242,88,43,'#a34d45');
    drawBodhiLabel('齐天大圣',796-c,268);
  }
}

function heavenPlayerHit(damage){
  if(t<immuneUntil||health<=0)return false;
  hurtPlayer(damage,true);
  immuneUntil=t+.7;
  noiseHit(.19,.24,860,115);
  return true;
}
function strikeHeavenLightning(columns,floor=428){
  for(const x of columns){
    heavenBolts.push({x,at:t,floor});
    scatter(x,floor-4,18,['#fff5cf','#a2ddfb','#7096d2'],100);
  }
  const thunder=columns.length>1;
  noiseHit(.10,thunder?.50:.34,10500,2300);
  noiseHit(.46,thunder?.35:.24,2700,90,.026);
  noiseHit(thunder?.74:.38,thunder?.32:.19,620,45,.09);
  chirp(155,42,.38,.023,thunder?.24:.14);
  if(thunder)noiseHit(.34,.14,2200,75,.16);
}
function updateHeavenFireballs(dt,guards=heavenGuards){
  const px=player.x+12, py=player.y+player.h/2;
  for(const guard of guards){
    if(guard.kind!=='flame'||guard.hp<=0||enemyBound(guard))continue;
    if(guard.castAt){
      if(t<guard.castAt)continue;
      guard.castAt=0;
      guard.spellReadyAt=t+1.85;
      if(transformedForm?.id==='fly')continue;
      const dx=px-guard.x,dy=py-(guard.y-29),distance=Math.hypot(dx,dy)||1;
      heavenFireballs.push({x:guard.x,y:guard.y-29,vx:dx/distance*290,vy:dy/distance*290,until:t+2.2});
      noiseHit(.26,.16,3700,550);
      chirp(620,145,.28,.016,.095,'triangle');
    }else if(guard.ground&&!guard.strikeAt&&t>=guard.spellReadyAt&&transformedForm?.id!=='fly'
        &&Math.abs(px-guard.x)>82&&Math.abs(px-guard.x)<=310&&Math.abs(py-guard.y+29)<160){
      guard.castAt=t+.48;
      guard.dir=Math.sign(px-guard.x);
    }
  }
  heavenFireballs=heavenFireballs.filter(shot=>{
    shot.x+=shot.vx*dt;
    shot.y+=shot.vy*dt;
    if(Math.abs(shot.x-px)<=17&&Math.abs(shot.y-py)<=22){
      heavenPlayerHit(20);
      scatter(shot.x,shot.y,14,['#ffbb67','#f18051'],76);
      return false;
    }
    return t<shot.until;
  });
  heavenBolts=heavenBolts.filter(bolt=>t-bolt.at<.32);
}
let heavenSkillBag=[];
function chooseHeavenSkill(){
  if(!heavenSkillBag.length){
    heavenSkillBag=['charge','lightning','slam','vines','icicles'];
    for(let i=heavenSkillBag.length-1;i>0;i--){
      const other=Math.floor(Math.random()*(i+1));
      [heavenSkillBag[i],heavenSkillBag[other]]=[heavenSkillBag[other],heavenSkillBag[i]];
    }
  }
  return heavenSkillBag.pop();
}
function updateHeavenBoss(dt){
  const boss=heavenGuards.at(-1);
  const px=player.x+12;
  if(boss.hp>0&&px>=HEAVEN_ARENA_LEFT-48&&!heavenBossEngaged){
    heavenBossEngaged=true;
    chirp(147,98,.45,0,.13,'triangle');
    noiseHit(.38,.16,550,110);
  }
  const active=boss.hp>0&&heavenBossEngaged;
  $('heavenBossHud').hidden=!active;
  const warning=$('heavenWarning');
  if(!active){
    warning.hidden=true;
    if(heavenBossMove)boss.y=428;
    heavenBossMove=null;
    return;
  }
  $('heavenBossName').textContent='南天门 · 天将';
  $('heavenBossMeter').max=boss.maxHp;
  $('heavenBossMeter').value=boss.hp;
  $('heavenBossValue').textContent=healthText(boss.hp)+' / '+healthText(boss.maxHp);
  if(enemyBound(boss))return;
  if(!heavenBossMove){
    const gap=px-boss.x;
    boss.dir=Math.sign(gap)||boss.dir;
    const before=boss.x;
    if(Math.abs(gap)>85)boss.x=Math.max(HEAVEN_ARENA_LEFT+26,Math.min(HEAVEN_ARENA_RIGHT-25,boss.x+boss.dir*72*dt));
    const travel=Math.abs(boss.x-before);
    boss.walkPhase=(boss.walkPhase??0)+travel*.21;
    const walking=travel>0?1:0;
    boss.walkAmount=(boss.walkAmount??0)+(walking-(boss.walkAmount??0))*Math.min(1,dt*14);
    if(t<heavenBossReady||transformedForm?.id==='fly'){warning.hidden=true;return;}
    const kind=chooseHeavenSkill();
    const target=Math.max(HEAVEN_ARENA_LEFT+22,Math.min(HEAVEN_ARENA_RIGHT-24,px));
    const move={kind,at:t,ends:t+(['vines','icicles'].includes(kind)?2:kind==='charge'?HEAVEN_CHARGE_WARNING:kind==='slam'?HEAVEN_SLAM_TOTAL:HEAVEN_LIGHTNING_WARNING),target,from:boss.x,dir:boss.dir};
    if(kind==='lightning'){
      const middle=Math.max(HEAVEN_ARENA_LEFT+148,Math.min(HEAVEN_ARENA_RIGHT-148,target));
      move.columns=[-2,-1,0,1,2].map(offset=>middle+offset*68);
    }
    heavenBossMove=move;
    playHeavenSkillCue(kind);
    scatter(boss.x,boss.y-38,24,kind==='lightning'?['#d7f1ff','#88b0e5']:['#fff0ac','#fa9956'],105);
  }
  const move=heavenBossMove;
  if(move.kind==='charge'&&move.rushing){
    warning.hidden=true;
    boss.x=Math.max(HEAVEN_ARENA_LEFT+24,Math.min(HEAVEN_ARENA_RIGHT-24,boss.x+move.dir*580*dt));
    if(t>=(move.sparkAt??0)){
      move.sparkAt=t+.05;
      scatter(boss.x-move.dir*24,394,5,['#ffc46d','#f68146','#ffedbc'],104);
    }
    if(!move.hit&&Math.abs(boss.x-px)<49&&Math.abs(player.y+17-394)<47){
      move.hit=true;
      heavenPlayerHit(35);
    }
    if(t>=move.ends)finishHeavenBossMove();
    return;
  }
  if(move.kind==='vines'||move.kind==='icicles'){
    showErlangWarning('⚠ '+(move.kind==='vines'?'藤蔓生长':'冰锥降临')+' · '+Math.max(0,move.ends-t).toFixed(1)+' 秒');
    if(move.kind==='icicles'&&t<move.ends){
      move.target=Math.max(HEAVEN_ARENA_LEFT+50,Math.min(HEAVEN_ARENA_RIGHT-50,px));
      if(t>=(move.chimeAt??0)){
        move.chimeAt=t+.32;
        chirp(1120,1460,.16,0,.07,'triangle');
        scatter(boss.x,boss.y-128,6,['#e6fbff','#94d3ee'],38);
      }
    }
    if(t<move.ends)return;
    const points=[move.target-95,move.target,move.target+95];
    if(!move.released){
      move.released=t;
      move.hits=new Set();
      move.iceTargets=points.map((x,index)=>move.target+(index-1)*34);
      for(const x of points){
        scatter(x,426,move.kind==='vines'?31:4,move.kind==='vines'?['#b19772','#6c7753','#d8c390']:['#c7eeff'],130);
      }
      if(move.kind==='vines'){shakeOnImpact(move.target,5,.24);noiseHit(.36,.26,540,70);}
      else{chirp(1590,480,.35,0,.13,'triangle');noiseHit(.19,.19,6700,950);}
      noiseHit(.45,.23,move.kind==='vines'?800:4200,150);
    }
    const age=t-move.released;
    points.forEach((point,index)=>{
      if(move.hits.has(index))return;
      let x=point, y=428-126*heavenEase(age/.65);
      if(move.kind==='icicles'){
        const progress=Math.min(1,age/.58), previous=Math.max(0,Math.min(1,(age-dt)/.58));
        const fromX=move.from+(index-1)*52.25, fromY=boss.y-124;
        x=fromX+(move.iceTargets[index]-fromX)*progress;
        y=fromY+(428-fromY)*progress;
        const previousY=fromY+(428-fromY)*previous;
        if(progress>=1){
          move.hits.add(index);
          scatter(x,424,28,['#e7fbff','#82bfdf','#c2eaff'],155);
          noiseHit(.16,.16,6200,1150);
        }
        if(Math.abs(px-x)>26||player.y+player.h<previousY||player.y>y+26)return;
      }else if(Math.abs(px-x)>29||player.y+player.h<y||player.y>430)return;
      move.hits.add(index);
      if(heavenPlayerHit(move.kind==='vines'?30:20)&&move.kind==='icicles'){
        frostFrozenUntil=t+1;frostSlowUntil=t+4;player.vx=0;
      }
    });
    if(age>1.15)finishHeavenBossMove();
    return;
  }
  const left=move.ends-t;
  const message=move.kind==='charge'?'⚠ 天将化火 · '+Math.max(1,Math.ceil(left-1e-6))+' 秒后冲撞':
    move.kind==='lightning'?'⚠ 五道天雷 · '+(Math.max(1,Math.ceil((left-1e-6)*10))/10).toFixed(1)+' 秒后落下':
    (move.swordReleased?'⚠ 巨剑从天落下 · ':'⚠ 天将抛剑 · ')+Math.max(1,Math.ceil(left))+' 秒后砸落';
  if(warning.textContent!==message)warning.textContent=message;
  warning.hidden=false;
  if(move.kind==='slam'){
    const age=t-move.at;
    if(!move.swordReleased&&age>=HEAVEN_SLAM_RISE){
      move.swordReleased=true;
      chirp(120,490,.43,0,.17,'triangle');
      noiseHit(.28,.19,2350,620);
      scatter(boss.x,boss.y-75,25,['#fff1c0','#f9bf78'],105);
    }
    const plunge=Math.max(0,Math.min(1,1-left/HEAVEN_SLAM_DIVE));
    if(plunge>0&&!move.dropping){
      move.dropping=true;
      noiseHit(.36,.35,4400,280);
      chirp(265,78,.33,0,.14,'triangle');
    }
  }
  if(move.kind!=='charge'&&left>0&&t>=(move.pulseAt??move.at+.55)){
    move.pulseAt=t+.52;
    chirp(move.kind==='lightning'?570:135,move.kind==='lightning'?940:90,.18,0,.075,'triangle');
    scatter(boss.x,boss.y-75,9,move.kind==='lightning'?['#d0f3ff','#9aadea']:['#ffd895','#ef884b'],82);
  }
  if(left>0)return;
  if(move.kind==='charge'){
    boss.dir=move.dir;
    move.rushing=true;
    move.ends=t+.74;
    warning.hidden=true;
    noiseHit(.38,.35,2200,180);
    chirp(160,65,.52,0,.19,'sawtooth');
    scatter(boss.x,394,44,['#ffe9a4','#ffad55','#dc5642'],155);
  }else if(move.kind==='lightning'){
    strikeHeavenLightning(move.columns);
    heavenImpact={kind:'lightning',x:move.columns[2],at:t};
    if(move.columns.some(x=>Math.abs(x-px)<27))heavenPlayerHit(45);
    finishHeavenBossMove();
  }else{
    const damage=35;
    if(Math.abs(move.target-px)<79&&player.y+player.h>375)heavenPlayerHit(damage);
    heavenImpact={kind:'slam',x:move.target,at:t,dir:boss.dir};
    strikeHeavenLightning([move.target]);
    effectRings.push({x:move.target,y:423,age:0,reach:116,color:'#f6aa6b'});
    emitGroundWaves(move.target,428);
    shakeOnImpact(move.target,9,.28);
    damageClonesNear(move.target,79,375,damage);
    scatter(move.target,422,86,['#ffdc96','#e88860','#f8f2c5'],205);
    playBossGroundImpact('heaven');
    finishHeavenBossMove();
  }
}
function finishHeavenBossMove(){
  heavenBossMove=null;
  heavenBossReady=t+1.25;
  $('heavenWarning').hidden=true;
}

function playBossGroundImpact(kind){
  const stomp=kind==='giant-stomp';
  const heaven=kind==='heaven';
  noiseHit(.083,stomp?.28:.46,stomp?1600:7300,540);
  noiseHit(.46,.39,heaven?1850:stomp?630:1340,58,.018);
  noiseHit(.35,.17,2200,420,.08);
  chirp(stomp?83:heaven?117:103,30,.46,0,.23);
  if(!stomp)chirp(heaven?460:268,91,.23,.015,.105,'triangle');
  for(let i=0;i<3;i++)noiseHit(.065+i*.035,.105-i*.018,2800-i*620,195,.036+i*.053);
  chirp(stomp?51:68,29,.42,.026,.12,'sine');
}
function playHeavenSkillCue(kind){
  if(kind==='lightning'){
    noiseHit(.31,.24,6500,650);
    chirp(360,1140,.42,0,.15,'triangle');
    chirp(550,1240,.32,.06,.07,'sine');
  }else if(kind==='slam'){
    chirp(135,52,.4,0,.23,'triangle');
    chirp(308,125,.28,.06,.095,'sawtooth');
    noiseHit(.33,.21,1750,105);
  }else{
    noiseHit(.35,.29,1450,6800);
    chirp(88,288,.43,0,.16,'triangle');
    chirp(240,510,.3,.06,.075,'sawtooth');
  }
}

const heavenRewards=[
  {id:'doubleJump',x:1570,name:'二段跳',detail:'起跳后，在空中再按一次跳跃键',color:'#aee6d0'},
  {id:'critical',x:1770,name:'暴击',detail:'每次攻击有 10% 概率造成双倍伤害',color:'#ffd29a'}
];
const HEAVEN_DEFEAT_DURATION=1.15;
let heavenBossDefeat=null;
function startHeavenBossDefeat(boss){
  heavenBossDefeat={x:boss.x,y:boss.y,face:boss.dir,at:t};
  heavenBossMove=null;
  heavenBossEngaged=false;
  $('heavenBossHud').hidden=true;
  $('heavenWarning').hidden=true;
  scatter(boss.x,boss.y-40,95,['#ffecb4','#f3a460','#a87874'],185);
  noiseHit(.65,.35,2200,70);
  chirp(310,53,.61,0,.17,'triangle');
  saveChapterFour();
}
function heavenRewardsReady(){
  return heavenGuards.at(-1)?.hp===0&&(!heavenBossDefeat||t-heavenBossDefeat.at>=HEAVEN_DEFEAT_DURATION);
}
function collectHeavenRewards(){
  if(!heavenRewardsReady())return;
  for(const reward of heavenRewards){
    if(progress.skills?.[reward.id]||Math.abs(player.x+12-reward.x)>31||Math.abs(player.y+17-396)>29)continue;
    progress.skills??={};
    progress.skills[reward.id]=true;
    saveChapterFour();
    toast('习得'+reward.name+' · '+reward.detail);
    scatter(reward.x,396,40,[reward.color,'#fff2c2'],90);
    chirp(420,830,.25,0,.11,'triangle');
  }
}
function drawHeavenRewards(c){
  if(heavenBossDefeat){
    const age=(t-heavenBossDefeat.at)/HEAVEN_DEFEAT_DURATION;
    if(age<1){
      const x=heavenBossDefeat.x-c,y=heavenBossDefeat.y;
      glow(x,y-50,80+age*60,'#ffc08064');
      ctx.save();
      ctx.globalAlpha=1-age;
      ctx.translate(x,y+Math.sin(age*Math.PI)*5);
      ctx.rotate(-heavenBossDefeat.face*heavenEase(age)*1.18);
      ctx.scale(1.52,1.52);
      drawHeavenOfficer(0,0,'general',heavenBossDefeat.face,false);
      ctx.restore();
    }
  }
  if(!heavenRewardsReady())return;
  for(const reward of heavenRewards){
    if(progress.skills?.[reward.id])continue;
    const x=reward.x-c,y=393+Math.sin(t*4)*3;
    glow(x,y,43,reward.color+'62');
    rect(x-15,y-15,30,30,'#233b42');
    rect(x-15,y-15,30,2,reward.color);
    if(reward.id==='critical'){
      rect(x-7,y-8,14,11,'#ffe6c7');
      rect(x-5,y-10,10,16,'#ffe6c7');
      rect(x-5,y-4,4,4,'#443842');rect(x+1,y-4,4,4,'#443842');
      rect(x-1,y+1,2,2,'#443842');
      for(const offset of [-4,0,4])rect(x+offset,y+6,1,3,'#e4c4a6');
    }else{
      for(const dy of [-5,3])poly([[x-8,y+dy+3],[x,y+dy-4],[x+8,y+dy+3],
        [x+4,y+dy+3],[x,y+dy],[x-4,y+dy+3]],reward.color);
    }
    drawBodhiLabel(reward.name,x,y-30);
    ctx.save();
    ctx.textAlign='center';ctx.font='11px sans-serif';ctx.fillStyle='#fff1cd';
    ctx.fillText(reward.detail,x,y+30);
    ctx.restore();
  }
}

const GIANT_HP=290;
const giantGuardTypes=heavenPosts.slice(1,3);
let fourthFlagSequence=false, giantBoss, giantGuards=[];
function resetGiantBoss(){
  giantGuards=[];
  giantBoss={id:'giant',x:720,y:432,dir:-1,hp:GIANT_HP,maxHp:GIANT_HP,
    next:t+2.1,turn:0,phase:0,step:0,attack:null,impact:null,defeatedAt:null};
}
function summonGiantGuards(){
  const center=Math.max(278,Math.min(1152,giantBoss.x));
  giantGuards=Array.from({length:10},(_,i)=>{
    const post=rollGuardVariant(giantGuardTypes[Math.floor(Math.random()*giantGuardTypes.length)]);
    const x=center+(i-4.5)*56,y=432;
    scatter(x,y-12,20,['#ffe6a8','#c9e9ff','#b9ab91'],102);
    return {...post,id:'giant-guard-'+i,x,y,min:x-28,max:x+28,hp:post.maxHp,
      dir:Math.sign(player.x+12-x)||1,aggro:true,ground:true,vy:0,landing:null,
      strikeAt:0,readyAt:t+.75+i*.08,castAt:0,spellReadyAt:t+1+i*.12};
  });
  chirp(130,260,.46,0,.17,'triangle');
}
function startFourthFlagSequence(){
  fourthFlagSequence=true;
  skyDialogue([
    ['flag','花果山 · 立旗','猴群把齐天大圣旗高高竖起，旗面迎着山风猎猎作响。'],
    ['command','天兵 · 回报','陛下，孙悟空打出南天门，逃回花果山，还自号齐天大圣！'],
    ['command','玉帝','好大的胆子！托塔李天王，着你领天兵下界，拿孙悟空来见朕！'],
    ['command','托塔李天王','臣领旨。巨灵神，你为先锋，先到花果山叫阵！'],
    ['challenge','巨灵神 · 花果山外','孙悟空，出来！吾乃天庭先锋巨灵神，奉命前来拿你！'],
    ['challenge','孙悟空','俺老孙在此！要收这面旗，先问过我的金箍棒！'],
    ['challenge',{q:'托塔李天王派谁做先锋，到花果山叫阵？',a:['哪吒','巨灵神','太白金星'],right:1,why:'托塔李天王派巨灵神先到花果山，哪吒随后才出战。'}]
  ],()=>{
    fourthFlagSequence=false;
    switchFourthScene('giant');
  });
}
function updateGiantBoss(dt,route){
  const boss=giantBoss;
  const warning=$('heavenWarning');
  const px=player.x+12;
  $('heavenBossName').textContent='小BOSS · 巨灵神';
  $('heavenBossHud').classList.add?.('elite-health');
  $('heavenBossMeter').max=boss.maxHp;
  $('heavenBossMeter').value=boss.hp;
  $('heavenBossValue').textContent=healthText(boss.hp)+' / '+healthText(boss.maxHp);
  $('heavenBossHud').hidden=false;
  if(boss.hp<=0){
    warning.hidden=true;
    if(boss.defeatedAt===null){
      boss.defeatedAt=t;
      boss.attack=null;
      giantGuards=[];
      heavenFireballs=[];
      heavenBolts=[];
      scatter(boss.x,422,95,['#f1cf9c','#c28c68','#d9c8a5'],185);
      noiseHit(.5,.37,1200,70);
    }
    if(t-boss.defeatedAt>=1.15){
      chapterTwoDialogue([
        ['巨灵神','好一根金箍棒！今日且退兵，回去禀报李天王！'],
        ['猴群','大王击退了巨灵神！齐天大圣旗还立着呢！']
      ],startNezhaArrival);
    }
    return;
  }
  if(enemyBound(boss))return;
  if(!boss.attack){
    const gap=px-boss.x;
    boss.dir=Math.sign(gap)||boss.dir;
    const moved=Math.abs(gap)>86?Math.min(Math.abs(gap)-86,138*dt):0;
    boss.x=Math.max(124,Math.min(1316,boss.x+boss.dir*moved));
    boss.phase+=moved*.043;
    boss.step+=(Number(moved>0)-boss.step)*Math.min(1,dt*10);
    warning.hidden=true;
    if(t>=boss.next&&Math.abs(px-boss.x)<=205&&transformedForm?.id!=='fly'){
      let kind=['stomp','throw','chop','summon'][boss.turn++%4];
      if(kind==='summon'&&giantGuards.some(guard=>guard.hp>0))kind='stomp';
      const reach=kind==='throw'?176:kind==='chop'?140:112;
      const offset=Math.max(-reach,Math.min(reach,px-boss.x));
      boss.attack={kind,x:Math.max(30,Math.min(1410,boss.x+offset)),at:t,
        ends:t+(kind==='summon'?1.4:1),side:Math.sign(offset)||boss.dir};
      chirp(kind!=='stomp'?168:77,kind!=='stomp'?440:46,.36,0,.19,'triangle');
      noiseHit(.29,.16,kind!=='stomp'?2900:530,100);
    }
  }
  const attack=boss.attack;
  if(!attack)return;
  const left=attack.ends-t;
  if(left>0){
    const seconds=(Math.ceil((left-1e-6)*10)/10).toFixed(1);
    const text=({throw:'⚠ 向下掷斧',chop:'⚠ 握斧下劈',stomp:'⚠ 巨灵神踩踏',summon:'⚠ 巨灵神召唤十名天兵'}[attack.kind])+' · '+seconds+' 秒';
    if(warning.textContent!==text)warning.textContent=text;
    warning.hidden=false;
    return;
  }
  if(attack.kind==='summon'){
    summonGiantGuards();
    boss.attack=null;
    boss.next=t+1.6;
    warning.hidden=true;
    return;
  }
  const axe=attack.kind!=='stomp';
  const radius=attack.kind==='throw'?94:axe?79:65;
  const damage=attack.kind==='throw'?30:axe?40:20;
  boss.impact={...attack,at:t,radius};
  boss.attack=null;
  boss.next=t+(axe?1.45:1.1);
  warning.hidden=true;
  if(Math.abs(px-attack.x)<radius&&player.y+player.h>(axe?355:393))heavenPlayerHit(damage);
  if(attack.kind==='throw')emitGroundWaves(attack.x,432);
  shakeOnImpact(attack.x,axe?11:8,axe ? .32 : .25);
  damageClonesNear(attack.x,radius,axe?355:393,damage);
  scatter(attack.x,425,axe?91:67,['#ffe7a6','#d89a67','#8f7a59'],200);
  playBossGroundImpact(axe?'giant-axe':'giant-stomp');
  if(health<=0){
    boss.attack=null;
    boss.next=t+3;
    loseLife(route);
  }
}
function drawLiJing(x,y){
  sevenAt(x,y,1,-1);
  drawHeavenOfficer(0,0,'general',1,false,0);
  rect(-10,-46,20,2,'#fcce78');rect(-1,-49,5,5,'#ffc453');
  poly([[-5,-35],[1,-34],[8,-35],[6,-27],[3,-23],[0,-29]],'#382a38');
  rect(2,-33,2,5,'#65505a');
  poly([[10,-22],[12,-16],[24,-22],[21,-28]],'#62333a');
  poly([[12,-22],[13,-19],[22,-23],[20,-26]],'#e29854');
  rect(20,-27,10,3,'#edb58b');rect(16,-29,20,3,'#ac6936');rect(16,-30,20,2,'#ffdc82');
  glow(26,-46,27,'#ffdc7642');
  for(let i=0;i<5;i++){
    const y=-30-i*6,w=10-i;
    rect(28-w,y-6,2*w-4,6,'#af6037');
    rect(25,y-4,3,4,'#ffe399');
    poly([[26-w,y-7],[26-w+4,y-6],[26,y-10],[26+w-4,y-6],[26+w,y-7],[24+w,y-4],[28-w,y-4]],'#eaa548');
    rect(28-w,y-6,2*w-4,1,'#fff3af');
  }
  rect(25,-69,2,7,'#ffd275');sevenDisc(26,-69,2,'#ffe798');
  ctx.restore();
}
function drawGiantArena(c){
  drawBackground();
  for(let i=0;i<6;i++){
    const x=i*280+45-c;
    if(x>-120&&x<W+120)tree(x,432,1.1+i%3*.11);
  }
  drawSurfaceFloor(fourthRoutes.giant[0],c,'field');
  const flag=162-c;
  rect(flag,212,6,220,'#9a704d');rect(flag+2,215,2,213,'#dfb177');
  poly([[flag+5,220],[flag+112,219],[flag+96,245],[flag+109,269],[flag+5,269]],'#a84b46');
  drawBodhiLabel('齐天大圣',flag+51,250);
  drawGroundWaves(c);
  if(fourthScene==='nezha'){drawNezhaBoss(c);return;}
  const boss=giantBoss;
  if(boss.attack&&boss.attack.kind!=='summon'){
    const radius=boss.attack.kind==='throw'?94:boss.attack.kind==='chop'?79:65;
    const x=boss.attack.x-c;
    const alpha=.22+.1*Math.sin(t*18);
    rect(x-radius,408,radius*2,24,`rgba(242,108,73,${alpha})`);
    rect(x-radius,428,radius*2,4,'#ffb574');
  }
  const impact=boss.impact;
  if(impact&&t-impact.at<.55){
    const age=(t-impact.at)/.55,x=impact.x-c;
    glow(x,427,impact.radius*(.6+age),'#ffd47d89');
    ctx.save();ctx.globalAlpha=1-age;
    const reach=impact.radius*(.38+age*.78);
    poly([[x-reach,432],[x-36,423],[x-12,424],[x,399+age*23],[x+17,421],[x+reach,432]],'#ffc779');
    for(const side of [-1,1]){
      poly([[x,432],[x+side*27,436],[x+side*48,433],[x+side*reach,441],
        [x+side*46,437],[x+side*25,440]],'#795048');
      for(let i=0;i<6;i++){
        const dx=side*(13+i*7+age*(35+i*13));
        const dy=Math.max(0,(82+i*13)*age-128*age*age);
        rect(x+dx,429-dy,4+i%3*2,3+i%2*2,i%2?'#d6aa80':'#9b785f');
        rect(x+dx*1.23,418-age*(27+i*6),11+i*3,4,i%2?'#c5aa876e':'#debd936b');
      }
    }
    ctx.restore();
  }
  if(boss.hp>0||boss.defeatedAt!==null&&t-boss.defeatedAt<1.15){
    const fade=boss.defeatedAt===null?0:heavenEase((t-boss.defeatedAt)/1.15);
    ctx.save();
    ctx.globalAlpha*=1-fade;
    drawGiantLowerBody(boss,c,fade);
    ctx.restore();
  }
  for(const guard of giantGuards){
    if(guard.hp>0)drawFifthGuard(guard,c);
  }
  drawHeavenGuardSpells(c);
}
function drawGiantLowerBody(boss,c,fade){
  const x=boss.x-c;
  const ink='#2a3641', gold='#e2b66e';
  const attack=boss.attack, impact=boss.impact;
  if(impact)drawBossImpactRing(impact.x-c,432,impact.at,impact.radius+30,'#e6a167');
  if(attack&&attack.kind!=='summon')drawBossAura(x,342,100,'#d9916b50',(t-attack.at)/.8);
  ctx.save();
  ctx.translate(x,fade*42);
  ctx.rotate(fade*boss.dir*.24);
  const step=Math.sin(boss.phase)*boss.step;
  const sway=step*8;
  const stomp=attack?.kind==='stomp'?attack:null;
  const stompImpact=impact?.kind==='stomp'?Math.max(0,1-(t-impact.at)/.42):0;
  const brace=stompImpact*9;
  const waist=sway-(stomp?stomp.side*heavenEase((t-stomp.at)/.55)*11:0);
  const bronze='#ac764b', bright='#f5d194';
  poly([[-137+waist,-36],[-118+waist,115+brace],[-91,250],[99,252],[120+waist,105+brace],[135+waist,-35]],ink);
  poly([[-129+waist,-26],[-112+waist,117+brace],[-79,239],[87,240],[110+waist,110+brace],[128+waist,-25]],'#823f42');
  poly([[-118+waist,-10],[-86+waist,-5],[-61+waist,109],[-98+waist,103]],'#9c5650');
  poly([[96+waist,-10],[120+waist,-13],[102+waist,100],[78+waist,107]],'#c27660');
  for(const side of [-1,1]){
    ctx.save();
    ctx.scale(side,1);
    const motion=step*side;
    const stomping=stomp?.side===side;
    const time=stomping?(t-stomp.at)/(stomp.ends-stomp.at):0;
    const windup=stomping?heavenEase(time/.28):0;
    const lift=stomping?69*windup*(1-heavenEase((time-.87)/.13)):Math.max(0,motion)*23;
    const recovery=impact?.kind==='stomp'&&impact.side===side?heavenEase(stompImpact):0;
    const aimed=stomping?Math.abs(stomp.x-boss.x):recovery?Math.abs(impact.x-boss.x):58;
    const foot=58+motion*24+(aimed-58)*(stomping?windup:recovery);
    const knee=52+(foot-58)*.52+(lift*.29)*side*boss.dir;
    const kneeY=314-lift*.46+brace*.65;
    const ankleY=396-lift;
    const hip=57+waist*side*.55;
    // Separate thigh, knee and shin plates follow the foot through each step.
    poly([[hip-37,207],[hip+37,205],[knee+30,kneeY+13],[knee-31,kneeY+15]],ink);
    poly([[hip-29,217],[hip+29,214],[knee+23,kneeY+6],[knee-24,kneeY+8]],'#4a626d');
    poly([[hip+12,224],[hip+27,219],[knee+20,kneeY+1],[knee+6,kneeY+4]],'#849998');
    poly([[knee-32,kneeY-4],[knee+32,kneeY-3],[foot+31,ankleY],[foot-31,ankleY]],ink);
    poly([[knee-25,kneeY+5],[knee+25,kneeY+3],[foot+25,ankleY-3],[foot-24,ankleY-3]],'#657f83');
    poly([[knee+10,kneeY+6],[knee+23,kneeY+5],[foot+21,ankleY-5],[foot+8,ankleY-6]],'#a0ae9f');
    for(let i=1;i<=3;i++){
      const f=i/4, px=knee+(foot-knee)*f, yy=kneeY+(ankleY-kneeY)*f;
      rect(px-21,yy,43,4,'#354d57');rect(px-19,yy,39,1,bronze);
    }
    poly([[knee-31,kneeY-11],[knee-16,kneeY-22],[knee+19,kneeY-22],
      [knee+31,kneeY-9],[knee+23,kneeY+12],[knee,kneeY+19],[knee-23,kneeY+11]],'#334951');
    poly([[knee-23,kneeY-9],[knee-12,kneeY-16],[knee+17,kneeY-16],
      [knee+24,kneeY-7],[knee+17,kneeY+8],[knee,kneeY+13],[knee-17,kneeY+7]],bronze);
    poly([[knee-10,kneeY-4],[knee,kneeY-12],[knee+12,kneeY-4],[knee,kneeY+7]],bright);
    for(const dx of [-17,17])rect(knee+dx-1,kneeY-5,3,3,'#f1cd8f');
    poly([[foot-32,ankleY-6],[foot+29,ankleY-7],[foot+44,414-lift],
      [foot+48,430-lift],[foot+42,432-lift],[foot-42,432-lift],[foot-39,415-lift]],ink);
    poly([[foot-30,ankleY-2],[foot+26,ankleY-2],[foot+39,415-lift],
      [foot+41,424-lift],[foot-34,424-lift],[foot-34,417-lift]],'#637777');
    rect(foot-33,418-lift,73,4,bronze);
    rect(foot-31,418-lift,66,1,bright);
    rect(foot-34,428-lift,73,2,'#9b8d6c');
    for(let i=0;i<4;i++)rect(foot-25+i*17,423-lift,3,3,'#314952');
    ctx.restore();
  }
  const beltY=129+brace;
  poly([[-118+waist,106+brace],[-79+waist,121+brace],[79+waist,121+brace],[118+waist,106+brace],
    [110+waist,145+brace],[-110+waist,145+brace]],'#51373c');
  rect(-104+waist,beltY,208,7,bronze);
  rect(-101+waist,beltY,202,2,gold);
  poly([[waist-20,beltY+3],[waist,beltY-13],[waist+20,beltY+3],[waist,beltY+17]],'#4b3c3d');
  poly([[waist-14,beltY+3],[waist,beltY-8],[waist+14,beltY+3],[waist,beltY+12]],gold);
  rect(waist-4,beltY,8,7,'#a7544b');
  for(let i=0;i<7;i++){
    const left=-105+i*30+waist;
    const swish=step*(i-3)*3+Math.sin(t*5+i)*2;
    const yy=146+brace;
    poly([[left,yy],[left+29,yy],[left+27+swish,yy+58],[left+14+swish,yy+83],
      [left+2+swish,yy+58]],ink);
    poly([[left+2,yy+2],[left+26,yy+2],[left+24+swish,yy+57],
      [left+14+swish,yy+77],[left+5+swish,yy+56]],i%2?'#aa6e53':'#9d604c');
    rect(left+5,yy+7,19,3,gold);
    for(let row=0;row<4;row++){
      const rx=left+7+swish*row/5, ry=yy+19+row*10;
      rect(rx,ry,15,4,'#83494a');
      rect(rx+1,ry,12,1,'#d69869');
    }
    rect(left+12+swish,yy+62,4,8,gold);
  }
  const axe=attack&&(attack.kind==='throw'||attack.kind==='chop')?attack:impact&&impact.kind!=='stomp'&&t-impact.at<.42?impact:null;
  if(axe?.kind==='chop'){
    drawGiantTwoHandChop(axe,axe===attack,boss.x);
  }else if(axe){
    const down=axe===attack?heavenEase((t-attack.at-.55)/.45):1;
    const ax=axe.x-boss.x;
    const headY=32+down*365;
    if(down>0&&axe===attack){
      for(let i=1;i<=4;i++)rect(ax-i*4,headY-i*22,7+i*4,17,'#eac79485');
    }
    poly([[ax-7,headY-265],[ax+9,headY-267],[ax+12,headY+25],[ax-5,headY+25]],'#5e3e36');
    rect(ax,headY-244,5,262,'#bd875c');
    poly([[ax-10,headY-19],[ax-58,headY-35],[ax-91,headY-18],[ax-97,headY+10],
      [ax-71,headY+29],[ax-10,headY+12]],ink);
    poly([[ax-12,headY-14],[ax-59,headY-29],[ax-86,headY-14],[ax-90,headY+8],
      [ax-69,headY+23],[ax-12,headY+9]],'#a5b3b0');
    poly([[ax-59,headY-29],[ax-86,headY-14],[ax-90,headY+8],[ax-69,headY+23],
      [ax-79,headY+7],[ax-77,headY-9]],'#e2e8ce');
    rect(ax-16,headY-19,28,5,gold);
    poly([[ax-43,headY-16],[ax-27,headY-6],[ax-43,headY+8],[ax-59,headY-4]],'#677c83');
    rect(ax-45,headY-9,4,9,bright);
    for(let i=0;i<6;i++)rect(ax-4,headY-28-i*11,13,3,i%2?bronze:gold);
  }else{
    const shaft=115+step*5;
    rect(shaft,-75,16,253,'#66463c');
    rect(shaft+4,-60,4,225,'#a47958');
    for(let i=0;i<5;i++)rect(shaft-2,66+i*13,20,3,i%2?gold:bronze);
  }
  ctx.restore();
}

function drawGiantTwoHandChop(axe,attacking,bossX){
  const age=t-axe.at, side=axe.side;
  const lift=attacking?heavenEase(age/.43):1;
  const swing=attacking?heavenEase((age-.65)/.35):1;
  const recover=attacking?0:heavenEase(age/.42);
  const raisedX=side*(115-166*lift);
  const raisedY=171-248*lift;
  const headX=raisedX+(axe.x-bossX-raisedX)*swing;
  const headY=raisedY+(398-raisedY)*swing-recover*49;
  const angle=side*(.12+2.7*lift)*(1-swing)+side*(.1-recover*.37);
  const sin=Math.sin(angle), cos=Math.cos(angle);
  // Both gauntlets are attached to the same rotating shaft.
  const grips=[-113,-175].map((offset,i)=>({
    x:headX-offset*sin,y:headY+offset*cos,shoulder:i===0?side*104:-side*104
  }));
  for(const [i,grip] of grips.entries()){
    const shoulder={x:grip.shoulder,y:-12};
    const dx=grip.x-shoulder.x,dy=grip.y-shoulder.y;
    const length=Math.hypot(dx,dy)||1;
    const bend=Math.min(48,Math.max(14,58-length*.14))*(i===0?side:-side);
    const elbow={x:shoulder.x+dx*.48+dy/length*bend,y:shoulder.y+dy*.48-dx/length*bend};
    drawGiantArmSegment(shoulder,elbow,25,18,i!==0,false);
    poly([[elbow.x-18,elbow.y-5],[elbow.x-8,elbow.y-17],[elbow.x+10,elbow.y-16],
      [elbow.x+18,elbow.y-1],[elbow.x+11,elbow.y+13],[elbow.x-10,elbow.y+13]],'#354950');
    rect(elbow.x-5,elbow.y-8,10,8,'#ad835e');
    drawGiantArmSegment(elbow,grip,17,11,i!==0,true);
  }
  if(swing>0&&swing<1){
    poly([[headX-side*70,headY-81],[headX-side*27,headY-35],[headX+side*53,headY-17],
      [headX+side*33,headY+4],[headX-side*28,headY-10]],'#f1c58b74');
  }
  ctx.save();
  ctx.translate(headX,headY);
  ctx.rotate(angle);
  rect(-8,-230,16,249,'#533e37');
  rect(-5,-226,10,241,'#98694b');
  rect(-4,-224,3,235,'#c5905f');
  ctx.scale(side,1);
  poly([[-10,-18],[46,-32],[75,-22],[91,3],[73,31],[42,27],[-10,15]],'#2d414b');
  poly([[-6,-13],[45,-26],[70,-17],[84,3],[70,25],[42,21],[-6,11]],'#82999c');
  poly([[45,-26],[70,-17],[84,3],[70,25],[58,22],[73,3],[62,-13]],'#e9e6cc');
  rect(-13,-20,26,5,'#edc58a');
  rect(-13,14,26,5,'#b57a52');
  ctx.restore();
  for(const grip of grips){
    ctx.save();
    ctx.translate(grip.x,grip.y);
    ctx.rotate(angle);
    poly([[-13,-10],[7,-12],[13,-7],[13,7],[8,12],[-11,11],[-15,5]],'#533c38');
    poly([[-11,-8],[7,-10],[11,-6],[10,7],[5,9],[-10,8],[-12,4]],'#ba8259');
    for(let i=0;i<4;i++){
      rect(-9,-7+i*4,14-i%2*2,2,'#eac18c');
      rect(-9,-5+i*4,12,1,'#79564a');
    }
    rect(5,-6,5,10,'#d4a172');
    ctx.restore();
  }
}
function drawGiantArmSegment(from,to,near,far,inShadow,bracer){
  const dx=to.x-from.x,dy=to.y-from.y;
  const length=Math.hypot(dx,dy)||1;
  ctx.save();
  ctx.translate(from.x,from.y);
  ctx.rotate(Math.atan2(dy,dx));
  poly([[-5,-near],[length+4,-far],[length+5,far],[-5,near]],'#263942');
  poly([[0,-near+4],[length,-far+4],[length,far-3],[0,near-3]],inShadow?'#4c646e':'#728989');
  poly([[0,-near+4],[length,-far+4],[length,-far+10],[0,-near+12]],inShadow?'#728486':'#a1b1aa');
  poly([[0,near*.49],[length,far*.4],[length,far-3],[0,near-3]],'#40535b');
  for(const fraction of bracer?[.33,.57,.79]:[.24,.46]){
    const edge=near+(far-near)*fraction-3;
    const start=length*fraction;
    rect(start,-edge,5,edge*2,'#a57151');
    rect(start,-edge,2,edge*2,'#dfb67c');
    rect(start+1,-edge+4,3,3,'#ffe0a2');
  }
  ctx.restore();
}

let groundWaves=[];
function emitGroundWaves(x,y,damage=30,reach=22){
  for(const dir of [-1,1]){
    const edge=dir<0?Math.min(cam,x-18):Math.max(cam+W,x+18);
    groundWaves.push({x,y,dir,edge,hit:false,at:t,damage,reach});
  }
}
function updateGroundWaves(dt){
  const px=player.x+12, bottom=player.y+player.h;
  groundWaves=groundWaves.filter(wave=>{
    if(t<(wave.starts??t))return true;
    const before=wave.x;
    wave.x=wave.dir>0?Math.min(wave.edge,before+440*dt):Math.max(wave.edge,before-440*dt);
    if(!wave.hit&&px>=Math.min(before,wave.x)-wave.reach&&px<=Math.max(before,wave.x)+wave.reach&&
        bottom>=wave.y-21&&player.y<wave.y+8){
      wave.hit=true;
      heavenPlayerHit(wave.damage);
    }
    return wave.x!==wave.edge;
  });
}
function drawGroundWaves(c){
  for(const wave of groundWaves){
    if(t<(wave.starts??t))continue;
    const x=wave.x-c,y=wave.y,dir=wave.dir;
    if(wave.pipa){
      const echo=wave.pipa==='echo';
      glow(x,y-25,echo?67:38,echo?'#d4b9ff85':'#ffd98c83');
      for(let i=0;i<3;i++){
        ctx.beginPath();
        ctx.ellipse(x-dir*i*10,y-24,echo?18+i*3:8+i*2,echo?38-i*4:25-i*3,0,-Math.PI*.48,Math.PI*.48,dir<0);
        ctx.strokeStyle=i===0?'#fff5d5':echo?'#e2c8ff':'#ffca76';
        ctx.lineWidth=3-i*.6;
        ctx.stroke();
      }
      continue;
    }
    glow(x,y-8,35,'#ffe09270');
    poly([[x-dir*52,y],[x-dir*18,y-7],[x-dir*4,y-22],[x+dir*13,y-19],
      [x+dir*26,y-5],[x+dir*22,y],[x-dir*15,y+3]],'#d3764a');
    poly([[x-dir*37,y-1],[x-dir*11,y-5],[x+dir*3,y-16],[x+dir*14,y-14],
      [x+dir*21,y-4],[x+dir*7,y]],'#fff0ad');
    for(let i=0;i<4;i++)rect(x-dir*(20+i*10),y-5-i%2*6,6,2,'#edb96e');
  }
}

const NEZHA_RIBBON_RANGE=150, NEZHA_RIBBON_COOLDOWN=12;
const NEZHA_DIVE_DURATION=.25;
const nezhaPatterns=[['spear','flame','spear','ribbon','spear','rain'],['spear','ring','ribbon','cage','dive']];
let nezhaBoss, nezhaFireballs=[], nezhaFlames=[], nezhaBurn=null, nezhaCrackleAt=0, nezhaRibbonUntil=0;
let activeNezhaCage=null;
let nezhaRelic=null, nezhaDazeUntil=0, nezhaCageUntil=0;
function clearNezhaFire(){
  nezhaRelic=null;activeNezhaCage=null;nezhaDazeUntil=0;nezhaCageUntil=0;
  nezhaFireballs=[];
  nezhaFlames=[];
  nezhaBurn=null;
  nezhaRibbonUntil=0;
  for(const clone of combatClones)clone.nezhaBurn=null;
  nezhaCrackleAt=t;
}
function resetNezhaBoss(){
  clearNezhaFire();
  nezhaBoss={id:'nezha',x:719,y:432,dir:-1,hp:430,maxHp:430,armor:.2,phase:1,
    next:t+.8,move:null,transformAt:null,trail:-Infinity,turn:0,stride:0,walking:false,ribbonReadyAt:t};
}
function startNezhaArrival(){
  groundWaves=[];
  $('heavenBossHud').hidden=true;
  chapterTwoDialogue([
    ['天兵 · 李天王阵前','报！巨灵神败回来了，挡不住孙悟空！'],
    ['哪吒','父王，我去会会他！'],
    ['哪吒 · 花果山','孙悟空，看枪！让我试试你的金箍棒！']
  ],()=>switchFourthScene('nezha'));
}
function updateNezhaBoss(dt,route){
  $('heavenBossHud').classList.remove('elite-health');
  const boss=nezhaBoss, px=player.x+12, warning=$('heavenWarning');
  $('heavenBossName').textContent=boss.phase===2?'哪吒 · 三头六臂':'哪吒 · 单头';
  $('heavenBossMeter').max=boss.maxHp;
  $('heavenBossMeter').value=boss.hp;
  $('heavenBossValue').textContent=healthText(boss.hp)+' / '+healthText(boss.maxHp);
  $('heavenBossHud').hidden=false;
  warning.hidden=true;
  if(boss.hp<=0){
    clearNezhaFire();
    $('heavenBossHud').hidden=true;
    scatter(boss.x,boss.y-20,78,['#ffdf94','#db7e5d','#eed5a2'],160);
    noiseHit(.42,.33,1800,80);
    chapterTwoDialogue([
      ['哪吒','这金箍棒果然厉害！今日暂且收兵。'],
      ['猴群','大王连哪吒也打退了！齐天大圣旗守住了！']
    ],startFourthLoot);
    return;
  }
  updateNezhaFire(dt);
  if(health<=0){resetNezhaAfterDeath(route);return;}
  if(enemyBound(boss))return;
  if(boss.phase===1&&boss.hp<=200){
    boss.phase=2;
    boss.armor=0;
    boss.move=null;
    boss.turn=0;
    boss.transformAt=t;
    boss.next=t+1.15;
    scatter(boss.x,boss.y-26,72,['#ffcf84','#ed795e','#f2e0a3'],180);
    chirp(145,660,.65,0,.23,'triangle');
    noiseHit(.5,.28,1550,3600);
  }
  if(boss.transformAt!==null&&t-boss.transformAt<.84){
    boss.y=432-Math.sin(Math.PI*(t-boss.transformAt)/.84)*55;
    warning.textContent='哪吒 · 三头六臂';
    warning.hidden=false;
    return;
  }
  boss.walking=false;
  if(!boss.move){
    boss.y=432;
    const clone=closestEnemyVictim(boss);
    const pattern=nezhaPatterns[boss.phase-1];
    const planned=pattern[boss.turn%pattern.length];
    const canCastRibbon=t>=boss.ribbonReadyAt&&player.ground&&!playerFrozen()&&
      Math.abs(px-boss.x)<=NEZHA_RIBBON_RANGE&&transformedForm?.id!=='fly';
    const kind=planned==='ribbon'&&!canCastRibbon?'spear':planned;
    const target=kind==='ribbon'?px:clone?.x??px;
    const gap=target-boss.x;
    boss.dir=Math.sign(gap)||boss.dir;
    const ranges={ring:390,cage:360,spear:boss.phase===1?145:215,rain:330,flame:205,ribbon:NEZHA_RIBBON_RANGE,dive:420};
    const range=ranges[kind];
    if(t<boss.next||Math.abs(gap)>range||(!clone&&transformedForm?.id==='fly')){
      const step=Math.min(Math.max(0,Math.abs(gap)-64),dt*163);
      boss.x=Math.max(40,Math.min(1400,boss.x+boss.dir*step));
      boss.stride+=step*.11;
      boss.walking=step>0;
      return;
    }
    boss.turn++;
    if(kind==='ribbon')boss.ribbonReadyAt=t+NEZHA_RIBBON_COOLDOWN;
    const windups={ring:1,cage:1.2,spear:boss.phase===1?.26:.54,rain:.9,flame:1,ribbon:.72,dive:.78};
    boss.move={kind,at:t,ends:t+windups[kind],dir:boss.dir,target,cloneHits:new Set()};
    chirp(kind==='spear'?200:120,kind==='spear'?720:445,.23,0,.13,'triangle');
  }
  const move=boss.move;
  if(move.kind==='ring'||move.kind==='cage'){
    warning.textContent=move.kind==='ring'?'⚠ 乾坤圈 · 锁定投掷':'⚠ 九龙神火罩 · 躲开落点';
    warning.hidden=false;
    if(t<move.ends)return;
    const ring=move.kind==='ring';
    const dx=player.x+12-boss.x, dy=player.y+17-(boss.y-33);
    const distance=Math.hypot(dx,dy)||1;
    if(nezhaRelic?.kind==='cage')activeNezhaCage=nezhaRelic;
    nezhaRelic=ring?{kind:'ring',x:boss.x,y:boss.y-33,vx:dx/distance*510,vy:dy/distance*510,until:t+1.7}:
      {kind:'cage',x:move.target,y:246,at:t,until:t+5.65,next:t+.65,caught:false};
    chirp(ring?1175:280,ring?630:85,.38,0,.16,'triangle');
    noiseHit(.3,.18,ring?5500:1700,310);
    finishNezhaMove(boss,1.3);
  }else if(move.kind==='ribbon'){
    updateNezhaRibbon(boss,move,warning);
  }else if(move.kind==='dive'){
    updateNezhaDive(boss,move,warning);
  }else if(move.kind==='flame'){
    if(!move.released){
      warning.textContent='⚠ 火尖枪喷火 · '+Math.max(0,move.ends-t).toFixed(1)+' 秒';
      warning.hidden=false;
      if(t<move.ends)return;
      move.released=true;
      move.ends=t+.48;
      warning.hidden=true;
      noiseHit(.45,.28,4200,380);
      chirp(240,76,.34,.02,.13,'triangle');
    }
    const inFlame=(x,y)=>{
      const distance=(x-boss.x)*move.dir;
      return distance>=70&&distance<=220&&Math.abs(y-(boss.y-29))<30;
    };
    if(!move.hit&&inFlame(px,player.y+17)){
      move.hit=true;
      heavenPlayerHit(20);
    }
    hitNezhaClones(move,20,clone=>inFlame(clone.x,clone.y-17));
    if(t>=move.ends)finishNezhaMove(boss,.82);
  }else if(move.kind==='rain'){
    if(!move.released){
      const lift=heavenEase((t-move.at)/.57);
      boss.y=432-lift*151;
      warning.textContent='⚠ 哪吒升空 · 三枚火球';
      warning.hidden=false;
      if(t<move.ends)return;
      const center=Math.max(105,Math.min(1335,move.target));
      for(const offset of [-92,0,92]){
        const x=center+offset, y=boss.y-15;
        nezhaFireballs.push({x:boss.x,y,vx:(x-boss.x)/.64,vy:(426-y)/.64,left:.64,target:x});
      }
      move.released=true;
      move.ends=t+.54;
      for(let i=0;i<3;i++){
        const offset=i*.032;
        noiseHit(.26,.15,3800+i*330,820,offset);
        chirp(590+i*73,165+i*18,.36,offset,.075,'triangle');
      }
    }else{
      boss.y=432-(432-281)*heavenEase((move.ends-t)/.54);
      if(t>=move.ends)finishNezhaMove(boss,.85);
    }
  }else if(!move.dashing){
    if(boss.phase===2){warning.textContent='⚠ 哪吒 · 贴地穿刺';warning.hidden=false;}
    if(boss.phase===1&&move.stage===4){
      const rise=heavenEase((t-move.at)/.46);
      boss.y=432-190*rise;
      if(t>=move.at+.46&&!move.airCharge){
        move.airCharge=true;
        chirp(210,810,.38,0,.12,'triangle');
        scatter(boss.x,boss.y-18,24,['#ffdfa0','#f49a6b'],85);
      }
    }
    if(t<move.ends)return;
    move.dashing=true;move.ends=t+(boss.phase===1?[.30,.32,.34,.42,.5,.52][move.stage??0]:.37);
    move.swingAt=t;
    playWeaponWhoosh(boss.phase===1?1:1.4);
  }else{
    const before=boss.x;
    if(boss.phase===1&&move.stage===4){
      const drop=Math.max(0,Math.min(1,1-(move.ends-t)/.5));
      boss.y=242+190*drop*drop;
      if(drop>=1&&!move.landed){
        move.landed=true;
        scatter(boss.x,429,33,['#ffd79b','#e28d69'],135);
        shakeOnImpact(boss.x,5,.2);
        playBossGroundImpact('heaven');
      }
    }
    boss.x=Math.max(32,Math.min(1408,boss.x+move.dir*(boss.phase===1?[370,35,55,420,85,285][move.stage??0]:[490,55,160,280][move.stage??0])*dt));
    boss.stride+=Math.abs(boss.x-before)*.14;
    boss.walking=boss.x!==before;
    boss.trail=t;
    if(move.comboFlame){
      const gap=(px-boss.x)*move.dir;
      if(!move.flameHit&&gap>45&&gap<195&&Math.abs(player.y+17-boss.y+30)<37)
        move.flameHit=heavenPlayerHit(20);
    }
    const distance=(px-boss.x)*move.dir;
    const previous=(px-before)*move.dir;
    const damage=boss.phase===1?[10,14,17,20,25,30][move.stage??0]:[10,14,18,22][move.stage??0];
    if(!move.hit&&distance>=-18&&previous<=72+Math.abs(boss.x-before)&&Math.abs(player.y+34-boss.y)<46){
      move.hit=true;heavenPlayerHit(damage);
    }
    hitNezhaClones(move,damage,clone=>
      (clone.x-boss.x)*move.dir>=-18&&(clone.x-before)*move.dir<=72+Math.abs(boss.x-before)&&
      Math.abs(clone.y-boss.y)<46);
    if(t>=move.ends||boss.x===32||boss.x===1408){
      move.stage=(move.stage??0)+1;
      if(move.stage<(boss.phase===1?6:4)){
        move.dashing=false;
        move.hit=false;
        move.cloneHits.clear();
        // Commit to the facing of the initial thrust throughout the combo.
        boss.dir=move.dir;
        boss.y=432;
        move.at=t;
        move.ends=t+(move.stage===4?1.05:move.stage===1?.38:move.stage===2?.34:.38);
        move.comboFlame=boss.phase===1?move.stage===3:move.stage===2;
        move.flameHit=false;
        // The release plays the wind sound after the windup.
      }else finishNezhaMove(boss,boss.phase===1?.65:.95);
    }
  }
  if(health<=0)resetNezhaAfterDeath(route);
}
function nezhaRibbonReach(move){
  return NEZHA_RIBBON_RANGE*heavenEase((t-move.releasedAt)/.27);
}
function updateNezhaRibbon(boss,move,warning){
  if(move.releasedAt===undefined){
    warning.textContent='⚠ 哪吒 · 混天绫';
    warning.hidden=false;
    if(t<move.ends)return;
    move.releasedAt=t;
    move.ends=t+.46;
    noiseHit(.26,.23,4100,490);
  }
  const ahead=(player.x+12-boss.x)*move.dir;
  if(!((nezhaRelic?.kind==='cage'&&nezhaRelic.caught)||(activeNezhaCage?.caught&&t<activeNezhaCage.until))&&!move.hit&&player.ground&&ahead>=0&&ahead<=nezhaRibbonReach(move)&&Math.abs(player.y+17-(boss.y-28))<=32&&
      transformedForm?.id!=='fly'&&!playerFrozen()){
    move.hit=true;
    nezhaRibbonUntil=t+3;
    clearTransformation();
    player.vx=0;
    slamActive=false;
    jumpRequestedUntil=-1;
    scatter(player.x+12,player.y+19,25,['#f49e8a','#c94f61','#ffe5aa'],82);
    toast('混天绫 · 缠绕 3 秒');
  }
  if(t>=move.ends)finishNezhaMove(boss,1.2);
}
function updateNezhaDive(boss,move,warning){
  if(move.diveAt===undefined){
    boss.y=432-205*heavenEase((t-move.at)/.38);
    const clone=closestEnemyVictim(boss);
    if(clone||transformedForm?.id!=='fly'){
      move.target=clone?.x??player.x+12;
      move.dir=Math.sign(move.target-boss.x)||move.dir;
      boss.dir=move.dir;
    }
    warning.textContent='⚠ 风火轮 · 正在瞄准';
    warning.hidden=false;
    if(t<move.ends)return;
    warning.textContent='⚠ 风火轮 · 落点已锁定';
    move.diveAt=t;
    move.fromX=boss.x;
    move.fromY=boss.y;
    move.ends=t+NEZHA_DIVE_DURATION;
    noiseHit(.32,.31,5300,190);
    chirp(610,95,.33,0,.16,'sawtooth');
  }
  const fromX=boss.x,fromY=boss.y;
  const progress=heavenEase((t-move.diveAt)/NEZHA_DIVE_DURATION);
  boss.x=move.fromX+(move.target-move.fromX)*progress;
  boss.y=move.fromY+(432-move.fromY)*progress;
  const dx=boss.x-fromX,dy=boss.y-fromY;
  const length=dx*dx+dy*dy||1;
  const inPath=(x,y)=>{
    const fraction=Math.max(0,Math.min(1,((x-fromX)*dx+(y-fromY)*dy)/length));
    return Math.hypot(x-(fromX+dx*fraction),y-(fromY+dy*fraction))<=45;
  };
  if(!move.hit&&inPath(player.x+12,player.y+player.h))move.hit=heavenPlayerHit(40);
  hitNezhaClones(move,40,clone=>inPath(clone.x,clone.y));
  if(t>=move.ends){
    scatter(boss.x,429,42,['#ffd786','#f29d55','#d66a62'],138);
    playBossGroundImpact('heaven');
    finishNezhaMove(boss,1.2);
  }
}
function hitNezhaClones(move,damage,inRange){
  for(const clone of combatClones){
    if(clone.hp<=0||move.cloneHits.has(clone)||!inRange(clone))continue;
    move.cloneHits.add(clone);
    damageCombatClone(clone,damage);
  }
}
function finishNezhaMove(boss,recovery){
  boss.y=432;
  boss.move=null;
  boss.next=t+recovery;
}
function resetNezhaAfterDeath(route){
  clearNezhaFire();
  finishNezhaMove(nezhaBoss,3);
  loseLife(route);
}
function updateNezhaFire(dt){
  let impacts=0;
  for(const shot of nezhaFireballs){
    shot.left-=dt;
    shot.x+=shot.vx*dt;
    shot.y+=shot.vy*dt;
    if(shot.left<=0){
      nezhaFlames.push({x:shot.target,at:t,until:t+4.6});
      scatter(shot.target,429,24,['#ffea9e','#ec8554','#b8564b'],118);
      impacts++;
    }
  }
  nezhaFireballs=nezhaFireballs.filter(shot=>shot.left>0);
  nezhaFlames=nezhaFlames.filter(fire=>fire.until>t);
  if(impacts){
    noiseHit(.12,.20,5200,1300);
    noiseHit(.23,.24,1300,120,.015);
    chirp(105,52,.16,0,.11);
  }
  if((nezhaBurn||nezhaFlames.some(fire=>Math.abs(fire.x-player.x)<500))&&t>=nezhaCrackleAt){
    const spark=.5+.5*Math.sin(t*13.71);
    nezhaCrackleAt=t+.07+spark*.21;
    noiseHit(.027+spark*.031,.034+spark*.063,3700+spark*5600,690+spark*550);
    if(spark>.57)noiseHit(.067,.046,1600+spark*4700,230,.018);
    if(spark>.84)noiseHit(.031,.064,9100,1400,.071);
  }
  const touching=player.y+player.h>=410&&player.y<432&&
    nezhaFlames.some(fire=>Math.abs(player.x+12-fire.x)<33);
  if(touching&&!nezhaBurn){
    nezhaBurn={next:t+1,ticks:3};
    noiseHit(.25,.14,2900,700);
    toast('灼烧 · 每秒失去 10 点生命，持续 3 秒');
  }
  nezhaBurn=tickPlayerBurn(nezhaBurn);
  for(const clone of combatClones){
    if(clone.hp<=0)continue;
    const touchingFire=clone.y>=410&&clone.y-34<432&&nezhaFlames.some(fire=>Math.abs(clone.x-fire.x)<33);
    if(touchingFire&&!clone.nezhaBurn)clone.nezhaBurn={next:t+1,ticks:3};
    while(clone.nezhaBurn&&clone.hp>0&&t>=clone.nezhaBurn.next){
      damageCombatClone(clone,10);
      if(--clone.nezhaBurn.ticks===0)clone.nezhaBurn=null;
      else clone.nezhaBurn.next+=1;
    }
  }
}
function tickPlayerBurn(burn){
  while(burn&&t>=burn.next){
    hurtPlayer(10);
    noiseHit(.09,.095,4800,1300);
    scatter(player.x+12,player.y+20,13,['#ffcb70','#ec7954'],65);
    if(--burn.ticks===0)return null;
    burn.next+=1;
  }
  return burn;
}
function updateNezhaRelic(dt){
  if(activeNezhaCage){
    if(t>=activeNezhaCage.until)activeNezhaCage=null;
    else if(activeNezhaCage.caught&&t>=activeNezhaCage.next){
      activeNezhaCage.next=t+.75;hurtPlayer(10,true);
    }
  }
  const relic=nezhaRelic;
  if(!relic)return;
  if(t>=relic.until){nezhaRelic=null;return;}
  if(relic.kind==='ring'){
    const before=relic.x;
    relic.x+=relic.vx*dt;relic.y+=relic.vy*dt;
    if(player.x+12>=Math.min(before,relic.x)-19&&player.x+12<=Math.max(before,relic.x)+19&&Math.abs(player.y+17-relic.y)<27){
      if(heavenPlayerHit(25)&&!((nezhaRelic?.kind==='cage'&&nezhaRelic.caught)||(activeNezhaCage?.caught&&t<activeNezhaCage.until))){nezhaDazeUntil=t+1.5;player.vx=0;}
      scatter(relic.x,relic.y,28,['#ffdf82','#fff4c9'],125);
      nezhaRelic=null;
    }
  }else{
    const age=t-relic.at;
    relic.y=-90+522*heavenEase(age/.65);
    if(age<.38)relic.x+=(player.x+12-relic.x)*Math.min(1,dt*4);
    if(age>=.65&&!relic.checked){
      relic.checked=true;
      if(Math.abs(player.x+12-relic.x)<84&&player.y+player.h>290){
        relic.caught=true;nezhaCageUntil=relic.until;nezhaDazeUntil=0;nezhaRibbonUntil=0;
      }
      shakeOnImpact(relic.x,5,.2);
    }
    if(relic.caught&&t>=relic.next){
      relic.next=t+.75;hurtPlayer(10,true);
      noiseHit(.15,.12,2800,610);
    }
  }
}
function drawNezhaRelic(c,relic=nezhaRelic){
  if(!relic)return;
  const x=relic.x-c,y=relic.y;
  if(relic.kind==='ring'){
    glow(x,y,36,'#ffda787a');
    ctx.save();ctx.translate(x,y);ctx.rotate(t*13);
    for(const [radius,color,width] of [[15,'#a87236',6],[15,'#ffe5a2',3],[12,'#fff6d2',1]]){
      ctx.beginPath();ctx.ellipse(0,0,radius,radius*.55,0,0,Math.PI*2);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    }
    ctx.restore();return;
  }
  glow(x,y-62,126,'#ff9e5866');
  ctx.save();ctx.translate(x,y);ctx.scale(1.5,1.3);ctx.translate(-x,-y);ctx.globalAlpha=.78;
  poly([[x-57,y],[x-50,y-64],[x-31,y-101],[x,y-119],[x+31,y-101],[x+50,y-64],[x+57,y]],'#bd75433c');
  for(let i=-4;i<=4;i++){
    const dx=i*11, top=y-112+Math.abs(i)*10;
    poly([[x+dx-2,y],[x+dx-1,top],[x+dx+3,top+3],[x+dx+3,y]],i%2?'#f5cc82':'#af783e');
    const headY=top+7;
    poly([[x+dx-5,headY],[x+dx,headY-8],[x+dx+6,headY-3],[x+dx+4,headY+4]],'#ffe1a0');
  }
  rect(x-56,y-5,112,6,'#ddab61');
  rect(x-43,y-67,86,4,'#e8bc78');
  ctx.restore();
  for(let i=-2;i<=2;i++)drawNezhaFlameTongue(x+i*18,y,10,24+Math.sin(t*9+i)*9,i);
  for(let side of [-1,1])for(let i=0;i<4;i++)drawNezhaFlameTongue(x+side*(72-i*6),y-12-i*30,10,24+Math.sin(t*11+i)*7,i+side);
  for(let i=-2;i<=2;i++)drawNezhaFlameTongue(x+i*20,y-123+Math.abs(i)*10,9,19,i);
}
function nezhaAttackPose(move,phase){
  if(move?.kind!=='spear')return {windup:0,strike:0};
  if(!move.dashing)return {windup:heavenEase((t-move.at)/Math.max(.01,move.ends-move.at)),strike:0};
  const duration=phase===1?[.30,.32,.34,.42,.5,.52][move.stage??0]:.37;
  const progress=Math.max(0,Math.min(1,(t-(move.swingAt??move.ends-duration))/duration));
  const strike=heavenEase(progress/.47)*(1-heavenEase((progress-.66)/.34));
  return {windup:1-heavenEase(progress/.47),strike};
}
function drawNezhaBoss(c){
  drawNezhaRelic(c);
  if(activeNezhaCage)drawNezhaRelic(c,activeNezhaCage);
  for(const shot of nezhaFireballs)drawHeavenFire(shot.x-c,shot.y,13,Math.atan2(shot.vy,shot.vx));
  for(const fire of nezhaFlames)drawNezhaGroundFire(fire,c);
  const boss=nezhaBoss;
  if(boss.hp<=0)return;
  const x=boss.x-c,y=boss.y, evolved=boss.phase===2, move=boss.move;
  contactShadow(x,432,34);
  if(move?.kind==='rain'&&!move.released){
    const center=Math.max(105,Math.min(1335,move.target));
    for(const dx of [-92,0,92])rect(center+dx-c-31,427,62,4,'#ffb77b9a');
  }
  if(move?.kind==='ribbon'&&move.releasedAt!==undefined){
    const end=x+move.dir*nezhaRibbonReach(move);
    drawNezhaRibbon(x,y-28,end,t-move.releasedAt);
  }
  if(move?.kind==='dive'){
    const landing=move.target-c;
    rect(landing-43,426,86,5,move.diveAt===undefined?'#ffb577bc':'#ff7753');
    if(move.diveAt!==undefined){
      for(let i=1;i<=4;i++)rect(x-move.dir*i*9,y-i*15,20,4,'#fd964b96');
    }
    for(const offset of [-12,12]){
      drawNezhaFlameTongue(x+offset,y+6,12,20,offset);
      rect(x+offset-7,y-1,14,4,'#fff0a3');
    }
  }
  if(move?.dashing){
    for(let i=1;i<6;i++)rect(x-boss.dir*i*13,y-34+i%2*9,19,3,'#f4ab6592');
  }
  if(move)drawBossAura(x,y-30,58,'#ff996b59',(t-move.at)/.65);
  else if(y<415)glow(x,y-30,57,'#ffb36665');
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(boss.dir,1);
  const ink='#302c3c', robe='#b54e58', gold='#efc77f', silk='#f4a18a';
  const attacking=move?.kind==='spear';
  const pose=nezhaAttackPose(move,boss.phase);
  const windup=attacking?pose.windup:0;
  const release=attacking?pose.strike:0;
  const gait=boss.walking?Math.sin(boss.stride):0;
  const stage=move?.stage??0;
  const weight=attacking?(evolved?[-.08,.18,-.18,.1][stage]:[-.1,.12,-.16,.2,-.14,.08][stage]):0;
  const stance=windup*(stage===1?5:3)+release*(stage===2?8:5);
  for(const [hip,dir] of [[-7,-1],[6,1]]){
    const step=gait*dir;
    const foot=hip+step*8+dir*stance, lift=Math.max(0,step)*6;
    poly([[hip-5,-16],[hip+5,-16],[foot+5,-4-lift],[foot+9,-2-lift],[foot+7,1-lift],
      [foot-5,1-lift],[foot-6,-5-lift]],ink);
    rect(foot-3,-12-lift,6,9,'#ddad8c');
    rect(foot-3,-6-lift,7,3,'#9a4855');
    rect(foot-3,-2-lift,8,2,gold);
  }
  const lean=attacking?-(stage===1?8:5)*windup+(stage===3?14:10)*release:move?Math.sin(Math.PI*heavenEase((t-move.at)/.48))*3:0;
  if(move?.kind==='spear'&&move.stage===5&&move.dashing){
    ctx.translate(0,-30);
    ctx.rotate(heavenEase(1-(move.ends-t)/.52)*Math.PI*2);
    ctx.translate(0,30);
  }
  ctx.translate(lean,-Math.abs(gait)*1.4+windup*3-release*2);
  ctx.rotate(attacking?(-.12+weight)*windup+(.23-weight)*release:0);
  poly([[-9,-43],[-25,-48],[-43,-40],[-58,-46],[-48,-32],[-31,-36],[-18,-30],[-9,-34]],'#803d52');
  poly([[-10,-41],[-25,-45],[-43,-37],[-51,-41],[-45,-35],[-31,-38],[-17,-33]],silk);
  poly([[-17,-9],[-14,-38],[-7,-48],[9,-48],[17,-36],[18,-11],[11,-7],[-12,-7]],ink);
  poly([[-14,-11],[-11,-37],[-6,-45],[8,-45],[14,-35],[15,-13],[8,-10],[-10,-10]],robe);
  poly([[-7,-43],[7,-43],[10,-36],[4,-30],[-4,-31],[-10,-36]],'#df8271');
  rect(-12,-19,26,4,gold);rect(-4,-20,8,6,'#926454');rect(-2,-19,4,4,'#ffe3a3');
  rect(-10,-13,21,2,'#f5ac78');
  for(const side of [-1,1]){
    poly([[side*3,-18],[side*13,-18],[side*17,-8],[side*9,-5],[side*4,-10]],'#a64a56');
    rect(side*8-2,-16,5,1,gold);
  }
  poly([[-5,-35],[0,-40],[5,-35],[0,-31]],'#ffe4ac');
  const heads=evolved?[[-21,-49],[0,-57],[21,-49]]:[[0,-57]];
  for(const [hx,hy] of heads){
    sevenAt(hx,hy,hx?.88:1,hx<0?-1:1);
    for(const side of [-1,1]){
      sevenAt(0,0,1,side);
      poly([[6,-9],[14,-7],[17,-2+gait],[12,-3],[14,1+gait],[9,-1]],'#ba2437');
      sevenDisc(8,-10,5,ink);sevenDisc(8,-10,3,'#493143');
      rect(8,-13,2,1,'#b08289');
      poly([[4,-9],[10,-6],[11,-8],[6,-11]],gold);
      ctx.restore();
    }
    sevenOval(0,-2,11,11,ink);
    poly([[-9,-3],[-5,-6],[1,-4],[7,-6],[10,-2],[9,5],[4,10],[-2,10],[-8,6]],ink);
    poly([[-8,-3],[-4,-5],[1,-3],[7,-5],[9,-2],[8,5],[4,9],[-2,8],[-7,5]],'#de8864');
    poly([[-5,-3],[6,-4],[8,-2],[7,4],[4,8],[-2,7],[-5,4]],'#ffcd9d');
    for(const side of [-1,1]){
      sevenAt(1,0,1,side);
      poly([[1,1],[6,-2],[7,-1],[2,2]],ink);
      rect(2,2,4,2,'#fff4cc');rect(3,1,2,3,ink);
      rect(5,4,2,1,'#ed8359');
      ctx.restore();
    }
    poly([[-2,-4],[0,-8],[1,-6],[3,-8],[4,-4],[1,0]],'#ce2233');
    rect(1,-5,1,3,'#ffdb67');rect(0,6,4,1,'#9b4043');
    ctx.restore();
  }
  const arms=evolved?[[-14,-44],[-18,-34],[-14,-24],[13,-44],[16,-34],[14,-24]]:[[-12,-34],[14,-31]];
  for(const [i,[ax,ay]] of arms.entries()){
    const side=Math.sign(ax), reach=attacking?10-(stage===1?7:4)*windup+(stage===0||stage===3?19:13)*release:!move?7:13;
    poly([[ax,ay],[ax+side*reach,ay-5],[ax+side*(reach+6),ay+1],[ax+side*9,ay+6],[ax,ay+5]],ink);
    rect(ax+side*(reach-3)-2,ay-3,7,5,gold);
    const handX=ax+side*(reach+2), handY=ay-2-(attacking?windup*(8+i%3*4):0)+(attacking?release*(i%2?6:-4):0);
    if(evolved){
      const angles=[-2.45,3.12,2.33,-1.08,.05,.81];
      const swingPaths=[
        [1,.8],[1.8,2.9],[.7,-1.9],[1.2,2.2]
      ];
      const path=swingPaths[stage%4];
      const angle=attacking?angles[i]-windup*(path[0]+i%3*.13)+release*(path[1]+i%3*.18):angles[i]+gait*.08;
      drawNezhaHandWeapon(handX,handY,angle,i);
    }else if(i===1){
      const paths=[[-.28,-.08],[-1.65,1.35],[1.25,-1.05],[-.2,0],[0,1.53],[-1.2,2.3]];
      const path=paths[stage];
      const angle=move?.kind==='flame'||move?.comboFlame?0:attacking?
        .65+(path[0]-.65)*windup+(path[1]-.65)*release:move?.kind==='rain'?-.85:.65;
      drawNezhaHandWeapon(handX,handY,angle,4);
      if(move?.kind==='flame'||move?.comboFlame){
        const tip=handX+57;
        if(move.released||move.dashing){
          glow(tip+43,handY,86,'#ff9d527f');
          for(let j=0;j<8;j++){
            const length=105+Math.sin(t*17+j*2)*19;
            const dy=(j-3.5)*4;
            poly([[tip,handY],[tip+27,handY+dy*.6],[tip+60,handY+dy*1.2],[tip+length,handY+dy*.7],[tip+78,handY+dy+4],[tip+43,handY+dy+5]],j%3===0?'#fff4ad':j%2?'#ffbb55':'#e7593e');
          }
        }else glow(tip,handY,18+12*heavenEase(t-move.at),'#ffba6685');
      }
    }
    rect(handX-2,handY-2,5,5,'#ecb18b');
  }
  ctx.restore();
}

function drawNezhaHandWeapon(x,y,angle,index){
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  const gold='#edbf79', steel='#e6d0ab', edge='#fff1c0';
  rect(-9,-2,index===4?50:25,4,'#573947');
  rect(-8,-2,index===4?48:23,1,'#c9885d');
  if(index===0||index===3){
    poly([[13,-5],[35,-7],[30,2],[15,5]],steel);
    poly([[15,-4],[35,-7],[29,-2],[16,-2]],edge);
  }else if(index===1||index===5){
    ctx.beginPath();
    ctx.arc(19,0,index===1?9:6,0,Math.PI*2);
    ctx.lineWidth=3;
    ctx.strokeStyle=gold;
    ctx.stroke();
  }else if(index===2){
    poly([[12,-4],[18,-9],[30,-9],[36,0],[30,9],[18,9],[12,4]],gold);
    rect(21,-6,7,2,edge);
  }else{
    poly([[37,-6],[58,0],[37,6],[41,0]],steel);
    poly([[40,-3],[56,0],[41,1]],edge);
  }
  rect(10,-4,4,8,gold);
  ctx.restore();
}

function drawNezhaRibbon(start,y,end,age){
  const points=Array.from({length:11},(_,i)=>[
    start+(end-start)*i/10,y+Math.sin(i*.86-age*17)*11*i/10
  ]);
  const band=points.slice().reverse().map(([x,yy])=>[x,yy+8]);
  poly([...points,...band],'#c4455c');
  poly([...points,...points.slice().reverse().map(([x,yy])=>[x,yy+2])],'#ffb591');
}
function drawNezhaRibbonWrap(c){
  if(t>=nezhaRibbonUntil)return;
  const x=player.x+12-c,y=player.y;
  for(let i=0;i<3;i++){
    const yy=y+10+i*7;
    poly([[x-15,yy+4],[x+13,yy-3],[x+15,yy+1],[x-12,yy+9]],'#c4455c');
    poly([[x-15,yy+4],[x+13,yy-3],[x+14,yy-1],[x-13,yy+6]],'#ffad94');
  }
  drawBodhiLabel('混天绫 '+Math.max(0,nezhaRibbonUntil-t).toFixed(1)+' 秒',x,y-24);
}

// Each flame is rooted at the fuel surface, with a changing tip and a hotter core.
function drawNezhaFlameTongue(x,y,width,height,seed){
  width*=.76;
  height*=.83;
  const w=Math.round(width), h=Math.round(height);
  const lean=Math.round(Math.sin(t*12+seed)*w*.55);
  const curl=Math.round(Math.sin(t*19+seed*2)*w*.32);
  poly([[x-w,y],[x-w,y-h*.31],[x-w*.56,y-h*.48],[x-w*.36,y-h*.73],
    [x+lean,y-h],[x+lean+curl,y-h*.66],[x+w*.62,y-h*.48],[x+w,y-h*.27],[x+w,y]],'#b54a3d');
  poly([[x-w*.71,y],[x-w*.7,y-h*.30],[x-w*.35,y-h*.48],
    [x+lean*.72,y-h*.82],[x+lean*.77,y-h*.59],[x+w*.50,y-h*.39],[x+w*.65,y]],'#ed7840');
  poly([[x-w*.49,y],[x-w*.4,y-h*.24],[x+lean*.55,y-h*.60],
    [x+lean*.38+w*.3,y-h*.38],[x+w*.39,y-h*.14],[x+w*.36,y]],'#ffbb56');
  poly([[x-w*.25,y],[x-w*.2,y-h*.18],[x+lean*.34,y-h*.35],[x+w*.25,y-h*.11],[x+w*.24,y]],'#fff0a0');
}
function drawNezhaGroundFire(fire,c){
  const x=fire.x-c,y=432;
  const age=t-fire.at, fade=Math.min(1,(fire.until-t)/.65);
  const spread=heavenEase(age/.16);
  ctx.save();
  ctx.globalAlpha=Math.max(0,fade);
  glow(x,y-9,57,'#ff864857');
  rect(x-34,y-3,68,4,'#553a39');
  rect(x-29,y-2,58,2,'#f19050');
  for(let i=0;i<5;i++){
    const phase=(age*.55+i*.22)%1;
    const sx=x+(i-2)*11+Math.sin(t*4+i)*7;
    rect(sx-8,y-23-phase*39,15+i%2*5,4,'#62505254');
  }
  for(let i=-3;i<=3;i++){
    const h=(20+(3-Math.abs(i))*4+Math.sin(t*19+i*2)*6)*(.68+spread*.32);
    drawNezhaFlameTongue(x+i*9,y,6+(i%2===0?2:0),h,i+fire.x);
  }
  for(let i=0;i<9;i++){
    const life=(age*1.6+i*.17)%1;
    const px=x+(i%3-1)*18+Math.sin(i*4+life*3)*13;
    rect(px,y-9-life*46,2+(i%2),2,i%3?'#f69c52':'#ffe093');
  }
  if(age<.18){
    const splash=heavenEase(age/.18);
    const r=8+30*splash;
    poly([[x-r,y-1],[x-r*.62,y-7],[x,y-13],[x+r*.62,y-7],[x+r,y-1]],'#ffe7a1');
  }
  ctx.restore();
}
function drawNezhaBurn(c,burn=nezhaBurn){
  if(!burn)return;
  const x=player.x+12-c, y=player.y;
  glow(x,y+19,27,'#ff9a4c47');
  for(let i=0;i<4;i++){
    const side=i%2?1:-1;
    const px=x+side*(11+i%2*2)+Math.sin(t*14+i)*2;
    drawNezhaFlameTongue(px,y+31-i*6,3,11+Math.sin(t*19+i*1.7)*5,i);
  }
  for(let i=0;i<6;i++){
    const life=(t*2+i*.23)%1;
    rect(x+(i%2?1:-1)*(7+i)+Math.sin(t*8+i)*4,y+31-life*46,2,2,i%2?'#ffd98b':'#ef8b4b');
  }
}

let fourthLootSequence=false, fourthLootX=0;
function placeFourthLoot(){
  const ahead=player.x+12+player.face*118;
  return ahead>1360||ahead<80?player.x+12-player.face*118:ahead;
}
function startFourthLoot(savedX){
  if(progress.skills?.goldStaff&&progress.skills?.goldArmor){finishChapterFour();return;}
  nezhaBoss.hp=0;
  fourthComplete=false;
  fourthLootSequence=true;
  fourthLootX=Number.isFinite(savedX)?savedX:placeFourthLoot();
  $('heavenBossHud').hidden=true;
  $('heavenWarning').hidden=true;
  openFourthRoute();
}
function pickFourthLoot(){
  if(!nearFourth(fourthLootX,49)||transformedForm)return;
  progress.skills??={};
  if(!progress.skills.goldStaff){
    progress.skills.goldStaff=true;
    toast('已拾取 · 金箍棒攻击 +2');
    scatter(fourthLootX,362,40,['#fff0ad','#eab56c'],110);
    tone(660,.21);
    if(!progress.skills.goldArmor){
      fourthLootX=placeFourthLoot();
      chapterTwoQuest(fourthQuest());
      saveChapterFour();
      return;
    }
  }
  if(!progress.skills.goldArmor){
    progress.skills.goldArmor=true;
    maxHealth+=30;
    health=roundHealth(health+30);
    refreshHealth();
  }
  finishChapterFour();
}
function drawFourthLoot(c){
  const staff=!progress.skills?.goldStaff;
  const x=fourthLootX-c;
  const y=272+Math.sin(t*3.6)*7;
  glow(x,y,136,'#ffce765e');
  for(let i=0;i<16;i++){
    const angle=i*Math.PI/8+t*.48;
    const r=73+(i%3)*11;
    rect(x+Math.cos(angle)*r,y+Math.sin(angle)*r*.75,i%4===0?4:2,3,'#fff1b7');
  }
  if(staff){
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(.32);
    ctx.scale(2.2,2.2);
    drawStaffShaft(-43,86);
    ctx.restore();
  }else{
    poly([[x-36,y-25],[x-22,y-39],[x+23,y-39],[x+38,y-25],[x+29,y+43],[x-29,y+43]],'#5c4740');
    poly([[x-34,y-24],[x-20,y-36],[x+20,y-36],[x+34,y-24],[x+26,y+39],[x-26,y+39]],'#b97b47');
    poly([[x-29,y-29],[x-12,y-31],[x,y-18],[x+12,y-31],[x+29,y-29],
      [x+19,y+8],[x,y+20],[x-19,y+8]],'#ecc479');
    poly([[x-13,y-18],[x,y-6],[x+13,y-18],[x+10,y+4],[x,y+12],[x-10,y+4]],'#a65444');
    for(let i=0;i<3;i++)rect(x-24+i,y+20+i*6,48-i*2,3,'#f6d895');
    rect(x-17,y-64,34,18,'#d5a459');
    rect(x-13,y-69,26,8,'#f5d998');
    rect(x-16,y-47,32,4,'#f8db90');
  }
  drawBodhiLabel(staff?'金箍棒攻击 +2':'血量 +30',x,y-114);
  if(nearFourth(fourthLootX,49))drawBodhiLabel('[ E ] 拾取',x,y+103);
}


let nezhaFireBed;
function updateNezhaFireBed(active){
  const burning=active&&(nezhaBurn||nezhaFlames.some(fire=>Math.abs(fire.x-player.x)<500));
  if(burning&&!nezhaFireBed){
    const source=audio.createBufferSource();
    source.buffer=makeNoise();
    source.loop=true;
    const filter=audio.createBiquadFilter();
    filter.type='bandpass';
    filter.frequency.value=950;
    filter.Q.value=.64;
    nezhaFireBed=audio.createGain();
    nezhaFireBed.gain.value=0;
    source.connect(filter).connect(nezhaFireBed).connect(gameAudioOutput());
    source.start();
  }
  if(!nezhaFireBed)return;
  const flutter=.050+Math.sin(t*9.7)*.012+Math.sin(t*17.1)*.008;
  nezhaFireBed.gain.setTargetAtTime(burning?flutter:0,audio.currentTime,.075);
}

const groundThemes={
  stone:{top:'#9da677',middle:'#51654b',bottom:'#273d35',seam:'#334a40',rim:'#c6c78e',detail:'#809172'},
  field:{top:'#c2b07b',middle:'#657050',bottom:'#2a3d35',seam:'#465441',rim:'#e1cb95',detail:'#8f9a67'},
  jade:{top:'#a9cabc',middle:'#41676c',bottom:'#233e4d',seam:'#294e58',rim:'#d1e2ca',detail:'#729b96'},
  ember:{top:'#c08a72',middle:'#65464a',bottom:'#322a3a',seam:'#452e3b',rim:'#e3ab81',detail:'#9b655b'},
  timber:{top:'#d9b586',middle:'#8b684d',bottom:'#4c4037',seam:'#5f4b3b',rim:'#f0c995',detail:'#ad895f'}
};
function drawSurfaceFloor(floor,c,material){
  const {x:worldX,y,w}=floor;
  const x=worldX-c;
  if(x+w<0||x>W)return;
  const theme=groundThemes[material];
  const depth=chapter<=3?(material==='timber'?40:Math.max(112,H-y)):112;
  if(material==='field'||(material==='stone'&&outdoorWind()))drawWindGrass(x,y,w);
  rect(x,y,w,depth,lightGradient(0,y,0,y+depth,[[0,theme.top],[.09,theme.middle],[1,theme.bottom]]));
  rect(x,y,w,2,theme.rim);
  rect(x,y+7,w,2,theme.seam);
  if(chapter<=3&&material!=='timber'){
    for(let i=0;i<w-20;i+=37){
      const u=x+i, v=y+12+(i*17%31);
      if(u<-64||u>W)continue;
      const r=Math.min(36,w-i);
      poly([[u,v],[u+r,v+12],[u+r*.7,v+44],[u+r*.4,y+depth],[u+1,v+46]],theme.seam);
      poly([[u,v],[u+r,v+12],[u+8,v+17]],theme.detail);
      if(material==='stone'){
        rect(u,y+1,r,5,'#86ac52');
        for(let k=0;k<3;k++)rect(u+3+k*4,y+5,4,6+(i+k*7)%18,k===1?'#51793e':'#729541');
        if(i%3===0){rect(u+6,y-7,2,8,'#678439');rect(u+5,y-8,5,4,'#ffce64');}
      }
    }
  }
  const step=material==='timber'?70:46;
  const first=Math.max(0,Math.floor(-x/step)*step);
  const end=Math.min(w,W-x+step);
  for(let i=first;i<end;i+=step){
    const n=Math.floor((worldX+i)/step);
    const span=Math.min(step-4,w-i);
    if(span<9)continue;
    const px=x+i;
    const top=y+13+Math.abs(n*7%12);
    rect(px+2,top,span-2,2,theme.detail);
    rect(px+span-2,top+2,2,12+Math.abs(n%3)*4,theme.seam);
    rect(px+5,top+15,Math.min(16,span-5),2,theme.seam);
    if(depth>66){
      rect(px+5,y+39+Math.abs(n*11%13),Math.min(span-5,25),1,theme.detail);
      rect(px+2,y+65+Math.abs(n*3%20),Math.min(span-2,34),2,theme.seam);
    }
    if(material==='stone'||material==='field'){
      for(let j=0;j<4;j++){
        const dx=4+Math.abs((n*9+j*13)%(span-3));
        rect(px+dx,y+3+j%2,2,2,j%2?theme.detail:theme.rim);
      }
    }else if(material==='timber'){
      rect(px+6,top+8,Math.min(span-7,38),1,theme.seam);
      rect(px+span-8,top+5,2,2,theme.rim);
    }else if(material==='jade'){
      const sheen=.5+.5*Math.sin(t*1.7+n*.57);
      ctx.globalAlpha=.15+sheen*.25;
      rect(px+4,top+5,Math.min(span-4,26),2,theme.rim);
      ctx.globalAlpha=1;
    }else if(n%3===0){
      ctx.globalAlpha=.36+.18*Math.sin(t*2.2+n);
      rect(px+8,top+5,9,1,'#f1a276');
      ctx.globalAlpha=1;
    }
  }
}
function groundParticleMaterial(){
  if(chapter===7)return seventhPhase==='battle'?'cloud':'jade';
  if(chapter===2)return region==='hall'?'timber':'stone';
  if(chapter===3)return thirdScene==='palace'?'jade':thirdScene==='underworld'?'ember':'stone';
  if(chapter>=5)return ['duel','invasion'].includes(fifthScene)?'field':['gate','alchemyRoad'].includes(fifthScene)?'cloud':'jade';
  if(chapter===4)return fourthScene==='clouds'||fourthScene==='escape'?'cloud':
    fourthScene==='stable'?'timber':fourthScene==='cave'?'stone':'field';
  return null;
}
function emitGroundParticles(action){
  const surface=groundParticleMaterial();
  if(!surface)return;
  const theme=groundThemes[surface];
  const count=action==='slam'?23:action==='land'?12:action==='jump'?8:4;
  const airy=surface==='cloud'||surface==='jade'||surface==='ember';
  const floor=player.y+player.h;
  for(let i=0;i<count;i++){
    const side=action==='step'?-player.face:i%2?1:-1;
    const spread=action==='slam'?1.8:action==='step'?.63:1;
    const life=(airy?.42:.28)+Math.random()*.35;
    particles.push({
      x:player.x+12+side*(2+i%4*2),y:floor-2-i%2,
      vx:side*(18+Math.random()*65)*spread,vy:-(12+Math.random()*55)*spread,
      life,duration:life,size:1.5+Math.floor(Math.random()*4)*.6,surface,
      color:surface==='cloud'?'#ecf5e5':i%2?theme.rim:theme.detail,
      gravity:airy?surface==='ember'?17:31:195,groundY:airy?undefined:floor,
      rotation:(Math.random()-.5)*5
    });
  }
  if(particles.length>480)particles.splice(0,particles.length-480);
}
function drawGroundParticle(p,x,alpha){
  ctx.globalAlpha=alpha;
  const size=p.size, age=p.duration-p.life;
  if(p.surface==='cloud'){
    const s=size+age*8;
    ctx.globalAlpha=alpha*.66;
    rect(x-s,p.y,s*2.3,s*.7,p.color);
    rect(x-s*.45,p.y-s*.45,s*1.5,s*.55,'#f9f5d9');
  }else if(p.surface==='jade'){
    rect(x,p.y,size+2,1,'#d8f7e7');rect(x,p.y+size+1,size+2,1,'#90cbc8');
    rect(x-1,p.y+1,1,size,'#c3e8db');rect(x+size+2,p.y+1,1,size,'#91c8c4');
  }else if(p.surface==='ember'){
    ctx.globalAlpha=alpha*.33;rect(x-2,p.y-2,size+4,size+4,'#ef895c');
    ctx.globalAlpha=alpha;rect(x,p.y,size,1.5,'#ffbc77');
    rect(x-p.vx*.028,p.y-p.vy*.028,1,1,'#e88361');
  }else{
    const yaw=Math.sin(age*p.rotation+size);
    poly([[x-size,p.y],[x+yaw,p.y-size],[x+size,p.y+1],[x-size*.5,p.y+size*.65]],p.color);
  }
}

function emitPowerWaves(x,y){
  for(const dir of [-1,1])staffWaves.push({x,y,dir,left:1.18,damage:20,exactDamage:true,hits:new Set()});
}
function updateStaffWaves(dt){
  if(!staffWaves.length)return;
  const targets=staffTargets();
  for(let i=staffWaves.length-1;i>=0;i--){
    const wave=staffWaves[i];
    const before=wave.x;
    wave.x+=wave.dir*(wave.slash?640:445)*dt;
    wave.left-=dt;
    for(const target of targets){
      if(target.hp<=0||wave.hits.has(target)||Math.abs(target.y-wave.y)>38)continue;
      if(target.x<Math.min(before,wave.x)-22||target.x>Math.max(before,wave.x)+22)continue;
      wave.hits.add(target);
      hitEnemy(target,wave.damage??10,false,player,wave.exactDamage);
    }
    if(wave.left<=0)staffWaves.splice(i,1);
  }
}
function drawStaffWaves(camera){
  for(const wave of staffWaves){
    const {y,dir}=wave;
    const x=wave.x-camera;
    if(x<-55||x>W+55)continue;
    if(wave.slash){
      glow(x,y-21,47,'#ffe8af85');
      poly([[x-dir*14,y-60],[x+dir*7,y-47],[x+dir*20,y-23],
        [x+dir*12,y-3],[x-dir*14,y+10],[x-dir*1,y-17],[x+dir*2,y-33]],'#fbc36a');
      poly([[x-dir*8,y-53],[x+dir*12,y-26],[x+dir*8,y-10],[x-dir*7,y+2],[x+dir*3,y-24]],'#fff5d0');
      continue;
    }
    glow(x,y-10,38,'#ffe19a83');
    poly([[x-dir*52,y],[x-dir*18,y-8],[x+dir*8,y-32],[x+dir*25,y-22],
      [x+dir*31,y-5],[x+dir*19,y+2]],'#c9804b');
    poly([[x-dir*34,y],[x-dir*9,y-9],[x+dir*10,y-26],[x+dir*22,y-19],
      [x+dir*28,y-6],[x+dir*14,y]],'#ffdf8d');
    for(let i=0;i<6;i++){
      const age=(t*3+i*.18)%1;
      rect(x-dir*(10+age*47),y-2-age*(12+i%3*9),3+i%2,2,'#fff0ad');
    }
  }
  if(slamImpact?.giant&&t-slamImpact.at<.46){
    const age=(t-slamImpact.at)/.46;
    const x=slamImpact.x-camera, y=slamImpact.y;
    ctx.save();ctx.globalAlpha=1-age;
    const width=52+age*103;
    poly([[x-width,y],[x-19,y-5],[x,y-27+age*14],[x+23,y-5],[x+width,y]],'#ffe8ac');
    ctx.restore();
  }
}

let screenImpact=null;
function shakeOnImpact(x,strength,duration){
  const distance=Math.abs(x-(cam+W/2));
  const visible=1-Math.max(0,distance-W/2)/220;
  if(visible>0)screenImpact={at:t,strength:strength*visible,duration};
}
function applyImpactShake(){
  if(!screenImpact||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  const age=(t-screenImpact.at)/screenImpact.duration;
  if(age>=1)return;
  const power=screenImpact.strength*(1-age)*(1-age);
  rect(0,0,W,H,'#203932');
  ctx.translate(Math.round(Math.sin(age*39)*power),Math.round(Math.cos(age*33)*power*.73));
}
const combatClones=[];
function cloneRoute(){
  return chapter===7?seventhCourt:chapter===3?currentThirdRoute():chapter===4?fourthRoutes[fourthScene]:fifthRoutes[fifthScene];
}
const demonKings=[
  {name:'牛魔王',color:'#cf8064',skill:'裂地',reach:90},
  {name:'蛟魔王',color:'#70bfc0',skill:'水刃',reach:145},
  {name:'鹏魔王',color:'#e3b064',skill:'金羽',reach:170},
  {name:'狮驼王',color:'#dc915c',skill:'狮吼',reach:105},
  {name:'猕猴王',color:'#a896e1',skill:'急袭',reach:75},
  {name:'禺狨王',color:'#91c878',skill:'藤缠',reach:116}
];
function summonFloor(){
  const x=player.x+12;
  return cloneRoute().find(floor=>x>=floor.x&&x<=floor.x+floor.w&&floor.y>=player.y+player.h-4);
}
function unlockDemonSummon(){
  progress.skills??={};
  if(progress.skills.summon)return;
  progress.skills.summon=true;
  persistProgress();
  toast(document.body?.classList.contains('mobile-game')?
    '已解锁召唤 · 战斗中点「召唤」 · 7.0 灵气':
    '已解锁召唤 · 按 K · 7.0 灵气',5);
}
function canSummonDemons(){
  return !!progress.skills?.summon&&chapter>=3&&hasStaff&&mode==='play'&&!paused&&!playerFrozen()&&!transformedForm&&!slamActive&&
    !powerUpActive()&&!(chapter===4&&fourthLootSequence)&&(chapter<5||fifthCombat());
}
function castDemonSummon(){
  if(!canSummonDemons())return;
  if(combatClones.some(unit=>unit.hp>0&&unit.summoned)){toast('召唤的援军仍在场上');return;}
  if(energy<7){toast('召唤需要 7.0 灵气');return;}
  const floor=summonFloor();
  if(!floor){toast('靠近平台再召唤');return;}
  const choices=demonKings.slice();
  const kings=Array.from({length:2},()=>choices.splice(Math.floor(Math.random()*choices.length),1)[0]);
  energy-=7;
  renderEnergy();
  for(let i=0;i<9;i++){
    const king=kings[i-7];
    const x=Math.max(floor.x+7,Math.min(floor.x+floor.w-7,player.x+12+(i-4)*25));
    const hp=king?150:110;
    combatClones.push({x,y:floor.y,hp,maxHp:hp,damage:king?30:20,king,summoned:true,coat:1+i%4,
      vy:0,ground:true,face:player.face,landing:null,moving:false,attackAt:t-1,
      arrivedAt:t,nextAttack:t+.4+i*.09,skillAt:t+1.2+i*.13});
    scatter(x,floor.y-16,16,[king?.color??'#b3db9c','#ffe4a2','#fff4d2'],115);
  }
  chirp(135,375,.42,0,.17,'triangle');
  chirp(246,735,.35,.13,.13,'triangle');
  toast('召唤 · 七猴与'+kings.map(king=>king.name).join('、'));
  saveCurrentCheckpoint();
}
function useDemonKingSkill(unit,target,enemies){
  const king=unit.king;
  unit.skillAt=t+4.1;
  unit.effect={x:target.x,y:target.y,at:t};
  const type=demonKings.indexOf(king);
  const nearby=enemies.filter(enemy=>enemy!==target&&enemy.hp>0&&Math.abs(enemy.x-target.x)<105&&Math.abs(enemy.y-target.y)<44&&allyCanHit(enemy));
  const damage=[12,16,19,10,24,8][type];
  hitEnemy(target,damage,false,unit);
  if(type===0||type===3)for(const enemy of nearby)hitEnemy(enemy,damage,false,unit);
  if((type===3||type===5)&&!isCombatBoss(target))target.boundUntil=t+(type===5?1.7:.65);
  if(type===4)unit.x+=(target.x-unit.x)*.35;
  scatter(target.x,target.y-19,27,[king.color,'#fff2c1'],135);
  chirp([105,355,670,162,485,265][type],[46,810,1120,62,335,530][type],.29,0,.13,'triangle');
}
function allyCanHit(target){
  if(target.id==='seven-lingguan')return chapter===7&&seventhPhase==='battle'&&seventhRingAt===null&&target.engaged&&seventhEnemies.slice(0,-1).every(enemy=>enemy.hp<=0);
  return invasionEnemies.includes(target)?fifthScene==='invasion'&&mode==='play':!isCombatBoss(target)||!$('heavenBossHud').hidden;
}
function clonesAllowed(){return !(chapter===4&&['escape','giant'].includes(fourthScene));}
function castCombatClones(){
  if(!clonesAllowed()){toast('此战无法使用分身术');return;}
  if(!hasGiantStaffSkill()||mode!=='play'||paused||playerFrozen()||transformedForm||slamActive||(chapter===4&&fourthLootSequence)||(chapter>=5&&!fifthCombat()))return;
  if(combatClones.some(clone=>clone.hp>0&&!clone.summoned)){toast('分身仍在场上。');return;}
  if(energy<3){toast('分身术需要 3 点灵气。');return;}
  const route=cloneRoute();
  const px=player.x+12;
  const floor=route.find(p=>px>=p.x&&px<=p.x+p.w&&p.y>=player.y+player.h-4);
  if(!floor){toast('靠近平台再召唤分身。');return;}
  energy-=3;
  renderEnergy();
  for(const [i,offset] of [-56,-28,0,28,56].entries()){
    const x=Math.max(floor.x+8,Math.min(floor.x+floor.w-8,px+offset));
    combatClones.push({x,y:floor.y,hp:70,vy:0,ground:true,face:player.face,
      landing:null,moving:false,attackAt:t-1,nextAttack:t+i*.14});
    scatter(x,floor.y-16,21,['#a5dcbf','#e4f2c8','#f8e2a1'],80);
  }
  chirp(272,680,.36,0,.15,'triangle');
  toast('分身术 · 五只猴子');
  saveCurrentCheckpoint();
}
function updateCombatClones(dt){
  if(!combatClones.length)return;
  const route=cloneRoute();
  const enemies=staffTargets().filter(enemy=>enemy.hp>0&&(chapter!==7||allyCanHit(enemy)));
  for(let i=combatClones.length-1;i>=0;i--){
    const clone=combatClones[i];
    if(clone.hp<=0||clone.y>590){combatClones.splice(i,1);continue;}
    let target=null, closest=Infinity;
    for(const enemy of enemies){
      if(enemy.hp<=0)continue;
      const distance=Math.hypot(enemy.x-clone.x,enemy.y-clone.y);
      if(distance<closest){closest=distance;target=enemy;}
    }
    clone.target=target;
    const tx=target?.x??player.x+12+(i-1)*30;
    const ty=target?.y??player.y+player.h;
    const gap=tx-clone.x;
    if(gap)clone.face=Math.sign(gap);
    const inReach=target&&Math.abs(gap)<=53&&Math.abs(ty-clone.y)<=44;
    if(target&&allyCanHit(target)){
      if(inReach&&t>=clone.nextAttack){
        clone.attackAt=t;
        clone.nextAttack=t+.8;
        hitEnemy(target,clone.damage??10,false,clone);
      }
      if(clone.king&&target.hp>0&&Math.abs(gap)<=clone.king.reach&&Math.abs(ty-clone.y)<62&&t>=clone.skillAt){
        useDemonKingSkill(clone,target,enemies);
      }
    }
    let destination=clone.landing??tx;
    if(clone.ground&&!inReach){
      const floor=route.find(p=>clone.x>=p.x&&clone.x<=p.x+p.w&&Math.abs(clone.y-p.y)<2);
      if(floor&&!(tx>=floor.x+3&&tx<=floor.x+floor.w-3)){
        const edge=clone.face>0?floor.x+floor.w:floor.x;
        const other=route.filter(p=>p!==floor&&(clone.face>0?p.x>=edge-1:p.x+p.w<=edge+1))
          .sort((a,b)=>clone.face>0?a.x-b.x:(b.x+b.w)-(a.x+a.w))[0];
        const rim=edge-clone.face*10;
        destination=rim;
        if(other&&Math.abs(rim-clone.x)<6){
          const landing=clone.face>0?other.x+16:other.x+other.w-16;
          if(Math.abs(landing-rim)<=206&&floor.y-other.y<=93){
            clone.ground=false;
            clone.vy=-505;
            clone.landing=destination=landing;
          }
        }
      }
    }
    const dx=destination-clone.x;
    const speed=clone.landing!==null?270:200;
    const travel=inReach&&clone.landing===null?0:Math.sign(dx)*Math.min(Math.abs(dx),speed*dt);
    clone.x+=travel;
    clone.moving=Math.abs(travel)>.02;
    const oldY=clone.y;
    clone.vy+=1170*dt;
    clone.y+=clone.vy*dt;
    clone.ground=false;
    if(clone.vy>=0){
      let landed=Infinity;
      for(const floor of route){
        if(clone.x>=floor.x&&clone.x<=floor.x+floor.w&&oldY<=floor.y+3&&clone.y>=floor.y)landed=Math.min(landed,floor.y);
      }
      if(Number.isFinite(landed)){
        clone.y=landed;
        clone.vy=0;
        clone.ground=true;
        clone.landing=null;
      }
    }
  }
}
function closestEnemyVictim(demon){
  let nearest=null, best=transformedForm?.id==='fly'?Infinity:Math.hypot(player.x+12-demon.x,player.y+34-demon.y);
  for(const clone of combatClones){
    if(clone.hp<=0)continue;
    const distance=Math.hypot(clone.x-demon.x,clone.y-demon.y);
    if(distance<best){nearest=clone;best=distance;}
  }
  return nearest;
}
function damageCombatClone(clone,amount,reduce=true){
  if(clone.hp<=0)return;
  clone.hp=Math.max(0,roundHealth(clone.hp-amount*(reduce ? .95 : 1)));
  scatter(clone.x,clone.y-19,clone.hp?7:25,['#c0e9d5','#f2e5a4'],70);
}
function damageClonesNear(x,radius,floor,amount){
  for(const clone of combatClones)if(Math.abs(clone.x-x)<radius&&clone.y>floor)damageCombatClone(clone,amount);
}
function drawCombatClones(c){
  for(const clone of combatClones){
    if(clone.hp<=0)continue;
    const x=clone.x-c,y=clone.y;
    ctx.save();
    if(clone.king){
      drawSummonedKing(clone,x,y,c);
      ctx.restore();
      continue;
    }
    ctx.globalAlpha=clone.summoned?1:.77;
    glow(x,y-15,28,'#b6ecd24a');
    const coat=clone.coat??0;
    sevenAt(x,y,.84,clone.face);
    monkey(0,coat?-36:-33,1,clone.ground&&clone.moving,1,false,!clone.summoned,{troop:coat,air:clone.ground?0:-.6});
    const age=t-clone.attackAt;
    drawHeldStaff(age<.28?-.82+age*7:.21);
    ctx.restore();
    ctx.restore();
    const barY=y-(!clone.summoned&&!armorConfiscated?60:44);
    rect(x-13,barY,26,3,'#314848');
    rect(x-13,barY,26*clone.hp/(clone.maxHp??70),3,'#a2e2c1');
  }
}

function drawSummonedKing(unit,x,y,c){
  const king=unit.king, type=demonKings.indexOf(king);
  const arrival=(t-unit.arrivedAt)/.55;
  if(arrival<1)drawBossImpactRing(x,y,unit.arrivedAt,54,king.color);
  const effect=unit.effect;
  if(effect&&t-effect.at<.48){
    const aim=effect.x-c, age=(t-effect.at)/.48;
    drawBossImpactRing(aim,effect.y,effect.at,63,king.color);
    glow(aim,effect.y-26,54,king.color+'55');
    for(let i=0;i<7;i++){
      const angle=i*.9+t*6, reach=12+age*49;
      const px=aim+Math.cos(angle)*reach, py=effect.y-23+Math.sin(angle)*reach*.56;
      poly([[px-4,py+3],[px,py-9],[px+5,py+2]],king.color);
    }
  }
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(unit.face*1.22,1.22);
  const step=unit.moving?Math.sin(t*17)*5:0;
  poly([[-12,-35],[-26,-31],[-30,-5],[-12,-13],[4,-29]],king.color);
  for(const side of [-1,1]){
    const boot=side*(7+step);
    rect(boot-4,-15,8,15,'#37424b');
    rect(boot-4,-3,9,3,'#d8b378');
  }
  poly([[-16,-11],[-13,-38],[0,-45],[14,-36],[17,-12]],'#263746');
  poly([[-11,-14],[-9,-35],[0,-40],[10,-34],[12,-14]],king.color);
  for(let i=0;i<4;i++)rect(-8,-30+i*4,17,1,'#ffe4a1');
  poly([[-12,-44],[-11,-55],[0,-59],[10,-54],[13,-43],[3,-37]],'#ab7e65');
  const crest=[[-21,-63],[-14,-69],[-22,-56],[-18,-60],[-13,-64],[-14,-67]][type];
  poly([[-11,-50],crest,[-3,-58],[0,-70+type%3*4],[5,-58],[17,-64],[10,-50]],king.color);
  rect(3,-50,5,2,'#fff3ad');
  ctx.save();
  ctx.translate(13,-25);
  const swing=heavenEase((t-unit.attackAt)/.3);
  ctx.rotate((t-unit.attackAt)<.3?-1.25+swing*2.3:.3);
  rect(-2,-34,4,43,'#865c48');
  poly([[-3,-31],[-7,-43],[2,-54],[8,-43],[4,-31]],king.color);
  ctx.restore();
  ctx.restore();
  rect(x-18,y-80,36,3,'#283947');
  rect(x-18,y-80,36*unit.hp/unit.maxHp,3,king.color);
}
function drawTigerBody(moving,bite=null){
  const stride=moving?Math.round(Math.sin(t*19)*6):0;
  const tail=Math.sin(t*6)*4;
  const orange='#d88b43', amber='#f0b467', ink='#4c342e', pale='#f4d8a7';
  poly([[-28,-13],[-40,-18-tail],[-45,-29-tail],[-43,-33-tail],[-39,-32-tail],
    [-35,-22-tail],[-25,-18]],orange);
  rect(-44,-31-tail,5,5,ink);rect(-38,-22-tail,5,4,ink);
  rect(-21,-12,7,9,'#a96843');rect(16,-12,7,9,'#a96843');
  poly([[-28,-8],[-27,-21],[-20,-30],[-6,-34],[17,-31],[26,-24],[23,-12],[13,-7],[-10,-7]],ink);
  poly([[-26,-11],[-25,-21],[-18,-28],[-6,-31],[17,-29],[23,-22],[21,-13],[11,-10]],orange);
  poly([[-23,-22],[-15,-28],[-5,-30],[15,-28],[22,-23],[9,-24],[-5,-26],[-16,-24]],amber);
  poly([[-22,-17],[-10,-13],[6,-12],[18,-16],[15,-10],[-12,-9]],pale);
  for(const stripe of [-19,-9,2,13]){
    poly([[stripe,-28],[stripe+5,-29],[stripe+1,-22],[stripe+3,-18],[stripe-2,-21]],ink);
  }
  for(const x of [-23+stride,13-stride]){
    poly([[x-2,-13],[x+9,-14],[x+7,-7],[x+10,-3],[x+10,0],[x-3,0],[x-3,-5]],ink);
    rect(x,-13,7,9,orange);rect(x,-10,6,2,ink);
    rect(x-1,-4,10,3,pale);rect(x+3,-3,1,2,'#af825d');
  }
  ctx.save();
  const jaw=bite===null?0:Math.sin(Math.PI*Math.min(1,bite/.42))*9;
  if(bite!==null){ctx.translate(2*Math.sin(bite*Math.PI),-2*Math.sin(bite*Math.PI));}
  rect(16,-38,7,8,ink);rect(28,-38,7,9,ink);
  rect(18,-36,3,4,'#d98f72');rect(30,-36,3,4,'#d98f72');
  poly([[13,-31],[21,-34],[34,-33],[39,-25],[38,-14],[31,-9],[18,-12],[13,-20]],ink);
  poly([[16,-30],[22,-32],[32,-31],[36,-25],[36,-17],[29,-12],[20,-15],[16,-22]],amber);
  rect(17,-26,7,3,ink);rect(28,-28,7,3,ink);
  rect(25,-24,4,3,'#fff1a2');rect(27,-24,2,3,ink);
  rect(29,-20,9,5,pale);rect(36,-19,4,3,ink);
  if(jaw>0){
    poly([[29,-15],[39,-15],[38,-11+jaw],[29,-12+jaw]],'#653337');
    poly([[31,-15],[33,-15],[32,-11]],'#fff4d3');
    poly([[36,-15],[38,-15],[37,-10]],'#fff4d3');
    rect(30,-12+jaw,9,3,pale);rect(31,-13+jaw,6,1,'#d98e82');
  }else{
    rect(29,-15,10,3,pale);rect(32,-15,7,1,ink);rect(34,-14,2,2,'#fff4d3');
  }
  ctx.restore();
  if(moving){
    ctx.globalAlpha=.45;
    rect(-48,-14,9,2,'#f0bc75');rect(-55,-8,12,2,'#e6ab62');
    ctx.globalAlpha=1;
  }
}

const fifthRoutes={
  garden:[{x:0,y:430,w:470},{x:527,y:402,w:227},{x:808,y:430,w:554}],
  banquet:[{x:0,y:430,w:1010}],
  alchemyRoad:[{x:0,y:430,w:248},{x:309,y:404,w:132},{x:505,y:370,w:155},
    {x:726,y:402,w:144},{x:938,y:430,w:326}],
  alchemy:[{x:0,y:430,w:1040}],
  gate:[{x:0,y:430,w:290},{x:345,y:392,w:220},{x:620,y:422,w:212},{x:885,y:430,w:447}],
  invasion:[{x:0,y:432,w:1430}],
  duel:[{x:0,y:432,w:1430}],
  furnace:[{x:0,y:430,w:960}]
};
const erlangHorseEnabled=!document.body?.classList.contains('mobile-game');
const erlangTitle='二郎显圣真君';
const erlangName=erlangHorseEnabled?erlangTitle:'二郎神';
const fifthAreas={invasion:'花果山 · 天庭来战',garden:'天宫 · 蟠桃园',banquet:'瑶池 · 蟠桃会',alchemyRoad:'天宫 · 兜率宫云阶',alchemy:'兜率宫 · 丹房',gate:'天宫 · 南天门',duel:'南天门外 · '+erlangName,furnace:'兜率宫 · 八卦炉'};
const fifthTrailPeaches={
  garden:[[145,398],[573,370],[1108,398]],
  banquet:[[165,398],[365,398],[824,398]],
  alchemyRoad:[[168,398],[378,370],[776,370],[1040,398]],
  alchemy:[[205,398],[735,398],[850,398]],
  gate:[[165,398],[455,360],[726,390],[1045,398]],
  duel:[[224,400],[708,400],[1160,400]]
};
let fifthTrailTaken=new Set();
const orchardPeaches=[{x:253,y:430},{x:636,y:402},{x:955,y:430}];
const FIFTH_GATE_X=1244, YAOCHI_ENTRY_X=1275, YAOCHI_EXIT_X=918;
const ALCHEMY_ENTRY_X=1152, ALCHEMY_EXIT_X=950;
const goldenElixirs=[488,560,632];
const banquetPosts=[
  {id:'banquet-fire',x:653,kind:'flame',maxHp:65,damage:20},
  {id:'banquet-thunder',x:749,kind:'thunder',maxHp:80,damage:25,armor:.10},
  {id:'banquet-ice',x:849,kind:'ice',maxHp:70,damage:20},
  {id:'banquet-fire-east',x:895,kind:'flame',maxHp:65,damage:20},
  {id:'banquet-thunder-east',x:960,kind:'thunder',maxHp:80,damage:25,armor:.10}
];
const ERLANG_HP=500, ERLANG_CLONE_REACH=43;
const ERLANG_SLAM_REACH={normal:92,giant:147};
const erlangMelee=['slash','thrust','slam'];
const erlangCombo=['summon',...erlangMelee,'grow','tiger',...(erlangHorseEnabled?['horse']:[]),'clones','laser'];
let fifthScene='garden', fifthIntro=false, fifthPeaches=new Set(), drankWine=false, eatenElixirs=new Set(), fifthComplete=false;
let woodBoundUntil=0, woodCages=[];
let banquetGuards=[], frozenUntil=0, orchardEncounter=false, orchardBindingAt=-Infinity;
let erlangBoss=null, erlangRetinue=[], erlangCapture=null;
let erlangStunUntil=0;

const armyGroups=[
  {name:'九曜星官',hp:90,count:9},
  {name:'二十八星宿',hp:20,count:28},
  {name:'四大天王',hp:250,count:4}
];
const armyNames=[
  '日曜 月曜 火曜 水曜 木曜 金曜 土曜 罗睺 计都',
  '角木蛟 亢金龙 氐土貉 房日兔 心月狐 尾火虎 箕水豹 斗木獬 牛金牛 女土蝠 虚日鼠 危月燕 室火猪 壁水貐 奎木狼 娄金狗 胃土雉 昴日鸡 毕月乌 觜火猴 参水猿 井木犴 鬼金羊 柳土獐 星日马 张月鹿 翼火蛇 轸水蚓',
  '持国天王 增长天王 广目天王 多闻天王'
];
const armyWeapons='剑 刀 枪 戟 锤 双剑 钩 鞭 弓 叉 长剑 棍 斧 钩 双戟 锏 链锤 钩镰 环刃 大刀 弓 枪 铁尺 铁扇 铜杖 月刃 禅杖 钺'.split(' ');
const armyTechniques=['突进','落雷','震地','飞焰','交叉雷','回旋刃','跃斩','冰棱'];
const armyRoster=armyNames.flatMap((names,group)=>names.split(' ').map((name,index)=>{
  const king=group===2;
  return {
    name,group,index,maxHp:armyGroups[group].hp,
    weapon:king?['琵琶','宝剑','赤龙','宝伞'][index]:armyWeapons[index],
    technique:king?['琵琶音浪','宝剑断岳','赤龙喷焰','宝伞落雷'][index]:
      name+' · '+armyTechniques[(index+group*2)%8],
    pattern:king?[5,2,3,4][index]:(index+group*2)%8,
    variant:index+group*9,
    damage:king?[52,65,58,60][index]:group===0?(26+index%4*3)*.9:(21+index%5*3)*.9,
    color:king?['#8a7460','#537b79','#936653','#677393'][index]:['#a56a48','#647e95','#92594e','#4f7e83','#6e825c','#a88a55','#857061','#766080','#57647f'][index%9]
  };
}));
const mansionRewards=[{x:510,name:"巨化卷轴"},{x:630,name:"生命上限 +40"}];
let mansionLoot=false, mansionClaimed=new Set(), sixthIntro=false;
let armyIndex=0, invasionEnemies=[], defeatedStars=new Set();
let armyFootmen=[], armyArrows=[], defeatedFootmen=new Set();
function armyGroupIndex(){return armyRoster[armyIndex].group;}
function spawnArmyBoss(){
  const group=armyGroupIndex();
  const entries=group===0?armyRoster.slice(0,9):group===1?armyRoster.slice(9,37):armyRoster.slice(37);
  invasionEnemies=entries.map(entry=>({...entry,id:'army-'+group+'-'+entry.index,
    x:group<2?250+entry.index*(group===0?112:35):485+entry.index*218,y:432,
    hp:defeatedStars.has(armyIndex+entry.index)?0:entry.maxHp,dir:-1,
    next:t+1.15+(group<2?entry.index*.19:entry.index*.61),move:null,walkPhase:0}));
  armyArrows=[];
  armyFootmen=group<2?Array.from({length:10},(_,index)=>({
    id:'army-foot-'+index,kind:'army-foot',index,x:1020+index*37,y:432,dir:-1,
    weapon:['刀','枪','剑','戟'][index%4],hp:defeatedFootmen.has(group*10+index)?0:80,
    maxHp:80,damage:20,group,color:'#657777',variant:index,move:null,walkPhase:0,next:t+1.4+index*.2
  })):[];
}

function updateArmyHud(){
  const groupIndex=armyGroupIndex(), group=armyGroups[groupIndex];
  $('armyBossHud').hidden=true;
  const values=invasionEnemies.map(enemy=>enemy.hp);
  $('armyBossTitle').textContent=group.name+' · 剩余 '+values.filter(hp=>hp>0).length+'/'+group.count;
  const segments=$('armyBossSegments');
  const revision=groupIndex+':'+values.join(',');
  if(segments.dataset?.revision===revision)return;
  if(segments.dataset)segments.dataset.revision=revision;
  segments.setAttribute?.('aria-label',group.name+' '+values.join('、'));
  segments.innerHTML=values.map(hp=>'<span><i style="width:'+100*hp/group.hp+'%"></i></span>').join('');
}
function updateArmyBattle(dt){
  if(mansionLoot)return;
  updateArmyHud();
  updateGroundWaves(dt);
  heavenBolts=heavenBolts.filter(bolt=>t-bolt.at<.32);
  if(health<=0){
    armyArrows=[];
    for(const boss of invasionEnemies.concat(armyFootmen)){boss.move=null;boss.vortex=null;boss.next=t+2+boss.index*.17;}
    $('heavenWarning').hidden=true;
    loseLife(fifthRoutes.invasion);
    return;
  }
  const group=armyGroupIndex();
  updateArmyArrows(dt);
  for(const boss of invasionEnemies.concat(armyFootmen)){
    if(boss.hp>0){updateKingVortex(boss,dt);updateArmyFighter(boss,dt);continue;}
    boss.vortex=null;
    if(boss.defeatAt!==undefined)continue;
    boss.defeatAt=t;
    boss.move=null;
    if(boss.kind==='army-foot'){
      defeatedFootmen.add(group*10+boss.index);
      saveChapterFive();
    }else{
      scatter(boss.x,395,40,['#e8cb91',boss.color,'#f4f6cf'],145);
      defeatedStars.add(armyIndex+boss.index);saveChapterFive();
    }
  }
  const casting=invasionEnemies.find(boss=>boss.move&&!boss.move.hit&&!boss.move.basic);
  if(casting){
    const move=casting.move;
    showErlangWarning('⚠ '+(move.skill?.name??casting.technique)+' · '+Math.max(0,move.hitAt-t).toFixed(1)+' 秒');
  }else $('heavenWarning').hidden=true;
  if(invasionEnemies.every(boss=>boss.hp<=0&&t-boss.defeatAt>=.6)&&armyFootmen.every(guard=>guard.hp<=0)){
    if(group===2){
      $('armyBossHud').hidden=true;
      skyDialogue([
        ['victory','花果山','四大天王败退，余下天兵也收阵回天。'],
        ['victory','孙悟空','孩儿们，守好洞门。天庭若再来，老孙就在这里等着！'],
        ['recommend','凌霄宝殿','败报传到殿上。观音菩萨听罢，向玉帝进了一言。']
      ],finishArmyChapter);
      return;
    }
    if(group===1){
      mansionClaimed=claimedMansionRewards();
      mansionLoot=true;
      checkpoint=455;
      groundWaves=[];
      armyArrows=[];
      heavenBolts=[];
      $('armyBossHud').hidden=true;
      if(mansionClaimed.size===2)finishMansionRewards();
      else chapterTwoQuest(fifthQuest());
      saveChapterFive();
      return;
    }
    armyIndex=9;
    $('armyBossHud').hidden=true;
    chapterTwoDialogue([
        ['老猴 · 水帘洞口','大王，九曜已退，可山外又响起四方战鼓。孩儿们已退到洞里。'],
        ['二十八星宿 · 花果山','我等从四方列阵，一齐下山。天兵随后，守住各处山路！'],
        {q:'九曜退下后，哪一批天将从四方列阵？',a:['四大天王','二十八星宿','二郎真君'],right:1,why:'九曜退下后，二十八星宿从四方列阵，天兵跟在他们身后。'}
    ],()=>{spawnArmyBoss();showFifthRoute();});
    return;
  }
}
const kingSkills=[
  [{name:'琵琶音浪',pattern:5},{name:'断弦回声',pattern:4}],
  [{name:'巨剑坠渊',pattern:2,vortex:true},{name:'剑气连斩',pattern:4}],
  [{name:'赤龙喷焰',pattern:3},{name:'赤龙盘火',pattern:5}],
  [{name:'宝伞落雷',pattern:4},{name:'宝伞寒阵',pattern:7}]
];
function playKingRelic(boss,impact=false){
  const note=[196,138,92,392][boss.index];
  if(impact){
    chirp(note*.5,37,.37,.022,.13,'triangle');
    for(let i=0;i<3;i++)noiseHit(.06+i*.035,.075,4200-i*830,170,.027+i*.053);
  }
  const pitch=impact?[1.5,.38,.48,2.8][boss.index]:1.35;
  chirp(note,note*pitch,impact?.46:.31,0,.16,'triangle');
  noiseHit(impact?.38:.18,impact?.26:.11,[2200,5400,3100,6800][boss.index],240);
  if(boss.index===0)chirp(294,392,.25,.08,.12,'triangle');
}
function updateArmyFighter(boss,dt){
  if(enemyBound(boss))return;
  const px=player.x+12;
  const archer=boss.weapon==='弓';
  const footman=boss.kind==='army-foot';
  if(!boss.move){
    const gap=px-boss.x;
    boss.dir=Math.sign(gap)||boss.dir;
    if(boss.group<2&&!footman){
      const squadSize=boss.group===0?3:4;
      const squadCount=Math.ceil(armyGroups[boss.group].count/squadSize);
      const active=Math.floor(t/4.5)%squadCount;
      const squad=Math.floor(boss.index/squadSize);
      const livingSquad=invasionEnemies.some(unit=>unit.hp>0&&Math.floor(unit.index/squadSize)===active);
      if(livingSquad&&squad!==active){
        const flank=boss.index%2?-1:1;
        const formation=Math.max(45,Math.min(1385,px+flank*(230+Math.floor(boss.index/2)%5*35)));
        const travel=Math.sign(formation-boss.x)*Math.min(Math.abs(formation-boss.x),dt*95);
        boss.x+=travel;boss.walkPhase+=Math.abs(travel)*.16;
        return;
      }
    }
    const melee=footman||(boss.basicNext??true);
    const stop=archer?245:melee?(boss.group===2?122:48):135;
    const step=Math.min(Math.max(0,Math.abs(gap)-stop),dt*(boss.group===2?78:137));
    boss.x+=boss.dir*step;
    if(boss.group<2){
      for(const ally of invasionEnemies.concat(armyFootmen)){
        if(ally===boss||ally.hp<=0)continue;
        const separation=boss.x-ally.x;
        if(Math.abs(separation)<24)boss.x+=(Math.sign(separation)||1)*dt*28;
      }
      boss.x=Math.max(24,Math.min(1406,boss.x));
    }
    boss.walkPhase+=step*.16;
    if(t<boss.next||Math.abs(gap)>(archer?370:melee?stop+15:360))return;
    const pattern=boss.pattern;
    const warning=melee?(boss.group===2?.49:.31):.78+(boss.variant%4)*.09+(boss.group===2?.28:0);
    boss.basicNext=!melee;
    boss.walkPhase=0;
    boss.move={at:t,hitAt:t+warning,end:t+warning+.43,from:boss.x,
      aim:melee?boss.x+boss.dir*(boss.group===2?102:43):Math.max(40,Math.min(1390,px)),dir:boss.dir,hit:false,basic:melee,arrow:archer&&melee};
    if(!melee&&boss.group===2){
      boss.move.skill=kingSkills[boss.index][(boss.skillTurn??0)%2];
      boss.skillTurn=(boss.skillTurn??0)+1;
      playKingRelic(boss);
    }else if(!melee)playErlangSkillCue(pattern===1||pattern===4?'clones':pattern===3?'tiger':'slam',false);
  }
  const move=boss.move, pattern=move.basic?-1:(move.skill?.pattern??boss.pattern);
  const pipa=boss.group===2&&boss.index===0&&!!move.skill;
  if(!move.hit){
    if(pattern===0||pattern===6||move.skill?.vortex){
      const charge=heavenEase((t-move.at)/(move.hitAt-move.at)*2-1);
      boss.x=move.from+(move.aim-move.from)*charge;
    }
    if(t<move.hitAt)return;
    move.hit=true;
    if(move.arrow){
      const from=boss.x+move.dir*23, y=399;
      const dx=px-from, dy=player.y+17-y;
      const length=Math.hypot(dx,dy)||1;
      armyArrows.push({x:from,y,vx:dx/length*530,vy:dy/length*530,until:t+1.1,damage:18});
      noiseHit(.17,.18,4400,590);
    }
    const centers=move.arrow||pipa?[]:armyStrikeCenters(boss,move);
    const radius=armyStrikeRadius(boss,move);
    if(pattern===0||pattern===6||move.skill?.vortex)boss.x=move.aim;
    if(move.skill?.vortex){
      boss.vortex={x:move.aim,until:t+2.8,next:t+.42};
      chirp(155,36,.8,0,.2,'sawtooth');
      noiseHit(.62,.22,2300,80);
    }
    const damage=footman?20:move.basic?Math.round(boss.damage*.78):boss.damage;
    for(const x of centers){
      if(Math.abs(px-x)<=radius&&player.y+player.h>(pattern===2?400:355))heavenPlayerHit(damage);
      damageClonesNear(x,radius,pattern===2?400:355,damage);
      scatter(x,423,boss.group===2?38:20,[boss.color,'#f9d49c','#d6e7f0'],135);
    }
    if((pattern===1||pattern===4)&&!(boss.group===2&&boss.index<3))strikeHeavenLightning(centers);
    if(pipa){
      emitPipaWaves(boss,move);
    }else if(move.skill){
      playKingRelic(boss,true);
      const color=['#ffe3aa','#d9efff','#ff945a','#c2b7ff'][boss.index];
      for(const x of centers)scatter(x,405,26,[color,'#fff1c7',boss.color],147);
    }
    if(pattern===7){
      for(const x of centers)scatter(x,415,26,['#d8f7ff','#83b5d2','#f3fcff'],108);
      chirp(1280,410,.24,0,.13,'triangle');
      noiseHit(.21,.13,5500,850);
    }
    if(!pipa&&!move.skill?.vortex&&(pattern===2||pattern===5))emitGroundWaves(move.aim,432,boss.group===2?30:15);
    if(pipa){
      scatter(boss.x+boss.dir*38,356,36,['#ffe7a2','#eab580','#fff4d2'],100);
    }else if(!move.basic){
      shakeOnImpact(move.aim,boss.group===2?10:4,.25);
      playBossGroundImpact(boss.group===2?'giant-axe':'heaven');
    }else if(!move.arrow)playEnemyStrike('soldier');
  }
  if(t>=move.end){
    boss.move=null;
    boss.next=t+(boss.group===2?1.45:1.02);
  }
}
function emitPipaWaves(boss,move){
  const echo=move.skill.pattern===4;
  const notes=echo?[392,262]:[262,330,392,523,659];
  notes.forEach((note,index)=>{
    const delay=index*.065;
    chirp(note,note*.985,.28,delay,.18,'triangle');
    chirp(note*2,note*1.97,.09,delay,.06);
    noiseHit(.046,.055,5100,940,delay);
  });
  const directions=echo?[-1,1]:Array(5).fill(boss.dir);
  directions.forEach((dir,index)=>{
    const x=boss.x+dir*(echo?24:28);
    groundWaves.push({x,y:432,dir,edge:dir<0?-45:1475,hit:false,at:t,
      starts:t+(echo?0:index*.115),damage:echo?boss.damage:Math.round(boss.damage*.56),
      reach:echo?36:23,pipa:echo?'echo':'note'});
  });
}
function armyStrikeCenters(boss,move){
  const spacing=51+boss.variant*2;
  if(move.basic)return [move.aim];
  if(boss.group===2&&boss.index===0)return move.skill?.pattern===4?
    [boss.x-85,boss.x+85]:[boss.x+boss.dir*92];
  switch(move.skill?.pattern??boss.pattern){
    case 1:return [move.aim];
    case 4:return [move.aim-spacing,move.aim,move.aim+spacing];
    case 3:return [move.aim-spacing*.6,move.aim+spacing*.6];
    case 5:return [move.aim-spacing,move.aim+spacing];
    default:return [move.aim];
  }
}
function armyStrikeRadius(boss,move){
  if(move.basic)return boss.group===2?108:48;
  return [68,27,104,53,25,54,82,58][move.skill?.pattern??boss.pattern]+boss.variant%4*4+(boss.group===2?19:0);
}
function updateArmyArrows(dt){
  armyArrows=armyArrows.filter(arrow=>{
    if(t>=arrow.until)return false;
    const oldX=arrow.x;
    arrow.x+=arrow.vx*dt;
    arrow.y+=arrow.vy*dt;
    const crosses=x=>x>=Math.min(oldX,arrow.x)-12&&x<=Math.max(oldX,arrow.x)+12;
    if(crosses(player.x+12)&&Math.abs(player.y+17-arrow.y)<19){
      heavenPlayerHit(arrow.damage);
      return false;
    }
    const clone=combatClones.find(unit=>unit.hp>0&&crosses(unit.x)&&Math.abs(unit.y-17-arrow.y)<19);
    if(clone){damageCombatClone(clone,arrow.damage);return false;}
    return arrow.y<432;
  });
}
function drawArmyBattle(c){
  drawGroundWaves(c);
  drawHeavenGuardSpells(c);
  for(const guard of armyFootmen)if(guard.hp>0)drawArmyFighter(guard,c);
  for(const boss of invasionEnemies)drawArmyFighter(boss,c);
  if(mansionLoot)for(const [i,item] of mansionRewards.entries()){
    if(mansionClaimed.has(i))continue;
    const x=item.x-c, y=399+Math.sin(t*3+i)*3;
    glow(x,y,40,i?'#fda07b8a':'#f8e6988a');
    poly([[x-12,y],[x,y-15],[x+12,y],[x,y+15]],i?'#dd745e':'#d5ac65');
    poly([[x-6,y],[x,y-9],[x+6,y],[x,y+8]],'#fff0bd');
    drawBodhiLabel(item.name,x,y-25);
  }
  for(const arrow of armyArrows){
    ctx.save();
    ctx.translate(arrow.x-c,arrow.y);
    ctx.rotate(Math.atan2(arrow.vy,arrow.vx));
    rect(-22,-1,24,2,'#bd9260');
    poly([[0,-3],[7,0],[0,3]],'#fff1c0');
    poly([[-23,0],[-18,-4],[-13,0],[-18,4]],'#d9c5a2');
    ctx.restore();
  }
}
function updateKingVortex(boss,dt){
  const vortex=boss.vortex;
  if(!vortex)return;
  if(t>=vortex.until){boss.vortex=null;return;}
  const gap=vortex.x-player.x-12;
  const distance=Math.abs(gap);
  if(distance>225)return;
  const pull=Math.min(distance,(85+distance*.65)*dt);
  player.x=Math.max(0,Math.min(1406,player.x+Math.sign(gap)*pull));
  if(distance<53&&player.y+player.h>345&&t>=vortex.next){
    vortex.next=t+.48;
    heavenPlayerHit(18);
  }
}
function drawKingVortex(vortex,c){
  const x=vortex.x-c,y=402;
  glow(x,y,132,'#9d6ce89a');
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(1,.65);
  for(let i=0;i<5;i++){
    const radius=24+i*14;
    ctx.beginPath();
    ctx.arc(0,0,radius,t*(3-i*.28)+i,t*(3-i*.28)+i+4.3);
    ctx.strokeStyle=i%2?'#d4a8ff':'#775ecb';
    ctx.lineWidth=3-i*.35;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0,0,23,0,Math.PI*2);
  ctx.fillStyle='#120e24';
  ctx.fill();
  ctx.restore();
}
function drawDragonKingWings(flare,phase){
  for(const side of [-1,1]){
    ctx.save();
    ctx.translate(side*11,-36);
    ctx.scale(side,1);
    ctx.rotate(Math.sin(phase)*.10-flare*.26);
    poly([[0,1],[13,-18],[30,-35],[46,-36],[38,-24],[48,-15],[37,-9],[39,4],[27,0],[16,10]],'#492c46');
    for(let i=0;i<6;i++){
      const tipX=45-i*4, tipY=-35+i*8;
      poly([[3,1],[20,-18+i*3],[tipX,tipY],[tipX-5,tipY+9],[12,8]],i%2?'#b75a53':'#8c4658');
      poly([[13,1],[tipX-2,tipY+2],[tipX-9,tipY+7]],'#efab77');
    }
    ctx.restore();
  }
}
// Each officer has a helm silhouette, mantle, breastplate and enamel inlay.
// Mansions share the textile of their quarter, and wear the crest of their beast.
const luminaryDress=[
  ['sun','#a83724','#ed7828','#ffe69a'],['moon','#324271','#738cca','#d3f6ff'],
  ['flame','#752136','#ce4131','#ffa54a'],['wave','#115974','#2c9bab','#adeee6'],
  ['branch','#22443c','#509754','#cbdc79'],['blade','#6e4826','#d39b3f','#fff8ce'],
  ['peak','#674035','#99613b','#efc383'],['eclipse','#341e46','#793062','#f388a0'],
  ['comet','#222c4f','#4b518e','#b2b4ff']
];
const mansionCrests=[
  'antler','dragon','ear','hare','fox','tiger','cat',
  'horn','bull','bat','mouse','swallow','tusk','fang',
  'wolf','hound','pheasant','comb','crow','ape','mane',
  'dog','ram','gazelle','horse','deer','cobra','coil'
];
const quadrantDress=[
  ['#17444b','#338b82','#89ece0'],['#202d54','#426c9f','#a8cdf9'],
  ['#42505d','#94aab3','#fff4cc'],['#692238','#bd4532','#ffbc6c']
];
function officerHelm(crest,base,metal,gem,sway){
  const ink='#182137',light='#fff1bc';
  sevenAt(0,-52);
  // Crest profiles are mirrored about the brow guard.
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    switch(crest){
      case 'sun':case 'flame':case 'comb':
        for(let j=0;j<3;j++){
          const h=crest==='comb'?13:crest==='sun'?20:17;
          poly([[j*4-3,-5],[j*6+sway,-h+j*3],[j*4+4,-6]],gem);
          poly([[j*4,-4],[j*6,-h+4+j*3],[j*4+4,-5]],metal);
        }break;
      case 'moon':case 'bull':case 'tusk':
        poly([[3,-4],[11,-10],[crest==='bull'?20:14,-18],[14,-7],[9,-2]],light);
        poly([[6,-4],[15,-12],[11,-4]],metal);break;
      case 'branch':case 'antler':case 'dragon':case 'deer':
        for(let j=0;j<(crest==='antler'?1:3);j++)
          poly([[7+j,-6-j*3],[16-j,-10-j*4],[9+j,-8-j*3]],gem);
        poly([[5,-4],[10,-19],[9,-10],[13,-14],[10,-4]],metal);
        if(crest==='dragon')poly([[7,-3],[18,-7],[12,3],[17,2],[8,8]],gem);break;
      case 'ram':case 'mouse':case 'ape':case 'coil':
        sevenDisc(10,-5,crest==='ram'?8:6,ink);sevenDisc(10,-5,5,gem);
        sevenDisc(10,-5,3,base);rect(10,-5,3,2,light);
        if(crest==='coil'||crest==='ram')poly([[14,-6],[17,3],[10,7],[13,1]],metal);break;
      case 'eclipse':case 'bat':case 'crow':case 'swallow':
        poly([[3,-4],[19,-14],[16,-5],[20,-6],[12,1],[15,3],[6,5]],ink);
        poly([[4,-3],[17,-11],[11,-4],[14,-5],[7,2]],gem);
        if(crest==='bat')poly([[10,1],[17,6],[15,-6]],metal);break;
      case 'blade':case 'peak':case 'cobra':
        poly([[0,-18],[crest==='peak'?12:8,-9],[9,0],[0,-3]],metal);
        poly([[0,-14],[6,-7],[0,-3]],gem);
        if(crest==='cobra')poly([[8,-9],[15,-11],[11,4],[14,10],[6,4]],base);break;
      case 'hare':case 'gazelle':case 'horn':
        poly([[2,-5],[crest==='hare'?10:5,-24],[10,-17],[6,-3]],ink);
        poly([[3,-5],[crest==='hare'?9:5,-21],[8,-14],[5,-3]],gem);break;
      case 'comet':case 'horse':case 'pheasant':case 'mane':case 'wave':
        if(d===-1)for(let j=0;j<3;j++){
          const tip=crest==='pheasant'?31:22;
          poly([[-2,-8],[8,-17+j*3],[tip+sway,-14+j*5],[14,-11+j*4],[8,-12+j*3],[4,-4]],j===1?gem:metal);
        }
        if(crest==='wave')poly([[6,-5],[17,-8],[13,-2],[19,-1],[12,5]],gem);
        break;
      default:{
        const high=['wolf','fox','hound'].includes(crest), h=high?16:11;
        poly([[2,-6],[13,-h],[10,2]],ink);
        poly([[4,-5],[11,-h+3],[8,-1]],gem);
        if(['tiger','cat','wolf','fang'].includes(crest))poly([[6,-3],[14,0],[11,3],[14,5],[8,9]],metal);
      }
    }
    ctx.restore();
  }
  poly([[-11,1],[-8,-8],[0,-12],[9,-7],[11,1],[0,-2]],ink);
  poly([[-9,-1],[-6,-7],[0,-10],[7,-6],[10,-1],[0,-3]],base);
  poly([[-9,-2],[0,-6],[10,-2],[1,1]],metal);
  poly([[-3,-4],[0,-9],[4,-4],[0,-1]],gem);rect(0,-6,1,2,light);
  ctx.restore();
}
function drawStarOfficerBody(boss,step,sway){
  const n=boss.index, q=Math.floor(n/7), rank=n%7;
  const star=boss.group===1;
  const [crest,base,metal,gem]=star?[mansionCrests[n],...quadrantDress[q]]:luminaryDress[n];
  const ink='#172034',gold='#f1be66',edge='#fff1bc';
  const accent=star?['#72c984','#f7c46b','#b98963','#ff803e','#d8ebff','#fb5742','#72bff1'][rank]:gem;
  const hem=star?[6,12,7,3,9,14,5][rank]:[6,2,12,4,9,7,14,3,6][n]??11;
  const tail=-26-sway-(star?rank:5);
  poly([[-4,-38],[-20,-33],[tail,-17],[tail-5,-hem],[tail+10,-hem-2],[-12,-3],[6,-33]],base);
  poly([[-11,-35],[tail+2,-18],[tail-1,-hem-4],[-18,-19]],metal);
  poly([[-10,-38],[tail,-30],[tail-9,-21+sway],[tail-3,-22+sway],[-18,-30]],accent);
  if(!star){
    if(n===0||n===7||n===1){
      sevenDisc(-3,-46,19,gem);sevenDisc(-3,-46,17,n===0?'#da6429':base);
      if(n===1)sevenDisc(-8,-50,14,metal);
    }
    if(n===3||n===8)for(let j=0;j<4;j++)sevenDisc(tail+j*3,-19-j*6+sway,2,gem);
  }
  for(const d of [-1,1]){
    const fx=d*(7+step),fy=-Math.max(0,d*step);
    poly([[d*5-5,-21],[d*5+5,-21],[fx+4,fy-3],[fx-4,fy-3]],ink);
    rect(fx-3,fy-10,6,5,metal);rect(fx-3,fy-7,6,1,gem);
    rect(fx-4,fy-4,11,4,ink);rect(fx-4,fy-1,11,1,gold);
  }
  poly([[-18,-hem],[-10,-23],[-15,-35],[0,-41],[15,-35],[10,-23],[17,-hem],[1,-4]],ink);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[0,-37],[13,-34],[9,-19],[15,-hem-1],[2,-8]],metal);
    poly([[2,-19],[10,-18],[14,-hem-2],[7,-hem]],base);
    poly([[9,-18],[15,-hem-1],[13,-hem-1]],gem);
    // Scale, shell, striped fur and feather mantles.
    if(star&&q===0){
      for(let j=0;j<3;j++)poly([[6,-34+j*3],[16+j,-39+j*4],[14+j,-32+j*3],[9,-29+j*3]],j===1?base:gem);
    }else if(star&&q===1){
      poly([[6,-34],[14,-40],[21,-34],[18,-25],[10,-28]],ink);
      poly([[9,-34],[14,-38],[19,-34],[16,-29],[12,-30]],metal);rect(12,-35,4,4,gem);
    }else if(star&&q===2){
      poly([[4,-37],[15,-41],[21,-32],[17,-33],[19,-26],[12,-30],[11,-26]],'#f1ecdb');
      for(let j=0;j<3;j++)poly([[9+3*j,-38],[11+3*j,-38],[13+3*j,-32]],ink);
    }else if(star){
      for(let j=0;j<4;j++)poly([[6,-30],[20+j*2,-46+j*5],[14,-29+j]],j%2?metal:gem);
    }else{
      const tip=16+n%4*2;
      poly([[4,-35],[11,-39],[tip,-36-n%3*3],[17,-31],[tip,-30],[12,-25]],base);
      poly([[7,-34],[tip,-36-n%3*3],[13,-30]],gem);
    }
    ctx.restore();
  }
  const style=star?rank:n;
  if(crest==='tiger'||crest==='cat'||crest==='wolf'){
    for(const d of [-1,1])for(let i=0;i<3;i++)
      poly([[d*10,-20+i*4],[d*16,-20+i*4],[d*11,-17+i*4]],accent);
  }
  if(style%3===0){
    for(let i=0;i<3;i++)for(let j=-1;j<=1;j++){
      rect(j*6-3,-33+i*4,5,4,base);rect(j*6-3,-31+i*4,5,1,gem);
    }
  }else if(style%3===1){
    poly([[-12,-33],[-7,-36],[10,-23],[6,-20]],gem);
    poly([[9,-36],[13,-32],[-6,-19],[-10,-23]],base);
  }else{
    sevenDisc(0,-28,9,base);sevenDisc(0,-28,7,gold);sevenDisc(0,-28,5,metal);
    poly([[-4,-28],[0,-33],[4,-28],[0,-23]],gem);
  }
  rect(-11,-21,23,4,ink);rect(-11,-20,22,1,gold);rect(-3,-22,7,5,accent);
  poly([[-5,-17],[5,-17],[4+sway,-8],[sway,-4],[-4+sway,-8]],base);
  rect(-1+sway,-12,3,3,accent);
  // Open cheek plates leave the eyes and eyebrows readable at combat scale.
  rect(-10,-54,21,17,ink);rect(-7,-52,16,12,'#da936c');
  rect(-4,-50,13,9,'#f6c995');rect(-6,-48,5,2,ink);rect(4,-48,5,2,ink);
  rect(-3,-46,2,2,ink);rect(5,-46,2,2,ink);rect(1,-42,5,1,'#904c40');
  rect(-10,-50,3,10,metal);rect(-10,-50,1,10,gem);
  if(style%3===2)poly([[-5,-41],[7,-41],[4,-35],[-3,-33]],ink);
  officerHelm(crest,base,metal,gem,sway);
  if(star){
    for(const d of [-1,1]){
      sevenAt(0,-52,1,d);
      switch(crest){
        case 'tiger':case 'cat':case 'dog':case 'hound':
          for(let j=0;j<(crest==='cat'?2:3);j++)poly([[8,-3+j*3],[15+j,-5+j*3],[11,1+j*3]],accent);
          break;
        case 'fox':case 'wolf':
          poly([[7,0],[15,-2],[13,4],[17,6],[11,11]],'#fff2db');break;
        case 'mane':case 'ape':case 'fang':
          poly([[8,-3],[15,0],[12,1],[16,7],[9,4],[7,10]],accent);break;
        case 'deer':case 'horse':
          poly([[6,-4],[19,-9],[13,-3]],accent);break;
        case 'comb':case 'pheasant':case 'crow':case 'swallow':
          poly([[0,-4],[5,-1],[0,3]],gold);break;
      }
      ctx.restore();
    }
  }
}

function drawHeavenKingBody(boss,step,sway){
  const k=boss.index,ink='#1d1b31',gold='#e4a445',sun='#ffe4a1',bronze='#874830';
  const [base,silk,light,skin,shadow]=[
    ['#502338','#b22d37','#ff8960','#ffcca1','#b5644e'],
    ['#112e4d','#186884','#81e4da','#69b9b6','#246579'],
    ['#423048','#a4472c','#ffaf54','#e77145','#8b3134'],
    ['#29204e','#5c439b','#bdb0ff','#e9b263','#964537']
  ][k];
  const hem=[3,11,7,2][k];
  // Long dancing sashes, lamellar war coat, dragon scales, and a cloud mantle.
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    const end=26+k*2+sway*d;
    poly([[6,-38],[21,-32],[end,-11],[end+5,-hem],[8,-5]],base);
    poly([[16,-32],[end-1,-11],[end+4,-hem-1],[end-3,-hem-3]],silk);
    poly([[9,-37],[23,-41],[end+6,-35+sway],[end+3,-23+sway],[end+7,-16],[end,-19],[end+2,-30],[22,-38]],light);
    poly([[9,-38],[23,-41],[end+5,-35+sway],[22,-40]],sun);
    ctx.restore();
    const fx=d*(8+step),fy=-Math.max(0,d*step);
    poly([[d*5-6,-20],[d*5+6,-20],[fx+4,fy-3],[fx-5,fy-3]],ink);
    rect(fx-4,fy-11,8,7,silk);rect(fx-4,fy-8,8,2,gold);
    poly([[fx-5,fy-5],[fx+4,fy-5],[fx+9,fy-3],[fx+11,fy-5],[fx+10,fy],[fx-5,fy]],ink);
    rect(fx-5,fy-1,15,1,gold);
  }
  poly([[-22,-7],[-13,-22],[-19,-35],[0,-43],[19,-35],[13,-22],[22,-7],[0,-4]],ink);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[0,-38],[16,-35],[11,-21],[20,-8],[3,-6]],silk);
    poly([[0,-38],[14,-34],[9,-23],[0,-20]],base);
    if(k===0){
      for(let j=0;j<3;j++)poly([[4+j*3,-20],[6+j*3,-20],[11+j*3,-7],[8+j*3,-8]],j===1?gold:base);
      poly([[0,-25],[12,-38],[17,-35],[3,-21]],light);
      for(let j=0;j<6;j++)sevenDisc(2+j*2,-26-j*1.6,1.3,sun);
    }else if(k===1){
      for(let j=0;j<5;j++){
        const yy=-33+j*5;
        poly([[1,yy],[13,yy-2],[15,yy+2],[2,yy+5]],ink);
        poly([[2,yy],[12,yy-1],[13,yy+2],[2,yy+4]],j%2?silk:light);
        rect(4,yy+1,2,1,sun);
      }
    }else if(k===2){
      for(let j=0;j<5;j++)for(let i=0;i<3;i++){
        const xx=i*4+1+j%2, yy=-34+j*5;
        poly([[xx,yy],[xx+4,yy],[xx+4,yy+3],[xx+2,yy+6],[xx,yy+3]],bronze);
        rect(xx,yy+1,4,2,gold);rect(xx+1,yy+1,2,1,sun);
      }
    }else{
      poly([[3,-34],[18,-35],[14,-23],[18,-9],[10,-7]],base);
      for(let j=0;j<4;j++){
        const xx=7+j*2, yy=-30+j*6;
        sevenDisc(xx,yy,3,light);sevenDisc(xx+1,yy-1,2,silk);rect(xx-4,yy+1,6,1,sun);
      }
    }
    const tip=[21,25,23,22][k];
    poly([[6,-36],[13,-41],[tip,-39-k],[tip-3,-34],[tip,-31],[13,-28]],bronze);
    poly([[7,-36],[13,-40],[tip,-39-k],[17,-35],[21,-33],[14,-30]],gold);
    poly([[11,-36],[tip-1,-39-k],[16,-35],[15,-32]],sun);
    sevenDisc(14,-35,2,base);rect(14,-36,1,1,light);
    ctx.restore();
  }
  poly([[-6,-20],[6,-20],[7+sway,-8],[sway,-3],[-7+sway,-8]],base);
  poly([[-4,-18],[4,-18],[5+sway,-9],[sway,-5],[-5+sway,-9]],silk);
  rect(-14,-22,28,4,bronze);rect(-13,-22,26,1,sun);
  for(let i=-2;i<=2;i++)rect(i*5-1,-21,3,2,gold);
  for(const [yy,r] of [[-29,6],[-20,4],[-11,2]]){
    sevenDisc(0,yy,r,bronze);sevenDisc(0,yy,r-.7,sun);sevenDisc(0,yy,r*.59,base);
    rect(-1,yy-1,2,2,light);
  }
  // Three-leaf gilt crown, gem pendants and temple curls.
  poly([[-12,-52],[-9,-60],[8,-60],[12,-51],[10,-39],[2,-34],[-10,-39]],ink);
  poly([[-9,-52],[10,-52],[9,-42],[3,-37],[-6,-40]],shadow);
  poly([[-7,-51],[10,-51],[8,-43],[4,-40],[-4,-41]],skin);
  for(const d of [-1,1]){
    sevenAt(1,-47,1,d);
    poly([[1,-1],[6,-5],[10,-5],[6,-2],[2,0]],ink);
    poly([[1,0],[7,-2],[6,1],[3,1]],'#fff3cf');rect(3,-1,2,2,ink);
    poly([[3,2],[8,1],[6,3]],shadow);
    poly([[0,5],[3,4],[7,6],[10,4],[8,8],[3,6],[0,7]],ink);
    sevenDisc(10,2,2.6,gold);sevenDisc(10,2,1.4,base);
    poly([[6,-6],[13,-12],[11,-5],[14,-6],[9,-1]],gold);
    ctx.restore();
  }
  poly([[0,-46],[3,-43],[-1,-43]],shadow);
  poly([[-5,-40],[7,-40],[5,-36],[2+sway,-31-k],[-3,-36]],ink);
  rect(-1,-41,5,1,'#fcbd85');
  for(const d of [-1,1]){
    sevenAt(0,-54,1,d);
    if(k===0){
      for(let i=0;i<4;i++)sevenDisc(11+i,-5+i*3,1.3,sun);
      poly([[14,6],[16,12],[12,12]],silk);
    }else if(k===1){
      for(let i=0;i<3;i++)poly([[8,-3],[19+i,-16+i*5],[12,1]],i===1?gold:light);
    }else if(k===2){
      poly([[6,-2],[15,-14],[19,-18],[14,-7],[18,-9],[10,1]],gold);
    }else{
      sevenDisc(11,-8,5,gold);sevenDisc(11,-8,3,light);sevenDisc(11,-8,1,base);
    }
    ctx.restore();
  }
  for(let j=-1;j<=1;j++){
    sevenAt(j*7,-54,1,1,j*.37);
    const h=j?[9,13,10,12][k]:[15,17,12,14][k];
    poly([[-5,1],[-6,-5],[0,-h],[6,-5],[5,1]],bronze);
    poly([[-4,0],[-5,-5],[0,-h+1],[5,-5],[4,0]],gold);
    poly([[-3,-4],[0,-h+3],[3,-4],[0,-1]],sun);
    sevenDisc(0,-5,2.3,silk);rect(-1,-6,1,1,'#fff');
    ctx.restore();
  }
  rect(-10,-55,21,3,bronze);rect(-10,-55,21,1,sun);
  for(let i=-2;i<=2;i++)rect(i*4-1,-54,2,1,gold);
}

function drawArmyFighter(boss,c){
  if(boss.hp<=0&&boss.defeatAt===undefined)return;
  if(boss.vortex)drawKingVortex(boss.vortex,c);
  if(boss.move&&!boss.move.basic&&!boss.move.hit)drawBossAura(boss.x-c,343,88,'#ffcd8c54',(t-boss.move.at)/.85);
  if(boss.move?.hit&&!boss.move.basic&&!(boss.group===2&&boss.index===0))
    drawBossImpactRing(boss.move.aim-c,432,boss.move.hitAt,boss.group===2?151:76,boss.color);
  const move=boss.move, king=boss.group===2;
  if(boss.kind!=='army-foot'&&boss.hp>0){
    const barX=boss.x-c, barY=king?143:323-(boss.index%3)*14;
    rect(barX-27,barY,54,4,'#402d32');
    rect(barX-27,barY,54*boss.hp/boss.maxHp,4,'#d96a66');
    ctx.save();ctx.font='9px system-ui';ctx.textAlign='center';ctx.fillStyle='#fff0ce';
    ctx.fillText('小BOSS · '+boss.name,barX,barY-5);
    ctx.fillText(healthText(boss.hp)+'/'+boss.maxHp,barX,barY+14);ctx.restore();
  }
  const age=move?Math.max(0,Math.min(1,(t-move.at)/(move.hitAt-move.at))):0;
  const recover=move?.hit?Math.max(0,1-(t-move.hitAt)/.43):0;
  const pattern=move?.skill?.pattern??boss.pattern;
  if(move&&!move.arrow&&!(king&&boss.index===0&&move.skill&&move.hit)){
    const radius=armyStrikeRadius(boss,move);
    for(const location of armyStrikeCenters(boss,move)){
      const x=location-c;
      if(!move.hit){
        if(!move.basic){
          rect(x-radius,428,radius*2,3,'#eab677');
          rect(x-radius,425,radius*2*age,2,'#ffe3a9');
        }
      }else if(recover){
        glow(x,409,radius+35,'#ffd7936e');
        ctx.save();ctx.globalAlpha=recover*.8;
        if(move.basic){
          ctx.beginPath();
          ctx.ellipse(x,390,radius,28,0,Math.PI*.12,Math.PI*.92);
          ctx.strokeStyle='#f4d9a3';
          ctx.lineWidth=3;
          ctx.stroke();
        }else if(move.skill&&(boss.index===0||boss.index===1)){
          const spread=1-recover;
          for(let i=0;i<5;i++){
            const reach=radius*(.45+spread*.6)-i*8;
            ctx.beginPath();
            ctx.ellipse(x,425-i*7,Math.max(1,reach),9+i*5,0,Math.PI,2*Math.PI);
            ctx.strokeStyle=boss.index===0?'#ffd990':'#dbf2ff';
            ctx.lineWidth=2+i%2;
            ctx.stroke();
          }
        }else if(!move.basic&&pattern===7){
          for(let i=-3;i<=3;i++){
            const px=x+i*radius*.25, height=(25+20*Math.cos(i))*(1-recover*.55);
            poly([[px-8,431],[px+3,431-height],[px+9,431]],'#8ec6de');
            poly([[px,430],[px+3,431-height],[px+5,430]],'#edfbff');
          }
        }else if(!move.basic&&(pattern===3||(move.skill&&boss.index===2))){
          for(let i=-2;i<=2;i++)drawNezhaFlameTongue(x+i*radius*.36,431,radius*.42,48+16*Math.cos(i),i);
          if(move.skill&&boss.index===2){
            glow(x,380,100,'#ff805e83');
            for(let j=0;j<10;j++)rect(x+Math.cos(j*2+t*9)*radius,423-(1-recover)*(32+j*7),3,5,'#ffe099');
          }
        }else{
          poly([[x-radius,431],[x-17,421],[x,382+age*15],[x+21,421],[x+radius,431]],boss.color);
          rect(x-radius,429,radius*2,2,'#fff3c4');
        }
        ctx.restore();
      }
    }
  }
  const x=boss.x-c, scale=boss.kind==='army-foot'?.88:king?3.35+boss.index*.18:1.06+boss.variant%7*.035;
  const lift=move&&!move.basic&&!move.hit&&(pattern===6||move.skill?.vortex)?Math.sin(age*Math.PI)*(move.skill?.vortex?146:53):0;
  const cast=king&&move&&!move.basic;
  const release=move?.hit?1-heavenEase(recover):0;
  const wind=move?heavenEase(age)*(1-release):0;
  contactShadow(x,432,king?119:42);
  ctx.save();
  ctx.globalAlpha=boss.defeatAt?Math.max(0,1-(t-boss.defeatAt)/.6):1;
  ctx.translate(x,432-lift);
  ctx.scale(boss.dir*scale,scale);
  const kingBasic=king&&move?.basic;
  const kingLean=kingBasic?-.16*wind+.30*recover*Math.sin(age*Math.PI/2):cast?[-.06,-.21,-.12,-.08][boss.index]*wind+recover*[.09,.28,.20,.04][boss.index]:0;
  ctx.rotate(move?-.10*Math.sin(age*Math.PI)+recover*.13+kingLean:0);
  const ink='#263442', gold='#ecc487', tone=boss.color;
  const step=move?0:Math.sin(boss.walkPhase)*5;
  const sway=Math.sin(t*5+boss.variant)*2;
  if(king&&boss.index===2)drawDragonKingWings(wind*(1-release),t*5);
  if(boss.kind==='army-foot'){
    sevenAt(0,0,1.06);
    for(const d of [-1,1]){
      const x=d*(6+step),y=-Math.max(0,d*step);
      poly([[d*6-4,-16],[d*6+4,-16],[x+4,y-3],[x+6,y],[x-4,y]],guardInk);
      rect(x-3,y-7,6,4,tone);rect(x-3,y-2,8,1,gold);
    }
    artLayer('guard-foot',()=>guardCuirass('foot'),56,68,28,65);
    ctx.restore();
  }else if(king)drawHeavenKingBody(boss,step,sway);
  else drawStarOfficerBody(boss,step,sway);
  let handX=19, handY=-24-wind*8+recover*8;
  let angle=boss.weapon==='弓'?0:move?(move.basic?.35-1.15*heavenEase(age/.6)+2.1*heavenEase((age-.6)/.4)-.95*release:-.55-age*.65+recover*1.6):.35;
  if(kingBasic){
    const drawBack=heavenEase(age/.67), swing=heavenEase((age-.67)/.33);
    handX=19-[10,13,7,10][boss.index]*drawBack+([16,22,26,19][boss.index]*swing)*(1-release);
    handY=-24-[9,24,3,15][boss.index]*drawBack+[13,28,8,14][boss.index]*swing;
    handX+=(19-handX)*release;
    handY+=(-24-handY)*release;
    angle=.35+(-[.8,1.6,.55,1.08][boss.index]*drawBack+[1.62,2.7,1.2,2.1][boss.index]*swing)*(1-release);
  }
  if(kingBasic&&boss.index===0){
    handX=17;
    handY=-25;
    angle=-.48;
  }
  if(cast){
    switch(boss.index){
      case 0: // Hold the pipa across the chest and strum at release.
        handX=10+4*wind;
        handY=-27+3*recover;
        angle=-.63+recover*.14;
        break;
      case 1: // Raise the sword overhead, then follow through toward the ground.
        const raised=heavenEase(age/.76);
        const swing=heavenEase((age-.76)/.24);
        handX=19-10*raised+18*swing-8*release;
        handY=-24-35*raised+37*swing-2*release;
        angle=.35-1.43*raised+2.66*swing-1.23*release;
        break;
      case 2: // Extend the dragon outward before it breathes fire.
        handX=19+20*wind*(1-release);
        handY=-24-9*wind*(1-release);
        angle=.35+.83*wind*(1-release);
        break;
      case 3: // Lift the umbrella and roll it back into guard.
        handX=19-8*wind*(1-release);
        handY=-24-19*wind*(1-release);
        angle=.35-.49*wind*(1-release)+Math.sin(age*Math.PI)*.45;
        break;
    }
  }
  const strum=cast&&boss.index===0?Math.sin(Math.PI*heavenEase((age-.62)/.38))*8+recover*5:0;
  const pipaSweep=kingBasic&&boss.index===0;
  const braceX=pipaSweep?handX-14+24*heavenEase((age-.53)/.47)*(1-release):king&&cast?handX-10+strum:-11;
  const braceY=pipaSweep?handY+7-7*Math.sin(age*Math.PI):king&&cast?handY+7:-23+step*.3;
  const sleeve=king?['#922338','#205782','#8c3932','#432866'][boss.index]:
    boss.kind==='army-foot'?tone:boss.group===1?quadrantDress[Math.floor(boss.index/7)][1]:luminaryDress[boss.index][2];
  const cuff=king?gold:'#edc789';
  ctx.save();ctx.scale(.78,.78);
  drawBracedArm(-16,-39,(-17+braceX*.32),-30,braceX/.78,braceY/.78,ink,sleeve,cuff);
  drawBracedArm(16,-39,13+handX*.56,-32+(handY+24)*.5,handX/.78,handY/.78,ink,sleeve,cuff);
  ctx.restore();
  rect(braceX-2,braceY-1,5,4,'#d7a17f');
  ctx.save();
  ctx.translate(handX,handY);
  ctx.rotate(angle);
  if(king)ctx.scale(.85,.88);
  drawArmyWeapon(boss);
  ctx.restore();
  rect(handX-3,handY-2,6,5,'#efbc91');
  ctx.restore();
}
function drawArmyWeapon(boss){
  const gold='#edc483', silver='#e8ebd0', dark='#67484d';
  const index=boss.index;
  if(boss.weapon==='弓'){
    const pull=boss.move?.arrow&&!boss.move.hit?heavenEase((t-boss.move.at)/(boss.move.hitAt-boss.move.at)):0;
    ctx.save();
    ctx.lineCap='round';
    ctx.lineJoin='round';
    // A semicircular wooden limb with rounded tips, separate from the bowstring.
    ctx.beginPath();
    ctx.arc(-23,0,23,-Math.PI/2,Math.PI/2);
    ctx.strokeStyle='#654936';ctx.lineWidth=5;ctx.stroke();
    ctx.strokeStyle='#b68853';ctx.lineWidth=3;ctx.stroke();
    ctx.beginPath();
    ctx.arc(-23,0,22,-Math.PI/2+.08,Math.PI/2-.08);
    ctx.strokeStyle='#e0bd7d';ctx.lineWidth=1;ctx.stroke();
    rect(-3,-5,5,10,'#6c4936');
    for(let y=-4;y<=4;y+=3)rect(-3,y,5,1,gold);
    ctx.strokeStyle='#f4e1bf';
    ctx.lineWidth=1;
    ctx.beginPath();
    ctx.moveTo(-23,-23);
    ctx.lineTo(-23-10*pull,0);
    ctx.lineTo(-23,23);
    ctx.stroke();
    if(pull>0){
      rect(-23-10*pull,0,47+10*pull,1,silver);
      poly([[22,-2],[28,0],[22,2]],silver);
    }
    ctx.restore();
  }else if(boss.group===2&&index===0){
    poly([[-7,-4],[7,-7],[13,-20],[6,-37],[-3,-42],[-7,-20],[-12,-11]],gold);
    poly([[-5,-8],[5,-9],[9,-19],[5,-29],[-3,-30],[-5,-18],[-9,-12]],'#b27149');
    rect(-4,-49,6,21,'#79513d');
    for(let i=0;i<4;i++)rect(i%2?-6:1,-39-i*3,5,2,gold);
    for(let i=0;i<6;i++)rect(-5,-32+i*3,9,1,gold);
    for(let i=0;i<4;i++)rect(-3+i*1.6,-39,.65,26,'#fff1c5');
    rect(-5,-14,12,2,dark);rect(-3,-12,8,1,gold);
    for(const d of [-1,1])poly([[7*d,-13],[6*d,-22],[4*d,-18]],dark);
    sevenDisc(0,-47,2,gold);
  }else if(boss.group===2&&index===3){
    rect(-2,-39,4,48,dark);
    poly([[-24,-31],[-13,-43],[0,-49],[13,-43],[24,-31]],boss.color);
    poly([[-23,-32],[0,-48],[0,-32]],'#f0cf8a69');
    rect(-23,-32,46,2,gold);
    for(const rib of [-18,-9,9,18]){
      poly([[0,-48],[rib,-31],[rib+1,-31]],gold);
      rect(rib,-30,1,4,gold);
    }
    rect(-2,-54,4,7,gold);
    sevenDisc(0,-55,2,'#a4e0ed');
    for(let j=-3;j<=3;j++){
      const x=j*7;
      poly([[x-4,-31],[x,-28],[x+4,-31]],'#e6b04a');
      rect(x,-29,1,6,gold);sevenDisc(x,-23,1.3,'#eafcfe');
    }
  }else if(boss.group===2&&index===2){
    const fire=boss.move?.skill&&boss.move.hit;
    const bend=Math.sin(t*6)*2;
    poly([[-5,9],[-12,2],[-14,-9],[-9,-21],[1,-28],[6,-40],[18,-43],
      [25,-37],[24,-30],[15,-27],[11,-20],[2,-15],[-2,-6],[4,bend],[10,7],[5,13]],'#522c3c');
    poly([[-5,6],[-10,1],[-10,-10],[-5,-20],[7,-28],[10,-39],[18,-40],
      [22,-36],[20,-31],[13,-29],[8,-20],[-1,-15],[-5,-5],[2,4]],'#bb5344');
    poly([[8,-39],[3,-46],[12,-43],[16,-51],[19,-43],[25,-45],[22,-39]],gold);
    poly([[13,-39],[21,-38],[29,-35],[27,-31],[19,-32],[13,-34]],'#d98855');
    poly([[21,-34],[29,-35],[27,-31],[20,-30]],'#592c35');
    poly([[14,-39],[23,-38],[17,-36]],'#fff2a4');rect(18,-38,1,2,'#421731');
    poly([[24,-34],[26,-34],[24,-31]],'#fff8ce');
    poly([[22,-36],[29,-41],[37,-37],[30,-39]],gold);
    for(let i=0;i<5;i++){
      poly([[i-8,-19-i*4],[i-11,-26-i*4],[i-1,-22-i*4]],'#e98849');
      rect(i*2-4,-18-i*3,4,1,gold);
    }
    for(let i=0;i<5;i++)rect(-8+i%2*3,-17+i*4,4,1,'#f2a46e');
    poly([[-7,-14],[-19,-16],[-15,-9],[-21,-6],[-10,-6]],'#9b433d');
    poly([[3,-24],[12,-18],[10,-13],[5,-16]],'#df925f');
    if(fire){glow(28,-34,22,'#ffae5e85');poly([[26,-36],[45,-34],[30,-30]],'#ffdd87');}
  }else if(boss.group===2){
    rect(-2,-15,4,24,dark);
    poly([[-6,-14],[-5,-55],[0,-69],[5,-55],[6,-14]],'#7798aa');
    poly([[0,-66],[4,-55],[4,-17],[0,-15]],silver);
    rect(-1,-54,2,39,'#edfdf9');
    for(let j=0;j<5;j++)poly([[-2,-24-5*j],[0,-27-5*j],[2,-24-5*j],[0,-22-5*j]],'#298395');
    poly([[-12,-20],[0,-14],[12,-20],[9,-13],[0,-11],[-9,-13]],gold);
    sevenDisc(0,-14,4,dark);sevenDisc(0,-14,2,'#67dfce');
    rect(-3,8,6,3,gold);
  }else{
    drawOfficerWeapon(boss);
  }
}

function drawOfficerWeapon(boss){
  const edge='#edf1e9',steel='#9baeb7',shade='#4e6572',gold='#d6b279';
  const wood='#815b43',ink='#293640',red='#b4584e',w=boss.weapon;
  const line=(points,color,width=1)=>{
    ctx.beginPath();ctx.moveTo(...points[0]);
    for(const point of points.slice(1))ctx.lineTo(...point);
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  };
  const grip=(top=-5,bottom=10)=>{
    rect(-2,top,4,bottom-top,ink);rect(-1,top,2,bottom-top,wood);
    for(let y=top+1;y<bottom;y+=3)rect(-2,y,4,1,gold);
    rect(-3,bottom,6,3,gold);
  };
  const pole=(top=-43)=>{
    rect(-2,top,4,top*-1+20,ink);rect(-1,top,2,top*-1+20,wood);
    rect(-1,top,1,top*-1+20,'#b58b5c');rect(-2,16,4,4,steel);
    for(let y=-7;y<8;y+=3)rect(-2,y,4,1,'#b4956b');
  };
  const sword=(x=0,y=0,long=false)=>{
    ctx.save();ctx.translate(x,y);
    grip(-3,10);
    poly([[-4,-7],[-4,long?-48:-38],[0,long?-59:-49],[4,long?-48:-38],[4,-7]],ink);
    poly([[-3,-8],[-3,long?-47:-37],[0,long?-56:-46],[3,long?-47:-37],[3,-8]],steel);
    poly([[0,long?-56:-46],[3,long?-47:-37],[3,-8],[0,-8]],edge);
    rect(-9,-7,18,3,gold);rect(-7,-4,3,2,gold);rect(5,-4,3,2,gold);
    rect(-1,10,2,5,red);ctx.restore();
  };
  const spearHead=()=>{
    poly([[0,-66],[-5,-49],[-3,-42],[3,-42],[5,-49]],ink);
    poly([[0,-63],[-4,-49],[-2,-43],[2,-43],[4,-49]],steel);
    poly([[0,-63],[3,-49],[1,-43],[0,-43]],edge);
    rect(-3,-43,6,3,gold);
  };
  const tassel=()=>{
    poly([[-2,-40],[-9,-36],[-12,-26],[-6,-31],[-4,-26],[-1,-38]],red);
    line([[-2,-39],[-7,-34],[-8,-29]],'#dc8a69');
  };
  if(w==='剑'||w==='长剑'){sword(0,0,w==='长剑');return;}
  if(w==='双剑'){
    ctx.save();ctx.rotate(-.2);sword(-6,0);ctx.restore();
    ctx.save();ctx.rotate(.22);sword(6,5);ctx.restore();return;
  }
  if(['枪','矛','戟','双戟','叉','钩镰'].includes(w)){
    pole();
    if(w==='叉'){
      line([[-9,-60],[-9,-45],[-5,-41],[5,-41],[9,-45],[9,-60]],ink,4);
      line([[-9,-60],[-9,-45],[-5,-42],[5,-42],[9,-45],[9,-60]],steel,2);
      rect(-1,-63,2,22,edge);
      for(const x of [-9,0,9])poly([[x,-66],[x-2,-58],[x+2,-58]],edge);
    }else{
      spearHead();
      if(w==='戟'||w==='双戟'){
        poly([[3,-53],[10,-59],[14,-55],[15,-44],[11,-37],[4,-39],[9,-43],[10,-50]],ink);
        poly([[4,-52],[10,-57],[12,-54],[13,-44],[10,-39],[6,-40],[11,-44],[11,-51]],steel);
        line([[11,-55],[14,-45],[11,-39]],edge);
        rect(1,-45,10,3,gold);
        if(w==='双戟'){
          poly([[-3,-53],[-10,-59],[-14,-54],[-14,-43],[-9,-37],[-4,-40],[-10,-45],[-10,-51]],steel);
          line([[-11,-56],[-13,-46],[-9,-39]],edge);
        }
      }
      if(w==='钩镰'){
        poly([[0,-48],[13,-49],[19,-43],[18,-34],[14,-29],[15,-40],[10,-43],[0,-43]],steel);
        line([[2,-48],[13,-48],[18,-43],[17,-35]],edge);
      }
    }
    tassel();return;
  }
  if(w==='刀'||w==='大刀'){
    const long=w==='大刀';
    if(long)pole(-37);else grip(-5,11);
    const y=long?-34:-5;
    poly([[-3,y],[0,y-35],[7,y-44],[7,y-22],[12,y-10],[7,y-2]],ink);
    poly([[-2,y-2],[1,y-34],[6,y-41],[5,y-23],[10,y-10],[6,y-4]],steel);
    line([[6,y-40],[5,y-23],[10,y-10],[6,y-4],[-2,y-2]],edge,1.5);
    rect(-7,y,16,3,gold);return;
  }
  if(w==='斧'||w==='钺'){
    pole(-35);
    poly([[0,-40],[8,-43],[19,-50],[23,-43],[24,-30],[20,-22],[9,-29],[0,-30]],ink);
    poly([[1,-39],[9,-41],[18,-47],[21,-41],[22,-30],[19,-25],[9,-31],[1,-32]],steel);
    line([[19,-46],[22,-40],[23,-30],[20,-24]],edge,2);
    rect(-4,-38,8,8,gold);
    if(w==='钺')poly([[-3,-39],[-13,-44],[-16,-33],[-13,-26],[-3,-31]],steel);
    return;
  }
  if(w==='锤'||w==='链锤'){
    grip(-21,12);
    if(w==='锤'){
      rect(-11,-34,22,14,ink);rect(-9,-32,18,10,steel);
      rect(-10,-33,20,2,edge);rect(-7,-30,3,7,shade);rect(5,-30,3,7,gold);
    }else{
      const chain=[[0,-21],[4,-27],[10,-31],[16,-33],[20,-37]];
      line(chain,ink,3);line(chain,steel,1);
      for(const [x,y] of chain){ctx.strokeStyle=gold;ctx.lineWidth=1;ctx.strokeRect(x-2,y-2,4,4);}
      poly([[17,-47],[26,-48],[32,-42],[30,-33],[21,-30],[14,-36]],shade);
      poly([[18,-45],[25,-46],[29,-41],[27,-35],[20,-33],[16,-37]],steel);
      rect(20,-44,5,2,edge);
    }return;
  }
  if(w==='钩'){
    grip(-6,13);
    line([[0,-6],[0,-40],[3,-47],[9,-49],[13,-45],[12,-38],[8,-35]],ink,5);
    line([[0,-6],[0,-40],[3,-46],[9,-48],[12,-44],[11,-39],[8,-36]],steel,3);
    line([[1,-8],[1,-39],[4,-45],[9,-47]],edge);
    poly([[-3,-3],[-10,-7],[-11,-1],[-6,5],[-3,4]],steel);return;
  }
  if(w==='鞭'){
    grip(-5,12);
    line([[0,-5],[3,-16],[1,-26],[7,-36],[5,-46],[9,-54]],ink,4);
    line([[0,-5],[3,-16],[1,-26],[7,-36],[5,-46],[9,-54]],gold,2);
    for(let i=0;i<6;i++)rect(2+i%2*3,-10-i*7,3,2,steel);
    return;
  }
  if(w==='环刃'||w==='月刃'){
    ctx.beginPath();ctx.arc(0,-22,19,w==='月刃'?.3:0,w==='月刃'?5.5:Math.PI*2);
    ctx.strokeStyle=ink;ctx.lineWidth=6;ctx.stroke();ctx.strokeStyle=steel;ctx.lineWidth=4;ctx.stroke();
    ctx.beginPath();ctx.arc(0,-22,21,.3,5.6);ctx.strokeStyle=edge;ctx.lineWidth=1;ctx.stroke();
    rect(-6,-5,12,4,wood);rect(-5,-5,10,1,gold);return;
  }
  if(w==='铁扇'){
    poly([[0,8],[-22,-22],[-16,-31],[-6,-36],[7,-35],[20,-27],[23,-20]],ink);
    poly([[0,6],[-20,-22],[-14,-29],[-5,-34],[7,-33],[18,-26],[21,-20]],steel);
    for(const x of [-18,-10,0,10,20])line([[0,6],[x,-23-Math.max(0,10-Math.abs(x)*.5)]],gold);
    rect(-2,5,4,8,wood);return;
  }
  if(w==='禅杖'){
    pole(-43);ctx.beginPath();ctx.arc(0,-49,10,0,Math.PI*2);ctx.strokeStyle=gold;ctx.lineWidth=3;ctx.stroke();
    for(const side of [-1,1]){ctx.beginPath();ctx.arc(side*10,-43,4,0,Math.PI*2);ctx.lineWidth=1;ctx.stroke();}
    rect(-3,-41,6,4,gold);return;
  }
  if(w==='棍'||w==='铜杖'){
    pole(-55);rect(-3,-55,6,8,w==='铜杖'?gold:steel);rect(-3,13,6,7,gold);return;
  }
  // Square-section iron jian and rulers have straight shafts, never axe heads.
  grip(-5,12);
  poly([[-3,-7],[-3,-42],[0,-47],[3,-42],[3,-7]],ink);
  rect(-2,-41,4,34,steel);rect(0,-41,1,34,edge);rect(-6,-7,12,3,gold);
  if(w==='锏')for(let y=-38;y<-8;y+=6)rect(-3,y,6,2,gold);
}
function finishArmyChapter(){markChapterComplete(5);
  fifthComplete=true;
  mode='end';
  for(const id of ['pause','touch','hud','quest','health','energy','stamina','dialog','armyBossHud','heavenWarning'])$(id).hidden=true;
  const carry={chapter:6,intro:true,health:maxHealth,maxHealth,energy,armorBonus:goldArmorBonus(),mansionBonus:mansionHealthBonus()};
  unlockNextChapter(6,carry);
  $('ending').hidden=false;
  $('ending').innerHTML='<div class="ending-summary"><span class="eyebrow">CHAPTER COMPLETE</span><h2>花果山退敌</h2><div class="cn-title">第五关完成 · 大闹天宫</div></div><div class="ending-actions"><button class="primary next-chapter" id="nextSixth">第六关 · 二郎显圣 →</button><button class="subtle" id="replayArmy">再游第五关 ↻</button></div>';
  $('replayArmy').onclick=()=>startChapterFresh(5);
  $('nextSixth').onclick=()=>startChapterFresh(6,carry);
  saveChapterFive();
}

function fifthCombat(){
  if(chapter===7)return seventhPhase==='battle';
  return fifthScene==='invasion'||fifthScene==='duel'||(fifthScene==='banquet'&&drankWine);
}
function banquetCleared(){
  return banquetGuards.every(guard=>guard.hp<=0);
}
function playerFrozen(){
  return t<nezhaDazeUntil||t<frostFrozenUntil||playerStunnedByErlang()||(chapter>=4&&(t<frozenUntil||t<woodBoundUntil))||
    (chapter===4&&fourthScene==='nezha'&&t<nezhaRibbonUntil);
}
function playerStunnedByErlang(){
  return chapter===6&&fifthScene==='duel'&&mode==='play'&&t<erlangStunUntil;
}
function clearGuardControl(){
  frozenUntil=0;
  woodBoundUntil=0;
  woodCages=[];
  for(const guard of [...heavenGuards,...giantGuards,...banquetGuards,...erlangRetinue])guard.frost=null;
}
function resetBanquetEffects(){
  clearGuardControl();
  heavenFireballs=[];
  heavenBolts=[];
  for(const guard of banquetGuards){
    guard.frost=null;
    guard.castAt=0;
    guard.spellReadyAt=t+1.4;
  }
}
function updateBanquetCombat(dt,route){
  updateHeavenFireballs(dt,banquetGuards);
  updateFifthGuards(dt,route,banquetGuards);
  if(health<=0){resetBanquetEffects();loseLife(route);return;}
  const quest=fifthQuest();
  if($('questTitle').textContent!==quest){
    chapterTwoQuest(quest);
    saveChapterFive();
  }
}
function fifthCameraLimit(){
  const lastFloor=fifthRoutes[fifthScene].at(-1);
  return Math.max(0,lastFloor.x+lastFloor.w-W);
}
function saveChapterFive(){
  return writeGameSave({chapter,armyIndex,mansionLoot,mansionClaimed:[...mansionClaimed],defeatedStars:[...defeatedStars],defeatedFootmen:[...defeatedFootmen],phase:mode==='capture'?'furnace':fifthScene,checkpoint,energy,
    peaches:[...fifthPeaches],trailPeaches:[...fifthTrailTaken],drankWine,elixirs:[...eatenElixirs],fifthComplete,
    banquetDefeated:banquetGuards.filter(guard=>guard.hp<=0).map(guard=>guard.id),
    bossHp:fifthScene==='duel'?erlangBoss?.hp:undefined,
    bossThreshold:fifthScene==='duel'?erlangBoss?.playerReachedThreshold:undefined,...vitalSave()});
}
function resetErlang(hp=ERLANG_HP){
  clearGuardControl();
  groundWaves=[];
  erlangStunUntil=0;
  erlangRetinue=[];
  erlangCapture=null;
  erlangBoss={x:765,y:432,hp:roundHealth(Math.max(100,Math.min(ERLANG_HP,hp))),maxHp:ERLANG_HP,armor:.20,
    dir:-1,scale:1,giant:false,giantUntil:0,giantTurn:0,playerReachedThreshold:false,turn:0,next:t+.75,move:null,impact:null,walkAmount:0,walkPhase:0,blockAt:-Infinity,weaponAngle:.54,poseLean:0,poseBrace:0};
}
function fifthQuest(){
  switch(fifthScene){
    case 'garden':return fifthPeaches.size<orchardPeaches.length
      ? '靠近桃树按 E 吃蟠桃 · '+fifthPeaches.size+'/'+orchardPeaches.length
      : '前往蟠桃园东门，按 E 去瑶池';
    case 'banquet':
      if(!drankWine)return '走近酒桌，按 E 喝仙酒';
      return banquetCleared()?'走到瑶池出口，按 E 出门':'击退瑶池守卫 · '+banquetGuards.filter(guard=>guard.hp<=0).length+'/'+banquetGuards.length;
    case 'alchemyRoad':return '跳过云阶，到兜率宫门前按 E 进入';
    case 'alchemy':return eatenElixirs.size===goldenElixirs.length
      ? '走到丹房右侧，按 E 离开' : '靠近金丹按 E，逐颗吃下 · '+eatenElixirs.size+'/'+goldenElixirs.length;
    case 'gate':return '越过云阶，到南天门按 E 出天宫';
    case 'invasion':if(mansionLoot)return '靠近战利品，按 E 拾取 · '+mansionClaimed.size+'/2';
      return '迎战天庭 · '+armyGroups[armyGroupIndex()].name;
    case 'duel':return erlangHorseEnabled?'迎战'+erlangTitle+' · 留意化马冲锋':'迎战二郎神 · 注意兵刃和分身的预警';
    default:return '八卦炉';
  }
}
function showFifthRoute(){
  mode='play';
  for(const id of ['touch','hud','pause','energy','stamina','health','spellButton','cloudButton'])$(id).hidden=false;
  $('area').textContent=fifthAreas[fifthScene];
  const fighting=fifthCombat();
  $('counts').textContent=fighting?'如意金箍棒':'';
  $('staffButton').hidden=!fighting;
  $('giantStaffButton').hidden=!fighting||!hasGiantStaffSkill();
  $('cloneButton').hidden=!fighting||!hasGiantStaffSkill();
  $('bindButton').hidden=!progress.skills?.binding;
  $('heavenWarning').hidden=true;
  $('heavenBossHud').hidden=fifthScene!=='duel';
  if(fifthScene==='invasion'&&!mansionLoot)updateArmyHud();
  if(fifthScene==='duel'){
    $('heavenBossMeter').setAttribute?.('aria-label',erlangName+'生命值');
    renderErlangHealth();
  }
  $('hint').textContent=fighting?'A 挥棒 · D 巨化棍棒 · G 分身术 · H 定身 · 空格跳跃':'← → 移动 · 空格跳跃 · E 互动';
  showHealth();
  renderEnergy();
  renderStamina();
  chapterTwoQuest(fifthQuest());
  $('stage').focus?.({preventScroll:true});
  saveChapterFive();
}
function switchFifthScene(scene){
  fifthIntro=false;
  orchardEncounter=false;
  fifthScene=scene;
  checkpoint=90;
  cam=0;
  keys.clear();
  clearTransformation();
  groundWaves=[];
  particles.length=0;
  damageNumbers.length=0;
  immuneUntil=0;
  placePlayerOnGround(fifthRoutes[scene],checkpoint);
  resetBanquetEffects();
  if(scene==='duel')resetErlang();
  if(scene==='invasion')spawnArmyBoss();
  showFifthRoute();
}
function startChapterFive(saved){
  reset();
  clearHeavenCombat();
  chapter=saved?.chapter===6||['duel','furnace'].includes(saved?.phase)?6:5;
  armorConfiscated=chapter===6&&saved?.phase==='furnace';
  armyIndex=Math.max(0,Math.min(armyRoster.length-1,Math.floor(saved?.armyIndex??0)||0));
  mansionLoot=!!saved?.mansionLoot;
  mansionClaimed=claimedMansionRewards();
  if(mansionLoot&&mansionClaimed.size===2){mansionLoot=false;armyIndex=37;}
  sixthIntro=false;
  invasionEnemies=[];
  armyFootmen=[];
  armyArrows=[];
  defeatedFootmen=new Set(saved?.defeatedFootmen??[]);
  defeatedStars=new Set(saved?.defeatedStars??Array.from({length:Math.min(armyIndex,9)},(_,i)=>i));
  if(armyIndex<9)armyIndex=0;
  else if(armyIndex<37){
    if(!saved?.defeatedFootmen)for(let i=9;i<armyIndex;i++)defeatedStars.add(i);
    armyIndex=9;
  }else{
    for(let i=37;i<armyIndex;i++)defeatedStars.add(i);
    armyIndex=37;
  }
  $('armyBossHud').hidden=true;
  learned=true;
  hasStaff=true;
  swingAt=-Infinity;
  combo=0;
  restoreVitals(saved,150);
  energy=Math.max(0,Math.min(10,saved?.energy??5));
  fifthScene=chapter===6?(saved?.phase==='furnace'?'furnace':'duel'):
    Object.hasOwn(fifthRoutes,saved?.phase)?saved.phase:'garden';
  fifthPeaches=new Set(saved?.peaches??[]);
  fifthTrailTaken=new Set(saved?.trailPeaches??[]);
  drankWine=!!saved?.drankWine;
  eatenElixirs=new Set(saved?.elixirs??(saved?.ateElixir?goldenElixirs:[]));
  banquetGuards=banquetPosts.map(base=>{
    const post=base.kind==='ice'?base:rollGuardVariant(base);
    return {...post,...heavenSword,y:430,min:post.x-36,max:post.x+36,speed:88,
    hp:saved?.banquetDefeated?.includes(post.id)?0:post.maxHp,dir:-1,ground:true,vy:0,landing:null,
    strikeAt:0,readyAt:t+.6,castAt:0,spellReadyAt:t+1.4};
  });
  resetBanquetEffects();
  fifthComplete=!!saved?.fifthComplete;
  fifthIntro=chapter===5&&!saved?.phase;
  orchardEncounter=false;
  orchardBindingAt=-Infinity;
  if(fifthScene!=='garden')unlockBinding();
  resetErlang(saved?.bossHp);
  erlangBoss.playerReachedThreshold=!!saved?.bossThreshold;
  checkpoint=saved?.checkpoint??90;
  placePlayerOnGround(fifthRoutes[fifthScene],checkpoint);
  cam=Math.max(0,Math.min(fifthCameraLimit(),player.x-310));
  $('cover').hidden=true;
  $('pause').hidden=false;
  $('chapterLabel').textContent=chapter===6?'CHAPTER 06 / 二郎显圣':'CHAPTER 05 / 大闹天宫';
  if(fifthComplete){if(chapter===6)finishChapterFive();else finishArmyChapter();return;}
  if(fifthScene==='invasion')spawnArmyBoss();
  if(chapter===6&&!saved?.phase){
    sixthIntro=true;
    skyDialogue([
      ['arrival','瑶池赴会','观音菩萨带着惠岸行者前来赴会，却见宴席未开，才得知花果山战事。'],
      ['scout','惠岸探营','观音命惠岸先去探看。惠岸回禀悟空神通广大，天兵难以取胜，观音这才向玉帝举荐二郎真君。'],
      ['recommend','观音菩萨 · 凌霄宝殿','天兵接连失利。陛下可请灌江口二郎真君，他通晓变化，正可与悟空一战。'],
      ['recommend','玉帝','便依菩萨所奏，请二郎真君到花果山拿悟空。'],
      ['river','灌江口 · 二郎真君','既是菩萨举荐，我便带兵去花果山。先让天兵守住山路，我去会会悟空。'],
      ['river',{q:'观音菩萨举荐的二郎真君住在哪里？',a:['东海水晶宫','灌江口','灵台方寸山'],right:1,why:'观音菩萨向玉帝举荐了灌江口的二郎真君。'}],
      ['duel','花果山','二郎神按落云头，到了山前草地。悟空听见洞外传话，提着金箍棒走了出来。'],
      ['duel','梅山兄弟','二爷，山口已围住。我等守在此处，等你与大圣交手。'],
      ['duel',erlangName,'我乃灌江口二郎，奉诏而来。你便是齐天大圣？'],
      ['duel','孙悟空','原来是你这位小圣。既领了诏，就到草地上分个高下！'],
      ['duel','孙悟空','来得正好，且看俺老孙的金箍棒！']
    ],()=>{sixthIntro=false;switchFifthScene('duel');});
    return;
  }
  if(fifthScene==='furnace'){health=0;startFurnaceStory();return;}
  if(!fifthIntro){showFifthRoute();return;}
  skyDialogue([
    ['refusal','孙悟空 · 花果山','俺老孙已在花果山立了齐天大圣旗。若还要俺回去养马，休想！'],
    ['petition','托塔李天王 · 凌霄宝殿','陛下，孙悟空神通太强。巨灵神、哪吒接连败阵，我们打不过他。'],
    ['petition','太白金星','不如再招他上天，封作齐天大圣。只给他名号，不授实职，也不发俸禄。'],
    ['petition','玉帝','便依卿所奏。再去花果山，请齐天大圣上天。'],
    ['edict','太白金星 · 花果山','大圣，这回诏书写得明白。玉帝封你做齐天大圣，请随我上天。'],
    ['edict','孙悟空','既然名号写的是齐天大圣，老孙便随你走一遭。'],
    ['appointment','玉帝 · 凌霄宝殿','大圣既已上天，朕便托你看守蟠桃园。园中仙桃，好生照看。'],
    ['appointment',{q:'太白金星起初建议怎样安置孙悟空？',a:['封齐天大圣，不授实职，也不发俸禄','让他重做弼马温','让他统领天兵'],right:0,why:'太白金星提议用齐天大圣的名号安抚孙悟空。玉帝后来才让他看守蟠桃园。'}],
    ['orchard','蟠桃园 · 土地','这园里的蟠桃，过些日子要送到王母娘娘的蟠桃大会。'],
    ['orchard','蟠桃园 · 数日后','悟空天天巡园，给桃树浇水除草。眼看蟠桃一个个熟了，他想尝尝这些桃到底好不好吃。']
  ],()=>switchFifthScene('garden'));
}
function awaitingFairies(){
  return !progress.skills?.binding||!orchardBindingAt||orchardBindingAt===-Infinity;
}
function startOrchardEncounter(){
  orchardEncounter=true;
  orchardBindingAt=-Infinity;
  // Frame the whole group inside the narrower mobile viewport.
  cam=fifthCameraLimit();
  placePlayerOnGround(fifthRoutes.garden,YAOCHI_ENTRY_X-105);
  player.face=-1;
  chapterTwoDialogue([
    ['七仙女 · 蟠桃园','王母娘娘设蟠桃大会，命我们来摘桃。敢问大圣，这树上的仙桃怎么少了？'],
    ['孙悟空','先别忙着摘桃。蟠桃大会请了哪些仙家？可请俺齐天大圣？'],
    ['七仙女','三清、四御和各路仙家都在请帖上。我们未曾听说请大圣赴宴。'],
    ['孙悟空','好个蟠桃大会！诸位且站一站，待俺到瑶池看个究竟。']
  ],()=>{
    orchardBindingAt=t;
    unlockBinding();
    chirp(330,990,.42,0,.16,'triangle');
    talk('孙悟空 · 定身术','定！七仙女被定在原地。已解锁定身术，按 H 可定住敌人和首领 5 秒。',()=>{orchardEncounter=false;showFifthRoute();});
  });
}
function finishMansionRewards(){
  mansionLoot=false;
  armyIndex=37;
  chapterTwoDialogue([
    ['花果山','星宿退入云中，山谷里传来一声琵琶响。四大天王并肩落在山前。'],
    {q:'哪件法宝的声音先传进山谷？',a:['宝伞','宝剑','琵琶'],right:2,why:'先传来的是持国天王拨响琵琶的声音。'}
  ],()=>{spawnArmyBoss();showFifthRoute();});
}
function interactChapterFive(preview=false){
  const near=(x,radius=54)=>player.ground&&Math.abs(player.x+12-x)<=radius;
  if(fifthScene==='invasion'&&mansionLoot){
    const index=mansionRewards.findIndex((item,i)=>!mansionClaimed.has(i)&&!claimedMansionRewards().has(i)&&near(item.x));
    if(index<0)return;
    if(preview)return '拾取'+mansionRewards[index].name;
    mansionClaimed=claimedMansionRewards();
    mansionClaimed.add(index);
    progress.rewards??={};
    progress.rewards.mansions=[...mansionClaimed];
    if(index===0){
      progress.skills??={};
      progress.skills.powerUp=true;
      toast('习得巨化 · J 开启或解除');
    }else{
      maxHealth=roundHealth(maxHealth+40);
      health=roundHealth(Math.min(maxHealth,health+40));
      showHealth();
      saveChapterFive();
      toast('生命 +40 · 上限 +40 · '+healthText(health)+'/'+healthText(maxHealth),3);
      scatter(player.x+12,player.y+12,28,['#ffdfaa','#f58e79','#fff3ce'],85);
      chirp(392,660,.27,0,.12,'triangle');
    }
    if(mansionClaimed.size===2)finishMansionRewards();
    else chapterTwoQuest(fifthQuest());
    saveChapterFive();
    return;
  }
  if(fifthScene==='garden'){
    const i=orchardPeaches.findIndex((peach,i)=>!fifthPeaches.has(i)&&near(peach.x));
    if(i>=0){
      if(preview)return '吃蟠桃';
      const {x,y}=orchardPeaches[i];
      fifthPeaches.add(i);
      healFromPeach();
      energy=Math.min(10,energy+1);
      renderEnergy();
      scatter(x,y-31,24,['#f4b182','#f9e4aa','#e9989f'],90);
      if(fifthPeaches.size===orchardPeaches.length){
        chapterTwoDialogue([
          ['蟠桃园','悟空尝了一个，觉得香甜，又去尝下一棵树上的。等他回过神来，满园熟透的蟠桃都叫他吃光了。']
        ],showFifthRoute);
      }else{
        chapterTwoQuest(fifthQuest());
        saveChapterFive();
      }
    }else if(near(YAOCHI_ENTRY_X)){
      if(fifthPeaches.size<orchardPeaches.length){if(!preview)toast('还有桃树没去看。');return;}
      if(awaitingFairies()){
        if(preview)return '与七仙女交谈';
        startOrchardEncounter();
      }else{
        if(preview)return '进入瑶池';
        switchFifthScene('banquet');
      }
    }
  }else if(fifthScene==='banquet'){
    if(near(480)&&!drankWine){
      if(preview)return '喝仙酒';
      drankWine=true;
      saveChapterFive();
      chapterTwoDialogue([
        ['瑶池 · 酒香四溢','宴席已经排好，宾客还未入座。孙悟空揭开酒坛，连饮数盏。'],
        ['孙悟空','好酒！怎么脚下的云也打起旋来了？'],
        ['瑶池守卫','有人偷喝了仙酒！守住出口，别让他跑了！']
      ],showFifthRoute);
    }else if(near(YAOCHI_EXIT_X)&&drankWine){
      if(!banquetCleared()){if(!preview)toast('先击退瑶池守卫。');return;}
      if(preview)return '离开瑶池';
      switchFifthScene('alchemyRoad');
    }
  }else if(fifthScene==='alchemyRoad'&&near(ALCHEMY_ENTRY_X)){
    if(preview)return '进入兜率宫';
    switchFifthScene('alchemy');
  }else if(fifthScene==='alchemy'){
    const elixir=goldenElixirs.find(x=>!eatenElixirs.has(x)&&near(x,33));
    if(elixir!==undefined){
      if(preview)return '吃金丹';
      eatenElixirs.add(elixir);
      const done=eatenElixirs.size===goldenElixirs.length;
      health=done?maxHealth:Math.min(maxHealth,roundHealth(health+20));
      energy=done?10:Math.min(10,energy+1);
      refreshHealth();
      renderEnergy();
      scatter(elixir,374,32,['#fff2a5','#df9d55','#f9daa4'],105);
      chirp(390,780,.24,0,.11,'triangle');
      toast('吃下金丹 · '+eatenElixirs.size+'/'+goldenElixirs.length);
      chapterTwoQuest(fifthQuest());
      saveChapterFive();
      if(done)chapterTwoDialogue([
        ['孙悟空','三颗金丹都吃下了，眼前也清楚了。趁南天门还没封，得赶快下界！']
      ],showFifthRoute);
    }else if(near(ALCHEMY_EXIT_X)&&eatenElixirs.size===goldenElixirs.length){
      if(preview)return '离开兜率宫';
      switchFifthScene('gate');
    }
  }else if(fifthScene==='gate'&&near(FIFTH_GATE_X)){
    if(preview)return '出南天门';
    skyDialogue([
      ['return','花果山','悟空出了南天门，回到凡间。猴群迎上前来，他把天宫的事说了一遍。'],
      ['complaint','王母娘娘 · 凌霄宝殿','陛下，悟空吃尽蟠桃，又搅了瑶池仙宴。'],
      ['complaint','太上老君','臣的金丹也被他吃了。守门天兵说，他已逃回花果山。'],
      ['complaint','玉帝','着九曜星官、二十八星宿与四大天王率兵下界！'],
      ['return','老猴 · 花果山','大王，山外的云越压越低，已经看见九面星旗了！'],
      ['vanguard','九曜星官 · 花果山','孙悟空，出来领教九曜的本事！'],
      ['vanguard',{q:'玉帝派来的三批天将中，谁先到花果山？',a:['九曜星官','二十八星宿','四大天王'],right:0,why:'九曜星官先到，二十八星宿和四大天王随后出战。'}]
    ],()=>switchFifthScene('invasion'));
  }
}
function updateChapterFive(dt){
  if(mode==='capture'){updateErlangCapture(dt);return;}
  if(mode!=='play')return;
  const route=fifthRoutes[fifthScene];
  if(playerFrozen()){
    if(!player.ground)resolvePlayerVertical(route,dt);
  }else if(!updateTransformation(dt,route))moveStaffPlayer(route,dt);
  if(player.y>590){fallAndRespawn(route);return;}
  visitFifthTrailPeaches((id,x,y)=>{
    if(Math.abs(player.x+12-x)>25||!withinPeachHeight(y,29))return;
    fifthTrailTaken.add(id);
    healFromPeach();
    energy=Math.min(10,energy+1);
    renderEnergy();
    scatter(x,y,24,['#ffd39a','#f1a785','#f9edbd'],85);
    tone(740,.09);
    saveChapterFive();
  });
  if(fifthScene==='banquet'&&drankWine){
    updateBanquetCombat(dt,route);
    if(mode!=='play')return;
  }
  if(fifthScene==='invasion'){updateArmyBattle(dt);if(mode!=='play')return;}
  if(fifthScene==='duel'){
    updateGroundWaves(dt);
    updateFifthGuards(dt,route,erlangRetinue);
    updateErlangBoss(dt);
    if(mode!=='play')return;
  }
  if(['garden','alchemyRoad','gate'].includes(fifthScene)&&player.ground){
    const floor=route.find(p=>player.x>=p.x+18&&player.x+player.w<=p.x+p.w-18);
    if(floor&&floor.x+18>checkpoint){
      checkpoint=floor.x+18;
      saveChapterFive();
    }
  }
  cam+=(Math.max(0,Math.min(fifthCameraLimit(),player.x-310))-cam)*Math.min(1,dt*7);
}
function renderErlangHealth(){
  $('heavenBossHud').classList.remove('elite-health');
  $('heavenBossName').textContent=erlangTitle;
  $('heavenBossValue').textContent=healthText(erlangBoss.hp)+' / '+ERLANG_HP;
  $('heavenBossMeter').max=ERLANG_HP;
  $('heavenBossMeter').value=erlangBoss.hp;
}
function erlangStep(x,dt,speed){
  const boss=erlangBoss;
  const delta=x-boss.x;
  if(delta)boss.dir=Math.sign(delta);
  const step=Math.min(Math.abs(delta),speed*dt);
  boss.x+=step*Math.sign(delta);
  boss.walkAmount=step>0?1:0;
  boss.walkPhase+=step*.15;
}
function beginErlangMove(kind,px){
  const boss=erlangBoss;
  if(boss.move)return;
  const durations={slash:boss.giant?1.05:.47,thrust:boss.giant?1.12:.57,
    slam:boss.giant?1.6:1.14,grow:.92,shrink:.68,tiger:.78,horse:1,clones:2,laser:2,summon:1.2};
  const dir=Math.sign(px-boss.x)||boss.dir;
  const reach=boss.giant?140:77;
  const target=kind==='thrust'
    ? Math.max(30,Math.min(1400,boss.x+dir*(boss.giant?190:152)))
    : Math.max(30,Math.min(1400,kind==='slam'?px:boss.x+dir*(kind==='slash'?reach*.55:0)));
  boss.dir=dir;
  boss.walkAmount=0;
  $('heavenWarning').hidden=true;
  boss.move={kind,at:t,ends:t+durations[kind],from:boss.x,fromAngle:boss.weaponAngle,target,dir,aim:px};
  if(kind==='thrust')boss.move.tip=target+dir*(boss.giant?90:47);
  playErlangSkillCue(kind,boss.giant);
  if(kind==='grow'||kind==='tiger'||kind==='horse')scatter(boss.x,404,35,['#e9d0a1','#829fba','#ffd99a'],110);
}
function showErlangWarning(text){
  const label=$('heavenWarning');
  if(label.textContent!==text)label.textContent=text;
  label.hidden=false;
}
function erlangHitArea(x,radius,floor,amount){
  if(Math.abs(player.x+12-x)<=radius&&player.y+player.h>floor)heavenPlayerHit(amount);
  damageClonesNear(x,radius,floor,amount);
}
function erlangGroundImpact(x,radius,kind){
  erlangBoss.impact={x,radius,kind,at:t};
  shakeOnImpact(x,erlangBoss.giant?13:8,.32);
  scatter(x,427,erlangBoss.giant?100:64,['#fff5c1','#dba367','#9cb9cf'],185);
  playBossGroundImpact(erlangBoss.giant?'giant-axe':'heaven');
}
function updateErlangBoss(dt){
  const boss=erlangBoss;
  renderErlangHealth();
  if(health<=0||boss.playerReachedThreshold){beginErlangCapture(health>0);return;}
  if(enemyBound(boss))return;
  const px=player.x+12;
  const smooth=Math.min(1,dt*12);
  if(!boss.move){
    boss.weaponAngle+=(.54-boss.weaponAngle)*smooth;
    boss.poseLean*=1-smooth;
    boss.poseBrace*=1-smooth;
  }
  if(!boss.move&&boss.giant&&t>=boss.giantUntil&&t>=boss.next){
    boss.giant=false;
    boss.y=432;
    beginErlangMove('shrink',px);
  }
  if(!boss.move){
    let kind=boss.giant?erlangMelee[boss.giantTurn%erlangMelee.length]:erlangCombo[boss.turn%erlangCombo.length];
    if(kind==='summon'&&erlangRetinue.some(guard=>guard.hp>0))kind='slash';
    const range=kind==='slam'?280:boss.giant?190:123;
    if(['slash','thrust','slam'].includes(kind)&&Math.abs(px-boss.x)>range){
      erlangStep(px,dt,boss.giant?125:217);
    }else{
      boss.walkAmount=0;
      if(t>=boss.next){
        if(boss.giant)boss.giantTurn++;
        else boss.turn++;
        beginErlangMove(kind,px);
      }
    }
    return;
  }
  const move=boss.move;
  const {kind,target,from,dir,aim}=move;
  const age=Math.min(1,(t-move.at)/(move.ends-move.at));
  const left=Math.max(0,Math.ceil((move.ends-t-1e-6)*10)/10);
  animateErlangStrike(boss,move,age);
  if(kind==='laser'){
    boss.scale=1+2.2*heavenEase((t-move.at)/.65);
    boss.y=432-195*heavenEase((t-move.at)/.8);
    const firing=t>=move.ends;
    showErlangWarning(firing?'⚠ 天眼激光':'⚠ 天眼瞄准');
    if(!firing)return;
    if(!move.firingAt){move.firingAt=t;move.laserY=player.y+17;noiseHit(.8,.21,4800,700);chirp(780,410,.9,0,.13,'triangle');chirp(1170,615,.9,.025,.075,'sine');}
    if(!move.laserHit&&Math.abs(player.y+17-move.laserY)<21){
      move.laserHit=heavenPlayerHit(45);
    }
    if(t-move.firingAt<1)return;
    boss.move=null;boss.scale=boss.giant?4.2:1;boss.y=432;boss.next=t+.8;$('heavenWarning').hidden=true;return;
  }
  if(kind==='grow'||kind==='shrink'){
    boss.scale=1+3.2*heavenEase(kind==='grow'?age:1-age);
  }else if(kind==='slam'){
    boss.x=from+(target-from)*heavenEase(age/.73);
    boss.y=432-(boss.giant?178:110)*(age<.28?heavenEase(age/.28):age<.73?1:1-heavenEase((age-.73)/.27));
    showErlangWarning('⚠ 跳斩下砸 · '+left.toFixed(1)+' 秒');
  }else if(kind==='thrust'){
    boss.x=from+(target-from)*heavenEase((age-.63)/.37);
  }else if(kind==='clones'){
    showErlangWarning('⚠ 三个分身已锁定 · '+left.toFixed(1)+' 秒');
  }else if(kind==='summon'){
    showErlangWarning('⚠ 二郎神召唤天兵 · '+left.toFixed(1)+' 秒');
  }else if(kind==='tiger'||kind==='horse'){
    const horse=kind==='horse';
    const damage=horse?45:50;
    showErlangWarning(horse?(move.rushing?'⚠ 战马冲锋':'⚠ 七十二变 · 战马 '+left.toFixed(1)+' 秒'):
      (move.rushing?'⚠ 猛虎扑咬':'⚠ 七十二变 · 猛虎'));
    if(t>=move.ends){
      if(!move.rushing){
        move.rushing=true;
        move.stop=t+(horse?.90:.68);
        move.hit=false;
        move.cloneHits=new Set();
        noiseHit(.40,.28,1750,95);
        chirp(143,61,.36,0,.22,'sawtooth');
        if(horse){
          move.hoofAt=t;
          scatter(boss.x,418,32,['#fbefc5','#b3dbef','#e5b076'],130);
        }
      }
      const before=boss.x;
      boss.x=Math.max(27,Math.min(1403,boss.x+dir*(horse?790:610)*dt));
      if(horse&&t>=move.hoofAt){
        move.hoofAt=t+.10;
        scatter(boss.x-dir*27,428,8,['#f7daaa','#c8d7dd','#9eacb0'],85);
        noiseHit(.08,.17,710,120);
      }
      const rear=horse?45:49, front=horse?58:49;
      const swept=x=>x*dir>=before*dir-rear&&x*dir<=boss.x*dir+front;
      const floor=horse?354:361;
      if(!move.hit&&swept(px)&&player.y+player.h>floor){
        move.hit=heavenPlayerHit(damage);
        if(horse&&move.hit&&health>0){
          erlangStunUntil=t+3;
          player.vx=player.vy=0;
          jumpRequestedUntil=-1;
          slamActive=false;
          swingAt=-Infinity;
          scatter(px,player.y-8,28,['#fff3a7','#e6a644','#ffdf72'],105);
          shakeOnImpact(px,7,.22);
          toast('战马冲锋 · 眩晕 3 秒');
        }
      }
      for(const clone of combatClones){
        if(clone.y>floor&&swept(clone.x)&&!move.cloneHits.has(clone)){
          move.cloneHits.add(clone);
          damageCombatClone(clone,damage);
        }
      }
      if(health<=0){beginErlangCapture(false);return;}
      if(t<move.stop&&boss.x>27&&boss.x<1403)return;
    }
  }
  if(t<move.ends)return;
  const damage=boss.giant?100:20;
  if(kind==='grow'||kind==='shrink'){
    boss.giant=kind==='grow';
    boss.scale=boss.giant?4.2:1;
    if(boss.giant){
      boss.giantUntil=t+10;
      boss.giantTurn=0;
      erlangGroundImpact(boss.x,67,'grow');
    }
  }else if(kind==='slash'){
    const radius=boss.giant?132:71;
    erlangHitArea(target,radius,boss.giant?311:371,damage);
    if(boss.giant)erlangGroundImpact(target,radius,'slash');
    else{boss.impact={x:target,radius,kind,at:t};noiseHit(.19,.20,3700,280);}
  }else if(kind==='thrust'){
    const tip=move.tip;
    erlangHitArea((from+tip)/2,Math.abs(tip-from)/2+22,boss.giant?346:373,damage);
    boss.impact={x:tip,radius:52,kind,at:t};
    noiseHit(.21,.23,4900,290);
  }else if(kind==='slam'){
    boss.y=432;
    const radius=boss.giant?ERLANG_SLAM_REACH.giant:ERLANG_SLAM_REACH.normal;
    erlangHitArea(target,radius,boss.giant?313:367,damage);
    erlangGroundImpact(target,radius,'slam');
    emitGroundWaves(target,432,30,32);
  }else if(kind==='clones'){
    for(const x of erlangCloneColumns(aim)){
      erlangHitArea(x,ERLANG_CLONE_REACH,322,25);
      scatter(x,419,31,['#c9e8f5','#fcf1b7','#809fc7'],130);
    }
    boss.impact={x:erlangCloneColumns(aim)[1],radius:112+ERLANG_CLONE_REACH,kind,at:t};
    noiseHit(.25,.26,4300,210);
  }
  if(kind==='summon')summonErlangRetinue();
  boss.move=null;
  boss.next=t+(boss.giant?1.32:.63);
  $('heavenWarning').hidden=true;
  if(health<=0)beginErlangCapture(false);
}
function erlangCloneColumns(x){
  const center=Math.max(145,Math.min(1285,x));
  return [center-112,center,center+112];
}
function beginErlangCapture(forced){
  clearGuardControl();
  clearTransformation();
  slamActive=false;
  combatClones.length=0;
  staffWaves.length=0;
  groundWaves=[];
  keys.clear();
  for(const id of ['quest','heavenBossHud','heavenWarning'])$(id).hidden=true;
  const boss=erlangBoss;
  boss.move=null;
  boss.scale=1;
  boss.y=432;
  erlangCapture={at:t,forced,caughtAt:null,guards:[],restrained:false};
  mode='capture';
  if(forced)showErlangWarning('二郎神 · 化虎追袭');
  else catchWukong(t);
}
function catchWukong(at){
  const center=player.x+12;
  const guards=[[-1,155,-15],[1,135,14],[1,222,31]].map(([side,distance,offset])=>({
    from:Math.max(0,Math.min(1420,center+side*distance)),offset
  }));
  Object.assign(erlangCapture,{caughtAt:at,guards,playerY:player.y});
  $('touch').hidden=true;
  keys.clear();
  showErlangWarning(erlangCapture.forced?'巨虎擒拿 · 天兵赶来':'天兵赶来');
}
function updateErlangCapture(dt){
  const capture=erlangCapture;
  if(capture.caughtAt===null){
    const age=t-capture.at;
    moveStaffPlayer(fifthRoutes.duel,dt,1430,0);
    cam+=(Math.max(0,Math.min(fifthCameraLimit(),player.x-310))-cam)*Math.min(1,dt*9);
    if(age<.24)return;
    const boss=erlangBoss;
    const gap=player.x+12-boss.x;
    const lift=player.y+player.h-boss.y;
    boss.dir=Math.sign(gap)||boss.dir;
    const travel=1160*dt;
    boss.x+=Math.sign(gap)*Math.min(Math.abs(gap),travel);
    boss.y+=Math.sign(lift)*Math.min(Math.abs(lift),travel*.67);
    if(t>=(capture.trailAt??0)){
      capture.trailAt=t+.045;
      scatter(boss.x-boss.dir*32,boss.y-14,5,['#edb46c','#db8250','#e8d59a'],116);
    }
    if(Math.abs(player.x+12-boss.x)>28||Math.abs(player.y+player.h-boss.y)>35)return;
    catchWukong(t);
  }
  const age=t-capture.caughtAt;
  if(health>0){
    health=0;
    refreshHealth();
    noiseHit(.38,.34,1700,95);
    shakeOnImpact(player.x+12,8,.30);
    scatter(player.x+12,player.y+12,40,['#f6cc8e','#d78664'],110);
  }
  const settle=heavenEase(age/.45);
  player.y=erlangCapture.playerY+(432-player.h-erlangCapture.playerY)*settle;
  if(capture.forced)erlangBoss.y=player.y+player.h;
  if(age>=1.10&&!erlangCapture.restrained){
    erlangCapture.restrained=true;
    confiscateArmor();
    scatter(player.x+12,player.y+20,21,['#efba58','#fff1b2','#af6231'],74);
    showErlangWarning('天兵合围 · 卸去披挂');
    noiseHit(.20,.14,1850,350);
    saveChapterFive();
  }
  if(age>=1.90)startFurnaceStory();
}
function startFurnaceStory(){
  confiscateArmor();
  fifthScene='furnace';
  cam=0;
  checkpoint=90;
  erlangCapture=null;
  placePlayerOnGround(fifthRoutes.furnace,560);
  for(const id of ['heavenWarning','heavenBossHud','health','stamina','energy','touch','quest','hud'])$(id).hidden=true;
  saveChapterFive();
  skyDialogue([
    ['prisoner','南天门外 · 二郎神','孙悟空已擒。金甲、凤翅冠和步云履都卸下了，收了他的金箍棒，押上天庭复命！'],
    ['escort','南天门 · 押送','天兵给悟空缚上绳索，穿过南天门。一路云廊，守卫换了三班。'],
    ['corridor','孙悟空 · 云廊','俺老孙还醒着呢。你们这般急着赶路，是怕我再打出去么？'],
    ['sentence','凌霄宝殿 · 玉帝','将他押到兜率宫，交给太上老君。'],
    ['sentence',{q:'玉帝下令把悟空押到哪里？',a:['御马监','水晶宫','兜率宫'],right:2,why:'玉帝命天兵把悟空押往兜率宫，交给太上老君。'}],
    ['imprison','兜率宫 · 八卦炉','天兵将悟空押入炉中。铜门落锁，炉缝渐渐亮起。'],
    ['consult','玉帝 · 兜率宫','老君，悟空已关进炉里。接下来如何处置？'],
    ['consult','太上老君 · 兜率宫','他吞了金丹，我便用八卦炉炼化丹力。请陛下命人守住炉门，静候炉火。'],
    ['consult','玉帝 · 兜率宫','准。兜率宫由你看守，炉中若有异动，即刻来报。']
  ],finishChapterFive);
}
function finishChapterFive(){markChapterComplete(6);
  fifthComplete=true;
  mode='end';
  for(const id of ['pause','touch','hud','quest','health','energy','stamina','dialog'])$(id).hidden=true;
  $('ending').hidden=false;
  $('ending').innerHTML='<div class="ending-summary"><span class="eyebrow">CHAPTER COMPLETE</span><h2>身 入 八 卦 炉</h2><div class="cn-title">第六关完成 · 二郎显圣</div><p>孙悟空被押入八卦炉。炉火已起，故事未完。</p></div><div class="ending-actions"><button class="primary next-chapter" id="nextSeventh">第七关 · 五行山 →</button><button class="subtle" id="replayFifth">再游第六关 ↻</button></div>';
  $('nextSeventh').onclick=()=>startChapterFresh(7);
  $('replayFifth').onclick=()=>startChapterFresh(6);
  $('status').textContent='第六关完成 · 身入八卦炉';
  saveChapterFive();
  unlockNextChapter(7,{intro:true});
  tone(392,.4);
}

function visitFifthTrailPeaches(visit){
  const peaches=fifthTrailPeaches[fifthScene]??[];
  for(const [index,[x,y]] of peaches.entries()){
    const id=fifthScene+':'+index;
    if(!fifthTrailTaken.has(id))visit(id,x,y);
  }
}
function drawSixthIntro(){
  const p=heavenEase((t-skyShotAt)/2.5);
  const gait={walkAmount:p<1?1:0,walkPhase:t*10};
  if(skyShot==='arrival'||skyShot==='scout'){
    drawBanquetHall(0,false);
    const x=skyShot==='arrival'?290:290+52*p;
    drawCourtGuest('guanyin',610,434,-1);
    contactShadow(x,432,90);
    drawCourtPortrait(x,432,1.38,1,'huian',skyShot==='scout'?.17*Math.sin(p*Math.PI):0);
  }else if(skyShot==='river'){
    // The messenger finds Erlang on the riverbank below the mountains.
    drawMountainValley();
    rect(0,351,W,137,lightGradient(0,351,0,488,[[0,'#96bfb0'],[1,'#326977']]));
    for(let i=0;i<104;i++)rect((i*97+t*13)%1040-62,353+i*29%113,16+i%47,2,'#fff4c161');
    sevenPine(85,440,1.7);sevenPine(880,447,1.45);
    drawSurfaceFloor({x:0,y:430,w:W},0,'stone');
    drawCourtPortrait(295,431,1.3,1,'envoy');
    drawErlangBody(682-132*p,430,-1,1.55,.38,gait);
  }else{
    drawErlangMeadow(80);
    const walk=114*p;
    drawErlangBody(710-walk,432,-1,1.25,.34,gait);
    drawStoryMonkey(220+walk,432,1,1.1,0,true,p<1);
    for(const x of [770,832,890])drawHeavenOfficer(x,432,'thunder',-1,false);
  }
}
function drawGuanyin(x,y){
  ctx.save();
  ctx.translate(x,y);
  glow(0,-77,99,'#fff0bf65');
  ctx.beginPath();ctx.arc(0,-76,30,0,Math.PI*2);
  ctx.strokeStyle='#dfc98e';ctx.lineWidth=1.5;ctx.stroke();
  const sway=Math.sin(t*1.6)*1.3;
  poly([[-13,-69],[-23,-45],[-31,-12],[-39+sway,1],[35+sway,1],[26,-18],[18,-49],[11,-69]],'#a3b9b5');
  poly([[-11,-67],[-19,-42],[-24,-12],[-30,0],[27,0],[20,-22],[12,-57]],'#f5f0e4');
  poly([[-9,-56],[-4,-36],[-9,-5],[1,0],[7,-31],[9,-58]],'#d4dfd5');
  poly([[-3,-55],[3,-53],[2,-17],[8,-2],[0,0],[-3,-22]],'#fff9eb');
  poly([[-12,-79],[-10,-91],[0,-100],[11,-91],[14,-65],[9,-55],[7,-77]],'#fff8e9');
  poly([[-8,-80],[-7,-88],[6,-88],[9,-79],[6,-70],[0,-67],[-6,-72]],'#efc6aa');
  rect(-5,-80,3,1,'#60504b');rect(3,-80,3,1,'#60504b');
  rect(0,-74,3,1,'#b8756d');rect(0,-84,1,2,'#d47f6e');
  poly([[-8,-89],[0,-96],[8,-89],[3,-88],[-3,-88]],'#c9ab69');
  rect(-2,-94,4,4,'#e5ba7e');
  poly([[-16,-52],[-22,-38],[-12,-33],[-3,-49],[-6,-52],[-14,-40]],'#fff5e3');
  rect(-5,-51,4,9,'#efc6aa');
  poly([[14,-49],[22,-35],[17,-29],[10,-39]],'#eee8d7');
  rect(17,-36,4,9,'#edc3a3');
  poly([[17,-31],[23,-31],[25,-23],[22,-20],[16,-22]],'#c4e2d1');
  rect(19,-36,2,7,'#edf7df');
  for(let i=0;i<7;i++){
    const px=(i-3)*10;
    poly([[px-11,0],[px,-12-Math.abs(i-3)],[px+12,0],[px,9]],i%2?'#cd929f':'#edb9bf');
    poly([[px-7,0],[px,-8],[px+7,0]],'#f9dbcf');
  }
  rect(-29,8,58,3,'#bba173');
  ctx.restore();
}
function drawChapterFive(){
  if(courtParties[skyShot]){drawHeavenAudience(skyShot);return;}
  if(sixthIntro){drawSixthIntro();return;}
  if(skyShot==='orchard'){
    drawFifthLandscape('garden',0);
    drawStoryMonkey(197,430,1,1.2,0,true);
    drawCourtPortrait(356,430,.89,-1,'earth');
    return;
  }
  if(skyShot==='refusal'||skyShot==='edict'||skyShot==='return'){
    drawFourthCave(0);
    if(skyShot==='edict')drawTaibai(295,432);
    drawStoryMonkey(skyShot==='return'?369:135,432,1,1.1,0,true);
    return;
  }
  if(skyShot==='vanguard'){
    drawErlangMeadow(0);
    drawStoryMonkey(254,432,1,1.25,0,true);
    for(let i=0;i<3;i++){
      const star=armyRoster[i];
      sevenAt(594+i*112,432,1.43,-1);
      drawStarOfficerBody(star,0,Math.sin(t*3+i));
      poly([[8,-37],[14,-36],[19,-28],[17,-23],[10,-27]],star.color);
      rect(12,-29,5,5,'#f4c07b');
      sevenAt(18,-27,1,1,.18);drawArmyWeapon(star);ctx.restore();
      rect(14,-29,7,5,'#efbc91');ctx.restore();
    }
    return;
  }
  if(fifthScene==='furnace'&&skyShot){drawErlangEscort();return;}
  drawFifthLandscape(fifthScene,cam);
  if(fifthScene==='invasion')drawArmyBattle(cam);
  visitFifthTrailPeaches((id,x,y)=>peach(x-cam,y));
  if(orchardEncounter)drawOrchardFairies(cam);
  if(fifthScene==='banquet'&&drankWine)drawBanquetCombat(cam);
  if(fifthScene==='duel'){
    drawGroundWaves(cam);
    for(const guard of erlangRetinue)if(guard.hp>0)drawFifthGuard(guard,cam);
    drawErlangBoss(cam);
  }
  if(transformedForm)drawTransformation(cam);
  else if(fifthScene!=='furnace'){
    if(mode==='capture'&&health===0){
      ctx.save();
      ctx.translate(player.x+12-cam,player.y+30);
      ctx.rotate(-Math.PI/2);
      monkey(0,-16,player.face,false,1,false,true);
      ctx.restore();
    }else if(mode==='capture'||t>=immuneUntil||Math.floor(t*22)%2===0){
      drawPlayerMonkey(player.x+12-cam,player.y+1,player.face,player.ground&&!!player.vx,1,false,true);
      if(mode==='play'&&hasStaff)drawStaff(cam);
    }
  }
  if(mode==='capture')drawCaptureGuards(cam);
  if(playerStunnedByErlang())drawStunnedWukong(cam);
  else if(t<frozenUntil)drawFrozenWukong(cam);
  drawParticles(cam);
}
function drawCaptureGuards(c){
  if(erlangCapture.caughtAt===null)return;
  const age=t-erlangCapture.caughtAt;
  if(age<.15)return;
  const center=player.x+12;
  const y=player.y+player.h;
  for(const [i,guard] of erlangCapture.guards.entries()){
    const arrival=heavenEase((age-.15-i*.09)/.75);
    const target=center+guard.offset;
    const x=guard.from+(target-guard.from)*arrival;
    const face=Math.sign(center-x)||1;
    const holding=erlangCapture.restrained;
    drawHeavenOfficer(x-c,432,i===0?'thunder':'flame',face,holding,1,
      holding?1.42:.21,{walkAmount:holding?0:1-arrival*.6,walkPhase:age*17+i*2});
    if(holding){
      const start=x-c+face*6, end=center-c+guard.offset*.35;
      poly([[start,414],[start,420],[end,y-7],[end,y-12]],'#769299');
      rect(end-2,y-13,5,5,'#d6b195');
    }
  }
}
function drawBanquetCombat(c){
  drawHeavenHazards(c);
  for(const guard of banquetGuards){
    if(guard.hp<=0)continue;
    const x=guard.x-c;
    if(guard.frost||guard.castAt)glow(x,guard.y-32,38,heavenUniforms[guard.kind][4]+'77');
    drawFifthGuard(guard,c);
  }
}
function drawStunnedWukong(c,until=erlangStunUntil){
  const x=player.x+12-c,y=player.y-20;
  glow(x,y,28,'#ffd36c50');
  for(let i=0;i<4;i++){
    const angle=t*7+i*Math.PI/2;
    const sx=x+Math.round(Math.cos(angle)*20), sy=y+Math.round(Math.sin(angle)*7);
    const size=i%2?3:5;
    poly([[sx,sy-size],[sx+2,sy-2],[sx+size,sy],[sx+2,sy+2],
      [sx,sy+size],[sx-2,sy+2],[sx-size,sy],[sx-2,sy-2]],i%2?'#ffd160':'#fff4bb');
  }
  drawBodhiLabel('眩晕 '+Math.max(0,until-t).toFixed(1)+' 秒',x,y-18);
}
function drawMovementSlow(c){
  if(chapter===7){
    sevenMotes(player.x-c-8,player.y+16,39,21,10,'#de994e',1);
    drawBodhiLabel('流沙 · 减速',player.x+12-c,player.y-18);
    return;
  }
  const x=player.x+12-c,y=player.y+17;
  glow(x,y,32,'#a6e5ff55');
  for(let i=0;i<16;i++){
    const phase=(t*.8+i*.137)%1;
    const px=x+Math.sin(i*2.4+t*.9)*(15+i%3*4);
    const py=y-29+phase*58;
    ctx.save();
    ctx.globalAlpha=Math.sin(phase*Math.PI)*.85;
    rect(px-2,py,5,1,'#e9fbff');
    rect(px,py-2,1,5,'#c0edff');
    ctx.restore();
  }
  for(const side of [-1,1]){
    poly([[x+side*9,y+11],[x+side*15,y-2],[x+side*18,y+13]],'#a6dbef9a');
  }
}
function drawFrozenWukong(c){
  const x=player.x+12-c,y=player.y+player.h;
  glow(x,y-20,44,'#98e6ffa4');
  poly([[x-19,y],[x-23,y-27],[x-11,y-45],[x+7,y-48],[x+23,y-29],[x+18,y-1]],'#7ec8ec9e');
  poly([[x-19,y],[x-14,y-30],[x-11,y-45],[x-2,y-36],[x-6,y-8]],'#d7f8ffaf');
  poly([[x+7,y-48],[x+23,y-29],[x+18,y-1],[x+10,y-22]],'#b7edffb9');
  poly([[x-2,y-36],[x+9,y-22],[x+3,y-12],[x+9,y-3],[x+11,y-5],[x+7,y-13],[x+12,y-24]],'#e5fbffe0');
  drawBodhiLabel('冰封 '+((frozenUntil-t).toFixed(1))+' 秒',x,y-72);
}
function drawErlangMeadow(c){
  drawValleyBackdrop(false,c);
  for(let i=0;i<13;i++)sevenPine(i*101-c*.44,422,.48+(i*31%57)*.01);
  poly([[0,394],[155,382],[322,400],[530,379],[739,389],[W,374],[W,432],[0,432]],'#82a066');
  const floor=fifthRoutes[fifthScene==='invasion'?'invasion':'duel'][0];
  drawSurfaceFloor(floor,c,'field');
  rect(floor.x-c,floor.y,floor.w,13,'#557e45');
  rect(floor.x-c,floor.y,floor.w,3,'#a9ba73');
  for(let worldX=12;worldX<floor.w;worldX+=17){
    const x=worldX-c;
    if(x<-10||x>W+10)continue;
    const height=3+worldX%7;
    poly([[x-3,432],[x-5,432-height],[x,430],[x+3,430-height*.7],[x+4,432]],'#678e50');
    if(worldX%5===0)rect(x-1,430-height,3,2,'#e7ce86');
  }
}
function drawFifthLandscape(scene,c){
  if(scene==='duel'||scene==='invasion'){drawErlangMeadow(c);return;}
  if(scene==='gate'){
    drawCloudRoadBackground(c,fifthRoutes.gate);
    drawSouthHeavenGate(FIFTH_GATE_X-c,430);
    if(mode==='play')drawBodhiLabel('[ E ] 出南天门',FIFTH_GATE_X-c,176);
  }else if(scene==='alchemyRoad'){
    drawCloudRoadBackground(c,fifthRoutes.alchemyRoad);
    drawCelestialGate(78-c,430,'瑶池外');
    drawCelestialGate(ALCHEMY_ENTRY_X-c,430,'兜率宫');
    if(mode==='play')drawBodhiLabel('[ E ] 进入兜率宫',ALCHEMY_ENTRY_X-c,202);
  }else if(scene==='garden'){
    drawCloudRoadBackground(c,fifthRoutes.garden);
    for(const [i,fruit] of orchardPeaches.entries())drawOrchardTree(fruit.x-c,fruit.y,!fifthPeaches.has(i),i);
    drawCelestialGate(YAOCHI_ENTRY_X-c,430,'瑶池');
    for(const x of [128,410,1116]){
      const post=x-c;
      rect(post-3,307,6,123,'#75383a');rect(post-2,309,2,119,'#cc8053');
      rect(post-12,422,24,8,'#71413b');rect(post-9,421,18,3,'#ffd27d');
      rect(post-6,309,39,5,'#784739');rect(post-4,309,36,1,'#ffd282');
      sevenDisc(post,304,5,'#e7b460');drawPalaceLamp(post+24,312,.56);
      for(let i=0;i<4;i++)rect(x-c-21+i*12,426-i%2*4,4,3,'#d998a9');
    }
    if(mode==='play'){
      const entry=fifthPeaches.size<orchardPeaches.length?'摘完蟠桃后进入瑶池':
        awaitingFairies()?'[ E ] 与七仙女交谈':'[ E ] 进入瑶池';
      drawBodhiLabel(entry,YAOCHI_ENTRY_X-c,202);
    }
  }else if(scene==='banquet')drawBanquetHall(c,true);
  else if(scene==='alchemy')drawElixirRoom(c);
  else if(scene==='furnace')drawFurnaceChamber('captive','imprison');
}
function drawBanquetHall(c,playable){
  drawPalaceHall('feast',c);
  for(const center of [190,480,752]){
    const x=center-c;
    contactShadow(x,playable?414:390,171);
    sevenAt(x,playable?414:390,1);
    for(const side of [-1,1]){
      const xx=side*72;
      rect(xx-5,-30,10,30,'#73343b');rect(xx-2,-27,2,22,'#d3834e');
      rect(xx-8,-4,16,5,'#ad6642');
    }
    rect(-82,-48,164,25,'#723039');rect(-85,-49,170,8,'#c88049');
    rect(-85,-49,170,2,'#ffdf8b');rect(-79,-27,158,2,'#eeb267');
    for(let i=-4;i<=4;i++){
      const dx=i*17;
      poly([[dx-6,-34],[dx,-39],[dx+6,-34],[dx,-29]],'#ebac65');
      rect(dx-2,-35,4,2,'#953e3b');
    }
    for(const dx of [-54,54]){
      sevenOval(dx,-50,13,3,'#ffeab4');rect(dx-2,-57,4,7,'#69a49b');
      poly([[dx-9,-64],[dx+9,-64],[dx+5,-56],[dx-5,-56]],'#518685');
      rect(dx-9,-64,18,2,'#ffe69c');rect(dx-6,-61,3,3,'#a4dbb8');
    }
    if(center!==480){
      for(const dx of [-13,0,13]){
        sevenOval(dx,-58,8,9,'#d98073');sevenOval(dx-1,-60,6,6,'#ffbd96');
        poly([[dx,-65],[dx+2,-70],[dx+9,-71],[dx+5,-66]],'#547d5c');
      }
    }
    sevenOval(0,-51,28,4,'#fee8b9');rect(-19,-50,38,2,'#8cb2a4');
    ctx.restore();
  }
  if(!playable)return;
  if(!drankWine){
    const x=480-c;
    glow(x,344,54,'#ffcf7175');
    sevenAt(x,361);
    poly([[-12,-27],[12,-27],[11,-22],[19,-15],[16,0],[-16,0],[-19,-15],[-11,-22]],'#70334a');
    rect(-15,-29,30,5,'#b84d3d');rect(-13,-25,26,2,'#ffcc73');
    rect(-17,-16,34,3,'#ffaa58');rect(-13,-13,3,8,'#d06752');
    sevenDisc(0,-10,7,'#f7bc61');rect(-2,-14,4,8,'#bc4039');
    ctx.restore();
    drawBodhiLabel('[ E ] 喝仙酒',x,323);
  }
  const open=drankWine&&banquetCleared();
  drawHallDoor(YAOCHI_EXIT_X-c,430,open);
  drawBodhiLabel(!drankWine?'瑶池出口':open?'[ E ] 出瑶池':'守卫封锁出口',YAOCHI_EXIT_X-c,254);
}
function drawElixirRoom(c){
  const open=eatenElixirs.size===goldenElixirs.length;
  drawAlchemyRoom(c,ALCHEMY_EXIT_X,open);
  // Before the arrest the same furnace is closed and the elixirs are still on display.
  sevenAt(296-c,430);ctx.translate(-548,-430);
  drawBronzeFurnace(false,false);
  sevenMotes(449,233,180,157,28,'#ffbd64',.25);
  ctx.restore();
  const x=560-c;
  contactShadow(x,430,264);
  rect(x-132,289,264,141,'#362032');
  rect(x-125,296,250,131,'#62353d');
  for(const dx of [-120,120]){
    sevenBand(x+dx-4,302,8,123,['#794031','#edb060','#984739']);
    rect(x+dx-8,418,16,11,'#493844');
  }
  for(const y of [292,382]){
    rect(x-136,y,272,9,'#a95939');rect(x-136,y,272,3,'#f3be72');
  }
  for(const elixir of goldenElixirs){
    const xx=elixir-c;
    rect(xx-27,392,54,25,'#482a36');rect(xx-24,395,48,19,'#81433b');
    rect(xx-5,401,10,4,'#e1a453');
    poly([[xx-19,372],[xx+19,372],[xx+13,381],[xx-13,381]],'#9bc3a7');
    rect(xx-15,373,30,2,'#ffffd6');
    if(eatenElixirs.has(elixir))continue;
    const yy=363+Math.sin(t*3+elixir)*2;
    glow(xx,yy,32,'#ffb73291');
    sevenDisc(xx,yy,8,'#cd813e');sevenDisc(xx,yy-1,6,'#ffc464');rect(xx-4,yy-5,4,3,'#fffacc');
    if(mode==='play'&&nearFourth(elixir,33))drawBodhiLabel('[ E ] 吃一颗金丹',xx,318);
  }
  drawBodhiLabel(open?'[ E ] 出兜率宫':'兜率宫出口',ALCHEMY_EXIT_X-c,254);
}
function drawOrchardTree(x,y,hasFruit,index){
  contactShadow(x,y,97,true);
  tree(x,y,1,true,false);
  if(hasFruit){
    poly([[x-27,y-122],[x-20,y-115],[x-21,y-107],[x-24,y-115]],'#664438');
    poly([[x+37,y-108],[x+43,y-103],[x+41,y-94]],'#664438');
  }
  for(let j=0;j<8;j++){
    const px=x-53+(j*29)%104+Math.sin(t+j)*10;
    const py=y-122+(t*12+j*33+index*19)%116;
    rect(px,py,4,2,'#f3bcba');
  }
  if(hasFruit){
    peach(x-21,y-110,false);peach(x+41,y-96,false);
    glow(x,y-49,35,'#ffc89964');
    peach(x,y-47);
    if(mode==='play'&&Math.abs(player.x+12-(x+cam))<65)drawBodhiLabel('[ E ] 吃蟠桃',x,y-202);
  }
}
function drawFurnace(interior,open){
  const x=548,y=413;
  glow(x,y-96,177,'#ff874b84');
  contactShadow(x,y+17,188);
  rect(x-64,y-13,128,13,'#53363e');
  for(const dx of [-52,38]){rect(x+dx,y-8,14,24,'#543b42');rect(x+dx-3,y+10,20,7,'#bc7c56');}
  ctx.save();
  if(interior)ctx.globalAlpha*=.42;
  poly([[x-77,y-27],[x-86,y-61],[x-66,y-105],[x-49,y-114],[x-45,y-135],[x+45,y-135],
    [x+49,y-114],[x+66,y-105],[x+86,y-61],[x+77,y-27],[x+54,y-9],[x-54,y-9]],'#64414b');
  poly([[x-72,y-31],[x-79,y-61],[x-59,y-98],[x+59,y-98],[x+79,y-61],[x+72,y-31],
    [x+46,y-17],[x-46,y-17]],'#af7457');
  ctx.restore();
  rect(x-58,y-99,116,6,'#ebaa69');
  ctx.save();
  if(open){ctx.translate(x+46,y-129);ctx.rotate(1.67*heavenEase((t-seventhOpenAt)/.55));ctx.translate(-x-46,-y+129);}
  rect(x-56,y-135,112,10,'#d49b69');rect(x-34,y-148,68,13,'#84544e');
  ctx.restore();
  for(const dx of [-63,57]){rect(x+dx,y-85,7,47,'#e3a367');rect(x+dx-2,y-53,11,4,'#fed08a');}
  if(!interior){
    rect(x-30,y-82,60,59,'#4a333e');
    rect(x-27,y-79,54,52,'#734b45');
    rect(x-2,y-76,4,46,'#ffc071');
    rect(x-20,y-54,10,4,'#ecb078');rect(x+10,y-54,10,4,'#ecb078');
  }
  for(let i=0;i<9;i++){
    const h=(t*28+i*19)%128;
    const fx=x+(i*23)%74-36+Math.sin(t*3+i)*9;
    rect(fx,y-128-h,2+i%3,3,h>90?'#f4c29a6d':'#ffba6a');
  }
}

const erlangHorseColors={coat:'#a9c2ce',shade:'#647d9b',light:'#e4eef0',mane:'#3d536c'};
function drawErlangHorse(x,y,move){
  const gallop=move.rushing?t*34:move.ends-t<.28?t*14:null;
  const lift=move.rushing?Math.round(Math.sin(gallop*2)*2):0;
  if(move.rushing){
    for(let i=0;i<4;i++){
      const offset=(t*650+i*38)%152;
      const sx=x-move.dir*(40+offset);
      const sy=y-12-i*11;
      ctx.save();
      ctx.globalAlpha=(1-offset/152)*.58;
      rect(Math.min(sx,sx-move.dir*(18+i*8)),sy,18+i*8,2,i%2?'#fbd497':'#b7eaff');
      ctx.restore();
    }
  }
  {
    ctx.save();
    ctx.translate(x,y+lift);
    ctx.scale(move.dir*1.28,1.28);
    drawHeavenHorse(erlangHorseColors,0,0,false,gallop);
    poly([[6,-43],[18,-38],[19,-27],[13,-20],[7,-29]],'#384d64');
    poly([[8,-40],[16,-36],[16,-28],[13,-24],[9,-30]],'#e0ab62');
    rect(12,-35,3,5,'#fff0be');
    ctx.restore();
  }
}
function drawErlangBoss(c){
  const boss=erlangBoss;
  if(!boss)return;
  const x=boss.x-c;
  const move=boss.move;
  if(move?.kind==='laser'){
    const eyeX=x+boss.dir*(1+boss.poseLean)*1.08*boss.scale, eyeY=boss.y-(47-boss.poseBrace*.26)*1.08*boss.scale;
    glow(eyeX,eyeY,40+heavenEase((t-move.at)/2)*35,'#7be9df8a');
    const targetY=move.laserY??player.y+17;
    ctx.save();ctx.beginPath();ctx.moveTo(eyeX,eyeY);
    ctx.lineTo(boss.dir>0?W:0,targetY);
    ctx.strokeStyle=move.firingAt?'#59e5d5':'#a0f5ed';
    ctx.lineWidth=move.firingAt?14:1;ctx.stroke();
    if(move.firingAt){ctx.strokeStyle='#fff3dc';ctx.lineWidth=4;ctx.stroke();}
    ctx.restore();
  }
  const age=move?Math.min(1,(t-move.at)/(move.ends-move.at)):0;
  if(boss.impact)drawBossImpactRing(boss.impact.x-c,432,boss.impact.at,boss.impact.radius+32,'#c6d9fc');
  if(mode==='play'&&move){
    if(!move.rushing)drawBossAura(x,boss.y-43*boss.scale,65+boss.scale*13,'#a7c7ef54',age);
    if(move.kind==='clones'){
      drawErlangSkyClones(move,c,age);
    }else if(move.kind==='slam'){
      const radius=boss.giant?ERLANG_SLAM_REACH.giant:ERLANG_SLAM_REACH.normal;
      const tx=move.target-c;
      rect(tx-radius,428,radius*2,4,'#ba645e');
      rect(tx-radius,426,radius*2*age,2,'#ffe2a4');
    }
  }
  contactShadow(x,432,38*boss.scale,true);
  if(move?.kind==='horse'&&(move.rushing||age>.30)){
    drawErlangHorse(x,boss.y,move);
  }else if((move?.kind==='tiger'&&(move.rushing||age>.36))||erlangCapture?.forced){
    const running=move?.rushing||(erlangCapture?.forced&&erlangCapture.caughtAt===null&&t-erlangCapture.at>=.24);
    const size=erlangCapture?.forced?1.48+heavenEase((t-erlangCapture.at)/.24)*1.27:1.48;
      ctx.save();
      ctx.translate(x,boss.y);
      ctx.scale(boss.dir*size,size);
      drawTigerBody(running);
      ctx.restore();
  }else{
    if(boss.scale>1)glow(x,boss.y-31*boss.scale,63*boss.scale,'#d5cbbd3e');
    drawErlangBody(x,boss.y,boss.dir,boss.scale*1.08,boss.weaponAngle,boss);
  }
  const sinceBlock=t-boss.blockAt;
  if(sinceBlock>=0&&sinceBlock<.42){
    const yy=boss.y-31*boss.scale;
    const radius=35*boss.scale+sinceBlock*40;
    ctx.save();
    ctx.globalAlpha=1-sinceBlock/.42;
    glow(x,yy,radius,'#ffe7ab86');
    poly([[x-radius,yy-6],[x-radius*.56,yy-radius*.74],[x,yy-radius],[x+radius*.56,yy-radius*.74],
      [x+radius,yy-6],[x+radius*.58,yy-radius*.68],[x,yy-radius+4],[x-radius*.58,yy-radius*.68]],'#fff0b2');
    drawBodhiLabel('格挡 · 反伤',x,yy-radius-16);
    ctx.restore();
  }
  const impact=boss.impact;
  if(impact&&t-impact.at<.35){
    const progress=(t-impact.at)/.35;
    const ix=impact.x-c;
    ctx.save();ctx.globalAlpha=1-progress;
    if(impact.kind==='thrust'){
      const end=ix+boss.dir*44*progress;
      poly([[end-boss.dir*88,398],[end,391],[end+boss.dir*22,395],[end,401]],'#ebf6df');
    }else{
      const width=impact.radius*(.55+progress*.8);
      poly([[ix-width,428],[ix-21,421],[ix,396+19*progress],[ix+25,420],[ix+width,428]],'#fff1bd');
      rect(ix-width,430,2*width,2,'#e9ad74');
    }
    ctx.restore();
  }
}
function drawErlangBody(x,y,face,scale,angle,gait,clone=false){
  sevenAt(x,y,scale,face);
  const ink='#12213c',steel=clone?'#549aca':'#527897',silver=clone?'#97e9ff':'#c4dbea';
  const edge='#f5feff',gold='#f5bc60',blue=clone?'#29629d':'#193c77',jade='#58ebe0';
  const sash=clone?'#62d6ef':'#b72842';
  const stride=Math.sin(gait?.walkPhase??0)*(gait?.walkAmount??0)*7;
  const brace=gait?.poseBrace??0,lean=gait?.poseLean??0;
  const flutter=Math.sin(t*5+x*.006)*3-stride*.46;
  const tail=-35+flutter-Math.max(0,lean);
  poly([[-9,-36],[-26,-31],[tail-5,-14],[tail+3,-16],[tail-3,-6],[-22,-8],[-12,-4],[3,-25]],ink);
  poly([[-10,-35],[-24,-29],[tail,-16],[-22,-21],[tail+2,-9],[-14,-13]],blue);
  poly([[-10,-33],[-23,-29],[tail,-16],[-24,-23]],steel);
  poly([[-9,-35],[tail,-31+flutter],[tail-9,-21+flutter],[tail,-24+flutter],[-27,-28],[-6,-29]],sash);
  for(const d of [-1,1]){
    const fx=d*(7+stride+brace),fy=-Math.max(0,-stride*d)*.7;
    poly([[d*6-5,-17],[d*6+5,-17],[fx+4,fy-3],[fx-4,fy-3]],ink);
    rect(fx-3,fy-10,7,7,steel);rect(fx-2,fy-9,4,4,silver);
    rect(fx-4,fy-5,9,1,gold);rect(fx-4,fy-4,12,4,ink);rect(fx-4,fy-1,12,1,steel);
  }
  ctx.translate(lean,brace*.26);
  poly([[-17,-8],[-10,-22],[-15,-32],[0,-39],[16,-33],[11,-22],[16,-8],[0,-5]],ink);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[0,-35],[14,-33],[10,-21],[15,-10],[3,-7]],steel);
    for(let i=0;i<3;i++){
      const yy=-34+i*4;
      poly([[1,yy+3],[12,yy],[10,yy+4],[2,yy+6]],silver);
      rect(5,yy+3,4,1,edge);
      poly([[3+i*3,-18],[6+i*3,-18],[9+i*3,-10],[5+i*3,-9]],i===2?blue:silver);
    }
    poly([[6,-33],[13,-39],[23,-36],[19,-32],[21,-29],[13,-26]],ink);
    poly([[7,-33],[13,-38],[21,-36],[16,-32],[19,-30],[13,-28]],silver);
    poly([[10,-33],[14,-37],[20,-36],[15,-34]],edge);
    poly([[12,-33],[17,-34],[14,-30]],steel);
    rect(13,-34,2,1,gold);ctx.restore();
  }
  sevenDisc(0,-28,5,gold);sevenDisc(0,-28,4,blue);
  poly([[-3,-28],[0,-32],[3,-28],[0,-24]],jade);
  rect(-11,-21,22,4,blue);rect(-11,-21,22,1,gold);
  poly([[-4,-19],[-6,-6],[0,-3],[5,-8],[3,-19]],blue);
  rect(-3,-21,7,5,gold);rect(-2,-20,5,3,jade);rect(-1,-13,2,6,silver);
  // Twin swept wings and a vertical jade eye set between the brows.
  poly([[-12,-44],[-10,-52],[-4,-56],[8,-55],[12,-48],[9,-38],[2,-34],[-8,-37]],ink);
  poly([[-7,-49],[10,-49],[9,-40],[3,-36],[-5,-39]],'#cd8665');
  poly([[-4,-49],[9,-48],[8,-40],[3,-37],[-3,-40]],'#ffd39f');
  rect(1,-39,5,1,'#953f40');
  for(const d of [-1,1]){
    sevenAt(1,-43,1,d);
    poly([[1,0],[7,-3],[9,-2],[2,1]],ink);
    rect(3,1,4,1,edge);rect(3,0,2,3,ink);
    poly([[7,-7],[11,-6],[10,5],[7,8],[8,0]],steel);
    rect(9,-4,1,7,silver);
    poly([[1,-6],[7,-14],[10,-10],[20,-17],[17,-10],[12,-5]],ink);
    poly([[4,-6],[7,-12],[10,-8],[19,-15],[15,-9],[9,-5]],silver);
    poly([[10,-6],[18,-10],[14,-5]],gold);
    ctx.restore();
  }
  poly([[-9,-50],[-4,-54],[0,-65],[5,-55],[11,-50],[1,-49]],steel);
  poly([[-7,-51],[0,-62],[7,-51],[0,-53]],edge);
  poly([[-4,-52],[0,-60],[4,-52],[0,-50]],blue);
  rect(-7,-51,16,1,gold);
  for(const d of [-1,1]){
    sevenAt(1,-51,1,d);
    poly([[2,0],[7,-6],[13,-7],[9,-2],[5,1]],ink);
    poly([[4,-1],[8,-5],[12,-6],[8,-2]],gold);
    rect(6,-3,3,1,edge);
    rect(8,4,2,3,gold);rect(8,5,1,1,jade);
    rect(8,11,2,3,gold);rect(8,12,1,1,edge);
    ctx.restore();
  }
  poly([[-2,-54],[0,-60],[3,-55],[0,-52]],gold);
  rect(0,-57,1,3,jade);
  const open=gait?.move?.kind==='laser'?heavenEase((t-gait.move.at)/2):0;
  sevenOval(1,-47,2+2*open,3+open,ink);
  sevenOval(1,-47,1.3+1.9*open,2.4+open,jade);
  rect(.6,-48,1,2,edge);
  if(open)glow(1,-47,4+open*9,'#63fff8b3');
  const gripX=17+brace,gripY=-24-brace*.7;
  drawBracedArm(12,-31,13+brace,-24,gripX,gripY,ink,steel,silver);
  sevenAt(gripX,gripY,1,1,angle);
  rect(-2,-39,4,64,ink);rect(-1,-39,2,64,steel);rect(-1,-36,1,59,silver);
  for(const yy of [-36,-31,-13,9,21])rect(-2,yy,4,2,gold);
  poly([[-3,-35],[-9,-30],[-13+flutter,-18],[-6,-24],[-5,-22],[-3,-31]],sash);
  // Three-pointed, double-edged spear with hooked side blades.
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[0,-65],[6,-50],[4,-45],[11,-56],[10,-43],[4,-38],[0,-36]],ink);
    poly([[0,-63],[5,-50],[3,-43],[9,-52],[8,-44],[3,-39],[0,-37]],d===1?steel:silver);
    poly([[0,-61],[2,-48],[0,-41]],edge);
    poly([[4,-43],[9,-51],[7,-45]],edge);
    ctx.restore();
  }
  rect(-6,-40,12,3,gold);sevenDisc(0,-41,3,blue);rect(-1,-42,2,3,jade);
  rect(-4,-3,8,6,ink);rect(-3,-2,6,4,silver);rect(-3,-2,6,1,edge);
  ctx.restore();ctx.restore();
}

function isCombatBoss(enemy){
  return enemy.id==='seven-lingguan'||enemy.id==='heaven-boss'||enemy===giantBoss||enemy===nezhaBoss||enemy===erlangBoss||invasionEnemies.includes(enemy);
}
function enemyBound(enemy){
  return t<(enemy.boundUntil??0);
}
function interruptBoundBoss(boss){
  const resumeAt=boss.boundUntil+.15;
  if(boss.id==='seven-lingguan'){seventhStrike=null;boss.whipAt=-Infinity;boss.strikeAt=0;boss.next=resumeAt;boss.y=430;return;}
  if(boss.id==='heaven-boss'){
    heavenBossMove=null;
    heavenBossReady=resumeAt;
    boss.y=428;
  }else if(boss===giantBoss){
    if(boss.attack?.kind==='summon')boss.turn--;
    boss.attack=null;
    boss.step=0;
    boss.next=resumeAt;
  }else{
    if(boss===erlangBoss&&boss.move?.kind==='summon')boss.turn--;
    boss.move=null;
    boss.next=resumeAt;
    boss.y=432;
    if(boss===nezhaBoss){boss.walking=false;boss.transformAt=null;}
    else{
      boss.walkAmount=0;
      boss.scale=boss.giant?4.2:1;
    }
  }
  $('heavenWarning').hidden=true;
}
function unlockBinding(){
  progress.skills??={};
  if(progress.skills.binding)return;
  progress.skills.binding=true;
  persistProgress();
}
function castBinding(){
  if(chapter===7&&seventhPhase!=='battle')return;
  if(powerUpActive())return;
  if(!progress.skills?.binding||mode!=='play'||paused||playerFrozen()||transformedForm||slamActive)return;
  const x=player.x+12,y=player.y+player.h;
  let nearest=null,boss=null,distance=240;
  for(const enemy of staffTargets()){
    if(enemy.hp<=0||enemyBound(enemy)||(chapter===7&&!allyCanHit(enemy)))continue;
    const gap=Math.hypot(enemy.x-x,enemy.y-y);
    if(gap>=240)continue;
    if(isCombatBoss(enemy))boss=enemy;
    else if(gap<distance){distance=gap;nearest=enemy;}
  }
  const target=boss??nearest;
  if(!target){toast('附近没有可定身的敌人。');return;}
  if(energy<2){toast('定身术需要 2.0 灵气');return;}
  energy-=2;
  renderEnergy();
  target.boundUntil=t+5;
  if(boss)interruptBoundBoss(boss);
  target.strikeAt=0;
  target.castAt=0;
  target.frost=null;
  scatter(target.x,target.y-22,30,['#efd095','#fff2c1','#afcfd0'],86);
  chirp(480,950,.33,0,.11,'triangle');
  toast(boss?'定身术 · 首领定身 5 秒':'定身术 · 5 秒');
}
function drawBoundEnemies(c){
  if(mode!=='play')return;
  for(const enemy of staffTargets()){
    if(enemy.hp>0&&enemyBound(enemy))drawBindingSeal(enemy.x-c,enemy.y,enemy.boundUntil-5);
  }
}
function drawBindingSeal(x,y,at){
  const age=Math.max(0,t-at);
  glow(x,y-24,42,'#ffe0a866');
  for(let i=0;i<7;i++){
    const turn=i*Math.PI*2/7+age*1.7;
    const px=x+Math.cos(turn)*25,py=y-23+Math.sin(turn)*13;
    rect(px,py,4,3,i%2?'#edb66c':'#fff4bc');
  }
  drawBodhiLabel('定',x,y-65);
}
const fairySilks=[
  ['#873f61','#c36d8a','#f2b7bc'],['#534a84','#8179b3','#c9b6e1'],
  ['#95624d','#c58b69','#f1c291'],['#39627b','#659ab4','#b6dae1'],
  ['#8c476f','#b871a0','#f2c2d4'],['#855c3c','#c19765','#f6d8a3'],
  ['#3b706f','#6a9f91','#c2dec4']
];
function drawOrchardFairies(c){
  const bound=Number.isFinite(orchardBindingAt);
  for(const [i,silk] of fairySilks.entries()){
    const x=YAOCHI_ENTRY_X-330+i*29-c;
    const y=430;
    contactShadow(x,y,24);
    drawOrchardFairy(x,y,i,silk,bound);
    if(bound)drawBindingSeal(x,y,orchardBindingAt);
  }
  if(bound){
    const x=player.x+12-c;
    glow(x,player.y+13,62,'#fdd08f9e');
    drawBodhiLabel('孙悟空 · 施展定身术',x,258);
  }
}
function drawOrchardFairy(x,y,index,[shadow,cloth,trim],bound){
  const drape=bound?0:Math.round(Math.sin(t*2.6+index)*2);
  const tall=index%3;
  const ink='#3b3044', gold='#f0cc89', skin='#ecc0a3';
  ctx.save();
  ctx.translate(x,y);
  poly([[-4,-42],[-13,-35],[-17,-25+drape],[-14,-14+drape],[-11,-21+drape],[-9,-32]],trim);
  poly([[4,-39],[13,-31],[18,-22-drape],[16,-15-drape],[13,-22-drape],[8,-32]],shadow);
  poly([[-6,-33],[-13,-27],[-9,-16],[-15,-1],[-10,0],[12,0],[15,-3],[9,-17],[13,-27],[6,-33]],ink);
  poly([[-7,-30],[-11,-26],[-7,-17],[-12,-2],[11,-2],[13,-4],[7,-17],[11,-26],[5,-30]],cloth);
  poly([[-6,-16],[-10,-4],[-5,-2],[-2,-16]],trim);
  poly([[3,-16],[6,-3],[11,-3],[7,-16]],shadow);
  poly([[-2,-16],[-4,-4],[2,-3],[3,-17]],cloth);
  rect(-11,-3,23,1,trim);
  for(const dx of [-8,-2,4,9]){
    rect(dx,-6+(index+dx)%2,2,1,gold);
  }
  poly([[-10,-26],[-8,-30],[-4,-27],[-6,-23],[-11,-20+drape],[-14,-22+drape]],trim);
  poly([[9,-28],[13,-25],[15,-20-drape],[12,-18-drape],[8,-23],[6,-26]],trim);
  rect(-8,-19,16,2,gold);
  rect(-1,-19,3,3,shadow);rect(0,-18,1,1,trim);
  rect(0,-16,2,5,gold);
  rect(-2,-33,5,4,skin);
  poly([[-7,-44-tall],[-4,-48-tall],[4,-48-tall],[8,-44-tall],[7,-35],[-6,-34]],ink);
  poly([[-5,-42-tall],[-2,-44-tall],[4,-44-tall],[6,-40],[4,-34],[-3,-34],[-5,-37]],skin);
  rect(-4,-40,2,1,ink);rect(2,-40,2,1,ink);
  rect(-1,-36,3,1,'#ac5d6c');rect(4,-37,1,2,'#e4a389');
  rect(-7,-40,2,5,ink);rect(6,-41,2,5,ink);
  rect(-6,-36,1,3,gold);rect(7,-37,1,3,gold);
  rect(-3-index%2,-51-tall,7+index%2,5,ink);
  rect(-1,-50-tall,4,1,'#63506a');
  rect(1,-47-tall,8,1,gold);
  rect(5,-49-tall,3,3,trim);rect(6,-48-tall,1,1,gold);
  if(index%2===0){
    poly([[7,-18],[16,-18],[15,-11],[8,-11]],'#99694f');
    rect(8,-19,8,2,'#dfaf77');rect(9,-22,4,3,'#eea989');
    rect(9,-16,5,1,gold);
  }else{
    poly([[-12,-20],[-15,-28],[-10,-29],[-7,-22]],trim);
    rect(-12,-22,1,5,gold);
  }
  ctx.restore();
}
function drawErlangEscort(){
  if(skyShot==='imprison'||skyShot==='consult'){
    drawFurnaceChamber('captive',skyShot);
    return;
  }
  const outside=skyShot==='prisoner', corridor=skyShot==='corridor';
  const progress=outside?0:heavenEase((t-dialogueBeatAt)/2.65);
  const c=corridor?580+progress*340:progress*580;
  drawCloudRoadBackground(c,[{x:0,y:430,w:2050}]);
  drawSouthHeavenGate(715-c,430);
  const x=352+(corridor?115:115*progress);
  const walking=!outside&&progress<1;
  const gait={walkAmount:walking?1:0,walkPhase:t*9};
  for(const d of [-1,1]){
    contactShadow(x+d*62,430,54);
    sevenAt(x+d*62,430,1.25);
    drawHeavenOfficer(0,0,d<0?'thunder':'flame',1,false,1,.21,gait);
    ctx.restore();
  }
  contactShadow(x,430,52);
  sevenAt(x,430,1.25);drawBoundPrisoner(0,0,walking);ctx.restore();
  if(outside)drawErlangBody(536,430,-1,1.22,.43,null);
}
function drawBoundPrisoner(x,y,walk){
  drawStoryMonkey(x,y,1,1,0,false,walk);
  rect(x-9,y-17,18,3,'#d0a577');
  rect(x-7,y-13,16,2,'#ae7854');
}

const erlangStrikePoses={
  slash:[-1.18,2.22,.59,7,5],
  thrust:[-.09,1.58,.63,10,7],
  slam:[-1.26,2.33,.73,9,6],
  clones:[-1.28,-.36,.67,3,3]
};
function animateErlangStrike(boss,move,age){
  const pose=erlangStrikePoses[move.kind];
  if(!pose)return;
  const [windup,end,release,lean,brace]=pose;
  const prep=heavenEase(age/release);
  const strike=heavenEase((age-release)/(1-release));
  boss.weaponAngle=move.fromAngle+(windup-move.fromAngle)*prep+(end-windup)*strike;
  boss.poseLean=-lean*.44*prep+lean*strike;
  boss.poseBrace=brace*Math.sin(Math.PI*(.68*prep+.26*strike));
}
function erlangCloneFlight(move,column,index,age){
  const side=index-1;
  const hoverX=column+side*45+(side===0?-30:0);
  const hoverY=199-index%2*42;
  const enter=heavenEase(age/.36);
  const dive=heavenEase((age-.72)/.28);
  const sx=move.from+side*30;
  const x=sx+(hoverX-sx)*enter+(column-hoverX)*dive;
  const y=360+(hoverY-360)*enter+(429-hoverY)*dive+Math.sin(t*6+index)*7*enter*(1-dive);
  return {x,y,dive};
}
function drawErlangSkyClones(move,c,age){
  const targets=erlangCloneColumns(move.aim);
  for(const [i,column] of targets.entries()){
    const tx=column-c;
    const {x,y,dive}=erlangCloneFlight(move,column,i,age);
    const px=x-c;
    rect(tx-ERLANG_CLONE_REACH,425,ERLANG_CLONE_REACH*2,4,'#ffdf9dcf');
    rect(tx-ERLANG_CLONE_REACH,429,ERLANG_CLONE_REACH*2,3,'#c56c62');
    glow(tx,423,42,'#b6dafa64');
    glow(px,y-27,58,'#b7e4fd87');
    poly([[px-18,y-13],[tx-28,426],[tx+28,426],[px+18,y-13]],'#bfdafa31');
    const face=Math.sign(column-x)||move.dir;
    const angle=.69+1.96*dive;
    for(let trail=4;trail>0;trail--){
      const past=Math.max(0,age-trail*.026);
      const p=erlangCloneFlight(move,column,i,past);
      ctx.save();
      ctx.globalAlpha=.065*(5-trail);
      drawErlangBody(p.x-c,p.y,face,1.19,angle,null,true);
      ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha=.68+age*.29;
    drawErlangBody(px,y,face,1.24,angle,{poseBrace:3*dive,poseLean:6*dive},true);
    ctx.restore();
    if(dive>0)poly([[px-16,y-17],[px+17,y-13],[tx+8,429],[tx-7,429]],'#d7edff8a');
  }
}

function drunkenView(){
  return chapter===5&&drankWine&&['banquet','alchemyRoad','alchemy'].includes(fifthScene)&&
    eatenElixirs.size<goldenElixirs.length;
}
function swayDrunkenView(){
  if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  ctx.translate(W/2+Math.sin(t*2)*7,H/2+Math.cos(t*1.7)*3);
  ctx.rotate(Math.sin(t*2.35)*.018);
  ctx.scale(1.045,1.045);
  ctx.translate(-W/2,-H/2);
}
function drawDrunkenEcho(){
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const shift=reduced?6:9+Math.sin(t*2.8)*5;
  ctx.save();
  ctx.globalAlpha=.26;
  ctx.drawImage(canvas,shift,2,W,H);
  ctx.restore();
}
// Guard spells lock onto the ground location during the warning.
function updateGuardControlSpells(guards,route){
  for(const guard of guards){
    if(!['ice','wood','thunder'].includes(guard.kind))continue;
    if(guard.hp<=0||enemyBound(guard)){guard.frost=null;continue;}
    const x=player.x+12, y=player.y+player.h;
    const wood=guard.kind==='wood', thunder=guard.kind==='thunder';
    const spell=guard.frost;
    if(spell){
      if(t<spell.ends)continue;
      guard.frost=null;
      guard.spellReadyAt=t+(wood?5.4:thunder?3.2:4.2);
      const floor=spell.y??guard.y;
      const target=spell.x;
      const caught=Math.abs(x-target)<42&&y>floor-54&&y<floor+30&&transformedForm?.id!=='fly';
      if(thunder){
        strikeHeavenLightning([target],floor);
        if(caught)heavenPlayerHit(20);
        continue;
      }
      if(wood){
        woodCages.push({x:target,y:floor,at:t,ends:t+(caught?3:1.1)});
        noiseHit(.24,.15,760,180);
      }else{
        scatter(target,floor-12,35,['#c3e7f2','#eff8ff','#79badb'],100);
        chirp(940,260,.36,0,.13,'triangle');
      }
      if(caught){
        if(wood)woodBoundUntil=t+3;
        else frozenUntil=t+2;
        player.vx=0;
        jumpRequestedUntil=-1;
        slamActive=false;
        toast(wood?'木牢 · 3 秒无法行动':'冰封 · 2 秒无法行动');
      }
    }else if(t>=(guard.spellReadyAt??0)&&!guard.strikeAt&&Math.abs(x-guard.x)<(thunder?360:270)&&
        (!thunder||Math.abs(x-guard.x)>guard.reach+18)&&Math.abs(y-guard.y)<(thunder?160:96)&&!playerFrozen()&&transformedForm?.id!=='fly'){
      const floor=route.find(tile=>x>=tile.x&&x<=tile.x+tile.w&&tile.y>=y-3);
      if(!floor)continue;
      guard.frost={x,y:floor.y,ends:t+(wood?.8:thunder?1:.72)};
      guard.dir=Math.sign(x-guard.x)||guard.dir;
      chirp(wood?185:430,wood?275:780,.3,0,.11,'triangle');
    }
  }
}
function drawGuardSpellWarning(guard,c){
  const spell=guard.frost;
  if(!spell)return;
  const x=spell.x-c,y=spell.y??guard.y;
  const wood=guard.kind==='wood';
  if(guard.kind==='thunder'){
    glow(x,y-15,64,'#a6bcff84');
    rect(x-42,y-3,84,3,'#d9e5ff');
    return;
  }
  rect(x-42,y-3,84,3,wood?'#c8a96dbe':'#b1e6f7b8');
  glow(x,y-8,48,wood?'#aee47b68':'#a8eaff77');
}
function drawWoodCages(c){
  for(const cage of woodCages){
    if(t>=cage.ends)continue;
    const x=cage.x-c, y=cage.y;
    const rise=heavenEase((t-cage.at)/.36);
    ctx.save();
    ctx.globalAlpha=Math.min(1,(cage.ends-t)*5);
    for(let i=-3;i<=3;i++){
      const height=(55-Math.abs(i)*4)*rise;
      const base=x+i*12;
      poly([[base-4,y],[base-3,y-height],[x+i*8+2,y-height-7],
        [base+4,y-height+4],[base+5,y]],'#795332');
      rect(base-1,y-height+3,2,Math.max(0,height-4),'#cca477');
    }
    if(rise>.55){
      rect(x-39,y-17*rise,78,4,'#ba9057');
      rect(x-34,y-41*rise,68,4,'#987042');
    }
    ctx.restore();
  }
}
function updateFifthGuards(dt,route,guards){
  const previousX=guards.map(guard=>guard.x);
  updateGuardControlSpells(guards,route);
  updateDemons(dt,route,guards.filter(guard=>!guard.frost));
  for(const [i,guard] of guards.entries()){
    const distance=Math.abs(guard.x-previousX[i]);
    const pace=dt>0&&distance>.01?Math.min(1,distance/(dt*80)):0;
    guard.walkAmount=enemyBound(guard)?0:(guard.walkAmount??0)+(pace-(guard.walkAmount??0))*Math.min(1,dt*19);
    guard.walkPhase=(guard.walkPhase??0)+distance*.18;
  }
}
function drawFifthGuard(guard,c){
  drawGuardSpellWarning(guard,c);
  const x=guard.x-c,y=guard.y;
  contactShadow(x,y,36);
  drawHeavenOfficer(x,y,guard.kind,guard.dir,!!(guard.strikeAt||guard.frost||guard.castAt),1,
    guard.frost?-.58:undefined,guard);
  guardHealth(guard,x);
}
function summonErlangRetinue(){
  const center=Math.max(160,Math.min(1270,erlangBoss.x));
  erlangRetinue=[-136,-68,0,68,136].map((offset,i)=>{
    const x=center+offset,y=432;
    scatter(x,y-12,24,['#d5e3df','#a6b9d3','#fff0b6'],90);
    const post=rollGuardVariant({kind:'retinue',maxHp:80,damage:15});
    return {...post,id:'erlang-guard-'+i,x,y,min:x-28,max:x+28,dir:Math.sign(player.x+12-x)||1,
      hp:post.maxHp,...heavenSword,speed:105,aggro:true,ground:true,vy:0,landing:null,
      strikeAt:0,readyAt:t+.8+i*.1,spellReadyAt:t+1.2};
  });
  chirp(155,410,.44,0,.16,'triangle');
}
// 第七回 · 八卦炉中逃大圣，五行山下定心猿
// Saves point to playable moments. A cut to a different location is keyed by
// the shot on each line, never by where that line happens to be in the script.
let seventhPhase='intro', seventhX=0, seventhY=300, seventhAt=0;
let seventhFlipAt=-Infinity, seventhFlipOrigin=0, seventhOpened=false;
let seventhEnemies=[], seventhStrike=null, seventhBurn=null, seventhExit=null;
let seventhSoundAt=0,seventhCourtCheckpoint=105;
let seventhShot='',seventhShotAt=0,seventhImpact=false,seventhOpenAt=-Infinity;
let seventhRingAt=null,thunderSpawned=0,nextThunderAt=0,seventhHintAt=0;
const LINGGUAN_STALEMATE_HP=40, LINGGUAN_HALF_HP=125;
const THUNDER_COUNT=60, THUNDER_LIMIT=12;
const lingguanDamage={melee:78,lightning:81,slam:105,swords:66};
const seventhCourt=[
  {x:0,y:430,w:330},{x:402,y:405,w:222},{x:708,y:376,w:232},
  {x:1018,y:410,w:245},{x:1348,y:430,w:1840}
];
const COURT_END=seventhCourt.at(-1).x+seventhCourt.at(-1).w;
const seventhPosts=[
  [238,'sword'],[302,'thunder'],[472,'flame'],[563,'sword'],[778,'ice'],
  [858,'wood'],[1090,'thunder'],[1186,'flame'],[1405,'sword']
];
const seventhFurnaceFloor=[{x:0,y:430,w:960}];
const PALM_DISTANCE=3400;
const seventhFlights=['out','back'];
const seventhRooms=['furnaceWalk','furnaceLeap','kick','bricks','furnaceExit','doorCross'];
function seventhArea(){
  if(seventhPhase==='embers')return '火焰山';
  if(seventhPhase==='battle')return seventhRingAt!==null?'雷兵合围':player.x<1348?'天宫 · 云廊':'通明殿 · 灵霄殿外';
  if(seventhRooms.includes(seventhPhase)||seventhPhase==='execution')return '兜率宫 · 八卦炉';
  if(['out','back','pillars','reveal'].includes(seventhPhase))return '如来掌中';
  if(seventhPhase==='intro')return ['temple','journey'].includes(seventhShot)?'灵山 · 雷音寺':'灵霄殿';
  if(seventhPhase==='feast')return '安天大会';
  return '五行山';
}
function seventhPause(){
  if(seventhPhase==='battle')return seventhRingAt!==null?'雷兵正从两侧增援，先击退他们。':'通明殿前，且歇一歇再战。';
  if(seventhPhase==='furnaceWalk')return '炉中烟浓，巽位有风。';
  if(seventhFlights.includes(seventhPhase))return '筋斗云停在此处，待你再翻一程。';
  return seventhArea()+'，且歇片刻。';
}
function seventhQuest(title){
  $('area').textContent=seventhArea();
  $('counts').textContent='';
  $('hud').hidden=false;
  $('hint').textContent=title;
  // Keep the route, flight arrow and boss visible as soon as control returns.
  if(document.body?.classList.contains('mobile-game'))title=title.replace('按 ↑ 或跳跃翻筋斗','点「翻筋斗」').replace('按 E ','');
  $('quest').hidden=false;
  $('quest').classList.remove('arrival');
  $('questTitle').textContent=$('status').textContent=title;
}
function seventhDialogue(beats,done){
  $('quest').hidden=true;
  $('hud').hidden=true;
  chapterTwoDialogue(dialogueLines(beats),()=>{
    seventhShot='';
    done();
  },index=>{
    const shot=beats[index][0];
    if(shot==='open'&&!seventhOpened){
      seventhOpened=true;seventhOpenAt=t;
      noiseHit(.5,.14,1320,240);chirp(528,321,.35,.05,.1,'triangle');
    }
    if(shot==='execution'){noiseHit(.32,.18,3500,120);chirp(162,41,.38,.03,.14);}
    if(shot==='write')noiseHit(1.1,.11,3600,640);
    if(shot==='print'&&seventhShot!=='print')noiseHit(.35,.085,2700,440,0,null,.06);
    if(shot!==seventhShot){seventhShotAt=t;seventhShot=shot;}
    $('status').textContent=typeof beats[index][1]==='string'?beats[index][1]:'第七回 · 山海问答';
    $('hint').textContent='点击画面或按空格继续';
  });
}
function saveChapterSeven(){
  const phase=['doorCross','bricks'].includes(seventhPhase)?'furnaceExit':
    seventhPhase==='furnaceLeap'?'furnaceWalk':
    seventhPhase==='pillars'?'out':
    seventhPhase==='reveal'?'back':seventhPhase;
  const state={chapter:7,phase,x:seventhX,y:seventhY,complete:phase==='complete'};
  if(phase==='battle'){
    Object.assign(state,vitalSave(),{energy,courtCheckpoint:seventhCourtCheckpoint,
      defeatedGuards:seventhEnemies.slice(0,seventhPosts.length).filter(enemy=>enemy.hp<=0).map(enemy=>enemy.id),
      reinforced:seventhEnemies.at(-1)?.reinforced,thunderDefeated:seventhRingAt===null?0:thunderDefeated(),
      engaged:seventhEnemies.at(-1)?.engaged,lingguanHp:seventhEnemies.at(-1)?.hp,ring:seventhRingAt!==null});
  }
  if(phase==='furnaceWalk'||phase==='kick'){
    state.furnaceX=player.x;
    state.opened=seventhOpened;
  }
  return writeGameSave(state);
}
function clearSeventhCombat(){
  clearGuardControl(); clearTransformation();
  seventhBurn=seventhStrike=null;
  combatClones.length=staffWaves.length=damageNumbers.length=particles.length=effectRings.length=0;
  groundWaves=[]; heavenFireballs=[]; heavenBolts=[];
  swingAt=airFlipAt=-Infinity; combo=0; slamActive=slamGiant=staffFinisher=false; slamImpact=null;
  powerUpUntil=frostFrozenUntil=frostSlowUntil=nezhaDazeUntil=0;
  screenImpact=null; jumpRequestedUntil=-1;keys.clear();
}
function startChapterSeven(saved){
  reset();
  chapter=7;
  armorConfiscated=true;
  restoreVitals();
  hasStaff=false;
  clearSeventhCombat();
  seventhExit=seventhRingAt=null;
  seventhSoundAt=t;
  seventhShot='';seventhShotAt=t;
  seventhOpenAt=seventhFlipAt=-Infinity;
  seventhOpened=seventhImpact=false;
  seventhCourtCheckpoint=105;seventhX=0;seventhY=300;
  seventhEnemies=[];
  player.face=1;
  $('cover').hidden=true;
  $('pause').hidden=false;
  $('chapterLabel').textContent='CHAPTER 07 / 五行山下定心猿';
  if(saved?.complete){finishChapterSeven();return;}
  if(saved?.phase==='battle'){startSeventhBattle(saved);return;}
  if(saved?.phase==='furnaceExit'){returnToSeventhFurnace();return;}
  if(saved?.phase==='furnaceWalk'||saved?.phase==='kick'){
    openSeventhFurnace(saved.phase,saved.furnaceX,saved.opened);
    return;
  }
  if(seventhFlights.includes(saved?.phase)){
    startPalmFlight(saved.phase,saved.x,saved.y);
    return;
  }
  if(saved?.phase==='intro'){startSeventhWager();return;}
  if(saved?.phase==='feast'){startSeventhFeast();return;}
  if(saved?.phase==='epilogue'){startSeventhEpilogue();return;}
  if(['fall','seal'].includes(saved?.phase)){seventhCinema(saved.phase);return;}
  seventhPhase='execution';
  placePlayerOnGround(seventhFurnaceFloor,475);
  seventhDialogue([
    ['furnace','第七回 · 八卦炉中逃大圣　五行山下定心猿','炉门一合，四面火起。悟空听着风箱声，想起方才在斩妖台上的事。'],
    ['execution','斩妖台 · 片刻之前','刀斧砍钝了刃，火部、雷部又轮番上阵，降妖柱上的悟空依旧毫发无伤。'],
    ['report','大力鬼王','陛下，刀斧、烈火、天雷，全都奈何不了这猴儿！'],
    ['report','太上老君','他吃了蟠桃、御酒，又吞了我的金丹，早炼成金刚之躯。请把他交给我，试试八卦炉里的文武火。'],
    ['report','玉帝','就依老君所奏。六丁六甲，解下悟空，送去兜率宫。'],
    ['furnace','兜率宫 · 此刻','看炉道人守着炉口，童子扇得火旺。悟空忽听右边有风，火舌一到那里便分开了。']
  ],()=>openSeventhFurnace());
}
function openSeventhFurnace(phase='furnaceWalk',x=475,opened=false){
  seventhPhase=phase;
  seventhOpened=opened||phase==='kick';
  mode='play';
  const kick=phase==='kick';
  placePlayerOnGround(seventhFurnaceFloor,kick?Math.max(629,Math.min(745,x)):Math.max(467,Math.min(595,x)));
  player.face=kick?-1:1;
  $('touch').hidden=false;
  seventhQuest(kick?'靠近铜炉，按 E 踹翻':opened?'炉盖已开，跳出炉口':'往右走到巽位，按 E 避火');
  saveChapterSeven();
}
function interactSeventh(preview){
  if(seventhPhase==='furnaceExit'&&player.ground&&player.x>=793&&player.x<=875){
    if(preview)return '走出兜率宫';
    seventhPhase='doorCross'; seventhExit={x:player.x,elapsed:0};
    player.face=1; keys.clear(); $('touch').hidden=true;$('quest').hidden=true;
    noiseHit(.32,.12,910,210);
  }else if(seventhPhase==='furnaceWalk'&&!seventhOpened&&player.x>=525){
    if(preview)return '躲入巽位';
    seventhDialogue([
      ['wind','孙悟空','巽是风。躲在风口，火倒是烧不着了，只是这烟……熏得俺睁不开眼！'],
      ['eyes','兜率宫 · 七七四十九日','火没炼化大圣。烟在巽宫里打转，熏红了他的眼睛，留下了一双火眼金睛。'],
      ['eyes',{q:'悟空为何能在八卦炉里避开烈火？',a:['躲进有风无火的巽位','童子停了风箱','金箍棒挡住了火'],right:0,why:'巽为风。风口没有火，烟却仍会熏眼。'}],
      ['open','太上老君','四十九日，火候足了。童儿，开炉取丹。'],
      ['open','孙悟空','头顶透进光来了！趁现在，走！']
    ],()=>{
      seventhOpened=true;
      mode='play'; $('touch').hidden=false;
      seventhQuest('炉盖已开，跳出炉口');
      saveChapterSeven();
    });
  }else if(seventhPhase==='kick'&&player.ground&&Math.abs(player.x-548)<140){
    if(preview)return '踹翻八卦炉';
    player.face=-1;
    seventhCinema('bricks');
    noiseHit(.24,.18,1900,135);
  }
}
function seventhCinema(phase){
  seventhPhase=phase; seventhAt=t; seventhImpact=false;
  mode='seven-'+phase;
  $('touch').hidden=$('quest').hidden=$('hud').hidden=true; keys.clear();
  $('status').textContent={bricks:'蹬倒丹炉 · 掣棒脱身',fall:'西天门外 · 五指化山',seal:'五行山顶 · 六字金帖'}[phase];
  $('hint').textContent='第七回 · '+$('status').textContent;
  saveChapterSeven();
}
function returnToSeventhFurnace(){
  seventhPhase='furnaceExit';seventhOpened=true;
  mode='play';player.face=1;
  placePlayerOnGround(seventhFurnaceFloor,649);
  $('touch').hidden=false;
  seventhQuest('向右走到门前，按 E 出宫');
  saveChapterSeven();
}
function startSeventhBattle(saved){
  seventhPhase='battle';
  mode='play';
  hasStaff=true; learned=true; combo=0; swingAt=-Infinity;
  restoreVitals(saved);
  energy=saved?.energy??10;
  clearSeventhCombat(); immuneUntil=t+.85;
  seventhSoundAt=t;
  seventhCourtCheckpoint=seventhCourt.some(floor=>saved?.courtCheckpoint>=floor.x+8&&saved.courtCheckpoint<=floor.x+floor.w-26)?saved.courtCheckpoint:105;
  seventhRingAt=null; thunderSpawned=0; seventhHintAt=t;
  seventhEnemies=seventhPosts.map(([x,kind],i)=>{
    const floor=seventhCourt.find(tile=>x>=tile.x&&x<tile.x+tile.w);
    const id='seven-guard-'+i;
    return {x,y:floor.y,hp:saved?.defeatedGuards?.includes(id)?0:38,maxHp:38,kind,dir:-1,id,
      min:x-32,max:x+32,ground:true,vy:0,landing:null,strikeAt:0,speed:93,
      damage:14,readyAt:t+.55,spellReadyAt:t+.65+i*.15,...heavenSword};
  });
  seventhEnemies.push({x:seventhCourtCheckpoint>2000?seventhCourtCheckpoint-240:1770,
    reinforced:saved?.reinforced??(!saved?.ring&&saved?.lingguanHp<LINGGUAN_HALF_HP),y:430,hp:Math.max(LINGGUAN_STALEMATE_HP,Math.min(250,saved?.lingguanHp??250)),maxHp:250,kind:'lingguan',dir:-1,id:'seven-lingguan',next:t+1.2,skills:[],
    engaged:saved?.engaged||saved?.lingguanHp<250,walkAmount:0,walkPhase:0});
  checkpoint=seventhCourtCheckpoint;
  placePlayerOnGround(seventhCourt,checkpoint);
  cam=seventhCamera(checkpoint);
  player.face=1;
  $('touch').hidden=false; $('staffButton').hidden=false; $('hud').hidden=false;
  $('stamina').hidden=false; $('energy').hidden=false; $('spellButton').hidden=false; $('cloudButton').hidden=false;
  $('cloneButton').hidden=!hasGiantStaffSkill();
  $('giantStaffButton').hidden=!hasGiantStaffSkill();
  $('bindButton').hidden=!progress.skills?.binding;
  renderEnergy(); renderStamina(); showHealth();
  if(saved?.ring){startSeventhRing(saved.thunderDefeated??0);return;}
  seventhQuest(seventhEnemies.at(-1).engaged?'接战王灵官':'跳过云廊，击退守关天兵');
  saveChapterSeven();
}
function seventhCamera(x){
  return Math.max(0,Math.min(COURT_END-W,x-410));
}
function thunderDefeated(){
  return thunderSpawned-seventhEnemies.filter(e=>e.reinforcement&&e.hp>0).length;
}
function spawnThunderSoldier(){
  const n=thunderSpawned++;
  let side=n%2?1:-1;
  const distance=[158,202,251,308,367,426][Math.floor(n/2)%6]+(n%2?0:22);
  const center=player.x+12;
  // When cornered, bring the second rank in from the open side.
  if(center+side*distance<1370||center+side*distance>COURT_END-22)side=-side;
  const x=center+side*distance;
  const drop=[0,28,67,14,53,32,92,72,122,101,152,130][n%12];
  const guard={id:'seven-thunder-'+n,reinforcement:true,kind:'thunder',x,y:430-drop,
    dir:-side,min:x-14,max:x+14,hp:24,maxHp:24,damage:14,aggro:true,
    ground:!drop,vy:0,landing:null,speed:107+n%4*9,strikeAt:0,readyAt:t+.75,
    spellReadyAt:t+.85+(n*3%10)*.31,...heavenSword,reach:38+n%4*8,entryAt:t};
  seventhEnemies.splice(-1,0,guard);
  scatter(x,418-drop,16,['#aff5ff','#ffffdf','#659ada'],115);
}
function announceThunderArmy(){
  // The camera cuts away from the arena. No active soldier or hazard can
  // strike the player while the two lines are being read.
  seventhStrike=null;
  const boss=seventhEnemies.at(-1);
  boss.strikeAt=0;boss.walkAmount=0;boss.whipAt=-Infinity;
  seventhBurn=null;
  damageNumbers.length=0;
  keys.clear();jumpRequestedUntil=-1;
  saveChapterSeven();
  noiseHit(.54,.23,650,72);
  for(let beat=0;beat<6;beat++)noiseHit(.23,.10,310,82,.14+beat*.2);
  seventhDialogue([
    ['thunderArmy','通明殿 · 王灵官','大圣，且听身后！雷府的援兵到了。众将分列两翼，合围！'],
    ['thunderArmy','孙悟空','好大的阵势！待俺老孙先破了这雷阵，再来领教你的金鞭！']
  ],()=>startSeventhRing());
}
function drawThunderArrival(){
  const age=t-seventhShotAt;
  drawHeavenSkyline(0);
  drawPalaceTower(482,345,1.85,1);
  drawCloudBank(0,343,true);
  drawPalaceTiles(358);
  // Three staggered ranks emerge behind the duelists and run in from both sides.
  for(let row=0;row<3;row++){
    const base=220+row*64;
    for(const side of [-1,1]){
      for(let i=0;i<10;i++){
        const u=heavenEase((age+.35-row*.16-i*.085+.10*Math.sin(i*5+side))/1.86);
        const end=480+side*((row===1?44:23)+43*i);
        const x=end+side*(210+row*62)*(1-u);
        if(x<-55||x>W+55)continue;
        const y=base-32*(1-u)+Math.sin(i*1.32+row+t*2)*3+(i%3)*3;
        const scale=.68+row*.125-.15*(1-u);
        sevenCloud(x,y,.31*scale,'#a4c4cd','#effbff');
        sevenAt(x,y,scale,-side);
        const gait={walkPhase:u*26+i*.73,walkAmount:1-heavenEase((u-.86)/.14)};
        drawHeavenOfficer(0,0,'thunder',1,false,1,.27+.14*Math.sin(i+row+t*4),gait);
        ctx.restore();
      }
    }
  }
  for(const side of [-1,1]){
    const x=480+side*320;
    const bolt=(age+side*.41+3)%2.1;
    if(bolt<.21){
      ctx.save();ctx.globalAlpha=(1-bolt/.21)*.82;
      glow(x,280,114,'#8cefff9f');
      poly([[x-53,0],[x-4,113],[x-24,109],[x+13,202],[x,199],[x+23,277],[x-1,188],[x+22,194],[x-8,121],[x+6,124]],'#defaff');
      ctx.restore();
    }
  }
  sevenOval(341,455,61,9,'#21354d6e');
  sevenOval(612,455,83,11,'#21354d6e');
  drawStoryMonkey(341,454,1,2.1,0,true);
  sevenAt(613,454,1.41);
  drawLingguan({dir:-1,y:0,walkPhase:0,walkAmount:0},0);
  ctx.restore();
  sevenMotes(122,307,715,153,40,'#dcf8ff',.38);
}

function startSeventhRing(defeated=0){
  const boss=seventhEnemies.at(-1);
  seventhEnemies=seventhEnemies.filter(e=>!e.reinforcement);
  for(const e of seventhEnemies)if(e!==boss)e.hp=0;
  Object.assign(boss,{hp:LINGGUAN_HALF_HP,engaged:true,reinforced:false,boundUntil:0,strikeAt:0,whipAt:-Infinity});
  seventhStrike=null;
  seventhRingAt=t;
  thunderSpawned=Math.max(0,Math.min(THUNDER_COUNT,Math.floor(defeated)||0));
  nextThunderAt=t+.5;
  mode='play';$('touch').hidden=false;
  checkpoint=seventhCourtCheckpoint=Math.min(COURT_END-40,Math.max(1372,player.x));
  cam=seventhCamera(player.x);
  scatter(boss.x,370,50,['#eeae55','#fff9c9'],140);
  playBossGroundImpact('heaven');
  for(let i=0;i<THUNDER_LIMIT&&thunderSpawned<THUNDER_COUNT;i++)spawnThunderSoldier();
  seventhQuest('王灵官退阵 · 击退六十名雷兵');
  saveChapterSeven();
}
function updateSeventhRing(){
  const defeated=thunderDefeated();
  const living=thunderSpawned-defeated;
  if(living<THUNDER_LIMIT&&thunderSpawned<THUNDER_COUNT&&t>=nextThunderAt){
    spawnThunderSoldier();
    nextThunderAt=t+.32;
  }
  $('questTitle').textContent='击退雷兵 · '+defeated+' / '+THUNDER_COUNT;
  if(defeated<THUNDER_COUNT)return;
  seventhRingAt=null;
  seventhEnemies=seventhEnemies.filter(e=>!e.reinforcement);
  const boss=seventhEnemies.at(-1);
  const dir=player.x>COURT_END-315?1:-1;
  Object.assign(boss,{reinforced:true,x:player.x+12-dir*245,dir,next:t+1.5,walkAmount:0});
  scatter(boss.x,392,45,['#ffdb8c','#fff5d3'],123);
  checkpoint=seventhCourtCheckpoint=Math.max(1372,Math.min(COURT_END-40,player.x));
  seventhQuest('雷阵已破 · 再战王灵官');
  saveChapterSeven();
}
function updateSeventhBattle(dt){
  if(health<=0){loseLife(seventhCourt);return;}
  const inRing=seventhRingAt!==null;
  const boss=seventhEnemies.at(-1);
  const guards=seventhEnemies.slice(0,-1);
  const gateOpen=inRing||guards.every(enemy=>enemy.hp<=0);
  const right=gateOpen?COURT_END-player.w:1530;
  const left=gateOpen&&boss.engaged?1360:0;
  if(playerFrozen()){
    player.vx=0; jumpRequestedUntil=-1;
    moveOnPlatforms(seventhCourt,dt,right);
  }else if(!updateTransformation(dt,seventhCourt))moveStaffPlayer(seventhCourt,dt,right,left);
  player.x=Math.max(left,Math.min(player.x,right));
  cam=seventhCamera(player.x);
  const area=seventhArea();
  if($('area').textContent!==area)$('area').textContent=area;
  if(player.y>590){fallAndRespawn(seventhCourt);return;}
  const landing=player.ground&&seventhCourt.find(floor=>player.x>=floor.x&&player.x+player.w<=floor.x+floor.w&&player.y+player.h===floor.y);
  if(landing&&landing.x+24>seventhCourtCheckpoint){
    checkpoint=seventhCourtCheckpoint=landing.x+24;
    saveChapterSeven();
  }
  updateFifthGuards(dt,seventhCourt,guards);
  updateHeavenFireballs(dt,guards);
  seventhBurn=tickPlayerBurn(seventhBurn);
  if(health<=0){loseLife(seventhCourt);return;}
  if(seventhRingAt!==null){
    updateSeventhRing();
    return;
  }
  if(gateOpen&&!boss.reinforced&&boss.hp<=LINGGUAN_HALF_HP){
    announceThunderArmy();
    return;
  }
  if(gateOpen&&boss.hp<=LINGGUAN_STALEMATE_HP){
    clearSeventhCombat();
    hasStaff=false;
    for(const id of ['health','stamina','staffButton','energy','spellButton','cloudButton','bindButton','cloneButton','giantStaffButton'])$(id).hidden=true;
    startSeventhWager();
    return;
  }
  if(!gateOpen){
    const remaining=guards.filter(guard=>guard.hp>0);
    const target=remaining.reduce((a,b)=>Math.abs(a.x-player.x)<Math.abs(b.x-player.x)?a:b);
    const direction=player.x>target.x+75?'← 回身击退天兵':'击退守军 →';
    const title=direction+'　余 '+remaining.length+' 人';
    if($('questTitle').textContent!==title)$('questTitle').textContent=title;
  }
  if(gateOpen&&!boss.engaged){
    // Keep the jump across the final gap uninterrupted. Wait for a stable landing
    // before the dialogue takes focus and clears held movement keys.
    const arena=seventhCourt.at(-1);
    if(!player.ground||player.y+player.h!==arena.y||player.x<arena.x+24){
      const hint=player.x>=arena.x?'落到通明殿前的平台':'穿过云廊，向右到通明殿';
      if($('questTitle').textContent!==hint)$('questTitle').textContent=hint;
      return;
    }
    boss.engaged=true;
    seventhDialogue([
      ['duel','通明殿 · 王灵官','哪里走！灵霄殿前有我执殿。你那根铁棒，先过我这条金鞭！']
    ],()=>{boss.next=t+1; seventhQuest('接战王灵官');saveChapterSeven();});
    return;
  }
  if(gateOpen&&boss.hp>0&&!enemyBound(boss)&&!seventhStrike){
    const gap=player.x+12-boss.x;
    if(!boss.strikeAt&&t-(boss.whipAt??-Infinity)>.94)boss.dir=Math.sign(gap)||boss.dir;
    if(boss.strikeAt){
      if(t>=boss.strikeAt){
        boss.strikeAt=0;
        playWeaponWhoosh(1.3);
        if(gap*boss.dir>=-10&&gap*boss.dir<94&&player.y>350)heavenPlayerHit(lingguanDamage.melee);
      }
    }else if(Math.abs(gap)<365&&t>=boss.next&&transformedForm?.id!=='fly'){
      if(!boss.skills.length)boss.skills=['lightning','melee','swords','slam'];
      boss.walkAmount=0;
      const [pattern]=boss.skills.splice(Math.floor(Math.random()*boss.skills.length),1);
      boss.next=t+3.1;
      if(pattern==='melee'&&Math.abs(gap)<105){
        boss.strikeAt=t+.48;boss.whipAt=t;
      }
      else if(pattern==='melee'||pattern==='slam'){
        const x=Math.max(1370,Math.min(COURT_END-22,boss.x+boss.dir*Math.max(65,Math.abs(gap))));
        seventhStrike={pattern:'slam',at:t,impacts:[{type:'震',x,at:t+.94,hit:false}]};
        noiseHit(.26,.17,1300,245);
      }else{
        const types=pattern==='lightning'?['雷','雷','雷']:['火','冰','木','金','土'];
        const center=Math.max(1510,Math.min(COURT_END-162,player.x+12));
        seventhStrike={pattern,at:t,impacts:types.map((type,i)=>({
          type,x:center+(i-(types.length-1)/2)*76,at:t+1.25+i*.16,hit:false
        }))};
        chirp(218,650,.7,0,.16,'triangle');
      }
    }else if(Math.abs(gap)>58&&transformedForm?.id!=='fly'&&t-(boss.whipAt??-Infinity)>.84){
      const before=boss.x;
      boss.x=Math.max(1390,Math.min(COURT_END-42,boss.x+boss.dir*(Math.abs(gap)>360?238:106)*dt));
      boss.walkPhase+=Math.abs(boss.x-before)*.19;
      boss.walkAmount=1;
    }else boss.walkAmount=0;
  }
  if(seventhStrike?.pattern==='slam'&&!seventhStrike.swung&&t-seventhStrike.at>=.72){
    seventhStrike.swung=true;
    playWeaponWhoosh(1.6);
  }
  if(seventhStrike){
    for(const impact of seventhStrike.impacts){
      if(impact.hit||t<impact.at)continue;
      impact.hit=true;
      shakeOnImpact(impact.x,7,.2);
      const color=seventhElements[impact.type];
      scatter(impact.x,425,36,[color,'#fff1bc'],130);
      if(impact.type==='雷')strikeHeavenLightning([impact.x],430);
      else if(impact.type==='震')playBossGroundImpact('heaven');
      else{
        noiseHit(.22,.17,impact.type==='冰'?6200:1800,180);
        chirp(impact.type==='冰'?1190:388,160,.26,0,.14,'triangle');
      }
      if(Math.abs(player.x+12-impact.x)<(impact.type==='震'?68:38)&&player.y>330&&heavenPlayerHit(lingguanDamage[seventhStrike.pattern])){
        if(impact.type==='火')seventhBurn={next:t+1,ticks:3};
        if(impact.type==='冰'||impact.type==='木'){
          player.vx=0;slamActive=false;jumpRequestedUntil=-1;
          if(impact.type==='冰')frozenUntil=t+2;
          else nezhaDazeUntil=t+1.5;
        }
        if(impact.type==='金')player.x=Math.max(1360,Math.min(COURT_END-player.w,player.x+boss.dir*100));
        if(impact.type==='土')frostSlowUntil=t+3;
      }
    }
    if(t>seventhStrike.impacts.at(-1).at+.6)seventhStrike=null;
  }
}
const seventhElements={震:'#f5d295',火:'#ff8849',冰:'#94dfff',木:'#91cb65',雷:'#b6daff',金:'#ffde72',土:'#e8a06b'};
function startSeventhWager(){
  seventhPhase='intro'; seventhX=0; seventhY=300;cam=0;
  saveChapterSeven();
  seventhDialogue([
    ['ring','灵霄殿外 · 雷部众将','那猴王只凭一根金箍棒，便冲破了六十名雷兵布下的雷阵！王灵官还在殿前苦战，快去报与陛下！'],
    ['order','玉帝','殿外喊杀声越来越近了。游奕灵官、翊圣真君，二位速往西天，替朕请佛老救驾！'],
    ['journey','西去灵山','二圣驾云赶到雷音宝刹，向四金刚、八菩萨行礼，请他们通报。'],
    ['temple','如来','玉帝有何事，劳二位远来？'],
    ['temple','游奕灵官','花果山有个猴王，封了弼马温，嫌官小。又封齐天大圣，叫他管桃园，他却偷桃饮酒，吃尽仙丹。'],
    ['temple','翊圣真君','二郎真君好容易擒住他，老君炼了四十九日，他竟跳出炉来。眼下金鞭、雷将都挡不住他了！'],
    ['temple','如来','诸位安坐法堂。阿傩、迦叶，你二人随我去一趟天宫。'],
    ['truce','如来 · 灵霄门外','众将收起兵器，让开一条路。请那大圣出来，我有话问他。'],
    ['wager','孙悟空','你是何方善士，怎么一句话，便叫他们都住了手？'],
    ['wager','如来','我是西方来的释迦牟尼。你在何处修行，为何一再闹上天宫？'],
    ['wager','孙悟空','我生在花果山，家住水帘洞。如今嫌凡间地窄，想搬来天上，坐一坐灵霄殿的宝座！'],
    ['wager','如来','玉帝从小修持，历过一千七百五十劫。你有些什么本事，敢与他争位？'],
    ['wager','孙悟空','他修得久，难道便该永远坐着？我会七十二变，翻个筋斗便是十万八千里！'],
    ['palm','如来','那就赌一赌。你翻出我这只右手，我请玉帝往西方去，把天宫让给你。若翻不出，便下界再修几劫。'],
    ['palm','孙悟空','这么小的一只手？这话你可做得主？'],
    ['palm','如来','做得。请上来罢。'],
    ['onPalm','孙悟空','金箍棒，收！看仔细了，俺老孙去也！']
  ],()=>startPalmFlight('out',0));
}
function startSeventhFeast(){
  seventhPhase='feast';
  saveChapterSeven();
  seventhDialogue([
    ['welcome','天蓬、天佑','佛祖留步！陛下亲自来谢您了。'],
    ['welcome','玉帝','有劳佛祖救驾。请多留一日，容朕设宴，众仙一同奉谢。'],
    ['feast','群仙','三清、四御，各路仙真都到了。七宝灵台已经备好，还请佛祖给这场盛会取个名字。'],
    ['feast','如来','如今天宫安宁，就叫安天大会吧。'],
    ['peaches','王母娘娘','上回蟠桃会散了，宾客都没吃成。今日我亲手摘了几枚好桃，敬奉佛祖。'],
    ['gifts','安天大会','寿星捧来紫芝瑶草，赤脚大仙也赶到了，献上交梨、火枣。仙乐声里，忽有灵官匆匆入殿。'],
    ['alarm','巡视灵官','报！山下那猴王，竟把头伸出来了！'],
    ['writ','如来','无妨。阿傩，取这张六字金帖，贴在五行山顶。']
  ],()=>seventhCinema('seal'));
}
function startSeventhEpilogue(){
  seventhPhase='epilogue';saveChapterSeven();
  seventhDialogue([
    ['sealed','五行山下','金帖一贴，山石生根，缝隙合拢。悟空还能呼吸，手也伸得出来，只是再也掀不动这座山。'],
    ['watch','如来 · 临行嘱咐','本山土地，你和五方揭谛一同看守。他饿了，给他铁丸；渴了，给他化开的铜汁。'],
    ['watch','如来','等他受满了这场劫数，自会有人来救他。'],
    ['alone','五行山下 · 日暮','风吹过松梢。悟空伸手去够一片飘下的叶子。山道尽头，迟迟不见来人。']
  ],finishChapterSeven);
}
function startPalmFlight(phase,x=0,y=300){
  seventhPhase=phase;seventhAt=t;
  seventhX=Math.max(0,Math.min(PALM_DISTANCE,x));
  seventhY=Math.max(245,Math.min(340,y));
  seventhFlipAt=-Infinity;
  mode='play';cam=0;
  $('touch').hidden=false;
  seventhQuest(phase==='out'?'按 ↑ 或跳跃翻筋斗，向天边飞去':'按 ↑ 或跳跃翻筋斗，回到如来掌中');
  saveChapterSeven();
}
function flipSeventh(){
  if(mode!=='play'||paused||t-seventhFlipAt<1.05)return;
  seventhFlipAt=t;
  seventhFlipOrigin=seventhX;
  playWeaponWhoosh(.6);
  noiseHit(.42,.11,2650,390,.29);
  chirp(310,800,.28,.28,.055,'triangle');
}
function updateChapterSeven(dt){
  if(seventhPhase==='embers'){
    if(!seventhImpact&&t-seventhAt>=1.65){
      seventhImpact=true;shakeOnImpact(480,9,.33);
      noiseHit(.75,.32,760,55);chirp(142,48,.45,.03,.18);
    }
    if(t-seventhAt>5.8)finishChapterSeven();
    return;
  }
  if(seventhPhase==='bricks'){
    const age=t-seventhAt;
    if(!seventhImpact&&age>=.52){
      seventhImpact=true;shakeOnImpact(484,9,.3);
      noiseHit(.65,.36,940,65); chirp(246,70,.71,.03,.19,'triangle');
      for(let i=0;i<4;i++)noiseHit(.12,.14-i*.023,2300-i*300,170,.07+i*.11);
    }
    if(age>=3.6)returnToSeventhFurnace();
    return;
  }
  if(seventhPhase==='fall'){
    if(!seventhImpact&&t-seventhAt>=3.25){
      seventhImpact=true; shakeOnImpact(480,14,.55);
      noiseHit(.97,.44,620,54);noiseHit(.45,.21,2400,210,.08);chirp(147,33,.91,0,.22);
    }
    if(t-seventhAt>=5.5)startSeventhFeast();
    return;
  }
  if(seventhPhase==='seal'){
    if(!seventhImpact&&t-seventhAt>=1.68){
      seventhImpact=true;
      noiseHit(.41,.14,3900,410,0,null,.13);noiseHit(.73,.27,290,60,.17);
      shakeOnImpact(480,4,.3);
    }
    if(t-seventhAt>=3.6)startSeventhEpilogue();
    return;
  }
  if(mode!=='play')return;
  if(seventhPhase==='battle'){
    updateSeventhBattle(dt);
    if(mode==='play'&&health<=0)loseLife(seventhCourt);
    return;
  }
  if(seventhPhase==='doorCross'){
    seventhExit.elapsed+=dt;
    player.x=seventhExit.x+(830-seventhExit.x)*heavenEase(seventhExit.elapsed/.55);
    if(seventhExit.elapsed>=.7)startSeventhBattle();
    return;
  }
  if(seventhPhase==='furnaceLeap'){
    seventhExit.elapsed=Math.min(1.12,seventhExit.elapsed+dt);
    const u=seventhExit.elapsed/1.12;
    if(u<.2){
      player.x=seventhExit.x+(536-seventhExit.x)*heavenEase(u/.2);
      player.y=396+6*Math.sin(u*5*Math.PI);
    }else{
      const jump=(u-.2)/.8;
      player.x=536+113*heavenEase((jump-.41)/.59);
      player.y=396-820*jump*(1-jump);
    }
    if(u>=1){
      seventhPhase='kick'; player.ground=true; player.face=-1; player.vy=player.vx=0;
      noiseHit(.13,.15,920,170);
      $('touch').hidden=false;
      seventhQuest('靠近铜炉，按 E 踹翻');
      saveChapterSeven();
    }
    return;
  }
  if(['furnaceWalk','kick','furnaceExit'].includes(seventhPhase)){
    updateRun(dt);
    moveOnPlatforms(seventhFurnaceFloor,dt,seventhPhase==='furnaceExit'?920:seventhPhase==='kick'?760:595);
    if(seventhPhase==='furnaceWalk'){
      player.x=Math.max(467,player.x);
      if(seventhOpened&&!player.ground){
        seventhExit={x:player.x,elapsed:0};
        seventhPhase='furnaceLeap'; player.face=1; jumpRequestedUntil=-1;
        $('touch').hidden=$('quest').hidden=true;
      }
    }else player.x=Math.max(seventhPhase==='kick'?629:579,player.x);
    return;
  }
  const flipAge=t-seventhFlipAt;
  if(Number.isFinite(flipAge)){
    const direction=seventhPhase==='back'?-1:1;
    seventhX=Math.max(0,Math.min(PALM_DISTANCE,seventhFlipOrigin+direction*570*heavenEase((flipAge-.31)/.43)));
  }
  if(seventhPhase==='out'&&seventhX>=PALM_DISTANCE){
    seventhPhase='pillars';
    seventhDialogue([
      ['pillars','孙悟空','咦？五根肉红柱子，顶着一股青气，前面竟没路了！'],
      ['pillars','孙悟空','这里准是天尽头。回去叫玉帝搬家……且慢，空口无凭，他赖账怎么办？'],
      ['brush','孙悟空','拔根毫毛，吹口仙气。变！好一枝双毫笔！'],
      ['write','天尽头 · 留记','悟空飞到当中那根柱子旁，蘸足了墨，从上往下一气写了八个字。'],
      ['mark','孙悟空','有字为证，还怕他不认？嘿嘿，第一根柱子底下，再撒泡尿作个记号。'],
      ['mark','孙悟空','这回可得回去讨天宫了！']
    ],()=>startPalmFlight('back',PALM_DISTANCE,seventhY));
  }else if(seventhPhase==='back'&&seventhX<=0){
    seventhPhase='reveal';
    seventhDialogue([
      ['return','孙悟空','俺老孙去过又回来了。快请玉帝让出天宫吧！'],
      ['return','如来','你连我的手掌都没离开，怎么就来讨天宫了？'],
      ['return','孙悟空','我到天边见了五根柱子，还留了记号。你敢跟我去看吗？'],
      ['print','如来','何必再走一趟？你低下头，看看我的右手。'],
      ['print','孙悟空','中指上是我的字！大指丫里……连那股臊气也在！'],
      ['print',{q:'悟空以为的天尽头，究竟在哪里？',a:['西天门外','如来右手的五指间','五行山顶'],right:1,why:'他在中间柱子上写的字，正留在如来的右手中指上。'}],
      ['escape','孙悟空','莫非你能未卜先知，把字先写在这里？我不信！再去一遭！']
    ],()=>seventhCinema('fall'));
  }
}
function finishChapterSeven(){
  seventhPhase='complete';mode='end';
  for(const id of ['pause','touch','quest','hud','dialog'])$(id).hidden=true;
  $('ending').hidden=false;
  $('ending').innerHTML='<div class="ending-summary"><span class="eyebrow">第 七 回　终</span><h2>五行山下</h2><div class="cn-title">八卦炉中逃大圣　五行山下定心猿</div></div><div class="ending-actions"><button class="primary" id="replaySeventh">再游第七关</button><button class="subtle" id="seventhAfterword">看后话 · 火焰山</button></div>';
  $('replaySeventh').onclick=()=>startChapterFresh(7);
  $('seventhAfterword').onclick=()=>{
    seventhPhase='embers';seventhAt=t;seventhImpact=false;
    $('ending').hidden=true;mode='seven-embers';
    $('status').textContent='后话 · 火焰山的来历';
    $('hint').textContent='第六十回，土地向悟空道出当年因由。';
  };
  $('status').textContent='第七关完成 · 五行山下定心猿';
  $('hint').textContent='本回已通关，可从关卡选择重游。';
  saveChapterSeven();
}

// Shared scenery and story actors. All chapters use a 960 × 540 stage.
function sevenAt(x,y,scale=1,face=1,angle=0){
  ctx.save();ctx.translate(x,y);ctx.scale(scale*face,scale);ctx.rotate(angle);
}
function sevenOval(x,y,rx,ry,color){
  ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();
}
function sevenBand(x,y,w,h,colors){
  rect(x,y,w,h,lightGradient(x,y,x+w,y,colors.map((color,i)=>[i/(colors.length-1),color])));
}
function sevenDisc(x,y,r,color){
  for(let i=-r;i<r;i+=2){
    const w=Math.round(Math.sqrt(r*r-(i+1)**2));
    rect(x-w,y+i,w*2,2,color);
  }
}
function sevenMotes(x,y,width,height,count,color,speed){
  for(let i=0;i<count;i++){
    const age=((i*.618+t*speed)%1+1)%1;
    const px=x+(i*137.7)%width+Math.sin(t*.6+i)*12,py=y+height*(1-age);
    ctx.save();ctx.globalAlpha*=Math.sin(Math.PI*age)*.82;
    rect(px,py,2+i%2,2,color);
    if(i%7===0){rect(px-2,py+.5,6,1,color);rect(px+.5,py-2,1,6,color);}
    ctx.restore();
  }
}
function sevenCloud(x,y,s,shade,light){
  sevenAt(x,y,s);
  for(const [dx,dy,r] of [[-82,1,22],[-47,-5,35],[-9,-19,46],[36,-7,32],[72,0,25]]){
    sevenOval(dx,dy,r,r*.57,light);sevenOval(dx,dy+5,r,r*.56,shade);
  }
  sevenOval(0,9,121,8,shade);
  rect(-140,11,221,3,light);rect(-109,18,92,2,light);
  ctx.restore();
}
function drawLayeredSky(palette,c=0){
  rect(0,0,W,H,lightGradient(0,0,0,H,[[0,palette[0]],[.65,palette[1]],[1,palette[2]]]));
  const sun=745-c*.037;
  glow(sun,131,202,'#ffedbcba');
  sevenDisc(sun,131,29,'#fff4cf');
  for(let i=0;i<25;i++){
    const x=((i*251-c*.08-t*3)%1250+1250)%1250-180;
    rect(x,69+i*37%249,48+i*71%149,1+i%3,'#fffbda40');
  }
  for(let i=0;i<9;i++){
    const x=((i*197-c*.18-t*7)%1773+1773)%1773-268;
    sevenCloud(x,204+i*37%123,.56+(i%4)*.24,'#e4efea99','#fff9dfb0');
  }
}
function drawCloudBank(c,y,near=false){
  for(let i=0;i<9;i++){
    const x=((i*215-c*(near?.86:.32)-t*(near?18:9))%1935+1935)%1935-298;
    sevenCloud(x,y+i*43%62,1.2+i%3*.4,near?'#e3ebdb':'#d6e8e4','#fff8dc');
  }
}
function drawPalaceRoof(x,y,s,far=false){
  sevenAt(x,y,s);
  const ink=far?'#587e8c':'#193845', jade=far?'#739694':'#316260', gold=far?'#d7c497':'#d49652';
  rect(-109,-4,218,13,ink);rect(-100,8,200,3,gold);
  for(const side of [-1,1]){
    sevenAt(0,0,1,side);
    poly([[0,-57],[20,-57],[46,-36],[82,-19],[111,-16],[133,-25],[119,-3],[110,3],[0,3]],ink);
    poly([[0,-51],[20,-51],[51,-30],[84,-16],[114,-13],[127,-19],[117,-8],[0,-8]],jade);
    for(let k=0;k<12;k++){
      const xx=k*10,top=-50+37*heavenEase((xx+5)/95);
      poly([[xx,top],[xx+2,top],[xx+9,-8],[xx+6,-8]],'#a9c7ad55');
      rect(xx,-7,6,3,gold);
    }
    poly([[0,-56],[25,-56],[44,-42],[82,-23],[111,-18],[132,-29],[132,-24],[111,-14],[83,-19],[42,-39],[23,-52],[0,-52]],gold);
    rect(124,-32,6,9,gold);rect(129,-36,3,5,'#ffe8ac');
    for(const off of [17,52,87]){rect(off,6,19,7,ink);rect(off+3,11,13,5,gold);}
    ctx.restore();
  }
  rect(-24,-60,48,6,gold);
  rect(-17,-62,34,2,'#ffe6a9');
  poly([[-5,-60],[0,-76],[5,-60]],gold);
  ctx.restore();
}
function drawPalaceTower(x,y,s,levels=2,far=false){
  sevenAt(x,y,s);
  for(let i=0;i<levels;i++){
    const k=1-i*.16;
    sevenAt(0,-i*64,k);
    rect(-88,-67,176,67,far?'#72909b':'#693849');
    for(let j=-2;j<=2;j++){
      const xx=j*33;
      rect(xx-12,-56,24,51,far?'#b1beb0':'#cca576');
      rect(xx-9,-53,18,46,far?'#829ea4':'#572f3e');
      rect(xx-7,-50,14,28,far?'#aebeb4':'#edc07c');
      for(let d=-4;d<=4;d+=4)rect(xx+d,-50,1,29,far?'#839d9d':'#915744');
      rect(xx-7,-43,14,2,far?'#839d9d':'#915744');
    }
    rect(-101,-5,202,9,far?'#bccdc3':'#e7c99b');
    drawPalaceRoof(0,-75,1,far);
    ctx.restore();
  }
  ctx.restore();
}
// A battle has only three distant tower variants and one main building.
// Keep the parallax and clouds live, but don't redraw hundreds of roof tiles per frame.
const courtTowers=new Map();
function courtTower(x,y,s,levels,far){
  if(chapter!==7||seventhPhase!=='battle'||!document.createElement){
    drawPalaceTower(x,y,s,levels,far);
    return;
  }
  const key=far?levels:0;
  let sprite=courtTowers.get(key);
  if(!sprite){
    const surface=document.createElement('canvas');
    const w=Math.ceil(274*s),h=Math.ceil((160+64*(levels-1))*s);
    surface.width=w*SCENE_SCALE;surface.height=h*SCENE_SCALE;
    const paint=surface.getContext('2d');
    if(!paint){drawPalaceTower(x,y,s,levels,far);return;}
    const stage=ctx;
    try{
      ctx=paint;
      ctx.scale(SCENE_SCALE,SCENE_SCALE);
      drawPalaceTower(w/2,h-6*s,s,levels,far);
    }finally{ctx=stage;}
    sprite={surface,w,h};
    courtTowers.set(key,sprite);
  }
  ctx.drawImage(sprite.surface,x-sprite.w/2,y-sprite.h+6*s,sprite.w,sprite.h);
}

function drawHeavenSkyline(c=0){
  drawLayeredSky(['#427aa5','#b0d9e1','#ffe5b6'],c);
  for(let i=0;i<10;i++){
    const x=i*222-c*.28-83;
    if(x<-150||x>1110)continue;
    ctx.save();ctx.globalAlpha=.6;
    courtTower(x,315+(i%2)*27,.57+i%3*.12,1+i%3,true);
    ctx.restore();
  }
  drawCloudBank(c,343);
  lightShaft(715-c*.04,0,544,96,'#fff4be49');
}
function drawPalaceTiles(y,night=false){
  rect(0,y,W,H-y,lightGradient(0,y,0,H,[[0,night?'#b27857':'#f4deae'],[.32,night?'#895243':'#d6b99f'],[1,night?'#31283b':'#8f767c']]));
  const joint=night?'#4c333e99':'#98757677';
  for(let i=-10;i<=10;i++){
    const x=480+i*68,xx=480+i*174;
    poly([[x,y],[x+1,y],[xx+2,H],[xx,H]],joint);
  }
  for(const d of [8,22,44,78,125,183]){
    rect(0,y+d,W,2,joint);rect(0,y+d+2,W,1,'#ffecbf42');
  }
  rect(0,y-12,W,12,night?'#4c303a':'#aa7a62');rect(0,y-12,W,3,'#f7d392');
}
function drawPalaceColumn(x,y,bottom,r,dark=false){
  sevenBand(x-r,y,r*2,bottom-y,dark?['#352434','#844239','#ab563e','#66303b','#331f31']:['#4b303f','#bd5946','#e28c57','#a44b43','#552e40']);
  for(const offset of [y+12,bottom-42]){
    rect(x-r-3,offset,2*r+6,13,'#784439');
    for(const dy of [0,4,11])rect(x-r-3,offset+dy,2*r+6,2,'#e4b068');
  }
  for(const [dy,w,h] of [[29,4,6],[24,9,5],[19,6,9],[11,14,12]]){
    rect(x-r-w,bottom-dy,2*(r+w),h,dark?'#4a3340':'#65545c');
    rect(x-r-w,bottom-dy,2*(r+w),2,dark?'#ca8751':'#f3d195');
  }
}
function drawPalaceLamp(x,y,s){
  glow(x,y+80*s,83*s,'#ffac479c');
  sevenAt(x,y,s);
  rect(-1,0,2,67,'#d3a060');
  ctx.translate(0,79);ctx.rotate(Math.sin(t*1.6+x)*.047);
  poly([[-13,-16],[13,-16],[19,-6],[19,9],[11,19],[-11,19],[-19,9],[-19,-6]],'#872d32');
  sevenBand(-15,-12,30,25,['#b03635','#ff8e39','#ffe28a','#f89a3b','#a73836']);
  for(const j of [-9,8])rect(j,-12,2,25,'#b04b32');
  for(const j of [-19,14]){rect(-13,j,26,5,'#603739');rect(-13,j,26,2,'#ffd382');}
  for(let j=-3;j<=3;j+=3)rect(j,19,2,19-Math.abs(j),'#e28c42');
  ctx.restore();
}
function drawPalaceHall(kind,c=0){
  const dark=kind==='furnace',feast=kind==='feast';
  if(dark)rect(0,0,W,H,lightGradient(0,0,0,440,[[0,'#15192b'],[.68,'#522c3c'],[1,'#ac5744']]));
  else drawHeavenSkyline(c);
  const offset=c*.38;
  for(let i=0;i<5;i++){
    const x=80+200*i-offset;
    if(dark){
      rect(x-78,68,158,297,'#291f32');
      rect(x-71,77,144,281,'#88483d');
      rect(x-68,79,138,276,lightGradient(0,80,0,353,[[0,'#341f36'],[.65,'#cc6c44'],[1,'#ffcc79']]));
      for(let j=-6;j<=6;j++)rect(x+j*10,80,3,276,'#482738');
      for(const dy of [102,108,140,218,275,315,321])rect(x-68,dy,137,4,'#532d38');
      for(const side of [-1,1]){
        const xx=x+side*43;
        for(let dy=126;dy<312;dy+=43){
          poly([[xx-11,dy],[xx,dy-14],[xx+11,dy],[xx,dy+14]],'#663442');
          poly([[xx-7,dy],[xx,dy-10],[xx+7,dy],[xx,dy+10]],'#d78c50');
        }
      }
    }else{
      for(const side of [-1,1]){
        sevenAt(x,42,1,side);
        poly([[0,0],[99,0],[99,225],[80,189],[71,109],[48,56],[21,35],[0,34]],feast?'#8a3643':'#224651');
        poly([[0,28],[29,31],[58,59],[78,111],[92,163],[87,168],[72,113],[54,64],[27,36],[0,34]],'#f3b961');
        rect(77,145,13,7,'#ffce7e');rect(80,152,5,80,'#ab4c40');
        ctx.restore();
      }
    }
  }
  drawPalaceTiles(372,dark);
  for(let i=0;i<6;i++)drawPalaceColumn(i*200-19-offset,35,377,19,dark);
  rect(0,0,W,43,'#291f31');rect(0,41,W,15,'#71403d');rect(0,45,W,3,'#ebae69');
  for(let i=0;i<30;i++){
    const x=i*33;
    rect(x,12,29,21,'#2d5557');rect(x+3,15,23,15,'#c48e53');rect(x+5,17,19,11,'#443744');
  }
  for(const x of [62,259,700,898])drawPalaceLamp(x-offset,48,x===62||x===898?1.25:.89);
  for(const x of [34,926])drawPalaceColumn(x-offset,0,458,28,dark);
  if(!dark){
    poly([[381,373],[579,373],[829,540],[131,540]],'#8c3540');
    poly([[395,373],[565,373],[794,540],[166,540]],'#e9bb6b');
    poly([[398,373],[562,373],[777,540],[183,540]],'#ae4847');
  }
  for(const x of [300,618])lightShaft(x,86,391,96,dark?'#ff9e521c':'#fff1b547');
  sevenMotes(38,76,895,366,52,dark?'#ffc274':'#fff4c5',.066);
}

// Story actors use fixed, feet-relative poses. Attack state from the playable
// monkey must not rotate a prisoner or leave a weapon in his hand in the wager.
function drawStoryMonkey(x,y,face=1,s=1,angle=0,staff=false,walk=false,air=0){
  if(angle){
    sevenAt(x,y-18*s,s,face,angle);
    x=0;y=18;s=1;face=1;
  }
  monkey(x,y-33*s,face,walk,s,false,true,{air,stride:walk?.86:0});
  if(staff){
    sevenAt(x,y,s,face);
    drawHeldStaff();
    ctx.restore();
  }
  if(angle)ctx.restore();
}
function drawCourtPortrait(x,y,s,face,role,tilt=0){
  if(role==='general'){
    sevenAt(x,y,s*1.42,face,tilt);
    drawHeavenOfficer(0,0,'general',1,false,0);
    ctx.restore();
    return;
  }
  const ink='#292333',gold='#f7c574',skin='#efb582';
  const robes={
    huian:['#3f3749','#914634','#dda64c'],taibai:['#356076','#8ebdbe','#fff4cf'],lao:['#304563','#67969c','#ecf0d6'],child:['#65403e','#cd6340','#ffd682'],
    keeper:['#29364c','#537288','#adcebd'],envoy:['#30455c','#457d88','#b7dbbc'],
    ananda:['#793541','#c7613e','#ffbf61'],
    kasyapa:['#422c3e','#90504b','#e39451'],queen:['#6f3151','#be4e61','#ffe0ac'],
    elder:['#634359','#a65c55','#f1b783'],earth:['#463342','#795445','#ca9156']
  };
  const [shade,mid,light]=robes[role];
  const old=['taibai','lao','keeper','elder','earth'].includes(role);
  const monk=role==='ananda'||role==='kasyapa'||role==='huian';
  const cap=role==='envoy';
  const child=role==='child';
  sevenAt(x,y,s,face,tilt);
  rect(-14,-4,12,5,ink);rect(6,-4,13,5,ink);
  ctx.translate(0,Math.sin(t*2.4+x)*.65);
  poly([[-25,-4],[-18,-49],[-10,-57],[10,-57],[19,-47],[26,-4],[5,-2]],shade);
  poly([[-20,-7],[-15,-44],[-10,-53],[10,-53],[15,-46],[20,-6],[4,-5]],mid);
  poly([[-9,-52],[7,-45],[5,-9],[-3,-5],[-12,-7]],light);
  poly([[11,-54],[-8,-36],[-15,-6],[-9,-6],[-4,-33],[15,-48]],shade);
  poly([[10,-54],[-10,-36],[-9,-32],[15,-51]],gold);
  rect(-16,-29,34,6,shade);rect(-15,-28,31,2,gold);rect(3,-30,7,7,'#ebac54');rect(5,-29,3,4,'#8ac5aa');
  for(let i=0;i<6;i++)rect(-17+i*7,-9,4,2,gold);
  poly([[-15,-50],[-25,-40],[-29,-18],[-21,-13],[-7,-20],[9,-35],[5,-41],[-10,-36]],shade);
  poly([[-15,-48],[-22,-38],[-25,-21],[-20,-18],[-6,-24],[7,-35],[4,-39],[-11,-34]],mid);
  poly([[-19,-22],[-7,-27],[2,-37],[6,-34],[-6,-24]],light);
  rect(2,-39,5,8,gold);rect(6,-38,9,5,skin);rect(14,-37,5,5,skin);
  if(monk){
    for(let j=0;j<9;j++)rect(-9+j*2,-49+8*Math.sin(j*.4),3,3,'#763733');
  }
  rect(-4,-57,12,8,'#cc835e');
  const hair=old?'#fff5da':ink;
  poly([[-12,-56],[-15,-68],[-10,-78],[1,-82],[11,-77],[14,-67],[13,-57],[7,-51],[-5,-52]],old?'#b5c8be':monk?'#b76e50':ink);
  poly([[-9,-69],[0,-76],[11,-71],[13,-59],[7,-54],[0,-54],[-6,-59]],skin);
  rect(-11,-65,5,7,'#d79269');rect(-10,-64,3,3,'#f8cb8e');
  rect(1,-69,10,2,'#ffd99d');rect(1,-65,4,2,old?hair:ink);rect(10,-65,3,2,ink);
  rect(3,-62,2,2,ink);rect(11,-62,2,2,ink);rect(7,-60,3,1,'#b76d57');
  rect(5,-57,5,1,'#973f3b');
  if(monk||role==='elder'){
    sevenOval(0,-71,12,8,skin);rect(-5,-77,10,2,'#ffda9f');
    if(monk)for(let i=0;i<3;i++)rect(-3+i*4,-74,2,2,'#b97458');
  }else{
    rect(-12,-76,24,7,hair);rect(-13,-72,6,10,hair);
    if(cap){
      rect(-14,-81,28,9,ink);rect(-11,-87,22,8,shade);rect(-15,-76,31,3,gold);
      rect(-25,-79,14,4,ink);rect(13,-79,13,4,ink);rect(0,-84,6,7,gold);
    }else if(role==='taibai'){
      rect(-13,-81,26,6,'#539392');rect(-14,-77,29,2,gold);
      poly([[-8,-81],[-5,-90],[6,-90],[9,-81]],shade);
      glow(1,-89,16,'#ffda7399');
      poly([[1,-97],[3,-90],[9,-88],[3,-86],[1,-79],[-1,-86],[-7,-88],[-1,-90]],'#ffe999');
      rect(0,-89,3,3,'#fffdf2');
    }else if(role==='queen'){
      for(let i=-2;i<=2;i++){
        rect(i*7-2,-92+Math.abs(i)*3,4,15,gold);
        sevenOval(i*7,-92+Math.abs(i)*3,4,4,'#f5db87');
        rect(i*7-1,-94+Math.abs(i)*3,3,3,'#cf5f56');
      }
      rect(-16,-81,32,5,gold);rect(-15,-77,2,23,gold);rect(-16,-56,4,5,'#fff3d6');
    }else{
      for(const dx of child?[-10,9]:[0]){
        sevenOval(dx,-81,7,7,hair);
        rect(dx-8,-79,16,3,role==='lao'?'#70b8ac':'#c75744');
      }
      if(role==='lao'){rect(-17,-81,34,2,gold);rect(-6,-92,12,9,shade);rect(-2,-91,4,6,gold);}
    }
  }
  if(old||cap){
    const beard=old?'#cedecc':ink;
    poly([[-6,-60],[3,-55],[12,-58],[11,-48],[7,-39],[-1,-46]],beard);
    poly([[-2,-56],[6,-53],[10,-56],[9,-45],[5,-38],[2,-45]],hair);
    if(old)poly([[2,-48],[9,-49],[11,-34],[5+Math.sin(t*2)*2,-27],[6,-37]],hair);
  }
  if(role==='lao'){
    rect(18,-64,3,54,'#683e33');rect(17,-60,5,7,gold);
    poly([[19,-62],[29,-59],[36,-47],[38,-26],[32,-35],[30,-27],[27,-42]],'#fbefcf');
    poly([[23,-57],[30,-52],[34,-37],[29,-45]],'#99b4a5');
  }else if(role==='huian'){
    rect(-12,-72,25,3,'#96462d');rect(-11,-72,23,1,gold);
    rect(-4,-77,6,6,'#c57939');rect(-2,-76,2,4,gold);
    sevenAt(19,-36,1,1,.08);
    rect(-2,-49,4,85,'#292a3c');rect(-1,-46,1,80,'#87a4a4');
    for(const h of [-47,-42,26,31])rect(-3,h,6,3,gold);
    rect(-3,-1,6,5,skin);ctx.restore();
  }else if(role==='taibai'){
    sevenAt(19,-36,1,1,.14);
    rect(-4,-17,9,28,'#fae5ac');
    for(const y of [-18,9]){rect(-6,y,13,4,'#b66b3f');rect(-5,y,9,1,gold);}
    rect(-2,-6,5,5,'#b14c35');rect(0,13,1,10,gold);
    ctx.restore();
  }else if(child){
    sevenAt(16,-35,1,1,.48*Math.sin(t*6));
    rect(-1,-25,3,29,'#693237');
    poly([[-9,-32],[10,-32],[14,-23],[8,-12],[-8,-12],[-14,-23]],'#ebce84');
    for(const i of [-1,0,1])poly([[0,-12],[i*9-1,-29],[i*9+1,-29]],'#b3844e');
    ctx.restore();
  }else if(cap)rect(14,-52,5,18,'#f0e6c6');
  ctx.restore();
}
function sevenBuddha(x,y,s=1,gesture=false){
  const gold='#f8bf58',skin='#ffce88',shade='#ce7947',ink='#402d38';
  glow(x,y-108*s,159*s,'#ffdfa375');
  sevenAt(x,y,s);
  // Aureole, chased rim and the small, turning spokes of the dharma wheel.
  sevenOval(0,-106,84,87,'#ffe49360');
  sevenOval(0,-106,76,78,'#ffefac');
  sevenOval(0,-106,73,75,'#d7954c');
  sevenOval(0,-106,71,73,'#fada80');
  sevenOval(0,-106,62,64,'#fff2b6');
  for(let i=0;i<36;i++){
    sevenAt(0,-106,1,1,i*Math.PI/18+t*.027);
    poly([[-2,-66],[0,-72],[2,-66],[0,-60]],i%3?'#e9ad53':'#fff9d1');
    rect(-.7,-60,1.4,15,'#edb05673');ctx.restore();
  }
  // Overlapping folded knees and a maroon kasaya edged in woven gold.
  poly([[-65,-29],[-60,-43],[-40,-54],[-36,-94],[-25,-105],[22,-105],[37,-96],[44,-53],[60,-45],[65,-29],[49,-17],[-44,-17]],'#672f39');
  poly([[-56,-34],[-36,-55],[-33,-92],[-20,-101],[20,-101],[34,-93],[41,-49],[57,-40],[49,-27],[-41,-21]],'#c14e32');
  poly([[-23,-102],[8,-103],[20,-90],[6,-58],[-24,-46],[-32,-72]],'#ef8b32');
  poly([[-26,-88],[-13,-74],[7,-65],[-2,-62],[-26,-78]],'#ffcf63');
  poly([[-28,-59],[4,-76],[22,-104],[29,-101],[12,-71],[-13,-55]],'#ffd67c');
  for(let i=0;i<4;i++)poly([[-32,-54+i*4],[6,-66+i*4],[30,-92+i*6],[16,-70+i*5],[9,-64+i*4]],'#93343a');
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[0,-31],[32,-49],[53,-46],[59,-34],[48,-26],[13,-22]],'#e2772e');
    poly([[3,-29],[36,-40],[55,-42],[44,-37],[12,-27]],'#ffd36d');
    ctx.restore();
  }
  rect(-12,-116,24,20,shade);
  for(const side of [-1,1]){
    sevenOval(side*23,-124,6,13,shade);sevenOval(side*23,-124,4,11,skin);
    rect(side*23-2,-130,3,8,'#cf8252');
  }
  poly([[-24,-139],[-18,-152],[16,-152],[24,-139],[20,-113],[9,-102],[-9,-102],[-20,-113]],shade);
  poly([[-21,-140],[0,-148],[20,-139],[17,-114],[8,-105],[-7,-105],[-17,-113]],skin);
  rect(-14,-139,25,4,'#ffdc9b');rect(-2,-135,4,4,'#fff4c3');
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[3,-127],[10,-131],[16,-130],[17,-128],[10,-129]],ink);
    poly([[4,-122],[11,-123],[16,-125],[13,-122],[8,-121]],ink);
    rect(10,-119,6,2,'#ed9d60');ctx.restore();
  }
  poly([[1,-126],[3,-117],[-2,-117],[0,-119]],'#de8e53');
  poly([[-7,-114],[0,-112],[7,-114],[3,-111],[-3,-111]],'#a94839');
  for(let j=0;j<5;j++){
    const n=[2,3,6,7,7][j];
    for(let i=0;i<n;i++){
      const dx=(i-(n-1)/2)*7,dy=-167+j*6+(j===4?Math.abs(dx)*.22:0);
      sevenOval(dx,dy,4.9,5,'#232339');rect(dx-2,dy-3,4,2,'#545479');rect(dx,dy,2,2,'#373652');
    }
  }
  // Left hand in the lap, right hand turns outward for the wager.
  poly([[30,-87],[21,-59],[4,-53],[11,-42],[34,-49],[40,-60]],'#942f34');
  poly([[32,-75],[27,-55],[8,-49],[11,-46],[31,-51]],gold);
  poly([[11,-53],[-5,-52],[-14,-48],[1,-45],[14,-47]],skin);
  if(gesture!=='wager'){
    sevenAt(-27,-58,1,1,(gesture?-1.28:-.14)+.04*Math.sin(t*2));
    rect(-9,-19,18,25,'#b43e32');rect(-9,-17,18,4,gold);rect(-6,-33,13,17,skin);
    for(let i=0;i<4;i++)rect(-6+i*3,-43+Math.abs(i-2)*2,2.7,12,skin);
    rect(6,-28,4,9,skin);ctx.restore();
  }
  for(let j=0;j<2;j++){
    for(let i=-4;i<=4;i++){
      sevenAt(i*14,-10+j*7,1,1,i*.20);
      poly([[-11,-3],[-9,-14],[0,-23],[9,-14],[11,-4],[0,5]],j?'#aa4146':'#cc6355');
      poly([[-8,-6],[0,-20],[7,-7],[0,2]],j?'#e98363':'#ffb979');
      poly([[-4,-8],[0,-18],[0,-4]],'#ffe399');ctx.restore();
    }
  }
  rect(-63,-3,126,5,'#813934');rect(-59,-4,118,3,gold);
  ctx.restore();
}
function drawImperialThrone(x,y,s=2.1){
  contactShadow(x,y,74*s);
  sevenAt(x,y,s);
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[0,-69],[19,-71],[33,-86],[39,-75],[32,-41],[47,-39],[43,0],[0,0]],'#783537');
    poly([[27,-64],[33,-80],[36,-73],[30,-46],[28,-15],[24,-16]],'#efad50');
    rect(39,-32,6,33,'#ca833d');rect(38,-35,9,5,'#ffe18a');
    ctx.restore();
  }
  drawJadeEmperor(0,0);
  rect(-46,0,92,4,'#f3bc68');rect(-51,4,102,4,'#853e33');ctx.restore();
}
function drawHallDoor(x,y,open){
  sevenAt(x,y);
  for(const [d,color] of [[0,'#301f32'],[6,'#bb7844'],[10,'#623641'],[16,'#f1ba68'],[19,'#302438']]){
    poly([[-63+d,0],[-63+d,-122+d],[-41+d,-151+d],[41-d,-151+d],[63-d,-122+d],[63-d,0]],color);
  }
  if(open)rect(-39,-106,78,106,lightGradient(0,-106,0,0,[[0,'#609cb6'],[.8,'#fff3cd'],[1,'#db915c']]));
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    const edge=open?23:2;
    rect(edge,-121,42-edge,119,'#6b3436');rect(edge+1,-118,3,108,'#d89753');
    for(let i=0;i<5;i++)rect(32,-90+i*15,4,4,'#f3c475');
    if(!open){
      rect(8,-114,19,102,'#934339');
      for(let i=0;i<5;i++)rect(15,-90+i*15,4,4,'#efb25a');
      sevenDisc(13,-56,7,'#ffcc7d');sevenDisc(13,-55,4,'#703440');
    }
    ctx.restore();
  }
  rect(-61,-4,122,6,'#f7ce87');ctx.restore();
}
function drawAlchemyRoom(c,exitX,open){
  drawPalaceHall('furnace',c);
  for(const x of [261-c,713-c]){
    rect(x-49,257,98,119,'#321f2b');
    for(let i=0;i<3;i++){
      for(let j=0;j<4;j++){
        const ox=x-34+j*23,oy=293+i*36;
        const clay=['#548184','#ad7044','#ae4937'][(j+i)%3];
        sevenOval(ox,oy-10,8,10,clay);rect(ox-5,oy-22,10,6,clay);
        rect(ox-6,oy-24,12,3,'#ffc671');rect(ox-2,oy-13,4,6,'#eaa954');
      }
      rect(x-45,293+i*36,90,4,'#a66542');
    }
  }
  drawHallDoor(exitX-c,430,open);
}
function drawBronzeFurnace(cutaway,opened){
  if(cutaway){
    poly([[472,367],[491,315],[605,315],[624,367],[603,397],[493,397]],'#481e29');
    glow(525,369,97,'#ff761d');
    for(let i=0;i<11;i++){
      const x=489+i*11;
      drawNezhaFlameTongue(x,394,11+i%3*4,(x>541?19:55)+Math.sin(i*5+t*10)*10,i);
    }
  }
  drawFurnace(cutaway,opened);
  for(const d of [-1,1]){
    sevenAt(548,350,1,d);
    poly([[61,-23],[78,-41],[92,-40],[97,-29],[87,-6],[77,-5],[89,-29],[80,-31],[65,-10]],'#794633');
    poly([[63,-22],[78,-40],[94,-40],[90,-35],[80,-36],[65,-17]],'#ffce7b');
    for(let i=0;i<3;i++)rect(41,-7+i*6,i===1?13:9,3,'#f9bd66');
    ctx.restore();
  }
  if(cutaway){
    for(let i=0;i<7;i++){
      const xx=490+i*8;
      drawNezhaFlameTongue(xx,392,10+(i%3)*3,48+(i*19)%33+Math.sin(t*8+i)*10,i*3);
    }
    // Bright bronze lip and broken trigrams around the viewing window.
    for(const dx of [-1,1]){
      sevenAt(548,354,1,dx);
      for(let j=0;j<3;j++){
        rect(65,2+j*5,13,2,'#ffdb8d');
        if(j!==1)rect(70,2+j*5,3,2,'#793638');
      }
      ctx.restore();
    }
    rect(493,312,110,3,'#ffd481');rect(488,316,120,2,'#a56038');
  }
  if(!cutaway){
    sevenDisc(548,355,26,'#d29a51');sevenDisc(548,355,22,'#582d35');
    for(let i=0;i<8;i++){
      sevenAt(548,355,1,1,i*Math.PI/4);
      for(let j=0;j<3;j++){
        rect(-5,-20+j*3,10,1.5,'#ffcd70');
        if(i&(1<<j))rect(-1,-20+j*3,2,1.5,'#582d35');
      }
      ctx.restore();
    }
    sevenDisc(548,355,8,'#ffb356');sevenOval(546,353,3,4,'#562d38');
  }else if(!opened){
    for(let i=0;i<4;i++){
      const xx=551+(i*11+t*27)%48, yy=339+i*6+Math.sin(t*4+i)*3;
      rect(xx,yy,24,1.5,'#9ffff5');rect(xx+24,yy-3,3,4,'#e8fff0');
    }
  }
}
function drawFurnaceChamber(phase,shot){
  const captive=phase==='captive',opened=!captive&&seventhOpened;
  const leaping=phase==='furnaceLeap',kick=phase==='bricks';
  const age=kick?t-seventhAt:0,escape=phase==='furnaceExit'||phase==='doorCross';
  const u=leaping?seventhExit.elapsed/1.12:0,inside=captive||phase==='furnaceWalk'||phase==='execution'||leaping;
  const tipped=escape?1:heavenEase((age-.22)/.66);
  const rush=escape?1:heavenEase((age-1.15)/.55);
  const tumble=escape?1:heavenEase((age-1.74)/.65);
  const pull=escape?1:kick?1:leaping?heavenEase(u/.55):phase==='kick'?1:0;
  const zoom=captive?1.23:1.47-.47*pull;
  ctx.save();ctx.translate(480,444);ctx.scale(zoom,zoom);ctx.translate(captive?-498:-544+64*pull,-430);
  drawAlchemyRoom(0,842,true);
  if(captive){
    if(shot==='consult'){
      contactShadow(226,429,72);
      drawStandingEmperor(226,429);
    }else{
      sevenAt(266,424,1.48);drawHeavenOfficer(0,0,'flame',1,false);ctx.restore();
    }
  }
  if(escape)drawBodhiLabel('出宫 →',842,263);
  const panic=Math.sin(tumble*Math.PI);
  drawCourtPortrait(370-92*tipped,422,1.05,1,'keeper',-.34*tipped);
  drawCourtPortrait(415-72*tipped,428,.77,1,'child',-.22*tipped);
  const laoX=715-30*rush+34*tumble;
  contactShadow(laoX,430,60);
  drawCourtPortrait(laoX,430-120*panic-8*tumble,1.27,-1,'lao',.17*rush-1.48*tumble-1.6*panic);
  const fx=548-99*tipped,fy=413-64*tipped;
  if(tipped)contactShadow(fx-61,430,203);
  sevenAt(fx,fy,1,1,-1.49*tipped);
  ctx.translate(-548,-413);
  const cutaway=inside&&u<.45;
  drawBronzeFurnace(cutaway,opened);
  ctx.restore();
  if(kick||escape){
    for(let i=0;i<6;i++){
      const f=escape?1:heavenEase((age-.3-i*.09)/.78);
      if(!f)continue;
      const bx=478-f*(65+i*29),by=365+f*65-Math.sin(f*Math.PI)*(30+i*9);
      glow(bx,by,19,'#ff7628b5');rect(bx,by-8,17,8,'#9d4737');rect(bx,by-8,16,3,'#ffa949');
    }
  }
  const push=Math.sin(Math.PI*heavenEase(age/.55));
  if(kick&&age>1.15){
    drawBodhiLabel(age<2.57?'老君上前一抓，反被大圣摔了个倒栽葱。':'悟空从耳中掣出金箍棒，迎风一晃！',480,170);
  }
  if(kick&&age>2.5&&age<=3.1){
    const length=heavenEase((age-2.5)/.6)*63;
    sevenAt(671,408,1,1,-.55);
    drawStaffShaft(-length*.55,length);
    ctx.restore();
    glow(670,407,48,'#fff2af87');
  }
  const walk=!captive&&(phase==='doorCross'||Math.abs(player.vx)>2);
  const x=captive?512:kick?player.x+12+(657-player.x-12)*heavenEase(age/.16)-push*34:player.x+12;
  const y=captive?393:player.y+34-(inside?37*(1-heavenEase(u/.45)):0)-push*20;
  if(!inside)contactShadow(x,431,40);
  ctx.save();
  if(phase==='doorCross')ctx.globalAlpha*=1-heavenEase((seventhExit.elapsed-.32)/.30);
  const face=captive?1:kick?(rush>.2?1:-1):player.face;
  drawStoryMonkey(x,y,face,1,-push*.3,escape||age>3.1,walk&&!inside||walk&&phase==='furnaceWalk',leaping?1:0);
  if(push>.1){
    poly([[x+4,y-14],[x-4,y-18],[x-30*push,y-11],[x-32*push,y-5],[x-6,y-8]],'#a05731');
    rect(x-36*push,y-15,9,13,'#ffdc7c');
  }
  if(['eyes','open'].includes(shot)||leaping||kick&&age>2.4){
    glow(x+face*6,y-27,22,'#ff961cbc');
    rect(x+face*6-6,y-28,13,1.5,'#ffea77');
  }
  ctx.restore();
  if(cutaway&&u<.35){
    rect(487,393,121,5,'#cf7b3d');rect(490,395,115,2,'#ffe29a');
    for(let i=0;i<6;i++)drawNezhaFlameTongue(488+i*21,396,10,11+i%3*4,i);
  }
  if(phase==='furnaceWalk'&&!opened&&mode==='play')drawBodhiLabel('巽 · 风',587,293);
  if(phase==='kick')drawBodhiLabel('← 丹炉',552,239);
  if(shot==='wind'||shot==='eyes')for(let i=0;i<11;i++){
    const q=(t*.46+i*.23)%1;
    sevenOval(551+Math.sin(q*6+i)*23,381-q*73,12+q*13,6,'#fef6e323');
  }
  sevenMotes(445,255,195,154,48,'#ffca5e',.39);
  ctx.restore();
}
function sevenExecution(){
  drawHeavenSkyline();drawPalaceTiles(375);
  drawPalaceColumn(480,141,426,39);
  for(const d of [-1,1]){
    sevenAt(480+d*156,417,2.05,-d);
    drawHeavenOfficer(0,0,d<0?'flame':'thunder',1,true,1,1.3+.35*Math.sin(t*6));
    ctx.restore();
  }
  drawStoryMonkey(480,427,1,2.2);
  for(let i=0;i<3;i++){rect(438,386+i*8,85,6,'#6c4434');rect(438,386+i*8,85,2,'#dda966');}
  const age=t-seventhShotAt;
  for(let i=0;i<10;i++)drawNezhaFlameTongue(390+i*20,432,18,36+24*Math.sin(i+t*6),i);
  if(age%1.4<.29){
    poly([[518,0],[450,182],[490,173],[471,293],[533,149],[483,159],[546,0]],'#efffff');
    glow(480,302,108,'#c6f8ffbf');
  }
}
function sevenTemple(){
  const age=t-seventhShotAt,travel=seventhShot==='journey';
  drawLayeredSky(['#636da6','#f9cda4','#f9dcaa'],travel?-age*58:0);
  for(const d of [-1,1]){
    drawPalaceTower(480+d*342,344,1.04,3,true);
    drawPalaceTower(480+d*211,350,.6,2,true);
  }
  drawCloudBank(0,355);
  if(travel){
    drawPalaceTower(480,349,1.35,2);
    const x=198+135*heavenEase(age/3);
    for(let i=0;i<2;i++){
      const y=423-i*32+6*Math.sin(t*2+i);
      sevenCloud(x-i*144,y,.74,'#ffe9bb','#fffbe2');
      drawCourtPortrait(x-i*144,y,1.24,1,i?'envoy':'general');
    }
    return;
  }
  drawPalaceTiles(389);
  rect(301,368,358,27,'#99493b');rect(293,362,374,9,'#ffdf85');rect(289,388,382,5,'#d59954');
  sevenBuddha(480,363,1.08);
  drawCourtPortrait(331,389,1.14,1,'ananda');drawCourtPortrait(624,389,1.17,-1,'kasyapa');
  drawCourtPortrait(218,450,1.43,1,'envoy',.21);drawCourtPortrait(732,450,1.44,-1,'general',.21);
}
function sevenFeast(){
  drawPalaceHall('feast');
  const gift=['peaches','gifts','alarm','writ'].includes(seventhShot);
  const welcome=seventhShot==='welcome';
  if(!welcome){
    for(const d of [-1,1])for(let i=0;i<2;i++){
      const x=480+d*(273+117*i),y=374+i*26;
      drawCourtPortrait(x,y,1.14,-d,(d>0?['keeper','general']:['envoy','lao'])[i]);
      rect(x-47,y-14,94,9,'#71393a');rect(x-47,y-14,94,3,'#ffca6a');
      for(const j of [-1,1]){rect(x+j*37,y-6,6,23,'#773b39');peach(x+j*23,y-20,false);}
      rect(x-5,y-26,10,11,'#eec688');
    }
  }
  drawImperialThrone(351,384,1.85);
  sevenBuddha(607,386,.99);
  if(welcome){
    for(const d of [-1,1])drawCourtPortrait(480+d*313,421,1.46,-d,d<0?'general':'envoy');
    return;
  }
  rect(271,418,419,12,'#70353a');rect(271,418,419,3,'#ffda79');
  for(const x of [296,665]){
    rect(x,430,14,32,'#713039');rect(x-8,457,30,5,'#ba7240');
  }
  for(let i=0;i<7;i++){
    const x=311+i*55;
    if(i%2)peach(x,410,false);else{rect(x-6,403,12,13,'#f1ba60');rect(x-7,401,14,3,'#fff5c6');}
    rect(x-15,415,30,3,'#fff1cf');
  }
  if(gift){
    const report=['alarm','writ'].includes(seventhShot);
    const x=431-113*(1-heavenEase((t-seventhShotAt)/.88));
    drawCourtPortrait(x,472,1.36,1,report?'envoy':seventhShot==='peaches'?'queen':'elder',report?.16:0);
    if(!report){
      rect(x+14,425,60,5,'#ebad4c');for(let i=0;i<3;i++)peach(x+24+i*18,419,false);
    }else if(seventhShot==='writ'){
      drawCourtPortrait(743,455,1.25,-1,'ananda');
      rect(700,389,14,28,'#fff5b1');rect(704,392,5,21,'#cf7544');
    }
  }
  sevenMotes(0,0,960,403,41,'#ffecb1',-.084);
}
function drawLingguan(boss,x){
  const slam=seventhStrike?.pattern==='slam';
  const age=t-(slam?seventhStrike.at:boss.whipAt??-Infinity);
  const raise=slam ? .72 : .31, hit=slam ? .94 : .48;
  const fall=heavenEase((age-raise)/(hit-raise));
  const recover=heavenEase((age-hit-.055)/(slam ? .49 : .4));
  const windup=heavenEase(age/raise)*(1-fall);
  const swing=fall*(1-recover);
  const cast=seventhStrike&&!slam?Math.min(heavenEase((t-seventhStrike.at)/.35),heavenEase((seventhStrike.impacts.at(-1).at+.55-t)/.55)):0;
  const gait=Math.sin(boss.walkPhase)*boss.walkAmount;
  sevenAt(x,boss.y,1,boss.dir);
  const red='#bf4536',gold='#eda94e',light='#ffe09a',ink='#252039';
  for(const d of [-1,1]){
    const foot=d*(13+8*gait+4*swing),lift=Math.max(0,d*gait)*7;
    poly([[d*10-7,-34],[d*10+7,-34],[foot+7,-6-lift],[foot-6,-6-lift]],ink);
    rect(foot-6,-16-lift,13,8,'#555372');rect(foot-6,-10-lift,13,3,gold);
    rect(foot-7,-6-lift,18,6,ink);rect(foot-6,-2-lift,17,2,gold);
  }
  const lean=-windup*.23+swing*.35-cast*.13;
  const hipY=-29-Math.abs(gait)*2+windup*3+swing*4;
  ctx.save();ctx.translate(0,hipY);ctx.rotate(lean);
  const flutter=Math.sin(t*6)*6;
  poly([[-13,-38],[-47,-36],[-65,-18+flutter],[-47,-22+flutter],[-63,6+flutter],[-19,15],[0,-18]],'#7b263c');
  poly([[-16,-29],[-44,-29],[-53,-19+flutter],[-25,-23],[-48,5+flutter],[-16,-4]],red);
  poly([[-27,13],[-22,-10],[-23,-36],[-11,-44],[11,-44],[24,-32],[19,-9],[26,11],[5,18]],ink);
  for(let row=0;row<5;row++){
    for(let i=-2;i<=2;i++){
      const xx=i*8-3,yy=-26+row*8+2-Math.abs(i);
      rect(xx,yy,7,7,row%2?'#753c42':'#854039');
      rect(xx,yy+4,7,2,gold);rect(xx+2,yy+1,3,2,light);
    }
  }
  for(const d of [-1,1]){
    sevenAt(0,0,1,d);
    poly([[2,-33],[22,-44],[37,-39],[31,-34],[36,-31],[27,-21],[15,-24]],'#723641');
    poly([[6,-34],[21,-42],[34,-39],[26,-33],[32,-31],[24,-25],[15,-29]],gold);
    poly([[17,-34],[27,-38],[23,-31]],red);
    rect(13,-31,5,2,light);
    ctx.restore();
  }
  sevenDisc(0,-25,12,gold);sevenDisc(0,-25,9,'#a84336');
  poly([[0,-34],[6,-25],[0,-16],[-6,-25]],light);
  rect(-21,-8,43,6,'#712c35');rect(-22,-7,45,2,gold);rect(-6,-10,14,9,'#efac50');rect(-3,-8,8,5,'#5daaa4');
  // Vermilion face, third eye, winged coronet and a jointed gold whip.
  poly([[-15,-62],[11,-65],[18,-54],[14,-41],[4,-33],[-12,-40]],'#8c2834');
  rect(-8,-61,23,17,'#d0573a');rect(4,-55,11,9,'#e97b47');
  poly([[-11,-53],[-5,-51],[6,-48],[16,-51],[12,-42],[16,-38],[1,-29],[-7,-38],[-14,-35]],ink);
  for(const d of [-1,1]){
    sevenAt(5,-53,1,d);
    poly([[1,1],[10,-4],[8,1],[3,2]],'#fff3c9');rect(4,-1,2,3,ink);
    poly([[0,-1],[8,-7],[15,-8],[10,-5],[0,1]],ink);
    ctx.restore();
  }
  rect(3,-62,5,6,gold);rect(5,-60,2,4,ink);
  poly([[-17,-59],[-25,-71],[-15,-69],[-12,-77],[-4,-73],[0,-85],[8,-73],[14,-77],[15,-68],[23,-70],[17,-60]],gold);
  rect(-16,-65,33,4,'#8a3934');rect(-14,-65,27,2,light);
  poly([[-5,-69],[0,-78],[7,-69],[1,-64]],'#226c76');
  poly([[0,-81],[-7,-89],[-23,-92+flutter],[-33,-87+flutter],[-18,-98+flutter],[-3,-93],[4,-80]],red);
  ctx.restore();
  // The grip follows the shoulder. Lock the tip, not the actor, to the marked tile.
  const sx=17*Math.cos(lean)+29*Math.sin(lean),sy=hipY+17*Math.sin(lean)-29*Math.cos(lean);
  const hx=sx+10-12*windup+14*swing+4*cast, hy=sy+18-43*windup-32*cast+3*swing+gait*3;
  const elbowX=sx+11+7*windup, elbowY=sy+15-20*windup;
  drawBracedArm(sx,sy,elbowX,elbowY,hx,hy,ink,red,gold);
  const dx=slam?(seventhStrike.impacts[0].x-boss.x)*boss.dir-hx:58;
  const dy=slam?430-boss.y-hy:12;
  const rest=.38+.05*gait;
  const angle=rest-(slam?1.22:1.48)*windup+(Math.atan2(dx,-dy)-rest)*swing-.6*cast;
  const extent=Math.hypot(dx,dy);
  const stretch=slam?heavenEase(age/raise)*(1-recover):swing;
  const length=65+(extent-65)*stretch;
  if(fall>0&&recover<.4){
    for(let j=1;j<=5;j++){
      const a=angle-j*.09*(1-recover);
      const tip=[hx+Math.sin(a)*length,hy-Math.cos(a)*length];
      poly([[hx,hy],tip,[hx+Math.sin(a+.09)*length,hy-Math.cos(a+.09)*length]],'#ffd47142');
    }
  }
  sevenAt(hx,hy,1,1,angle);
  rect(-3,-15,6,30,'#733136');rect(-5,10,10,5,gold);
  rect(-4,-length,8,length-13,ink);
  const unit=(length-13)/10;
  for(let i=0;i<10;i++){
    const w=3+i*.24+windup,yy=-length+i*unit;
    rect(-w,yy,2*w,unit-1,gold);rect(-w,yy,w,unit-1,light);
    rect(-w,yy+unit-2,2*w,1,'#9f5430');
    rect(-w+1,yy,1,unit-1,'#fffbd8');
  }
  rect(-9,-15,18,4,light);rect(-5,-4,10,8,'#ed9b69');rect(-4,-3,8,2,light);
  if(cast>.1||windup>.2)glow(0,-length,27,'#fff599cc');
  ctx.restore();ctx.restore();
}
function drawBracedArm(x,y,ex,ey,hx,hy,ink,cloth,trim){
  for(const [ax,ay,bx,by] of [[x,y,ex,ey],[ex,ey,hx,hy]]){
    const len=Math.hypot(bx-ax,by-ay);
    sevenAt(ax,ay,1,1,Math.atan2(ay-by,ax-bx)+Math.PI/2);
    rect(-5,-3,10,len+6,ink);
    rect(-4,-2,8,len+3,cloth);
    rect(-4,len-4,8,3,trim);
    rect(-3,0,2,len-2,'#fff2c656');
    ctx.restore();
  }
}

function sevenGenerals(cx,y){
  for(let rank=2;rank>=0;rank--)for(const d of [-1,1]){
    for(let j=0;j<6;j++){
      const x=cx+d*(125+j*55+rank*15+Math.sin(t*2+j)*4);
      const yy=y-rank*54+Math.sin(t*1.7+j+rank)*5;
      sevenCloud(x,yy,.3,'#bfd6de','#fff6d5');
      sevenAt(x,yy,1-rank*.1,-d);
      drawHeavenOfficer(0,0,['thunder','flame','ice'][rank],1,true,.86,.2+Math.sin(t*2+j)*.34);
      ctx.restore();
    }
  }
}
function drawSeventhCourtScenery(c){
  drawHeavenSkyline(c);
  drawCloudBank(c,496,true);
  const x=1733-c;
  if(x>-370&&x<W+370){
    courtTower(x,397,2.06,1,false);
    rect(x-216,383,432,47,'#957673');
    for(let i=0;i<6;i++){
      rect(x-218-8*i,384+i*8,436+16*i,4,'#f9dfb4');
      rect(x-218-8*i,388+i*8,436+16*i,4,'#ad8172');
    }
    drawBodhiLabel('通 明 殿',x,246);
  }
  drawCloudPlatforms(c,seventhCourt);
}
function drawCloudPlatforms(c,route){
  for(const floor of route){
    const l=floor.x-c,r=l+floor.w,y=floor.y;
    if(r<0||l>W)continue;
    for(const d of [-1,1]){
      const px=d===1?l+17:r-17;
      rect(px-6,y-34,12,35,'#b99479');rect(px-5,y-34,5,35,'#f5dcaf');
      rect(px-10,y-32,20,5,'#a5775b');sevenDisc(px,y-38,7,'#f1ba62');
    }
    poly([[l,y],[r,y],[r-10,y+31],[r-42,y+52],[l+42,y+52],[l+10,y+30]],'#426271');
    rect(l,y,floor.w,14,'#f5dfb1');rect(l,y+1,floor.w,3,'#fffce1');
    rect(l+4,y+14,floor.w-8,5,'#b48255');rect(l+12,y+31,floor.w-24,3,'#deb073');
    for(let xx=l+22+Math.max(0,Math.floor(-l/36))*36;xx<Math.min(r-20,W+12);xx+=36){
      rect(xx,y+4,2,10,'#c49975');
      poly([[xx-9,y+24],[xx,y+19],[xx+9,y+24],[xx,y+30]],'#d59959');
      rect(xx-2,y+23,5,3,'#ffedb0');
    }
    for(let xx=l+56+Math.max(0,Math.floor((-l-150)/90))*90;xx<Math.min(r-34,W+150);xx+=90)sevenCloud(xx,y+53,.52,'#c6dce2','#ffedc1');
  }
}
function drawSeventhBattle(){
  drawSeventhCourtScenery(cam);
  const boss=seventhEnemies.at(-1),ring=seventhRingAt!==null;
  if(!boss.engaged&&seventhEnemies.slice(0,-1).some(guard=>guard.hp>0)){
    for(let i=0;i<4;i++)rect(1554-cam+i*4,322+i*7,2,108-i*7,'#fee29699');
    drawBodhiLabel('守军未退',1558-cam,311);
  }
  for(const enemy of seventhEnemies){
    if(enemy.hp<=0)continue;
    if(enemy===boss){
      if(ring)continue;
      const x=enemy.x-cam;
      if(x < -150||x>W+150)continue;
      drawBossAura(x,385,70,'#f6ae5c66',t);
      contactShadow(x,430,70);
      drawLingguan(enemy,x);
      if(x>-30&&x<W+30){
        const bx=Math.max(90,Math.min(W-90,x)),by=enemy.y-145;
        rect(bx-79,by-20,158,28,'#271f30ed');rect(bx-78,by-20,156,1,'#ffc078');
        ctx.save();ctx.font='bold 13px sans-serif';ctx.textAlign='center';ctx.fillStyle='#ffe6aa';
        ctx.fillText('小首领 · 王灵官  '+healthText(enemy.hp)+'/250',bx,by-4);ctx.restore();
        rect(bx-74,by,148,4,'#634143');rect(bx-74,by,148*enemy.hp/250,4,'#fd6949');
      }
    }else{
      if(enemy.x<cam-130||enemy.x>cam+W+130)continue;
      if(enemy.reinforcement&&t-enemy.entryAt<.45){
        const x=enemy.x-cam, u=(t-enemy.entryAt)/.45;
        glow(x,enemy.y-32,55*(1-u),'#aff5ff');
        const y=enemy.y-30;
        poly([[x-2,y],[x-16,y-30],[x-6,y-26],[x+3,y-87],[x+2,y-20],[x-9,y-25]],'#d0f6ffb9');
        drawBossImpactRing(x,430,enemy.entryAt,42,'#adf5ff');
      }
      drawFifthGuard(enemy,cam);
    }
  }
  drawHeavenGuardSpells(cam);
  if(seventhStrike){
    for(const impact of seventhStrike.impacts){
      const x=impact.x-cam, color=seventhElements[impact.type], left=impact.at-t;
      if(left>0){
        const radius=impact.type==='震'?68:38;
        rect(x-radius,425,2*radius,3,color);
        if(impact.type==='震'){
          const u=heavenEase(1-left/.94);
          rect(x-radius,426,2*radius*u,3,'#e04a26');
          for(const d of [-1,1])poly([[x+d*radius,422],[x+d*radius-5,412],[x+d*radius+5,412]],'#f46b34');
        }
        if(seventhStrike.pattern==='swords'){
          const y=142+283*heavenEase((.38-left)/.38);
          glow(x,y,36,color);
          poly([[x-5,y-48],[x+5,y-48],[x+4,y-14],[x,y],[x-4,y-14]],color);
          poly([[x-4,y-47],[x,y-42],[x,y-4],[x-3,y-18]],'#fff9dc');
          poly([[x-17,y-53],[x-9,y-51],[x+9,y-51],[x+17,y-53],[x+10,y-45],[x-10,y-45]],'#84502e');
          rect(x-13,y-49,26,4,'#ebc882');
          rect(x-2,y-66,4,16,'#594350');rect(x-4,y-69,8,5,'#f4bd5e');
          rect(x-3,y-51,6,7,color);
          drawBodhiLabel(impact.type,x,y-82);
          sevenMotes(x-19,y-66,37,70,11,color,.95);
        }
      }else if(left>-.5){
        glow(x,409,65,color);
        if(impact.type==='震'){
          drawBossImpactRing(x,430,impact.at,100,color);
        }else if(impact.type==='雷'){
          poly([[x-22,0],[x+4,154],[x-14,221],[x+18,305],[x,430],[x+9,307],[x-23,218],[x-6,150]],'#e6f6ff');
        }else if(impact.type==='火')drawNezhaFlameTongue(x,429,65,70,2);
        else if(impact.type==='冰'){
          for(let i=-2;i<=2;i++)poly([[x+i*15-8,429],[x+i*14,375+Math.abs(i)*8],[x+i*15+8,429]],'#afebff');
        }else if(impact.type==='金'||impact.type==='土'){
          const metal=impact.type==='金';
          for(let i=-3;i<=3;i++){
            const xx=x+i*10, peak=428-(metal?60:37)*Math.sin(-left*Math.PI*2)+Math.abs(i)*4;
            poly([[xx-8,430],[xx+i*5,peak],[xx+9,430]],color);
            poly([[xx,430],[xx+i*5,peak],[xx+9,430]],metal?'#fffecc':'#885142');
          }
        }else for(let i=-2;i<=2;i++){
          const height=18+heavenEase(-left/.22)*(48-Math.abs(i)*8);
          poly([[x+i*14-7,430],[x+i*13+7,430-height*.55],[x+i*11,430-height],[x+i*13+13,430-height*.58],[x+i*14+6,430]],'#5fa348');
        }
      }
    }
  }
  if(transformedForm)drawTransformation(cam);
  else{
    if(player.ground)contactShadow(player.x+12-cam,player.y+34,35);
    drawPlayerMonkey(player.x+12-cam,player.y+1,player.face,player.ground&&Math.abs(player.vx)>0,1,false,true);
    drawStaff(cam);
  }
  drawNezhaBurn(cam,seventhBurn);
  if(t<nezhaDazeUntil)drawStunnedWukong(cam,nezhaDazeUntil);
  if(t<frozenUntil)drawFrozenWukong(cam);
  if(t<woodBoundUntil){
    const x=player.x+12-cam;
    for(let i=0;i<3;i++)poly([[x-21,player.y+17+i*5],[x+21,player.y+10+i*5],[x+21,player.y+15+i*5],[x-21,player.y+22+i*5]],'#76ab59');
  }
  drawParticles(cam);
}
function sevenInk(x,y,size,n){
  ctx.save();ctx.font='bold '+size+'px "Kaiti SC", KaiTi, serif';
  ctx.textAlign='center';ctx.fillStyle='#552a32';
  [...'齐天大圣到此一游'].slice(0,n).forEach((char,i)=>ctx.fillText(char,x,y+i*size*1.18));
  ctx.restore();
}
function sevenPalm(x,y,s=1,writing=false){
  sevenAt(x,y,s);
  const flesh='#eaa07d',ink='#a9594a';
  poly([[-78,0],[-101,-41],[-133,-72],[-128,-92],[-112,-98],[-66,-67],[-62,-149],[50,-142],[84,-103],[82,-37],[61,0],[46,68],[-56,68]],ink);
  poly([[-75,0],[-96,-43],[-127,-73],[-124,-88],[-111,-91],[-61,-57],[-56,-141],[43,-137],[79,-98],[79,-42],[55,2],[42,67],[-50,67]],flesh);
  for(let i=0;i<4;i++){
    const xx=-60+36*i, yy=[-218,-254,-227,-184][i];
    sevenOval(xx+16,yy,18,21,ink);rect(xx-2,yy,36,-yy-92,ink);
    sevenOval(xx+16,yy+3,15,20,flesh);
    sevenBand(xx+1,yy,30,-yy-87,['#ffcd9e','#f8b48b','#e89975','#d17a62']);
    rect(xx+5,yy-8,4,23,'#ffe2b96b');
    for(const k of [31,57])rect(xx+5,yy+k,18,1,'#af58434a');
  }
  for(const row of [0,1])poly([[-62,-58+row*22],[-21,-78+row*22],[58,-83+row*22],[2,-77+row*22]],'#bf624863');
  if(writing)sevenInk(-8,-243,15,8);
  ctx.restore();
}
// Smooth contours sampled into short facets at game resolution.
function contour(points,color){
  const path=[],n=points.length;
  for(let i=0;i<n;i++){
    const a=points[(i+n-1)%n],b=points[i],c=points[(i+1)%n],d=points[(i+2)%n];
    for(let j=0;j<6;j++){
      const u=j/6;
      path.push(b.map((v,k)=>v+u*.5*(c[k]-a[k]+u*(2*a[k]-5*v+4*c[k]-d[k]+u*(3*(v-c[k])+d[k]-a[k])))));
    }
  }
  poly(path,color);
}
function drawWagerHand(up){
  const x=451+107*(1-up),y=351+24*(1-up);
  const ink='#783930',deep='#c55b36',blush='#eb8542',warm='#ffb25e',light='#ffe598';
  glow(x,y-20,150,'#ffda5992');
  // Robe and cuff. The forearm recedes into a deep pleated sleeve.
  contour([[688,304],[675,300],[646,327],[612,y-11],[594,y+42],[625,y+69],[668,395],[697,350]],'#882c2b');
  contour([[679,305],[649,338],[619,y-10],[609,y+41],[628,y+58],[664,378]],'#d24925');
  poly([[679,309],[644,369],[614,y+46],[624,y+53],[648,381]],'#fa8a2f');
  poly([[663,330],[638,344],[628,y+9],[645,353]],'#ffb648');
  const cuff=610+24*(1-up);
  const wrist=x+75;
  poly([[wrist-33,y-9],[cuff,y-14],[cuff+5,y+47],[wrist-32,y+37]],ink);
  poly([[wrist-32,y-6],[cuff,y-11],[cuff+1,y+43],[wrist-30,y+34]],lightGradient(0,y-9,0,y+45,[[0,light],[.23,warm],[.69,blush],[1,deep]]));
  sevenAt(x,y);
  // Thumb arcs out behind the index finger, with a rounded thenar pad.
  contour([[6,-11],[32,-31],[51,-63],[60,-71],[66,-62],[63,-38],[86,-7],[64,11]],ink);
  contour([[12,-11],[36,-31],[53,-62],[60,-68],[64,-57],[61,-39],[85,-4],[51,10]],blush);
  contour([[17,-10],[41,-34],[59,-67],[60,-46],[44,-20],[49,-10]],warm);
  contour([[49,-54],[57,-65],[61,-66],[57,-55]],light);
  for(const [i,[u,v,len,tilt]] of [[-18,-13,92,.29],[-24,-7,113,.16],[-26,4,100,.065],[-21,15,78,-.06]].entries()){
    const l=len*(.78+.22*up);
    sevenAt(u,v,1,1,tilt+(1-up)*(.53-i*.08));
    for(let k=0;k<2;k++){
      const r=9-k*2;
      contour([[19,-r],[-l*.44,-r],[-l*.73,-r-3],[-l+10,-r-12],[-l,-r-10],[-l+1,-r+1],[-l+17,2],[-l*.62,r-1],[-l*.4,r+2],[19,r+6]],k?lightGradient(0,-16,0,13,[[0,light],[.38,warm],[.8,blush],[1,deep]]):ink);
    }
    contour([[-l+1,-16],[-l+7,-18],[-l+18,-13],[-l+12,-11]],'#fff2ba');
    for(const q of [.4,.7]){
      const b=-l*q;poly([[b-2,-5],[b,-4],[b+2,1],[b,0]],'#b94b336e');
    }
    ctx.restore();
  }
  contour([[-47,15],[-43,-8],[-20,-19],[9,-20],[39,-29],[82,-8],[101,-8],[99,35],[73,35],[30,47],[-9,44],[-37,31]],ink);
  contour([[-49,14],[-44,-8],[-20,-17],[11,-18],[41,-26],[81,-6],[101,-6],[100,33],[72,32],[28,44],[-9,41],[-36,29]],
    lightGradient(0,-26,0,44,[[0,light],[.29,'#ffcb72'],[.63,warm],[.87,blush],[1,deep]]));
  contour([[14,0],[37,-21],[54,-17],[83,-3],[68,13],[32,17]],'#ffcf79');
  contour([[-41,-6],[-8,-16],[17,-17],[-12,-11]],'#fff5b8');
  poly([[-34,9],[-4,25],[23,21],[0,28]],'#da713c');
  poly([[28,-17],[12,0],[23,14],[46,21],[23,18],[8,0]],'#da713c');
  poly([[62,20],[81,15],[90,7],[80,18]],'#db7238');
  // Lotus seal beneath Wukong's feet.
  sevenOval(-6,-5,26,8,'#f68d30');
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    poly([[-6,-5],[-6+20*Math.cos(a-.19),-5+6*Math.sin(a-.19)],[-6+27*Math.cos(a),-5+9*Math.sin(a)],[-6+20*Math.cos(a+.19),-5+6*Math.sin(a+.19)]],'#fff3a3');
  }
  sevenOval(-6,-5,11,4,'#fffde2');
  ctx.restore();
  sevenAt(cuff,y+16,1,1,.14);
  for(const u of [-18,-9,8]){
    rect(u-5,-34,11,69,'#753423');sevenBand(u-4,-32,9,66,['#b45622','#fff48f','#fa9c23']);
  }
  for(let i=-2;i<=2;i++){
    poly([[-8,i*13],[0,i*13-8],[9,i*13],[0,i*13+8]],'#ffcd4a');
    sevenDisc(0,i*13,4,'#219080');rect(-2,i*13-2,3,2,'#dbfff6');
  }
  ctx.restore();
  sevenMotes(x-94,y-99,166,85,20,'#fff8ae',.28);
}

function sevenAudienceOutside(){
  const shot=seventhShot,age=t-seventhShotAt;
  drawHeavenSkyline();drawPalaceTiles(411);
  const fighting=shot==='ring'||shot==='truce';
  if(fighting){
    const release=shot==='ring'?0:heavenEase(age/1.3);
    ctx.save();ctx.globalAlpha*=1-.85*release;sevenGenerals(465,357);ctx.restore();
    if(shot==='truce')sevenBuddha(711,410-33*(1-release),1.05);
    drawStoryMonkey(465-178*release,434,1,1.72,0,true);
    return;
  }
  const hand=['palm','onPalm','print','escape','return'].includes(shot);
  if(['print','escape'].includes(shot)){
    glow(475,305,268,'#fff7bf');
    sevenPalm(487,456,1.13,true);
    drawStoryMonkey(456,375,1,1.12);
    sevenBuddha(778,417,1.09);
    return;
  }
  drawCourtPortrait(885,398,1.16,-1,'ananda');
  drawCourtPortrait(hand?172:551,401,1.22,1,'kasyapa');
  sevenBuddha(715,411,1.16,hand?'wager':false);
  if(hand){
    drawWagerHand(shot==='palm'?heavenEase(age/.86):1);
  }
  const jump=shot==='onPalm'?heavenEase(age/.86):shot==='return'?1:0;
  if(jump>.8)sevenOval(445,346,13*heavenEase((jump-.8)*5),3,'#893f3488');
  drawStoryMonkey(273+172*jump,434-89*jump-105*Math.sin(jump*Math.PI),1,1.82-.68*jump,0,jump===0);
}
function sevenFlight(){
  const age=t-seventhFlipAt,dash=heavenEase((age-.31)/.43),spin=heavenEase(age/.31);
  const returning=seventhPhase==='back',face=returning?-1:1;
  const offset=PALM_DISTANCE-seventhX;
  const pillars=seventhPhase==='pillars';
  const destination=heavenEase(1-offset/620);
  drawLayeredSky(['#326e9d','#8ad8da','#fff1bf'],seventhX);
  for(let i=0;i<18;i++){
    const x=((i*171-seventhX*.42-t*8)%1487+1487)%1487-216;
    sevenCloud(x,302+i*61%255,.7+i%4*.31,'#cce4e9','#fff4cd');
  }
  if(offset<1100){
    const xs=[204,347,505,655,797];
    for(let i=0;i<5;i++){
      const x=xs[i]+offset*.89,w=[94,86,112,84,73][i];
      if(x>W+80)continue;
      sevenBand(x-w/2,0,w,540,['#a5514d','#cd6e60','#faa679','#ffc197','#f8aa86','#e18675','#ad655f']);
      rect(x-w*.22,0,3,540,'#ffeac64d');
      for(let j=0;j<3;j++){
        const yy=60+167*j+i%2*48;
        poly([[x-w*.43,yy],[x-5,yy+7],[x+w*.47,yy-5],[x+7,yy+10]],'#aa58463b');
        rect(x-23,yy+14,26,2,'#fff2ca40');
      }
    }
    const written=returning||seventhShot==='mark';
    if(written||seventhShot==='write'){
      const n=written?8:Math.min(8,1+Math.floor((t-seventhShotAt)*5.6));
      sevenInk(505+offset*.89,188,23,n);
    }
    for(let i=0;i<6;i++)sevenCloud(140+i*156,468+i%2*20,1.15,'#96d3c9','#def8d1');
    sevenMotes(165,60,701,399,45,'#f1ffd9',.14);
  }
  if(seventhX<400){
    const x=693-seventhX*1.48;
    sevenBuddha(x,381,1.03,true);
    sevenCloud(x,401,1.25,'#fff4cf','#fffbdc');
  }
  const kick=Math.sin(dash*Math.PI);
  const mark=seventhShot==='mark'?heavenEase((t-seventhShotAt)/1.15):0;
  const brush=seventhShot==='write'||seventhShot==='brush';
  const x=361+69*destination-173*mark+51*kick*face;
  const write=seventhShot==='write'?heavenEase((t-seventhShotAt)/1.4):0;
  const y=seventhY-Math.sin(spin*Math.PI)*65-kick*28+(brush?-70+158*write:mark*129);
  if(kick>.01)for(let i=0;i<34;i++){
    const dx=face*((i*59+age*600)%470);
    rect(x-dx,y-90+i*67%147,face*-kick*(22+i%7*14),i%3+1,'#fff7dba6');
  }
  sevenCloud(x,y+9,.54,'#ffcd73','#fff7ca');
  drawStoryMonkey(x,y,mark>.6?-1:face,1.32,face*(spin*Math.PI*2+kick*.7),false,false,1);
  if(brush){
    sevenAt(x+20,y-22,1,1,.74);
    rect(-2,-47,5,61,'#74382c');rect(0,-46,2,55,'#eca34c');rect(-3,-48,7,7,'#ead077');
    poly([[-4,-48],[1,-65],[5,-49]],'#32202c');ctx.restore();
  }
  if(mode==='play'){
    const ready=age>=1.05;
    sevenAt(x+face*(78+7*Math.sin(t*5)),y-26,1,face);
    poly([[-18,-10],[1,-10],[1,-21],[27,0],[1,21],[1,10],[-18,10]],'#315564');
    poly([[-15,-6],[5,-6],[5,-13],[21,0],[5,13],[5,6],[-15,6]],ready?'#ffdc75':'#bed2cf');
    ctx.restore();
    for(let i=0;i<6;i++)rect(x-34+i*12,y+33,9,4,(returning?offset:seventhX)>=Math.min(PALM_DISTANCE,(i+1)*570)?'#ffca52':'#466681');
  }
  drawCloudBank(seventhX,531,true);
}
function sevenPine(x,y,s){
  tree(x,y,s*.5,false,false);
}
function drawValleyBackdrop(dusk,c){
  drawLayeredSky(dusk?['#656481','#fa9865','#ffc885']:['#469dac','#c6e4cd','#ffdfa1'],c);
  for(let tier=0;tier<3;tier++){
    for(let i=-1;i<8;i++){
      const x=i*175+tier*59-c*(.1+tier*.1),y=182+tier*63+Math.sin(i*7.8+tier)*61;
      poly([[x-118,495],[x-49,y+48],[x-31,y+41],[x-11,y],[x+14,y-3],[x+25,y+49],[x+46,y+73],[x+126,495]],['#7caeaa','#538d81','#315f54'][tier]);
      poly([[x-11,y],[x+12,y],[x-4,y+30],[x-18,y+92],[x-34,y+100],[x-49,y+163],[x-43,y+49]],'#c9df925a');
    }
    if(tier<2)for(let j=0;j<8;j++)sevenCloud(139*j,282+tier*77+18*Math.sin(j*2+t),1.02,'#cce1bc47','#f8f1be53');
  }
}
function drawMountainValley(dusk=false){
  drawValleyBackdrop(dusk,0);
  rect(0,453,W,87,lightGradient(0,453,0,540,[[0,'#759646'],[1,'#173d36']]));
  for(let i=0;i<23;i++)sevenPine(i*44,468,.59+i*7%11*.086);
  for(let i=0;i<84;i++)rect(i*79%953,476+i*43%64,9+i%5,2,i%2?'#96ac566e':'#25452d');
}
function sevenPeaks(shift){
  sevenAt(480,469+shift);
  // Five connected fingers of rock. The broken strata share a single skirt.
  poly([[-400,0],[-225,-126],[0,-171],[251,-118],[417,0]],'#23473e');
  for(const i of [-2,2,-1,1,0]){
    const h=[201,282,364,308,226][i+2],x=i*137;
    sevenAt(x,0,1,i%2?1:-1);
    poly([[-148,0],[-76,-h*.39],[-54,-h+54],[-26,-h+12],[12,-h],[43,-h+21],[51,-h+73],[72,-h+99],[83,-86],[155,0]],'#23463c');
    poly([[-144,0],[-74,-h*.39],[-52,-h+54],[-24,-h+12],[13,-h],[21,-h+25],[7,-h+95],[-17,-h+106],[-33,-66],[-56,-48],[-69,-5]],'#597859');
    poly([[-47,-h+59],[-30,-h+25],[10,-h+6],[-2,-h+37],[-23,-h+66],[-40,-h+129]],'#a4ac6d');
    poly([[8,-h+104],[36,-h+38],[38,-h+96],[61,-h+120],[63,-72],[33,-15]],'#386459');
    for(let k=0;k<11;k++){
      const xx=(k*23)%78-40, yy=-h+54+k*13;
      poly([[xx,yy],[xx+6,yy-7],[xx-9,yy+57]],k%2?'#244a3fa8':'#bed68068');
    }
    for(let k=0;k<18;k++){
      const xx=(k*37)%99-50, yy=-h+Math.abs(xx)*.64+(k%4===0?76:k%4===1?112:0);
      sevenAt(xx,yy,.42,k%2?1:-1);
      const type=k%5;
      artLayer('needles'+type,()=>leafCrown(type,false),124,68,62,43);
      ctx.restore();
    }
    sevenPine(31,-h+16,.5);
    ctx.restore();
  }
  for(let i=0;i<23;i++){
    const x=i*33-370,h=34+(i*43)%60;
    poly([[x-36,0],[x-18,-h+13],[x+5,-h],[x+35,-h+27],[x+53,2]],'#234039');
    poly([[x-35,-2],[x-18,-h+13],[x+5,-h],[x+31,-h+27],[x-4,-h+18]],'#608049');
  }
  ctx.restore();
}
function sevenMountain(){
  const fall=seventhPhase==='fall',seal=seventhPhase==='seal';
  const age=fall?t-seventhAt:7;
  if(age<1.25){
    drawHeavenSkyline();drawPalaceTower(480,462,1.84,1);
    const u=heavenEase(age/1.25);
    sevenBuddha(738,376,1.06,true);
    drawStoryMonkey(469-u*157,325-121*Math.sin(u*Math.PI)+110*u,-1,1.4,-u*5);
    sevenAt(585-u*273,282+45*u,1,1,-u*3.1);
    sevenPalm(0,0,.84);ctx.restore();
    rect(0,0,W,H,'rgba(255,242,184,'+heavenEase((age-1)/.25)+')');
    return;
  }
  drawMountainValley(seventhShot==='alone'||seventhPhase==='complete');
  const u=heavenEase((age-1.25)/2),landed=age>=3.25;
  if(!landed)drawStoryMonkey(323+157*u,95+365*u,1,1.36-.44*u,-.85+u*.5);
  const lift=-495*(1-u);
  if(u<.6){
    ctx.save();ctx.globalAlpha=1-heavenEase((u-.28)/.32);
    sevenAt(480,lift+190,1,1,Math.PI);sevenPalm(0,0,1.18);ctx.restore();
  }
  ctx.save();ctx.globalAlpha=heavenEase((u-.2)/.38);sevenPeaks(lift);ctx.restore();
  for(const side of [-1,1]){
    sevenPine(480+side*390,512,1.96);sevenPine(480+side*319,496,1.12);
  }
  if(landed){
    const rise=heavenEase((age-3.58)/1.07);
    // A narrow break in the talus leaves only the brow, muzzle and fingertips
    // above ground. Keep the torso behind the foreground rubble at every pose.
    sevenOval(480,463,31,9,'#112523');
    ctx.save();ctx.beginPath();ctx.rect(465,437,30,32);ctx.clip();
    monkey(479,472-22*rise,1,false,.89,false,false);
    ctx.restore();
    for(const side of [-1,1]){
      sevenAt(480,468,1,side);
      poly([[11,-2],[15,-12],[20,-15],[35,-6],[43,3],[14,5]],'#243f36');
      poly([[14,-6],[21,-14],[32,-6],[23,-8]],'#78904e');
      ctx.restore();
    }
    poly([[440,475],[460,465],[473,469],[483,466],[496,468],[511,464],[524,477]],'#3b5c3c');
    poly([[452,473],[460,465],[474,469],[493,467],[502,470],[477,472]],'#788743');
    if(rise>.55){
      const reach=seventhShot==='alone'?3*Math.sin(t*2.6):0;
      const xx=494+reach;
      sevenOval(xx,468,4,2.5,'#a06a3e');
      for(let j=0;j<3;j++)rect(xx-3+j*2.4,467,1.7,3,'#ebbd77');
    }
    for(let i=0;i<66;i++){
      const dust=age-3.25;
      if(dust>.95)break;
      const px=480+Math.cos(i*2.4)*(84+i*6)*dust;
      const py=475-Math.sin(i*2.4)**2*95*Math.sin(dust*3);
      sevenOval(px,py,15*(1-dust),9*(1-dust),'#efd09986');
    }
  }
  if(!fall){
    const p=seal?heavenEase((t-seventhAt)/1.68):1;
    if(seal){
      const ax=850-290*p,ay=60+136*p;
      sevenCloud(ax,ay,.69,'#f9d485','#fff3c2');drawCourtPortrait(ax,ay,.97,-1,'ananda',.22);
    }
    const y=31+129*p;
    glow(480,y+47,82,'#fff399c9');
    rect(459,y-12,42,118,'#555641');rect(464,y-8,32,110,'#ae7234');rect(466,y-6,28,106,'#fff4b7');
    ctx.save();ctx.fillStyle='#954621';ctx.font='bold 15px serif';ctx.textAlign='center';
    [...'唵嘛呢叭咪吽'].forEach((ch,i)=>ctx.fillText(ch,480,y+12+i*16));ctx.restore();
    if(seventhShot==='watch'){
      drawCourtPortrait(322,488,1.21,1,'earth');
      for(let i=0;i<5;i++){
        sevenAt(i<2?167+i*63:538+i*58,472-i%2*11,1.36,i<2?1:-1);
        drawHeavenOfficer(0,0,['wood','ice','flame','thunder','retinue'][i],1,false);ctx.restore();
      }
    }
    const leaf=((t-seventhShotAt)*.26)%1;
    sevenAt(501+48*Math.sin(leaf*6),280+184*leaf,1,1,leaf*9);
    poly([[-9,0],[-4,-4],[8,-1],[2,4]],'#ffd360');ctx.restore();
  }
  if(fall&&age>1.7&&age<4.9)drawBodhiLabel('西天门外 · 金木水火土，五指化作五行山',480,55);
  if(age<1.65)rect(0,0,W,H,'rgba(255,242,184,'+(1-heavenEase((age-1.25)/.4))+')');
}
function sevenFireMountain(){
  const age=t-seventhAt,heat=heavenEase((age-1.65)/1.25);
  drawMountainValley();
  poly([[82,476],[230,375],[344,336],[472,197],[514,201],[618,318],[735,362],[922,476]],'#43674a');
  poly([[82,476],[344,336],[472,197],[530,316],[358,399],[342,476]],'#76944e');
  ctx.save();ctx.globalAlpha=heat;
  rect(0,0,W,H,'#c5432e72');
  poly([[82,476],[230,375],[344,336],[472,197],[514,201],[618,318],[735,362],[922,476]],'#713637');
  glow(465,370,428,'#fc652cbd');
  for(let i=0;i<57;i++){
    const x=156+i*97%695,y=251+Math.abs(x-497)*.49+(i*59)%96;
    drawNezhaFlameTongue(x,Math.min(472,y),28+i*23%61,(46+i*71%147)*heat,i);
  }
  sevenMotes(106,40,768,410,118,'#ffc364',.36);
  ctx.restore();
  for(let i=0;i<7;i++){
    const u=Math.min(1,Math.max(0,(age-i*.08)/1.65));
    const x=410+i*31,y=-50+u*u*(320+Math.abs(x-496)*.4);
    if(u>=1)continue;
    glow(x,y,34,'#ff632c');
    sevenAt(x,y,1,1,u*8+i);rect(-14,-7,28,14,'#ff8738');rect(-12,-5,23,6,'#ffe99d');ctx.restore();
  }
  drawBodhiLabel('第六十回 · 炉砖余火落下凡间，化成火焰山',480,94);
}
function drawChapterSeven(){
  if(seventhPhase==='embers')sevenFireMountain();
  else if(seventhShot==='execution')sevenExecution();
  else if(['report','order'].includes(seventhShot))drawHeavenAudience(seventhShot);
  else if(seventhPhase==='execution'||seventhRooms.includes(seventhPhase))drawFurnaceChamber(seventhPhase,seventhShot);
  else if(seventhShot==='thunderArmy')drawThunderArrival();
  else if(seventhPhase==='battle')drawSeventhBattle();
  else if(['journey','temple'].includes(seventhShot))sevenTemple();
  else if(['intro','reveal'].includes(seventhPhase))sevenAudienceOutside();
  else if(seventhPhase==='feast')sevenFeast();
  else if(['fall','seal','epilogue','complete'].includes(seventhPhase))sevenMountain();
  else sevenFlight();
  if(seventhShot){
    const fade=1-heavenEase((t-seventhShotAt)/.25);
    if(fade>0)rect(0,0,W,H,'rgba(25,31,53,'+fade*.33+')');
  }
}
