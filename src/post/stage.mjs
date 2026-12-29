// The moving picture itself: one page that shows any plan, without knowing what it is about. A plan is words from the post and real pictures; a
// picture is only moved, enlarged, and a part of it lifted out. Nothing of a product is ever drawn here. How it looks is a list of styles, so
// that no two films in a row look the same. `cut(times)` sets when each scene begins, `at(ms)` puts the page where it is at that moment.
export const W = 1920, H = 1080
const UP = 2.5 // how far a picture may be enlarged past its own size before it turns to mush

const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
/** How long words need to be read, in seconds: two for a Chinese or Japanese character. */
export const readFor = s => Math.min(5, 1 + [...String(s ?? '')].reduce((n, c) => n + (c.codePointAt(0) > 0x2e80 ? 2 : 1), 0) * .046)

const SANS = 'InterV,Inter,"PingFang TC","Noto Sans CJK TC",sans-serif', SERIF = '"New York",ui-serif,Georgia,"Songti TC","Noto Serif CJK TC",serif'
/** The looks. `back`: what moves behind; `enter`: how things come in. The colour of light and of the strong words is taken from the product's own pictures. */
export const STYLES = {
  air: { dark: false, bg: '#fafafc', ink: '#13131a', dim: '#5b5b68', font: SANS, weight: 480, strong: 680, track: -.045, radius: 26, back: 'glow', enter: 'blur' },
  night: { dark: true, bg: '#0b0c11', ink: '#f6f6f9', dim: '#a5a7b4', font: SANS, weight: 460, strong: 640, track: -.042, radius: 22, back: 'glow', enter: 'blur' },
  paper: { dark: false, bg: '#f4efe6', ink: '#211d18', dim: '#6d6458', font: SERIF, weight: 400, strong: 600, track: -.028, radius: 14, back: 'discs', enter: 'rise' },
  grid: { dark: false, bg: '#f1f3f5', ink: '#0f1720', dim: '#56616d', font: SANS, weight: 620, strong: 760, track: -.05, radius: 10, back: 'grid', enter: 'slide' }
}

const SIDE = [800, 100, 1030, 880], OVER = [130, 290, 1660, 730], FULL = [110, 64, 1700, 952]
/** Where a picture stands: beside its words, below them when what is shown is wide, or all over when it has none. */
export const placeOf = (s, p) => { if (!s.say) return FULL; const [, , w, h] = s.box ?? [0, 0, 1, 1]; return w * p.width / (h * p.height) > 1.75 ? OVER : SIDE }
/** The same for the last picture, which stands with the name: beside it, or below it when it is wide. */
export const endPlace = (box, p) => { const [, , w, h] = box ?? [0, 0, 1, 1]; return w * p.width / (h * p.height) > 1.5 ? [260, 420, 1400, 530] : [900, 90, 910, 850] }
/** The camera: how large, and what of the picture is in the middle. The view never leaves the picture. */
export const camera = ([, , w, h], p, box) => {
  const all = Math.min(w / p.width, h / p.height, UP), [x, y, bw, bh] = box ?? [0, 0, 1, 1]
  let z = Math.min(w * .97 / (bw * p.width), h * .95 / (bh * p.height), Math.max(UP, all)); if (!box || z < all * 1.12) z = all
  const hold = (c, size, room) => { const half = Math.min(room, size * z) / 2 / z; return Math.min(size - half, Math.max(half, c)) }
  return { z, w: p.width, h: p.height, x: hold((x + bw / 2) * p.width, p.width, w), y: hold((y + bh / 2) * p.height, p.height, h) }
}
/** The part of a picture that can be seen when the camera is at this box: more than the box itself. */
export const seenBy = (box, p, say = 'x', r = placeOf({ say, box }, p)) => {
  const c = camera(r, p, box), w = Math.min(p.width, r[2] / c.z), h = Math.min(p.height, r[3] / c.z)
  return [(c.x - w / 2) / p.width, (c.y - h / 2) / p.height, w / p.width, h / p.height]
}
/** How long a scene has to be, in seconds. */
export const needOf = s => s.type === 'words' ? Math.min(3.2, .7 + (readFor(s.say) - 1) * .55) : s.type === 'pair' ? 5 : s.type === 'end' ? (s.pic === undefined ? 3 : 3.8) : Math.max(readFor(s.say) + 1.1, 1.3 + (s.tight ? 1.8 : s.box ? 1.2 : .7) + (s.lift?.length ?? 0) * .9 + (s.press ? 1.1 : 0))

/** `pics`: [{ src, width, height }]. `scenes`: { type: 'words', say, strong }, { type: 'show', pic, box, lift, press, say, strong, tight },
 *  `tight`: nothing around the box is seen once the camera is there.
 *  { type: 'pair', split: [{ pic, box }, …] } and last { type: 'end', name, what, link, early, foot, pic, box }. `font`: the letters, as a data address. */
export const stage = ({ pics, scenes, style = 'air', labels = ['Before', 'After'], font = '' }) => {
  const st = STYLES[style] ?? STYLES.air
  const plan = scenes.map(s => {
    if (s.type === 'show') { const p = pics[s.pic], r = placeOf(s, p); return { ...s, r, from: camera(r, p, null), to: { ...camera(r, p, s.box), ...s.tight && s.box ? { w: s.box[2] * p.width, h: s.box[3] * p.height, x: (s.box[0] + s.box[2] / 2) * p.width, y: (s.box[1] + s.box[3] / 2) * p.height } : {} } } }
    if (s.type === 'end' && s.pic !== undefined) { const p = pics[s.pic], r = endPlace(s.box, p); return { ...s, r, to: camera(r, p, s.box), beside: r[1] < 200 } }
    if (s.type !== 'pair') return s
    // Both equally large, side by side, or one above the other when they are wide.
    const q = s.split.map(x => { const p = pics[x.pic], b = x.box ?? [0, 0, 1, 1]; return { ...x, w: b[2] * p.width, h: b[3] * p.height, b } }), wide = q[0].w / q[0].h > 2, room = wide ? [1500, 370] : [840, 760], z = Math.min(UP, ...q.map(b => Math.min(room[0] / b.w, room[1] / b.h)))
    return { ...s, wide, z, split: q }
  })
  const say = s => { const strong = s.strong && s.say.toLowerCase().indexOf(s.strong.toLowerCase()), a = strong >= 0 && s.strong ? strong : -1; const cut = [...new Intl.Segmenter(undefined, { granularity: /[\u3040-\u30ff\u3400-\u9fff]/.test(s.say) ? 'word' : 'grapheme' }).segment(s.say)]; const out = []; let w = '', from = 0
    const push = () => { if (w.trim()) { const mid = from + w.trim().length / 2; out.push(`<i${a >= 0 && mid > a && mid < a + s.strong.length ? ' class="k"' : ''}>${e(w.trim())}</i>`) } w = '' }
    const cjk = /[\u3040-\u30ff\u3400-\u9fff]/.test(s.say)
    for (const { segment, index } of cut) { if (!w) from = index; if (/^\s+$/.test(segment)) { push(); out.push(' '); continue } w += segment; if (cjk) push() }
    push(); return out.join('') }
  const at = s => s.type === 'words' ? 'mid' : s.r === SIDE ? 'side' : 'over'
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><style>
${font ? `@font-face{font-family:InterV;src:url(${font});font-weight:100 900}` : ''}
*{box-sizing:border-box;margin:0}html,body{width:${W}px;height:${H}px;overflow:hidden;background:${st.bg}}
body{font-family:${st.font};color:${st.ink};font-weight:${st.weight};-webkit-font-smoothing:antialiased}
#back,#dots{position:absolute;inset:0;width:${W}px;height:${H}px}.disc{position:absolute;border-radius:50%}
#dots{background-image:linear-gradient(${st.ink}16 1px,transparent 1px),linear-gradient(90deg,${st.ink}16 1px,transparent 1px);background-size:80px 80px;-webkit-mask-image:radial-gradient(ellipse at 50% 45%,#000 0,transparent 78%)}
.say{position:absolute;visibility:hidden;letter-spacing:${st.track}em;line-height:1.1;text-wrap:balance}.say i{display:inline-block;font-style:normal;white-space:pre}.say .k{font-weight:${st.strong}}
.mid{left:150px;width:1620px;top:0;height:${H}px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:148px}
.side{left:110px;width:630px;top:0;height:${H}px;display:flex;align-items:center;font-size:92px}.over{left:130px;width:1660px;top:56px;height:200px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:84px}
.win{position:absolute;left:0;top:0;overflow:hidden;visibility:hidden;border-radius:${st.radius}px}.win img{position:absolute;left:0;top:0;transform-origin:0 0}.veil{position:absolute;inset:0;background:${st.bg};opacity:0}
.shade{position:absolute;left:0;top:0;visibility:hidden;border-radius:${st.radius}px;box-shadow:0 0 0 1px ${st.dark ? 'rgba(255,255,255,.24)' : 'rgba(20,20,50,.07)'},0 40px 100px rgba(${st.dark ? '0,0,0,.6' : '30,26,70,.22'})}
.lift{position:absolute;left:0;top:0;visibility:hidden;border-radius:14px;transform-origin:50% 50%}
.half{position:absolute;visibility:hidden}.half h2{font-size:52px;font-weight:${st.strong};letter-spacing:-.03em;margin-bottom:22px}.half.b h2{color:${st.dim}}.half div{overflow:hidden;border-radius:${st.radius}px;position:relative;box-shadow:0 0 0 1px rgba(120,120,140,.18),0 30px 80px rgba(20,16,50,.22)}.half img{position:absolute;left:0;top:0;transform-origin:0 0}
#cur{position:absolute;left:0;top:0;width:64px;height:64px;visibility:hidden;filter:drop-shadow(0 5px 8px rgba(0,0,0,.3))}#tap{position:absolute;left:0;top:0;width:120px;height:120px;border-radius:50%;border:5px solid ${st.ink};visibility:hidden}
.end{position:absolute;left:120px;width:1680px;text-align:center;line-height:1.2;visibility:hidden;letter-spacing:-.02em}#name{font-size:150px;font-weight:${st.strong};letter-spacing:${st.track}em;line-height:1.1}#what{font-size:58px}#link{font-size:52px;color:${st.dim}}#early{font-size:46px;font-weight:${st.strong}}#foot,#credit{font-size:27px;color:${st.dim};letter-spacing:0}
.end.by{left:110px;width:730px;text-align:left}
#grain{position:absolute;inset:0;width:${W}px;height:${H}px;opacity:.05;mix-blend-mode:${st.dark ? 'screen' : 'multiply'};pointer-events:none}
</style><canvas id="back" width="480" height="270"></canvas><canvas id="grain" width="480" height="270"></canvas>${st.back === 'grid' ? '<div id="dots"></div>' : ''}${st.back === 'discs' ? '<div class="disc"></div><div class="disc"></div>' : ''}
${plan.map((s, i) => s.type === 'show' ? `<div class="shade" data-i="${i}"></div><div class="win" data-i="${i}"><img src="${pics[s.pic].src}" width="${pics[s.pic].width}" height="${pics[s.pic].height}"><div class="veil"></div></div>` : s.type === 'pair' ? s.split.map((x, k) => { const p = pics[x.pic], w = x.w * s.z, h = x.h * s.z, left = s.wide ? (W - w) / 2 : k ? W / 2 + 30 : W / 2 - 30 - w, top = s.wide ? 60 + k * 510 : (H - h - 84) / 2; return `<div class="half ${k ? 'a' : 'b'}" data-i="${i}" style="left:${left}px;top:${top}px;width:${w}px"><h2>${e(labels[k])}</h2><div style="height:${h}px"><img src="${p.src}" width="${p.width}" height="${p.height}" style="transform:translate(${-x.b[0] * p.width * s.z}px,${-x.b[1] * p.height * s.z}px) scale(${s.z})"></div></div>` }).join('') : '').join('')}
<div id="lifts"></div>${plan.map((s, i) => s.say ? `<div class="say ${at(s)}" data-i="${i}"><p>${say(s)}</p></div>` : '').join('')}
${plan.at(-1).type === 'end' ? (x => `<div class="shade" id="under"></div><div class="win" id="last">${x.pic === undefined ? '' : `<img src="${pics[x.pic].src}" width="${pics[x.pic].width}" height="${pics[x.pic].height}">`}</div><div class="end${x.beside ? ' by' : ''}" id="name">${e(x.name)}</div><div class="end${x.beside ? ' by' : ''}" id="what">${e(x.what)}</div><div class="end${x.beside ? ' by' : ''}" id="link">${e(x.link)}</div><div class="end${x.beside ? ' by' : ''}" id="early">${e(x.early)}</div><div class="end" id="foot">${e(x.foot)}</div><div class="end" id="credit"></div>`)(plan.at(-1)) : ''}
<div id="tap"></div><svg id="cur" viewBox="0 0 32 32"><path d="M7 3.5v21.2l5.2-4.9 3.3 7.7 3.9-1.7-3.3-7.5h7.3z" fill="#111" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/></svg>
<script>
const P=${JSON.stringify(plan).replace(/</g, '\\u003c')},SIZE=${JSON.stringify(pics.map(p => [p.width, p.height]))},ST=${JSON.stringify({ dark: st.dark, bg: st.bg, back: st.back, enter: st.enter })},VW=${W},VH=${H}
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],by=(s,i)=>$(s+'[data-i="'+i+'"]')
const clamp=x=>Math.min(1,Math.max(0,x)),mix=(a,b,k)=>a+(b-a)*k,out=x=>1-Math.pow(1-x,4),io=x=>x<.5?8*x*x*x*x:1-Math.pow(-2*x+2,4)/2,soft=x=>x*x*(3-2*x),seg=(t,a,d,f=out)=>f(clamp((t-a)/d))
const spring=x=>x<=0?0:1-Math.exp(-7.2*x)*(Math.cos(9.4*x)+.76*Math.sin(9.4*x))
const wins=P.map((s,i)=>s.type==='show'?by('.win',i):null),shades=P.map((s,i)=>s.type==='show'?by('.shade',i):null),says=P.map((s,i)=>s.say?by('.say',i):null)
// The colour of the light is the strongest one in the product's own pictures.
let hue=null
const px=[...new Set([...wins.filter(Boolean).map(w=>w.firstChild),$('#last img')].filter(Boolean))].map((im,k)=>{if(!im.naturalWidth)return null;const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);return{im,c,g}})
{const bins=Array.from({length:24},()=>[0,0]),small=document.createElement('canvas');small.width=64;small.height=40;const g=small.getContext('2d',{willReadFrequently:true});for(const p of px)if(p){g.drawImage(p.c,0,0,64,40);const d=g.getImageData(0,0,64,40).data;for(let i=0;i<d.length;i+=4){const[r,v,b]=[d[i],d[i+1],d[i+2]],mx=Math.max(r,v,b),mn=Math.min(r,v,b),s=mx?(mx-mn)/mx:0;if(s<.28||mx<70)continue;const h=(mx===r?((v-b)/(mx-mn)+6)%6:mx===v?(b-r)/(mx-mn)+2:(r-v)/(mx-mn)+4)*60,n=Math.floor(h/15)%24;bins[n][0]+=s*mx;bins[n][1]+=h*s*mx}}
 const best=bins.reduce((a,b)=>b[0]>a[0]?b:a);hue=best[0]>3e3?best[1]/best[0]:ST.back==='discs'?24:232}
const tint=(h,s,l,a)=>'hsla('+((hue+h+360)%360)+','+s+'%,'+l+'%,'+a+')',ACC='hsl('+hue+','+(ST.dark?'82%,72%':'70%,42%')+')'
$$('.say .k').forEach(x=>x.dataset.k=1)
// The AI points at a part only roughly. Its edges are moved to the nearest empty line around it; where there is none, the part is not lifted out, for words would be cut.
const snap=(p,[x,y,w,h])=>{const W=p.c.width,H=p.c.height,d=p.g.getImageData(0,0,W,H).data;let l=Math.round(x*W),t=Math.round(y*H),r=Math.round((x+w)*W),b=Math.round((y+h)*H)
 const calm=(a,z,f)=>{let lo=255,hi=0;for(let i=a;i<z;i+=1){const q=f(i)*4,v=.3*d[q]+.59*d[q+1]+.11*d[q+2];if(v<lo)lo=v;if(v>hi)hi=v;if(hi-lo>16)return false}return true}
 const row=y=>calm(Math.max(0,l),Math.min(W,r),x=>y*W+x),col=x=>calm(Math.max(0,t),Math.min(H,b),y=>y*W+x)
 const move=(v,dir,max,room,ok)=>{for(let k=0;k<=room;k++)for(const s of k&&k<room/3?[dir,-dir]:[dir]){const n=v+s*k;if(n<=0)return 0;if(n>=max-1)return max;if(ok(n))return n}return null}
 const ry=Math.max(12,h*H*.45),rx=Math.max(16,w*W*.12);t=move(t,-1,H,ry,row);b=t===null?null:move(b,1,H,ry,row);if(t===null||b===null)return null;l=move(l,-1,W,rx,col);r=l===null?null:move(r,1,W,rx,col);if(l===null||r===null||r-l<14||b-t<14)return null;return[l,t,r-l,b-t]}
const LIGHT='brightness(1.22) contrast(1.06)' // a dark screen is made a little lighter, or a phone shows nothing of it
const pxOf=im=>px.find(p=>p&&p.im===im)??px.find(p=>p&&p.im.src===im.src)
// No word is cut by the edge of what is shown. The camera sees more than the part it goes to, so each edge is moved to the nearest line that goes through the
// least of what is written there and just outside, so that it never runs between two words of a line: a little out, or in, never into a part that is lifted out, and a hair at most
// into the part itself; only below, where a list goes on, a row that is not all there may go,
// also one that the product itself shows only the tops of: a last line much lower than the others. What is left then fills the place again.
const trim=(s,p)=>{if(!p||!s.box)return;const W=p.c.width,H=p.c.height,d=p.g.getImageData(0,0,W,H).data,c=s.to,ww=Math.min(W,c.w,s.r[2]/c.z),wh=Math.min(H,c.h,s.r[3]/c.z),mid=(v,h,all)=>Math.min(all-h/2,Math.max(h/2,v)),x0=mid(c.x,ww,W)-ww/2,y0=mid(c.y,wh,H)-wh/2
 const e=[x0,y0,x0+ww,y0+wh].map(Math.round),b=[s.box[0]*W,s.box[1]*H,(s.box[0]+s.box[2])*W,(s.box[1]+s.box[3])*H],up=(s.lift??[]).map(([x,y,w,h])=>[x*W-3,y*H-3,(x+w)*W+3,(y+h)*H+3]),lum=q=>.3*d[q*4]+.59*d[q*4+1]+.11*d[q*4+2]
 const crossed=(k,v)=>{let n=0,was=null;const flat=k%2,[a,z]=flat?[e[0],e[2]]:[e[1],e[3]];for(let i=Math.max(0,a);i<Math.min(flat?W:H,z);i++){const l=lum(flat?v*W+i:i*W+v);if(was!==null&&Math.abs(l-was)>36)n++;was=l}return n}
 // The lines of writing between two heights, and which of them is only the tops of one: much lower than the others, but as wide (the tail of a g is not).
 const lines=(a,z)=>{const l=[];let h=0,m=0;for(let y=a;y<=z+1;y++){const n=y>z?0:crossed(1,y);if(n>5){h++;m=Math.max(m,n)}else if(h){l.push({y:y-h,h,m});h=m=0}}return l},half=(x,l)=>x.h<l.map(q=>q.h).sort((a,b)=>a-b)[l.length>>1]*.6&&x.m>9
 for(let round=0;round<2;round++)for(const k of[1,3,0,2]){const all=k%2?H:W,dir=k<2?1:-1,out=e[k];if(k<2?out<=1:out>=all-1)continue;const size=k%2?b[3]-b[1]:b[2]-b[0],lim=up.map(u=>u[k]);let inn=b[k]+dir*size*(k===3?.25:.07);if(lim.length)inn=k<2?Math.min(inn,...lim):Math.max(inn,...lim);const room=s.tight?size*.05:Math.min(28,size*.06),far=Math.max(room,dir*(inn-out))
  let best=null;for(let i=0;i<=2*far;i++){const o=i%2?-(i+1)/2:i/2,v=out+dir*o;if(o<-room||(k<2?v>inn:v<inn)&&o>0||v<0||v>all)continue;let n=0;for(const o of k?[0,4,8,12]:[-8,-4,0,4,8,12])n+=crossed(k,Math.min(all-1,Math.max(0,v-dir*o)))*(o?1:6);if(!best||n<best.n)best={n,v};if(!n)break}if(best)e[k]=best.v
  if(k===3){const y0=Math.max(0,e[1]),l=lines(y0,Math.min(H-1,e[3])),last=l.pop();if(l.length>1&&half(last,l)){const low=Math.max(y0,b[1]+size*.45,...lim);let v=last.y-1;for(let q=v;q>=low;q--)if([0,3,6].every(o=>crossed(3,Math.min(last.y-1,q+o))<3)){v=q;break}if(v>=low)e[3]=v}}}
 {const l=lines(0,H-1);s.half=l.length>2&&l.some(x=>half(x,l))}
 const w=e[2]-e[0],h=e[3]-e[1];if(w<40||h<30)return;s.to={z:Math.max(Math.min(c.z,s.r[2]/w,s.r[3]/h),Math.min(s.r[2]*.97/w,s.r[3]*.95/h,${UP})),w,h,x:e[0]+w/2,y:e[1]+h/2}}
P.forEach((s,i)=>{if(s.to&&s.box)trim(s,pxOf(s.type==='end'?$('#last img'):wins[i].firstChild))})
// The same picture a second time: the user has seen all of it, so the scene opens where it is going. A camera on its way over the picture would cut words.
// So does one whose own screen shows only the tops of a row somewhere: seen whole, it would have a cut word in it.
P.forEach((s,i)=>{if(s.type==='show'&&s.box&&(s.half||i&&P[i-1].type==='show'&&P[i-1].pic===s.pic))s.from={...s.to,z:s.to.z*.97}})
const lifts=[]
P.forEach((s,i)=>{if(s.type!=='show')return;const im=wins[i].firstChild,p=pxOf(im);s.up=[];if(!p)return;if(p.dim===undefined){const c=document.createElement('canvas');c.width=c.height=8;const g=c.getContext('2d');g.drawImage(p.c,0,0,8,8);const d=g.getImageData(0,0,8,8).data;let n=0;for(let i=0;i<256;i+=4)n+=d[i]+d[i+1]+d[i+2];p.dim=n/192<110}if(p.dim){wins[i].lastChild.style.background='#06070a';im.style.filter=LIGHT}s.veil=p.dim?.4:.45;for(const b of s.lift??[]){const q=snap(p,b);if(!q)continue;const c=document.createElement('canvas');c.className='lift';c.width=q[2];c.height=q[3];const g=c.getContext('2d');if(p.dim)g.filter=LIGHT;g.drawImage(p.c,q[0],q[1],q[2],q[3],0,0,q[2],q[3]);$('#lifts').append(c);s.up.push({q,c})}})
// Every heading is made to fit its place before anything is shown; one that cannot be is a fault.
const FIT={mid:[148,84,760],side:[92,56,800],over:[84,54,196]},kind=w=>Object.keys(FIT).find(k=>w.classList.contains(k)),big=w=>w.firstChild.offsetHeight>FIT[kind(w)][2]||w.firstChild.scrollWidth>w.clientWidth||[...w.querySelectorAll('i')].some(x=>x.offsetWidth>w.clientWidth)
window.fitted=document.fonts.ready.then(()=>{for(const w of says)if(w)for(let n=FIT[kind(w)][0];n>=FIT[kind(w)][1];n-=2){w.style.fontSize=n+'px';if(!big(w))break}
 const L=P.at(-1),side=!!L?.beside,over=L?.pic!==undefined&&!side
 for(const[id,n,min]of[['#name',side?140:over?120:150,64],['#what',side?56:over?46:58,34],['#link',side?40:over?36:52,26],['#early',46,34],['#foot',27,20]]){const x=$(id),own=x?.classList.contains('by');if(x)for(let k=n;k>=min;k-=2){x.style.fontSize=k+'px';const r=document.createRange();r.selectNodeContents(x);if(r.getBoundingClientRect().width<(own?726:1640)&&x.offsetHeight<k*(own&&id==='#what'?3.8:1.7))break}}
 const tall=['#name','#what','#link','#early'].map($).filter(x=>x?.textContent).reduce((n,x)=>n+x.offsetHeight+24,0);let y=side?Math.max(80,(940-tall)/2):over?Math.max(40,(410-tall)/2):300;for(const[id,gap]of[['#name',24],['#what',24],['#link',24],['#early',0]]){const x=$(id);if(x&&x.textContent){x.style.top=y+'px';y+=x.offsetHeight+gap}}if($('#foot')){$('#foot').style.top='990px';$('#credit').style.top='1028px'}return 1})
let T=P.map((_,i)=>i*4),Z=P.length*4,GROW=[]
window.cut=(t,credit='')=>{T=t.at;Z=t.end;if($('#credit'))$('#credit').textContent=credit;window.total=Z*1000;at(0);return fitted}
const endOf=i=>i+1<P.length?T[i+1]:Z
const press=i=>P[i].press&&P[i+1]?.type==='show'?endOf(i)-.34:null
// When each part comes up: after the camera has come to rest, one after the other, evenly over what is left.
const liftAt=(i,k)=>{const s=P[i],a=T[i]+(s.tight?2:s.box&&s.to.z>s.from.z*1.1?1.45:.95),z=(press(i)??endOf(i))-(s.press?1:.5);return a+k*Math.min(1.3,(z-a)/s.up.length)}
window.events=()=>{const l=[];P.forEach((s,i)=>{if(i)l.push({at:T[i],sound:'turn'});if(s.type==='show'){(s.up??[]).forEach((_,k)=>l.push({at:liftAt(i,k),sound:'lift'}));if(press(i))l.push({at:press(i),sound:'click'})}if(s.type==='pair')l.push({at:T[i]+1.7,sound:'rise'})});return l}
window.faults=()=>[...says.flatMap((w,i)=>w&&big(w)?['words cut off in scene '+(i+1)]:[]),...$$('.end').filter(x=>x.scrollWidth>x.clientWidth).map(()=>'words cut off in the last scene'),...$$('img').flatMap(p=>!p.complete||!p.naturalWidth?['the picture of scene '+(1+Number(p.closest('[data-i]')?.dataset.i??P.length-1))+' is missing']:[]),...T.some((t,i)=>endOf(i)-t<.6)?['a scene has no time']:[]]
/** A moment of each scene at which all of it stands. */
window.rests=()=>P.map((s,i)=>1000*(s.type==='show'&&s.up?.length?Math.min(endOf(i)-.55,liftAt(i,0)+.6):mix(T[i],endOf(i),s.type==='pair'?.8:.66)))
const see=(el,v)=>{el.style.visibility=v>.004?'visible':'hidden';el.style.opacity=v}
const enter=(k,y=70)=>ST.enter==='blur'?{o:k,f:(1-k)*20,x:0,y:(1-k)*y,z:mix(.965,1,k)}:ST.enter==='rise'?{o:clamp(k*1.6),f:0,x:0,y:(1-k)*y*1.7,z:1}:{o:clamp(k*2),f:0,x:(1-k)*150,y:0,z:1}
const B=$('#back').getContext('2d')
{const c=$('#grain').getContext('2d'),d=c.createImageData(480,270);let r=7;for(let i=0;i<d.data.length;i+=4){r=(r*16807)%2147483647;d.data[i]=d.data[i+1]=d.data[i+2]=r%256;d.data[i+3]=255}c.putImageData(d,0,0)}
const ground=t=>{B.globalAlpha=1;B.fillStyle=ST.bg;B.fillRect(0,0,480,270);const blob=(x,y,r,c)=>{const g=B.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,c(1));g.addColorStop(.5,c(.42));g.addColorStop(1,c(0));B.fillStyle=g;B.fillRect(0,0,480,270)}
 if(ST.back==='glow'){const a=ST.dark?.34:.3;blob(400+38*Math.sin(t*.21),30+26*Math.cos(t*.17),250,k=>tint(0,82,ST.dark?48:72,a*k));blob(60+44*Math.cos(t*.15),250+22*Math.sin(t*.23),230,k=>tint(38,78,ST.dark?42:76,a*.85*k));blob(250+60*Math.sin(t*.12+2),150,170,k=>tint(-34,70,ST.dark?36:80,a*.5*k))}
 if(ST.back==='grid'){blob(240+90*Math.sin(t*.16),120+40*Math.cos(t*.2),230,k=>tint(0,86,66,.26*k));$('#dots').style.backgroundPosition=(-t*9)+'px '+(-t*5)+'px'}
 if(ST.back==='discs')$$('.disc').forEach((d,i)=>{const r=i?900:1180;Object.assign(d.style,{width:r+'px',height:r+'px',left:(i?-260+30*Math.sin(t*.2):1050-24*t*.5)+'px',top:(i?520:-520+20*Math.sin(t*.16))+'px',background:tint(i?30:0,i?58:52,i?84:82,.55)})})}
const lerp=(a,b,k)=>{const z=a.z*Math.pow(b.z/a.z,k),q=Math.abs(b.z-a.z)<1e-6?k:(1/a.z-1/z)/(1/a.z-1/b.z);return{z,w:mix(a.w,b.w,q),h:mix(a.h,b.h,q),x:mix(a.x,b.x,q),y:mix(a.y,b.y,q)}}
// Where the camera of a scene is, and the place the picture stands in.
// A list is seen whole before its first rows are.
const cam=(i,t)=>{const s=P[i],go=s.tight?.95:.5,k=s.box?seg(t,T[i]+go,1,io):0,c=lerp(s.from,s.box?s.to:s.from,k),slow=1+.018*clamp((t-T[i])/(endOf(i)-T[i]));return{...c,z:c.z*slow,r:s.r}}
const mapAt=(i,t)=>stand(cam(i,t),SIZE[P[i].pic]),stand=(c,[pw,ph])=>{const ww=Math.min(c.r[2],c.w*c.z),wh=Math.min(c.r[3],c.h*c.z),hx=ww/2/c.z,hy=wh/2/c.z,x=Math.min(pw-hx,Math.max(hx,c.x)),y=Math.min(ph-hy,Math.max(hy,c.y)),cx=c.r[0]+c.r[2]/2,cy=c.r[1]+c.r[3]/2;return{z:c.z,ww,wh,left:cx-ww/2,top:cy-wh/2,ox:-(x-hx)*c.z,oy:-(y-hy)*c.z}}
// A line of words is lit where it stands: made larger it would lie over the words beside it.
window.at=ms=>{const t=ms/1000,i=Math.max(0,T.findLastIndex(x=>t>=x));ground(t);$('#cur').style.visibility=$('#tap').style.visibility='hidden'
 P.forEach((s,n)=>{const on=n===i,a=T[n],z=endOf(n),gone=n===P.length-1?0:seg(t,z-.2,.2,x=>x*x)
  if(says[n]){const w=says[n],live=on&&gone<1;w.style.visibility=live?'visible':'hidden';if(live){[...w.querySelectorAll('i')].forEach((x,k)=>{const q=n?seg(t,a+.02+k*.035,.45):1,v=enter(q,46);x.style.opacity=v.o*(1-gone);x.style.filter=v.f+gone*14>.2?'blur('+(v.f+gone*14).toFixed(2)+'px)':'none';x.style.transform='translate('+v.x.toFixed(2)+'px,'+(v.y-gone*26).toFixed(2)+'px)';if(x.dataset.k)x.style.color='color-mix(in srgb,'+ACC+' '+(100*seg(t,a+.35,.5,soft)).toFixed(0)+'%,currentcolor)'});if(s.type==='words')w.firstChild.style.transform='scale('+(1+.012*(t-a)).toFixed(4)+')'}}
  if(s.type==='show'){const live=on||false,w=wins[n],sh=shades[n],leave=gone;if(!live){w.style.visibility=sh.style.visibility='hidden';s.up.forEach(u=>u.c.style.visibility='hidden');return}
   const k=seg(t,a,.5),v=enter(k,110),m=mapAt(n,t),zz=v.z*(1+.03*leave),o=v.o*(1-leave),f=v.f+leave*18,tr='translate('+(m.left+v.x).toFixed(2)+'px,'+(m.top+v.y-leave*30).toFixed(2)+'px) scale('+zz.toFixed(4)+')'
   for(const x of[w,sh]){see(x,o);Object.assign(x.style,{width:m.ww.toFixed(2)+'px',height:m.wh.toFixed(2)+'px',transform:tr,filter:f>.2?'blur('+f.toFixed(1)+'px)':'none'})}
   w.firstChild.style.transform='translate('+m.ox.toFixed(2)+'px,'+m.oy.toFixed(2)+'px) scale('+m.z.toFixed(5)+')'
   const ups=s.up.map((_,q)=>liftAt(n,q)),veil=ups.length?seg(t,ups[0]-.05,.4,soft):0;w.lastChild.style.opacity=s.veil*veil
   s.up.forEach((u,q)=>{const last=q===s.up.length-1,g=spring(t-ups[q]),down=last?0:seg(t,ups[q+1]-.06,.4,soft),vis=t>=ups[q]-.02;const[x,y,cw,ch]=u.q;see(u.c,vis?clamp((t-ups[q])/.1)*(1-leave)*mix(1,.86,down):0);if(!vis)return
    const h=g*(1-down),tiny=cw/ch<1.7&&cw*m.z<150,grow=tiny?Math.min(.8,60/(cw*m.z)):ch*m.z<130?0:Math.min(.1,70/(cw*m.z));Object.assign(u.c.style,{width:cw*m.z+'px',height:ch*m.z+'px',filter:leave>0?'blur('+leave*18+'px)':'none',boxShadow:'0 0 0 '+(4*clamp(h)).toFixed(1)+'px '+ACC+',0 '+22*h+'px '+58*h+'px rgba(20,14,50,'+(ST.dark?.7:.3)*clamp(h)+')',transform:'translate('+(m.left+m.ox+x*m.z)+'px,'+(m.top+m.oy+y*m.z-leave*30)+'px) scale('+(1+grow*h)+')',zIndex:Math.round(h*5)})})
   const c=press(n);if(c&&t>c-1.05){const[x,y,bw,bh]=s.press,[pw,ph]=SIZE[s.pic],tx=m.left+m.ox+(x+bw*.6)*pw*m.z,ty=m.top+m.oy+(y+bh*.62)*ph*m.z,q=seg(t,c-1.05,.85,io),dn=Math.max(0,1-Math.abs(t-c)/.11),cur=$('#cur');see(cur,seg(t,c-1.05,.2));cur.style.transform='translate('+(mix(VW-260,tx,q)-14)+'px,'+(mix(VH+40,ty,q)-7)+'px) scale('+(1-.16*dn)+')';const r=(t-c)/.34;if(r>0&&r<1){see($('#tap'),(1-r)*.5);$('#tap').style.transform='translate('+(tx-60)+'px,'+(ty-60)+'px) scale('+(.25+out(r)*.85)+')'}}}
  if(s.type==='pair')$$('.half[data-i="'+n+'"]').forEach((x,q)=>{if(!on){x.style.visibility='hidden';return}const v=enter(seg(t,a+(q?1.65:.05),.8),90);see(x,v.o*(1-gone)*(q?1:mix(1,.62,seg(t,a+1.8,.6,soft))));x.style.filter=v.f+gone*16>.2?'blur('+(v.f+gone*16)+'px)':'none';x.style.transform='translate('+v.x+'px,'+(v.y-gone*26)+'px) scale('+v.z+')'})
  if(s.type==='end'){['#name','#what','#link','#early','#foot','#credit'].forEach((id,q)=>{const x=$(id),v=enter(on?seg(t,a+.02+q*.1,.5):0,44);see(x,on?v.o:0);x.style.filter=v.f>.2?'blur('+v.f.toFixed(1)+'px)':'none';x.style.transform='translate('+v.x+'px,'+v.y+'px)'})
   const w=$('#last'),u=$('#under');if(s.pic!==undefined&&on){const v=enter(seg(t,a,.55),90),m=stand({...s.to,z:s.to.z*(1+.02*clamp((t-a)/(z-a))),r:s.r},SIZE[s.pic]);for(const x of[w,u]){see(x,v.o);Object.assign(x.style,{width:m.ww.toFixed(2)+'px',height:m.wh.toFixed(2)+'px',transform:'translate('+(m.left+v.x).toFixed(2)+'px,'+(m.top+v.y).toFixed(2)+'px) scale('+v.z.toFixed(4)+')',filter:v.f>.2?'blur('+v.f.toFixed(1)+'px)':'none'})}w.firstChild.style.transform='translate('+m.ox.toFixed(2)+'px,'+m.oy.toFixed(2)+'px) scale('+m.z.toFixed(5)+')';if(pxOf(w.firstChild)?.dim)w.firstChild.style.filter=LIGHT}else w.style.visibility=u.style.visibility='hidden'}
 })
 return 1}
</script>`
  return { html, plan }
}

/** One picture at its own size with plain bars over private words. `bars`: boxes, parts of the picture from 0 to 1. Each bar is solid, and takes the
 *  colour that is most common right around it, a shade off, so that it does not catch the eye; nothing of what lies under it is used for that. */
export const covered = ({ src, width, height }, bars = []) => `<!doctype html><meta charset="utf-8"><style>*{margin:0}html{overflow:hidden}body{position:relative;width:${width}px;height:${height}px}img{display:block}b{position:absolute;border-radius:6px;background:#8b8f98}</style><img src="${src}" width="${width}" height="${height}">${bars.map(([x, y, w, h]) => `<b style="left:${x * width - 8}px;top:${y * height - 5}px;width:${w * width + 16}px;height:${h * height + 10}px"></b>`).join('')}${bars.length ? `<script>window.toned=document.images[0].decode().then(()=>{const im=document.images[0],c=document.createElement('canvas');c.width=${width};c.height=${height};const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0,c.width,c.height);const all=g.getImageData(0,0,c.width,c.height).data
for(const b of document.querySelectorAll('b')){const l=b.offsetLeft,t=b.offsetTop,w=b.offsetWidth,h=b.offsetHeight,n=new Map(),see=(x,y)=>{if(x<0||y<0||x>=c.width||y>=c.height)return;const q=(y*c.width+x)*4,k=[all[q],all[q+1],all[q+2]].map(v=>v>>3).join();n.set(k,(n.get(k)??0)+1)}
for(let k=2;k<6;k++){for(let x=l-k;x<l+w+k;x++){see(x,t-k);see(x,t+h+k)}for(let y=t-k;y<t+h+k;y++){see(l-k,y);see(l+w+k,y)}}
if(!n.size)continue;const v=[...n].reduce((a,z)=>z[1]>a[1]?z:a)[0].split(',').map(x=>x*8+4),to=v[0]+v[1]+v[2]>384?-14:16;b.style.background='rgb('+v.map(x=>Math.min(255,Math.max(0,x+to))).join()+')'}}).catch(()=>{})</script>` : ''}`
/** Only a part of a picture, from this point on; how much of it is how large the page is. */
export const part = ({ src, width, height }, x, y) => `<!doctype html><meta charset="utf-8"><style>*{margin:0}html,body{overflow:hidden}img{display:block;position:absolute;left:${-x}px;top:${-y}px}</style><img src="${src}" width="${width}" height="${height}">`
