'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ArrowDown, ChevronLeft, ChevronRight, Menu, X, Coffee, Utensils, Sun, Moon, TreePine, Users, BedDouble, CalendarDays, Check, Download, Pause, Play } from 'lucide-react';

const cabins = {
  Bliss: { line: 'A little room. A whole lot of quiet.', description: 'For unhurried mornings and a little time together. Your own wooden hideaway, wrapped in green.', day: 12500, night: 22500, image: '/images/hero.png' },
  Escape: { line: 'Go a little further from ordinary.', description: 'Make room for a slower kind of day. A secluded A-frame, warm wooden interiors and nothing on your agenda.', day: 15500, night: 28500, image: '/images/escape.png' },
};
type Cabin = keyof typeof cabins;
const slides: {name: Cabin; image: string; caption: string}[] = [
  {name:'Bliss', image:'/images/hero.png', caption:'A little closer to nowhere.'},
  {name:'Escape', image:'/images/escape.png', caption:'Somewhere you can just be.'},
  {name:'Bliss', image:'/images/forest.jpg', caption:'Less rush. More green.'},
  {name:'Escape', image:'/images/coffee.jpg', caption:'Stay for the slow mornings.'},
];
const money = (n: number) => new Intl.NumberFormat('en-LK').format(n);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

export default function Home() {
  const [slide,setSlide] = useState(0), [paused,setPaused] = useState(false), [scrolled,setScrolled] = useState(false), [menu,setMenu] = useState(false);
  const [cabin,setCabin] = useState<Cabin>('Bliss'), [period,setPeriod] = useState<'day'|'night'>('night');
  const [date,setDate] = useState(''), [guests,setGuests] = useState('2'), [availability,setAvailability] = useState(false), [saved,setSaved] = useState(false);
  const [minimum,setMinimum] = useState('');
  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  const availabilityToggle = useRef<HTMLButtonElement>(null);
  useEffect(()=>{setMinimum(today()); const fn=()=>setScrolled(window.scrollY>60); fn(); window.addEventListener('scroll',fn,{passive:true}); return ()=>window.removeEventListener('scroll',fn);},[]);
  useEffect(()=>{ if(paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; const timer=setInterval(()=>setSlide(s=>(s+1+Math.floor(Math.random()*(slides.length-1)))%slides.length),6500);return ()=>clearInterval(timer); },[paused]);
  useEffect(()=>{const observer=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('visible');observer.unobserve(e.target);}}),{threshold:.12}); document.querySelectorAll('.reveal').forEach(el=>observer.observe(el));return ()=>observer.disconnect();},[]);
  const current=cabins[cabin];
  const choose=(name:Cabin)=>{setCabin(name);setAvailability(false);setSaved(false);};
  function downloadEnquiry(e:React.FormEvent<HTMLFormElement>){e.preventDefault(); const data=new FormData(e.currentTarget); const contents=`CAABANA — BOOKING ENQUIRY\n\nName: ${data.get('name')}\nEmail: ${data.get('email')}\nPhone: ${data.get('phone')}\nCabin: ${cabin}\nStay: ${period==='day'?'Day retreat, 10 am–5 pm':'Overnight, 2 pm–11 am'}\nArrival: ${data.get('date')}\nGuests: ${guests}\nSample rate: LKR ${money(current[period])}\nNote: ${data.get('message')}\n\nThis is an enquiry only, not a confirmed booking. Rates and availability must be confirmed with the property.`; const url=URL.createObjectURL(new Blob([contents],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download='caabana-enquiry.txt';a.click();URL.revokeObjectURL(url);setSaved(true);}
  return <main>
    <a className="skip" href="#packages">Skip to packages</a>
    <header className={`navbar ${scrolled?'floating':''}`}>
      <a className="brand" href="#home" aria-label="Caabana home"><span className="brand-mark">Λ</span> caabana<span className="brand-dot">.</span></a>
      <nav aria-label="Main navigation" className={menu?'open':''}>{[['The cabins','#packages'],['The experience','#experience'],['Little moments','#moments']].map(([name,href])=><a key={href} href={href} onClick={()=>setMenu(false)}>{name}</a>)}</nav>
      <a className="button nav-cta" href="#booking">Plan your escape <ArrowUpRight size={16}/></a>
      <button className="menu-toggle" aria-label={menu?'Close menu':'Open menu'} aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X/>:<Menu/>}</button>
    </header>
    <section id="home" className="hero" aria-label="Cabin slideshow">
      <div className="hero-images">{slides.map((s,i)=><img key={s.image} src={s.image} alt="" className={`hero-image ${slide===i?'active':''}`} />)}</div>
      <div className="hero-shade"/>
      <div className="hero-title"><h1>{slides[slide].name.toUpperCase()}</h1></div>
      {slide===0&&<div className="depth-layer" aria-hidden="true"/>}
      <div className="hero-bottom">
        <div className="hero-copy"><h2>{slides[slide].caption}</h2><p>Private A-frame cabin stays in Sri Lanka.<br/>Two cabins. A slower pace.</p><a href="#packages" className="hero-link">Find your kind of escape <ArrowDown size={17}/></a>
        <div className="slide-controls"><button aria-label="Previous slide" onClick={()=>setSlide((slide+3)%4)}><ChevronLeft size={18}/></button>{slides.map((s,i)=><button key={i} className={i===slide?'selected':''} aria-label={`Slide ${i+1}: ${s.name}`} aria-pressed={i===slide} onClick={()=>setSlide(i)}>{String(i+1).padStart(2,'0')}</button>)}<button aria-label="Next slide" onClick={()=>setSlide((slide+1)%4)}><ChevronRight size={18}/></button><button aria-label={paused?'Play slideshow':'Pause slideshow'} onClick={()=>setPaused(!paused)}>{paused?<Play size={14}/>:<Pause size={14}/>}</button></div></div>
        <div className={`availability availability-expandable ${availabilityOpen ? 'is-open' : ''}`}
          onPointerEnter={e=>{if(e.pointerType==='mouse')setAvailabilityOpen(true);}}
          onPointerLeave={e=>{if(e.pointerType==='mouse' && !e.currentTarget.contains(document.activeElement))setAvailabilityOpen(false);}}
          onFocusCapture={e=>{if(e.target.matches(':focus-visible'))setAvailabilityOpen(true);}}
          onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node) && !e.currentTarget.matches(':hover'))setAvailabilityOpen(false);}}
          onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();availabilityToggle.current?.focus();setAvailabilityOpen(false);}}}>
          <button ref={availabilityToggle} type="button" className="availability-toggle" aria-expanded={availabilityOpen} aria-controls="availability-fields" onClick={()=>setAvailabilityOpen(open=>!open)}>
            <span className="availability-toggle-icon"><CalendarDays size={22}/></span>
            <span><strong>Plan a little escape</strong><small>{cabin} · {period==='day'?'Day retreat':'Overnight'}</small></span>
            <ChevronRight className="availability-chevron" size={20}/>
          </button>
          <div id="availability-fields" className="availability-expand-region" inert={!availabilityOpen}>
          <div className="availability-expand-inner">
          <form className="availability-form" onSubmit={e=>{e.preventDefault();const selectedDate=String(new FormData(e.currentTarget).get("arrival") || "");if(!selectedDate)return;setDate(selectedDate);setAvailability(true);}}>
          <div className="availability-heading"><h2>A date with nature.</h2><TreePine size={22}/></div><p>Find a little time for yourself.</p>
          <label>Your cabin<select value={cabin} onChange={e=>choose(e.target.value as Cabin)}><option>Bliss</option><option>Escape</option></select></label>
          <div className="form-pair"><label>Arrival date<input aria-label="Arrival date" name="arrival" type="date" value={date} required min={minimum} onInput={e=>setDate(e.currentTarget.value)} onChange={e=>{setDate(e.target.value);setAvailability(false);}}/></label><label>Your stay<select value={period} onChange={e=>{setPeriod(e.target.value as 'day'|'night');setAvailability(false);}}><option value="night">Overnight</option><option value="day">Day retreat</option></select></label></div>
          <button className="button primary" type="submit">Check availability <CalendarDays size={17}/></button>
          {availability?<div className="availability-result" role="status">Your {cabin} {period==='day'?'day retreat':'overnight stay'} on {date} is ready to enquire about. Live availability needs host confirmation. <a href="#booking">Continue to enquiry</a></div>:<span className="quiet-note">A little escape, just for you.</span>}
        </form>
          </div>
          </div>
        </div>
      </div>
      <div className="hero-foot"><span>Made for doing a little less.</span><span>Sri Lanka · Naturally yours</span></div>
    </section>
    <section className="packages section" id="packages">
      <div className="section-head reveal"><h2>Find your kind<br/>of away.</h2><div><p>Just the day, or a night under the trees.<br/>Choose your cabin. Make the time yours.</p><div className="segmented" aria-label="Stay duration"><button className={period==='day'?'active':''} onClick={()=>{setPeriod('day');setSaved(false);}}><Sun size={17}/>Day retreat</button><button className={period==='night'?'active':''} onClick={()=>{setPeriod('night');setSaved(false);}}><Moon size={17}/>Overnight</button></div></div></div>
      <div className="cabin-grid">{(Object.keys(cabins) as Cabin[]).map((name,i)=><article key={name} className={`cabin-card reveal ${cabin===name?'chosen':''}`}><div className="cabin-photo"><img src={cabins[name].image} alt={`${name} wooden A-frame cabin concept`} loading="lazy"/><span className="photo-caption">{i===0?'A quiet kind of happy.':'A world of your own.'}</span><span className="cabin-name">{name}</span></div><div className="cabin-info"><div><h3>{name} {period==='day'?'by day':'after dark'}</h3><p><Users size={15}/> 2 guests <span>·</span> {period==='day'?'10 am – 5 pm':'2 pm – 11 am'}</p></div><div className="rate"><span>LKR <strong>{money(cabins[name][period])}</strong></span><small>/ {period==='day'?'day retreat':'night'}</small></div></div><button className={`button ${cabin===name?'primary':'secondary'}`} onClick={()=>choose(name)} aria-pressed={cabin===name}>{cabin===name?<><Check size={17}/> Your selected escape</>:<>Choose {name}<ArrowUpRight size={17}/></>}</button></article>)}</div>
      <p className="sample-note">Indicative packages for this preview. Final rates and availability are confirmed by the host.</p>
    </section>
    <section id="experience" className="experience section">
      <div className="experience-photo reveal"><img src={current.image} alt={`${cabin} cabin concept in the forest`} loading="lazy"/><div><span>{cabin}</span><p>{period==='day'?'A day to switch off.':'Stay a little longer.'}</p></div></div>
      <div className="experience-copy reveal" key={`${cabin}-${period}`}><h2>Little things.<br/>Lovely memories.</h2><span className="selection-label">Your {cabin} {period==='day'?'day retreat':'overnight stay'}</span><p>{current.description}</p><div className="inclusions">{[[BedDouble,period==='night'?'Your own cosy A-frame':'A cabin, all to yourself',period==='night'?'A double bed and a slow morning.':'Your private space for the day.'],[Coffee,'A warm welcome','Welcome drinks and freshly brewed coffee.'],[Utensils,period==='night'?'Good food, slow moments':'A little afternoon bite',period==='night'?'Breakfast for two and a hot-dog snack.':'A hot-dog snack for each guest.'],[TreePine,'Room to just be','Private outdoor seating, wrapped in green.']].map(([Icon,title,desc])=>{const I=Icon as typeof Coffee;return <div key={String(title)} className="inclusion"><I size={23}/><div><h3>{String(title)}</h3><p>{String(desc)}</p></div></div>;})}</div><a className="text-link" href="#booking">Make this your escape <ArrowUpRight size={18}/></a></div>
    </section>
    <section id="moments" className="moments section"><div className="section-head reveal"><h2>No plans.<br/>Just moments.</h2><p>That first sip. The sound of the trees.<br/>The things you wish would last a little longer.</p></div><div className="moment-grid"><figure className="reveal"><img src="/images/coffee.jpg" alt="Coffee for a slow morning" loading="lazy"/><figcaption>Morning, at your own pace.</figcaption></figure><figure className="reveal"><img src="/images/hero.png" alt="An illuminated cabin surrounded by trees, concept visualization" loading="lazy"/><figcaption>A light on. The world off.</figcaption></figure><figure className="reveal"><img src="/images/forest.jpg" alt="Sunlight finding its way through the forest" loading="lazy"/><figcaption>Take the scenic way to nowhere.</figcaption></figure></div></section>
    <section id="booking" className="booking section"><div className="booking-intro reveal"><TreePine size={35}/><h2>Your out-of-office<br/>starts here.</h2><p>A day together or a night away.<br/>Let’s make a little room for it.</p><div className="booking-selection" data-ui><span>{cabin} · {period==='day'?'Day retreat':'Overnight'}</span><strong>LKR {money(current[period])}</strong><small>Sample package for {guests} guests</small></div></div><form className="booking-form reveal" onSubmit={downloadEnquiry}><h3>Plan your escape</h3><div className="form-pair"><label>Your name<input name="name" placeholder="First and last name" autoComplete="name" required/></label><label>Phone number<input name="phone" placeholder="+94" autoComplete="tel" type="tel" required/></label></div><label>Email address<input name="email" type="email" placeholder="you@example.com" autoComplete="email" required/></label><div className="form-pair"><label>Arrival date<input type="date" name="date" min={minimum} required value={date} onInput={e=>setDate(e.currentTarget.value)} onChange={e=>{setDate(e.target.value);setSaved(false);}}/></label><label>Guests<select value={guests} onChange={e=>setGuests(e.target.value)}><option value="1">1 guest</option><option value="2">2 guests</option></select></label></div><label>Anything on your mind?<textarea name="message" rows={2} placeholder="A special occasion, a question, a little request…"/></label><button className="button primary" type="submit">Prepare booking enquiry <Download size={17}/></button><p className="form-note" role="status">{saved?'Your enquiry has been downloaded. No reservation has been made. Share it with the host once contact details are available.':'Download your enquiry details. Your stay is confirmed only after the host checks availability.'}</p></form></section>
    <footer><div className="footer-top"><a className="brand" href="#home"><span className="brand-mark">Λ</span> caabana.</a><p>A little closer to nature.<br/>A little closer to yourself.</p><div><a href="#packages">Our cabins</a><a href="#experience">The experience</a><a href="#booking">Get in touch</a></div></div><div className="footer-wordmark" aria-hidden="true">caabana.</div><div className="footer-bottom"><span>© {new Date().getFullYear()} Caabana · Sri Lanka</span><span>Cabin visuals: AI concepts · Atmosphere: Unsplash</span><a href="#home">Back to the trees ↑</a></div></footer>
  </main>;
}
