"""EMA Pullback strategy: receives closed signal bars only."""
def standard_signal(b, side, body, zone):
    o,h,l,c=b['ohlc']; r=h-l
    return r>0 and side*(c-o)>0 and abs(c-o)+1e-9>=body*r and ((c-l) if side==1 else (h-c))+1e-9>=(1-zone)*r

def is_inside_bar(current, previous):
    return current['ohlc'][1] <= previous['ohlc'][1] and current['ohlc'][2] >= previous['ohlc'][2]

def ii_signal(bars, side, mode):
    # `side` is retained for compatibility; containment is direction-independent.
    return mode!='off' and len(bars)>=3 and is_inside_bar(bars[-2], bars[-3]) and is_inside_bar(bars[-1], bars[-2])

def ii_evidence(bars, mode):
    last=bars[-3:]
    checks=[dict(high_le_previous=b['ohlc'][1]<=a['ohlc'][1],low_ge_previous=b['ohlc'][2]>=a['ohlc'][2]) for a,b in zip(last,last[1:])]
    pattern=len(last)==3 and all(c['high_le_previous'] and c['low_ge_previous'] for c in checks)
    return dict(bars=[dict(time=b['time'],ohlc=list(b['ohlc'])) for b in last],checks=checks,pattern_valid=pattern,enabled=mode!='off',signal_valid=pattern and mode!='off')

class EMASetup:
    def __init__(self, side, p):
        self.side=side; self.p=p; self.reset()
    def reset(self):
        self.away=0; self.armed=False; self.active=False; self.used=False; self.opposite=0
        self.peak=None; self.pivot=None; self.extreme=None; self.touch=None; self.distance=0; self.away_start=None
    def fill(self):
        self.used=True; self.active=False; self.peak=None; self.away=0
    def bar(self,b,history):
        s=self.side; p=self.p; o,h,l,c=b['ohlc']; ema=b['ema']; favorable=h if s==1 else -l; adverse=l if s==1 else -h
        away=adverse>s*ema; opposite=favorable<s*ema
        self.opposite=self.opposite+1 if opposite else 0
        if self.opposite>=2:
            self.reset(); return None,True
        if away:
            if not self.away: self.away_start=b['time']
            self.away+=1
        else: self.away=0
        if not self.armed and not away:
            self.peak=None; self.extreme=None
        if self.used:
            if p['cycle']=='single': return None,False
            if not away and self.peak is None: return None,False
            if away: self.used=False; self.active=False
        if not self.active and away:
            if self.peak is None or favorable>=self.peak:
                self.peak=favorable; self.pivot=b['time']; self.extreme=None
            elif self.extreme is None or adverse<self.extreme: self.extreme=adverse
        if self.away>=p['away'] and not self.active:
            self.armed=True; self.distance=self.away; self.cycle_start=self.away_start
        if not self.armed: return None,False
        if not away and not self.active:
            self.active=True; self.touch=b['time']; self.extreme=adverse if self.extreme is None else min(self.extreme,adverse)
        elif self.active: self.extreme=min(self.extreme,adverse)
        if not self.active or (p['touch_only'] and away): return None,False
        standard=standard_signal(b,s,p['body'],p['zone']); ii=ii_signal(history,s,p['ii'])
        if not (standard or ii): return None,False
        tick=p['tick']; entry=(h+p['entry_ticks']*tick) if s==1 else (l-p['entry_ticks']*tick)
        stop=s*self.extreme-s*p['stop_ticks']*tick
        return dict(side=s,kind='stop',level=entry,stop=stop,signal=b['time'],touch=self.touch,pivot=self.pivot,away_start=self.cycle_start,distance=self.distance,signal_type='both' if standard and ii else 'standard' if standard else 'II'),False
