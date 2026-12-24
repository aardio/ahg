(() => {
  'use strict';
  const $ = s => document.querySelector(s), homePage=$('#home-page'), stage=$('#stage'), query=$('#query');
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
  const btn=(text,cls,fn)=>{const b=el('button',cls,text);b.type='button';b.onclick=fn;return b;};
  const note=t=>el('p','shelf-note',t);
  const playerBar=el('div','wrap');playerBar.id='player-state';playerBar.hidden=true;$('#notice').after(playerBar);
  let nav={},home={},notes={},polling=false,alive=true,searchJob=null,uiKey='',localMessage='';
  const stack=[{name:'home'}],route=()=>stack[stack.length-1],keys=new Map();
  const shelf=source=>home.shelves?.[source]||{phase:'idle',items:[]};
  const canCatalog=()=>nav.ready && !nav.busy && !nav.halted;
  const canHome=()=>home.ready && !home.busy && !nav.halted;
  let watch={items:[]},watchKey='';
  let cardMetrics={},summaryJob=null,metricFetch=null,relatedRefs=[],relatedSeen=0;
  const signalPainters=new WeakMap();
  function withSignals(node,paint){node.dataset.signals='';signalPainters.set(node,paint);paint();return node;}
  function repaintSignals(){for(const n of document.querySelectorAll('[data-signals]'))signalPainters.get(n)?.();}
  const clock=n=>`${Math.floor(n/60)}:${String(Math.floor(n)%60).padStart(2,'0')}`;
  function watchIcon(id){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use');
    svg.setAttribute('class','icon');svg.setAttribute('aria-hidden','true');use.setAttribute('href','#'+id);svg.append(use);return svg;
  }
  function watchCard(r,full){const ref=watch.ref,verb=r.completed?'重播':'续播',key=`watch:${r.seriesId}:${r.episodeId}`;
    const row=el('div',full?'history-row':'rec-card resume-card'),media=full?el('div','row-media'):row,c=el('div','copy');
    const title=el('h3','watch-title',r.title);title.title=r.title;
    const brief=`第 ${r.number} 集 · ${r.completed?'已看完':r.position>0?clock(r.position):'从头播放'}`;
    const progress=brief+(r.completed?' · 可重播':r.position>0&&r.duration>0?' / '+clock(r.duration):'');
    const meta=el('p','meta',full?progress:brief);
    c.append(title);media.append(cover(r,true),c);
    const commands=el('div','watch-commands');
    const play=btn(full?verb:null,'watch-play',()=>action('resumeWatch',ref,r.seriesId,r.episodeId));
    const detail=btn(full?'剧集详情':null,'watch-detail',()=>push({name:'series',item:{id:r.seriesId,title:r.title},ref,source:'local.history'},detail));
    play.disabled=!canCatalog();play.dataset.key=key;detail.dataset.key=key+':detail';
    for(const [b,label,id] of [[play,`${verb}《${r.title}》第 ${r.number} 集`,'watch-play'],[detail,`查看《${r.title}》的剧集详情`,'watch-detail']]){
      b.title=label;b.setAttribute('aria-label',label);if(!full)b.append(watchIcon(id));commands.append(b);
    }
    if(full){c.append(meta);row.append(media,commands);}
    else{
      const line=el('div','resume-meta');meta.title=progress;
      line.append(meta,commands);c.append(line);
    }
    return row;
  }
  function renderResume(){const sig=[watch.revision,!!canCatalog()].join('/');if(sig===watchKey)return;watchKey=sig;
    const rows=watch.ref?(watch.items||[]).slice(0,4):[];
    const host=$('#resume-items'),key=host.contains(document.activeElement)?document.activeElement.dataset.key:null;
    host.replaceChildren(...rows.map(r=>watchCard(r,false)));$('#resume').hidden=!rows.length;
    if(key)host.querySelector(`[data-key="${CSS.escape(key)}"]:enabled`)?.focus({preventScroll:true});
  }
  function historyPage(){const items=watch.items||[],ref=watch.ref,rev=watch.revision,enabled=watch.recordingEnabled;
    const actions=el('div','history-actions');
    if(typeof enabled==='boolean'){
      const toggle=btn(enabled?'关闭记录':'开启记录','link-btn',()=>action('setWatchRecording',!enabled));
      toggle.id='watch-recording';toggle.dataset.key='watch-recording';toggle.setAttribute('aria-describedby','history-source');actions.append(toggle);
    }
    if(items.length)actions.append(btn('清空本机记录','link-btn',()=>{if(window.confirm('清空当前身份在本机的观看记录？此操作无法撤销。'))action('clearWatchHistory',ref,rev);}));
    header('观看历史',actions.childElementCount?actions:null);
    const owner=watch.ownerKind==='account'?'当前账号':watch.ownerKind==='guest'?'游客':null;
    const source=note(enabled===false?'只在这台电脑上保存，不同步手机 App。':(owner?owner+'在这台电脑上的观看记录。':'仅显示这台电脑上的观看记录。')+'不同步手机 App 的历史。');source.id='history-source';stage.append(source);
    if(enabled===false){empty(watch.settingsProblem?'记录设置暂不可用':'观看记录已关闭',watch.settingsProblem?'无法读取本机设置，已暂停记录。':'仍可正常播放。已有记录会保留，开启后可查看或清空。重新选集后才开始记录。','去首页逛逛',()=>push({name:'home'}));return;}
    if(!items.length){empty(!watch.available?'观看历史暂不可用':'暂无观看记录',watch.problem?'本机记录无法读取或保存，未覆盖已有文件。':watch.available?'在这台电脑播放一集后，可从这里继续观看。':'当前身份尚未就绪。','去首页逛逛',()=>push({name:'home'}));return;}
    if(!nav.ready||nav.halted){stage.append(note(startupText()));if(nav.retryStartup)stage.append(btn('重试初始化','link-btn',retryStartup));}
    if(watch.problem)stage.append(note('最近的进度未能保存。'));
    const list=el('div','history-list');list.append(...items.map(r=>watchCard(r,true)));stage.append(list);}
  const messages={PROFILE_NOT_READY:'尚未初始化播放。',BUSY:'请等当前操作完成后再试。',INITIALIZING:'正在准备，请稍候。',INVALID_QUERY:'请换一个简短的剧名。',INVALID_SERIES_ID:'列表已更新，请返回重新选剧。',SUPERSEDED:'本次操作已取消。',NETWORK_ERROR:'网络未连通，稍后可手动重试。',PAYMENT_REQUIRED:'这部剧需要付费。',AUTHENTICATION_REQUIRED:'此内容需要登录。',RATE_LIMITED:'服务端返回了限流提示，已停止请求。'};
  messages.HISTORY_SETTING_NOT_SAVED='无法保存观看记录设置，本次操作未生效。';
  messages.HISTORY_NOT_SAVED='无法清空本机记录，已有记录未更改。';

  Object.assign(messages,{EMPTY_RESPONSE:'服务返回了空响应。',INVALID_RESPONSE:'返回的数据格式与客户端不兼容。',HTTP_ERROR:'服务器没有正常响应。',SERVICE_TEMPORARY:'服务器暂时不可用。',RESPONSE_TOO_LARGE:'本批数据超过加载上限。',NO_ROUTER_DATA:'未能从官网页面读取剧目。',INVALID_ROUTER_DATA:'未能解析官网返回的剧目。',SOURCE_UNAVAILABLE:'客户端未能取得数据。',INTERNAL_ERROR:'客户端处理数据时出错。',WEB_SEARCH_VIEW_FAILED:'无法打开官网搜索页。',WEB_SEARCH_PAGE_UNAVAILABLE:'官网搜索页未返回可识别的结果。',WEB_SEARCH_RESTRICTED:'官网暂时限制搜索，本次已停止。',WEB_SEARCH_REDIRECT:'官网搜索页发生跳转，本次已停止。'});
  Object.assign(messages,{INVALID_SOURCE:'播放源缺少有效地址、时效或大小等必要信息。',INVALID_SOURCE_HEADERS:'播放源附带了不受支持的请求头。',INVALID_MODEL:'播放数据与客户端支持的格式不兼容。',PLAYBACK_DENIED:'平台未允许本次播放。',PROVIDER_UNAVAILABLE:'未能取得可用的播放源。',LINK_EXPIRED:'播放链接已过期，请手动重新选集。',UNSUPPORTED_STREAM:'暂不支持该媒体格式。',UNSUPPORTED_CODEC:'暂不支持该编码。',UNSUPPORTED_ENCRYPTION:'暂不支持该加密格式。'});
  const explain=c=>{const code=typeof c==='string'&&/^[A-Z][A-Z0-9_]{1,47}$/.test(c)?c:'';return (messages[code]||'未能完成这次操作。')+(code?'（'+code+'）':'');};
  function startupText(){
    if(nav.halted)return 'App 选集与播放暂不可用。'+explain(nav.errorCode);
    if(nav.initializing!==false)return '正在准备播放，首次使用可能需要一点时间…';
    const code=nav.errorCode;
    if(code==='NETWORK_ERROR')return '无法完成播放初始化：连不上红果。请检查网络后重试。';
    if(['PROFILE_READ_FAILED','PROFILE_SAVE_FAILED'].includes(code))return '无法读写本机播放设置。请检查磁盘空间和当前用户权限后重试。';
    if(code==='PROFILE_SETUP_BUSY')return '另一个红果窗口正在准备播放。请等它完成后重试。';
    if(code==='PROFILE_ACCOUNT_RESET_FAILED')return '无法清除旧登录。请关闭红果的其他窗口，再重新打开客户端。';
    if(code==='PROFILE_NOT_READY')return nav.retryStartup?'本机尚未准备好播放数据，请重试初始化。':'本机尚未初始化播放。请正常启动客户端后再试。';
    if(['NO_GUEST_IDENTITY','GUEST_TICKET_MISSING','ANONYMOUS_LIMITED','REGISTRATION_REJECTED'].includes(code))return '平台未能开通游客播放，请稍后重试。错误代码：'+code;
    if(['HTTP_ERROR','INVALID_RESPONSE','EMPTY_RESPONSE','RESPONSE_TOO_LARGE','REDIRECT_REFUSED','UNSUPPORTED_CONTENT_ENCODING'].includes(code))return '播放初始化未收到可用的平台响应，请稍后重试。错误代码：'+code;
    return '未能初始化播放，请尝试重试或重新打开客户端。'+(code?'错误代码：'+code:'');
  }
  messages.INVALID_REQUEST='平台未接受客户端发出的请求。';
  messages.BROWSER_OPEN_FAILED='无法启动系统默认浏览器。';
  const retryStartup=()=>action('retryStartup');
  function notice(msg,login=false,recovery=null){const n=$('#notice'),key=msg+'|'+login+'|'+(recovery?.jobId??'')+'|'+!!recovery?.canRetry+'|'+(recovery?.retryIn??'');if(n.dataset.message!==key){n.dataset.message=key;n.replaceChildren(document.createTextNode(msg));
    if(recovery?.canRetry){const retry=btn('重试'+(recovery.nextSeason?'下一季':`第 ${recovery.episodeNumber} 集`),'link-btn',()=>{retry.disabled=true;action('retryPlayback',recovery.jobId).then(ok=>{if(!ok)retry.disabled=false;});});retry.dataset.playbackRetry='true';n.append(retry);
      if(recovery.retryIn!=null)n.append(btn('停止自动重试','link-btn',()=>action('cancelPlaybackRetry',recovery.jobId)));}
    if(login)n.append(btn('扫码登录','link-btn',()=>action('showAccount')));}n.hidden=!msg;}
  function notices(){
    const f=nav.playback?.failure;
    if(f){const at={directory:'分集目录加载失败',source:'获取播放源失败',media:'准备媒体失败',player:'播放器未能加载',client:'客户端处理失败'}[f.stage]||'播放失败';
      const target=(f.nextSeason?'下一季':'')+(f.episodeNumber?`第 ${f.episodeNumber} 集`:'本次');
      const hint=f.suggestLogin?(nav.halted?'当前请求已停止。可尝试扫码登录，再重启客户端手动选集；登录不保证解除平台限制。':'当前未登录，可尝试扫码登录后手动重试；登录不保证解除平台限制。'):'';
      const retry=f.retryIn!=null?`${f.retryIn} 秒后自动重试 ${f.retryCount+1}/${f.retryLimit}。`:f.canRetry?'可点击按钮直接重试，无需返回历史记录。':'';
      notice(target+at+'。'+explain(f.code)+retry+(f.retryIn==null?hint:''),!!f.suggestLogin&&f.retryIn==null,f);return;}
    notice(localMessage||(nav.halted?'App 选集与播放暂不可用。'+explain(nav.errorCode):''));
  }
  async function call(name,...args){try{const r=await window[name](...args);if(!r || r.errorCode){localMessage=explain(r?.errorCode);notices();return false;}return true;}catch{localMessage='无法连接本地客户端。';notices();return false;}}
  function action(name,...args){localMessage='';notices();return call(name,...args).then(ok=>{if(ok)refresh();return ok;});}
  const reloadHome=()=>action('loadOnlineHome',home.revision);
  function cover(r,lazy=false){const box=el('div','cover');const missing=()=>{box.classList.add('missing');box.textContent=Array.from(r.title||'剧')[0]||'剧';box.setAttribute('aria-hidden','true');};
    if(!r.coverJpeg){missing();return box;}const im=el('img');im.alt='';im.draggable=false;if(lazy)im.loading='lazy';im.crossOrigin='anonymous';im.referrerPolicy='no-referrer';im.addEventListener('error',missing,{once:true});box.append(im);im.src=r.coverJpeg;return box;}
  const compact=new Intl.NumberFormat('zh-CN',{notation:'compact',maximumFractionDigits:1});
  const shortCount=n=>n>=10000?compact.format(n):String(n);
  const engagement=[['likes','likeText','点赞'],['favorites','favoriteText','收藏'],['reviewCount',null,'条短评'],['rating','scoreText','分']];
  function signals(v,source,extra){
    const cache=cardMetrics.summaries?.[v.id],rank=cardMetrics.ranked?.[v.id],social=extra?.social||cache||{},out={};
    const published=source?.startsWith('web.rank')?'官网榜单':source==='app.rank'?'App 榜单':source?.startsWith('app.')?'App 列表':'官网列表';
    const add=(key,raw,tail,origin)=>{if(raw==null||raw==='')return false;const value=typeof raw==='number'?shortCount(raw):raw;out[key]={value,tail,text:value+tail,title:`${origin}：${raw}${tail}`};return true;};
    const web='官网详情（展示值，计数可能取整）';
    add('heat',v.heatText,'',published)||add('heat',extra?.heatText||cache?.heatText,'',web)||add('heat',rank?.heatText,'','官网榜单');
    for(const [key,field,tail] of engagement){
      add(key,social[key],tail,web)||(field&&(add(key,v[field],'',published)||add(key,rank?.[field],'','官网榜单')));
    }
    add('ratingCount',social.ratingCount,'人评分',web);return out;
  }
  const listCurrent=g=>g.source!=='web.search'||g.listRef===nav.searchListRef;
  const tinyNumber=new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1});
  function tinyStat(text){
    const raw=text.replace(/\s*(点赞|收藏|分)$/u,'').trim(),m=raw.replaceAll(',','').match(/^(\d+(?:\.\d+)?)\s*(千|万|亿|[KMB])?$/i);
    if(!m)return '';
    return tinyNumber.format(Number(m[1])*({千:1e3,万:1e4,亿:1e8,K:1e3,M:1e6,B:1e9}[m[2]?.toUpperCase()]||1));
  }
  function compactCopy(r,g){
    const c=el('div','copy'),title=el('h3','',r.title);title.title=r.title;c.append(title);
    const info=el('div','card-info'),genre=el('span','card-genres',(r.tags||[]).slice(0,2).join(' · '));
    if(genre.textContent){genre.title=(r.tags||[]).join(' · ');info.append(genre);}
    if(r.episodeCount>0)info.append(el('span','card-episodes',`${r.episodeCount}集`));
    if(info.childElementCount)c.append(info);
    const metrics=el('div','card-stats');c.append(metrics);let last;
    return withSignals(c,()=>{
      const data=signals(r,g.source),fields=[['likes','stat-like'],['favorites','stat-save'],['rating','stat-score']];
      const sig=fields.map(([k])=>data[k]?.title).join('|');if(sig===last)return;last=sig;
      metrics.replaceChildren();
      for(const [key,icon] of fields){const d=data[key],value=d&&tinyStat(d.text);if(!value)continue;
        const stat=el('span','card-stat '+key);stat.append(watchIcon(icon),document.createTextNode(value));
        stat.title=d.title;stat.setAttribute('aria-label',d.title);metrics.append(stat);
      }
      metrics.hidden=!metrics.childElementCount;
    });
  }
  function copy(r,g,kind){const c=el('div','copy'),h=el('h3','',r.title),p=el('p','meta');h.title=r.title;c.append(h,p);
    return withSignals(c,()=>{
      const data=listCurrent(g)?signals(r,g.source):{};
      // Search rows follow the requested order: heat, score, favourites, likes.
      const keys=kind==='board'?['likes','favorites','reviewCount','rating']
        :kind==='search'?['heat','rating','favorites','likes']
        :['heat','likes','favorites','reviewCount','rating'];
      const known=keys.map(k=>data[k]).filter(Boolean),homeCard=!['board','search'].includes(kind);
      const picked=homeCard?known.slice(0,1):known;
      // Search rows always name the genre, even when every public figure is known.
      const genre=kind==='search'?(r.tags||[]).slice(0,2).join(' · '):'';
      const bits=[r.episodeCount>0?`${r.episodeCount}集`:'',...(genre?[genre]:[]),...picked.map(x=>x.text)];
      if(!known.length&&r.tags?.[0]&&!genre)bits.push(r.tags[0]);
      const text=bits.filter(Boolean).join(' · ');if(p.textContent!==text)p.textContent=text;
      const fullTags=genre?(r.tags||[]).join(' · '):'';
      p.hidden=!text;p.title=[...picked.map(x=>x.title),...(fullTags?[fullTags]:[])].filter(Boolean).join(' · ');
      p.classList.toggle('compact-meta',homeCard);
    });}
  function choice(r,g,cls){const b=btn(null,cls,()=>push({name:'series',item:r,ref:g.listRef,source:g.source},b));b.dataset.id=r.id;b.dataset.key=`${cls}:${g.source}:${r.id}`;b.setAttribute('aria-label',`查看《${r.title}》`);return b;}
  function card(r,g,kind,i){
    const b=choice(r,g,kind==='hot'?'poster-card hot-card':kind+'-card');b.append(cover(r,kind!=='rec'));
    if(kind==='hot'){const n=r.rank||i+1;if(n<=3)b.classList.add('podium');b.append(el('span','rank-badge',String(n).padStart(2,'0')));}
    b.append(kind==='rec'?copy(r,g,kind):compactCopy(r,g));return b;
  }
  function phaseText(g){return ({idle:home.errorCode?'首页暂不可用':home.initializing?'正在准备…':'尚未加载',queued:'等待加载…',loading:'正在加载…',empty:'暂时没有剧目',cancelled:'已停止加载',unavailable:'此榜暂不可用',error:explain(g.errorCode),blocked:'访问暂时受限'})[g.phase]||'';}
  function changed(id,g){const k=g.listRef||(g.phase==='idle'?phaseText(g):g.phase);if(keys.get(id)===k)return false;keys.set(id,k);return true;}
  let hotSource='web.rank',scrollMark=0;
  const rankCategories=[['web.rank','全部'],['web.rank.real','真人剧'],['web.rank.comic','漫剧'],['web.rank.ai','AI 剧']];
  function categoryGroup(host,onSelect){
    const buttons=rankCategories.map(([source,label])=>{
      const b=btn(label,'',()=>onSelect(source));b.dataset.category=source;return b;
    });host.append(...buttons);
    return selected=>buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.category===selected)));
  }
  function renderHome(){
    const rec=shelf('app.recommend');if(changed('rec',rec)){
      const preview=rec.items.slice(0,rec.previewCount??4);$('#recommended').replaceChildren(...preview.map(r=>card(r,rec,'rec')));$('#rec-shelf').hidden=!preview.length;
    }
    $('#loadHome').disabled=!canHome();$('#loadHome').textContent=home.batchLoading?'正在加载…':home.attempted?'刷新':'加载首页';
    $('#cancelHome').hidden=!home.batchLoading;
    if(route().name==='home'){selectHot(hotSource);paintFeed(homeFeed,hotSource);}
  }
  function remember(trigger){const r=route();r.y=scrollY;r.focus=trigger||document.activeElement;r.key=r.focus?.dataset.key;r.draft=query.value;
    r.cardTop=r.focus?.matches('.feed-list [data-id]')?r.focus.getBoundingClientRect().top:null;}
  function mount(restoring){const r=route();localMessage='';notices();$('.mast').classList.remove('search-open');homePage.hidden=r.name!=='home';stage.hidden=!homePage.hidden;document.body.dataset.page=r.name;
    for(const a of document.querySelectorAll('.routes a')){const on=a.hash==='#'+r.name;a.classList.toggle('here',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
    if(r.name==='series')r.restored=restoring;
    if(r.name==='home'||r.name==='history'||r.name==='picks')refresh();
    query.value=r.name==='find'?r.q:r.draft||'';uiKey='';syncFeedRequests();renderHome();renderStage();driveDetail();
    if(r.name!=='series')document.title=({home:'首页',ranks:'榜单','app-ranks':'APP 榜单',discover:'发现',picks:'精选',history:'观看历史',find:'搜索结果'})[r.name]+' · 红果短剧';
    const root=r.name==='home'?homePage:stage;let focus=restoring&&r.focus?.isConnected&&r.focus.getClientRects().length?r.focus:null;if(!focus && restoring && r.key)focus=[...root.querySelectorAll('[data-key]')].find(n=>n.dataset.key===r.key && n.getClientRects().length);
    const anchor=focus&&r.cardTop!=null?scrollY+focus.getBoundingClientRect().top-r.cardTop:null;
    if(!focus)focus=root.querySelector('h1');if(focus){if(focus.tagName==='H1')focus.tabIndex=-1;focus.focus({preventScroll:true});}scrollTo(0,restoring?(anchor??r.y??0):0);scrollMark=scrollY;driveFeed();}
  function push(r,trigger){if(route().name===r.name && ['home','history','ranks','app-ranks','discover','picks'].includes(r.name)){scrollTo(0,0);return;}remember(trigger);stack.push(r);if(stack.length>32)stack.splice(1,1);mount(false);}
  function back(){if(stack.length<2)return;stack.pop();mount(true);}
  function header(title,extra){const head=el('div','page-head');head.append(el('h1','page-title',title));if(extra)head.append(extra);stage.append(head);}
  function empty(title,help,button,fn){const box=el('div','empty');box.append(el('h2','',title));if(help)box.append(el('p','note',help));if(button)box.append(btn(button,'secondary',fn));stage.append(box);}
  const retryDelays=[2000,4000,8000],transientFeed=new Set(['NETWORK_ERROR','EMPTY_RESPONSE','SERVICE_TEMPORARY']);
  const feedRequests=new Map();let stageFeed;
  const activeFeed=()=>({home:hotSource,ranks:route().category||'web.rank','app-ranks':'app.rank',discover:'app.recommend'})[route().name];
  const appFeed=source=>source.startsWith('app.');
  function canFeed(source){
    const g=shelf(source);
    return source===activeFeed()&&home.ready&&!home.busy&&!nav.halted&&(!appFeed(source)||nav.ready)&&
      !feedRequests.get(source)?.pending&&g.hasMore!==false&&!['blocked','loading','queued'].includes(g.phase);
  }
  function settleFeed(p,code){
    if(feedRequests.get(p.source)!==p)return;
    if(!code){feedRequests.delete(p.source);return;}
    p.pending=false;p.id=null;p.error=code;
    p.due=!p.inactive&&transientFeed.has(code)&&p.tried<retryDelays.length?performance.now()+retryDelays[p.tried]:null;
  }
  function syncFeedRequests(){
    const current=activeFeed();
    for(const [source,p] of feedRequests){
      if(p.generation!==home.generation){feedRequests.delete(source);continue;}
      if(current!==source||nav.halted){p.inactive=true;p.due=null;}
      const g=shelf(source);
      if(p.id&&g.completed===p.id)settleFeed(p,['error','blocked'].includes(g.phase)?g.errorCode||'SOURCE_UNAVAILABLE':null);
    }
  }
  function paintActiveFeed(){if(route().name==='home')renderHome();else if(activeFeed())renderStage();}
  async function requestFeed(source,retry=false){
    if(!canFeed(source))return;
    const p=retry?feedRequests.get(source):{source,generation:home.generation,tried:0};
    feedRequests.set(source,p);p.pending=true;p.due=null;paintActiveFeed();
    try{
      const ack=await (source==='app.recommend'?window.loadDiscover():source==='app.rank'?window.loadAppRank():window.loadRank(source));
      if(feedRequests.get(source)!==p)return;
      if(ack?.accepted){p.id=ack.requestId;if(retry)p.tried++;syncFeedRequests();}
      else if(['BUSY','INITIALIZING'].includes(ack?.errorCode)){
        p.pending=false;if(retry&&!p.inactive)p.due=performance.now()+350;else if(!retry)feedRequests.delete(source);
      }else settleFeed(p,ack?.errorCode||'SOURCE_UNAVAILABLE');
    }catch{settleFeed(p,'SOURCE_UNAVAILABLE');}
    paintActiveFeed();refresh();
  }
  function driveFeed(){
    const source=activeFeed();if(!source||!canFeed(source))return;
    const p=feedRequests.get(source),g=shelf(source);
    if(p?.due!=null){if(performance.now()>=p.due)requestFeed(source,true);return;}
    if(p?.error)return;
    if(g.phase==='idle'||g.phase==='unavailable'||(g.phase==='ok'&&!g.noNew&&
      (source==='app.recommend'?g.pageCount===1:g.items.length<20&&g.pageCount<3)))requestFeed(source);
  }
  function rankRow(v,g,i){
    const n=v.rank||i+1,b=choice(v,g,'rank-row'),m=el('div','row-media');if(n<=3)b.classList.add('podium');
    m.append(cover(v,i>6),copy(v,g,'board'));
    b.append(el('span','number',String(n).padStart(2,'0')),m,el('span','genre-cell',(v.tags||[]).slice(0,2).join(' · ')),el('span','heat-cell',v.heatText||'—'));
    return b;
  }
  function makeFeed(host,kind){
    const board=kind==='board',list=el('div',board?'feed-list board':`feed-list zone-grid ${kind==='hot'?'hot-grid':'discover-grid'}`);
    const labels=el('div','board-label');if(board){for(const [i,t] of ['名次','剧名','题材','热度'].entries())labels.append(el('span',i===2?'genre-cell':'',t));list.append(labels);}
    list.setAttribute('aria-label',board?'榜单剧集':kind==='hot'?'热播剧集':'推荐剧集');
    const foot=el('div','feed-foot'+(kind==='discover'?' discover-foot':'')),status=note(''),hint=el('span','feed-hint');
    hint.append(watchIcon('wheel'),document.createTextNode('向下滚动鼠标滚轮也可加载更多'));
    const feed={kind,list,foot,status,hint,labels:board?labels:null,count:0};
    const more=btn('加载更多','secondary',()=>{
      if(more.getAttribute('aria-disabled')==='true')return;
      if(appFeed(feed.source)&&!nav.ready&&nav.retryStartup)retryStartup();else requestFeed(feed.source);
    });
    status.setAttribute('role','status');status.tabIndex=-1;more.dataset.key=kind+'-more';
    feed.more=more;foot.append(status,more,hint);host.append(list,foot);return feed;
  }
  function paintFeed(feed,source){
    const {list,foot,status,hint,more,labels,kind}=feed,g=shelf(source),p=feedRequests.get(source);
    if(feed.source!==source||feed.ref!==g.listRef){
      feed.source=source;feed.ref=g.listRef;feed.count=0;list.replaceChildren();if(labels)list.append(labels);
    }
    for(let i=feed.count;i<g.items.length;i++)list.append(kind==='board'?rankRow(g.items[i],g,i):card(g.items[i],g,kind==='hot'?'hot':'poster',i));
    feed.count=g.items.length;list.hidden=!feed.count;
    const app=appFeed(source),blocked=nav.halted||g.phase==='blocked',ended=g.hasMore===false,starting=home.initializing===true||(app&&!nav.ready&&nav.initializing!==false);
    const waiting=!!p?.pending||['loading','queued'].includes(g.phase)||starting;
    const failed=p?.error||(g.phase==='error'?g.errorCode||'SOURCE_UNAVAILABLE':null),retryIn=p?.due!=null;
    const count=feed.count?`已列出 ${feed.count} 部 · `:'';
    let text;
    if(blocked)text=explain(g.errorCode||nav.errorCode);
    else if(waiting)text=count+'正在加载…';
    else if(app&&!nav.ready)text=startupText();
    else if(retryIn)text=count+explain(failed)+` ${Math.max(1,Math.ceil((p.due-performance.now())/1000))} 秒后自动重试 ${p.tried+1}/${retryDelays.length}。`;
    else if(failed)text=count+explain(failed)+(p?.tried>=retryDelays.length?' 已停止自动重试。':'');
    else if(ended)text=g.stopReason==='PAGINATION_LIMIT'?count+'已达到本次浏览上限。':feed.count?count+'已到底。':'暂时没有剧目。';
    else if(g.noNew)text=count+'本批没有新剧，可以手动继续。';
    else text=feed.count?`已列出 ${feed.count} 部`:phaseText(g);
    if(status.textContent!==text)status.textContent=text;
    const setup=app&&!nav.ready&&nav.retryStartup&&!blocked&&!waiting;
    const label=setup?'重试初始化':waiting?'正在加载…':retryIn?'立即重试':failed?'重试加载':feed.count?'加载更多':'加载剧目';
    if(more.textContent!==label)more.textContent=label;
    const hidden=blocked||ended||(!home.ready&&!waiting&&!setup)||(app&&!nav.ready&&!waiting&&!setup);
    if(hidden&&document.activeElement===more)status.focus({preventScroll:true});
    more.hidden=hidden;more.setAttribute('aria-disabled',String(!setup&&!canFeed(source)));
    hint.hidden=hidden||!feed.count||!!failed||g.noNew===true;
    foot.setAttribute('aria-busy',String(waiting));
  }
  const homeFeed=makeFeed($('#home-hot-feed'),'hot');
  const selectHot=categoryGroup($('#hot-categories'),source=>{
    if(hotSource===source)return;hotSource=source;syncFeedRequests();renderHome();driveFeed();
  });
  function renderFeedStage(r){
    if(uiKey!==r.name){
      uiKey=r.name;stage.replaceChildren(btn('返回','backlink',back));
      if(r.name==='ranks'){
        const choices=el('div','segment');choices.setAttribute('role','group');choices.setAttribute('aria-label','热播分类');header('榜单',choices);
        r.selectCategory=categoryGroup(choices,source=>{r.category=source;syncFeedRequests();renderFeedStage(r);driveFeed();});
      }else header(r.name==='discover'?'发现':'APP 榜单');
      stageFeed=makeFeed(stage,r.name==='discover'?'discover':'board');
    }
    const source=activeFeed();r.selectCategory?.(source);paintFeed(stageFeed,source);
  }
  function nearFeedEnd(){
    const source=activeFeed();if(!source||!canFeed(source))return;
    const g=shelf(source),feed=route().name==='home'?homeFeed:stageFeed;
    if(g.phase!=='ok'||g.noNew||feedRequests.get(source)?.error||!feed?.foot.isConnected)return;
    if(feed.foot.getBoundingClientRect().top<=innerHeight+180)requestFeed(source);
  }
  window.addEventListener('scroll',()=>{const down=scrollY>scrollMark;scrollMark=scrollY;if(down){nearFeedEnd();nearSearchEnd();}},{passive:true});
  window.addEventListener('wheel',e=>{
    if(!e.ctrlKey&&!e.shiftKey&&!e.altKey&&!e.metaKey&&e.deltaY>Math.abs(e.deltaX)){nearFeedEnd();nearSearchEnd();}
  },{passive:true});
  function finishMetrics(p,code){
    if(metricFetch!==p)return;
    metricFetch=null;
    if(code&&code!=='SUPERSEDED'&&p.ref===nav.searchListRef)(p.route.metricErrors??=new Map()).set(p.id,code);
    repaintSignals();
  }
  function settleMetrics(){const p=metricFetch;if(p?.ticket&&p.ticket===summaryJob?.ticket&&summaryJob.phase!=='pending')finishMetrics(p,summaryJob.errorCode);}
  async function readMetrics(r,id){
    if(route()!==r||!listCurrent(r.result)||metricFetch||summaryJob?.phase==='pending'||nav.halted||!home.ready||home.busy)return;
    const p={route:r,id,ref:r.result.listRef};metricFetch=p;r.metricErrors?.delete(id);repaintSignals();
    try{const ack=await window.readCardMetrics(id,p.ref);if(ack?.accepted){p.ticket=ack.ticket;settleMetrics();}else finishMetrics(p,ack?.cached?null:ack?.errorCode||'SOURCE_UNAVAILABLE');}
    catch{finishMetrics(p,'SOURCE_UNAVAILABLE');}refresh();
  }
  function resultRow(r,v){
    const row=el('div','result-entry'),b=choice(v,r.result,'result'),c=copy(v,r.result,'search');
    if(v.description)c.append(el('p','excerpt',v.description));b.append(cover(v,true),c);
    const foot=el('div','result-stats'),status=el('span'),more=btn('看热度','link-btn card-metrics-btn',()=>readMetrics(r,v.id));
    status.setAttribute('role','status');more.dataset.key=`card-metrics:${v.id}`;more.title='查看官网公开的热度、点赞、收藏和短评数';foot.append(more,status);
    withSignals(foot,()=>{
      const current=listCurrent(r.result),sample=cardMetrics.summaries?.[v.id],pending=metricFetch?.route===r&&metricFetch?.id===v.id,fail=r.metricErrors?.get(v.id);
      const fetching=summaryJob?.phase==='pending'||!!metricFetch;
      // The paged receipt already publishes these figures; only ask when a row has none.
      const showButton=current&&!sample&&!nav.halted&&!Object.keys(signals(v,r.result.source)).length;
      const label=pending?'读取中…':fail?'重试':'看热度';
      if(more.textContent!==label)more.textContent=label;
      more.setAttribute('aria-label',label+`《${v.title}》的数据`);
      more.setAttribute('aria-disabled',String(fetching||!home.ready||!!home.busy));
      if(!showButton&&more===document.activeElement)b.focus({preventScroll:true});
      more.hidden=!showButton;
      const text=!current?'':sample&&!Object.keys(signals(v,r.result.source)).length?'暂无公开数据':fail&&!sample&&!nav.halted?(fail==='BUSY'?'请等当前读取完成。':'暂时无法读取数据。'):'';
      if(status.textContent!==text)status.textContent=text;
      foot.hidden=!showButton&&!text;
    });row.append(b,foot);return row;
  }
  function searchMessage(r,title,help,button,fn){
    const box=el('div','empty');box.append(el('h2','',title));
    if(help)box.append(el('p','note',help));
    if(button)box.append(btn(button,'secondary',fn));
    const key=[title,help,button||''].join('|');
    if(r.msgKey!==key){r.msgKey=key;r.msg.replaceChildren(box);}
  }
  function paintFindFoot(r){
    const n=r.count||0,pending=!!r.busy,retry=!!r.retrying,failed=r.pageError&&!retry?explain(r.pageError):'';
    let text='',label='加载更多',hidden=false,hint=false;
    if(!r.result)hidden=true;
    else if(pending)text=n?`已列出 ${n} 部 · 正在加载…`:'正在搜索…';
    else if(retry)text=`已列出 ${n} 部 · ${explain(r.pageError)} ${Math.max(1,Math.ceil((r.retryInMs||0)/1000))} 秒后自动重试 ${r.retryTries}/3。`;
    else if(failed)text=`已列出 ${n} 部 · ${failed}${r.retryTries>=3?' 已停止自动重试。':''}`;
    else if(r.hasMore===false)text=n?`已列出 ${n} 部 · 已到底。`:'暂时没有剧目。';
    else if(n)text=`已列出 ${n} 部`;
    if(pending)label='正在加载…';
    else if(retry)label='立即重试';
    else if(failed)label='重试加载';
    if(r.hasMore===false&&!failed)hidden=true;
    hint=!hidden&&!pending&&!retry&&!failed&&n>0;
    if(r.status.textContent!==text)r.status.textContent=text;
    if(r.moreBtn.textContent!==label)r.moreBtn.textContent=label;
    r.moreBtn.hidden=hidden;r.moreBtn.setAttribute('aria-disabled',String(pending||nav.halted));
    r.hint.hidden=!hint;
    r.foot.hidden=hidden&&!text;
    r.headCount.textContent=n?`官网 · 已列出 ${n} 部`:'官网搜索';
  }
  function paintFind(r){
    const items=r.result?.items||[];
    const ref=r.result?.listRef||null;
    if(r.renderedRef!==ref){r.renderedRef=ref;r.count=0;r.box.replaceChildren();}
    r.box.hidden=!items.length;
    for(let i=r.count;i<items.length;i++)r.box.append(resultRow(r,items[i]));
    r.count=items.length;
    if(!items.length){
      const title=r.waiting?'正在搜索…':r.problem||'没有找到这部剧';
      const retry=r.retrying?`${explain(r.pageError)} ${Math.max(1,Math.ceil((r.retryInMs||0)/1000))} 秒后自动重试 ${r.retryTries}/3。`:'';
      const help=r.waiting?retry:'';
      searchMessage(r,title,help||(r.result?'可以换一个更短的剧名。':''),r.waiting?null:'重新搜索',()=>{openSearch();query.select();});
    }else if(r.msgKey!==null){r.msgKey=null;r.msg.replaceChildren();}
    paintFindFoot(r);
  }
  function renderFindStage(r){
    if(uiKey!==`find:${r.q}`){
      uiKey=`find:${r.q}`;
      stage.replaceChildren(btn('返回','backlink',back));
      const head=el('div','page-head');r.headCount=el('small','','官网搜索');
      head.append(el('h1','page-title',`“${r.q}”的搜索结果`),r.headCount);
      r.msg=el('div','');r.box=el('div','results');
      r.status=el('p','shelf-note');r.status.setAttribute('role','status');r.status.tabIndex=-1;
      r.moreBtn=btn('加载更多','secondary',()=>loadMoreSearch(true));r.moreBtn.dataset.key='search-more';
      r.hint=el('span','feed-hint');r.hint.append(watchIcon('wheel'),document.createTextNode('向下滚动鼠标滚轮也可加载更多'));
      r.foot=el('div','feed-foot');r.foot.append(r.status,r.moreBtn,r.hint);
      r.count=0;r.renderedRef=null;r.msgKey=null;
      stage.append(head,r.msg,r.box,r.foot);
    }
    paintFind(r);
  }
  let searchLoading=false;
  async function loadMoreSearch(manual){
    const r=route();if(r.name!=='find'||!r.result||r.busy||searchLoading)return;
    if(!manual&&(r.hasMore===false||r.retrying||r.autoBlocked))return;
    if(manual)r.autoBlocked=false;
    searchLoading=true;r.busy=true;r.retrying=false;r.retryInMs=0;renderStage(true);
    try{const ack=await window.loadMoreSearch();
      if(ack?.errorCode==='END_OF_LIST')r.hasMore=false;
      else if(ack?.errorCode&&!['BUSY','WAITING'].includes(ack.errorCode))r.pageError=ack.errorCode;
    }catch{}
    finally{searchLoading=false;}
    if(route()===r)renderStage(true);
    refresh();
  }
  function nearSearchEnd(){
    const r=route();if(r.name!=='find'||!r.result||!r.foot||!r.foot.isConnected)return;
    if(r.hasMore===false||r.busy||r.retrying||r.autoBlocked||searchLoading)return;
    if(r.foot.getBoundingClientRect().top<=innerHeight+180)loadMoreSearch(false);
  }
  let picks=null;
  function pickCard(r,entry){
    const v=picks.byId[entry.id],g={source:'web.picks',listRef:picks.listRef};
    const card=el('article','pick'),open=choice(v,g,'pick-main');
    open.setAttribute('aria-label',`查看《${entry.name}》首部详情`);
    const info=el('div','pick-info'),tags=[...(v.tags||[]).slice(0,3)];
    if(v.episodeCount)tags.unshift(`${v.episodeCount} 集`);
    info.append(el('h2','',entry.name),el('p','pick-tags',tags.join(' · ')));
    const facts=el('div','pick-facts'),stats=signals(v,g.source);
    facts.title='首部数据 · 红果官网';
    for(const k of ['rating','heat','favorites','likes']){
      if(stats[k])facts.append(el('span',k,stats[k].text));
    }
    info.append(facts);
    const review=el('p','pick-review');review.append(el('b','','✦ AI 点评'),entry.review);
    open.append(cover(v,true),info,review);card.append(open);
    const foot=el('div','pick-foot');card.append(foot);
    if(entry.seasons.length){
      const list=el('div','related-grid pick-seasons');list.id=`pick-${v.id}`;
      const toggle=btn(`查看合集 · ${entry.seasons.length+1} 部`,'link-btn pick-toggle',()=>{
        list.hidden=!list.hidden;toggle.setAttribute('aria-expanded',String(!list.hidden));
        if(list.hidden)r.expanded.delete(v.id);else r.expanded.add(v.id);
        r.priority=list.hidden?'':v.id;
      });
      list.hidden=!r.expanded.has(v.id);toggle.dataset.key=`pick-toggle:${v.id}`;
      toggle.setAttribute('aria-expanded',String(!list.hidden));toggle.setAttribute('aria-controls',list.id);
      for(const part of [{id:v.id,season:1},...entry.seasons]){
        const item=picks.byId[part.id],unreleased=!!part.unreleased||item.episodeCount===0;
        const b=choice(item,g,'related-card'+(unreleased?' unreleased':''));
        b.title=item.title+(unreleased?'（未上线）':'');
        b.textContent=`第 ${part.season} 部`+(unreleased?' · 待播':'');list.append(b);
      }
      foot.append(toggle);card.append(list);
    }
    if(entry.pending)foot.append(el('span','',entry.seasons.length?'正在补查合集…':'正在读取资料…'));
    else if(entry.failed||picks.restricted)foot.append(el('span','','部分资料暂不可用'));
    return card;
  }
  function picksPage(r){
    r.expanded??=new Set();
    let reload=$('#refresh-picks');
    if(!reload){
      reload=btn('刷新','link-btn',()=>{r.reload=true;refresh();});
      reload.id=reload.dataset.key='refresh-picks';header('AI 精选',reload);
      const intro=el('div','pick-intro','不追逐一时的热度，只推荐真正值得一看的好剧。');
      intro.append(el('span'));stage.append(intro,el('div','pick-list'));
    }
    reload.disabled=!!picks?.syncing;reload.textContent=reload.disabled?'检查中…':'刷新';
    $('.pick-intro span').textContent=picks?.offline?'清单未能更新，已显示本地版本':'';
    if(!picks)return;
    // Leave unchanged posters and controls mounted as other collections arrive.
    const list=$('.pick-list');
    picks.items.forEach((entry,i)=>{
      const old=list.children[i],key=JSON.stringify([picks.listRef,picks.restricted,entry,picks.byId[entry.id]]);
      if(old?.pickKey===key)return;
      const card=pickCard(r,entry);card.pickKey=key;
      if(old)old.replaceWith(card);else list.append(card);
    });
    while(list.childElementCount>picks.items.length)list.lastChild.remove();
  }
  function currentRef(r){
    if(r.source==='web.picks')return picks?.listRef;
    if(r.source==='local.history')return watch.ref;
    if(r.source==='web.related')return relatedRefs.includes(r.ref)?r.ref:null;
    return r.source==='web.search'?nav.searchListRef:shelf(r.source).listRef;
  }
  // Admit once per visible visit. A busy lane is waited out, not treated as a failed read.
  async function driveDetail(){const r=route();if(r.name!=='series'||!r.ref||r.ref!==currentRef(r)||nav.initializing||nav.busy||nav.halted)return;
    // Back can restore A while B is still in flight. Rebind A only after B actually displaced it.
    if(r.restored && ((r.jobId && nav.seriesResult?.jobId>r.jobId)||(r.notesId && notes.ticket>r.notesId))){r.sent=false;r.jobId=r.notesId=r.problem=null;r.restored=false;}
    if(r.sent && nav.ready && r.synopsisOnly){r.sent=false;r.jobId=r.notesId=r.problem=null;r.synopsisOnly=false;}
    if(r.sent)return;
    const synopsisOnly=!nav.ready;
    r.sent=true;try{const ack=await window.getSeries(r.item.id,r.ref);
      if(ack?.errorCode==='BUSY'||ack?.errorCode==='INITIALIZING'){r.sent=false;return;}
      if(ack?.accepted){r.jobId=ack.jobId;r.notesId=ack.notesId;}else r.problem=explain(ack?.errorCode);
    }catch{r.problem='无法连接本地客户端。';}r.synopsisOnly=synopsisOnly&&!r.jobId;if(route()===r){renderStage();refresh();}}
  function detailData(r){const result=nav.seriesResult;
    const own=r.ref===currentRef(r) && r.jobId && result?.jobId===r.jobId && result.listRef===r.ref && result.id===r.item.id;
    const reviewState=r.ref===currentRef(r) && notes.listRef===r.ref && notes.id===r.item.id && ((r.jobId && notes.catalogJob===r.jobId)||(r.notesId && notes.ticket===r.notesId))?notes:null;
    return {dir:own&&!result.errorCode&&nav.series?.id===r.item.id?nav.series:null,error:own?result.errorCode:null,reviewState};}
  function reviewPreview(below,state){
    if(!state)return;
    const rows=state.data?.reviews||[],aside=el('aside',rows.length?'reviews':'review-empty'),head=el('header','line-head');
    head.append(el('h2','','短评'),el('small','',rows.length?'官网节选':'官网'));aside.append(head);
    if(!rows.length){
      const count=state.data?.social?.reviewCount;
      const text=state.phase==='pending'?'正在读取短评…':state.phase==='error'?'短评暂不可用。':count===0?'还没有短评。':count>0?'本次未返回可展示的短评。':'暂无公开短评。';
      aside.append(el('p','note',text));
    }else{
      for(const r of rows){const article=el('article','review'),by=el('div','review-head');if(r.author)by.append(el('span','',r.author));article.append(by,el('p','',r.text));aside.append(article);}below.classList.add('split');
    }
    below.append(aside);}
  function renderRelated(r,slot=$('#related-series')){
    if(!slot)return;
    const d=r.ref===currentRef(r)&&relatedRefs.includes(r.related?.listRef)?r.related:null;
    const ref=d?.listRef||'';
    const version=String(d?.version||0),pending=!!r.relatedPending;
    const sourceText=pending?'正在补查缺失季…':(d?.source==='official'?'官方系列':'按剧名匹配');
    if(slot.dataset.ref===ref&&slot.dataset.version===version){
      const status=slot.querySelector('.related-source');if(status)status.textContent=sourceText;
      return;
    }
    const keep=slot.contains(document.activeElement)?stageFocusSelector():null;
    slot.dataset.ref=ref;slot.dataset.version=version;slot.hidden=!d;slot.replaceChildren();if(!d)return;

    const g={source:'web.related',listRef:ref},head=el('header','related-bar'),heading=el('h2','','相关剧集');
    heading.id='related-heading';slot.setAttribute('aria-labelledby',heading.id);
    const list=el('ul','related-grid related-collection');list.id='related-collection';list.hidden=!r.relatedOpen;
    const all=btn(`查看合集 · ${d.items.length} 部`,'link-btn related-all',()=>{
      r.relatedOpen=list.hidden;list.hidden=!r.relatedOpen;all.setAttribute('aria-expanded',String(r.relatedOpen));
    });
    all.dataset.key='related-all';all.setAttribute('aria-expanded',String(!!r.relatedOpen));all.setAttribute('aria-controls',list.id);
    head.append(heading,el('span','related-source',sourceText),all);
    const link=(v,kind,label,unreleased)=>{
      const b=choice(v,g,'related-card'+(unreleased?' unreleased':''));b.dataset.key=`related:${kind}:${v.id}`;b.title=v.title+(unreleased?'（未上线）':'');
      if(label){b.append(el('span','related-kind',label));b.setAttribute('aria-label',`${label}：《${v.title}》`);}
      b.append(el('span','related-title',v.title));return b;
    };
    const shortcuts=el('div','related-grid');
    for(const [id,kind,label] of [[d.previousId,'previous','上一季'],[d.nextId,'next','下一季']]){
      const v=d.items.find(row=>row.card.id===id)?.card;if(v)shortcuts.append(link(v,kind,label,false));
    }
    for(const {card:v,unreleased:u} of d.items){
      const row=el('li'),isUnreleased=!!u||v.episodeCount===0;
      if(v.id===r.item.id){
        const current=el('span','related-card');current.setAttribute('aria-current','true');current.title=v.title;
        current.append(el('span','related-kind','当前'),el('span','related-title',v.title));row.append(current);
      }else row.append(link(v,'item',isUnreleased?'未上线':'',isUnreleased));
      list.append(row);
    }
    slot.append(head);if(shortcuts.childElementCount)slot.append(shortcuts);slot.append(list);
    if(keep)(slot.querySelector(keep)||all).focus({preventScroll:true});
  }
  function detailArt(r,valid,extra){
    const v=r.item,hasTags=c=>c?.tags?.length||c?.statusTags?.length;
    let cards=[v];
    // History's ID selects a detail, not a particular card. Prefer the already
    // published rank labels for that exact ID; the website notes cover a cold visit.
    if(valid&&(!v.coverJpeg||!hasTags(v))){
      if(!r.rankCards||r.rankRevision!==home.revision){
        r.rankCards=rankCategories.map(([source])=>shelf(source).items.find(c=>c.id===v.id)).filter(Boolean);
        r.rankRevision=home.revision;
      }
      cards=cards.concat(r.rankCards,extra);
    }
    const tagged=cards.find(hasTags);
    return {coverJpeg:cards.find(c=>c?.coverJpeg)?.coverJpeg,
      tags:[...new Set([...(tagged?.statusTags||[]),...(tagged?.tags||[])])].slice(0,4)};
  }
  function detail(r,valid,d,art){const v=r.item;
    if(r.source==='local.history'&&!valid){
      document.title='剧集详情 · 红果短剧';header('剧集详情');empty('观看记录已更新','请返回并从当前观看记录重新打开。');return;
    }
    document.title=v.title+' · 红果短剧';
    const {dir,error,reviewState}=d,extra=reviewState?.data;
    const hero=el('section','hero'),info=el('div','hero-info'),titles=el('div','hero-titles'),eye=el('div','eyeline');const h=el('h1','page-title',v.title);titles.append(h,eye);info.append(titles);for(const t of art.tags)eye.append(el('span','chip',t));const total=dir?.episodeCount||v.episodeCount;if(total>0)eye.append(el('span','',`共 ${total} 集`));
    const figures=el('div','figures'),data=valid?signals(v,r.source,extra):{};
    for(const key of ['heat','rating','ratingCount','likes','favorites','reviewCount']){const f=data[key];if(!f)continue;const m=el('span','metric');m.title=f.title;m.append(el('b','',f.value),document.createTextNode(f.tail));figures.append(m);}
    if(figures.childElementCount)info.append(figures);
    const desc=dir?.description||extra?.description||v.description;if(desc){const sum=el('div','summary'),p=el('p','synopsis'+(r.expanded?' open':''),desc);sum.append(p);const t=btn(r.expanded?'收起简介':'展开简介','link-btn',()=>{r.expanded=!r.expanded;p.classList.toggle('open',r.expanded);t.textContent=r.expanded?'收起简介':'展开简介';t.setAttribute('aria-expanded',String(r.expanded));});t.hidden=!r.expanded;t.setAttribute('aria-expanded',String(!!r.expanded));sum.append(t);info.append(sum);requestAnimationFrame(()=>{if(p.isConnected)t.hidden=!r.expanded&&p.scrollHeight<=p.clientHeight+1;});}
    hero.append(cover({title:v.title,coverJpeg:art.coverJpeg}),info);stage.append(hero);
    const relatedSlot=el('section','related-panel');relatedSlot.id='related-series';stage.append(relatedSlot);renderRelated(r,relatedSlot);
    const below=el('section','below'),part=el('div'),head=el('header','line-head');head.append(el('h2','','选集'));part.append(head);below.append(part);stage.append(below);
    if(!valid){part.append(note('列表已更新，请返回重新选剧。'));return;}
    reviewPreview(below,reviewState||(dir&&nav.directorySyncError?{phase:'error'}:null));
    const stopped=nav.halted && startupText();
    if(!dir){
      const official=()=>part.append(btn('在浏览器打开官网详情','link-btn',()=>action('openOfficialSeries',v.id,r.ref)));
      if(!nav.ready||nav.halted){part.append(note(startupText()));if(nav.retryStartup)part.append(btn('重试初始化','link-btn',retryStartup));if(nav.initializing===false)official();return;}
      part.append(note(r.problem||(error&&explain(error))||'正在读取分集…'));if(r.problem||error)official();if(canCatalog() && (error==='NETWORK_ERROR'||error==='SOURCE_UNAVAILABLE'))part.append(btn('重试','link-btn',()=>{r.sent=false;r.jobId=r.notesId=r.problem=null;renderStage(true);driveDetail();}));return;}
    if(stopped)part.append(note(stopped));
    const episodes=dir.episodes||[];
    if(!episodes.length){part.append(note('暂无可选剧集'));return;}
    const count=Math.ceil(episodes.length/50),page=Math.min(r.group||0,count-1);
    if(count>1){
      const seg=el('div','segment episode-range');
      for(let i=0;i<count;i++){
        const b=btn(`${episodes[i*50].number}–${episodes[Math.min(i*50+49,episodes.length-1)].number}`,'',()=>{r.group=i;renderStage(true);});
        b.setAttribute('aria-pressed',String(i===page));seg.append(b);
      }
      part.append(seg);
    }
    const grid=el('div','episodes'),watched=new Set(watch.watched?.[v.id]);
    for(const ep of episodes.slice(page*50,page*50+50)){
      const played=watched.has(ep.id);
      const b=btn(String(ep.number),played?'watched':'',()=>action('openEpisode',ep.id,r.jobId));
      b.dataset.episodeId=ep.id;
      const label=ep.playable?`播放第 ${ep.number} 集`:`第 ${ep.number} 集暂不可播放`;
      b.setAttribute('aria-label',played?`${label}，已播放`:label);
      if(!ep.playable)b.title='本集暂不可播放';
      else if(played)b.title='已播放，点击可再次播放';
      b.disabled=!canCatalog()||!ep.playable;
      if(nav.playback?.active&&nav.playback.clipId===ep.id)b.setAttribute('aria-current','true');
      grid.append(b);
    }
    part.append(grid);
  }
  // A poll can replace the heading or focused button while the user is reading this page.
  function stageFocusSelector(){
    const n=document.activeElement;if(!stage.contains(n))return null;
    if(n.matches('h1,.backlink'))return n.matches('h1')?'h1':'.backlink';
    for(const attr of ['data-key','data-episode-id'])if(n.hasAttribute(attr))return `[${attr}="${CSS.escape(n.getAttribute(attr))}"]`;
    return null;
  }
  function renderStage(force=false){const r=route();if(r.name==='home')return;if(['discover','ranks','app-ranks'].includes(r.name)){renderFeedStage(r);return;}
    if(r.name==='find'){renderFindStage(r);return;}
    let sig=[r.name,nav.ready,nav.initializing,nav.halted,nav.retryStartup,!nav.ready&&nav.errorCode].join('/');
    let valid,d,art;
    if(r.name==='history')sig+=[watch.revision,!!canCatalog()].join('/');
    if(r.name==='picks')sig='picks/'+(picks?.revision||0);
    if(r.name==='series'){
      const ref=currentRef(r);valid=r.ref===ref;d=detailData(r);art=detailArt(r,valid,d.reviewState?.data);
      sig+=JSON.stringify([r.ref,ref,r.jobId,r.notesId,r.problem,nav.seriesResult?.jobId,notes.version,
        cardMetrics.revision,canCatalog(),nav.busy,nav.action,nav.playback?.clipId,r.group,art,watch.watched?.[r.item.id]]);
    }
    if(!force && sig===uiKey)return;
    const keep=uiKey && stageFocusSelector(); // mount() clears uiKey and owns focus on an actual route change.
    if(!uiKey||r.name!=='picks')stage.replaceChildren(btn('返回','backlink',back));
    uiKey=sig;
    if(r.name==='series')detail(r,valid,d,art);else if(r.name==='history')historyPage();else if(r.name==='picks')picksPage(r);
    if(keep){const n=stage.querySelector(keep);if(n&&!n.disabled){if(n.matches('h1'))n.tabIndex=-1;n.focus({preventScroll:true});}}
  }
  // Rebuild the receipt from the append-only native projection. Only items that
  // appear here are rendered, so a failed page keeps the cards already listed.
  function applySearchState(s){
    const r=route(),res=s.searchResult;
    if(r.name!=='find'||!res)return;
    // Only the receipt this route asked for may paint it; a restored route keeps
    // the rows it already holds and never adopts another query's page.
    if(!r.jobId||res.jobId!==r.jobId)return;
    if(res.revision!==r.revision){
      const before=(r.result&&r.result.items.length)||0;
      r.revision=res.revision;
      if(res.listRef&&s.searchItems){
        if(!r.result||r.result.listRef!==res.listRef)r.result={source:'web.search',listRef:res.listRef,items:[]};
        r.result.items=s.searchItems;
      }
      if(res.revision){r.waiting=false;r.autoBlocked=false;}
      // A batch that only repeats known titles does not keep scrolling by itself.
      if(before>0&&r.result&&r.result.items.length===before)r.autoBlocked=true;
      searchSeen=res.revision;
    }
    // A page that failed for good stays put until the reader asks again.
    if(res.errorCode&&!res.retrying)r.autoBlocked=true;
    r.page=res.page;r.totalPages=res.totalPages;r.hasMore=res.hasMore;r.busy=!!res.busy;
    r.retrying=!!res.retrying;r.retryInMs=res.retryInMs||0;r.retryTries=res.retryTries||0;
    r.pageError=res.errorCode||null;
    if(res.errorCode&&!res.retrying&&!(r.result&&r.result.items.length)){r.problem=explain(res.errorCode);r.waiting=false;}
    if(res.revision){r.problem=null;r.waiting=false;}
    if(searchJob===r&&(res.revision||(res.errorCode&&!res.retrying)))searchJob=null;
  }
  function submit(q){searchJob=null;searchSeen=0;push({name:'find',q,waiting:true},query);driveSearch();}
  async function driveSearch(){const r=route();
    if(searchJob&&searchJob!==r)searchJob=null; // a job belongs to the route that asked for it
    if(r.name!=='find'||!r.waiting||r.sent||nav.searchBusy||searchJob)return;
    r.sent=true;searchJob=r;
    try{const ack=await window.searchCatalog(r.q);
      if(ack?.errorCode==='BUSY'||ack?.errorCode==='INITIALIZING'){r.sent=false;searchJob=null;return;}
      if(ack?.accepted)r.jobId=ack.jobId;else r.problem=explain(ack?.errorCode);
    }catch{r.problem='无法连接本地客户端。';}if(r.problem){r.waiting=false;searchJob=null;}renderStage();refresh();}
  function openSearch(){if(matchMedia('(max-width:700px)').matches)$('.mast').classList.add('search-open');query.focus();}
  $('.search').onsubmit=e=>{e.preventDefault();if(matchMedia('(max-width:700px)').matches&&!$('.mast').classList.contains('search-open')){openSearch();return;}const q=query.value.trim();if(q)submit(q);else openSearch();};$('.search-dismiss').onclick=()=>{$('.mast').classList.remove('search-open');$('.search button').focus();};
  document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(!a)return;e.preventDefault();const name=a.hash.slice(1);if(['home','ranks','app-ranks','discover','picks','history'].includes(name))push({name,category:a.dataset.key==='home-ranks'?hotSource:null},a);});
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const esc=e.key==='Escape'&&!e.altKey,altBack=e.key==='ArrowLeft'&&e.altKey;
    if(!esc&&!altBack)return;
    const searchOpen=$('.mast').classList.contains('search-open');
    if(!searchOpen&&stack.length===1&&!altBack)return;
    e.preventDefault(); // Alt+Left belongs to the client, including at its root.
    if(e.repeat)return;
    if(searchOpen)$('.search-dismiss').click();else back();
  });
  $('#loadHome').onclick=reloadHome;$('#cancelHome').onclick=()=>action('cancelHomeLoad');$('#account').onclick=()=>action('showAccount');
  function renderAccount(a){
    const b=$('#account'),name=a.user?.name;let mode='guest',label='登录',hint='扫码登录';
    if(a.initializing){mode='checking';label='读取账号中';hint='正在读取本机登录状态';}
    else if(!a.ready||a.storageError){mode='error';label='账号暂不可用';hint='查看本机账号状态';}
    else if(a.phase==='scanned'){mode='checking';label='待手机确认';hint='已扫码，尚未登录';}
    else if(a.phase==='pending'||a.phase==='starting'){mode='checking';label='等待扫码';hint='查看扫码窗口';}
    else if(a.expired){mode='expired';label='登录已过期';hint='重新扫码登录';}
    else if(a.loggedIn){const verified=a.sessionVerified===true;mode=verified?'verified':'saved';label=(verified?'已登录':'本机账号')+(name?' · '+name:'');hint=verified?'查看已登录的官网账号':'本机已保存账号，尚未在线核验';}
    else if(a.errorCode||a.phase==='expired'){label='登录未完成';hint='查看登录状态';}
    if(b.dataset.auth===mode && b.title===hint && b.querySelector('span').textContent===label)return;
    b.dataset.auth=mode;b.querySelector('span').textContent=label;b.title=hint;b.setAttribute('aria-label',label+'，'+hint);
  }
  let playerKey='',errorKey='',searchSeen=0;
  async function refresh(){if(polling||!alive)return;polling=true;try{
    const before=nav.searchListRef,halted=nav.halted,homeReady=home.ready,homeBusy=home.busy,phase=summaryJob?.phase;
    const r=route(),isDetail=r.name==='series',detailJob=isDetail&&r.ref===currentRef(r)?r.jobId:0;
    const reloadPicks=!!r.reload;
    const s=await window.getNavigationState(home.revision??-1,notes.version??-1,watch.revision??-1,cardMetrics.revision??-1,
      detailJob??0,nav.seriesResult?.jobId??0,searchSeen,isDetail?r.item.id:'',isDetail?r.ref:'',relatedSeen,
      r.name==='picks',picks?.revision||0,reloadPicks,r.priority||'');
    if(s.closing){alive=false;return;}
    if(reloadPicks)r.reload=false;
    if(r.name==='picks' && s.picks)picks=s.picks;
    if(s.seriesUnchanged)s.series=nav.series;
    nav=s;
    if(s.related){
      relatedSeen=s.related.revision;relatedRefs=s.related.refs;
      if(isDetail&&s.related.id===r.item.id&&s.related.ref===r.ref){r.related=s.related.view;r.relatedPending=s.related.pending;}
    }
    if(s.watch&&!s.watch.unchanged)watch=s.watch;if(s.home&&!s.home.unchanged)home=s.home;if(s.notes&&!s.notes.unchanged)notes=s.notes;syncFeedRequests();
    const changedMetrics=s.cardMetrics&&!s.cardMetrics.unchanged;if(changedMetrics)cardMetrics=s.cardMetrics;summaryJob=s.summaryJob;settleMetrics();
    if(changedMetrics||before!==nav.searchListRef||halted!==nav.halted||homeReady!==home.ready||homeBusy!==home.busy||phase!==summaryJob?.phase)repaintSignals();driveDetail();
    applySearchState(s);driveSearch();
    const ec=s.ready?(s.errorCode||''):'';if(ec!==errorKey){errorKey=ec;if(ec)localMessage=explain(ec);}
    notices();renderHome();renderResume();renderStage();if(route().name==='series')renderRelated(route());
    const p=s.playback||{},pk=[p.active,p.hasPlayer,p.title,p.clipId,p.errorCode,p.ended].join('/');if(pk!==playerKey){playerKey=pk;playerBar.hidden=!p.active&&!p.errorCode&&!p.hasPlayer;playerBar.replaceChildren();if(!playerBar.hidden){playerBar.append(el('span','',p.errorCode?'播放暂不可用':p.active?(p.ended?'本集已结束：':'正在播放：')+(p.title||''):'播放器已打开'),btn('关闭播放器','link-btn',()=>action('closeEpisode')));}}
    driveFeed();nearSearchEnd();renderAccount(await window.getAccountState());
  }catch{notice('无法连接本地客户端。');}finally{polling=false;}}
  window.addEventListener('beforeunload',()=>{alive=false;});mount(false);refresh();setInterval(refresh,350);
})();
