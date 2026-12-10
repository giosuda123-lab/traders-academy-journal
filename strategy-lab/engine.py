"""Single net position, event-ordered OHLC execution. No signal sees an open bar."""
from copy import deepcopy
from math import floor,ceil

def small_risk(pos,p):
    a=pos['mae']; return a<=0 or (p['min_mode']=='ticks' and a+1e-9<p['min_ticks']*p['tick']) or (p['min_mode']=='ratio' and a+1e-9<p['min_ratio']*pos['risk'])

def round_target(x,s,tick):
    return (ceil(x/tick-1e-9) if s==1 else floor(x/tick+1e-9))*tick

def new_position(order,fill,t,p):
    s=order['side']; planned=s*(order['level']-order['stop']); risk=s*(fill-order['stop'])
    if planned<=0 or risk<=0: return None
    point=p['point']; symbol=p['instrument']; qty=p['budget']/(planned*point)
    if p['sizing']=='whole':
        qty=floor(qty+1e-9)
        if qty<1 and symbol=='ES' and p['mes_fallback']:
            point=5; symbol='MES'; qty=floor(p['budget']/(planned*point)+1e-9)
    if qty<=0: return None
    target=round_target(fill+s*risk*p['initial_r'],s,p['tick'])
    return dict(order,entry=fill,entry_time=t,risk=risk,planned_risk=planned,qty=qty,point=point,instrument=symbol,initial_target=target,target=target,mae=0.,mfe=0.,mae_time=t,events=[],ambiguous=False,excursion_ambiguous=False,dynamic_armed=False,last_updated_mae=-1.,entry_slippage=abs(fill-order['level']) if order['kind']=='stop' else 0.,budget_exceeded=risk*qty*point>p['budget']+1e-9)

def excursion(pos,x,t):
    d=pos['side']*(x-pos['entry']); pos['mfe']=max(pos['mfe'],d)
    if -d>pos['mae']+1e-9: pos['mae']=-d; pos['mae_time']=t
    if d<0 and pos['mae']>pos['last_updated_mae']+1e-9: pos['dynamic_armed']=True

def change_target(pos,t,p):
    if not p.get('dynamic_enabled',True) or not pos['dynamic_armed'] or pos['mae']<=0: return
    pos['dynamic_armed']=False; pos['last_updated_mae']=pos['mae']
    if small_risk(pos,p): return
    new=round_target(pos['entry']+pos['side']*p['actual_mult']*(pos['mae']+p['buffer']*p['tick']),pos['side'],p['tick'])
    if new!=pos['target']:
        event=dict(timestamp=t,previous_target=pos['target'],new_target=new,actual_risk_ticks=pos['mae']/p['tick'],reason='Actual Risk Updated')
        if p.get('target_timing','path')=='next_open':
            pos['scheduled_target']=event
        else:
            pos['events'].append(event)
            pos['target']=new

def close_position(pos,price,t,reason,p,slip=0.):
    # Market excursion ends at the executable quote; slippage is an execution cost.
    excursion(pos,price,t);fill=price-pos['side']*slip
    execution_mae=max(pos['mae'],pos['side']*(pos['entry']-fill));execution_mfe=max(pos['mfe'],pos['side']*(fill-pos['entry']))
    gross=pos['side']*(fill-pos['entry'])*pos['qty']*pos['point']; fees=2*p['fee']*pos['qty']; net=gross-fees
    ir=pos['risk']*pos['qty']*pos['point']; ar=pos['mae']*pos['qty']*pos['point']; small=small_risk(pos,p)
    return dict(pos,execution_mae_points=execution_mae,execution_mfe_points=execution_mfe,exit_quote=price,exit=fill,exit_time=t,exit_reason=reason,gross=gross,fees=fees,net=net,initial_risk=ir,actual_risk=ar,initial_risk_points=pos['risk'],initial_risk_ticks=pos['risk']/p['tick'],actual_risk_points=pos['mae'],actual_risk_ticks=pos['mae']/p['tick'],tick_size=p['tick'],tick_value=pos['point']*p['tick'],pullback_start=pos.get('pivot'),pullback_end=pos.get('signal'),initial_r=net/ir,actual_r=None if small or ar<=0 else net/ar,small_actual=small,slippage_cost=(pos['entry_slippage']+slip)*pos['qty']*pos['point'],target_changes=len(pos['events']),target_type='dynamic multiple' if len(pos['events'])>1 else 'dynamic' if pos['events'] else 'small initial' if small else 'initial')

def path_step(state,minute,p,high_first):
    """Process a monotone path in chronological segments, including opening gaps."""
    st=deepcopy(state); t,o,h,l,c,v=minute; points=[o,h,l,c] if high_first else [o,l,h,c]; closed=None; filled=False; rejected=False
    trace=p.get('trace',False); log=[]
    def record(kind,x,pos,segment,old_target=None):
        if trace:
            log.append(dict(timestamp=t,segment=segment,event=kind,price=x,entry=pos['entry'] if pos else None,mae=pos['mae'] if pos else None,mfe=pos['mfe'] if pos else None,old_tp=old_target,new_tp=pos['target'] if pos else None,scheduled_tp=(pos.get('scheduled_target') or {}).get('new_target') if pos else None,side=pos['side'] if pos else None,stop=pos['stop'] if pos else None,qty=pos['qty'] if pos else None,point=pos['point'] if pos else None,risk=pos['risk'] if pos else None,signal=pos.get('signal') if pos else None,initial_target=pos['initial_target'] if pos else None,initial_risk_usd=pos['risk']*pos['qty']*pos['point'] if pos else None,actual_risk_usd=pos['mae']*pos['qty']*pos['point'] if pos else None,actual_risk_ticks=pos['mae']/p['tick'] if pos else None,actual_ratio=pos['mae']/pos['risk'] if pos else None))
    pos=st['position']
    if pos and pos.get('scheduled_target'):
        event=pos.pop('scheduled_target');old=pos['target'];pos['target']=event['new_target'];pos['events'].append(dict(event,decision_timestamp=event['timestamp'],timestamp=t,activation_price=o));record('activate',o,pos,0,old)
    for i,end in enumerate(points):
        x=points[i-1] if i else o
        for _ in range(12):
            pos=st['position']; order=st['order']; events=[]
            def add(kind,level,side,priority):
                if side*(x-level)>=-1e-9: events.append((0,priority,kind,x))
                elif side*(end-level)>=-1e-9: events.append((abs(level-x),priority,kind,level))
            if pos:
                s=pos['side']; add('SL',pos['stop'],-s,0); add('TP',pos['target'],s,1)
                if p.get('dynamic_enabled',True) and pos['dynamic_armed'] and pos['mae']>0 and p.get('target_timing','path')=='path': add('update',pos['entry']+s*p['return_ticks']*p['tick'],s,2)
            elif order:
                if order['kind']=='market': events.append((0,0,'entry',x))
                else: add('entry',order['level'],order['side']*(1 if order['kind']=='stop' else -1),0)
            if not events:
                if pos: excursion(pos,end,t);record('mark',end,pos,i)
                break
            _,_,kind,x=min(events)
            if pos:
                old_mae=pos['mae'];excursion(pos,x,t)
                if pos['mae']>old_mae:record('mark',x,pos,i)
            if kind=='entry':
                slip=p['slippage']*p['tick'] if order['kind']!='limit' else 0
                pos=new_position(order,x+order['side']*slip,t,p); st['position']=pos; st['order']=None; filled=pos is not None; rejected=not filled
                if pos is None:
                    record('entry_rejected',x,None,i);break
                record('entry',pos['entry'],pos,i)
            elif kind=='update':
                old=pos['target'];change_target(pos,t,p);record('update' if old!=pos['target'] else 'return_no_change',x,pos,i,old)
            else:
                closed=close_position(pos,x,t,kind,p,p['slippage']*p['tick'] if kind=='SL' else 0); st['position']=None;record(kind,closed['exit'],closed,i); break
        else: raise RuntimeError('Execution event loop did not converge')
        if closed or rejected: break
    pos=st['position']
    if pos and p.get('dynamic_enabled',True) and p.get('target_timing','path')=='next_open' and pos['side']*(c-pos['entry'])>=p['return_ticks']*p['tick']-1e-9:
        old=pos['target'];was_armed=pos['dynamic_armed'] and pos['mae']>0;change_target(pos,t,p)
        if was_armed:record('schedule' if pos.get('scheduled_target') else 'close_no_change',c,pos,4,old)
    if trace:st['audit_log']=log;st['audit_path']='H-L' if high_first else 'L-H'
    return st,closed,filled,rejected

def signature(result,excursions=False):
    st,trade,filled,rejected=result; q=trade or st['position']
    return (filled,rejected,None if q is None else (q['entry'],q.get('exit'),q.get('exit_reason'),(q['mae'],q['mfe']) if excursions else None,q['target'],[(e['new_target'],e['actual_risk_ticks']) for e in q['events']]))

def execute_minute(state,minute,p):
    if not state['position'] and not state['order']: return state,None,False,False
    a=path_step(state,minute,p,True); b=path_step(state,minute,p,False)
    def score(r):
        st,trade,_,_=r; q=st['position']; value=trade['net'] if trade else (q['side']*(minute[4]-q['entry'])*q['qty']*q['point']-2*p['fee']*q['qty']) if q else 0
        return value,-((trade or q or {}).get('mae',0))
    result=a if p['execution']=='high_first' else b if p['execution']=='low_first' else min((a,b),key=score) if p['execution']=='conservative' else max((a,b),key=score)
    q=result[1] or result[0]['position']
    if q:
        if signature(a)!=signature(b): q['ambiguous']=True
        if signature(a,True)!=signature(b,True): q['excursion_ambiguous']=True
        def future(r):
            z=r[0]['position'];return None if z is None else (z['mae'],z['mfe'],z['dynamic_armed'],z['last_updated_mae'],z.get('scheduled_target'))
        if future(a)!=future(b):q['state_ambiguous']=True
        def decision(r):
            z=r[0]['position'];return None if z is None else (z['mae'],z['dynamic_armed'],z['last_updated_mae'],z.get('scheduled_target'))
        if decision(a)!=decision(b):q['management_ambiguous']=True
    if p.get('trace',False):
        out=result[0]
        if signature(a,True)!=signature(b,True) or (a[0].get('position') or {}).get('scheduled_target')!=(b[0].get('position') or {}).get('scheduled_target'):
            out['visual_alternatives']=[dict(path=z[0]['audit_path'],events=z[0]['audit_log'],filled=z[2],rejected=z[3],exit=(z[1] or {}).get('exit'),exit_reason=(z[1] or {}).get('exit_reason')) for z in (a,b)]
    return result
