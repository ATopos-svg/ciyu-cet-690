'use strict';
const $=id=>document.getElementById(id), words=window.WORDS, byWord=new Map(words.map(w=>[w.word,w])), byId=new Map(words.map(w=>[w.id,w]));
const KEY='ciyu-review-v1',DAY=86400000,AGAIN_DELAY=10*60*1000,intervals=[3,7,14,30,60];
const fresh=()=>({version:1,records:{},daily:{},studyMs:{},settings:{autoSpeak:true,rate:1,goal:20},session:null,sessions:{}});
let state=fresh(),storageOK=true;
try{const saved=JSON.parse(localStorage.getItem(KEY)||'null');if(saved&&saved.version===1&&saved.records&&saved.daily)state={...fresh(),...saved,settings:{...fresh().settings,...saved.settings}}}catch(e){storageOK=false}
let mode='all',part='all',shuffled=false,queue=[],position=0,revealed=false,sessionCount=0,sessionDone={},libraryFilter='all',libraryLimit=60,currentView='review',toastTimer,playingAudio=null,speechToken=0,clipURL=null,installPrompt=null,lookupReturn=null;
const dayKey=(date=new Date())=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const groupBooks=['g1','g2','g3','g4'];
const isGroup=b=>groupBooks.includes(b);
const groupOf=w=>w.group?'g'+w.group:null;
const lifetime=w=>state.records[w.id]||{};
state.rounds ||= {};
function roundFor(b){
  return state.rounds[b] ||= {number:1,records:{},misses:{},updated:0};
}
function recordFor(w,b){
  const global=lifetime(w);
  return isGroup(b)&&groupOf(w)===b ? {...roundFor(b).records[w.id],star:global.star} : global;
}
const rec=w=>recordFor(w,part);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function toast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),4000)}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));storageOK=true}catch(e){storageOK=false;$('offline-indicator').textContent='无法保存进度，请导出备份';toast('浏览器无法保存进度，请在“概览”中导出备份。')}}
const sessionKey=(s={mode,part,shuffled})=>`${s.mode}:${s.part}:${s.shuffled?'random':'ordered'}`;
function snapshot(){return{mode,part,shuffled,queue:queue.map(w=>w.id),position,count:sessionCount,completed:{...sessionDone}}}
function persistSession(){if(lookupReturn)return;state.session=snapshot();state.sessions[sessionKey()]=state.session;save()}
function current(){return queue[position]}
function waitingAgain(w){const r=rec(w);return r.lastGrade==='again'&&r.due>Date.now()}
const books=[['1','六级核心'],['2','最新已背'],['3','第三轮'],...groupBooks.map((b,i)=>[b,'全词库 · 第'+(i+1)+'份'])];
const inBook=(w,b=part)=>b==='all'||String(w.part)===b||(b==='3'&&!!w.round3)||groupOf(w)===b;
function matches(w){const r=rec(w);return inBook(w)&&(mode==='all'?!waitingAgain(w):(mode==='due'&&r.due&&r.due<=Date.now())||(mode==='difficult'&&r.weak)||(mode==='starred'&&r.star))}
function validSession(s){return s&&Array.isArray(s.queue)&&['all','due','difficult','starred'].includes(s.mode)&&['all',...books.map(([key])=>key)].includes(String(s.part))}
function loadSession(s){mode=s.mode;part=String(s.part);shuffled=!!s.shuffled;queue=[...new Set(s.queue)].map(id=>byId.get(id)).filter(Boolean);position=Math.max(0,Math.min(Number(s.position)||0,queue.length));if(position===queue.length&&queue.length)position=0;sessionCount=Number(s.count)||0;sessionDone={...s.completed};}
function removeFromSession(s,id){const old=s.queue,index=old.indexOf(id);if(index<0)return;s.queue=old.filter(x=>x!==id);s.position=Math.max(0,Math.min((Number(s.position)||0)-(index<(Number(s.position)||0)?1:0),s.queue.length));if(s.position===s.queue.length&&s.queue.length)s.position=0;}
function refreshQueue(){if(lookupReturn)return false;const before=current()?.id;let changed=false;
  for(let i=queue.length-1;i>=0;i--){const w=queue[i],r=rec(w);if((mode==='all'&&waitingAgain(w))||(mode==='due'&&(!r.due||r.due>Date.now()))||(mode==='difficult'&&!r.weak)||(mode==='starred'&&!r.star)){queue.splice(i,1);if(i<position)position--;changed=true;}}
  const ids=new Set(queue.map(w=>w.id));const extras=words.filter(w=>!ids.has(w.id)&&matches(w)&&(mode!=='all'||(rec(w).lastGrade==='again'&&rec(w).due<=Date.now())||((isGroup(part)||part==='all'&&w.part>=3)&&!rec(w).reviews))&&(mode!=='difficult'||sessionDone[w.id]!==rec(w).last||rec(w).due<=Date.now())&&(mode!=='starred'||!sessionDone[w.id]));
  if(extras.length){queue.push(...extras);changed=true;}position=Math.min(position,queue.length);if(changed)persistSession();return before!==current()?.id;
}
function startSession({restart=false}={}){const s=state.sessions[sessionKey()];if(!restart&&validSession(s)){loadSession(s);refreshQueue();}else{queue=(isGroup(part)?bookTotals[part]:words).filter(matches);if(part==='3')queue.sort((a,b)=>a.round3-b.round3);if(isGroup(part)&&mode==='all')queue=queue.filter(w=>!rec(w).reviews||(rec(w).lastGrade==='again'&&rec(w).due<=Date.now()));else if(!restart&&mode==='all'&&part!=='3')queue=queue.filter(w=>!rec(w).reviews||(rec(w).due&&rec(w).due<=Date.now()));if(shuffled)for(let i=queue.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[queue[i],queue[j]]=[queue[j],queue[i]]}position=0;sessionCount=0;sessionDone={};}persistSession();renderCard();updateStats();}
function changeSession(next){if(lookupReturn){loadSession(lookupReturn);lookupReturn=null;}persistSession();mode=next.mode??mode;part=next.part??part;shuffled=next.shuffled??shuffled;startSession();}
function returnToReview(){if(!lookupReturn)return;const s=lookupReturn;lookupReturn=null;loadSession(state.sessions[sessionKey(s)]||s);refreshQueue();persistSession();renderCard();updateStats();}
function restoreSession(){const legacy=!state.sessions||typeof state.sessions!=='object'||Array.isArray(state.sessions);if(legacy)state.sessions={};const s=state.session;if(validSession(s)){
  // Older versions kept one queue and inserted failed words before they were due.
  if(!Object.keys(state.sessions).length){const cleaned={...s,queue:[...new Set(s.queue)]};if(cleaned.mode==='all'){const pointer=cleaned.queue[Number(s.position)||0];cleaned.queue=cleaned.queue.filter(id=>{const w=byId.get(id);return w&&(!rec(w).reviews||(rec(w).due&&rec(w).due<=Date.now()));});const index=cleaned.queue.indexOf(pointer);cleaned.position=index>=0?index:0;}state.sessions[sessionKey(cleaned)]=cleaned;}
  loadSession(state.sessions[sessionKey(s)]||s);refreshQueue();persistSession();renderCard();updateStats();
}else startSession();}
function refreshSchedule(){updateStats();if(!lookupReturn&&(mode==='due'||mode==='all'||mode==='difficult'||mode==='starred')){const changed=refreshQueue();if(changed){renderCard();if(currentView==='review'&&current())toast('复习列表已更新，继续下一个单词。');}else if(!current())renderEmptyMessage();}}
function renderEmptyMessage(){$('empty-export-weak').hidden=true;if(isGroup(part)&&mode==='all'){
  const [seen,total]=bookStats(part);
  const missCount=Object.keys(roundFor(part).misses).length;
  $('empty-export-weak').hidden=seen!==total||!missCount;
  $('empty-copy').textContent=seen===total?(missCount?`本份所有词均已自评。本轮有 ${missCount} 个不熟词，可以导出后再开新一轮。`:'本份所有词均已自评，本轮没有不熟词。'):'尚有单词等待到期复习。';
  $('empty-all').textContent='重新开启本份';return;}const future=words.filter(w=>inBook(w)&&rec(w).due>Date.now()).map(w=>rec(w).due);const nextDue=future.length?Math.min(...future):0;if(mode==='due'&&nextDue){const seconds=Math.ceil((nextDue-Date.now())/1000);$('empty-copy').textContent=`当前没有到期单词。距离下一次复习还有 ${Math.floor(seconds/60)} 分 ${seconds%60} 秒，到期后会自动显示。`;}else if(mode==='starred')$('empty-copy').textContent=words.some(w=>inBook(w)&&rec(w).star)?'本轮难记词已复习完，星标仍然保留。':'点卡片右上角的星标，把难记的单词留在这里。';else $('empty-copy').textContent=queue.length?'本轮已完成。可以继续之前未完成的复习，或重新开始。':mode==='due'?'当前没有到期单词。完成自评后，系统会安排下次复习。':mode==='difficult'?'当前没有待巩固的词。可以返回全部词汇，接着之前的位置复习。':'本轮已完成。还没想起来的词会在满 10 分钟后重新出现。';$('empty-all').textContent=mode==='starred'?(words.some(w=>inBook(w)&&rec(w).star)?'再练一轮难记词':'返回全部词汇'):mode==='all'?'重新开始一轮':'继续未完成复习';}
function stopAudio(){speechToken++;if(playingAudio){playingAudio.pause();playingAudio=null}if(clipURL){URL.revokeObjectURL(clipURL);clipURL=null}if('speechSynthesis'in window)window.speechSynthesis.cancel();$('pronounce').classList.remove('playing');$('speak-example').classList.remove('playing')}
function fallbackSpeech(word,token){if(token!==speechToken)return;if(!('speechSynthesis'in window)){toast('当前浏览器无法播放发音，请用 Safari 或 Chrome 打开。');return}const utter=new SpeechSynthesisUtterance(word);utter.lang='en-US';utter.rate=Number(state.settings.rate);const voices=window.speechSynthesis.getVoices();utter.voice=voices.find(v=>v.lang==='en-US')||voices.find(v=>/^en[-_]/.test(v.lang))||null;if(!utter.voice&&!navigator.onLine)toast('设备尚未安装英文语音，联网下载后可听词册外的派生词。');utter.onend=()=>{if(token===speechToken)$('pronounce').classList.remove('playing')};utter.onerror=()=>{if(token===speechToken){$('pronounce').classList.remove('playing');toast('朗读未能开始，请再点击一次喇叭，或用 Safari / Chrome 打开。')}};window.speechSynthesis.speak(utter)}
function playClip(asset,text,button,token){
  let failed=false;const clear=()=>button.classList.remove('playing');
  const failure=()=>{if(failed||token!==speechToken)return;failed=true;clear();fallbackSpeech(text,token);};
  function play(url,owned=false){if(token!==speechToken){if(owned)URL.revokeObjectURL(url);return}if(owned)clipURL=url;playingAudio=new Audio(url);playingAudio.playbackRate=Number(state.settings.rate);playingAudio.onended=clear;playingAudio.onerror=failure;playingAudio.play().catch(failure);}
  if(!asset){failure();return}
  button.classList.add('playing');
  if(window.ciyuMedia?.has(asset))window.ciyuMedia.clip(asset).then(url=>play(url,true),failure);
  else play(new URL(asset,document.baseURI).href);
}
function speak(word){stopAudio();const token=speechToken;const familyAsset='audio/'+word+'.mp3';playClip(byWord.get(word)?.audio||(window.ciyuMedia?.has(familyAsset)||window.APK_AUDIO_WORDS?.includes(word)?familyAsset:null),word,$('pronounce'),token)}
function renderCard(){window.studyTime?.sync();stopAudio();revealed=false;const w=current();const empty=!w;$('flashcard').hidden=empty;$('grade-actions').hidden=true;$('empty-state').hidden=!empty;$('previous').disabled=position<=0;$('next').disabled=position>=queue.length-1;$('session-count').textContent=`本轮已复习 ${sessionCount} 个`;$('return-review').hidden=!lookupReturn;
  document.querySelectorAll('#mode-buttons button').forEach(b=>b.classList.toggle('selected',b.dataset.mode===mode));document.querySelectorAll('.book-select button').forEach(b=>b.classList.toggle('active',b.dataset.part===part));$('shuffle').classList.toggle('shuffled',shuffled);$('shuffle').querySelector('span').textContent=shuffled?'随机':'顺序';
  if(empty){renderEmptyMessage();return}
  $('flashcard').classList.remove('revealed');$('flashcard').setAttribute('aria-expanded','false');$('flashcard').setAttribute('aria-label',`${w.word}，点击揭晓释义`);$('word').textContent=w.word;$('source-badge').textContent=isGroup(part)?'全词库 / 第 '+w.group+' 份':w.part===4?'最新截图':part==='3'||w.part===3?'03 / 第三轮':w.part===1?'01 / 六级核心':'02 / 最新已背';$('word-position').textContent=`${String(position+1).padStart(3,'0')} / ${queue.length}`;$('pronunciation-label').textContent='想一想，它的中文释义是什么？';$('hidden-prompt').hidden=false;$('answer').hidden=true;$('card-status').textContent='主动回想，让记忆更牢固';renderStar(w)
}
function reveal(){const w=current();if(!w||revealed)return;revealed=true;$('flashcard').classList.add('revealed');$('flashcard').setAttribute('aria-expanded','true');$('flashcard').setAttribute('aria-label',`${w.word} 的释义已揭晓`);$('hidden-prompt').hidden=true;$('answer').hidden=false;$('grade-actions').hidden=false;$('meaning').textContent=w.meaning;$('root-tag').textContent=w.root;$('root-note').textContent=w.rootNote;renderUsage('phrase');$('phrase').textContent=w.phrase||'暂无已核对的搭配';$('phrase-zh').textContent=w.phraseZh||'';renderExample(w);$('pronunciation-label').textContent=w.phonetic?`美式发音 / ${w.phonetic} /`:'美式发音 · 点击喇叭可以重听';$('family').innerHTML=w.family.slice(0,3).map(f=>{const gloss=w.familyZh?.[f]||byWord.get(f)?.meaning;return`<button class="family-chip" data-word="${esc(f)}" aria-label="朗读 ${esc(f)}">${esc(f)}${gloss?`<small>${esc(gloss)}</small>`:''}</button>`}).join('')||'<p>暂无常见派生词。</p>';$('correction').hidden=w.word===w.originalWord;$('correction').textContent=`原 PDF 拼作 ${w.originalWord}，根据释义纠正为 ${w.word}。`;$('source-detail').textContent=w.part===4?`新一轮截图 · 第 ${w.page} 张 · 本批第 ${w.number} 词`:w.part===3?`第三轮复习截图 · 第 ${w.page} 张 · 第 ${w.number} 词`:`${w.part===1?'六级词汇340_黑白打印版.pdf':'最新已背350词_黑白搭配速记表.pdf'} · 第 ${w.page} 页 · 词条 ${w.number}`;$('original-meaning').textContent=w.part>=3?'释义与音标：ECDICT':`原文件释义：${w.originalMeaning}`;$('source-details')?.removeAttribute('open');document.querySelector('.source-details').open=false;const r=rec(w),level=Math.max(0,Math.min(4,Number(r.level)||0));$('good-interval').textContent=`${r.due>Date.now()&&!r.weak?'按原计划':intervals[Math.min(level+(r.due&&r.due<=Date.now()?1:0),4)]+' 天后'}再见`;$('card-status').textContent='诚实自评，安排下一次重逢';if(state.settings.autoSpeak)speak(w.word)}
function grade(value){if(!revealed||!current())return;const w=current(),old=rec(w),now=Date.now(),r={...old,reviews:(old.reviews||0)+1,last:now};if(value==='again'){r.level=0;r.weak=true;r.due=now+AGAIN_DELAY;r.lastGrade='again'}else if(value==='hard'){r.level=0;r.weak=true;r.due=now+DAY;r.lastGrade='hard'}else{const early=old.due>now&&!old.weak;const level=old.due&&old.due<=now?Math.min((old.level||0)+1,4):(old.level||0);r.level=Math.max(0,Math.min(4,level));r.weak=false;r.due=early?old.due:now+intervals[r.level]*DAY;r.lastGrade='good'}if(isGroup(part)&&groupOf(w)===part){
    const round=roundFor(part);
    round.records[w.id]=r;round.updated=now;
    if(value!=='good')round.misses[w.id]=value;
    state.records[w.id]={...lifetime(w),...r,scheduleBook:part,reviews:(lifetime(w).reviews||0)+1};
  }else state.records[w.id]={...r,scheduleBook:part};
  const day=dayKey();state.daily[day]=[...new Set([...(state.daily[day]||[]),w.id])];sessionCount++;sessionDone[w.id]=now;queue.splice(position,1);if(position>=queue.length)position=0;
  for(const s of Object.values(state.sessions)){
    if((isGroup(s.part)||isGroup(part))&&s.part!==part)continue;
    removeFromSession(s,w.id);s.completed={...s.completed,[w.id]:now};}
  if(lookupReturn){if(inBook(w,lookupReturn.part))removeFromSession(lookupReturn,w.id);save();returnToReview();}else{persistSession();renderCard();updateStats();}if(value==='again')toast('已安排在 10 分钟后复习；也可在“待巩固”中主动提前练习。');else if(!current())toast('本轮完成，给努力回想的自己一个肯定。');}
function updateStats(){updateBookStats();const records=Object.values(state.records);const mastered=records.filter(r=>r.lastGrade==='good'&&!r.weak).length,weak=records.filter(r=>r.weak).length,due=records.filter(r=>r.due&&r.due<=Date.now()).length,today=(state.daily[dayKey()]||[]).length;$('mastered-count').textContent=mastered;$('weak-count').textContent=weak;$('difficult-count').textContent=words.filter(w=>inBook(w)&&rec(w).weak).length;$('due-count').textContent=words.filter(w=>inBook(w)&&rec(w).due&&rec(w).due<=Date.now()).length;$('starred-count').textContent=words.filter(w=>inBook(w)&&rec(w).star).length;$('daily-count').textContent=today;$('mastery-bar').style.width=`${mastered/words.length*100}%`;$('daily-ring-progress').style.strokeDashoffset=232.48*(1-Math.min(today/Number(state.settings.goal),1));if(currentView==='progress')renderProgress()}
function switchView(view){window.studyTime?.flush();if(view==='review'&&lookupReturn)returnToReview();currentView=view;window.studyTime?.sync();['review','library','progress'].forEach(v=>$(v+'-view').hidden=v!==view);document.querySelectorAll('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===view));if(view==='library')renderLibrary();if(view==='progress')renderProgress();window.scrollTo({top:0,behavior:'instant'});stopAudio();if(view==='review')refreshSchedule();}
function renderLibrary(){const rec=w=>recordFor(w,libraryFilter);const query=$('search').value.trim().toLowerCase();const list=words.filter(w=>(libraryFilter==='all'||inBook(w,libraryFilter)||(libraryFilter==='starred'&&rec(w).star)||(libraryFilter==='weak'&&rec(w).weak))&&(!query||[w.word,w.meaning,w.root,w.rootNote].some(x=>x.toLowerCase().includes(query))));$('result-count').textContent=`${list.length} 词`;$('word-list').innerHTML=list.slice(0,libraryLimit).map(w=>`<button class="word-row" data-id="${w.id}"><div><strong>${esc(w.word)}</strong><p>${esc(w.meaning)}</p><small>PART 0${w.part} · ${rec(w).weak?'待巩固':rec(w).lastGrade==='good'?'已记住':'尚未自评'}${rec(w).star?' · ★ 难记词':''}</small></div><span>↗</span></button>`).join('')+(list.length>libraryLimit?'<button id="load-more" class="load-more">再显示 60 个单词</button>':'');if(!list.length)$('word-list').innerHTML='<p class="intro-copy">没有找到匹配的词，换个关键词试试。</p>'}
function renderProgress(){renderBookProgress();const rs=Object.values(state.records);const reviewed=rs.filter(r=>r.reviews>0).length;const mastered=rs.filter(r=>r.lastGrade==='good'&&!r.weak).length;const minutes=ms=>Math.floor(ms/60000);
  const stats=[[(state.daily[dayKey()]||[]).length,'今日学习与复习','词'],[reviewed,'累计学习','词'],[minutes(state.studyMs[dayKey()]||0),'今日时长','分钟'],[minutes(Object.values(state.studyMs).reduce((n,v)=>n+v,0)),'累计时长','分钟']];
  renderOverview(reviewed);$('progress-stats').innerHTML=stats.map(([v,label,unit])=>`<div class="progress-stat"><span>${label}</span><strong>${v}<small>${unit}</small></strong></div>`).join('');const days=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return{d,key:dayKey(d),n:(state.daily[dayKey(d)]||[]).length}});const max=Math.max(Number(state.settings.goal),...days.map(d=>d.n));$('week-chart').innerHTML=days.map((d,i)=>`<div class="chart-day ${i===6?'today':''}"><span>${d.n}</span><i style="height:${Math.max(3,d.n/max*100)}px"></i><span>${i===6?'今天':(d.d.getMonth()+1)+'/'+d.d.getDate()}</span></div>`).join('');renderStudyHistory();}
$('flashcard').addEventListener('click',e=>{if(e.target.closest('button,details'))return;reveal()});$('flashcard').addEventListener('keydown',e=>{if(e.target!==$('flashcard'))return;if(e.key===' '||e.key==='Enter'){e.preventDefault();reveal()}});$('reveal').onclick=reveal;$('pronounce').onclick=()=>current()&&speak(current().word);$('family').onclick=e=>{const b=e.target.closest('[data-word]');if(b)speak(b.dataset.word)};
function renderStar(w){const marked=!!rec(w).star;$('star').setAttribute('aria-pressed',String(marked));$('star').setAttribute('aria-label',marked?'取消难记标记':'标记为难记词');$('star-text').textContent=marked?'已标难记':'标记难记';}
$('star').onclick=()=>{const w=current();if(!w)return;state.records[w.id]={...lifetime(w),star:!rec(w).star,updated:Date.now()};if(rec(w).star)delete sessionDone[w.id];save();renderStar(w);updateStats();toast(rec(w).star?'已加入难记词':'已取消难记标记')};
function renderUsage(tab){$('phrase-block').hidden=tab!=='phrase';$('roots-panel').hidden=tab!=='roots';document.querySelectorAll('[data-usage]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.usage===tab)));}
document.querySelector('.usage-tabs').onclick=e=>{const b=e.target.closest('[data-usage]');if(b)renderUsage(b.dataset.usage);};
function renderExample(w){$('example-block').hidden=!w.example;$('example-en').replaceChildren();if(w.example){const start=w.example.toLowerCase().indexOf((w.exampleForm||w.word).toLowerCase());if(start>=0){const target=document.createElement('strong'),end=start+(w.exampleForm||w.word).length;target.textContent=w.example.slice(start,end);$('example-en').append(w.example.slice(0,start),target,w.example.slice(end));}else $('example-en').textContent=w.example;}$('example-zh').textContent=w.exampleZh||'';const credit=$('example-credit');credit.hidden=!w.exampleCredit; $('recording-credit').textContent=w.recording?'真人美音 · Charles Kelly（CK） · CC BY-NC-ND 3.0':'美式合成朗读 · Kokoro';if(w.exampleCredit){credit.href='https://tatoeba.org/en/sentences/show/'+w.exampleCredit;credit.textContent=w.exampleAttribution?.replace('CC-BY 2.0 (France) Attribution: ','')||'Tatoeba · CC BY 2.0 FR';credit.title='CC BY 2.0 France';}}
$('speak-example').onclick=()=>{const w=current();if(!w?.example)return;stopAudio();playClip(w.exampleAudio,w.example,$('speak-example'),speechToken);};

$('grade-actions').onclick=e=>{const b=e.target.closest('[data-grade]');if(b)grade(b.dataset.grade)};
$('mode-buttons').onclick=e=>{const b=e.target.closest('[data-mode]');if(b)changeSession({mode:b.dataset.mode})};document.querySelector('.book-select').onclick=e=>{const b=e.target.closest('[data-part]');if(b)changeSession({part:b.dataset.part})};$('shuffle').onclick=()=>{changeSession({shuffled:!shuffled});toast(shuffled?'已切换为随机复习':'已切换为原词册顺序')};
$('previous').onclick=()=>{if(position>0){position--;persistSession();renderCard()}};$('next').onclick=()=>{if(position<queue.length-1){position++;persistSession();renderCard()}};$('empty-all').onclick=()=>{if(isGroup(part)&&mode==='all'){restartGroup();return}if(mode==='all'||(mode==='starred'&&words.some(w=>inBook(w)&&rec(w).star)))startSession({restart:true});else changeSession({mode:'all'})};$('return-review').onclick=returnToReview;
document.querySelector('.bottom-nav').onclick=e=>{const b=e.target.closest('[data-view]');if(b)switchView(b.dataset.view)};document.querySelector('.brand').onclick=e=>{e.preventDefault();switchView('review')};
$('search').oninput=()=>{libraryLimit=60;renderLibrary()};document.querySelector('.library-filters').onclick=e=>{const b=e.target.closest('[data-filter]');if(b){libraryFilter=b.dataset.filter;libraryLimit=60;document.querySelectorAll('.library-filters button').forEach(x=>x.classList.toggle('active',x===b));renderLibrary()}};$('word-list').onclick=e=>{if(e.target.closest('#load-more')){libraryLimit+=60;renderLibrary();return}const b=e.target.closest('[data-id]');if(b){switchView('review');persistSession();lookupReturn=snapshot();part=isGroup(libraryFilter)?libraryFilter:'all';queue=[byId.get(b.dataset.id)];position=0;sessionCount=0;sessionDone={};renderCard();reveal()}};
$('settings-button').onclick=()=>{$('auto-speak').checked=state.settings.autoSpeak;$('speech-rate').value=state.settings.rate;$('daily-goal').value=state.settings.goal;window.studyTime.flush();$('settings-dialog').showModal();window.studyTime.sync()};$('close-settings').onclick=()=>{$('settings-dialog').close();window.studyTime.sync()};$('settings-dialog').addEventListener('close',()=>window.studyTime.sync());$('settings-dialog').addEventListener('click',e=>{if(e.target===$('settings-dialog')){const r=$('settings-dialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('settings-dialog').close()}});
$('auto-speak').onchange=e=>{state.settings.autoSpeak=e.target.checked;save()};$('speech-rate').onchange=e=>{state.settings.rate=Number(e.target.value);save()};$('daily-goal').onchange=e=>{state.settings.goal=Number(e.target.value);save();updateStats()};
$('export-progress').onclick=()=>{window.studyTime.flush();const blob=new Blob([JSON.stringify({...state,session:null,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`词屿进度-${dayKey()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('备份已导出，可在另一台设备导入')};
function validRecord(r){return r&&typeof r==='object'&&(!r.reviews||(Number.isInteger(r.reviews)&&r.reviews>=0&&r.reviews<100000))&&(!r.level||(Number.isInteger(r.level)&&r.level>=0&&r.level<=4))&&(!r.due||(Number.isFinite(r.due)&&r.due>=0))&&(!r.last||(Number.isFinite(r.last)&&r.last>=0))&&(!r.updated||(Number.isFinite(r.updated)&&r.updated>=0))&&(!r.lastGrade||['again','hard','good'].includes(r.lastGrade))&&('star'in r?typeof r.star==='boolean':true)&&('weak'in r?typeof r.weak==='boolean':true)}
$('import-progress').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>5000000)throw Error();const imported=JSON.parse(await file.text());const incomingRounds=validateRounds(imported);if(imported.studyMs!==undefined&&!window.studyTime.valid(imported.studyMs))throw Error();if(imported.version!==1||!imported.records||!imported.daily||Array.isArray(imported.records)||Array.isArray(imported.daily))throw Error();for(const [id,r]of Object.entries(imported.records))if(!byId.has(id)||!validRecord(r))throw Error();for(const [d,ids]of Object.entries(imported.daily))if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Array.isArray(ids)||ids.some(id=>!byId.has(id)))throw Error();for(const [id,r]of Object.entries(imported.records)){const old=state.records[id]||{};if(Math.max(r.last||0,r.updated||0)>=Math.max(old.last||0,old.updated||0))state.records[id]=r}for(const [d,ids]of Object.entries(imported.daily))state.daily[d]=[...new Set([...(state.daily[d]||[]),...ids])];mergeRounds(incomingRounds,imported.sessions||{});window.studyTime.merge(imported.studyMs);if(isGroup(part))startSession();save();updateStats();toast('进度和学习时长已合并，继续复习吧')}catch(err){toast('无法导入：请选择词屿导出的有效进度 JSON 文件。')}finally{e.target.value=''}};
document.addEventListener('keydown',e=>{if(currentView!=='review'||$('settings-dialog').open||e.target.closest('button,input,select,summary'))return;if(e.key===' '){e.preventDefault();reveal()}if(revealed&&['1','2','3'].includes(e.key)){e.preventDefault();grade({1:'again',2:'hard',3:'good'}[e.key])}else if(e.key==='ArrowRight')$('next').click();else if(e.key==='ArrowLeft')$('previous').click()});
const audioAssets=[...new Set(words.flatMap(w=>[w.audio,w.exampleAudio,...(w.part===4?w.family.map(term=>'audio/'+term+'.mp3'):[])]).filter(Boolean))];
const downloadAssets=window.ciyuMedia?.downloads(audioAssets)||audioAssets.map(p=>new URL(p,document.baseURI).href);
let downloading=false;
$('download-audio').onclick=async()=>{if(downloading)return;if(!('caches'in window)||!('serviceWorker'in navigator)||!window.isSecureContext){toast('离线下载需要通过 HTTPS 链接打开网页。');return}downloading=true;$('download-audio').disabled=true;let completed=0,failed=0,index=0;try{await navigator.serviceWorker.ready;const cache=await caches.open('ciyu-audio-v1');const task=async()=>{while(index<downloadAssets.length){const url=downloadAssets[index++];try{if(!await cache.match(url)){const response=await fetch(url);if(!response.ok||!(url.endsWith('.bin')||response.headers.get('content-type')?.startsWith('audio/')))throw Error();await cache.put(url,response)}completed++}catch(e){failed++}$('download-status').textContent=`${completed+failed} / ${downloadAssets.length} 份音频文件 · 已下载 ${completed} 个${failed?' · 失败 '+failed+' 个':''}`}};await Promise.all(Array.from({length:4},task));if(!failed){$('download-status').textContent='单词与例句音频已全部保存，断网也可以复习。';localStorage.setItem('ciyu-audio-complete','yes');$('offline-indicator').innerHTML='<span class="tiny-dot"></span>词库与全部单词、例句音频已可离线使用';toast('离线发音下载完成')}else toast('部分发音下载失败，再点一次可继续补全。')}catch(e){toast('下载未完成，请检查网络并重试。')}finally{downloading=false;$('download-audio').disabled=false;$('download-audio').textContent=failed?'继续下载离线发音':'检查 / 补全离线发音'}};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install-app').hidden=false});$('install-app').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install-app').hidden=true}};
if('serviceWorker'in navigator&&window.isSecureContext){navigator.serviceWorker.register('sw.js').then(()=>{if(storageOK)$('offline-indicator').innerHTML='<span class="tiny-dot"></span>词库可离线使用 · 进度自动保存'}).catch(()=>{$('offline-indicator').textContent='进度自动保存 · 离线缓存未启用'});}window.addEventListener('offline',()=>toast('已离线，继续复习已缓存的词库与发音'));window.addEventListener('online',()=>toast('网络已恢复'));document.addEventListener('visibilitychange',()=>{if(document.hidden)stopAudio();else refreshSchedule()});window.addEventListener('pageshow',()=>refreshSchedule());setInterval(()=>{if(!document.hidden)refreshSchedule()},1000);


function renderStudyHistory(){
  const times=state.studyMs||{};window.studyTime.render();
  const days=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return{d,key:dayKey(d)}}),max=Math.max(60000,...days.map(d=>times[d.key]||0));
  $('time-week-chart').innerHTML=days.map((d,i)=>{const ms=times[d.key]||0;return `<div class="chart-day ${i===6?'today':''}" title="${esc(window.studyTime.format(ms))}"><span>${ms>=60000?(ms/60000).toFixed(1)+' 分':Math.floor(ms/1000)+' 秒'}</span><i style="height:${Math.max(3,ms/max*100)}px"></i><span>${i===6?'今天':(d.d.getMonth()+1)+'/'+d.d.getDate()}</span></div>`}).join('');
  const entries=Object.entries(times).filter(([,ms])=>ms>=1000).sort(([a],[b])=>b.localeCompare(a));
  $('study-total').textContent=window.studyTime.format(entries.reduce((n,[,ms])=>n+ms,0));
  $('time-history').innerHTML=entries.length?entries.map(([d,ms])=>`<div class="time-history-row"><span>${esc(d)}${d===dayKey()?' · 今天':''}</span><strong>${esc(window.studyTime.format(ms))}</strong></div>`).join(''):'<p>还没有时长记录，开始复习后会自动累计。</p>';
}

const bookTotals=Object.fromEntries(['all',...books.map(b=>b[0])].map(b=>{
  const members=words.filter(w=>inBook(w,b));
  // Keep the words already present in the 1.2.0 groups first when starting a new round.
  if(isGroup(b))members.sort((a,c)=>Number(c.part===4)-Number(a.part===4));
  return [b,members];
}));
function bookStats(b){const group=bookTotals[b],rec=w=>recordFor(w,b);return [group.filter(w=>rec(w).reviews>0).length,group.length,group.filter(w=>rec(w).lastGrade==='good'&&!rec(w).weak).length];}
function updateBookStats(){updateRoundControls();const [done,total]=bookStats(part);const label=books.find(b=>b[0]===part)?.[1]||'全部词册';$('selected-book-progress').textContent=`${label} · 已复习 ${done} / ${total}`;}
function renderBookProgress(){const target=$('book-progress');const html=books.map(([part,label])=>{const [done,total,known]=bookStats(part);return `<button class="book-progress-row" type="button" data-open-book="${part}"><span><strong>${label}</strong><small>已复习 ${done} / ${total} · 已记住 ${known}</small></span><progress max="${total||1}" value="${done}" aria-label="${label}已复习进度"></progress><span class="book-link">继续 ›</span></button>`;}).join('');if(html!==target._bookHtml){target.innerHTML=html;target._bookHtml=html;}}
$('book-progress').onclick=e=>{const b=e.target.closest('[data-open-book]');if(b){changeSession({mode:'all',part:b.dataset.openBook});switchView('review');}};

function updateRoundControls(){
  const enabled=isGroup(part)&&!lookupReturn;
  $('round-tools').hidden=!enabled;
  if(!enabled)return;
  const round=roundFor(part), [seen,total]=bookStats(part);
  $('round-summary').textContent=`第 ${round.number} 轮 · 已自评 ${seen}/${total} · 本轮不熟 ${Object.keys(round.misses).length} 词`;
  $('export-weak').disabled=!Object.keys(round.misses).length;
}
function exportWeak(){
  if(!isGroup(part))return;
  const round=roundFor(part),rows=bookTotals[part].filter(w=>round.misses[w.id]);
  if(!rows.length)return;
  const filename=`词屿-第${part.slice(1)}份-第${round.number}轮-不熟词.txt`;
  const content=['单词\t释义\t本轮最近一次不熟自评',...rows.map(w=>[w.word,w.meaning,round.misses[w.id]==='again'?'没想起来':'有点模糊'].join('\t'))].join('\r\n');
  if(window.CiyuNative?.exportWords){window.CiyuNative.exportWords(filename,content);return;}
  const url=URL.createObjectURL(new Blob(['\uFEFF',content],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function restartGroup(){
  if(!isGroup(part))return;
  const round=roundFor(part);
  if(!confirm(`从头开始第 ${part.slice(1)} 份的第 ${round.number+1} 轮？本份的自评、到期安排和本轮不熟清单都会清空。如需保留清单，请先导出。`))return;
  for(const w of bookTotals[part]){
    const r=state.records[w.id];
    if(r?.scheduleBook===part){
      for(const field of ['weak','due','level','lastGrade','scheduleBook'])delete r[field];
      r.updated=Date.now();
    }
  }
  state.rounds[part]={number:round.number+1,records:{},misses:{},updated:Date.now()};
  for(const [key,s] of Object.entries(state.sessions))if(s.part===part)delete state.sessions[key];
  mode='all';shuffled=false;lookupReturn=null;startSession({restart:true});
}
$('empty-export-weak').onclick=exportWeak;$('export-weak').onclick=exportWeak;$('restart-group').onclick=restartGroup;
function validateRounds(data){
  const rounds=data.rounds??{};
  if(!rounds||typeof rounds!=='object'||Array.isArray(rounds))throw Error();
  for(const [b,r] of Object.entries(rounds)){
    const member=id=>byId.has(id)&&groupOf(byId.get(id))===b;
    if(!isGroup(b)||!r||!Number.isSafeInteger(r.number)||r.number<1||!Number.isFinite(r.updated)||r.updated<0||!r.records||typeof r.records!=='object'||Array.isArray(r.records)||!r.misses||typeof r.misses!=='object'||Array.isArray(r.misses))throw Error();
    if(Object.entries(r.records).some(([id,v])=>!member(id)||!validRecord(v))||Object.entries(r.misses).some(([id,v])=>!r.records[id]||!['again','hard'].includes(v)))throw Error();
  }
  return rounds;
}
function mergeRounds(incoming,sessions){
  for(const [b,r] of Object.entries(incoming)){
    const local=roundFor(b);if(local.number>r.number||(local.number===r.number&&local.updated>r.updated))continue;
    state.rounds[b]=r;
    for(const [k,s] of Object.entries(state.sessions))if(s.part===b)delete state.sessions[k];
    for(const [k,s] of Object.entries(sessions))if(validSession(s)&&s.part===b&&k===sessionKey(s)&&s.queue.every(id=>byId.has(id)&&groupOf(byId.get(id))===b))state.sessions[k]=s;
  }
}
function renderOverview(reviewed){
  const goal=Number(state.settings.goal),today=new Date();
  $('plan-count').textContent=`已学习 ${reviewed} / ${words.length} 词`;
  $('plan-bar').max=words.length;$('plan-bar').value=reviewed;
  $('plan-days').textContent=`按目标约余 ${Math.ceil((words.length-reviewed)/goal)} 天`;
  $('plan-goal').textContent=`每日目标 ${goal} 词`;
  const active=d=>(state.daily[dayKey(d)]||[]).length>0||state.studyMs[dayKey(d)]>=1000;
  const cursor=new Date(today);if(!active(cursor))cursor.setDate(cursor.getDate()-1);
  let streak=0;while(active(cursor)){streak++;cursor.setDate(cursor.getDate()-1);}
  $('streak').textContent=`连续学习 ${streak} 天`;
  const start=new Date(today);start.setDate(start.getDate()-(start.getDay()+6)%7);
  $('calendar').innerHTML=['一','二','三','四','五','六','日'].map((label,i)=>{
    const d=new Date(start);d.setDate(d.getDate()+i);const now=dayKey(d)===dayKey(today);
    return `<div class="${active(d)?'studied ':''}${now?'current':''}" aria-label="${dayKey(d)} ${active(d)?'已学习':'无记录'}"><small>周${label}</small><b>${now?'今':d.getDate()}</b></div>`;
  }).join('');
}
$('adjust-goal').onclick=()=>$('settings-button').click();
for(const [id,label] of books.filter(([b])=>isGroup(b))){
  const n=bookTotals[id].length;
  const button=document.createElement('button');button.dataset.part=id;button.innerHTML=`<span>第 ${id.slice(1)} 份</span><b>${n}</b>`;document.querySelector('.book-select').append(button);
  const filter=document.createElement('button');filter.dataset.filter=id;filter.textContent=label;document.querySelector('.library-filters').append(filter);
}
$('word-total').textContent=words.length;document.querySelector('[data-part=all] b').textContent=words.length;$('round-three-count').textContent=words.filter(w=>w.round3).length;restoreSession();window.studyTime.init();if(!storageOK)toast('浏览器暂时无法保存进度，请使用“概览”的导出备份。');
