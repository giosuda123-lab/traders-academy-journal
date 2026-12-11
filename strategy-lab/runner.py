"""CSV/GZIP research runner. All times are New York bar-open timestamps."""
import csv,gzip,math,statistics,random,json,sys
from datetime import datetime,timedelta
from itertools import groupby
from zoneinfo import ZoneInfo
from strategy import EMASetup,standard_signal,ii_signal,ii_evidence
from engine import execute_minute,close_position
from strategy_v2 import EMASetupV2,V2_DEFAULTS,tolerance,slope_at
from collections import deque

STRATEGIES={'ema_pullback':EMASetup,'ema_pullback_v2':EMASetupV2}
DEFAULT=dict(dynamic_enabled=True,target_timing='path',strategy='ema_pullback',instrument='ES',frame=5,ema=20,away=18,body=.25,zone=.35,entry_ticks=1,stop_ticks=1,budget=1000,initial_r=1.,actual_mult=2.,start='09:30',end='16:00',cutoff=6,ii='classic',pending=1,touch_only=False,cycle='single',sizing='whole',mes_fallback=False,return_ticks=1,buffer=0,min_mode='ticks',min_ticks=4,min_ratio=.1,execution='conservative',fee=0.,slippage=0,reset_daily=True,ema_scope='rth',from_date='',to_date='',early_closes={},tick=.25,point=50.)
DEFAULT.update(V2_DEFAULTS)
# Explicit, dataset-observed contiguous shortened days; not an official exchange calendar.
OBSERVED_SHORT={d:'13:00' for d in '2024-01-15 2024-02-19 2024-05-27 2024-06-19 2024-07-04 2024-09-02 2024-11-28 2025-01-20 2025-05-26 2025-06-19 2025-07-04 2025-09-01 2026-01-19 2026-02-16 2026-05-25 2026-06-19 2026-07-03 2026-09-07'.split()}
OBSERVED_SHORT.update({d:'13:15' for d in '2024-07-03 2024-11-29 2024-12-24 2025-07-03 2025-11-28 2025-12-24'.split()})

def minute_of(t): return t.hour*60+t.minute

def hm(s):
    h,m=map(int,s.split(':'))
    if not (0<=h<=23 and 0<=m<=59): raise ValueError('Invalid session time')
    return 60*h+m

def parameters(params):
    if set(params)-set(DEFAULT): raise ValueError('Unknown parameters')
    p=dict(DEFAULT,**params)
    if p['strategy'] not in STRATEGIES: raise ValueError('Unknown registered strategy')
    if p['instrument'] not in ('ES','MES'): raise ValueError('ES/MES only')
    p['point']=50. if p['instrument']=='ES' else 5.;p['tick']=.25
    for k in ('frame','ema','away','entry_ticks','stop_ticks','cutoff','pending','return_ticks','buffer','min_ticks','slippage'):
        if not isinstance(p[k],int) or not 0<=p[k]<=10000: raise ValueError('Invalid integer '+k)
    if min(p['frame'],p['ema'],p['away'],p['return_ticks'])<1 or p['frame']>60: raise ValueError('Invalid frame/EMA/away/return')
    for k in ('body','zone','min_ratio'):
        if not 0<=p[k]<=1: raise ValueError('Invalid ratio '+k)
    for k in ('budget','initial_r','actual_mult'):
        if not math.isfinite(p[k]) or p[k]<=0: raise ValueError('Invalid '+k)
    if not math.isfinite(p['fee']) or p['fee']<0: raise ValueError('Invalid fee')
    for k,opts in dict(ii=('off','directional','classic'),cycle=('single','multiple'),sizing=('whole','normalized'),min_mode=('off','ticks','ratio'),execution=('conservative','optimistic','high_first','low_first'),ema_scope=('rth','all'),target_timing=('path','next_open')).items():
        if p[k] not in opts: raise ValueError('Invalid '+k)
    for k in ('proximity_ticks','max_consecutive_closes','max_total_closes','penetration_ticks','slope_lookback','max_duration','alt_ticks'):
        if not isinstance(p[k],int) or not 0<=p[k]<=10000:raise ValueError('Invalid '+k)
    if not 1<=p['slope_lookback']<=1000 or p['alt_ticks']<1:raise ValueError('Invalid slope lookback / body ticks')
    for k in ('proximity_ratio','penetration_ratio','min_slope','alt_body','alt_zone'):
        if not isinstance(p[k],(int,float)) or not math.isfinite(p[k]) or p[k]<0 or (k in ('alt_body','alt_zone') and p[k]>1):raise ValueError('Invalid '+k)
    for k,opts in dict(proximity_mode=('exact','ticks','atr'),penetration_mode=('off','ticks','atr'),slope_mode=('off','signal','touch_signal','cancel'),location_mode=('off','close','body'),signal_mode=('standard','alternative','standard_alt','standard_ii','all')).items():
        if p[k] not in opts:raise ValueError('Invalid '+k)
    if not isinstance(p['expire_at_close'],bool):raise ValueError('Invalid expire_at_close')
    if p['strategy']=='ema_pullback_v2' and p['frame']!=5:raise ValueError('V2 requires 5-minute signal bars')
    # Legacy enabled setting now uses strict containment, never one-sided II.
    if p['ii']=='directional': p['ii']='classic'
    if hm(p['start'])%p['frame'] or hm(p['end'])%p['frame']: raise ValueError('Session bounds must align with signal timeframe')
    if hm(p['end'])<=hm(p['start']) or p['cutoff']*p['frame']>=hm(p['end'])-hm(p['start']): raise ValueError('Invalid session/cutoff')
    for k in ('from_date','to_date'):
        if p[k]: datetime.strptime(p[k],'%Y-%m-%d')
    if p['from_date'] and p['to_date'] and p['from_date']>p['to_date']: raise ValueError('Reversed date range')
    for day,end in p['early_closes'].items():
        datetime.strptime(day,'%Y-%m-%d');hm(end)
        if hm(end)%p['frame'] or hm(end)<=hm(p['start']): raise ValueError('Early close must align with timeframe and follow session start')
    return p

def read_days(path,quality):
    opener=gzip.open if str(path).endswith('.gz') else open
    with opener(path,'rt',encoding='utf-8-sig',newline='') as f:
        rows=csv.DictReader(f);fields=rows.fieldnames or [];col=next((k for k in ('datetime_et','timestamp','datetime','date') if k in fields),None)
        if not col or not set(('open','high','low','close','volume'))<=set(fields): raise ValueError('CSV requires datetime_et or timestamp, open, high, low, close, volume')
        def parsed():
            last=None;old=None
            for row in rows:
                quality['rows']+=1
                t=datetime.fromisoformat(row[col].replace('Z','+00:00'))
                if t.tzinfo: t=t.astimezone(ZoneInfo('America/New_York')).replace(tzinfo=None)
                elif col!='datetime_et': raise ValueError('Naive timestamp must use datetime_et header; otherwise provide UTC offset')
                if t.second or t.microsecond: raise ValueError('Expected minute-open timestamp')
                values=tuple(float(row[k]) for k in ('open','high','low','close','volume'));o,h,l,c,v=values
                if not all(map(math.isfinite,values)) or not l<=min(o,c)<=max(o,c)<=h or v<0: raise ValueError('Invalid OHLCV at '+str(t))
                if last and t<last: raise ValueError('CSV must be chronologically sorted in New York time')
                if t==last:
                    quality['duplicates']+=1
                    if values!=old:
                        quality['conflicting_duplicates']+=1
                        if 570<=minute_of(t)<960: quality['conflict_days'].add(t.date().isoformat())
                    continue
                last=t;old=values
                yield (t,*values)
        for day,items in groupby(parsed(),key=lambda r:r[0].date().isoformat()): yield day,list(items)

def bars(rows,frame):
    for _,g in groupby(rows,key=lambda r:minute_of(r[0])//frame):
        rr=list(g);t=rr[0][0]
        if len(rr)!=frame or minute_of(t)%frame or any((b[0]-a[0]).total_seconds()!=60 for a,b in zip(rr,rr[1:])): yield None,rr;continue
        yield dict(time=t.isoformat(timespec='minutes'),ohlc=[rr[0][1],max(r[2] for r in rr),min(r[3] for r in rr),rr[-1][4]],volume=sum(r[5] for r in rr)),rr

def metrics(trades):
    vals=[t['net'] for t in trades];r=[t['initial_r'] for t in trades];a=[t['actual_r'] for t in trades if t['actual_r'] is not None];n=len(vals);win=[v for v in vals if v>0];loss=[v for v in vals if v<0];gross=sum(win);negative=-sum(loss);equity=peak=dd=0.;curve=[];peak_time=None;duration=0.;w=l=mw=ml=0
    for t,v in zip(trades,vals):
        stamp=datetime.fromisoformat(t['exit_time']);equity+=v
        if peak_time is not None:duration=max(duration,(stamp-peak_time).total_seconds()/60 if equity-v<peak else 0)
        if equity>=peak: peak=equity;peak_time=stamp
        elif peak_time is None: peak_time=datetime.fromisoformat(t['entry_time'])
        dd=max(dd,peak-equity);duration=max(duration,(stamp-peak_time).total_seconds()/60 if equity<peak else 0);curve.append(dict(time=t['exit_time'],equity=equity,drawdown=equity-peak))
        w=w+1 if v>0 else 0;l=l+1 if v<0 else 0;mw=max(mw,w);ml=max(ml,l)
    mean=lambda x:statistics.mean(x) if x else None
    r_equity=r_peak=r_dd=0.;r_peak_time=None;r_duration=0.;r_under=False;r_curve=[];r_peak_index=0;r_duration_trades=0
    for idx,(t,v) in enumerate(zip(trades,r),1):
        stamp=datetime.fromisoformat(t['exit_time']);r_equity+=v
        if r_under:r_duration=max(r_duration,(stamp-r_peak_time).total_seconds()/60);r_duration_trades=max(r_duration_trades,idx-r_peak_index)
        if r_equity>=r_peak-1e-10:r_peak=max(r_equity,r_peak);r_peak_time=stamp;r_peak_index=idx;r_under=False
        else:
            if r_peak_time is None:r_peak_time=datetime.fromisoformat(t['entry_time'])
            r_under=True;r_duration=max(r_duration,(stamp-r_peak_time).total_seconds()/60);r_duration_trades=max(r_duration_trades,idx-r_peak_index)
        r_dd=max(r_dd,r_peak-r_equity);r_curve.append(dict(time=t['exit_time'],equity=r_equity,drawdown=r_equity-r_peak))
    if r_under and trades:
        horizon=datetime.fromisoformat(trades[-1]['exit_time']);r_duration=max(r_duration,(horizon-r_peak_time).total_seconds()/60)
    return dict(state_ambiguous=sum(t.get('state_ambiguous',False) for t in trades),management_ambiguous=sum(t.get('management_ambiguous',False) for t in trades),drawdown_trades_r=r_duration_trades,max_drawdown_r=r_dd,drawdown_minutes_r=r_duration,recovery_factor_r=sum(r)/r_dd if r_dd else None,curve_r=r_curve,drawdown_open_r=r_under,trades=n,wins=len(win),losses=len(loss),breakeven=n-len(win)-len(loss),win_rate=100*len(win)/n if n else None,gross_profit=sum(max(0,t['gross']) for t in trades),gross_loss=sum(max(0,-t['gross']) for t in trades),net_winning_profit=gross,net_losing_loss=negative,net_profit=sum(vals),profit_factor=gross/negative if negative else None,expectancy=mean(vals),average_winner=mean(win),average_loser=mean(loss),average_reward_risk=mean(win)/-mean(loss) if win and loss else None,max_drawdown=dd,drawdown_minutes=duration,recovery_factor=sum(vals)/dd if dd else None,max_wins=mw,max_losses=ml,holding_minutes=mean([(datetime.fromisoformat(t['exit_time'])-datetime.fromisoformat(t['entry_time'])).total_seconds()/60 for t in trades]),avg_initial_risk=mean([t['initial_risk'] for t in trades]),avg_actual_risk=mean([t['actual_risk'] for t in trades]),avg_actual_ratio=mean([t['actual_risk']/t['initial_risk'] for t in trades]),net_initial_r=sum(r),expectancy_r=mean(r),net_actual_r=sum(a) if a else None,actual_r_n=len(a),small_actual=sum(t['small_actual'] for t in trades),ambiguous=sum(t['ambiguous'] for t in trades),excursion_ambiguous=sum(t['excursion_ambiguous'] for t in trades),fees=sum(t['fees'] for t in trades),slippage_cost=sum(t['slippage_cost'] for t in trades),curve=curve)

def extended_metrics(trades):
    rs=[t['initial_r'] for t in trades];n=len(rs);eq=peak=0.;peak_i=-1;episode=None;episodes=[]
    for i,(t,r) in enumerate(zip(trades,rs)):
        eq+=r;stamp=t['exit_time']
        if eq>=peak-1e-10:
            if episode is not None:
                episode.update(recovery_date=stamp,recovery_trades=i-episode['bottom_i'],end_i=i,end=stamp);episodes.append(episode);episode=None
            peak=max(peak,eq);peak_i=i
        else:
            if episode is None:episode=dict(start=trades[peak_i]['exit_time'] if peak_i>=0 else trades[0]['entry_time'],start_i=peak_i,bottom=stamp,bottom_i=i,depth=peak-eq,recovery_date=None,recovery_trades=None)
            if peak-eq>episode['depth']:episode.update(bottom=stamp,bottom_i=i,depth=peak-eq)
    if episode is not None:episode.update(end=trades[-1]['exit_time'],end_i=n-1);episodes.append(episode)
    maxep=max(episodes,key=lambda e:e['depth'],default=None);mean=lambda v:statistics.mean(v) if v else None
    return dict(net_r_per_100=100*sum(rs)/n if n else None,normalized_net_usd=1000*sum(rs),average_winning_r=mean([x for x in rs if x>0]),average_losing_r=mean([x for x in rs if x<0]),average_dd_days_r=mean([(datetime.fromisoformat(e['end'])-datetime.fromisoformat(e['start'])).total_seconds()/86400 for e in episodes]),max_dd_start_r=maxep['start'] if maxep else None,max_dd_bottom_r=maxep['bottom'] if maxep else None,max_dd_recovery_r=maxep['recovery_date'] if maxep else None,max_dd_recovery_trades_r=maxep['recovery_trades'] if maxep else None,max_dd_trade_count_r=maxep['bottom_i']-maxep['start_i'] if maxep else 0)

def bucket(n,edges,labels): return next((lab for edge,lab in zip(edges,labels) if n<edge),labels[-1])
def groups(trades):
    result={}
    keys={'side':lambda t:'Long' if t['side']==1 else 'Short','distance':lambda t:bucket(t['distance'],[18,21,26,31,41,math.inf],['<18','18–20','21–25','26–30','31–40','41+']),'signal':lambda t:t['signal_type'],'actual_ratio':lambda t:bucket(t['actual_risk']/t['initial_risk'],[.1,.2,.3,.5,.75,1.000001,math.inf],['0–10%','10–20%','20–30%','30–50%','50–75%','75–100%','>100%']),'target':lambda t:t['target_type'],'hour':lambda t:t['entry_time'][11:13]+':00','weekday':lambda t:datetime.fromisoformat(t['entry_time']).strftime('%A'),'month':lambda t:t['entry_time'][:7],'year':lambda t:t['entry_time'][:4]}
    for name,key in keys.items():
        bins={}
        for t in trades: bins.setdefault(key(t),[]).append(t)
        result[name]={k:{x:v for x,v in metrics(ts).items() if x in ('trades','win_rate','profit_factor','net_initial_r','expectancy_r','net_profit','max_drawdown')} for k,ts in sorted(bins.items())}
    return result

def monte_carlo(trades,n=300):
    vals=[t['net'] for t in trades];rng=random.Random(2026);dds=[];streaks=[]
    if not vals:return None
    for _ in range(n):
        equity=peak=dd=0.;s=ms=0
        for v in rng.choices(vals,k=len(vals)):
            equity+=v;peak=max(peak,equity);dd=max(dd,peak-equity);s=s+1 if v<0 else 0;ms=max(s,ms)
        dds.append(dd);streaks.append(ms)
    def qs(x):
        x.sort();return {str(q):x[round((n-1)*q)] for q in (.05,.5,.95)}
    return dict(samples=n,drawdown=qs(dds),losing_streak=qs(streaks),method='IID bootstrap; ignores serial dependence; not a forecast')

def run(path,params=None,progress=lambda x:None,capture=False):
    p=parameters(params or {});quality=dict(rows=0,duplicates=0,conflicting_duplicates=0,conflict_days=set(),skipped=[],shortened=[],sessions=0); setups=[STRATEGIES[p['strategy']](s,p) for s in (1,-1)];ema=None;warm=0;history=[];trades=[];st={'position':None,'order':None};rejected=0;seq=0
    public_params=dict(p);visual={};v2=p['strategy']=='ema_pullback_v2';atr=None;tr_seed=[];prev_close=None;ema_lags=deque(maxlen=p['slope_lookback']+1)
    if capture:p['trace']=True
    mtm={'equity':0.,'equity_r':0.,'peak':0.,'peak_r':0.,'dd':0.,'dd_r':0.}
    def mark_equity(net,net_r):
        v=mtm['equity']+net;z=mtm['equity_r']+net_r;mtm['peak']=max(mtm['peak'],v);mtm['peak_r']=max(mtm['peak_r'],z);mtm['dd']=max(mtm['dd'],mtm['peak']-v);mtm['dd_r']=max(mtm['dd_r'],mtm['peak_r']-z)
    def mark_closed(t):
        mark_equity(t['net'],t['initial_r']);mtm['equity']+=t['net'];mtm['equity_r']+=t['initial_r']
    start=hm(p['start']);finish=hm(p['end']);alpha=2/(1+p['ema']);last_day=None
    def update_ema(b):
        nonlocal ema,warm
        if b: ema=b['ohlc'][3] if ema is None else ema+alpha*(b['ohlc'][3]-ema);warm+=1
    for di,(day,allrows) in enumerate(read_days(path,quality)):
        if p['to_date'] and day>p['to_date']: break
        end=min(finish,hm(p['early_closes'].get(day,p['end'])));rth=[r for r in allrows if start<=minute_of(r[0])<end];active=not p['from_date'] or day>=p['from_date'];valid=bool(rth) and day not in quality['conflict_days'] and [minute_of(r[0]) for r in rth]==list(range(start,end)) and all(r[0].weekday()<5 for r in rth)
        if active and rth and not valid:quality['skipped'].append(dict(date=day,observed=len(rth),expected=end-start))
        if active and valid:
            quality['sessions']+=1
            if end<finish:quality['shortened'].append(day)
        if p['reset_daily'] or not valid or not active:
            for setup in setups:setup.reset()
            history=[]
        st={'position':None,'order':None}
        journal={'events':[],'ema':[],'ambiguous':[],'start':start,'end':end,'valid':valid}; last_mae=0.;closed_signal_bars=[]
        if v2 and capture:journal['context']=[]
        def event(kind,t,**data):
            if capture and active and valid:journal['events'].append(dict(kind=kind,time=t,seq=len(journal['events']),**data))
        source=allrows if p['ema_scope']=='all' else rth
        for b,rr in bars(source,p['frame']):
            within=bool(rr) and start<=minute_of(rr[0][0])<end
            eligible=active and valid and within
            if eligible:
                for minute in rr:
                    t=minute[0].isoformat(timespec='minutes');m=minute_of(minute[0]);cur=(t,*minute[1:])
                    if m>=end-p['cutoff']*p['frame'] or (st['order'] and st['order']['expires'] is not None and seq>=st['order']['expires']):
                        if st['order']:event('Order Cancelled',t,order=dict(st['order']),reason='Session cutoff' if m>=end-p['cutoff']*p['frame'] else 'Order validity expired')
                        st['order']=None
                    st,closed,filled,reject=execute_minute(st,cur,p);rejected+=int(reject)
                    if capture:
                        log=st.pop('audit_log',[]);chosen=st.pop('audit_path',None);alternatives=st.pop('visual_alternatives',None)
                        tid=len(trades)+1 if filled or closed or st['position'] else None
                        if alternatives:journal['ambiguous'].append(dict(time=t,trade_id=tid,ohlc=list(minute[1:5]),chosen=chosen,paths=alternatives))
                        for row in log:
                            if v2 and row.get('entry') is not None and row.get('risk') and row.get('qty'):
                                net=row['side']*(row['price']-row['entry'])*row['qty']*row['point']-2*p['fee']*row['qty'];mark_equity(net,net/row['initial_risk_usd'])
                            kind=row['event'];detail={**row,'trade_id':tid,'path':chosen,'ohlc':list(minute[1:5])}
                            if kind=='entry':
                                last_mae=0.;event('Order Filled',t,**detail);event('Stop Loss Placed',t,**detail);event('Initial Target Placed',t,**detail)
                            elif kind=='entry_rejected':event('Order Rejected',t,**detail,reason='Invalid fill risk or position size')
                            else:
                                if row['mae'] is not None and row['mae']>last_mae+1e-9:
                                    last_mae=row['mae'];event('New Actual Risk',t,**detail)
                                if kind in ('update','return_no_change','schedule','close_no_change'):
                                    event('Positive Zone Re-entry',t,**detail)
                                    if kind=='update':event('Target Updated',t,**detail,reason='Actual Risk Updated')
                                    elif kind=='schedule':event('Target Update Scheduled',t,**detail,reason='Actual Risk Updated; next minute open')
                                    elif kind=='return_no_change' or kind=='close_no_change':
                                        a=row['mae'];risk=row['risk'];small=a<=0 or (p['min_mode']=='ticks' and a+1e-9<p['min_ticks']*p['tick']) or (p['min_mode']=='ratio' and a+1e-9<p['min_ratio']*risk)
                                        event('Target Unchanged',t,**detail,reason='Minimum Actual Risk' if small else 'No new target / not armed')
                                elif kind=='activate':event('Target Updated',t,**detail,reason='Scheduled target activated at minute open')
                                elif kind in ('SL','TP'):event('Stop Loss Hit' if kind=='SL' else 'Take Profit Hit',t,**detail)
                        if closed:event('Position Closed',t,trade_id=tid,price=closed['exit'],mae=closed['mae'],mfe=closed['mfe'],new_tp=closed['target'],reason=closed['exit_reason'],net=closed['net'],initial_r=closed['initial_r'])
                    if filled:
                        side=(closed or st['position'])['side'];next(s for s in setups if s.side==side).fill()
                    if closed:
                        if v2 and capture:mark_closed(closed)
                        trades.append(dict(closed,id=len(trades)+1,date=day))
                    if m==end-1 and st['position']:
                        closed=close_position(st['position'],minute[4],t,'Session close',p,p['slippage']*p['tick']);event('Position Closed',t,trade_id=len(trades)+1,price=closed['exit'],mae=closed['mae'],mfe=closed['mfe'],new_tp=closed['target'],reason=closed['exit_reason'],net=closed['net'],initial_r=closed['initial_r'])
                        if v2 and capture:mark_closed(closed)
                        trades.append(dict(closed,id=len(trades)+1,date=day));st['position']=None
                seq+=1
            if not b:continue
            update_ema(b);b['ema']=ema
            if v2:
                o,h,l,c=b['ohlc'];tr=max(h-l,abs(h-prev_close),abs(l-prev_close)) if prev_close is not None else h-l;prev_close=c
                if atr is None:
                    tr_seed.append(tr)
                    if len(tr_seed)==14:atr=sum(tr_seed)/14
                else:atr=(13*atr+tr)/14
                ema_lags.append(ema);b['atr']=atr;b['ema_lag']={p['slope_lookback']:ema_lags[0]} if len(ema_lags)>p['slope_lookback'] else {}
            if capture and active and valid and within:
                journal['ema'].append([b['time'],ema]);closed_signal_bars.append(b)
                if v2:journal['context'].append(dict(time=b['time'],ema=ema,atr=atr,tolerance=tolerance(b,p),slope=slope_at(b,p,1)[0]))
            if not eligible or warm<p['ema']:continue
            history=(history+[b])[-3:]
            candidates=[]
            close_time=(rr[-1][0]+timedelta(minutes=1)).isoformat(timespec='minutes');available=rr[-1][0].isoformat(timespec='minutes')
            if v2 and p['expire_at_close'] and st['order'] and st['order']['expires'] is not None and seq>=st['order']['expires']:
                event('Order Cancelled',close_time,available=available,order=dict(st['order']),reason='Order validity expired at signal close');st['order']=None
            for setup in setups:
                was_armed=setup.armed;was_active=setup.active;was_used=setup.used
                signal,reset=setup.bar(b,history)
                if capture:
                    o,h,l,c=b['ohlc'];side=setup.side;r=h-l;body=abs(c-o)/r if r else None;location=((c-l) if side==1 else (h-c))/r if r else None
                    details=dict(standard_valid=standard_signal(b,side,p['body'],p['zone']),inside_inside=ii_evidence(history,p['ii']),side=side,bar_time=b['time'],available=available,price=c,ema=ema,body=body,closing_location=location,bars_away=setup.distance,pivot=setup.pivot,touch=setup.touch,adverse_extreme=side*setup.extreme if setup.extreme is not None else None)
                    if v2:details['qualification']=setup.diagnostic
                    if reset:event('Setup Reset',close_time,**details,reason=(setup.reset_reason if v2 else 'Two bars on opposite side of EMA'))
                    if setup.armed and not was_armed:event('Setup Armed',close_time,**details,away_start=setup.cycle_start)
                    if setup.active and not was_active:event('EMA Touch',close_time,**details)
                    if signal:
                        pb=[x for x in closed_signal_bars if setup.pivot and x['time']>=setup.pivot]
                        complete=bool(pb and pb[0]['time']==setup.pivot)
                        event('Signal Detected',close_time,**details,order=dict(signal),pullback_high=max(x['ohlc'][1] for x in pb) if complete else None,pullback_low=min(x['ohlc'][2] for x in pb) if complete else None,pullback_range_basis='Observed closed bars from pivot through signal; not an additional strategy criterion')
                    elif v2 and not reset and (setup.armed or was_armed) and not setup.used:
                        event('Signal Rejected',close_time,**details,reason=setup.diagnostic.get('reason') or 'Setup not eligible')
                    elif not v2 and setup.active and not reset:
                        reasons=[]
                        if p['cycle']=='single' and was_used:reasons.append('Cycle already used')
                        if p['touch_only'] and (l if side==1 else -h)>side*ema:reasons.append('Signal must touch EMA')
                        if not standard_signal(b,side,p['body'],p['zone']):
                            if not r:reasons.append('Zero range')
                            elif side*(c-o)<=0:reasons.append('Standard direction failed')
                            if body is not None and abs(c-o)+1e-9<p['body']*r:reasons.append('Body below threshold')
                            if location is not None and location*r+1e-9<(1-p['zone'])*r:reasons.append('Closing location outside zone')
                        if not ii_signal(history,side,p['ii']):reasons.append('Inside Inside condition failed')
                        event('Signal Rejected',close_time,**details,reason='; '.join(reasons) or 'Setup not eligible')
                if reset and st['order'] and st['order']['side']==setup.side:
                    event('Order Cancelled',close_time,available=available,order=dict(st['order']),reason=(setup.reset_reason if v2 else 'Setup reset'));st['order']=None
                if signal:candidates.append(signal)
            if not st['position'] and not st['order'] and minute_of(rr[-1][0])+1<end-p['cutoff']*p['frame'] and len(candidates)==1:
                st['order']=dict(candidates[0],signal_close=(rr[-1][0]+timedelta(minutes=1)).isoformat(timespec='minutes'),expires=seq+p['pending'] if p['pending'] else None)
                if v2:next(s for s in setups if s.side==candidates[0]['side']).diagnostic['entry_status']='ORDER_PLACED'
                event('Order Placed',close_time,available=available,order=dict(st['order']),price=st['order']['level'])
            elif candidates:
                for candidate in candidates:
                    reason='Position open' if st['position'] else 'Pending order exists' if st['order'] else 'Session cutoff' if minute_of(rr[-1][0])+1>=end-p['cutoff']*p['frame'] else 'Conflicting candidates'
                    extra={}
                    if v2:
                        d=next(s for s in setups if s.side==candidate['side']).diagnostic;d['entry_status']='REJECTED: '+reason;extra=dict(side=candidate['side'],qualification=d,standard_valid=d['standard_valid'],inside_inside=ii_evidence(history,p['ii']))
                    event('Signal Rejected',close_time,available=available,bar_time=b['time'],order=dict(candidate),price=candidate['level'],reason=reason,**extra)
        if capture and active and valid:
            if st['order']:event('Order Cancelled',rth[-1][0].isoformat(timespec='minutes'),order=dict(st['order']),reason='Session end')
            visual[day]=journal
        if di%10==0:progress(dict(days=di+1,date=day,rows=quality['rows'],trades=len(trades)))
        last_day=day
    quality['conflict_days']=sorted(quality['conflict_days']);quality['last_day']=last_day;quality['rejected_orders']=rejected
    result=dict(params=public_params,quality=quality,metrics=metrics(trades),groups=groups(trades),monte_carlo=monte_carlo(trades),trades=trades)
    if v2:
        result['metrics'].update(extended_metrics(trades))
        if capture:result['metrics'].update(max_marked_drawdown=mtm['dd'],max_marked_drawdown_r=mtm['dd_r'])
    if capture:result['visual']=dict(version=3 if v2 else 2,days=visual,assumption='Simulated OHLC paths; sequence within minute, not tick timestamps')
    return result

def trade_chart(path,params,day,frame=5):
    p=parameters(params);quality=dict(rows=0,duplicates=0,conflicting_duplicates=0,conflict_days=set());ema=None;alpha=2/(p['ema']+1)
    for date,allrows in read_days(path,quality):
        start=hm(p['start']);end=min(hm(p['end']),hm(p['early_closes'].get(date,p['end'])));rth=[r for r in allrows if start<=minute_of(r[0])<end];source=allrows if p['ema_scope']=='all' else rth;signals=[]
        for b,_ in bars(source,p['frame']):
            if not b:continue
            ema=b['ohlc'][3] if ema is None else ema+alpha*(b['ohlc'][3]-ema)
            if date==day: signals.append([b['time'],ema])
        if date==day:
            return dict(bars=[dict(b,ema=next((e for t,e in signals if t==b['time']),None)) for b,_ in bars(rth,frame) if b],ema=signals,frame=frame)
        if date>day:break
    raise ValueError('Trade date unavailable')

OPT_VALUES=dict(away=[10,15,18,20,25,30],ema=[10,20,30,50],body=[.2,.25,.4,.5],zone=[.2,.25,.35,.4],initial_r=[.5,1,1.5,2],actual_mult=[1,1.5,2,2.5,3],min_ticks=[0,2,4,6,8,10],buffer=[0,1],ii=['classic','off'],cutoff=[4,5,6,8])
OPT_VALUES.update(proximity_ticks=[0,1,2,3,4,6,8],proximity_ratio=[.05,.10,.15,.20,.25,.30],max_consecutive_closes=[0,2,3,4,5],max_total_closes=[0,2,3,4,5],penetration_ratio=[.25,.50,.75,1,1.25,1.5],penetration_ticks=[4,8,12,16],slope_lookback=[3,5,8,10],min_slope=[0,.05,.10,.15,.20,.30,.40,.50],max_duration=[0,2,3,4,5,6,8,10],location_mode=['off','close','body'],body=[.10,.15,.20,.25,.30,.35,.40])
def sensitivity_value(p,key,value):
    p[key]=value
    if key=='min_ticks':p['min_mode']='ticks'
    if key in ('proximity_ticks','proximity_ratio','max_consecutive_closes','max_total_closes','penetration_ratio','penetration_ticks','slope_lookback','min_slope','max_duration','location_mode'):
        if p.get('strategy')!='ema_pullback_v2':raise ValueError('Choose EMA Pullback V2 for new filter research')
        if key=='proximity_ticks':p['proximity_mode']='ticks'
        if key=='proximity_ratio':p['proximity_mode']='atr'
        if key=='penetration_ticks':p['penetration_mode']='ticks'
        if key=='penetration_ratio':p['penetration_mode']='atr'
        if key in ('min_slope','slope_lookback') and p.get('slope_mode','off')=='off':p['slope_mode']='signal'

def optimize(path,params,key,dev_start,dev_end,oos_end,progress=lambda x:None):
    if key not in OPT_VALUES or not dev_start<=dev_end<oos_end:raise ValueError('Choose a valid parameter and chronological development/OOS dates')
    oos_start=(datetime.fromisoformat(dev_end)+timedelta(days=1)).date().isoformat()
    rows=[]
    for i,value in enumerate(OPT_VALUES[key]):
        p=dict(params,from_date=dev_start,to_date=dev_end);sensitivity_value(p,key,value)
        progress(dict(phase='development',candidate=i+1,total=len(OPT_VALUES[key]),value=value))
        r=run(path,p);m=r['metrics'];rows.append(dict(value=value,trades=m['trades'],expectancy_r=m['expectancy_r'],net_initial_r=m['net_initial_r'],max_drawdown=m['max_drawdown'],profit_factor=m['profit_factor']))
    candidates=[r for r in rows if r['trades']>=20 and r['expectancy_r'] is not None]
    if not candidates:return dict(parameter=key,development=rows,selected=None,warning='No development candidate has at least 20 trades; OOS not evaluated')
    best=max(candidates,key=lambda r:r['expectancy_r']);p=dict(params,from_date=oos_start,to_date=oos_end);sensitivity_value(p,key,best['value'])
    progress(dict(phase='OOS',selected=best['value']));result=run(path,p)
    return dict(parameter=key,development=rows,selected=best['value'],oos=result,warning='Development-selected maximum expectancy R; 20-trade minimum is exploratory, not proof. OOS must not be reused for tuning.')

def walk_forward(path,params,key,windows,progress=lambda x:None):
    if not 1<=len(windows)<=12:raise ValueError('Supply 1–12 windows')
    previous=None;out=[]
    for i,(start,end,test_end) in enumerate(windows):
        if previous and end<previous:raise ValueError('OOS windows must not overlap')
        progress(dict(window=i+1,total=len(windows)));out.append(optimize(path,params,key,start,end,test_end,progress));previous=test_end
    return out

if __name__=='__main__':
    if len(sys.argv)<3:raise SystemExit('python runner.py history.csv[.gz] result.json [params.json]')
    params=json.load(open(sys.argv[3])) if len(sys.argv)>3 else {}
    result=run(sys.argv[1],params,lambda p:print(p,file=sys.stderr) if p['days']%100==1 else None)
    with open(sys.argv[2],'w') as f:json.dump(result,f,ensure_ascii=False,allow_nan=False)
