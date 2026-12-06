/* Pure geometry for the Opening Swing Setups editor. All positions are in
 * original slide pixels, not CSS pixels: responsive scaling is lossless. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 root.SwingMath=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const point=(x,y)=>({x:Number(x),y:Number(y)});
 const movePoint=(p,dx,dy)=>point(p.x+dx,p.y+dy);
 const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
 function validCalibration(c){
  return Boolean(c&&[c.y1,c.y2,c.price1,c.price2].every(Number.isFinite)&&
    Math.abs(c.y2-c.y1)>0.001&&Math.abs(c.price2-c.price1)>0.0000001);
 }
 function priceAt(y,c){
  if(!validCalibration(c))return null;
  return c.price1+(y-c.y1)*(c.price2-c.price1)/(c.y2-c.y1);
 }
 function differenceInPoints(y1,y2,c){
  if(!validCalibration(c))return null;
  return Math.abs(priceAt(y2,c)-priceAt(y1,c));
 }
 function measuredMove(a,b,c,calibration){
  const target=point(c.x+(b.x-a.x),c.y+(b.y-a.y));
  return {target,price:priceAt(target.y,calibration),
    points:differenceInPoints(a.y,b.y,calibration)};
 }
 function riskReward(entry,stop,side,enabled=[1,2,3],calibration){
  const n= Math.abs(entry.y-stop.y);
  if(n<0.01)return {error:"რისკი ნულოვანია. Entry და Stop გააცალკევე.",targets:[]};
  if(side==='long'&&stop.y<=entry.y)return {error:"Long-ის Stop უნდა იყოს Entry-ზე დაბლა.",targets:[]};
  if(side==='short'&&stop.y>=entry.y)return {error:"Short-ის Stop უნდა იყოს Entry-ზე მაღლა.",targets:[]};
  if(!['long','short'].includes(side))return {error:"აირჩიე Long ან Short.",targets:[]};
  const targets=enabled.filter(i=>[1,2,3].includes(i)).map(i=>{
    const y=entry.y+(side==='long'?-1:1)*i*n;
    return {multiple:i,y,price:priceAt(y,calibration),label:i+"R · 1:"+i};
  });
  return {error:null,riskPixels:n,riskPoints:differenceInPoints(entry.y,stop.y,calibration),targets};
 }
 function normalizedPointFromSvg(svg,clientX,clientY){
  const p=svg.createSVGPoint();p.x=clientX;p.y=clientY;
  const matrix=svg.getScreenCTM();
  if(!matrix)return null;
  const v=p.matrixTransform(matrix.inverse());
  return point(v.x,v.y);
 }
 return {point,movePoint,clamp,validCalibration,priceAt,differenceInPoints,measuredMove,riskReward,normalizedPointFromSvg};
});
