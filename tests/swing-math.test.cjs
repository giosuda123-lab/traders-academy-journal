// Run: node --test tests/swing-math.test.cjs
const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../assets/swing-math.js');
test('Measured Move bull and bear projection uses C+(B-A)',()=>{
 assert.deepEqual(M.measuredMove({x:100,y:500},{x:220,y:300},{x:310,y:460}).target,{x:430,y:260});
 assert.deepEqual(M.measuredMove({x:100,y:240},{x:220,y:440},{x:300,y:320}).target,{x:420,y:520});
});
test('RR Long 1R 2R 3R and Short 1R 2R 3R',()=>{
 const L=M.riskReward({x:200,y:300},{x:200,y:400},'long',[1,2,3]);
 const S=M.riskReward({x:200,y:400},{x:200,y:300},'short',[1,2,3]);
 assert.equal(L.error,null);assert.equal(S.error,null);
 assert.deepEqual(L.targets.map(t=>t.y),[200,100,0]);
 assert.deepEqual(S.targets.map(t=>t.y),[500,600,700]);
 assert.deepEqual(L.targets.map(t=>t.label),['1R · 1:1','2R · 1:2','3R · 1:3']);
});
test('RR validates zero risk and incorrect stop direction',()=>{
 assert.match(M.riskReward({x:1,y:4},{x:1,y:4},'long',[1]).error,/ნულოვანია/);
 assert.match(M.riskReward({x:1,y:400},{x:1,y:300},'long',[1]).error,/Long/);
 assert.match(M.riskReward({x:1,y:300},{x:1,y:400},'short',[1]).error,/Short/);
});
test('RR permits individually selected levels',()=>{
 const result=M.riskReward({x:200,y:300},{x:200,y:400},'long',[2]);
 assert.deepEqual(result.targets.map(t=>t.multiple),[2]);
 assert.equal(result.targets[0].y,100);
});
test('price calibration and vertical point measurement',()=>{
 const c={y1:100,price1:5400,y2:700,price2:5300};
 assert.equal(M.validCalibration(c),true);
 assert.equal(M.priceAt(400,c),5350);
 assert.equal(M.differenceInPoints(100,250,c),25);
 const mm=M.measuredMove({x:100,y:500},{x:220,y:300},{x:310,y:460},c);
 assert.equal(mm.price,M.priceAt(260,c));
 assert.equal(mm.points,M.differenceInPoints(500,300,c));
});
test('no absolute prices before calibration',()=>{
 assert.equal(M.priceAt(100,{}),null);
 assert.equal(M.differenceInPoints(100,300,{}),null);
 assert.equal(M.riskReward({x:10,y:200},{x:10,y:250},'long',[1]).targets[0].price,null);
});
test('invalid calibration rejected',()=>{
 assert.equal(M.validCalibration({y1:10,y2:10,price1:5400,price2:5300}),false);
 assert.equal(M.validCalibration({y1:10,y2:50,price1:5400,price2:5400}),false);
});
