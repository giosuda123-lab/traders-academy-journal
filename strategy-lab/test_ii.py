"""Regression tests for strict three-bar containment and alternative signals."""
import unittest
from strategy import is_inside_bar,ii_signal,ii_evidence,standard_signal,EMASetup
from runner import parameters

def bar(i,h,l,o=None,c=None,ema=100):
    o=(h+l)/2 if o is None else o;c=o if c is None else c
    return dict(time=f'2024-01-04T13:{20+5*i:02}',ohlc=[o,h,l,c],ema=ema)

class StrictII(unittest.TestCase):
    def test_full_containment_both_directions(self):
        for side in (1,-1):
            for mode in ('classic','directional'):
                self.assertTrue(ii_signal([bar(0,110,90),bar(1,108,92),bar(2,106,94)],side,mode))
    def test_equal_both_bounds_allowed(self):
        for side in (1,-1):
            self.assertTrue(ii_signal([bar(i,110,90) for i in range(3)],side,'classic'))
    def test_each_one_tick_violation_both_sides(self):
        for ranges in (((110,90),(110.25,92),(108,94)),((110,90),(108,89.75),(106,94)),((110,90),(108,92),(108.25,94)),((110,90),(108,92),(106,91.75))):
            for side in (1,-1):
                for mode in ('directional','classic'):
                    with self.subTest(ranges=ranges,side=side,mode=mode):
                        self.assertFalse(ii_signal([bar(i,*r) for i,r in enumerate(ranges)],side,mode))
    def test_short_january4(self):
        bs=[bar(0,4749.75,4747.25,4747.75,4748.5),bar(1,4750.5,4748.25,4748.5,4749.75),bar(2,4751,4748.5,4749.75,4749.5)]
        self.assertFalse(ii_signal(bs,-1,'directional'));self.assertFalse(standard_signal(bs[-1],-1,.25,.35))
        ev=ii_evidence(bs,'classic');self.assertEqual(ev['checks'],[{'high_le_previous':False,'low_ge_previous':True}]*2);self.assertFalse(ev['pattern_valid'])
    def test_ii_independent_of_standard(self):
        for side in (1,-1):
            p=parameters({});s=EMASetup(side,p);s.armed=s.active=True;s.extreme=95 if side==1 else -105;s.cycle_start='2024-01-04T11:30';s.distance=18
            bs=[bar(0,110,90),bar(1,108,92),bar(2,106,94)]
            self.assertFalse(standard_signal(bs[-1],side,.25,.35));order,_=s.bar(bs[-1],bs);self.assertEqual(order['signal_type'],'II')
    def test_invalid_waits_standard(self):
        s=EMASetup(-1,parameters({}));s.armed=s.active=True;s.extreme=-105;s.cycle_start='2024-01-04T11:30';s.distance=18
        bs=[bar(0,104,95),bar(1,104.25,96),bar(2,104.5,97)]
        self.assertIsNone(s.bar(bs[-1],bs)[0]);self.assertTrue(s.active)
        x=bar(3,105,94,104.5,94.5);order,_=s.bar(x,bs[1:]+[x]);self.assertEqual(order['signal_type'],'standard')
    def test_off_and_insufficient(self):
        bs=[bar(i,110,90) for i in range(3)];self.assertFalse(ii_signal(bs,1,'off'));self.assertFalse(ii_signal(bs[:2],1,'classic'));self.assertTrue(ii_evidence(bs,'off')['pattern_valid']);self.assertFalse(ii_evidence(bs,'off')['signal_valid'])
    def test_legacy_parameter_migration(self):
        self.assertEqual(parameters({'ii':'directional'})['ii'],'classic');self.assertEqual(parameters({})['ii'],'classic');self.assertEqual(parameters({'ii':'off'})['ii'],'off')

if __name__=='__main__':unittest.main()
