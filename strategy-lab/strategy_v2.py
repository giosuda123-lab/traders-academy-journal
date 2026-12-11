"""V2 entry qualification. Position execution remains in engine.py."""
from strategy import EMASetup, standard_signal, ii_signal

V2_DEFAULTS=dict(proximity_mode='exact',proximity_ticks=2,proximity_ratio=.10,away_outside_zone=False,
    max_consecutive_closes=0,max_total_closes=0,penetration_mode='off',penetration_ratio=1.,penetration_ticks=8,
    slope_mode='off',slope_lookback=5,min_slope=.20,max_duration=0,location_mode='off',entry_beyond_ema=False,
    signal_mode='standard_ii',alt_body=.15,alt_zone=.15,alt_ticks=2,expire_at_close=True)

def alternative_signal(b,s,p):
    o,h,l,c=b['ohlc']
    # ES/MES prices are quarter-point ticks. Compare body and close in integer ticks.
    o,h,l,c=(round(x/p['tick']) for x in (o,h,l,c));r=h-l;body=s*(c-o);loc=c-l if s==1 else h-c
    return r>0 and body>0 and body>=p['alt_ticks'] and body+1e-9>=p['alt_body']*r and loc+1e-9>=(1-p['alt_zone'])*r

def tolerance(b,p):
    if p['proximity_mode']=='ticks':return p['proximity_ticks']*p['tick']
    if p['proximity_mode']=='atr':return None if b.get('atr') is None else b['atr']*p['proximity_ratio']
    return 0.

def slope_at(b,p,s):
    atr=b.get('atr');old=b.get('ema_lag',{}).get(p['slope_lookback']);value=(b['ema']-old)/atr if old is not None and atr and atr>0 else None
    return value, value is not None and s*value>0 and s*value+1e-12>=p['min_slope']

class EMASetupV2(EMASetup):
    def reset(self):
        super().reset();self.consecutive=0;self.total=0;self.duration=0;self.max_penetration=0.;self.max_penetration_ratio=0.;self.touch_slope_ok=True;self.had_signal=False;self.diagnostic={};self.state='IDLE';self.reset_reason=None
    def fill(self):
        super().fill();self.state='POSITION_OPEN'
    def bar(self,b,history):
        s=self.side;p=self.p;o,h,l,c=b['ohlc'];ema=b['ema'];favorable=h if s==1 else -l;adverse=l if s==1 else -h
        dist=adverse-s*ema;tol=tolerance(b,p);atr=b.get('atr');slope,slope_ok=slope_at(b,p,s)
        away=dist>0 and (not p['away_outside_zone'] or tol is not None and dist>tol);near=tol is not None and dist<=tol
        entry=(h+p['entry_ticks']*p['tick']) if s==1 else (l-p['entry_ticks']*p['tick'])
        std=standard_signal(b,s,p['body'],p['zone']);alt=alternative_signal(b,s,p);ii=ii_signal(history,s,p['ii']);mode=p['signal_mode']
        std_enabled=mode!='alternative';alt_enabled=mode in ('alternative','standard_alt','all');ii_enabled=mode in ('standard_ii','all') and p['ii']!='off'
        standard=std_enabled and std;alternative=alt_enabled and alt;inside=ii_enabled and ii
        loc=p['location_mode'];location_ok=loc=='off' or (s*(c-ema)>0 if loc=='close' else min(s*(o-ema),s*(c-ema))>0)
        beyond=s*(entry-ema)>0
        status=lambda enabled,ok:'DISABLED' if not enabled else 'PASS' if ok else 'FAIL'
        filters=dict(proximity=status(True,near),slope=status(p['slope_mode']!='off',slope_ok),location=status(loc!='off',location_ok),entry_beyond=status(p['entry_beyond_ema'],beyond),standard=status(std_enabled,std),alternative=status(alt_enabled,alt),inside_inside=status(ii_enabled,ii))
        self.reset_reason=None
        for key,enabled in [('consecutive',p['max_consecutive_closes']>0),('total',p['max_total_closes']>0),('penetration',p['penetration_mode']!='off'),('duration',p['max_duration']>0),('touch_slope',p['slope_mode']=='touch_signal')]:filters[key]='PENDING' if enabled else 'DISABLED'
        def snapshot(reason=None,accepted=False):
            self.diagnostic=dict(state=self.state,reason=reason,accepted=accepted,entry_status='QUALIFIED' if accepted else 'REJECTED: '+reason if reason else 'NOT_EVALUATED',pivot=self.pivot,touch=self.touch,filters=dict(filters),atr=atr,ema=ema,distance_points=dist,distance_ticks=dist/p['tick'],distance_atr=dist/atr if atr and atr>0 else None,tolerance=tol,slope=slope,slope_lookback=p['slope_lookback'],body_ticks=abs(c-o)/p['tick'],body_ratio=abs(c-o)/(h-l) if h>l else None,closing_location=(c-l)/(h-l) if h>l else None,bars_away=self.distance or self.away,bars_since_touch=self.duration,consecutive_closes=self.consecutive,total_closes=self.total,max_penetration=self.max_penetration,max_penetration_ratio=self.max_penetration_ratio,standard_valid=std,alternative_valid=alt,inside_inside_valid=ii,location_valid=location_ok,ohlc=list(b['ohlc']))
        def invalidate(reason):
            snapshot(reason);d=self.diagnostic;self.reset();self.reset_reason=reason;self.state='SETUP_INVALIDATED';d['state']=self.state;self.diagnostic=d;return None,True
        self.opposite=self.opposite+1 if favorable<s*ema else 0
        if self.opposite>=2:return invalidate('Two bars on opposite side of EMA')
        was_armed=self.armed
        if away:
            if not self.away:self.away_start=b['time']
            self.away+=1
        else:self.away=0
        if not self.armed and not away:self.peak=None;self.extreme=None
        if self.used:
            if p['cycle']=='single':return None,False
            if not away and self.peak is None:return None,False
            if away:self.used=False;self.active=False;self.consecutive=self.total=self.duration=0;self.max_penetration=self.max_penetration_ratio=0.;self.touch_slope_ok=True;self.had_signal=False
        # In proximity mode a near bar is the pullback trigger, not a new pivot.
        activates=was_armed and near and not self.active
        if not self.active and away and not activates:
            if self.peak is None or favorable>=self.peak:self.peak=favorable;self.pivot=b['time'];self.extreme=None
            elif self.extreme is None or adverse<self.extreme:self.extreme=adverse
        if self.away>=p['away'] and not self.active and not activates:
            self.armed=True;self.distance=self.away;self.cycle_start=self.away_start
        self.state='SETUP_ARMED' if self.armed else 'COUNTING_BARS_AWAY' if self.away else 'IDLE'
        if not self.armed:snapshot('Insufficient bars away');return None,False
        if p['slope_mode']=='cancel' and not slope_ok:return invalidate('EMA slope wrong direction or too flat')
        if activates:
            self.active=True;self.touch=b['time'];self.extreme=adverse if self.extreme is None else min(self.extreme,adverse);self.touch_slope_ok=slope_ok
        elif self.active:self.extreme=min(self.extreme,adverse)
        if not self.active:snapshot('EMA Distance Too Large');return None,False
        self.state='PULLBACK_ACTIVE';self.duration+=1;filters['proximity']='PASS'
        opposite_close=s*(c-ema)<0;self.consecutive=self.consecutive+1 if opposite_close else 0;self.total+=int(opposite_close)
        pen=max(0.,-dist);self.max_penetration=max(self.max_penetration,pen)
        if atr and atr>0:self.max_penetration_ratio=max(self.max_penetration_ratio,pen/atr)
        maxc=p['max_consecutive_closes'];maxt=p['max_total_closes'];dur=p['max_duration'];pm=p['penetration_mode']
        pen_ok=pm=='off' or (self.max_penetration<=p['penetration_ticks']*p['tick'] if pm=='ticks' else atr is not None and atr>0 and self.max_penetration_ratio<=p['penetration_ratio'])
        filters.update(consecutive=status(maxc>0,not maxc or self.consecutive<maxc),total=status(maxt>0,not maxt or self.total<maxt),penetration=status(pm!='off',pen_ok),duration=status(dur>0,not dur or self.duration<=dur),touch_slope=status(p['slope_mode']=='touch_signal',self.touch_slope_ok))
        for k,reason in [('consecutive','Too Many Consecutive Closes Beyond EMA'),('total','Too Many Total Closes Beyond EMA'),('penetration','Excessive Pullback Penetration'),('duration','Pullback Duration Exceeded')]:
            if filters[k]=='FAIL':return invalidate(reason)
        self.state='WAITING_FOR_SIGNAL';reasons=[]
        if p['touch_only'] and not near:reasons.append('Signal must touch EMA zone')
        if p['slope_mode']!='off' and not slope_ok:reasons.append('EMA Slope Wrong Direction / Too Flat')
        if p['slope_mode']=='touch_signal' and not self.touch_slope_ok:reasons.append('EMA Slope invalid at first touch')
        if not (standard or alternative or inside):
            r=h-l;body=s*(c-o);location=(c-l if s==1 else h-c)
            if r<=0:reasons.append('Zero range')
            elif std_enabled or alt_enabled:
                if body<=0:reasons.append('Signal direction failed / doji')
                if std_enabled and body+1e-9<p['body']*r:reasons.append('Standard body too small')
                if std_enabled and location+1e-9<(1-p['zone'])*r:reasons.append('Invalid standard closing location')
                if alt_enabled and body+1e-9<p['alt_ticks']*p['tick']:reasons.append('Alternative body ticks too small')
                if alt_enabled and body+1e-9<p['alt_body']*r:reasons.append('Alternative body percentage too small')
                if alt_enabled and location+1e-9<(1-p['alt_zone'])*r:reasons.append('Invalid alternative closing location')
            if ii_enabled and not ii:reasons.append('Invalid Inside Inside')
            if not reasons:reasons.append('No enabled valid signal')
        if not location_ok:reasons.append('Signal on Wrong Side of EMA')
        if p['entry_beyond_ema'] and not beyond:reasons.append('Entry on Wrong Side of EMA')
        if reasons:
            if dur and self.duration>=dur and not self.had_signal:
                filters['duration']='FAIL';return invalidate('Pullback Duration Exceeded; '+ '; '.join(reasons))
            snapshot('; '.join(reasons));return None,False
        stop=s*self.extreme-s*p['stop_ticks']*p['tick'];typ='both' if standard and inside and not alternative else '+'.join(k for k,ok in [('standard',standard),('alternative',alternative),('II',inside)] if ok)
        self.state='PENDING_ENTRY';self.had_signal=True;snapshot(accepted=True)
        return dict(side=s,kind='stop',level=entry,stop=stop,signal=b['time'],touch=self.touch,pivot=self.pivot,away_start=self.cycle_start,distance=self.distance,signal_type=typ),False
