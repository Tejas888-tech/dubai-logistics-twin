/* Distance and bearing matching in the same local metres used by the 3D road mesh. */
function roadFlowIndex(roads) {
  const cells=new Map(), span=40, id=(x,y)=>x*100000+y;
  for(const edge of roads){
    if(edge.tun || edge.flowStart==null)continue;
    const f=edge.f;
    for(let i=0;i+5<f.length;i+=3){
      const x=f[i], y=f[i+1], dx=f[i+3]-x, dy=f[i+4]-y, length=Math.hypot(dx,dy);
      if(length<.1)continue;
      const radius=Math.min(10,Math.max(4,edge.w*.5+1));
      const part={x,y,dx:dx/length,dy:dy/length,length,radius,edge,start:edge.flowStart+i*2};
      const x0=Math.floor((Math.min(x,x+dx)-radius)/span),x1=Math.floor((Math.max(x,x+dx)+radius)/span);
      const y0=Math.floor((Math.min(y,y+dy)-radius)/span),y1=Math.floor((Math.max(y,y+dy)+radius)/span);
      for(let a=x0;a<=x1;a++)for(let b=y0;b<=y1;b++){
        const k=id(a,b);
        if(!cells.has(k))cells.set(k,[]);
        cells.get(k).push(part);
      }
    }
  }
  return function match(x,y,ux,uy,directed){
    const list=cells.get(id(Math.floor(x/span),Math.floor(y/span)));
    if(!list)return;
    let best,score=Infinity;
    for(const p of list){
      const dot=ux*p.dx+uy*p.dy;
      if(Math.abs(dot)<.91 || (directed&&p.edge.o&&dot<0))continue;
      const rx=x-p.x,ry=y-p.y,t=rx*p.dx+ry*p.dy;
      if(t<-.5||t>p.length+.5)continue;
      const offset=Math.abs(rx*p.dy-ry*p.dx);
      if(offset>p.radius)continue;
      const cost=offset+25*(1-Math.abs(dot))+(t<0||t>p.length?2:0);
      if(cost<score){best={p,forward:dot>=0};score=cost}
    }
    return best;
  };
}

function paintRoadFlow(tiles,match,attr){
  const hits=new Map();
  for(const lines of tiles)for(const {points,level,oneSide} of lines){
    for(let i=1;i<points.length;i++){
      const [x,y]=points[i-1],dx=points[i][0]-x,dy=points[i][1]-y,len=Math.hypot(dx,dy);
      if(len<.1)continue;
      const n=Math.ceil(len/4);
      for(let j=0;j<n;j++){
        const t=(j+.5)/n,m=match(x+t*dx,y+t*dy,dx/len,dy/len,oneSide);
        if(!m)continue;
        const {p,forward}=m;
        let h=hits.get(p);
        if(!h){h=[0,0,0,0];hits.set(p,h)}
        if(!oneSide||forward||p.edge.o){h[0]+=level*len/n;h[1]+=len/n}
        if(!oneSide||!forward||p.edge.o){h[2]+=level*len/n;h[3]+=len/n}
      }
    }
  }
  attr.array.fill(0);
  let count=0;
  for(const [p,h] of hits){
    const code=i=>h[i+1]<Math.min(8,p.length*.25)?0:h[i]/h[i+1]>=.8?1:h[i]/h[i+1]>=.4?2:3;
    const right=code(0),left=code(2);
    if(!right&&!left)continue;
    count++;
    for(let v=p.start;v<p.start+6;v++)attr.setXY(v,right,left);
  }
  attr.needsUpdate=true;
  return count;
}

function createTrafficLayer({roads,attribute,origin,status}){
  const [lat0,lon0,north,east]=origin;
  let key='', enabled=false, request='', next=0, controller, decoder, match;
  function clear(){attribute.array.fill(0);attribute.needsUpdate=true}
  function configure(k,on){
    controller?.abort();key=k;enabled=on;request='';next=0;clear();
    status(!on?'Traffic layer off':k?'Loading TomTom traffic…':'Enter a TomTom browser API key.');
  }
  async function tile(z,x,y,signal,VectorTile,Pbf){
    const url=new URL('https://api.tomtom.com/traffic/map/4/tile/flow/relative/'+z+'/'+x+'/'+y+'.pbf');
    url.searchParams.set('key',key);
    const response=await fetch(url,{cache:'no-cache',signal});
    if(!response.ok)throw Error('Flow tile unavailable');
    const layer=new VectorTile(new Pbf(new Uint8Array(await response.arrayBuffer()))).layers['Traffic flow'];
    if(!layer)return [];
    const out=[],size=2**z;
    for(let i=0;i<layer.length;i++){
      const f=layer.feature(i),p=f.properties;
      const level=p.road_closure?0:p.traffic_level;
      if(f.type!==2||!Number.isFinite(level)||level<0||level>1)continue;
      for(const line of f.loadGeometry()){
        const points=line.map(q=>[
          ((x+q.x/f.extent)/size*360-180-lon0)*east,
          (Math.atan(Math.sinh(Math.PI*(1-2*(y+q.y/f.extent)/size)))*180/Math.PI-lat0)*north
        ]);
        out.push({points,level,oneSide:p.traffic_road_coverage==='one_side'});
      }
    }
    return out;
  }
  async function update(target,distance){
    if(!enabled||!key||document.hidden)return;
    const lon=lon0+target.x/east,lat=lat0-target.z/north;
    if(lon<54.9||lon>55.7||lat<24.8||lat>25.5){
      if(request)configure(key,true);
      status('Move the map to Dubai to see traffic.');return;
    }
    const z=Math.max(11,Math.min(16,Math.floor(Math.log2(36000000/Math.max(1,distance)))));
    const x=Math.floor((lon+180)/360*2**z),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*2**z);
    const id=[z,x,y].join('/');
    if(request===id&&Date.now()<next)return;
    request=id;next=Date.now()+120000;controller?.abort();
    const job=controller=new AbortController(),timeout=setTimeout(()=>job.abort(),15000);
    status('Matching TomTom traffic to roads…');
    try{
      decoder??=Promise.all([import('https://cdn.jsdelivr.net/npm/@mapbox/vector-tile@2.0.4/+esm'),import('https://cdn.jsdelivr.net/npm/pbf@4.0.1/+esm')]);
      const [{VectorTile},{default:Pbf}]=await decoder;
      if(controller!==job||job.signal.aborted)return;
      match??=roadFlowIndex(roads);
      const tasks=[];
      for(let row=y-1;row<=y+1;row++)for(let col=x-1;col<=x+1;col++)tasks.push(tile(z,col,row,job.signal,VectorTile,Pbf));
      const results=await Promise.allSettled(tasks);
      if(controller!==job||job.signal.aborted)return;
      const valid=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
      const count=paintRoadFlow(valid,match,attribute);
      status(!valid.length?'Traffic unavailable · TomTom':!count?'No matched traffic in this view':valid.length<9?'Partial road flow · TomTom':'Live road flow · TomTom');
    }catch{if(controller===job){decoder=null;clear();status('Road flow unavailable · TomTom')}}
    finally{
      clearTimeout(timeout);
      if(controller===job&&job.signal.aborted){clear();status('Road flow timed out · TomTom')}
    }
  }
  return {configure,update};
}
