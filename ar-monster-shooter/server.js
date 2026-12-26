// 怪獣退治 co-op server: static index.html + WebSocket rooms (no deps)
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const indexHtml = () => fs.readFileSync(path.join(__dirname, 'index.html'));
const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.webp':'image/webp','.png':'image/png','.css':'text/css'};
const server = http.createServer((req, res) => {
  const pn = decodeURIComponent(req.url.split('?')[0]);
  if (pn === '/health') { res.writeHead(200, {'Content-Type':'application/json','Access-Control-Allow-Origin':'*'}); return res.end(JSON.stringify({ok:true, rooms:rooms.size})); }
  if (pn === '/' || pn === '/index.html') {
    res.writeHead(200, {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});
    return res.end(indexHtml());
  }
  const file = path.normalize(path.join(__dirname, pn));
  if (!file.startsWith(__dirname) || !MIME[path.extname(file)]) { res.writeHead(404); return res.end('not found'); }
  fs.readFile(file, (e, d) => {
    if (e) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, {'Content-Type':MIME[path.extname(file)],
      'Cache-Control': pn.endsWith('.webp') ? 'public, max-age=86400' : 'no-cache'});
    res.end(d);
  });
});
function mulberry(seed){return function(){seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function buildSchedule(stage,seed,players){
  const rnd=mulberry(seed||12345),sch=[];let id=1000;
  const sectors=[-50,-30,-12,0,12,30,50,0,-42,42];
  let t=1.0,i=0;const gap0=Math.max(1.35,2.5-stage*.12);
  while(t<63){
    if((t>28&&t<33)||(t>56&&t<60)){t+=.7;continue;}
    const r=rnd();
    const type=r<.06?'gold':r<.14?'bomb':r<.20?'bomber':r<.26?'shield':(r<.30&&t>14)?'summoner':'normal';
    const kind=type==='normal'||type==='gold'||type==='bomb'?['jumper','flyer','peeker'][Math.floor(rnd()*3)]:type;
    sch.push({id:++id,at:+t.toFixed(2),type,kind,azOff:sectors[i%sectors.length]+Math.round(rnd()*16-8),el:Math.round(rnd()*30-6),hp:type==='shield'?3:type==='summoner'?4:type==='bomber'||kind==='peeker'?2:1,life:type==='gold'?5200:type==='bomber'?9000:type==='shield'?16000:type==='summoner'?18000:15000});
    i++;t+=gap0*(1-t/160)+rnd()*.55;
  }
  const bossHp=Math.round((16+stage*4)*(players>1?1+(players-1)*.7:1));
  sch.push({id:++id,at:66,type:'boss',kind:'boss',azOff:0,el:2,hp:bossHp,life:26000});
  sch.push({id:++id,at:72,type:'normal',kind:'flyer',azOff:-35,el:14,hp:1,life:14000});
  sch.push({id:++id,at:77,type:'normal',kind:'jumper',azOff:35,el:0,hp:1,life:13000});
  sch.push({id:++id,at:82,type:'gold',kind:'gold',azOff:0,el:8,hp:1,life:5200});
  for(const [at,type,hp,life,azOff] of [[9,'bomber',2,9000,-18],[14,'summoner',4,18000,16],[20,'shield',3,16000,-10]]){
    if(!sch.some(m=>m.type===type&&m.at<=at+2)){
      const slot=sch.find(m=>m.at>=at&&(m.type==='normal'||m.type==='bomb'));
      if(slot)Object.assign(slot,{type,kind:type,hp,life,azOff});
      else sch.push({id:++id,at,type,kind:type,azOff,el:4,hp,life});
    }
  }
  sch.sort((a,b)=>a.at-b.at); sch.forEach((m,i)=>m.id=1001+i);
  return {schedule:sch,bossHp};
}
const rooms = new Map();
const code4 = () => { let c; do { c = Array.from({length:4},()=>'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random()*31)]).join(''); } while (rooms.has(c)); return c; };
const pubPlayers = room => [...room.players.values()].map(p=>({id:p.id,name:p.name,score:p.score,host:p.id===room.hostId,online:!!p.ws}));
function send(ws,obj){ if(!ws||ws.destroyed)return; const data=Buffer.from(JSON.stringify(obj));
  const len=data.length; let head;
  if(len<126){head=Buffer.from([0x81,len]);}
  else if(len<65536){head=Buffer.alloc(4);head[0]=0x81;head[1]=126;head.writeUInt16BE(len,2);}
  else{head=Buffer.alloc(10);head[0]=0x81;head[1]=127;head.writeBigUInt64BE(BigInt(len),2);}
  try{ws.write(Buffer.concat([head,data]));}catch(e){}
}
function broadcast(room,obj){ for(const p of room.players.values()) send(p.ws,obj); }
function startStage(room,stage){
  room.stage=stage; room.teamScore=0;
  for(const p of room.players.values()) p.score=0;
  const seed=Math.floor(Math.random()*100000);
  const built=buildSchedule(stage,seed,room.players.size);
  room.monsters=new Map(built.schedule.map(m=>[m.id,{...m,dead:false}]));
  room.bossHp=built.bossHp; room.playing=true;
  room.startedAt=Date.now(); room.nextId=5000;
  for(const m of room.monsters.values()) if(m.type==='summoner') m.nextSummonAt=m.at+2.5;
  clearTimeout(room.failTimer); clearInterval(room.tickTimer);
  room.tickTimer=setInterval(()=>{
    if(!room.playing){clearInterval(room.tickTimer);return;}
    const elapsed=(Date.now()-room.startedAt)/1000;
    for(const m of room.monsters.values()){
      if(m.dead||m.at>elapsed) continue;
      if(m.type==='bomber'&&elapsed>=m.at+m.life/1000){
        m.dead=true; broadcast(room,{t:'detonate',mid:m.id}); continue;
      }
      if(m.type!=='boss'&&elapsed>=m.at+m.life/1000+2){m.dead=true;continue;}
      if(m.type==='summoner'&&elapsed>=(m.nextSummonAt||Infinity)){
        const alive=[...room.monsters.values()].filter(x=>!x.dead&&x.at<=elapsed&&elapsed<x.at+x.life/1000);
        const minions=alive.filter(x=>x.minion).length;
        if(minions<3&&alive.length<10){
          const minion={id:++room.nextId,at:+elapsed.toFixed(2),type:'normal',kind:'jumper',
            azOff:Math.max(-55,Math.min(55,m.azOff+(Math.random()*36-18))),
            el:Math.round(Math.random()*20-4),hp:1,life:9000,minion:true,dead:false};
          room.monsters.set(minion.id,minion);
          broadcast(room,{t:'summon',monster:minion});
          m.nextSummonAt=elapsed+4;
        }else m.nextSummonAt=elapsed+1;
      }
    }
  },1000);
  room.failTimer=setTimeout(()=>{
    if(room.playing){room.playing=false;clearInterval(room.tickTimer);broadcast(room,{t:'stageFail',players:pubPlayers(room),teamScore:room.teamScore});}
  }, 93000);
  broadcast(room,{t:'start',stage,schedule:built.schedule,bossHp:built.bossHp,players:pubPlayers(room)});
}
function handle(ws,msg){
  const name=String(msg.name||'阿皓').slice(0,8);
  if(msg.t==='create'){
    const code=code4(); const playerId=crypto.randomUUID();
    const room={code,hostId:playerId,stage:msg.stage||1,players:new Map(),monsters:new Map(),teamScore:0,playing:false};
    room.players.set(playerId,{id:playerId,name,score:0,ws});
    rooms.set(code,room); ws._room=code; ws._playerId=playerId;
    send(ws,{t:'joined',code,playerId,host:true,stage:room.stage,players:pubPlayers(room)});
  }else if(msg.t==='join'||msg.t==='rejoin'){
    const room=rooms.get(String(msg.code||'').toUpperCase());
    if(!room) return send(ws,{t:'error',message:'找不到房間，確認房號'});
    let playerId=msg.playerId;
    if(!playerId||!room.players.has(playerId)){
      if(room.players.size>=6) return send(ws,{t:'error',message:'房間滿了（最多 6 人）'});
      playerId=crypto.randomUUID();
      room.players.set(playerId,{id:playerId,name,score:0,ws});
    }else{
      const p=room.players.get(playerId); p.ws=ws; p.name=name;
    }
    ws._room=room.code; ws._playerId=playerId;
    send(ws,{t:'joined',code:room.code,playerId,host:playerId===room.hostId,stage:room.stage,players:pubPlayers(room)});
    broadcast(room,{t:'players',players:pubPlayers(room)});
  }else if(msg.t==='startReq'){
    const room=rooms.get(ws._room); if(!room||ws._playerId!==room.hostId) return;
    startStage(room,Math.max(1,msg.stage||room.stage||1));
  }else if(msg.t==='hit'){
    const room=rooms.get(ws._room); if(!room||!room.playing) return;
    const m=room.monsters.get(msg.mid); const p=room.players.get(ws._playerId);
    if(!m||m.dead||!p) return;
    if(m.type==='shield'&&!msg.headshot&&!msg.extra){
      broadcast(room,{t:'hitResult',mid:m.id,hp:Math.max(0,m.hp),dead:false,blocked:true,by:p.id,teamScore:room.teamScore,players:pubPlayers(room)});
      return;
    }
    m.hp-=(msg.dmg||1);
    let dead=false;
    if(m.hp<=0){dead=true;m.dead=true;
      const pts=(m.type==='bomb'?-300:m.type==='gold'?900:m.type==='boss'?3000:m.type==='bomber'?450:m.type==='shield'?600:m.type==='summoner'?800:300)+(msg.headshot?250:0);
      p.score=Math.max(0,p.score+pts); room.teamScore+=Math.max(0,pts);
    }
    broadcast(room,{t:'hitResult',mid:m.id,hp:Math.max(0,m.hp),dead,by:p.id,teamScore:room.teamScore,players:pubPlayers(room)});
    if(dead&&m.type==='boss'){
      room.playing=false;clearTimeout(room.failTimer);clearInterval(room.tickTimer);
      setTimeout(()=>broadcast(room,{t:'stageClear',players:pubPlayers(room),teamScore:room.teamScore}),500);
    }
  }else if(msg.t==='leave'){
    const room=rooms.get(ws._room||String(msg.code||'').toUpperCase()); if(!room) return;
    const pid=ws._playerId||msg.playerId;
    const leaving=room.players.get(pid);
    room.players.delete(pid);
    const wasHost=pid===room.hostId;
    ws._room=null; ws._playerId=null;
    if(room.players.size===0){ rooms.delete(room.code); return; }
    if(wasHost) room.hostId=[...room.players.keys()][0];
    broadcast(room,{t:'players',players:pubPlayers(room),
      left:leaving?leaving.name:null});
  }else if(msg.t==='bomb'||msg.t==='barrel'){
    const room=rooms.get(ws._room); if(!room) return;
    for(const p of room.players.values()) if(p.id!==ws._playerId) send(p.ws,msg);
  }
}
server.on('upgrade',(req,socket)=>{
  if(!req.url.startsWith('/ws'))return socket.destroy();
  const key=req.headers['sec-websocket-key'];
  const accept=crypto.createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
  
  let buf=Buffer.alloc(0);
  socket.on('data',chunk=>{
    buf=Buffer.concat([buf,chunk]);
    while(buf.length>=2){
      const op=buf[0]&0x0f; let len=buf[1]&0x7f; const masked=buf[1]&0x80; let off=2;
      if(len===126){if(buf.length<4)return;len=buf.readUInt16BE(2);off=4;}
      else if(len===127){if(buf.length<10)return;len=Number(buf.readBigUInt64BE(2));off=10;}
      const maskLen=masked?4:0;
      if(buf.length<off+maskLen+len)return;
      let payload=buf.slice(off+maskLen,off+maskLen+len);
      if(masked){const mask=buf.slice(off,off+4);payload=Buffer.from(payload.map((b,i)=>b^mask[i%4]));}
      buf=buf.slice(off+maskLen+len);
      if(op===8){socket.end();return;}
      if(op===9){try{socket.write(Buffer.from([0x8a,0]));}catch(e){}continue;}
      if(op===1){try{handle(socket,JSON.parse(payload.toString()));}catch(e){}}
    }
  });
  socket.on('close',()=>{
    const room=rooms.get(socket._room);
    if(room){const p=room.players.get(socket._playerId);if(p&&p.ws===socket)p.ws=null;
      broadcast(room,{t:'players',players:pubPlayers(room)});
      setTimeout(()=>{if([...room.players.values()].every(x=>!x.ws))rooms.delete(room.code);},10*60*1000);}
  });
  socket.on('error',()=>{});
});
server.listen(PORT,()=>console.log('kaiju coop server on',PORT));
