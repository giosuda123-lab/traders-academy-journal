import unittest,tempfile,csv
from runner import parameters,run,metrics
from strategy import EMASetup,standard_signal,ii_signal
from engine import new_position,excursion,change_target,execute_minute,small_risk

def b(i,o=101,h=104,l=101,c=103,ema=100):return dict(time=f'2026-01-02T{i//12+9:02}:{i%12*5:02}',ohlc=[o,h,l,c],ema=ema)
def mirror(x):return dict(x,ohlc=[200-x['ohlc'][0],200-x['ohlc'][2],200-x['ohlc'][1],200-x['ohlc'][3]])
class Tests(unittest.TestCase):
 def setUp(self): self.p=parameters(dict(instrument='MES',budget=1000,sizing='whole'))
 def advance(self,n,side=1):
  s=EMASetup(side,self.p);history=[]
  for i in range(n):
   bar=b(i);bar=bar if side==1 else mirror(bar);history=(history+[bar])[-3:];s.bar(bar,history)
  return s,history
 def position(self,side=1,**kwargs):
  p=dict(self.p,**kwargs);return new_position(dict(side=side,kind='stop',level=100,stop=100-side*10),100,'2026-01-02T10:00',p),p
 def test_17(self):self.assertFalse(self.advance(17)[0].armed)
 def test_18(self):self.assertTrue(self.advance(18)[0].armed)
 def test_touch_18(self):
  s,h=self.advance(17);x=b(17,l=100);self.assertIsNone(s.bar(x,h+[x])[0]);self.assertFalse(s.armed)
 def test_touch_25(self):
  s,h=self.advance(24);x=b(24,o=100,l=99,c=103);order,_=s.bar(x,h+[x]);self.assertEqual(order['distance'],24);self.assertEqual(order['stop'],98.75)
 def test_body_boundary(self):self.assertTrue(standard_signal(b(0,o=102,h=104,l=100,c=103),1,.25,.35))
 def test_close_boundary(self):self.assertTrue(standard_signal(b(0,o=100,h=120,l=100,c=113),1,.25,.35))
 def test_ii_equal(self):self.assertTrue(ii_signal([b(i) for i in range(3)],1,'directional'))
 def test_dynamic_8(self):
  q,p=self.position();excursion(q,98,'x');change_target(q,'x',p);self.assertEqual(q['target'],104)
 def test_dynamic_10(self):
  q,p=self.position();excursion(q,98,'x');change_target(q,'x',p);excursion(q,97.5,'y');change_target(q,'y',p);self.assertEqual(q['target'],105)
 def test_buffer(self):
  q,p=self.position(buffer=1);excursion(q,97.5,'x');change_target(q,'x',p);self.assertEqual(q['target'],105.5)
 def test_small(self):
  q,p=self.position();excursion(q,99.75,'x');change_target(q,'x',p);self.assertEqual(q['target'],110);self.assertTrue(small_risk(q,p))
 def test_reset(self):
  s,h=self.advance(18);x=b(18,o=99,h=99,l=97,c=98);s.bar(x,h+[x]);self.assertTrue(s.armed);_,reset=s.bar(x,h+[x]);self.assertTrue(reset);self.assertFalse(s.armed)
 def test_entry_stop_same_minute(self):
  p=self.p;order=dict(side=1,kind='stop',level=100,stop=98);state=dict(order=order,position=None)
  _,t,filled,_=execute_minute(state,('2026-01-02T10:01',99,101,97,99,1),p);self.assertTrue(filled);self.assertEqual(t['exit_reason'],'SL');self.assertTrue(t['ambiguous'])
 def test_sl_tp_same_minute(self):
  q,p=self.position();st,t,_,_=execute_minute(dict(order=None,position=q),('2026-01-02T10:01',100,111,89,100,1),p);self.assertEqual(t['exit_reason'],'SL');self.assertIsNone(st['position']);self.assertTrue(t['ambiguous'])
 def test_no_after_exit(self):
  q,p=self.position(execution='high_first');st,t,_,_=execute_minute(dict(order=None,position=q),('2026-01-02T10:01',100,111,89,100,1),p);self.assertEqual(t['exit_reason'],'TP');self.assertEqual(t['mae'],0);self.assertEqual(t['target_changes'],0)
 def test_no_before_entry(self):
  p=dict(self.p,execution='low_first');order=dict(side=1,kind='stop',level=100,stop=90);st,t,_,_=execute_minute(dict(order=order,position=None),('2026-01-02T10:01',99,101,94,100,1),p);self.assertIsNone(t);self.assertEqual(st['position']['mae'],0)
 def test_short(self):
  s,h=self.advance(24,-1);x=mirror(b(24,o=100,l=99,c=103));order,_=s.bar(x,h+[x]);self.assertEqual(order['stop'],101.25);self.assertEqual(order['side'],-1);q,p=self.position(-1);excursion(q,102,'x');change_target(q,'x',p);self.assertEqual(q['target'],96)
 def test_dynamic_old_target_priority(self):
  q,p=self.position();q['target']=100.25;excursion(q,98,'x');_,t,_,_=execute_minute(dict(order=None,position=q),('2026-01-02T10:01',99,103,98,101,1),p);self.assertEqual(t['exit'],100.25);self.assertEqual(t['target_changes'],0)
 def test_cutoff_no_fill_signal_bar(self):
  # Whole RTH with EMA period 1: no signal can qualify due EMA=close; validate session processing.
  from datetime import datetime,timedelta
  with tempfile.NamedTemporaryFile(mode='w',suffix='.csv') as f:
   w=csv.writer(f);w.writerow(['datetime_et','open','high','low','close','volume']);t=datetime(2026,1,2,9,30)
   for i in range(390):w.writerow([(t+timedelta(minutes=i)).isoformat(),100,101,99,100,1])
   f.flush();r=run(f.name,dict(ema=1,away=1));self.assertEqual(r['quality']['sessions'],1);self.assertEqual(r['metrics']['trades'],0)
 def test_signal_fill_and_cutoff(self):
  from datetime import datetime,timedelta
  with tempfile.NamedTemporaryFile(mode='w',suffix='.csv') as f:
   w=csv.writer(f);w.writerow(['datetime_et','open','high','low','close','volume']);t=datetime(2026,1,2,9,30)
   # 20-bar warm-up; then 18 fully above EMA, then touch. Pending only after close.
   for i in range(390):
    j=i//5;price=100 if j<20 else 100+(j-19)*2
    if j==40: o,h,l,c=117,144,113,143
    elif j==41:o,h,l,c=145,150,145,149
    else:o,h,l,c=price,price+.5,price-.5,price
    w.writerow([(t+timedelta(minutes=i)).isoformat(),o,h,l,c,1])
   f.flush();r=run(f.name,dict(ema=20,away=18,instrument='MES',sizing='normalized',ii='off'))
   for trade in r['trades']:
    self.assertGreaterEqual(datetime.fromisoformat(trade['entry_time']),datetime.fromisoformat(trade['signal'])+timedelta(minutes=5))
    self.assertLess(trade['entry_time'][11:],'15:30')
   self.assertTrue(r['trades'],'fixture must generate a trade')
 def test_no_entry_in_last_six(self):
  from datetime import datetime,timedelta
  with tempfile.NamedTemporaryFile(mode='w',suffix='.csv') as f:
   w=csv.writer(f);w.writerow(['datetime_et','open','high','low','close','volume']);t=datetime(2026,1,2,9,30)
   for i in range(390):
    j=i//5;price=100 if j<52 else 100+(j-51)*2
    if j==71:o,h,l,c=117,144,113,143
    elif j==72:o,h,l,c=145,150,145,149
    else:o,h,l,c=price,price+.5,price-.5,price
    w.writerow([(t+timedelta(minutes=i)).isoformat(),o,h,l,c,1])
   f.flush();r=run(f.name,dict(ema=20,away=18,instrument='MES',sizing='normalized',ii='off'))
   self.assertEqual(r['metrics']['trades'],0)
   r=run(f.name,dict(ema=20,away=18,instrument='MES',sizing='normalized',ii='off',cutoff=0))
   self.assertTrue(r['trades'],'same fixture should trade without cutoff')
 def test_sizing(self):
  q,p=self.position();self.assertEqual(q['qty'],20);q,p=self.position(sizing='normalized',budget=123);self.assertAlmostEqual(q['risk']*q['qty']*q['point'],123)
if __name__=='__main__':unittest.main()
