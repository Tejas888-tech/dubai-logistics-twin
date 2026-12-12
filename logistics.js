function setupLogistics({city, roads, camera, move, key, home}) {
  const el = id => document.getElementById(id);
  const [lat0,lon0,north,east] = city.o;
  const clock = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Dubai'});
  const hubs = [];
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
    for(const point of [...hubs,...fleet]){
      point.row.setAttribute('aria-pressed',String(point===item));
      point.marker.className='loc'+(point===item?' active':'')+(point.vehicle?' vehicle':'');
    }
    if(!item)return;
    if(zoom){
      move(item.x,item.y,item.vehicle?650:1450);
      if(innerWidth<721)collapse(true);
    }
    if(!item.vehicle)readRoad();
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
  function mode(showFleet){
    fleetMode=showFleet;
    el('fleetTab').setAttribute('aria-pressed',String(showFleet));
    el('hubsTab').setAttribute('aria-pressed',String(!showFleet));
    el('hubsPane').hidden=showFleet;
    el('fleetPane').hidden=!showFleet;
    choose(showFleet?fleet[0]:hubs[0],false);
  }
  el('fleetTab').onclick=()=>mode(true);
  el('hubsTab').onclick=()=>mode(false);

  async function readRoad(){
    request?.abort();
    el('stamp').textContent='';
    if(!selected || fleetMode)return;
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
  setInterval(()=>{if(!document.hidden&&!fleetMode)readRoad();},120000);
  function updateTimes(){
    el('opsTime').textContent=clock.format(new Date())+' GST  ·  '+new Date().toLocaleDateString('en-GB',{timeZone:'Asia/Dubai',weekday:'long',day:'numeric',month:'short'});
    let stale=0,moving=0;
    for(const item of fleet){
      const age=Math.max(0,Math.floor((Date.now()-item.time)/1000));
      const old=age>300;
      if(old)stale++;
      else if(item.speed>0)moving++;
      item.subtitle.textContent=item.speed+' km/h · '+(old?'Stale · '+new Date(item.time).toLocaleString('en-GB',{timeZone:'Asia/Dubai'})+' GST':age+'s ago');
      item.marker.style.opacity=old?'.65':'1';
    }
    el('summary').textContent=fleet.length?fleet.length+' vehicles · '+moving+' moving · '+stale+' stale':'No GPS data connected';
    el('resetGps').hidden=!fleet.length;
  }
  function renderFleet(items){
    const last=selected?.name;
    for(const item of fleet)item.marker.remove();
    el('vehicles').replaceChildren();
    fleet=items;
    for(const item of fleet)makeRow(item,el('vehicles'));
    if(fleetMode)choose(fleet.find(p=>p.name===last)||fleet[0],false);
    updateTimes();
  }
  async function loadFile(file,session,watch){
    if(file.size>1000000)throw Error('CSV must be under 1 MB.');
    const lines=(await file.text()).trim().split(/\r?\n/);
    if(session!==fileSession)return;
    if(lines.shift().trim()!=='id,lat,lon,speed_kmh,updated_at')throw Error('Use the column headers in the CSV template.');
    const items=new Map();
    for(const [index,line] of lines.entries()){
      if(!line.trim())continue;
      const fields=line.split(',').map(v=>v.trim());
      const [name,lat,lon,speed,stamp]=fields;
      const time=Date.parse(stamp);
      if(fields.length!==5||fields.some(v=>!v)||name.length>40||!(lat>=24.91&&lat<=25.46&&lon>=54.97&&lon<=55.59&&speed>=0&&speed<=250)||!Number.isFinite(time)||!/(Z|[+-]\d\d:\d\d)$/i.test(stamp)||time>Date.now()+60000)throw Error('Check CSV row '+(index+2)+' for coordinates, speed and timestamp with timezone.');
      if(!items.has(name)||items.get(name).time<time)items.set(name,{name,time,speed:+speed,vehicle:true,code:'GPS',x:(lon-lon0)*east,y:(lat-lat0)*north,height:3});
    }
    if(!items.size||items.size>500)throw Error('Use 1–500 vehicles.');
    const first=!fleet.length;
    renderFleet([...items.values()]);
    if(first&&fleetMode)move(fleet[0].x,fleet[0].y,1100);
    el('gpsInfo').textContent=(watch?'Watching local CSV · 15s refresh':'CSV snapshot')+' · Read '+clock.format(new Date())+' GST. Positions older than 5 minutes are stale.';
  }
  function connect(getFile,watch){
    clearTimeout(timer);
    const session=++fileSession;
    async function refresh(){
      try{await loadFile(await getFile(),session,watch);}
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
    clearTimeout(timer);
    renderFleet([]);
    el('gpsInfo').textContent='Fleet cleared. Open a CSV to load positions.';
  };
  for(const hub of hubs)makeRow(hub,el('hubList'));
  if(home&&hubs.length)home(hubs[0]);
  choose(hubs[0],false);
  updateTimes();
  setInterval(updateTimes,1000);
  const position=new THREE.Vector3();
  return function drawMarkers(){
    camera.updateMatrixWorld();
    const occupied=[];
    const points=fleetMode?fleet:hubs;
    for(const p of fleetMode?hubs:fleet)p.marker.hidden=true;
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
