const fs = require('node:fs');
const cargo = {
  RCR:'ROMCargo', FDX:'FedEx', UPS:'UPS Airlines', CLX:'Cargolux', GTI:'Atlas Air',
  BOX:'AeroLogic', GEC:'Lufthansa Cargo', ABW:'AirBridgeCargo', PAC:'Polar Air Cargo',
  BCS:'European Air Transport', DHK:'DHL Air UK', DAE:'DHL Bahrain',
  CKS:'Kalitta Air', AZG:'Silk Way West', ICL:'Challenge Airlines IL',
  AHK:'Air Hong Kong', LCO:'LATAM Cargo Chile', KYE:'Sky Lease Cargo'
};
async function main(){
  const response=await fetch('https://api.adsb.lol/v2/lat/25.15/lon/55.25/dist/22',{signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('ADS-B feed '+response.status);
  const {now,ac}=await response.json();
  if(!Number.isFinite(now)||Math.abs(Date.now()-now)>180000||!Array.isArray(ac))throw Error('Missing or stale feed');
  const aircraft=[];
  for(const a of ac){
    const flight=(a.flight||'').trim();
    const operator=a.r==='A6-EBK'?'Emirates SkyCargo':cargo[flight.slice(0,3)];
    if(!operator||!flight||!Number.isFinite(a.seen_pos)||a.seen_pos>90)continue;
    if(!(a.lat>=24.87&&a.lat<=25.455&&a.lon>=54.97&&a.lon<=55.59))continue;
    aircraft.push({flight,operator,model:a.t||'Aircraft',lat:a.lat,lon:a.lon,
      speed:Number.isFinite(a.gs)?Math.round(a.gs*1.852):null,
      altitude:a.alt_baro==='ground'?'Ground':Number.isFinite(a.alt_baro)?a.alt_baro+' ft':'Unknown altitude',
      time:Math.round(now-a.seen_pos*1000)});
  }
  fs.writeFileSync('freight.json',JSON.stringify({now,aircraft,source:'https://www.adsb.lol/ · ODbL 1.0'}));
  console.log('Freight operator matches:',aircraft.length);
}
main();
