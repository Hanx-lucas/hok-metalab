import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {gsap} from '../vendor/gsap/gsap-core.js';
import {CSSPlugin} from '../vendor/gsap/CSSPlugin.js';
import ClickSpark from '../vendor/react-bits/ClickSpark.jsx';
import city from '../assets/night-gate/city.webp';
import flag from '../assets/night-gate/banner.webp';
import lantern from '../assets/night-gate/lantern.webp';
import '../assets/night-gate/display.css';
import './night-gate.css';

gsap.registerPlugin(CSSPlugin);
const motionQuery = '(prefers-reduced-motion: reduce)';
const quantity = value => value.toLocaleString('zh-CN');

export function useNightMotion() {
  const [reduce, setReduce] = useState(() => window.matchMedia(motionQuery).matches);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(motionQuery);
    const change = () => setReduce(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return {enabled: !reduce && !paused, reduce, toggle: () => setPaused(v => !v)};
}

function calendar(feed) {
  const editions = new Map();
  for (const event of feed.bpEvents) {
    const year = String(event.year);
    if (!editions.has(year)) editions.set(year, {year, events:[], games:0, complete:0});
    const edition = editions.get(year);
    edition.events.push(event);
    edition.games += event.games;
    edition.complete += event.complete;
  }
  return Array.from(editions.values()).sort((a,b) => a.year.localeCompare(b.year)).map(entry => {
    const featured = entry.events.find(e => String(e.id) === String(feed.eventId))
      || entry.events.find(e => e.name.includes('年度总决赛'))
      || entry.events.find(e => /KPL(秋季赛|夏季赛)$/.test(e.name))
      || entry.events.find(e => e.name.includes('KPL')) || entry.events[0];
    const event = featured.name.replace(/^[0-9]{4}年?/, '');
    return {...entry, event, gamesFeatured:featured.games, lampName:event.replace(/^(KPL|王者荣耀)/, '')};
  });
}

export function NightGate({feed, year, onYear, motion}) {
  const editions = useMemo(() => calendar(feed), [feed]);
  const edition = editions.find(e => e.year === year) || editions.at(-1);
  const [opened, setOpened] = useState(false);
  const root = useRef(null);
  const flagFace = useRef(null);
  const lamps = useRef(null);
  const flagButton = useRef(null);
  const closeButton = useRef(null);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!motion.enabled || !inView) return;
    const node = root.current;
    const media = gsap.matchMedia();
    media.add('(hover: hover) and (pointer: fine)', attachDepth);
    return () => media.revert();

    function attachDepth() {
      const pose = {x:0,y:0};
      function paint() {
        node.style.setProperty('--ng-look-x', pose.x.toFixed(4));
        node.style.setProperty('--ng-look-y', pose.y.toFixed(4));
      }
      const glide = {duration:.58,ease:'power3.out',onUpdate:paint};
      const panX = gsap.quickTo(pose, 'x', glide);
      const panY = gsap.quickTo(pose, 'y', glide);
      function center(e) { if(e.pointerType !== 'touch') {panX(0); panY(0);} }
      function track(e) {
        if (e.pointerType === 'touch') return;
        const rect = node.getBoundingClientRect();
        panX(2 * (e.clientX - rect.left) / rect.width - 1);
        panY(2 * (e.clientY - rect.top) / rect.height - 1);
      }
      node.addEventListener('pointermove', track, {passive:true});
      node.addEventListener('pointerleave', center);
      return () => {
        node.removeEventListener('pointermove', track);
        node.removeEventListener('pointerleave', center);
        gsap.killTweensOf(pose);
        node.style.removeProperty('--ng-look-x');
        node.style.removeProperty('--ng-look-y');
      };
    }
  }, [motion.enabled, inView]);
  useLayoutEffect(() => {
    if (!motion.enabled) return;
    const ctx = gsap.context(() => {
      const timeline = gsap.timeline({defaults:{ease:'power2.out'}});
      timeline.from('.ng-title', {y:12, duration:.48})
        .from('.ng-flag-pivot', {rotationX:-9, rotationZ:-1.7, duration:.85}, 0)
        .from('.ng-lamp-button', {y:-9, duration:.43, stagger:.035}, .05);
    }, root);
    return () => ctx.revert();
  }, [motion.enabled]);
  useLayoutEffect(() => {
    if (!opened || !motion.enabled) return;
    const ctx = gsap.context(() => {
      gsap.from(flagFace.current, {rotationY:-12, scaleX:.96, opacity:.4, duration:.38, ease:'power2.out'});
    }, root);
    return () => ctx.revert();
  }, [opened, year, motion.enabled]);

  function choose(value) {
    onYear(value);
    setOpened(true);
  }
  function moveFocus(e, index) {
    if (e.key === 'Escape' && opened) { setOpened(false); return; }
    const last = editions.length - 1;
    const target = {ArrowLeft:Math.max(0,index-1), ArrowRight:Math.min(last,index+1), Home:0, End:last}[e.key];
    if (target === undefined) return;
    e.preventDefault();
    lamps.current.querySelectorAll('button')[target]?.focus();
    choose(editions[target].year);
  }
  function closeDispatch() {
    setOpened(false);
    requestAnimationFrame(() => flagButton.current?.focus());
  }
  const active = year === '全部年份' ? null : edition.year;
  return <header className="ng-scene" ref={root} data-moving={motion.enabled && inView ? 'yes' : 'no'}>
    <div className="ng-camera" aria-hidden="true"><img className="ng-city" src={city} alt="" fetchPriority="high"/></div>
    <div className="ng-shade" aria-hidden="true"/>
    <div className="ng-title">
      <div className="ng-imprint" lang="en"><i/> HoK <b>MetaLab</b></div>
      <h1>朱雀门夜报</h1>
      <p>王者荣耀英雄排行 <span>／</span> KPL 历史分析</p>
      <time dateTime={feed.day}>{feed.day.replaceAll('-','.')}</time>
    </div>
    <div className="ng-flag-pivot"><div className="ng-flag-cloth">
      <div className="ng-flag-depth"><img src={flag} className="ng-flag-art" alt="李信朱红战旗"/></div>
      {opened && active ? <section key={year} ref={flagFace} className="ng-dispatch" aria-label={year+'年赛事战报'} onKeyDown={e=>{if(e.key==='Escape')closeDispatch()}}>
        <span>{year} 年 · 赛事战报</span>
        <h2>{edition.event}</h2>
        <p>本届收录 {quantity(edition.gamesFeatured)} 局<br/>{year} 年合计 {edition.events.length} 届 · {quantity(edition.games)} 局</p>
        <div><a href="#bp-history">读禁选档案 ↓</a><button type="button" ref={closeButton} onClick={closeDispatch}>收起战报</button></div>
      </section> : <button ref={flagButton} type="button" className="ng-flag-trigger" aria-label={'展开'+edition.year+'年赛事战报'} onClick={()=>{
        choose(edition.year); requestAnimationFrame(()=>closeButton.current?.focus());
      }}/>}
    </div></div>
    <div className="ng-lamp-line" role="group" aria-label="点亮年份灯查看当年战报" ref={lamps}>
      <ClickSpark sparkColor={['#ffd494','#ff7842']} sparkCount={7} sparkRadius={22} sparkSize={7} duration={320} disabled={!motion.enabled}>
        <div className="ng-lamps">{editions.map((e,i) => <button key={e.year} type="button" className="ng-lamp-button"
          aria-pressed={active===e.year} aria-label={e.year+'年赛事灯'} onClick={()=>choose(e.year)} onKeyDown={ev=>moveFocus(ev,i)}>
          <span className="ng-lamp-wire"/><span className="ng-lamp-silk" style={{animationDelay:(-.78*i)+'s'}}>
            <span className="ng-lamp-body"><img src={lantern} alt=""/></span><span className="ng-lamp-label"><b>{e.year}</b>{active===e.year&&<em>{e.lampName}</em>}</span>
          </span></button>)}</div>
      </ClickSpark>
    </div>
    <div className="ng-scene-foot"><span>点亮年份灯，翻阅赛事战报</span>{!motion.reduce&&<button type="button" onClick={motion.toggle}>{motion.enabled?'Ⅱ 暂停动效':'▷ 开启动效'}</button>}</div>
    <span className="ng-sr" role="status">{opened && active ? year+'年收录'+edition.events.length+'届赛事，完整禁选'+edition.complete+'局' : ''}</span>
  </header>;
}

export function ScoreStrip({rows, onHero, Face, motion}) {
  const strip = useRef(null);
  const previous = useRef({width:0, positions:new Map()});
  const signature = rows.map(row => row.id).join(',');
  useLayoutEffect(() => {
    const node = strip.current;
    const width = node.clientWidth;
    const items = Array.from(node.querySelectorAll('button[data-id]'));
    const positions = new Map(items.map(item => [item.dataset.id, item.offsetLeft]));
    const last = previous.current;
    previous.current = {width, positions};
    if (!motion.enabled || width !== last.width || !last.positions.size) return;
    const ctx = gsap.context(() => {
      items.forEach(item => {
        const oldX = last.positions.get(item.dataset.id);
        const x = positions.get(item.dataset.id);
        if (oldX === undefined) gsap.from(item, {y:7, opacity:.55, duration:.24});
        else if (oldX !== x) gsap.from(item, {x:oldX-x, duration:.32, ease:'power2.out'});
      });
    }, node);
    return () => ctx.revert();
  }, [signature, motion.enabled]);
  return <div className="ng-scores" ref={strip} data-reviewed-rows>{rows.length ? rows.map(row=>
    <button type="button" key={row.id} data-id={row.id} onClick={()=>onHero(row.id)} aria-label={'查看第'+row.rank+'名'+row.name+'，'+row.score.toFixed(1)+'分'}>
      <i>{String(row.rank).padStart(2,'0')}</i><Face hero={row}/><div><strong>{row.name}</strong><small>{row.basis}</small><b>{row.score.toFixed(1)}</b></div>
      <span className="ng-strength-bar" aria-hidden="true"><span style={{width:row.score+'%'}}/></span>
    </button>) : <p>当前筛选范围内没有已评分英雄。</p>}</div>;
}
