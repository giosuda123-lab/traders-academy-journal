import unittest
from engine import new_position,execute_minute,excursion,change_target,close_position
from runner import parameters,metrics
class Audit(unittest.TestCase):
 def position(self,side=1,**kw):
  p=parameters(dict(instrument='ES',**kw));return new_position(dict(side=side,kind='stop',level=100,stop=100-side*10),100,'2026-01-02T10:00',p),p
 def step(self,q,p,ohlc,t='2026-01-02T10:01'):return execute_minute(dict(position=q,order=None),(t,*ohlc,1),p)
 def test_max_monotonic(self):
  q,p=self.position();excursion(q,98,'a');change_target(q,'b',p);excursion(q,99,'c');change_target(q,'d',p);self.assertEqual((q['mae'],q['target'],len(q['events'])),(2,104,1))
 def test_no_cap(self):
  q,p=self.position();excursion(q,94,'a');change_target(q,'b',p);self.assertEqual(q['target'],112)
 def test_fixed(self):
  q,p=self.position(dynamic_enabled=False);st,t,_,_=self.step(q,p,(100,105,98,102));self.assertIsNone(t);self.assertEqual(st['position']['target'],110)
 def test_ratio_boundary(self):
  q,p=self.position(min_mode='ratio',min_ratio=.2);excursion(q,98.25,'a');change_target(q,'b',p);self.assertEqual(q['target'],110);excursion(q,98,'c');change_target(q,'d',p);self.assertEqual(q['target'],104)
 def test_ratio_raw_before_buffer(self):
  q,p=self.position(min_mode='ratio',min_ratio=.2,buffer=1);excursion(q,98.25,'a');change_target(q,'b',p);self.assertEqual(q['target'],110)
 def test_same_minute_path_valid(self):
  q,p=self.position(execution='low_first');_,t,_,_=self.step(q,p,(100,105,98,102));self.assertEqual((t['exit'],t['mae']),(104,2))
 def test_defer_no_retroactive(self):
  q,p=self.position(execution='low_first',target_timing='next_open');st,t,_,_=self.step(q,p,(100,105,98,102));self.assertIsNone(t);q=st['position'];self.assertEqual((q['target'],q['scheduled_target']['new_target'],q['events']),(110,104,[]));st,t,_,_=self.step(q,p,(103,103.75,102,103),'2026-01-02T10:02');self.assertIsNone(t);self.assertEqual(st['position']['events'][0]['timestamp'],'2026-01-02T10:02')
 def test_defer_marketability(self):
  q,p=self.position(execution='low_first',target_timing='next_open');st,t,_,_=self.step(q,p,(100,105,98,104));st,t,_,_=self.step(st['position'],p,(106,107,103,104),'2026-01-02T10:02');self.assertEqual((t['exit'],t['events'][0]['activation_price']),(106,106))
 def test_old_target_priority(self):
  q,p=self.position(execution='low_first',target_timing='next_open');_,t,_,_=self.step(q,p,(100,111,98,102));self.assertEqual((t['exit'],t['events']),(110,[]))
 def test_close_negative_no_schedule(self):
  q,p=self.position(execution='low_first',target_timing='next_open');st,t,_,_=self.step(q,p,(100,105,98,99));self.assertIsNone(st['position'].get('scheduled_target'))
 def test_short_defer(self):
  q,p=self.position(-1,execution='high_first',target_timing='next_open');st,t,_,_=self.step(q,p,(100,102,95,98));self.assertEqual(st['position']['scheduled_target']['new_target'],96);_,t,_,_=self.step(st['position'],p,(94,97,93,95),'2026-01-02T10:02');self.assertEqual(t['exit'],94)
 def test_exit_slippage_separate(self):
  q,p=self.position(slippage=1);t=close_position(q,90,'x','SL',p,.25);self.assertEqual((t['mae'],t['execution_mae_points'],t['exit']),(10,10.25,89.75))
 def test_duration_recovery(self):
  q,p=self.position();ts=[]
  for i,exit in enumerate([101,99,101]):
   z=new_position(dict(side=1,kind='stop',level=100,stop=90),100,f'2026-01-0{i+2}T10:00',p);ts.append(close_position(z,exit,f'2026-01-0{i+2}T10:01','TP',p))
  m=metrics(ts);self.assertEqual((m['drawdown_minutes_r'],m['drawdown_minutes'],m['drawdown_trades_r']),(2880,2880,2))
if __name__=='__main__':unittest.main()
