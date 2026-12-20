import json
import math
import secrets
from pathlib import Path
from ml import (
    predict_wait_rf,
    simulate_missed_turn_risk,
    forecast_stall,
    recommend_activities,
)

CONFIG = json.loads(Path(__file__).with_name('stalls.json').read_text(encoding='utf-8'))
CALL_WINDOW = int(CONFIG['callWindowSeconds'])
GRACE_WINDOW = int(CONFIG['graceWindowSeconds'])
MIN_SERVICE_SEC = int(CONFIG['minServiceDurationSeconds'])
MAX_SERVICE_SEC = int(CONFIG['maxServiceDurationSeconds'])
SAFETY_MIN = int(CONFIG['safetyBufferMinMinutes'])
SAFETY_RATIO = float(CONFIG['safetyBufferRatio'])
WALK_MATRIX = CONFIG['walkingMinutes']


class Error(Exception):
    def __init__(self, message, status=409):
        super().__init__(message)
        self.status = status


def require(condition, message="Queue changed. Refresh and try again.", status=409):
    if not condition:
        raise Error(message, status)


def user_is_fixture(t):
    return t['owner'].startswith('sample-')


def walk_time(from_id, to_id):
    if from_id == to_id:
        return 0
    return int(WALK_MATRIX.get(from_id, {}).get(to_id, 0))


def issue(s, owner, now):
    n = s['next']
    s['next'] += 1
    waiting_ahead = sum(1 for item in s['line'] if item['state'] == 'WAITING')
    t = dict(
        id=secrets.token_hex(16),
        code=f"{s['prefix']}{n:03}",
        owner=owner,
        joined=now,
        state='WAITING',
        initial=waiting_ahead,
    )
    s['line'].append(t)
    return t


def make_stall(cfg, now, fixtures=False):
    key = cfg['id']
    s = dict(
        id=key,
        name=cfg['name'],
        category=cfg['category'],
        prefix=cfg['prefix'],
        indoor=bool(cfg['indoor']),
        activityDuration=int(cfg['activityDuration']),
        next=21,
        line=[],
        paused=False,
        counters=int(cfg['counters']),
        maxCounters=int(cfg.get('maxCounters', 2)),
        observedHistory=[],
        simulatedHistory=[],
        history=[],
        mean=float(cfg['initialServiceMean']),
        walk=walk_time('pizza', key),
        served=0,
        simulatedServed=0,
        observedServed=0,
        cancelled=0,
        skipped=0,
        abandoned=0,
        waitSum=0,
        samples=0,
        lastEvent=None,
        avgPriceInr=int(cfg.get('avgPriceInr', 100)),
        interests=list(cfg.get('interests', [])),
        warmthLevel=cfg.get('warmthLevel', 'medium' if cfg['indoor'] else 'low'),
        mapPos=list(cfg.get('mapPos', [350, 600])),
        recentJoins=[],
    )
    if fixtures:
        for i in range(int(cfg['seedWaiting'])):
            issue(s, f'sample-{key}-{i}', now)
    return s


def seed(now, fixtures=True):
    stalls = {cfg['id']: make_stall(cfg, now, fixtures=fixtures) for cfg in CONFIG['defaultStalls']}
    return dict(stalls=stalls, sessions={}, retries={}, last={}, events=[])


def ensure_stall_defaults(s):
    cfg = next((c for c in CONFIG['defaultStalls'] if c['id'] == s['id']), None)
    if cfg:
        s.setdefault('category', cfg['category'])
        s.setdefault('indoor', bool(cfg['indoor']))
        s.setdefault('activityDuration', int(cfg['activityDuration']))
        s.setdefault('maxCounters', int(cfg.get('maxCounters', 2)))
        s.setdefault('avgPriceInr', int(cfg.get('avgPriceInr', 100)))
        s.setdefault('interests', list(cfg.get('interests', [])))
        s.setdefault('warmthLevel', cfg.get('warmthLevel', 'medium' if cfg['indoor'] else 'low'))
        s.setdefault('mapPos', list(cfg.get('mapPos', [350, 600])))
    else:
        s.setdefault('category', 'General')
        s.setdefault('indoor', bool(s.get('walk', 0)))
        s.setdefault('activityDuration', 1)
        s.setdefault('maxCounters', 2)
        s.setdefault('avgPriceInr', 100)
        s.setdefault('interests', [])
        s.setdefault('warmthLevel', 'medium' if s.get('indoor') else 'low')
        s.setdefault('mapPos', [350, 600])
    s.setdefault('recentJoins', [])
    s.setdefault('observedHistory', list(s.get('history', [])))
    s.setdefault('simulatedHistory', [])
    s.setdefault('simulatedServed', 0)
    s.setdefault('observedServed', s.get('served', 0))
    s.setdefault('skipped', 0)
    s.setdefault('abandoned', 0)
    s.setdefault('lastEvent', None)
    return s


def ensure_db_defaults(db):
    db.setdefault('events', [])
    for cfg in CONFIG['defaultStalls']:
        if cfg['id'] not in db['stalls']:
            db['stalls'][cfg['id']] = make_stall(cfg, 0, fixtures=False)
    for s in db['stalls'].values():
        ensure_stall_defaults(s)
    return db


def record_event(db, stall_id, kind, now, detail=''):
    ev = dict(stall=stall_id, type=kind, at=now, detail=detail)
    db['stalls'][stall_id]['lastEvent'] = ev
    events = db.setdefault('events', [])
    events.append(ev)
    if len(events) > 40:
        del events[:-40]


def expire(db, now):
    ensure_db_defaults(db)
    for field in ('sessions', 'retries', 'last'):
        db[field] = {k: v for k, v in db[field].items() if v['until'] > now}
    for s in db['stalls'].values():
        for t in s['line'][:]:
            if t['state'] == 'CALLED' and now >= t['deadline']:
                t.update(state='GRACE', deadline=t['deadline'] + GRACE_WINDOW)
            if t['state'] == 'GRACE' and now >= t['deadline']:
                s['skipped'] += 1
                record_event(db, s['id'], 'SKIPPED', now, f"{t['code']} grace expired")
                finish(db, s, t, 'SKIPPED', now)
            elif t['state'] == 'WAITING' and now - t['joined'] >= 86400:
                record_event(db, s['id'], 'EXPIRED', now, f"{t['code']} expired")
                finish(db, s, t, 'EXPIRED', now)


def finish(db, s, t, state, now):
    s['line'].remove(t)
    db['last'][t['owner']] = dict(
        id=t['id'], state=state, code=t['code'], stall=s['id'], until=now + 600
    )
    if len(db['last']) > 128:
        db['last'].pop(min(db['last'], key=lambda k: db['last'][k]['until']))


def weighted_mean(samples):
    n = len(samples)
    if not n:
        return None
    return sum(i * x for i, x in enumerate(samples, 1)) * 2 / (n * (n + 1))


def service_mean(s):
    ensure_stall_defaults(s)
    obs = s['observedHistory'][-5:]
    if obs:
        return weighted_mean(obs), 'Observed'
    sim = s['simulatedHistory'][-5:]
    if sim:
        return weighted_mean(sim), 'Simulated'
    return float(s['mean']), 'Seeded'


def estimate_wait(ahead, mean, workloads):
    work = list(workloads)
    if not work:
        return None
    for _ in range(ahead):
        i = work.index(min(work))
        work[i] += mean
    return min(work)


def counter_workloads(s, now, counters_override=None):
    ensure_stall_defaults(s)
    mean, _ = service_mean(s)
    total_counters = int(counters_override if counters_override is not None else s['counters'])
    if total_counters <= 0:
        return []
    work = []
    for t in s['line']:
        if t['state'] == 'SERVING':
            elapsed_min = max(0.0, (now - t['started']) / 60.0)
            work.append(max(0.0, mean - elapsed_min))
        elif t['state'] == 'CALLED':
            work.append(mean)
    if len(work) < total_counters:
        work.extend([0.0] * (total_counters - len(work)))
    return work


def estimate_exact(s, now, target=None, counters_override=None):
    ensure_stall_defaults(s)
    mean, source = service_mean(s)
    ahead_waiting = 0
    for t in s['line']:
        if t == target:
            break
        if t['state'] == 'WAITING':
            ahead_waiting += 1
    busy_count = sum(1 for t in s['line'] if t['state'] in ('CALLED', 'SERVING'))
    work = counter_workloads(s, now, counters_override=counters_override)
    raw_eta = estimate_wait(ahead_waiting, mean, work)
    ahead_total = ahead_waiting + busy_count
    if raw_eta is None:
        return ahead_total, None, source
    return ahead_total, raw_eta, source


def estimate(s, now, target=None, counters_override=None):
    ahead_total, raw_eta, _ = estimate_exact(s, now, target=target, counters_override=counters_override)
    if raw_eta is None:
        return ahead_total, None
    return ahead_total, math.ceil(raw_eta)


def safety_buffer(primary_eta):
    return max(SAFETY_MIN, math.ceil(primary_eta * SAFETY_RATIO))


def arrival_and_cancel_rates(s, now):
    joins = [ts for ts in s.get('recentJoins', []) if (now - ts) <= 1800]
    if len(joins) >= 2:
        span_min = max(1.0, (max(joins) - min(joins)) / 60.0)
        arr_rate = min(1.8, len(joins) / span_min)
        rate_source = 'Observed'
    else:
        # Illustrative baseline scaled modestly by active queue shape
        waiting = sum(1 for t in s['line'] if t['state'] == 'WAITING')
        arr_rate = round(min(1.2, 0.16 + 0.04 * waiting), 3)
        rate_source = 'Illustrative'
    total = s.get('served', 0) + s.get('cancelled', 0) + len(s['line'])
    cancel_rate = round(s.get('cancelled', 0) / total, 3) if total else 0.0
    return round(arr_rate, 3), cancel_rate, rate_source


def public(s, now):
    ensure_stall_defaults(s)
    mean_val, source = service_mean(s)
    _, raw_eta, _ = estimate_exact(s, now)
    eta = None if raw_eta is None else math.ceil(raw_eta)
    waiting = sum(1 for t in s['line'] if t['state'] == 'WAITING')
    arr_rate, cancel_rate, rate_source = arrival_and_cancel_rates(s, now)
    ai_pred = predict_wait_rf(waiting, s['counters'], mean_val, arr_rate, cancel_rate, raw_eta)
    return dict(
        id=s['id'],
        name=s['name'],
        category=s['category'],
        indoor=s['indoor'],
        activityDuration=s['activityDuration'],
        avgPriceInr=s['avgPriceInr'],
        interests=s['interests'],
        warmthLevel=s['warmthLevel'],
        mapPos=s['mapPos'],
        walk=walk_time('pizza', s['id']),
        walkingTimes={k: walk_time(s['id'], k) for k in WALK_MATRIX},
        paused=s['paused'],
        counters=s['counters'],
        maxCounters=s['maxCounters'],
        served=s['served'],
        simulatedServed=s['simulatedServed'],
        observedServed=s['observedServed'],
        eta=eta,
        etaExact=None if raw_eta is None else round(raw_eta, 2),
        etaSource=source,
        measured=source == 'Observed',
        active=len(s['line']),
        waiting=waiting,
        mean=round(mean_val, 2),
        arrivalRate=arr_rate,
        cancelRate=cancel_rate,
        rateSource=rate_source,
        aiPrediction=ai_pred,
    )


def clean(t):
    return {k: v for k, v in t.items() if k != 'owner'}


def explain_change(db, primary, t, best, prev_eta, curr_eta, prev_plan_id, prev_plan_name, now):
    events = [
        ev for ev in db.get('events', [])
        if ev['at'] >= t.get('joined', 0) and (now - ev['at']) <= 600
    ]
    if best is None and prev_plan_id:
        dest = db['stalls'].get(prev_plan_id)
        if dest and dest['paused']:
            return f"{prev_plan_name} is paused. Your planned break no longer fits."
        for ev in reversed(events):
            if ev['stall'] == primary['id'] and ev['type'] == 'COUNTER_OPENED':
                return f"{primary['name']} opened another counter. Your estimated wait decreased from {prev_eta} min to {curr_eta} min, so {prev_plan_name} no longer fits."
            if ev['stall'] == prev_plan_id and ev['type'] in ('JOINED', 'COUNTER_CLOSED'):
                return f"{prev_plan_name} is busier now. Your planned break no longer fits."
            if ev['stall'] == primary['id'] and ev['type'] in ('CANCELLED', 'SKIPPED', 'COMPLETED'):
                if prev_eta is not None and curr_eta is not None and curr_eta < prev_eta:
                    return f"Your estimated wait at {primary['name']} decreased from {prev_eta} min to {curr_eta} min, so {prev_plan_name} no longer fits."
        if prev_eta is not None and curr_eta is not None and curr_eta != prev_eta:
            return f"Your estimated wait changed from {prev_eta} min to {curr_eta} min, so {prev_plan_name} no longer fits."
        return f"{prev_plan_name} no longer fits within your current wait."
    if prev_eta is not None and curr_eta is not None and curr_eta != prev_eta:
        for ev in reversed(events):
            if ev['stall'] == primary['id'] and ev['type'] == 'COUNTER_OPENED' and curr_eta < prev_eta:
                return f"{primary['name']} opened another counter. Your estimated wait decreased from {prev_eta} min to {curr_eta} min."
            if ev['stall'] == primary['id'] and ev['type'] == 'COUNTER_CLOSED' and curr_eta > prev_eta:
                return f"{primary['name']} closed a counter. Your estimated wait increased from {prev_eta} min to {curr_eta} min."
        return f"Your estimated wait changed from {prev_eta} min to {curr_eta} min."
    return ''


def evaluate_warm_window(db, primary, t, stalls_pub, now, record_state=False):
    ensure_stall_defaults(primary)
    if t['state'] == 'SERVING':
        return dict(
            state='SERVING',
            primaryEta=0,
            primaryEtaExact=0,
            buffer=0,
            plan=None,
            reason='Your order is currently being served.',
            changed=False,
            prevEta=None,
            prevPlanName=None,
            impact=dict(
                outdoorWaitWithoutApp=0,
                potentialIndoorTime=0,
                potentialOutdoorReduction=0,
                walkTime=0,
                buffer=0,
            ),
        )
    if t['state'] in ('CALLED', 'GRACE'):
        return dict(
            state='RETURN_NOW',
            primaryEta=0,
            primaryEtaExact=0,
            buffer=0,
            plan=None,
            reason=(
                f"Your turn has been called at {primary['name']}. Head to Counter {t.get('counter', 1)} now."
                if t['state'] == 'CALLED'
                else f"You entered the grace period at {primary['name']}. Rejoin now to keep your place."
            ),
            changed=False,
            prevEta=None,
            prevPlanName=None,
            impact=dict(
                outdoorWaitWithoutApp=0,
                potentialIndoorTime=0,
                potentialOutdoorReduction=0,
                walkTime=0,
                buffer=0,
            ),
        )

    ahead, raw_eta, _ = estimate_exact(primary, now, t)
    eta = None if raw_eta is None else math.ceil(raw_eta)
    buf = safety_buffer(eta or 0)

    if primary['paused'] or eta is None:
        return dict(
            state='STAY_NEARBY',
            primaryEta=eta,
            primaryEtaExact=None if raw_eta is None else round(raw_eta, 2),
            buffer=buf,
            plan=None,
            reason=f"{primary['name']} is paused. Stay nearby until service resumes.",
            changed=False,
            prevEta=None,
            prevPlanName=None,
            impact=dict(
                outdoorWaitWithoutApp=eta or 0,
                potentialIndoorTime=0,
                potentialOutdoorReduction=0,
                walkTime=0,
                buffer=buf,
            ),
        )

    min_approach = 2
    if eta <= min_approach or (ahead == 0 and eta <= 3):
        return dict(
            state='RETURN_NOW',
            primaryEta=eta,
            primaryEtaExact=round(raw_eta, 2),
            buffer=buf,
            plan=None,
            reason=f"Your turn is approaching at {primary['name']}. Return now.",
            changed=False,
            prevEta=None,
            prevPlanName=None,
            impact=dict(
                outdoorWaitWithoutApp=eta,
                potentialIndoorTime=0,
                potentialOutdoorReduction=0,
                walkTime=0,
                buffer=buf,
            ),
        )

    choices = []
    for dest in stalls_pub:
        if not dest['indoor'] or dest['id'] == primary['id'] or dest['paused'] or dest['eta'] is None:
            continue
        w_out = walk_time(primary['id'], dest['id'])
        w_back = walk_time(dest['id'], primary['id'])
        activity = int(dest['activityDuration'])
        break_duration = w_out + dest['eta'] + activity + w_back
        total_required = break_duration + buf
        spare = eta - total_required
        if spare >= 0:
            choices.append(dest | dict(
                walkOut=w_out,
                walkBack=w_back,
                queueEta=dest['eta'],
                activityDuration=activity,
                buffer=buf,
                breakDuration=break_duration,
                totalRequired=total_required,
                spare=spare,
                potentialIndoorTime=dest['eta'] + activity,
            ))

    best = min(choices, key=lambda a: (-a['spare'], a['walkOut'] + a['walkBack']), default=None)
    state = 'INDOOR_BREAK' if best else 'STAY_NEARBY'

    prev = t.get('warmPrev') or {}
    prev_eta = prev.get('eta')
    prev_plan_id = prev.get('planId')
    prev_plan_name = prev.get('planName')
    changed = bool(prev) and (prev_eta != eta or prev_plan_id != (best['id'] if best else None))

    reason = ''
    if changed:
        reason = explain_change(
            db, primary, t, best, prev_eta, eta, prev_plan_id, prev_plan_name, now
        )
    elif not best:
        # Explain why the closest indoor stall does not currently fit
        indoor_candidates = [
            d for d in stalls_pub if d['indoor'] and d['id'] != primary['id']
        ]
        if indoor_candidates and all(d['paused'] for d in indoor_candidates):
            reason = 'All indoor break stalls are currently paused. Stay nearby.'
        elif indoor_candidates:
            nearest = min(
                indoor_candidates,
                key=lambda d: (
                    9999 if d['paused'] or d['eta'] is None else
                    walk_time(primary['id'], d['id']) + d['eta'] + d['activityDuration'] + walk_time(d['id'], primary['id']) + buf
                ),
            )
            if not nearest['paused'] and nearest['eta'] is not None:
                need = (
                    walk_time(primary['id'], nearest['id'])
                    + nearest['eta']
                    + nearest['activityDuration']
                    + walk_time(nearest['id'], primary['id'])
                    + buf
                )
                reason = f"No safe indoor break fits right now ({nearest['name']} needs {need} min including a {buf} min buffer)."
            else:
                reason = 'No safe indoor break fits right now. Stay nearby.'
        else:
            reason = 'No indoor break options available. Stay nearby.'

    if record_state:
        new_marker = dict(
            eta=eta,
            state=state,
            planId=best['id'] if best else None,
            planName=best['name'] if best else None,
        )
        if prev.get('eta') != eta or prev.get('planId') != new_marker['planId']:
            t['warmPrev'] = new_marker
            if prev:
                t['warmNotice'] = dict(
                    fromEta=prev_eta,
                    toEta=eta,
                    fromPlan=prev_plan_name,
                    toPlan=new_marker['planName'],
                    reason=reason,
                    at=now,
                )
        else:
            notice = t.get('warmNotice')
            if notice and (now - notice['at']) <= 300 and notice.get('toEta') == eta:
                reason = notice['reason']
                prev_eta = notice['fromEta']
                prev_plan_name = notice['fromPlan']
                changed = True
    else:
        notice = t.get('warmNotice')
        if not changed and notice and (now - notice['at']) <= 300:
            reason = notice['reason']
            prev_eta = notice['fromEta']
            prev_plan_name = notice['fromPlan']
            changed = True

    potential_indoor = best['potentialIndoorTime'] if best else 0
    walk_total = (best['walkOut'] + best['walkBack']) if best else 0
    potential_reduction = min(eta, potential_indoor) if best else 0

    # Monte Carlo missed-turn risk simulation for recommended break (or nearest indoor candidate when STAY_NEARBY)
    risk = None
    risk_target = best
    if not risk_target:
        indoor_open = [d for d in stalls_pub if d['indoor'] and d['id'] != primary['id'] and not d['paused'] and d['eta'] is not None]
        if indoor_open:
            risk_target = min(
                indoor_open,
                key=lambda d: walk_time(primary['id'], d['id']) + d['eta'] + d['activityDuration'] + walk_time(d['id'], primary['id']),
            )
    if risk_target:
        p_mean, _ = service_mean(primary)
        p_waiting_ahead = 0
        for item in primary['line']:
            if item == t:
                break
            if item['state'] == 'WAITING':
                p_waiting_ahead += 1
        d_stall = db['stalls'].get(risk_target['id'])
        d_mean, _ = service_mean(d_stall) if d_stall else (float(risk_target.get('mean', 2.5)), 'Seeded')
        d_waiting = risk_target.get('waiting', 0)
        risk = simulate_missed_turn_risk(
            primary_mean=p_mean,
            primary_ahead=p_waiting_ahead,
            primary_counters=primary['counters'],
            primary_workloads=counter_workloads(primary, now),
            primary_observed_history=primary.get('observedHistory', []),
            dest_mean=d_mean,
            dest_waiting=d_waiting,
            dest_counters=risk_target.get('counters', 1),
            walk_out=walk_time(primary['id'], risk_target['id']),
            walk_back=walk_time(risk_target['id'], primary['id']),
            activity_duration=int(risk_target.get('activityDuration', 1)),
            call_window_seconds=CALL_WINDOW,
            trials=400,
        )
        risk['destinationId'] = risk_target['id']
        risk['destinationName'] = risk_target['name']

    return dict(
        state=state,
        primaryEta=eta,
        primaryEtaExact=round(raw_eta, 2),
        buffer=buf,
        plan=best,
        risk=risk,
        reason=reason,
        changed=changed,
        prevEta=prev_eta if changed else None,
        prevPlanName=prev_plan_name if changed else None,
        impact=dict(
            outdoorWaitWithoutApp=eta,
            potentialIndoorTime=potential_indoor,
            potentialOutdoorReduction=potential_reduction,
            walkTime=walk_total,
            buffer=buf,
        ),
    )


def vendor_suggestion(s, now):
    ensure_stall_defaults(s)
    if s['paused'] or s['counters'] >= s['maxCounters']:
        return None
    waiting = sum(1 for t in s['line'] if t['state'] == 'WAITING')
    if waiting < 2:
        return None
    _, cur = estimate(s, now)
    _, nxt = estimate(s, now, counters_override=s['counters'] + 1)
    if cur is None or nxt is None:
        return None
    reduction = cur - nxt
    if reduction < 2:
        return None
    return dict(
        currentEta=cur,
        withExtraCounterEta=nxt,
        nextCounters=s['counters'] + 1,
        reduction=reduction,
    )


def snapshot(db, user, now, environment=None):
    ensure_db_defaults(db)
    stalls_pub = [public(s, now) for s in db['stalls'].values()]
    result = dict(
        stalls=stalls_pub,
        now=now,
        ticket=None,
        plan=None,
        warmWindow=None,
        last=db['last'].get(user),
        config=dict(callWindowSeconds=CALL_WINDOW, graceWindowSeconds=GRACE_WINDOW),
    )
    if environment:
        result['environment'] = environment
    for s in db['stalls'].values():
        for t in s['line']:
            if t['owner'] != user:
                continue
            waiting = t['state'] == 'WAITING'
            if waiting:
                ahead, raw_eta, source = estimate_exact(s, now, t)
                eta = None if raw_eta is None else math.ceil(raw_eta)
            else:
                ahead, raw_eta, eta, source = 0, 0.0, 0, service_mean(s)[1]
            warm = evaluate_warm_window(db, s, t, stalls_pub, now, record_state=True)
            t_clean = {k: v for k, v in clean(t).items() if k not in ('warmPrev', 'warmNotice')}
            result['ticket'] = t_clean | dict(
                stall=s['id'],
                ahead=ahead,
                eta=eta,
                etaExact=None if raw_eta is None else round(raw_eta, 2),
                etaSource=source,
                paused=s['paused'],
            )
            result['plan'] = warm['plan']
            result['warmWindow'] = warm
            return result
    return result


def build_forecasts(stalls, now):
    rows = []
    for s in stalls.values():
        pub = public(s, now)
        mean_val, _ = service_mean(s)
        arr_rate, cancel_rate, rate_source = arrival_and_cancel_rates(s, now)
        horizons = [
            forecast_stall(pub, mean_val, arr_rate, cancel_rate, h, s['maxCounters'])
            for h in (0, 15, 30)
        ]
        rows.append(dict(
            id=s['id'],
            name=s['name'],
            indoor=s['indoor'],
            paused=s['paused'],
            counters=s['counters'],
            maxCounters=s['maxCounters'],
            arrivalRate=arr_rate,
            cancelRate=cancel_rate,
            rateSource=rate_source,
            horizons=horizons,
        ))
    return rows


def operate(db, method, path, body, user, role, now, demo, environment=None, query=None):
    ensure_db_defaults(db)
    query = query or {}
    parts = path.strip('/').split('/')
    get = method == 'GET'
    post = method == 'POST'
    stalls = db['stalls']

    if get and path == '/stalls':
        res = dict(
            stalls=[public(s, now) for s in stalls.values()],
            config=dict(callWindowSeconds=CALL_WINDOW, graceWindowSeconds=GRACE_WINDOW),
        )
        if environment:
            res['environment'] = environment
        return res
    if get and path == '/forecast':
        res = dict(
            now=now,
            disclaimer='Forecasts for +15 min and +30 min are estimated projections using an exported scikit-learn RandomForestRegressor trained on simulated carnival data (not live measurements).',
            rows=build_forecasts(stalls, now),
        )
        if environment:
            res['environment'] = environment
        return res
    if get and path == '/recommendations':
        stalls_pub = [public(s, now) for s in stalls.values()]
        interests_raw = query.get('interests', '')
        prefs = dict(
            interests=[x.strip() for x in interests_raw.split(',') if x.strip()] if isinstance(interests_raw, str) else [],
            budgetInr=int(query['budget']) if str(query.get('budget', '')).isdigit() else 250,
            availableMinutes=int(query['time']) if str(query.get('time', '')).isdigit() else 20,
            maxWalkMinutes=int(query['walk']) if str(query.get('walk', '')).isdigit() else 3,
            preferIndoor=str(query.get('indoor', '1')) not in ('0', 'false', 'False'),
        )
        current_id = query.get('current') or None
        if current_id and current_id not in stalls:
            current_id = None
        res = dict(
            now=now,
            preferences=prefs,
            recommendations=recommend_activities(stalls_pub, current_id, walk_time, prefs),
        )
        if environment:
            res['environment'] = environment
        return res
    if get and len(parts) == 2 and parts[0] == 'stalls':
        require(parts[1] in stalls, 'Unknown stall', 404)
        res = public(stalls[parts[1]], now)
        if environment:
            res['environment'] = environment
        return res

    require(role, 'Sign in again', 401)

    if parts[0] == 'admin':
        require(role == 'admin', 'Admin access required', 403)
        if post and path == '/admin/reset' and demo:
            sessions = db['sessions']
            db.clear()
            db.update(seed(now), sessions=sessions)
            return {}
        if get and path == '/admin/analytics':
            rows = []
            for s in stalls.values():
                pub = public(s, now)
                rows.append(
                    pub | {
                        k: s[k] for k in (
                            'cancelled', 'skipped', 'abandoned',
                            'waitSum', 'samples', 'simulatedServed', 'observedServed'
                        )
                    }
                )
            res = dict(rows=rows)
            if environment:
                res['environment'] = environment
            return res

    if parts[0] == 'vendor':
        require(role in stalls, 'Vendor access required', 403)
        s = stalls[role]
        if get and path == '/vendor/me':
            res = dict(stall=role)
            if environment:
                res['environment'] = environment
            return res
        if parts[1:2] == ['stalls']:
            require(parts[2:3] == [role], 'Wrong stall', 403)
            if get and parts[3:] == ['queue']:
                pub_s = public(s, now)
                mean_val, _ = service_mean(s)
                arr_rate, cancel_rate, _ = arrival_and_cancel_rates(s, now)
                res = pub_s | dict(
                    line=[
                        {k: v for k, v in clean(t).items() if k not in ('warmPrev', 'warmNotice')}
                        for t in s['line']
                    ],
                    now=now,
                    suggestion=vendor_suggestion(s, now),
                    forecasts=[
                        forecast_stall(pub_s, mean_val, arr_rate, cancel_rate, h, s['maxCounters'])
                        for h in (0, 15, 30)
                    ],
                    config=dict(callWindowSeconds=CALL_WINDOW, graceWindowSeconds=GRACE_WINDOW),
                )
                if environment:
                    res['environment'] = environment
                return res
            if method == 'PATCH' and len(parts) == 3:
                require(set(body) in ({'paused'}, {'counters'}), 'Choose one setting', 400)
                if 'paused' in body:
                    require(type(body['paused']) is bool, 'Invalid pause', 400)
                    old = s['paused']
                    s['paused'] = body['paused']
                    if old != s['paused']:
                        record_event(db, s['id'], 'PAUSED' if s['paused'] else 'RESUMED', now)
                else:
                    c = body['counters']
                    require(type(c) is int and 1 <= c <= s['maxCounters'], 'Invalid count', 400)
                    require(
                        all(t['state'] not in ('SERVING', 'CALLED') or t['counter'] <= c for t in s['line']),
                        'Finish counter 2 first',
                    )
                    old = s['counters']
                    s['counters'] = c
                    if c > old:
                        record_event(db, s['id'], 'COUNTER_OPENED', now)
                    elif c < old:
                        record_event(db, s['id'], 'COUNTER_CLOSED', now)
                return {}
            if post and parts[3:] == ['call-next']:
                require(not s['paused'], 'Stall paused')
                used = {t['counter'] for t in s['line'] if t['state'] in ('SERVING', 'CALLED')}
                free = next((i for i in range(1, s['counters'] + 1) if i not in used), None)
                require(free, 'All counters busy')
                t = next((t for t in s['line'] if t['state'] == 'WAITING'), None)
                require(t, 'No one waiting')
                t.update(state='CALLED', counter=free, deadline=now + CALL_WINDOW)
                record_event(db, s['id'], 'CALLED', now, t['code'])
                return {k: v for k, v in clean(t).items() if k not in ('warmPrev', 'warmNotice')}
        if post and len(parts) == 4 and parts[1] == 'tickets':
            t = next((t for t in s['line'] if t['id'] == parts[2]), None)
            if parts[3] == 'skip' and not t:
                require(
                    any(v.get('id') == parts[2] and v['state'] == 'SKIPPED' and v['stall'] == role for v in db['last'].values()),
                    'No expired call',
                )
                return dict(state='SKIPPED')
            require(t, 'Ticket unavailable', 404)
            if parts[3] == 'start':
                require(t['state'] == 'CALLED', 'Ticket is not currently called')
                t.update(state='SERVING', started=now)
                if not user_is_fixture(t):
                    s['samples'] += 1
                    s['waitSum'] += max(0, now - t['joined'])
                return {k: v for k, v in clean(t).items() if k not in ('warmPrev', 'warmNotice')}
            if parts[3] == 'complete':
                require(t['state'] == 'SERVING', 'Start service before completing')
                duration = now - t['started']
                if user_is_fixture(t):
                    s['simulatedServed'] += 1
                    if demo:
                        sim_dur = s['mean'] * 60
                        s['simulatedHistory'] = (s['simulatedHistory'] + [sim_dur / 60])[-5:]
                else:
                    s['observedServed'] += 1
                    if MIN_SERVICE_SEC <= duration <= MAX_SERVICE_SEC:
                        s['observedHistory'] = (s['observedHistory'] + [duration / 60])[-5:]
                s['history'] = s['observedHistory'][-5:]
                s['served'] += 1
                record_event(db, s['id'], 'COMPLETED', now, t['code'])
                finish(db, s, t, 'COMPLETED', now)
                return {}
            if parts[3] == 'recover':
                require(t['state'] == 'SERVING', 'Only in-service tickets can be recovered')
                s['abandoned'] += 1
                record_event(db, s['id'], 'ABANDONED', now, t['code'])
                finish(db, s, t, 'ABANDONED', now)
                return dict(state='ABANDONED')
            if parts[3] == 'skip':
                raise Error('Automatic skip after grace only')

    require(role == 'guest', 'Guest session required', 403)
    snap = snapshot(db, user, now, environment=environment)
    if get and path in ('/me/ticket', '/planner'):
        return snap
    if post and len(parts) == 3:
        if parts[0] == 'stalls' and parts[2] == 'join':
            require(not snap['ticket'], 'Already in a queue')
            s = stalls.get(parts[1])
            require(s, 'Unknown stall', 404)
            require(not s['paused'] and len(s['line']) < 80, 'Paused or full')
            issue(s, user, now)
            s.setdefault('recentJoins', []).append(now)
            if len(s['recentJoins']) > 20:
                del s['recentJoins'][:-20]
            record_event(db, s['id'], 'JOINED', now)
            db['last'].pop(user, None)
            return snapshot(db, user, now, environment=environment)
        if parts[0] == 'tickets':
            for s in stalls.values():
                for t in s['line']:
                    if t['id'] == parts[1] and t['owner'] == user:
                        if parts[2] == 'cancel':
                            require(t['state'] == 'WAITING', 'Cannot cancel after being called')
                            s['cancelled'] += 1
                            record_event(db, s['id'], 'CANCELLED', now, t['code'])
                            finish(db, s, t, 'CANCELLED', now)
                            return {}
                        if parts[2] == 'return':
                            require(t['state'] == 'GRACE', 'Ticket is not in grace period')
                            t.update(state='WAITING')
                            t.pop('counter', None)
                            t.pop('deadline', None)
                            record_event(db, s['id'], 'RECLAIMED', now, t['code'])
                            return {}
            raise Error('Ticket unavailable', 404)
    raise Error('Unknown route', 404)
