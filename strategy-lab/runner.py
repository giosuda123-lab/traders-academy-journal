"""CSV/GZIP research runner. All times are New York bar-open timestamps."""
import csv,gzip,math,statistics,random,json,sys
from datetime import datetime,timedelta
from itertools import groupby
from zoneinfo import ZoneInfo
from strategy import EMASetup
from engine import execute_minute,close_position

STRATEGIES={'ema_pullback':EMASetup}
DEFAULT=dict(dynamic_enabled=True,target_timing='path',strategy='ema_pullback',instrument='ES',frame=5,ema=20,away=18,body=.25,zone=.35,entry_ticks=1,stop_ticks=1,budget=1000,initial_r=1.,actual_mult=2.,start='09:30',end='16:00',cutoff=6,ii='directional',pending=1,touch_only=False,cycle='single',sizing='whole',mes_fallback=False,return_ticks=1,buffer=0,min_mode='ticks',min_ticks=4,min_ratio=.1,execution='conservative',fee=0.,slippage=0,reset_daily=True,ema_scope='rth',from_date='',to_date='',early_closes={},tick=.25,point=50.)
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

def run(path,params=None,progress=lambda x:None):
    p=parameters(params or {});quality=dict(rows=0,duplicates=0,conflicting_duplicates=0,conflict_days=set(),skipped=[],shortened=[],sessions=0); setups=[STRATEGIES[p['strategy']](s,p) for s in (1,-1)];ema=None;warm=0;history=[];trades=[];st={'position':None,'order':None};rejected=0;seq=0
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
        source=allrows if p['ema_scope']=='all' else rth
        for b,rr in bars(source,p['frame']):
            within=bool(rr) and start<=minute_of(rr[0][0])<end
            eligible=active and valid and within
            if eligible:
                for minute in rr:
                    t=minute[0].isoformat(timespec='minutes');m=minute_of(minute[0]);cur=(t,*minute[1:])
                    if m>=end-p['cutoff']*p['frame'] or (st['order'] and st['order']['expires'] is not None and seq>=st['order']['expires']):st['order']=None
                    st,closed,filled,reject=execute_minute(st,cur,p);rejected+=int(reject)
                    if filled:
                        side=(closed or st['position'])['side'];next(s for s in setups if s.side==side).fill()
                    if closed:trades.append(dict(closed,id=len(trades)+1,date=day))
                    if m==end-1 and st['position']:
                        closed=close_position(st['position'],minute[4],t,'Session close',p,p['slippage']*p['tick']);trades.append(dict(closed,id=len(trades)+1,date=day));st['position']=None
                seq+=1
            if not b:continue
            update_ema(b);b['ema']=ema
            if not eligible or warm<p['ema']:continue
            history=(history+[b])[-3:]
            candidates=[]
            for setup in setups:
                signal,reset=setup.bar(b,history)
                if reset and st['order'] and st['order']['side']==setup.side:st['order']=None
                if signal:candidates.append(signal)
            if not st['position'] and not st['order'] and minute_of(rr[-1][0])+1<end-p['cutoff']*p['frame'] and len(candidates)==1:
                st['order']=dict(candidates[0],signal_close=(rr[-1][0]+timedelta(minutes=1)).isoformat(timespec='minutes'),expires=seq+p['pending'] if p['pending'] else None)
        if di%10==0:progress(dict(days=di+1,date=day,rows=quality['rows'],trades=len(trades)))
        last_day=day
    quality['conflict_days']=sorted(quality['conflict_days']);quality['last_day']=last_day;quality['rejected_orders']=rejected
    return dict(params=p,quality=quality,metrics=metrics(trades),groups=groups(trades),monte_carlo=monte_carlo(trades),trades=trades)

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

OPT_VALUES=dict(away=[10,15,18,20,25,30],ema=[10,20,30,50],body=[.2,.25,.4,.5],zone=[.2,.25,.35,.4],initial_r=[.5,1,1.5,2],actual_mult=[1,1.5,2,2.5,3],min_ticks=[0,2,4,6,8,10],buffer=[0,1],ii=['directional','off'],cutoff=[4,5,6,8])
def optimize(path,params,key,dev_start,dev_end,oos_end,progress=lambda x:None):
    if key not in OPT_VALUES or not dev_start<=dev_end<oos_end:raise ValueError('Choose a valid parameter and chronological development/OOS dates')
    oos_start=(datetime.fromisoformat(dev_end)+timedelta(days=1)).date().isoformat()
    rows=[]
    for i,value in enumerate(OPT_VALUES[key]):
        p=dict(params,from_date=dev_start,to_date=dev_end);p[key]=value
        if key=='min_ticks':p['min_mode']='ticks'
        progress(dict(phase='development',candidate=i+1,total=len(OPT_VALUES[key]),value=value))
        r=run(path,p);m=r['metrics'];rows.append(dict(value=value,trades=m['trades'],expectancy_r=m['expectancy_r'],net_initial_r=m['net_initial_r'],max_drawdown=m['max_drawdown'],profit_factor=m['profit_factor']))
    candidates=[r for r in rows if r['trades']>=20 and r['expectancy_r'] is not None]
    if not candidates:return dict(parameter=key,development=rows,selected=None,warning='No development candidate has at least 20 trades; OOS not evaluated')
    best=max(candidates,key=lambda r:r['expectancy_r']);p=dict(params,from_date=oos_start,to_date=oos_end);p[key]=best['value']
    if key=='min_ticks':p['min_mode']='ticks'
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
