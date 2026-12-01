import React, {useEffect, useMemo, useState} from 'react';
import {DataComponent, Dialog, EvidenceChart, ChartTooltip, useDataApp, useDashboardTabs} from '../../data-app-public.jsx';
import portraits from '../assets/hero-art/portraits.json';
import './matchdesk.css';
import {NightGate, ScoreStrip, useNightMotion} from './NightGate.jsx';

const tabs = [{id:'overall', label:'综合强度'}, {id:'arena', label:'赛事强度'}, {id:'rank', label:'日常游戏强度'}];
const lanes = ['全部分路','对抗路','打野','中路','发育路','游走'];
const segments = ['全分段','巅峰赛1350+','顶端排位','巅峰千强'];
const fmt = n => n == null ? '—' : n.toFixed(1);
const rate = n => n == null ? '—' : (100*n).toFixed(1)+'%';
const count = n => n.toLocaleString('zh-CN');
const toMap = rows => new Map(rows.map(row => [row.id, row]));
const total = (rows, field) => rows.reduce((n,r) => n+r[field], 0);

function useEdition(initial) {
  const [feed,setFeed] = useState(initial);
  const [fallback,setFallback] = useState(false);
  useEffect(() => {
    if (location.protocol === 'file:') return;
    const controller = new AbortController();
    fetch('./current.json', {cache:'no-cache', signal:controller.signal})
      .then(response => { if (!response.ok) throw Error('edition unavailable'); return response.json(); })
      .then(next => {
        if (next.version !== 1 || !next.heroes?.length || !next.arena?.length || !next.bpEvents?.length ||
          !segments.every(s => Array.isArray(next.daily?.[s]) && next.daily[s].length === next.heroes.length) ||
          next.day < initial.day || next.eventEnd < initial.eventEnd) throw Error('invalid edition');
        setFeed(next);
      }).catch(error => { if (error.name !== 'AbortError') setFallback(true); });
    return () => controller.abort();
  }, [initial]);
  return [feed,fallback];
}

function makeBoard(feed, tab, segment, weight) {
  const arena = toMap(feed.arena), daily = toMap(feed.daily[segment]);
  const score = r => r?.score == null ? null : r.E*weight + r.B*(1-weight);
  const rows = feed.heroes.map(hero => {
    const a = arena.get(hero.id), d = daily.get(hero.id);
    const t = score(a), s = score(d);
    const paired = t != null && s != null;
    const combined = s == null ? null : paired ? .3*t + .7*s : s;
    const result = tab === 'arena' ? t : tab === 'rank' ? s : combined;
    const factor = key => result == null ? null : tab === 'arena' ? a[key] :
      tab === 'rank' || !paired ? d[key] : .3*a[key]+.7*d[key];
    return {...hero, arena:a, daily:d, t, d:s, score:result, E:factor('E'), B:factor('B'), paired,
      basis:tab==='arena' ? '职业赛事' : tab==='rank' ? '日常排位' : paired ? '双场景' : s!=null ? '仅日常' : '未评分'};
  }).sort((a,b) => (b.score??-1)-(a.score??-1) || a.id-b.id);
  return rows.map((row,i) => ({...row,rank:row.score==null?null:i+1}));
}

function FactorTip({active=false,payload=[]}) {
  const row=payload[0]?.payload;
  return active && row ? <ChartTooltip active label={row.name} headerValue={fmt(row.score)+' 分'}
    details={[{label:'实战 E',value:fmt(row.E)},{label:'禁选 B',value:fmt(row.B)},{label:'名次',value:row.rank}]}/> : null;
}
function Face({hero}) {
  return <span className="md-face" aria-hidden="true">{portraits[hero.id] ?
    <img src={portraits[hero.id]} alt="" loading="lazy"/> : hero.name.slice(0,1)}</span>;
}
function Field({label,value,onChange,options}) {
  return <label className="md-field"><span>{label}</span><select value={value} onChange={e=>onChange(e.target.value)}>
    {options.map(v=><option key={v}>{v}</option>)}</select></label>;
}
function Meter({value, tone=''}) {
  return <span className={'md-track '+tone} aria-hidden="true"><i style={{width:(value??0)+'%'}}/></span>;
}
function Scene({title,row,arena=false}) {
  return <section className="md-scene"><h4>{title}</h4><dl>
    <div><dt>胜率</dt><dd>{rate(row?.win)}</dd></div><div><dt>出场 / 禁用</dt><dd>{rate(row?.pick)} / {rate(row?.ban)}</dd></div>
    <div><dt>{arena?'胜场 / 出场':'样本量'}</dt><dd>{arena&&row?.n!=null ? row.wins+' / '+row.n : '未提供'}</dd></div>
    <div><dt>计分胜率</dt><dd>{rate(row?.wRaw)}</dd></div>
    </dl>{row?.reason&&<p>{row.reason}</p>}</section>;
}

function ArchiveChart({feed,year,setYear}) {
  const years = [...new Set(feed.bpEvents.map(r=>String(r.year)))].sort().reverse();
  const events = feed.bpEvents.filter(r=>year==='全部年份'||String(r.year)===year);
  const games=total(events,'games'), complete=total(events,'complete'), blue=total(events,'blue');
  const grouped = year==='全部年份' ? years.slice().reverse().map(y=> {
    const rows=events.filter(r=>String(r.year)===y);
    return {id:y,name:y,games:total(rows,'games'),complete:total(rows,'complete')};
  }) : events;
  return <section className="md-archive" id="bp-history">
    <div className="md-section-head"><div><span className="md-kicker">DRAFT ARCHIVE</span><h2>历届禁选档案</h2></div>
    <Field label="赛事年份" value={year} onChange={setYear} options={['全部年份',...years]}/></div>
    <DataComponent id="current-bp-coverage" queryId="edition" title="逐局 BP 覆盖" kind="custom" sourceRows={events} displayRows={grouped}>
    <div className="md-bp-layout" data-reviewed-rows><div className="md-bp-figure"><strong>{count(complete)}</strong><span>局完整 BP / 共 {count(games)} 局</span>
      <p>蓝方 {count(blue)} 胜 · 红方 {count(complete-blue)} 胜<br/>蓝方胜率 {complete?rate(blue/complete):'—'}</p></div>
    <div className="md-bp-bars">{grouped.map(r=><div key={r.id}><span>{r.name}</span><Meter value={r.games?100*r.complete/r.games:0}/><b>{count(r.complete)} / {count(r.games)}</b></div>)}</div></div>
    </DataComponent><p className="md-source">双方合计选满 10 手且禁用 8 或 10 手计为完整。阵营胜率只使用完整局。档案截至 {feed.bpDate}，进行中的赛事仅含当时已收录的小局。数据归腾讯赛事方，Fire-Phoenixs 整理，CC BY-NC 4.0。 <a href={'https://github.com/Fire-Phoenixs/kpl-bp-dataset/tree/'+feed.bpVersion}>查看来源 ↗</a></p>
  </section>;
}

export function DashboardContent(){
  const {queries}=useDataApp();
  const edition = queries.edition?.rows?.[0];
  return edition ? <MatchDesk initial={edition}/> : <p role="status">正在读取本期榜单…</p>;
}
function MatchDesk({initial}) {
  const [feed,fallback]=useEdition(initial);
  const {exploreDashboard}=useDataApp();
  const motion=useNightMotion();
  const [chosenYear,setArchiveYear]=useState(null);
  const archiveYear=chosenYear ?? String(Math.max(...feed.bpEvents.map(event=>event.year)));
  const {activeTabId}=useDashboardTabs(tabs);
  const tab=tabs.some(t=>t.id===activeTabId)?activeTabId:'overall';
  const [segment,setSegment]=useState('全分段'),[lane,setLane]=useState(lanes[0]);
  const [term,setTerm]=useState(''),[paired,setPaired]=useState(false),[limit,setLimit]=useState(10);
  const [mode,setMode]=useState('list'),[weight,setWeight]=useState(65),[selected,setSelected]=useState(null);
  const rows=useMemo(()=>makeBoard(feed,tab,segment,weight/100),[feed,tab,segment,weight]);
  const filtered=rows.filter(r=>(lane===lanes[0]||r.lanes.includes(lane))&&
    (tab!=='overall'||!paired||r.paired)&&(!term.trim()||r.name.includes(term.trim())||String(r.id).includes(term.trim())));
  const focus=rows.find(r=>r.id===selected);
  const leaders=filtered.filter(r=>r.score!=null).slice(0,5);
  const sensitivity=useMemo(()=>selected==null?[]:[55,65,75].map(w=>({
    weight:w,rank:makeBoard(feed,tab,segment,w/100).find(r=>r.id===selected)?.rank
  })),[selected,feed,tab,segment]);
  const title=tab==='arena'?'赛事强度榜':tab==='rank'?'日常强度榜':'英雄强度榜';
  const historical='./archive.html?view=1&tab='+tab;
  useEffect(()=>{setLimit(10);setSelected(null)},[tab,lane,term,paired,segment]);
  return <article className="matchdesk" data-dashboard-layout="full-width">
    <div className="ng-front">
    <NightGate feed={feed} year={archiveYear} onYear={setArchiveYear} motion={motion}/>
    <section className="ng-ribbon" aria-label="本期英雄快报"><div className="ng-ribbon-head">
      <h2>{tab==='overall'?segment+'综合榜':title}</h2>
      <div className="ng-switch" aria-label="切换榜单">{tabs.map((t,i)=><button type="button" key={t.id} aria-pressed={tab===t.id} onClick={()=>exploreDashboard(t.id)}>{['综合','赛事','日常'][i]}</button>)}</div>
      {tab!=='arena'&&<Field label="排位分段" options={segments} value={segment} onChange={setSegment}/>}
      <Field label="推荐分路" options={lanes} value={lane} onChange={setLane}/>
      <a href="#current-ranking">完整排名 ↓</a>
    </div><DataComponent id={'current-leaders-'+tab} queryId="edition" kind="custom" title="本期英雄前五" displayRows={leaders} sourceRows={filtered} showHeading={false} showActions={false}>
      <ScoreStrip rows={leaders} onHero={setSelected} Face={Face} motion={motion}/>
    </DataComponent></section></div>
    <div className="md-reading">
    {fallback&&<p role="status" className="md-source">更新文件未能载入，当前显示随站发布的 {feed.day} 版本。</p>}
    <section id="current-ranking" className="md-board"><div className="md-section-head"><div><span className="md-kicker">HERO RANKINGS</span><h2>{title}</h2></div><a href="./reports/index.html?view=1">赛事研究报告 ↗</a></div>
    <div className="md-filters">
    <label className="md-field md-search"><span>查找英雄</span><input type="search" placeholder="英雄名或 ID" value={term} onChange={e=>setTerm(e.target.value)}/></label>
    {tab==='overall'&&<label className="md-check"><input type="checkbox" checked={paired} onChange={e=>setPaired(e.target.checked)}/>仅看双场景</label>}</div>
    <div className="md-view-controls" aria-label="榜单视图"><button aria-pressed={mode==='list'} onClick={()=>setMode('list')}>排名明细</button><button aria-pressed={mode==='chart'} onClick={()=>setMode('chart')}>因子分布</button></div>
    <div className="md-board-grid">{mode==='chart'?<EvidenceChart id={'current-factors-'+tab} queryId="edition" title="实战表现与禁选优先级"
      variant="card" rows={filtered.filter(r=>r.score!=null)} sourceRows={filtered} height={340}
      spec={{type:'scatter',x:'E',y:'B',series:'basis',xLabel:'实战 E（分）',yLabel:'禁选 B（分）',valueDecimals:1}}
      chartOptions={{tooltipContent:<FactorTip/>,getMarkActions:({row})=>row?.id?[{label:'查看'+row.name+'的依据',onSelect:()=>setSelected(row.id)}]:[]}}
      description="每个点代表一名可评分英雄。向右表示胜率因子更高，向上表示该场景禁选优先级更高。"/>:
    <DataComponent id={'current-board-'+tab} queryId="edition" kind="table" title="本期英雄排名" displayRows={filtered.slice(0,limit)} sourceRows={filtered}>
      <div className="md-ledger" data-reviewed-rows><div className="md-table-head"><span>名次 / 英雄</span><span>评分依据</span><span>强度分</span></div>
      {filtered.slice(0,limit).map(r=><button key={r.id} className="md-row" onClick={()=>setSelected(r.id)} aria-label={'查看'+r.name+'的评分依据'}>
        <div className="md-person"><i>{r.rank==null?'—':String(r.rank).padStart(2,'0')}</i><Face hero={r}/><span><strong>{r.name}</strong><small>{r.lanes.join(' / ')||'分路待核'}</small></span></div>
        <span className="md-basis">{r.score==null?'未评分':r.basis}</span><div className="md-score"><b>{fmt(r.score)}</b><Meter value={r.score}/></div></button>)}
      {!filtered.length&&<p className="md-empty">没有符合条件的英雄。<button onClick={()=>{setLane(lanes[0]);setTerm('');setPaired(false)}}>清除筛选</button></p>}
      <div className="md-more"><span>显示 {Math.min(limit,filtered.length)} / {filtered.length}</span>
      {limit<filtered.length&&<button onClick={()=>setLimit(n=>n+20)}>再看 20 位 ↓</button>}{limit>10&&<button onClick={()=>setLimit(10)}>收起 ↑</button>}</div></div>
      </DataComponent>}
      <aside className="md-desk"><span className="md-kicker">MODEL NOTES</span><h3>这一分，从哪来？</h3>
      <p>实战 E 衡量胜率表现。禁选 B 衡量英雄在选人阶段受到的争夺。两项都在同一场景的有效样本内换算。</p>
      <label className="md-weight"><span>实战权重 <b>{weight}%</b></span><input type="range" min="45" max="85" step="5" value={weight} onChange={e=>setWeight(+e.target.value)}/></label>
      <div className="md-equation"><span>{weight}% E</span><b>+</b><span>{100-weight}% B</span></div>
      <p>{tab==='overall'?'双场景取 30% 赛事分和 70% 日常分。缺少赛事分时采用日常分，缺少日常分时留空。':tab==='arena'?'赛事至少出场 30 局，胜率使用 Beta(10,10) 平滑，并核对胜负与禁选计数。':'日常采用本分段公布的原始胜率。样本量未公开，因此不计算胜率区间。'}</p>
      <button onClick={()=>setWeight(65)} disabled={weight===65}>恢复默认 65 / 35</button>
      <p className="md-desk-note">分路和搜索筛选保留全榜名次。<a href={historical}>查看历史独立分路模型 ↗</a></p></aside></div></section>
    <ArchiveChart feed={feed} year={archiveYear} setYear={setArchiveYear}/>
    <details className="md-method"><summary>评分公式、数据日期与更新记录</summary><p>每个场景至少 5 名有效英雄。平均秩分位与标准化值各占一半，标准化值为 clip(0.5 + Z/4, 0, 1)。禁选率为出场率加展示禁用率，仅对计算 Z 的禁选率进行 5% / 95% 缩尾。总分范围为 0–100。权重是描述性参数。</p>
    <p>赛事截止 {feed.eventEnd}，日常使用 {feed.day} 公告日期。两者可能跨版本。苏苏助手为第三方来源，尚无官方逐项对账。目录外玩法条目独立留档，不重复计分。缺失保留为空。</p>
    <p>按北京时间每日尝试更新。当轮所有校验通过后发布。逐局档案跟随上游修订，最后整理于 {feed.bpDate}。</p>
    <div className="md-doclinks"><a href="./current.json" download>下载本期数据及来源指纹 ↓</a><a href="https://github.com/Hanx-lucas/hok-metalab/actions/workflows/current.yml">更新记录 ↗</a><a href="./downloads/V2模型验证报告.md">跨届回测 ↗</a></div></details>
    <footer className="md-footer"><b>HoK MetaLab</b><span>非官方研究作品 · 城景、战旗与灯笼为 AI 插画 · 英雄头像 © 腾讯《王者荣耀》</span><a href="https://github.com/Hanx-lucas/hok-metalab">项目源码 ↗</a></footer>
    </div>
    <Dialog expanded open={!!focus} onClose={()=>setSelected(null)} title={focus?focus.name+' · 评分依据':'评分依据'}>{focus&&<DataComponent id="current-hero-evidence" title="本期评分依据" queryId="edition" kind="custom" displayRows={[focus]} sourceRows={[focus]}>
      <div className="md-detail" data-reviewed-rows><div className="md-detail-head"><Face hero={focus}/><div><small>{title} / {focus.basis}</small><h3>{focus.name}</h3></div><b>{fmt(focus.score)}</b></div>
      {focus.score!=null&&<div className="md-factors">{[['实战 E',focus.E],['禁选 B',focus.B]].map(([label,n])=><div key={label}><span>{label}</span><Meter value={n}/><b>{fmt(n)}</b></div>)}</div>}
      <p>模型权重 E {weight}% / B {100-weight}%。{tab==='overall'&&('赛事分 '+fmt(focus.t)+' · 日常分 '+fmt(focus.d)+'。')}</p>
      {focus.rank!=null&&<section className="md-sensitivity"><h4>权重变化时的全榜名次</h4><div>{sensitivity.map(s=><span key={s.weight}>E {s.weight}% <b>第 {s.rank} 名</b></span>)}</div><p>使用相同数据和比较池，仅调整 E / B 配比。</p></section>}
      <div className="md-scenes">{tab!=='rank'&&<Scene title={feed.event} row={focus.arena} arena/>}{tab!=='arena'&&<Scene title={segment+' · '+feed.day} row={focus.daily}/>}</div></div>
      </DataComponent>}</Dialog>
  </article>;
}


