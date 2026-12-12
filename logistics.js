function setupLogistics({city, roads, camera, move, key, home}) {
  const el = id => document.getElementById(id);
  const [lat0,lon0,north,east] = city.o;
  const clock = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Dubai'});
  const hubs = [];
  let airMode=false, planes=[], lastSnapshot=0, selectedType='';
  const types={
    bike:'Courier bike',van:'Delivery van',pickup:'Pickup',box:'Box truck',
    reefer:'Refrigerated',flatbed:'Flatbed',container:'Container truck',tanker:'Tanker',other:'Other'
  };
  let fleet = [], fleetMode = false, selected, request, fileSession = 0, timer;
  const list = [
    ['DXB','Emirates SkyCargo','Air freight · DXB', 'Emirates SkyCargo'],
    ['DNT','dnata FreightGates','Cargo handling · DXB','dnata FreighGates'],
    ['FZ','Four B Logistics','Airport free zone','FOUR B LOGISTICS FZCO'],
    ['T1','Terminal 1','Airport access · DXB','Terminal 1'],
    ['T3','Terminal 3','Airport access · DXB','Terminal 3'],
    ['DT','Dubai Mall','Retail delivery · Downtown','The Dubai Mall']
  ];
  for(const [code,name,kind,osm] of list){
    const building = city.b.find(b=>city.names[b[5]]===osm);
    if(!building) continue;
    const footprint = building[7];
    let x=0,y=0;
    for(let i=0;i<footprint.length;i+=2){
      x+=footprint[i];
      y+=footprint[i+1];
    }
    hubs.push({code,name,kind,x:x*2/footprint.length,y:y*2/footprint.length,height:building[1]});
  }
  function makeRow(item,container){
    const row=document.createElement('button');
    row.className='hub';
    row.innerHTML='<span></span><strong></strong>↗';
    row.querySelector('span').textContent=item.code;
    const title=row.querySelector('strong');
    title.textContent=item.name;
    item.subtitle=document.createElement('em');
    item.subtitle.textContent=item.kind;
    title.append(item.subtitle);
    container.append(row);
    const marker=document.createElement('button');
    marker.textContent=item.name;
    el('markers').append(marker);
    item.marker=marker;
    item.row=row;
    marker.onclick=row.onclick=()=>choose(item,true);
  }
  function choose(item,zoom){
    selected=item;
    for(const point of [...hubs,...fleet,...planes]){
      point.row.setAttribute('aria-pressed',String(point===item));
      point.marker.className='loc'+(point===item?' active':'')+(point.vehicle?' vehicle':'');
    }
    if(!item)return;
    if(zoom){
      move(item.x,item.y,item.air?4800:item.vehicle?300:1450);
      if(innerWidth<721)collapse(true);
    }
    if(!item.vehicle&&!airMode)readRoad();
  }
  el('traffic-flow')?.addEventListener('change',()=>setTimeout(readRoad,0));
  let previousKey=key();
  setInterval(()=>{
    if(key()!==previousKey){previousKey=key(); if(!fleetMode)readRoad();}
  },1500);
  function collapse(collapsed){
    el('ops').classList.toggle('compact',collapsed);
    el('bodyOps').hidden=collapsed;
    el('fold').textContent=collapsed?'+':'−';
    el('fold').setAttribute('aria-expanded',String(!collapsed));
    el('fold').setAttribute('aria-label',collapsed?'Expand panel':'Collapse panel');
  }
  el('fold').onclick=()=>collapse(!el('bodyOps').hidden);
  function mode(showFleet,showAir=false){
    airMode=showAir;
    el('airTab').setAttribute('aria-pressed',String(showAir));
    el('airPane').hidden=!showAir;
    if(showAir)refreshAir();
    fleetMode=showFleet;
    el('fleetTab').setAttribute('aria-pressed',String(showFleet));
    el('hubsTab').setAttribute('aria-pressed',String(!showFleet&&!showAir));
    el('hubsPane').hidden=showFleet||showAir;
    el('fleetPane').hidden=!showFleet;
    choose(showAir?planes[0]:showFleet?filtered()[0]:hubs[0],false);
  }
  el('airTab').onclick=()=>mode(false,true);
  el('fleetTab').onclick=()=>mode(true);
  el('hubsTab').onclick=()=>mode(false);

  async function readRoad(){
    request?.abort();
    el('stamp').textContent='';
    el('reports').replaceChildren();
    el('incidents').textContent='Road incidents';
    if(!selected || fleetMode || airMode)return;
    const apiKey=key();
    if(!apiKey){el('speed').textContent='Enable traffic in Layers';return;}
    let best=Infinity,point;
    for(const road of roads){
      if(road.c>3 || road.tun || road.nm<0)continue;
      for(let i=0;i<road.f.length;i+=3){
        const x=road.f[i],y=road.f[i+1];
        const distance=(x-selected.x)**2+(y-selected.y)**2;
        if(distance<best){best=distance;point={x,y};}
      }
    }
    if(!point || best>4000000){el('speed').textContent='No nearby main road';return;}
    el('speed').textContent='Checking nearby road…';
    const controller=new AbortController();
    request=controller;
    incidents(selected,controller,apiKey);
    const timeout=setTimeout(()=>controller.abort(),12000);
    try{
      const url=new URL('https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/14/json');
      url.searchParams.set('point',[(lat0+point.y/north).toFixed(6),(lon0+point.x/east).toFixed(6)].join(','));
      url.searchParams.set('key',apiKey);
      const response=await fetch(url,{signal:controller.signal,cache:'no-store'});
      if(!response.ok)throw Error();
      const data=(await response.json()).flowSegmentData;
      if(request!==controller)return;
      if(!Number.isFinite(data.currentSpeed)||!Number.isFinite(data.freeFlowSpeed))throw Error();
      el('speed').innerHTML=data.roadClosure?'Road closed':'<b>'+data.currentSpeed+'</b> km/h · '+data.freeFlowSpeed+' free flow';
      el('stamp').textContent='Checked '+clock.format(new Date())+' GST · '+Math.round(Math.sqrt(best))+' m to sample point';
    }catch{
      if(request===controller)el('speed').textContent='Road speed unavailable';
    }finally{clearTimeout(timeout);}
  }
  setInterval(()=>{if(!document.hidden&&!fleetMode&&!airMode)readRoad();},120000);
  function updateTimes(){
    if(lastSnapshot){
      const age=Math.max(0,Math.floor((Date.now()-lastSnapshot)/60000));
      el('airStatus').textContent=(age>=10?'Stale · ':'')+planes.length+' matches · '+clock.format(lastSnapshot)+' GST · '+age+' min ago';
    }
    el('opsTime').textContent=clock.format(new Date())+' GST  ·  '+new Date().toLocaleDateString('en-GB',{timeZone:'Asia/Dubai',weekday:'long',day:'numeric',month:'short'});
    let stale=0,moving=0;
    for(const item of fleet){
      const age=Math.max(0,Math.floor((Date.now()-item.time)/1000));
      const old=age>300;
      if(old)stale++;
      else if(item.speed>0)moving++;
      item.subtitle.textContent=types[item.type]+' · '+item.speed+' km/h · '+(old?'Stale · '+new Date(item.time).toLocaleString('en-GB',{timeZone:'Asia/Dubai'})+' GST':age+'s ago');
      item.marker.style.opacity=old?'.65':'1';
    }
    el('summary').textContent=fleet.length?fleet.length+' vehicles · '+moving+' moving · '+stale+' stale':remote?'No vehicle positions received':'No GPS data connected';
    el('resetGps').hidden=!fleet.length&&!remote;
  }
  function renderFleet(items){
    const last=selected?.name;
    for(const item of fleet)item.marker.remove();
    el('vehicles').replaceChildren();
    fleet=items;
    for(const item of fleet){
      makeRow(item,el('vehicles'));
      item.marker.textContent=types[item.type]+' · '+item.name;
      item.row.hidden=Boolean(selectedType&&item.type!==selectedType);
    }
    drawTypes();
    if(fleetMode)choose(filtered().find(p=>p.name===last)||filtered()[0],false);
    updateTimes();
  }
  async function loadFile(file,session,watch){
    if(file.size>1000000)throw Error('CSV must be under 1 MB.');
    const lines=(await file.text()).trim().split(/\r?\n/);
    if(session!==fileSession)return;
    const header=lines.shift().trim();
    const typed=header==='id,lat,lon,speed_kmh,updated_at,type';
    if(!typed&&header!=='id,lat,lon,speed_kmh,updated_at')throw Error('Use the column headers in the CSV template.');
    const items=new Map();
    for(const [index,line] of lines.entries()){
      if(!line.trim())continue;
      const fields=line.split(',').map(v=>v.trim());
      const [name,lat,lon,speed,stamp,rawType='other']=fields;
      const type=Object.hasOwn(types,rawType.toLowerCase())?rawType.toLowerCase():'other';
      const time=Date.parse(stamp);
      if(fields.length!==(typed?6:5)||fields.some(v=>!v)||name.length>40||!(lat>=24.91&&lat<=25.46&&lon>=54.97&&lon<=55.59&&speed>=0&&speed<=250)||!Number.isFinite(time)||!/(Z|[+-]\d\d:\d\d)$/i.test(stamp)||time>Date.now()+60000)throw Error('Check CSV row '+(index+2)+' for coordinates, speed and timestamp with timezone.');
      if(!items.has(name)||items.get(name).time<time)items.set(name,{name,time,speed:+speed,vehicle:true,type,code:type.slice(0,3).toUpperCase(),x:(lon-lon0)*east,y:(lat-lat0)*north,height:3});
    }
    if((!remote&&!items.size)||items.size>500)throw Error('Use up to 500 vehicles per feed.');
    const first=!fleet.length;
    renderFleet([...items.values()]);
    if(first&&fleetMode&&selected)move(selected.x,selected.y,1100);
    el('gpsInfo').textContent=(watch?'Watching local CSV · 15s refresh':'CSV snapshot')+' · Read '+clock.format(new Date())+' GST. Positions older than 5 minutes are stale.';
  }
  let remote=false;
  const feed=document.createElement('details');
  feed.innerHTML=`<summary style="cursor:pointer;color:#8ef3de;padding:8px 0">Connect automatic GPS feed</summary>
    <form><label>Public HTTPS feed URL<input required type="url" placeholder="https://…" style="display:block;box-sizing:border-box;width:100%;padding:9px;margin:8px 0"></label>
    <button class="primary">Connect · refresh every 15s</button></form>
    <p>Use a public, browser-readable feed without keys. CSV template or JSON array of up to 500 records with id, lat, lon, speed_kmh, updated_at (ISO with timezone) and type. Only this tab connects.</p>`;
  el('summary').after(feed,el('gpsInfo'));
  el('gpsInfo').textContent='No citywide vehicle GPS feed available. Road colours show traffic speeds. Connect a fleet feed or open a CSV.';
  async function readFeed(url){
    const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error('Feed HTTP '+r.status);
    if(Number(r.headers.get('content-length'))>1000000)throw Error('Feed exceeds 1 MB.');
    const body=(await r.text()).trim();
    if(body.length>1000000)throw Error('Feed exceeds 1 MB.');
    if(!/^[\[{]/.test(body))return new Blob([body]);
    let data;
    try{data=JSON.parse(body);}catch{throw Error('Invalid JSON.');}
    const rows=Array.isArray(data)?data:data?.vehicles;
    if(!Array.isArray(rows))throw Error('Expected a vehicle array.');
    const fields=['id','lat','lon','speed_kmh','updated_at','type'];
    return new Blob([[fields.join(','),...rows.map(row=>fields.map(k=>{
      const v=row?.[k]??(k==='type'?'other':'');
      if(!['string','number'].includes(typeof v)||/[,\r\n]/.test(v))throw Error('Invalid vehicle field.');
      return v;
    }).join(','))].join('\n')]);
  }
  feed.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    let url;
    try{url=new URL(feed.querySelector('input').value);}catch{}
    if(url?.protocol!=='https:'||url.username||url.password||url.search||url.hash){
      el('gpsInfo').textContent='Use a public HTTPS URL without credentials, query or fragment.';
      return;
    }
    feed.open=false;
    connect(()=>readFeed(url),true,true);
  };
  function connect(getFile,watch,online=false){
    clearTimeout(timer);
    if(remote||online){selectedType='';renderFleet([]);}
    remote=online;
    updateTimes();
    el('gpsInfo').textContent=online?'Connecting to GPS feed…':'Reading CSV…';
    const session=++fileSession;
    async function refresh(){
      try{
        if(!online||!document.hidden){
          await loadFile(await getFile(),session,watch);
          if(online&&session===fileSession)el('gpsInfo').textContent='GPS feed · '+clock.format(Date.now())+' GST · 15s refresh · Reports over 5 min old are stale.';
        }
      }
      catch(error){if(session===fileSession)el('gpsInfo').textContent='Read failed. '+error.message+(fleet.length?' Showing previous positions.':'');}
      if(session===fileSession&&watch)timer=setTimeout(refresh,15000);
    }
    refresh();
  }
  el('importGps').onclick=()=>el('csvFile').click();
  el('watchGps').hidden=!window.showOpenFilePicker;
  el('watchGps').onclick=async()=>{
    if(!window.showOpenFilePicker){el('csvFile').click();return;}
    try{
      const [handle]=await window.showOpenFilePicker({types:[{description:'Fleet CSV',accept:{'text/csv':['.csv']}}]});
      connect(()=>handle.getFile(),true);
    }catch(error){if(error.name!=='AbortError')el('gpsInfo').textContent='File watching unavailable. Open a CSV snapshot instead.';}
  };
  el('csvFile').onchange=e=>{
    const file=e.target.files[0];
    if(file)connect(()=>file,false);
    e.target.value='';
  };
  el('resetGps').onclick=()=>{
    ++fileSession;
    remote=false;
    feed.querySelector('input').value='';
    clearTimeout(timer);
    renderFleet([]);
    el('gpsInfo').textContent='Fleet cleared. Open a CSV to load positions.';
  };
  function filtered(){
    return fleet.filter(item=>!selectedType||item.type===selectedType);
  }
  function drawTypes(){
    el('types').replaceChildren();
    for(const [value,label] of Object.entries({'':'All vehicles',...types})){
      const button=document.createElement('button');
      const count=fleet.filter(p=>!value||p.type===value).length;
      button.textContent=label+' · '+count;
      button.setAttribute('aria-pressed',String(selectedType===value));
      button.onclick=()=>{
        selectedType=value;
        for(const p of fleet)p.row.hidden=Boolean(value&&p.type!==value);
        drawTypes();
        choose(filtered()[0],true);
      };
      el('types').append(button);
    }
  }
  drawTypes();
  let fetchingAir=false;
  async function refreshAir(){
    if(fetchingAir||document.hidden||!airMode)return;
    fetchingAir=true;
    try{
      const result=await fetch('https://raw.githubusercontent.com/Tejas888-tech/dubai-logistics-twin/air-data/freight.json',{cache:'no-cache',signal:AbortSignal.timeout(12000)});
      if(!result.ok)throw Error();
      const snapshot=await result.json();
      if(!Array.isArray(snapshot.aircraft)||!Number.isFinite(snapshot.now))throw Error();
      if(snapshot.now<=lastSnapshot)return;
      lastSnapshot=snapshot.now;
      const previous=selected?.name;
      for(const item of planes)item.marker.remove();
      el('airList').replaceChildren();
      planes=snapshot.aircraft.map(a=>{
        const item={air:true,vehicle:true,name:a.flight,code:'AIR',x:(a.lon-lon0)*east,y:(a.lat-lat0)*north,height:0,
          kind:a.operator+' · '+a.model+' · '+a.altitude+' · '+(a.speed===null?'Speed unavailable':a.speed+' km/h')+' · '+clock.format(a.time)+' GST'};
        makeRow(item,el('airList'));
        item.marker.textContent='✈ '+a.flight+' · '+clock.format(a.time);
        return item;
      });
      if(!planes.length)el('airList').textContent='No matching cargo operators in this report.';
      if(airMode)choose(planes.find(p=>p.name===previous)||planes[0],false);
      updateTimes();
    }catch{
      if(!lastSnapshot)el('airStatus').textContent='Aircraft feed unavailable. Retrying in 60 seconds.';
    }finally{fetchingAir=false;}
  }
  setInterval(refreshAir,60000);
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

  for(const hub of hubs)makeRow(hub,el('hubList'));
  if(home&&hubs.length)home(hubs[0]);
  choose(hubs[0],false);
  updateTimes();
  setInterval(updateTimes,1000);
  const position=new THREE.Vector3();
  return function drawMarkers(){
    camera.updateMatrixWorld();
    const occupied=[];
    const points=airMode?planes:fleetMode?filtered():hubs;
    for(const p of hubs)if(airMode||fleetMode)p.marker.hidden=true;
    for(const p of planes)if(!airMode)p.marker.hidden=true;
    for(const p of fleet)if(!fleetMode||p.row.hidden)p.marker.hidden=true;
    for(const p of [selected,...points.filter(p=>p!==selected)]){
      if(!p)continue;
      position.set(p.x,p.height+8,-p.y).project(camera);
      const x=(position.x+1)*innerWidth/2,y=(1-position.y)*innerHeight/2;
      const visible=position.z<1&&position.z>-1&&x>0&&x<innerWidth&&y>0&&y<innerHeight+50;
      p.marker.hidden=!visible||occupied.some(q=>Math.abs(q.x-x)<145&&Math.abs(q.y-y)<46);
      if(!p.marker.hidden){
        occupied.push({x,y});
        p.marker.style.transform='translate('+Math.round(x)+'px,'+Math.round(y-29)+'px) translate(-50%,-100%)';
      }
    }
  };
}
