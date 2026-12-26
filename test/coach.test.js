const R=require('../web/engine.js'),A=require('assert'),C=require('../web/coach.js')(s=>['You','Amos','Ruth','Esther'][s]);
let n={},good=[0,0,0],bad=[0,0,0],mx=0,seen=new Set(),ex={};const N=+process.argv[2]||40;
for(let i=0;i<N;i++){let g=R.newGame({partners:i%2?'call':'set',shortDeck:i%5===4,kittyTo:i%3?'bidder':'last',check:i%4?'take':'stay',partnerTrump:i%3>0},i%4);while(g.turn!==null){const s=g.turn,v=R.view(g,s);let m;
 if(s===0){const t=performance.now(),a=C.advise(v);mx=Math.max(mx,performance.now()-t);n[g.phase]=(n[g.phase]||0)+1;R.act(g,0,a.move);
  for(const x of [a.title,...a.lines]){A(typeof x==='string'&&x&&!/undefined|NaN|null|\[object/.test(x),x);A(/^[A-Z0-9]/.test(x),x)}
  A.equal(C.review(v,a.move,a).good>=1,true);
  // an unwise or random choice instead
  let o;if(g.phase==='play'){const ok=R.legal(g.hands[0],g.trick,g.trump);o={type:'play',card:ok[Math.floor(Math.random()*ok.length)]}}else if(g.phase==='bid')o=R.canCheck(g)&&Math.random()<.5?{type:'check'}:Math.random()<.3?{type:'pass'}:{type:'bid',amount:Math.min(200,R.minBid(g)+5*Math.floor(Math.random()*12))};
  else if(R.canAsk(g)&&i%2===0&&a.move.type!=='ask'&&Math.random()<.5)o={type:'ask'};else if(g.phase==='kitty'){const h=R.shuffle(g.hands[0].slice()),t='kryg'[i%4],un=R.deckOf(g.cfg).filter(c=>!h.includes(c));o={type:'trump',trump:t,discards:h.slice(0,5),...(R.isCall(g)?{call:un[i%un.length]}:{})}}else if(g.phase==='ask')o={type:'color',trump:'kryg'[i%4]};else if(g.phase==='show'||g.phase==='give')o={type:g.phase,card:g.hands[0][i%5]};else o={type:'redeal',yes:!a.move.yes};
  if(!(o.type==='bid'&&o.amount<R.minBid(g))){const r=C.review(v,o,a);bad[r.good]++;for(const x of [r.title,...r.lines]){A(x&&!/undefined|NaN|null|\[object/.test(x),x);A(/^[A-Z0-9]/.test(x),x)}const k=g.phase+' '+r.title;(ex[k]??=[]).push(JSON.stringify(o)+' :: '+r.lines.join(' / '))}
  (ex[g.phase+' ADVICE']??=[]).push(a.title+' :: '+a.lines.join(' / '));m=a.move}else m=R.bot(v,3);
 const b=g.tricks.length;g=R.act(g,s,m);if(g.tricks.length>b){const t=C.trick(R.view(g,0),g.tricks.at(-1));(ex.trick??=[]).push(t.title+' :: '+t.lines[0])}}}
console.log(n,'random choices judged mistake/not best/fine',bad,'slowest',mx.toFixed(0),'ms');
for(const k in ex){console.log('\n##',k);for(let j=0;j<(/ADVICE/.test(k)?6:3);j++)if(ex[k].length)console.log(' -',ex[k].splice(Math.floor(Math.random()*ex[k].length),1)[0])}
