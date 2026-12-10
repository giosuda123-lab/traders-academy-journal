"""Regression checks: visual observation must never modify trading decisions."""
import csv,tempfile,unittest
from datetime import datetime,timedelta
from runner import run,parameters
from engine import new_position,execute_minute

class VisualCapture(unittest.TestCase):
    def fixture(self):
        f=tempfile.NamedTemporaryFile(mode='w',suffix='.csv')
        w=csv.writer(f);w.writerow(['datetime_et','open','high','low','close','volume']);t=datetime(2026,1,2,9,30)
        for i in range(390):
            j=i//5;price=100 if j<20 else 100+(j-19)*2
            if j==40:o,h,l,c=117,144,113,143
            elif j==41:o,h,l,c=145,150,145,149
            else:o,h,l,c=price,price+.5,price-.5,price
            w.writerow([(t+timedelta(minutes=i)).isoformat(),o,h,l,c,1])
        f.flush();return f
    def test_capture_identity_and_reconciliation(self):
        with self.fixture() as f:
            for mode in ('path','next_open'):
                with self.subTest(mode=mode):
                    p=dict(ema=20,away=18,instrument='MES',sizing='normalized',ii='off',target_timing=mode)
                    before=run(f.name,p);after=run(f.name,p,capture=True)
                    self.assertEqual(before,{k:v for k,v in after.items() if k!='visual'})
                    self.assertTrue(after['trades'])
                    for t in after['trades']:
                        day=after['visual']['days'][t['date']];es=[e for e in day['events'] if e.get('trade_id')==t['id']]
                        entries=[e for e in es if e['kind']=='Order Filled'];exits=[e for e in es if e['kind']=='Position Closed'];updates=[e for e in es if e['kind']=='Target Updated'];risks=[e for e in es if e['kind']=='New Actual Risk']
                        self.assertEqual([(e['time'],e['price']) for e in entries],[(t['entry_time'],t['entry'])]);self.assertEqual([(e['time'],e['price']) for e in exits],[(t['exit_time'],t['exit'])])
                        self.assertEqual([(e['time'],e['new_tp']) for e in updates],[(e['timestamp'],e['new_target']) for e in t['events']])
                        self.assertTrue(all(e['time']>=t['entry_time'] for e in risks));self.assertEqual([e['mae'] for e in risks],sorted({e['mae'] for e in risks}));self.assertEqual(risks[-1]['mae'] if risks else 0,t['mae'])
                        self.assertEqual([e['seq'] for e in day['events']],list(range(len(day['events']))))
    def test_alternative_paths_are_preserved_not_selected_twice(self):
        p=parameters(dict(instrument='MES',execution='conservative'));p['trace']=True
        q=new_position(dict(side=1,kind='stop',level=100,stop=90),100,'2026-01-02T10:00',p)
        st,closed,_,_=execute_minute(dict(position=q,order=None),('2026-01-02T10:01',100,111,89,100,1),p)
        self.assertEqual(closed['exit_reason'],'SL');self.assertEqual({x['path'] for x in st['visual_alternatives']},{'H-L','L-H'});self.assertEqual({x['exit_reason'] for x in st['visual_alternatives']},{'SL','TP'})
    def test_next_open_schedule_separate_from_activation(self):
        p=parameters(dict(instrument='MES',execution='low_first',target_timing='next_open'));p['trace']=True
        q=new_position(dict(side=1,kind='stop',level=100,stop=90),100,'2026-01-02T10:00',p)
        st,closed,_,_=execute_minute(dict(position=q,order=None),('2026-01-02T10:01',100,105,98,102,1),p)
        self.assertIsNone(closed);self.assertIn('schedule',[e['event'] for e in st['audit_log']]);self.assertNotIn('activate',[e['event'] for e in st['audit_log']])
        st,closed,_,_=execute_minute(st,('2026-01-02T10:02',103,105,102,103,1),p)
        self.assertEqual(st['audit_log'][0]['event'],'activate');self.assertEqual(st['audit_log'][0]['timestamp'],'2026-01-02T10:02');self.assertEqual(closed['exit'],104)

if __name__=='__main__':unittest.main()
