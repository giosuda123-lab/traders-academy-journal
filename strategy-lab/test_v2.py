import unittest
from strategy_v2 import EMASetupV2,alternative_signal,slope_at
from strategy import standard_signal,ii_signal
from runner import parameters,extended_metrics
from datetime import datetime,timedelta

def bar(i,o,h,l,c,side=1,ema=100,atr=4,lag=99):
    if side==-1:o,h,l,c,ema,lag=200-o,200-l,200-h,200-c,200-ema,200-lag
    return dict(time=(datetime(2024,1,4,9,30)+timedelta(minutes=5*i)).isoformat(timespec='minutes'),ohlc=[o,h,l,c],ema=ema,atr=atr,ema_lag={5:lag})
def setup(side=1,**kw):return EMASetupV2(side,parameters(dict(strategy='ema_pullback_v2',**kw)))
def push(s,b,hist):hist.append(b);return s.bar(b,hist[-3:])
def arm(s,n=18):
    hist=[]
    for i in range(n):push(s,bar(i,103,105,102,104,s.side),hist)
    return hist
class V2Tests(unittest.TestCase):
    def test_18_exact_bars_both_directions(self):
        for side in (1,-1):
            s=setup(side);hist=arm(s,17);self.assertFalse(s.armed);push(s,bar(17,103,105,102,104,side),hist);self.assertTrue(s.armed);self.assertFalse(s.active)
    def test_18th_touch_not_armed(self):
        for side in (1,-1):
            s=setup(side);hist=arm(s,17);self.assertIsNone(push(s,bar(17,100,104,100,104,side),hist)[0]);self.assertFalse(s.armed)
    def test_proximity_boundary(self):
        for side in (1,-1):
            for mode,ratio,ticks in [('ticks',.1,2),('atr',.125,2)]:
                s=setup(side,proximity_mode=mode,proximity_ratio=ratio,proximity_ticks=ticks);hist=arm(s);self.assertIsNotNone(push(s,bar(18,101,103,100.5,103,side),hist)[0]);self.assertTrue(s.active)
    def test_exact_and_outside_zone(self):
        for side in (1,-1):
            s=setup(side);hist=arm(s);self.assertIsNone(push(s,bar(18,101,103,100.5,103,side),hist)[0]);self.assertFalse(s.active)
            s=setup(side,proximity_mode='ticks',proximity_ticks=2,away_outside_zone=True);hist=[]
            for i in range(18):push(s,bar(i,101,103,100.5,103,side),hist)
            self.assertFalse(s.armed)
    def test_no_arming_on_18th_proximity(self):
        s=setup(proximity_mode='ticks');h=arm(s,17);self.assertIsNone(push(s,bar(17,101,103,100.5,103),h)[0]);self.assertTrue(s.armed);self.assertFalse(s.active)
    def test_reset_consecutive_and_rearm(self):
        for side in (1,-1):
            s=setup(side,max_consecutive_closes=2);h=arm(s);push(s,bar(18,100,101,99,99.5,side),h);order,reset=push(s,bar(19,100,101,99,99.5,side),h);self.assertTrue(reset);self.assertIsNone(order);self.assertFalse(s.armed);self.assertEqual(s.away,0)
            for i in range(20,37):push(s,bar(i,103,105,102,104,side),h)
            self.assertFalse(s.armed)
    def test_total_closes(self):
        s=setup(max_total_closes=2);h=arm(s);push(s,bar(18,100,101,99,99.5),h);push(s,bar(19,100,101,99,100.5),h);self.assertTrue(push(s,bar(20,100,101,99,99.5),h)[1]);self.assertEqual(s.diagnostic['total_closes'],2)
    def test_original_opposite_reset(self):
        for side in (1,-1):
            s=setup(side);h=arm(s);push(s,bar(18,98,99,97,98,side),h);self.assertTrue(push(s,bar(19,98,99,97,98,side),h)[1])
    def test_penetration_atr_boundary_and_history(self):
        for side in (1,-1):
            s=setup(side,penetration_mode='atr',penetration_ratio=.5);h=arm(s);self.assertFalse(push(s,bar(18,100,101,98,100,side),h)[1]);self.assertTrue(push(s,bar(19,100,101,97.75,100,side),h)[1]);self.assertEqual(s.diagnostic['max_penetration_ratio'],.5625)
    def test_slope_signal_blocks_not_reset(self):
        for side in (1,-1):
            s=setup(side,slope_mode='signal',min_slope=.2);h=arm(s);self.assertIsNone(push(s,bar(18,100,102,99,102,side,lag=100.1),h)[0]);self.assertTrue(s.active);self.assertIsNotNone(push(s,bar(19,100,102,99,102,side,lag=99),h)[0])
    def test_slope_boundary(self):
        for side in (1,-1):
            s=setup(side,slope_mode='signal',min_slope=.25);b=bar(0,100,102,99,102,side,lag=99);self.assertTrue(slope_at(b,s.p,side)[1]);b=bar(0,100,102,99,102,side,lag=99.5);self.assertFalse(slope_at(b,s.p,side)[1])
    def test_touch_slope_and_cancel_are_distinct(self):
        s=setup(slope_mode='touch_signal');h=arm(s);self.assertIsNone(push(s,bar(18,100,102,99,102,lag=100),h)[0]);self.assertTrue(s.active);self.assertIsNone(push(s,bar(19,100,102,99,102,lag=99),h)[0]);self.assertTrue(s.armed)
        s=setup(slope_mode='cancel');h=arm(s);self.assertTrue(push(s,bar(18,100,102,99,102,lag=100),h)[1]);self.assertFalse(s.armed)
    def test_duration_and_no_restart_on_retouch(self):
        s=setup(max_duration=2,signal_mode='standard');h=arm(s);self.assertFalse(push(s,bar(18,100,101,99,100),h)[1]);self.assertTrue(push(s,bar(19,100,101,99,100),h)[1]);self.assertEqual(s.diagnostic['bars_since_touch'],2)
    def test_duration_final_allowed_signal(self):
        s=setup(max_duration=2,signal_mode='standard');h=arm(s);push(s,bar(18,100,101,99,100),h);self.assertIsNotNone(push(s,bar(19,100,102,99,102),h)[0]);self.assertFalse(s.used)
    def test_location_both_sides(self):
        for side in (1,-1):
            s=setup(side,location_mode='close',signal_mode='standard');h=arm(s);self.assertIsNone(push(s,bar(18,98,99.75,97,99.75,side),h)[0]);self.assertTrue(s.active);self.assertIsNotNone(push(s,bar(19,99,102,98,102,side),h)[0])
    def test_body_vs_close(self):
        for side in (1,-1):
            for mode,ok in [('body',False),('close',True)]:
                s=setup(side,location_mode=mode,signal_mode='standard');h=arm(s);self.assertEqual(push(s,bar(18,99,102,98,102,side),h)[0] is not None,ok)
    def test_entry_beyond_independent(self):
        s=setup(entry_beyond_ema=True,signal_mode='standard');h=arm(s);self.assertIsNone(push(s,bar(18,98,99.5,97,99.5),h)[0]);self.assertTrue(s.active)
    def test_standard_boundary_and_alt(self):
        for side in (1,-1):
            s=setup(side,alt_body=.15,alt_zone=.15,alt_ticks=2);b=bar(0,103,104,100,104,side);self.assertTrue(standard_signal(b,side,.25,.35))
            b=bar(0,103.25,104,100,104,side);self.assertFalse(standard_signal(b,side,.25,.35));self.assertTrue(alternative_signal(b,side,s.p));self.assertFalse(alternative_signal(bar(0,104,104,100,104,side),side,s.p))
    def test_ii_still_strict(self):
        for side in (1,-1):
            h=[bar(0,100,104,96,100,side),bar(1,100,103,97,100,side),bar(2,100,102,98,100,side)];self.assertTrue(ii_signal(h,side,'classic'));h[-1]=bar(2,100,103.25,98,100,side);self.assertFalse(ii_signal(h,side,'classic'))
    def test_rejected_then_valid_signal(self):
        for side in (1,-1):
            s=setup(side,signal_mode='standard');h=arm(s);self.assertIsNone(push(s,bar(18,100,101,99,100,side),h)[0]);self.assertTrue(s.active);self.assertIsNotNone(push(s,bar(19,100,102,99,102,side),h)[0])
    def test_filters_do_not_mutate_open_position(self):
        s=setup(max_consecutive_closes=2);h=arm(s);order,_=push(s,bar(18,100,102,99,102),h);self.assertIsNotNone(order);before=order.copy();s.fill();push(s,bar(19,98,99,97,98),h);push(s,bar(20,98,99,97,98),h);self.assertEqual(order,before)
    def test_drawdown_zero_equity_and_recovery(self):
        ts=[dict(initial_r=r,entry_time=f'2024-01-0{i+1}T09:30',exit_time=f'2024-01-0{i+1}T12:00') for i,r in enumerate([-1,-1,3])];m=extended_metrics(ts);self.assertEqual(m['max_dd_trade_count_r'],2);self.assertEqual(m['max_dd_recovery_trades_r'],1);self.assertEqual(m['normalized_net_usd'],1000)


class RunnerOrderLifecycle(unittest.TestCase):
    def run_fixture(self,expire=True,reset=False):
        import csv,tempfile
        from unittest.mock import patch
        import runner
        class Synthetic(EMASetupV2):
            def bar(self,b,history):
                self.diagnostic={'standard_valid':True};self.reset_reason=None
                if self.side==-1:return None,False
                if b['time'].endswith('09:30'):
                    return dict(side=1,kind='stop',level=110.,stop=95.,signal=b['time'],touch=b['time'],pivot=b['time'],away_start=b['time'],distance=18,signal_type='standard'),False
                if b['time'].endswith('09:35'):
                    if reset:self.reset_reason='Synthetic setup invalidation';return None,True
                    return dict(side=1,kind='stop',level=101.,stop=95.,signal=b['time'],touch=b['time'],pivot=b['time'],away_start=b['time'],distance=18,signal_type='standard'),False
                return None,False
        with tempfile.NamedTemporaryFile(mode='w',suffix='.csv') as f:
            w=csv.writer(f);w.writerow(['datetime_et','open','high','low','close','volume']);t=datetime(2024,1,4,9,30)
            for i in range(390):
                h=102 if i>=10 else 100.5;w.writerow([(t+timedelta(minutes=i)).isoformat(),100,h,99.5,100,1])
            f.flush()
            with patch.dict(runner.STRATEGIES,{'ema_pullback_v2':Synthetic}):
                return runner.run(f.name,dict(strategy='ema_pullback_v2',ema=1,expire_at_close=expire,pending=0 if reset else 1),capture=True)
    def test_expired_pending_does_not_block_next_closed_bar(self):
        old=self.run_fixture(False);new=self.run_fixture(True)
        self.assertEqual(len(old['trades']),0);self.assertEqual(len(new['trades']),1);self.assertEqual(new['trades'][0]['signal'],'2024-01-04T09:35');self.assertEqual(new['trades'][0]['entry_time'],'2024-01-04T09:40')
        ev=new['visual']['days']['2024-01-04']['events'];cancel=next(e for e in ev if e['kind']=='Order Cancelled' and 'expired' in e['reason']);placed=[e for e in ev if e['kind']=='Order Placed'];self.assertLess(cancel['seq'],placed[-1]['seq']);self.assertEqual(cancel['time'],placed[-1]['time'])
    def test_invalidated_pending_cancelled_at_closed_bar(self):
        x=self.run_fixture(True,True);self.assertEqual(len(x['trades']),0);e=next(e for e in x['visual']['days']['2024-01-04']['events'] if e['kind']=='Order Cancelled');self.assertEqual(e['reason'],'Synthetic setup invalidation');self.assertEqual(e['time'],'2024-01-04T09:40')

if __name__=='__main__':unittest.main()
