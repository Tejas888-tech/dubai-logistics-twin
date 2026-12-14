// Configure only after verifying operator provenance and permission for public display.
// A public, authenticated-at-source proxy must supply anonymous, measured GPS fixes.
// Never put a private credential in the published site or accept a feed URL from the page URL.
function startVehicleReports(map){
 const source=null;
 if(!source)return;
 const state=document.getElementById('gpsState'),detail=document.getElementById('gpsDetail');
 const markers=L.layerGroup().addTo(map);
 const format=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dubai',hour:'2-digit',minute:'2-digit',second:'2-digit'});
 let rows=[],version=0,controller;
 function clear(message){
   rows=[];markers.clearLayers();state.textContent='Vehicle locations unavailable';detail.textContent=message;
 }
 function display(){
   markers.clearLayers();
   rows=rows.filter(r=>Date.now()-r.time<60000&&Date.now()>=r.time);
   if(!rows.length){clear('No current GPS reports. Vehicle count unknown.');return}
   state.textContent=rows.length+' recent GPS reports';
   detail.textContent=source.name+' · Last reported positions under 60 seconds old. Coverage is limited to participating vehicles.';
   for(const r of rows){
     const label=document.createElement('span');
     label.textContent=r.type+' · GPS fix '+format.format(r.time)+' GST';
     L.marker([r.lat,r.lon],{icon:vehicleIcon(r.type),title:label.textContent}).addTo(markers).bindPopup(label);
   }
 }
 function stop(){
   version++;controller?.abort();clear('No current GPS data. Vehicle count unknown.');
 }
 async function fetchFixes(){
   if(document.hidden||!navigator.onLine){stop();return}
   const run=++version;
   controller?.abort();controller=new AbortController();
   const timer=setTimeout(()=>controller.abort(),10000);
   try{
     const response=await fetch(source.url,{signal:controller.signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
     if(!response.ok)throw Error();
     const data=await response.json();
     if(run!==version)return;
     rows=currentFixes(data,Date.now());display();
   }catch{if(run===version)clear('GPS source unavailable. Vehicle count unknown.')}
   finally{clearTimeout(timer)}
 }
 fetchFixes();
 setInterval(fetchFixes,15000);
 setInterval(()=>{if(rows.some(r=>Date.now()-r.time>=60000))display()},1000);
 document.addEventListener('visibilitychange',()=>document.hidden?stop():fetchFixes());
 window.addEventListener('offline',stop);window.addEventListener('online',fetchFixes);
}

function currentFixes(data,now){
 const types=['Courier bike','Delivery van','Pickup','Box truck','Refrigerated truck','Flatbed','Container truck','Tanker'];
 if(!Array.isArray(data))throw Error('Expected an array of measured GPS positions');
 const latest=new Map();
 for(const r of data){
   if(r?.source!=='gps'||r.measured!==true||r.simulated!==false||typeof r.id!=='string'||!r.id.trim()||!types.includes(r.type))continue;
   if(!Number.isFinite(r.lat)||!Number.isFinite(r.lon)||r.lat<24.6||r.lat>25.6||r.lon<54.65||r.lon>55.85)continue;
   if(typeof r.updated_at!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(r.updated_at))continue;
   const time=Date.parse(r.updated_at);
   if(!Number.isFinite(time)||time>now||now-time>=60000||(latest.get(r.id)?.time??0)>=time)continue;
   latest.set(r.id,{lat:r.lat,lon:r.lon,type:r.type,time});
 }
 return [...latest.values()];
}
function vehicleIcon(type){
 const cargo={
 'Container truck':'<rect x="23" y="4" width="54" height="23" rx="1" fill="#b64d32"/><path d="M26 6H75M26 25H75" stroke="#f99066"/><path d="M27 16H75" stroke="#87341e" stroke-width="17" stroke-dasharray="2 3"/>',
 'Tanker':'<rect x="23" y="5" width="54" height="22" rx="11" fill="url(#steel)"/><path d="M36 6V26M63 6V26" stroke="#4d6574" stroke-width="2"/><path d="M24 19H76" stroke="#e05924" stroke-width="3"/>',
 'Flatbed':'<path fill="#977657" d="M23 22H78V27H23z"/><path d="M24 25H77" stroke="#ffd467" stroke-width="2" stroke-dasharray="5 4"/>',
 'Refrigerated truck':'<rect x="23" y="4" width="54" height="23" rx="2" fill="url(#steel)"/><path d="M24 20H76" stroke="#218aca" stroke-width="4"/><rect x="19" y="6" width="8" height="8" rx="2" fill="#495f70"/>',
 'Box truck':'<rect x="23" y="4" width="54" height="23" rx="1" fill="url(#steel)"/><path d="M26 7H74V24H26Z" fill="none" stroke="#98a7b3"/>',
 'Delivery van':'<path d="M15 8Q18 4 24 4H55Q60 4 60 10V28H17Z" fill="url(#steel)"/><path d="M26 8V26M52 8V26" stroke="#87949f"/>',
 'Pickup':'<path d="M20 10H31L34 17H62V28H20Z" fill="url(#steel)"/><path d="M22 11H30L32 17H22Z" fill="#233c4c"/>',
 'Courier bike':'<path d="M8 26L22 13L30 24H45L35 15H24M20 14L17 8H11" fill="none" stroke="#e74b27" stroke-width="4"/><rect x="33" y="3" width="17" height="16" rx="2" fill="#f4a423"/><path d="M34 8H50" stroke="#fff"/>'
 };
 const bike=type==='Courier bike',short=bike||type==='Delivery van'||type==='Pickup';
 const width=bike?40:short?52:66;
 const wheels=(bike?[9,45]:short?[12,50]:[12,59,70]).map(x=>'<g transform="translate('+x+' 28)"><circle r="6" fill="#17222b" stroke="#fff"/><circle r="3.2" fill="url(#steel)"/><circle r="1.5" fill="#49525d"/></g>').join('');
 const cab=bike?'':'<rect x="4" y="24" width="'+(short?57:73)+'" height="5" fill="#26303a"/><path d="M2 26V19L9 9Q10 7 14 7H21V27H2Z" fill="url(#steel)"/><path d="M5 18L11 10H18V18Z" fill="#1a4052"/><path stroke="#fff" d="M7 17L12 11"/><path stroke="#ef9238" stroke-width="3" d="M2 23H6"/><path stroke="#dc3d29" stroke-width="3" d="M'+(short?60:76)+' 20v5"/>';
 return L.divIcon({className:'truck-icon',iconSize:[width,30],iconAnchor:[width/2,29],html:'<svg width="100%" height="100%" viewBox="0 0 '+(bike?54:short?65:80)+' 44"><defs><linearGradient id="steel" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".45" stop-color="#e6edf3"/><stop offset="1" stop-color="#8595a3"/></linearGradient></defs>'+cargo[type]+cab+wheels+'<circle cx="'+(bike?27:short?32:40)+'" cy="39" r="4" fill="#00edaf" stroke="#042f37" stroke-width="2"/></svg>'});
}

