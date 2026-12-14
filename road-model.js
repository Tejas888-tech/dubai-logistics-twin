function setupLogistics({city,roads,camera,point,centre,move,key,home}){
 const el=id=>document.getElementById(id), [lat0,lon0,north,east]=city.o;
 const clock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Dubai'});
 const kinds=['Courier bike','Delivery van','Pickup','Box truck','Refrigerated','Flatbed','Container truck','Tanker'];
 const colors=['#f9dc66','#60ece0','#b3caff','#ff9862','#83d9ff','#dcadff','#fb8391','#a6e584'];
 const areas=[{x:0,y:0,id:'west'},{x:7600,y:6300,id:'east'},{x:-11679.8,y:-9886,id:'dkp'}];
 const region=x=>x< -7000?2:+(x>4000);
 function describeArea(i){
   el('areaName').textContent=['Downtown Dubai','Garhoud · DXB','Dubai Knowledge Park'][i];
   el('roadsLink').href='./index.html?area='+[9,10,11][i];
 }
 const outgoing=new Map(), units=[];
 function add(node,edge,dir){
   if(!outgoing.has(node))outgoing.set(node,[]);
   outgoing.get(node).push({edge,dir});
 }
 for(const e of roads){
   if(e.tun||e.c>5||e.L<1.1)continue;
   add(e.a,e,1);if(!e.o)add(e.b,e,-1);
 }
 const pick=list=>list[Math.floor(Math.random()*list.length)];
 function spawn(u){
   const e=pick(areas[u.area].pool);
   u.edge=e;u.dir=e.o||Math.random()<.5?1:-1;u.s=Math.random()*e.L;
 }
 for(const [i,z] of areas.entries()){
   z.pool=roads.filter(e=>region(e.f[0])===i&&e.c<=4&&!e.tun&&e.L>70);
   const distance=e=>(e.f[0]-z.x)**2+(e.f[1]-z.y)**2;
   const nearest=z.pool.filter(e=>e.c<=3&&e.nm>=0).sort((a,b)=>distance(a)-distance(b))[0]||z.pool[0];
   if(!nearest)continue;
   if(i===2)z.name='Al Burooj Street';else{
   [z.x,z.y]=point(nearest,nearest.L/2,[]);
   z.name=city.names[nearest.nm]||'Nearby road';}
   for(let j=0;j<(i===2?96:192);j++){
     const u={area:i,type:j%8,factor:.77+Math.random()*.22,p:[]};
     spawn(u);units.push(u);
   }
 }
 let active=-1,filter=-1,paused=false,visible=true,focus=null,request,lastKey=null;
 const fresh=z=>key()&&z.sample&&Date.now()-z.time<240000;
 function step(u,dt){
   const z=areas[u.area];
   u.speed=Math.min(u.edge.v,u.type===0?14:u.type>2?19:24)*u.factor*(fresh(z)?z.sample.ratio:1);
   u.s+=dt*u.speed;
   while(u.s>=u.edge.L){
     const e=u.edge,options=(outgoing.get(u.dir===1?e.b:e.a)||[]).filter(o=>o.edge!==e);
     if(!options.length){if(u===focus)focus=null;spawn(u);break;}
     const next=pick(options.filter(o=>o.edge.nm===e.nm&&e.nm>=0))||pick(options);
     u.s-=e.L;u.edge=next.edge;u.dir=next.dir;
   }
   point(u.edge,u.dir>0?u.s:u.edge.L-u.s,u.p);
 }
 function panel(){
   const z=areas[active];if(!z)return;
   el('opsTime').textContent=clock.format(Date.now())+' GST · Dubai';
   el('speed').textContent=fresh(z)?z.sample.now+' km/h · '+z.sample.free+' free flow':z.pending?'Checking traffic…':'Default speeds · no fresh sample';
   el('stamp').textContent='Near '+z.name+(fresh(z)?' · '+clock.format(z.time)+' GST':'');
   el('trip').textContent=focus?'Estimate · '+kinds[focus.type]+' · '+Math.round(focus.speed*3.6)+' km/h · '+(city.names[focus.edge.nm]||'Local road'):'Select an EST label to see its road and estimated speed.';
 }
 async function sample(z){
   const apiKey=key(),seq=z.seq=(z.seq||0)+1;
   z.pending=!!apiKey;
   if(!apiKey){z.sample=null;return;}
   try{
     const url=new URL('https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/14/json');
     url.search=new URLSearchParams({key:apiKey,point:[(lat0+z.y/north).toFixed(6),(lon0+z.x/east).toFixed(6)].join(',')});
     const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(12000)});
     if(!r.ok)throw Error();
     const {currentSpeed:now,freeFlowSpeed:free,roadClosure}= (await r.json()).flowSegmentData;
     if(!Number.isFinite(now)||now<0||!Number.isFinite(free)||free<=0||z.seq!==seq)return;
     z.sample={now,free,ratio:roadClosure?0:Math.min(1,now/free)};z.time=Date.now();
   }catch{}finally{if(z.seq===seq){z.pending=false;panel();}}
 }
 function reports(){
   el('reports').replaceChildren();request={};
   if(key())incidents(areas[active],request,key());
   else el('incidents').textContent='Road reports off';
 }
 function refresh(){
   if(document.hidden)return;
   lastKey=key();areas.forEach(sample);reports();panel();
 }
 function area(i){
   active=i;describeArea(i);
   areas.forEach((z,n)=>el(z.id).setAttribute('aria-pressed',String(n===i)));
   reports();panel();
 }
 areas.forEach((z,i)=>el(z.id).onclick=()=>{focus=null;move(z.x,z.y,i===2?1500:2400);if(active!==i)area(i);});
 function toggle(){el('showModel').textContent=visible?'Hide estimates':'Show estimates';}
 for(const [i,name] of ['All road vehicles',...kinds].entries()){
   const btn=document.createElement('button');
   if(i){const dot=document.createElement('i');dot.style.background=colors[i-1];btn.append(dot);}
   btn.append(name);btn.setAttribute('aria-pressed',String(!i));
   btn.onclick=()=>{
     filter=i-1;focus=null;visible=true;toggle();
     for(const b of el('types').children)b.setAttribute('aria-pressed',String(b===btn));
     const c=centre(),best=units.filter(u=>u.area===active&&(filter<0||u.type===filter)).sort((a,b)=>Math.hypot(a.p[0]-c.x,a.p[1]+c.z)-Math.hypot(b.p[0]-c.x,b.p[1]+c.z))[0];
     if(best&&i){focus=best;move(best.p[0],best.p[1],1050);}
     panel();
   };
   el('types').append(btn);
 }
 el('pauseModel').onclick=()=>{paused=!paused;el('pauseModel').textContent=paused?'Resume movement':'Pause movement';};
 el('showModel').onclick=()=>{visible=!visible;focus=null;toggle();panel();};
 el('fold').onclick=()=>{
   const folded=el('ops').classList.toggle('compact');
   el('bodyOps').hidden=folded;el('fold').textContent=folded?'+':'−';
   el('fold').setAttribute('aria-expanded',String(!folded));
   el('fold').setAttribute('aria-label',folded?'Expand panel':'Collapse panel');
 };
  async function incidents(hub,controller,apiKey){
    const lat=lat0+hub.y/north,lon=lon0+hub.x/east;
    const url=new URL('https://api.tomtom.com/traffic/services/5/incidentDetails');
    url.search=new URLSearchParams({key:apiKey,bbox:[lon-.015,lat-.0135,lon+.015,lat+.0135].map(n=>n.toFixed(6)).join(','),
      fields:'{incidents{geometry{coordinates},properties{events{description},from,to,delay}}}',language:'en-GB',timeValidityFilter:'present'});
    el('incidents').textContent='Checking road incidents…';
    try{
      const response=await fetch(url,{signal:AbortSignal.timeout(12000),cache:'no-store'});
      if(!response.ok)throw Error();
      const {incidents:rows}=await response.json();
      if(request!==controller)return;
      if(!Array.isArray(rows))throw Error();
      el('incidents').textContent=rows.length+' road reports · 3 km area';
      for(const {properties:p,geometry} of rows.sort((a,b)=>(b.properties.delay||0)-(a.properties.delay||0))){
        const button=document.createElement('button');
        button.textContent=[p.events?.[0]?.description||'Traffic incident',p.from,p.to,p.delay>0?Math.ceil(p.delay/60)+' min delay':''].filter(Boolean).join(' · ');
        const [lng,lat]=geometry?.coordinates?.flat(Infinity)||[];
        if(Number.isFinite(lng)&&Number.isFinite(lat))button.onclick=()=>move((lng-lon0)*east,(lat-lat0)*north,850);
        else button.disabled=true;
        el('reports').append(button);
      }
    }catch{
      if(request===controller)el('incidents').textContent='Road reports unavailable';
    }
  }

 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 el('markers').append(canvas);
 const pos=new THREE.Vector3(),ahead=new THREE.Vector3();
 for(const u of units){
   step(u,0);
   const tag=document.createElement('button');
   tag.className='tag';tag.hidden=true;
   tag.innerHTML='<b>EST</b> '+kinds[u.type];
   tag.style.borderLeft='3px solid '+colors[u.type];
   tag.onclick=()=>{focus=u;move(u.p[0],u.p[1],650);panel();};
   el('markers').append(tag);u.tag=tag;
 }
 function vehicle(u,x,y,angle,scale){
   const t=u.type, length=[5,9,9,12,12,14,17,15][t];
   ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);
   ctx.fillStyle='#081b28';ctx.strokeStyle='#081b28';ctx.lineWidth=1.5;
   ctx.beginPath();ctx.roundRect(-length/2-1,t? -4:-3,length+2,t?8:6,2);ctx.fill();ctx.stroke();
   ctx.fillStyle=colors[t];
   ctx.beginPath();ctx.roundRect(-length/2,t?-3:-2,length-2,t?6:4,t===7?3:1);ctx.fill();
   ctx.fillStyle='#fff';ctx.fillRect(length/2-1,-2,2,4);
   ctx.fillStyle='#123142';
   if(t===2||t===5)ctx.fillRect(-length/2+1,-2,length-5,4);
   if(t===6)for(let j=-7;j<5;j+=3)ctx.fillRect(j,-2,1,4);
   if(t===4)ctx.fillRect(-4,-1,3,2);
   ctx.restore();
 }
 home?.(areas[new URLSearchParams(location.search).get('area')==='dkp'?2:1]);active=region(centre().x);describeArea(active);
 areas.forEach((z,i)=>el(z.id).setAttribute('aria-pressed',String(i===active)));
 setTimeout(refresh,150);
 setInterval(refresh,120000);
 setInterval(()=>{
   if(document.hidden)return;
   const i=region(centre().x);
   if(i!==active)area(i);
   if(lastKey!==key())refresh();
   panel();
 },1000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!fresh(areas[active]))refresh();});
 let shown=new Set();
 return function draw(dt,now,dist){
   const w=innerWidth,h=innerHeight,d=Math.min(devicePixelRatio,2);
   if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
     canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx.setTransform(d,0,0,d,0,0);
   }
   ctx.clearRect(0,0,w,h);
   camera.updateMatrixWorld();
   const candidates=[],scale=Math.max(.72,Math.min(2.3,1300/dist));
   for(const u of units){
     step(u,paused?0:dt);
     if(!visible||filter>=0&&u.type!==filter)continue;
     const [a,b,z,dx,dy]=u.p;
     pos.set(a,z+1.8,-b).project(camera);
     const x=(pos.x+1)*w/2,y=(1-pos.y)*h/2;
     if(pos.z>=1||pos.z<=-1||x<0||x>w||y<0||y>h)continue;
     ahead.set(a+dx*u.dir*5,z+1.8,-b-dy*u.dir*5).project(camera);
     vehicle(u,x,y,Math.atan2((pos.y-ahead.y)*h,(ahead.x-pos.x)*w),scale);
     if(x>62&&x<w-62&&y>85&&y<h-12)candidates.push({u,x,y});
   }
   const labels=[];
   candidates.sort((a,b)=>Number(b.u===focus)-Number(a.u===focus)||Number(shown.has(b.u))-Number(shown.has(a.u)));
   const next=new Set();
   for(const v of candidates){
     if(labels.length>=(w<720?4:10))break;
     const {u,x,y}=v;
     if(labels.some(l=>Math.abs(x-l.x)<135&&Math.abs(y-l.y)<56))continue;
     labels.push(v);next.add(u);
     ctx.strokeStyle='#10232e';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y-6);ctx.lineTo(x,y-20);ctx.stroke();
     u.tag.hidden=false;u.tag.setAttribute('aria-pressed',String(u===focus));
     u.tag.style.transform='translate('+Math.round(x)+'px,'+Math.round(y-18)+'px) translate(-50%,-100%)';
   }
   for(const u of shown)if(!next.has(u))u.tag.hidden=true;
   shown=next;
 };
}
