const R=require('../web/engine.js'),A=require('assert');
A.equal(R.DECK.length,45);A.equal(R.sum(R.DECK),180);
// who takes the hand
const w=(cs,t,c={})=>R.winning(cs.map((card,seat)=>({seat,card})),t,{...R.DEFAULTS,...c}).seat;
A.equal(w(['r14','r1','r13','k14'],'g'),1);A.equal(w(['r14','r1','g5','r13'],'g'),2);
A.equal(w(['g10','bird','g9','r1'],'g'),1);A.equal(w(['g10','bird','g11','r1'],'g'),2);
A.equal(w(['g14','bird','g11','r1'],'g',{birdRank:'high'}),1);A.equal(w(['g5','bird','g6','r1'],'g',{birdRank:'low'}),2);
A.equal(w(['g7','bird','r12','r10'],'g',{birdRank:undefined}),1);   // a game saved without this rule
// following
A.deepEqual(R.legal(['bird','r5','k6'],[{seat:0,card:'r9'}],'g'),['r5']);
A.deepEqual(R.legal(['bird','r5','g6'],[{seat:0,card:'g9'}],'g'),['bird','g6']);
A.deepEqual(R.legal(['bird','r5'],[{seat:0,card:'bird'}],'r'),['bird','r5']);
// bidding
let g=R.newGame({redeal:{on:false}},3);A.equal(g.turn,0);A.equal(g.hands[0].length,10);A.equal(g.kitty.length,5);
A.throws(()=>R.act(g,0,{type:'bid',amount:143}));A.throws(()=>R.act(g,1,{type:'pass'}));
let h=R.act(g,0,{type:'bid',amount:0});A.throws(()=>R.act(h,1,{type:'bid',amount:0}));
h=R.act(h,1,{type:'bid',amount:150});h=R.act(h,2,{type:'pass'});h=R.act(h,3,{type:'pass'});A.equal(h.turn,0);h=R.act(h,0,{type:'pass'});
A.equal(h.phase,'kitty');A.equal(h.turn,1);A.equal(h.hands[1].length,15);
A.throws(()=>R.act(h,1,{type:'trump',trump:'r',discards:h.hands[1].slice(0,4)}));
h=R.act(g,0,{type:'bid',amount:200});A.equal(h.phase,'kitty');
h=g;for(let i=0;i<4;i++)h=R.act(h,i,{type:'pass'});A.equal(h.phase,'passedOut');h=R.act(h,0,{type:'nextRound'});A.equal(h.dealer,0);A.equal(h.turn,1);
// full games
function run(n,lv){let first=0;let win=[0,0],bids=[],opens=[],made=0,rounds=0,po=0,ms=0,mv=0;for(let i=0;i<n;i++){let g=R.newGame({},i%4);
 while(g.phase!=='gameOver'){if(g.turn===null){if(g.phase==='passedOut')po++;g=R.act(g,0,{type:'nextRound'});continue}
  const s=g.turn,v=R.view(g,s);A(v.hands.filter(Boolean).length===1&&!v.kitty);if(v.high?.seat!==s)A(!v.discards);
  const before=g.scores.slice(),t=Date.now();const m=R.bot(v,lv[s%2]);ms=Math.max(ms,Date.now()-t);if(g.phase==='bid'&&!g.high&&m.type==='bid')opens.push(m.amount);
  g=R.act(g,s,m);if(g.result&&g.turn===null){rounds++;const r=g.result;if(!r.moon)A.equal(r.got[0]+r.got[1],200);const b=r.bidder%2;made+=r.made;bids.push(r.bid);
   A.equal(g.scores[b],before[b]+(r.moon?(r.made?400:-400):r.got[b]>=r.bid?r.got[b]:-r.bid));A.equal(g.scores[1-b],before[1-b]+r.got[1-b])}}
 win[g.winner]++}
 const c={};bids.forEach(b=>c[b]=(c[b]||0)+1);const o={};opens.forEach(b=>o[b]=(o[b]||0)+1);
 console.log(lv.join(' v '),{win,rounds,made:(made/rounds).toFixed(2),passedOut:po,slowestMoveMs:ms});console.log(' winning bids',JSON.stringify(c),'opening',JSON.stringify(o))}
// taking the rest: whenever it is allowed, the claimer must win every hand against any defence
{let claims=0,left={},rounds=0;for(let i=0;i<600;i++){let g=R.newGame({birdRank:['mid','high','low'][i%3]},i%4);
 while(g.turn!==null){const s=g.turn,v=R.view(g,s);
  if(R.canClaim(v)){claims++;left[v.counts[s]]=(left[v.counts[s]]||0)+1;
   for(let k=0;k<12;k++){let h=g;while(h.turn!==null){const S=c=>R.suit(c,h.trump),hand=h.hands[h.turn];let c;
     if(h.turn===s){A.equal(h.trick.length,0);c=hand[Math.floor(Math.random()*hand.length)]}
     else{const ok=R.legal(hand,h.trick,h.trump).sort((a,b)=>R.rank(a,h.cfg)-R.rank(b,h.cfg));c=k?ok[Math.floor(Math.random()*ok.length)]:ok[0]}
     h=R.act(h,h.turn,{type:'play',card:c});if(!h.trick.length)A.equal(h.tricks.at(-1).winner,s)}
    const q=R.act(g,s,{type:'claim'});A.deepEqual(q.result.got,h.result.got);A.deepEqual(q.scores,h.scores)}}
  else if(g.phase==='play')A.throws(()=>R.act(g,s,{type:'claim'}));
  g=R.act(g,s,R.bot(v,2))}if(g.result)rounds++}
 console.log('claims possible',claims,'in',rounds,'rounds; by cards left',JSON.stringify(left))}
// arranging and where cards come from
{let g=R.newGame({redeal:{on:false}},3);const o=g.hands[2].slice().reverse();g=R.act(g,2,{type:'arrange',hand:o});A.deepEqual(g.hands[2],o);A.throws(()=>R.act(g,2,{type:'arrange',hand:g.hands[1]}));
 const h=R.habit('Ruth',5);A.deepEqual(h,R.habit('Ruth',5));A.deepEqual(R.tidy(R.tidy(o,h),h),R.tidy(o,h));
 for(const l of [1,2,3,4,5])console.log(l,['Amos','Ruth','Esther'].map(n=>{const x=R.habit(n,l);return n+' '+(x.loose?'unorganized':x.colors.join('')+(x.highLeft?' high-left':' low-left'))}).join(' | '));
 let z=0;for(let i=0;i<2000;i++)z+=R.habit('n'+i,5).loose;console.log('unorganized share',z/2000)}
// reading hands: sorted plays point to the right habit, unsorted ones to no order, and it carries to the next round
{const how=R.habit('Ruth',5);let g=R.newGame();const top=a=>a.indexOf(Math.max(...a));let sorted=0,loose=0;
 for(const mode of [0,1]){g=R.newGame();for(let r=0;r<4||!g.reads;r++){const fix=()=>{for(let s=0;s<4;s++)g=R.act(g,s,{type:'arrange',hand:mode?R.shuffle(g.hands[s].slice()):R.tidy(g.hands[s],how)})};fix();
  while(g.turn!==null){const p=g.phase;g=R.act(g,g.turn,R.bot(R.view(g,g.turn),3));if(mode||p==='kitty')fix()}if(g.phase==='gameOver')break;g=R.act(g,0,{type:'nextRound'});if(g.reads)A.equal(g.reads.length,4)}
  const n=g.reads.filter(x=>top(x)===R.NO_ORDER).length;mode?loose=n:sorted=n}
 console.log('judged unorganized: sorted players',sorted,'of 4, unsorted players',loose,'of 4');A.equal(sorted,0);A(loose>=3)}
// call partner
A.equal(R.half(175),90);A.equal(R.half(-175),-85);A.equal(R.half(150),75);A.equal(R.half(-5),0);A.equal(R.half(35),20);
{let g=R.newGame({partners:'call',redeal:{on:false}},3);A.deepEqual(g.scores,[0,0,0,0]);g=R.act(g,0,{type:'bid',amount:200});const h=g.hands[0],d=h.slice(0,5);
 A.throws(()=>R.act(g,0,{type:'trump',trump:'r',discards:d}));A.throws(()=>R.act(g,0,{type:'trump',trump:'r',discards:d,call:d[0]}));
 const c=g.hands[2][3];g=R.act(g,0,{type:'trump',trump:'r',discards:d,call:c});A.equal(R.partner(g),2);
 A.equal(R.partner(R.view(g,0)),null);A.equal(R.partner(R.view(g,1)),null);A.equal(R.partner(R.view(g,2)),2);
 A.deepEqual(R.teams(R.view(g,0)),[0,null,null,null]);A.deepEqual(R.teams(R.view(g,1)),[0,1,null,null]);A.deepEqual(R.teams(R.view(g,2)),[0,1,0,1]);
 for(const s of [0,1,3])A(!JSON.stringify(R.view(g,s)).includes('"partner":'))}
function runCall(n,lv,cfg={}){let bids={},rounds=0,made=0,win=[0,0,0,0],spreads=[],calls={},ms=0,cl=0,solo=0;for(let i=0;i<n;i++){let g=R.newGame({partners:'call',...cfg},i%4);
 while(g.phase!=='gameOver'){if(g.turn===null){g=R.act(g,0,{type:'nextRound'});continue}const s=g.turn,before=g.scores.slice(),t=Date.now(),m=R.bot(R.view(g,s),lv[s]);ms=Math.max(ms,Date.now()-t);g=R.act(g,s,m);
  if(g.result&&g.turn===null){const r=g.result;rounds++;made+=r.made;cl+=!!g.claim;bids[r.bid]=(bids[r.bid]||0)+1;const k=r.called==='bird'?'bird':(r.called[0]===r.trump?'trump ':'side ')+r.called.slice(1);calls[k]=(calls[k]||0)+1;
   A.equal(r.got[0]+r.got[1],180+g.cfg.lastHand);A(r.partner!==r.bidder);if(r.alone)solo++;for(let x=0;x<4;x++){const d=g.scores[x]-before[x],full=r.moon?(r.made?400:-400):r.made?r.got[0]:-r.bid;A.equal(d,x===r.bidder?full:x===r.partner?R.half(full):r.alone?R.share(r.got[1],3):R.half(r.got[1]))}
   const T=Math.max(...g.scores),L=Math.min(...g.scores);A.equal(g.phase==='gameOver',(T>=1000||(!!cfg.spread&&T-L>=1000))&&g.scores.filter(x=>x===T).length===1)}}
 win[g.winner]++;spreads.push(g.scores.join('/'))}console.log('call',JSON.stringify(lv),JSON.stringify(cfg),{wins:win.join('-'),rounds,made:(made/rounds).toFixed(2),claims:cl,solo,slowestMs:ms},'\n bids',JSON.stringify(bids),'\n called',JSON.stringify(calls),'\n finals',spreads.slice(0,3).join('  '))}
{let n=0,early=0;for(let i=0;i<60;i++){let g=R.newGame({spread:true,partners:i%2?'call':'set'});while(g.phase!=='gameOver'){g=g.turn===null?R.act(g,0,{type:'nextRound'}):R.act(g,g.turn,R.bot(R.view(g,g.turn),3))}A(Math.max(...g.scores)-Math.min(...g.scores)>=1000||Math.max(...g.scores)>=1000);n+=g.round;early+=!!g.early}console.log('1000 points or 1000 apart: average rounds',n/60,'ended early',early,'of 60')}
runCall(25,[3,3,3,3]);runCall(15,[3,3,3,3],{spread:true});runCall(1,[5,5,5,5]);runCall(2,[4,2,4,2]);
// redeals
{const c={...R.DEFAULTS},h=['k1','k5','r6','r7','r8','r9','y6','y7','g6','g7'];A.equal(R.poor(h,c),false);
 const lo=['k9','k5','r6','r7','r8','r9','y6','y7','g6','g7'],q={...c,redeal:{on:true,points:5,high:12,join:'or'}},an={...c,redeal:{...q.redeal,join:'and'}},off={...c,redeal:{on:false}};
 A(R.poor(lo,an));A(!R.poor(lo,off));const p=['k13',...lo.slice(1)];A(R.poor(p,q));A(!R.poor(p,an));const m=['k12','k10','r10',...lo.slice(3)];A(R.poor(m,q));A(!R.poor(m,an));
 let n=0,kept=0;for(let i=0;i<3000;i++){let g=R.newGame({},2);if(g.phase!=='redeal')continue;const s=g.turn,y=R.act(g,s,{type:'redeal',yes:true});A.equal(y.phase,'thrownIn');const z=R.act(y,0,{type:'nextRound'});A.equal(z.dealer,g.dealer);A.equal(z.round,g.round);
  n++;if(!R.bot(R.view(g,s),5).yes)kept++;let k=g;while(k.phase==='redeal')k=R.act(k,k.turn,{type:'redeal',yes:false});A.equal(k.phase,'bid');A.equal(k.turn,3)}console.log('redeal hands',n,'bots keep',kept)}
// every mix of rules adds up, for both kinds of partners
{let mixes=0;for(const partners of ['set','call'])for(const lastHand of [20,0])for(const kittyTo of ['bidder','last'])for(const shortDeck of [false,true]){mixes++;const bids=[];for(let i=0;i<30;i++){let g=R.newGame({partners,lastHand,kittyTo,shortDeck,target:500},i%4),H=shortDeck?7:10;
  A.equal(R.deckOf(g.cfg).length,shortDeck?33:45);
  while(g.phase!=='gameOver'){if(g.turn===null){g=R.act(g,0,{type:'nextRound'});continue}if(g.phase==='bid')A(g.hands.every(h=>h.length===H)&&g.kitty.length===5);
   if(R.canClaim(R.view(g,g.turn))){let h=g;const s=g.turn;while(h.turn!==null){const S=c=>R.suit(c,h.trump),hand=h.hands[h.turn];h=R.act(h,h.turn,{type:'play',card:h.turn===s?hand.slice().sort((a,b)=>(S(b)===h.trump)-(S(a)===h.trump)||R.rank(b,h.cfg)-R.rank(a,h.cfg))[0]:R.legal(hand,h.trick,h.trump)[0]})}A.deepEqual(R.act(g,s,{type:'claim'}).result,h.result)}
   g=R.act(g,g.turn,R.bot(R.view(g,g.turn),i%15===5?4:3));
   if(g.result&&g.turn===null){if(!g.moon)A.equal(g.result.got[0]+g.result.got[1],180+lastHand);A(g.result.bid<=180+lastHand);bids.push(g.result.bid,g.result.made)}}}
  const b=bids.filter((_,i)=>i%2===0),m=bids.filter((_,i)=>i%2);console.log(partners,180+lastHand,kittyTo,shortDeck?'short':'full','average winning bid',(b.reduce((x,y)=>x+y,0)/b.length).toFixed(0),'made',(m.filter(Boolean).length/m.length).toFixed(2))}console.log(mixes,'mixes pass')}
// checking
{const no={redeal:{on:false}},B=(g,s,...m)=>R.act(g,s,m.length?{type:'bid',amount:m[0]}:{type:'pass'}),K={type:'check'};
 let g=B(R.newGame(no,3),0,140);A.throws(()=>R.act(g,1,K));g=B(g,1);A(R.canCheck(g));let t=R.act(g,2,K);A.deepEqual(t.high,{seat:2,amount:140});A.equal(t.turn,3);
 let e=B(B(t,3),0);A.equal(e.phase,'kitty');A.equal(e.turn,2);let u=B(B(B(t,3,145),0),2,150);A.equal(u.turn,3);
 A.equal(R.canCheck(B(B(R.newGame(no,3),0,140),1,145)),false);                      // right-hand player bid
 let w=B(B(B(B(R.newGame(no,3),0),1,140),2),3);A.equal(w.phase,'kitty');
 const S={...no,check:'stay'};g=B(B(R.newGame(S,3),0,140),1);t=R.act(g,2,K);A.deepEqual(t.high,{seat:0,amount:140});A.equal(t.turn,3);
 e=B(t,3);A.equal(e.phase,'kitty');A.equal(e.turn,0);                                 // nobody raised: partner keeps it
 u=B(t,3,145);A.equal(u.turn,0);u=B(u,0);A.equal(u.turn,2);u=B(u,2,150);A.equal(u.turn,3);u=B(u,3);A.equal(u.phase,'kitty');A.equal(u.turn,2);  // raised: may bid again
 A.throws(()=>R.act(B(B(t,3,145),0,150),3,K));                                        // not a first bid
 for(const c of [{...no,check:'off'},{...no,partners:'call'}])A.equal(R.canCheck(B(B(R.newGame(c,3),0,140),1)),false);
 const old=JSON.parse(JSON.stringify(B(B(R.newGame(no,3),0,140),1)));delete old.checked;delete old.cfg.check;A.equal(R.canCheck(old),false);B(B(old,2),3);
 for(const check of ['take','stay']){let n=0,r=0;for(let i=0;i<150;i++){let g=R.newGame({check,target:500},i%4);while(g.phase!=='gameOver'){if(g.turn===null){r++;g=R.act(g,0,{type:'nextRound'});continue}const m=R.bot(R.view(g,g.turn),3+i%3===4?3:3);n+=m.type==='check';g=R.act(g,g.turn,m)}}console.log('check',check,': bots check',(n/r*100).toFixed(1),'times per 100 rounds')}}
// shooting the moon
{const no={redeal:{on:false}};let g=R.newGame({...no,moon:'off'},3);A.throws(()=>R.act(g,0,{type:'moon'}));
 g=R.newGame(no,3);g=R.act(g,0,{type:'moon'});A.equal(g.phase,'show');A.equal(g.hands[0].length,10);const s=g.hands[0][2];g=R.act(g,0,{type:'show',card:s});A.equal(g.turn,2);
 A.equal(R.view(g,1).shown,null);A.equal(R.view(g,2).shown,s);const gv=R.bestGive(g.hands[2],s,g.cfg);g=R.act(g,2,{type:'give',card:gv});A.equal(g.hands[0].length,16);A.equal(R.toThrow(g),6);A.equal(g.hands[2].length,0);A.equal(g.laid.length,9);
 A.equal(R.view(g,1).laid,null);A.equal(R.view(g,1).given,null);A.throws(()=>R.act(g,0,{type:'trump',trump:'r',discards:g.hands[0].slice(0,5)}));
 A.equal(R.bestGive(['r14','k1','r12','g5'],'r6',g.cfg),'k1');A.equal(R.bestGive(['r1','k1'],'r6',g.cfg),'r1');A.equal(R.bestGive(['r12','bird','g14'],'r6',g.cfg),'r12');A.equal(R.bestGive(['g14','bird','r9'],'r6',g.cfg),'bird');
 g=R.newGame({...no,partners:'call'},3);g=R.act(g,0,{type:'moon'});A.equal(g.phase,'kitty');A.equal(g.hands[0].length,15);
 g=R.newGame({...no,moon:'after'},3);g=R.act(g,0,{type:'bid',amount:200});g=R.act(g,0,{type:'moon'});A.equal(g.phase,'show');A.equal(g.hands[0].length,15);g=R.act(g,0,{type:'show',card:g.hands[0][0]});g=R.act(g,2,{type:'give',card:g.hands[2][0]});A.equal(R.toThrow(g),6);
 g=R.newGame({...no,moon:'before'},3);g=R.act(g,0,{type:'bid',amount:200});A.throws(()=>R.act(g,0,{type:'moon'}));
 let made=0,n=0,c3=0;for(let i=0;i<160;i++){const call=i%2,o={...no,partners:call?'call':'set',shortDeck:i%5===0,lastHand:i%3?20:0,kittyTo:i%4<2?'bidder':'last'};let g=R.newGame(o,i%4);const S=g.turn;g=R.act(g,S,{type:'moon'});
  while(g.turn!==null){const s=g.turn,v=R.view(g,s);if(g.phase==='play'){A(s!==g.sits);if(s!==S)A(!v.laid&&!v.given)}const m=R.bot(v,i<10?5:3);if(m.type==='claim')c3++;g=R.act(g,s,m)}
  const b=R.teams(g)[S],all=g.tricks.every(k=>R.teams(g)[k.winner]===b)&&(!g.claim||R.teams(g)[g.claim.seat]===b);A.equal(g.result.made,all);const x=all?400:-400;
  A.equal(g.result.got[0]+g.result.got[1],180+g.cfg.lastHand-(call?0:R.sum(g.laid)));
  if(call){A.equal(g.scores[S],x);A.equal(g.scores[g.result.partner],x/2)}else{A.equal(g.scores[b],x);A(g.tricks.every(k=>k.plays.length===3))}n++;made+=all}console.log('random hands shooting the moon: made',made,'of',n,'claims',c3);
 let tried=0,ok=0,rounds=0;for(let i=0;i<350;i++){let g=R.newGame({partners:i%2?'call':'set',...(i%4>1?{moon:'after'}:{})},i%4);while(g.turn!==null)g=R.act(g,g.turn,R.bot(R.view(g,g.turn),['bid','kitty','show','give'].includes(g.phase)&&g.phase!=='kitty'?4:g.phase==='kitty'?4:3));if(g.result){rounds++;if(g.moon){tried++;ok+=g.result.made}}}console.log('bots shoot the moon',tried,'times in',rounds,'rounds and make',ok)}
// scoring the bid, and winning only by taking the bid
{let sank=0,both=0,mate=0,games=0;for(let i=0;i<400;i++){const call=i%2;let g=R.newGame({partners:call?'call':'set',mustTake:true,scoreBid:i%3===0},i%4);
 while(g.phase!=='gameOver'){if(g.turn===null){g=R.act(g,0,{type:'nextRound'});continue}const was=g.scores.slice();g=R.act(g,g.turn,R.bot(R.view(g,g.turn),3));if(g.result&&g.turn===null){const r=g.result,b=R.teams(g)[r.bidder],k=call?r.bidder:b;
  if(!r.moon)A.equal(g.scores[k]-was[k],r.made?(i%3===0?r.bid:r.got[b]):-r.bid);const w=(call?[r.bidder]:[b]).filter(x=>g.scores[x]>=1000).sort();
  A.equal(g.phase==='gameOver',w.length>0);if(w.length){A.deepEqual(g.winners.slice().sort(),w);games++;if(!r.made)sank++;if(w.length>1)both++;if(call&&!w.includes(r.bidder))mate++}}}}
 console.log('win by taking the bid:',games,'games,',sank,'won while going down,',both,'won by both partners,',mate,'won by the called partner')}
// calling your own card
{let made=0,n=0;for(let i=0;i<300;i++){let g=R.newGame({partners:'call',redeal:{on:false},moon:'off'},i%4);const S=g.turn;g=R.act(g,S,{type:'bid',amount:200-(i%3)*30});while(g.phase==='bid')g=R.act(g,g.turn,{type:'pass'});const m=R.bot(R.view(g,S),3),keep=g.hands[S].filter(c=>!m.discards.includes(c)),call=keep[i%10];
 A.throws(()=>R.act(g,S,{...m,call:m.discards[0]}));g=R.act(g,S,{...m,call});A.equal(R.partner(g),S);A.deepEqual(R.teams(R.view(g,S)),[0,1,2,3].map(x=>x===S?0:1));const o=(S+1)%4;A.equal(R.partner(R.view(g,o)),null);
 while(g.turn!==null)g=R.act(g,g.turn,R.bot(R.view(g,g.turn),i<60?5:3));const r=g.result;A(r.alone&&r.partner===null);const full=r.made?r.got[0]:-r.bid;for(let x=0;x<4;x++)A.equal(g.scores[x],x===S?full:R.share(r.got[1],3));n++;made+=r.made}A.equal(R.share(100,3),35);A.equal(R.share(40,3),15);console.log('playing alone: made',made,'of',n)}
// open kitty: everyone knows those five cards are with the bidder or thrown out
{let n=0,placed=0,wrong=0;for(let i=0;i<90;i++){let g=R.newGame({openKitty:true,partners:i%2?'call':'set'},i%4);while(g.turn!==null){const s=g.turn,v=R.view(g,s);if(g.phase==='bid')A(!v.kitty);if(g.phase==='play'){A.equal(v.kitty.length,5);if(s!==g.high.seat&&!(n++%9)){for(const w of R.deals(v,10,false,Math.random)){placed++;if(v.kitty.some(c=>[0,1,2,3].some(x=>x!==g.high.seat&&w.hands[x].includes(c))))wrong++}}}g=R.act(g,s,R.bot(v,3))}}console.log('open kitty pass: impossible deals imagined',wrong,'of',placed);A(wrong/placed<.01)}
// call partner: the partner covers a low lead with the called card
{let ok=0,n=0,led14=0;for(let i=0;i<4000&&n<150;i++){const g0=R.newGame({partners:'call',redeal:{on:false},moon:'off'},3);const c=i%2?'g1':'g14';if(!g0.hands[1].includes(c)||g0.hands[1].filter(x=>x[0]==='g').length<2||g0.hands[0].filter(x=>x[0]==='g').length<3)continue;
 let g=R.act(g0,0,{type:'bid',amount:200});const h=g.hands[0],d=h.filter(x=>x[0]!=='g'&&x!=='bird').slice(0,5);if(d.length<5)continue;g=R.act(g,0,{type:'trump',trump:'g',discards:d,call:c});const own=g.hands[0].filter(x=>x[0]==='g');
 if(c==='g14'&&own.includes('g1')){const k=R.act(g,0,{type:'play',card:'g1'});for(const l of [3,4,5]){led14++;A.notEqual(R.bot(R.view(k,1),l).card,'g14')}continue}
 const low=own.sort((a,b)=>R.rank(a,g.cfg)-R.rank(b,g.cfg))[0],k=R.act(g,0,{type:'play',card:low});n++;for(const l of [3,4,5])A.equal(R.bot(R.view(k,1),l).card,c)}console.log('called card covers a low lead',n,'of',n,'; 14 kept off the 1',led14,'times')}
// no claim while a higher trump is out, even with nothing but trump in hand
{const mk=(hand,played)=>({cfg:{...R.DEFAULTS},phase:'play',turn:0,me:0,trick:[],trump:'g',called:null,high:{seat:0,amount:150},discards:['k5','k6','k7','k8','k9'],sits:null,hands:[hand,null,null,null],
  tricks:played.map(p=>({winner:0,plays:p.map((card,seat)=>({seat,card}))}))});
 const hand=['g1','g14','g13','g6'];A.equal(R.canClaim(mk(hand,[['g12','g5','g7','g8']])),false);                       // Bird and others still out
 A.equal(R.canClaim(mk(hand,[['g12','g5','g7','g8'],['g11','g9','g10','k11']])),false);                                  // only the Bird is out
 A.equal(R.canClaim(mk(hand,[['g12','g5','g7','g8'],['g11','g9','g10','bird']])),true);console.log('no claim until the Bird is pulled')}
// letting the partner call trump
{const o={partnerTrump:true,redeal:{on:false},moon:'off'};let g=R.newGame(o,3);g=R.act(g,0,{type:'bid',amount:200});A(R.canAsk(g));A.throws(()=>R.act({...g,cfg:{...g.cfg,partnerTrump:false}},0,{type:'ask'}));
 let a=R.act(g,0,{type:'ask'});A.equal(a.turn,2);A.throws(()=>R.act(a,2,{type:'color',trump:'x'}));a=R.act(a,2,{type:'color',trump:'y'});A.equal(a.turn,0);A.equal(a.phase,'kitty');A.equal(R.canAsk(a),false);
 A.throws(()=>R.act(a,0,{type:'trump',trump:'r',discards:a.hands[0].slice(0,5)}));const m=R.bot(R.view(a,0),5);A.equal(m.trump,'y');R.act(a,0,m);
 const c=R.act(R.newGame({...o,partners:'call'},3),0,{type:'bid',amount:200});A.equal(R.canAsk(c),false);
 A.equal(R.longColor(['r5','r6','r7','r8','r9','k1','k14','k13','y1','g1'],R.DEFAULTS),'r');A.equal(R.longColor(['r5','r9','r10','k1','k14','k13','y5'],{...R.DEFAULTS,shortDeck:true}),'k');
 let asks=0,n=0,made=0;for(let i=0;i<400;i++){let g=R.newGame({...o,shortDeck:i%4===0},i%4);while(g.turn!==null)g=R.act(g,g.turn,R.bot(R.view(g,g.turn),3));if(g.result){n++;if(g.asked){asks++;made+=g.result.made}}}console.log('partner calls trump',asks,'times in',n,'rounds, made',made)}
run(30,[3,3]);run(1,[5,5]);console.log('all rules pass')

require('./lead.test.js');
require('./odds.test.js');
