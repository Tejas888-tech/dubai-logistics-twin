// Legacy bookmarks always lead to the real-data dashboard.
(function(){
 const here=new URL(location.href),spot=here.hash.slice(1).split(',').map(Number);
 let area=here.searchParams.get('area')==='dkp'?11:10;
 if(spot.length===5&&spot.every(Number.isFinite)){
   const [x,z]=spot;
   area=x< -7000&&z>6500?11:x>4000?10:9;
 }
 location.replace(new URL('./?area='+area+'&view=roads',here).href);
})();
