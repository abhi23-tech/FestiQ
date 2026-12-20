"""Pure-Python inference and simulation helpers for FestiQ (zero heavy ML deps in AWS Lambda).

Contains:
1. Exported scikit-learn RandomForestRegressor inference (rf_model.json) with WMA/workload fallback.
2. Monte Carlo missed-turn risk simulation for WarmWindow.
3. Predictive queue congestion forecasting (Now, +15 min, +30 min).
4. Transparent personalized festival activity recommender.
"""
import json
import math
import random
from pathlib import Path

MODEL_PATH = Path(__file__).with_name('rf_model.json')
_MODEL = None
_MODEL_LOADED = False


def load_rf_model():
    global _MODEL, _MODEL_LOADED
    if not _MODEL_LOADED:
        _MODEL_LOADED = True
        try:
            data = json.loads(MODEL_PATH.read_text(encoding='utf-8'))
            if isinstance(data, dict) and data.get('trees'):
                _MODEL = data
        except Exception:
            _MODEL = None
    return _MODEL


def _eval_tree(tree, features):
    left = tree['l']
    right = tree['r']
    feat = tree['f']
    thresh = tree['t']
    val = tree['v']
    node = 0
    for _ in range(64):
        l_idx = left[node]
        if l_idx == -1:
            return float(val[node])
        if features[feat[node]] <= thresh[node]:
            node = l_idx
        else:
            node = right[node]
    return float(val[node])


def predict_wait_rf(queue_length, active_counters, service_mean, arrival_rate, cancel_rate, fallback_eta):
    """Run exported scikit-learn RandomForestRegressor in pure Python with fallback to workload/WMA ETA."""
    model = load_rf_model()
    fb = 0.0 if fallback_eta is None else max(0.0, float(fallback_eta))
    if not model or active_counters <= 0:
        return dict(
            eta=None if fallback_eta is None else math.ceil(fb),
            exact=round(fb, 2),
            source='fallback-wma',
            label='Fallback: Weighted avg',
            trainingData='none',
            fallbackEta=None if fallback_eta is None else math.ceil(fb),
            modelMetrics=None,
        )

    bounds = model.get('bounds', {})
    vec = [
        float(queue_length),
        float(active_counters),
        float(service_mean),
        float(arrival_rate),
        float(cancel_rate),
    ]
    feature_names = model.get('features', [])
    in_bounds = True
    for name, value in zip(feature_names, vec):
        if name in bounds:
            lo, hi = bounds[name]
            if value < lo or value > hi:
                in_bounds = False
                break

    if not in_bounds:
        return dict(
            eta=math.ceil(fb),
            exact=round(fb, 2),
            source='fallback-wma',
            label='Fallback: Weighted avg (out of training bounds)',
            trainingData='simulated',
            fallbackEta=math.ceil(fb),
            modelMetrics=model.get('metrics'),
        )

    if queue_length <= 0:
        return dict(
            eta=0,
            exact=0.0,
            source='rf-simulated',
            label='RF model (simulated training)',
            trainingData='simulated',
            fallbackEta=math.ceil(fb),
            modelMetrics=model.get('metrics'),
        )

    preds = [_eval_tree(t, vec) for t in model['trees']]
    raw = max(0.0, sum(preds) / len(preds))
    return dict(
        eta=math.ceil(raw),
        exact=round(raw, 2),
        source='rf-simulated',
        label='RF model (simulated training)',
        trainingData='simulated',
        fallbackEta=math.ceil(fb),
        modelMetrics=model.get('metrics'),
    )


def _sample_positive_normal(rng, mean, cv):
    if mean <= 0:
        return 0.0
    std = mean * cv
    for _ in range(4):
        x = rng.gauss(mean, std)
        if x > 0.1 * mean:
            return x
    return mean


def _observed_cv(observed_history, mean):
    vals = [float(x) for x in (observed_history or [])[-10:] if x > 0]
    if len(vals) >= 3 and mean > 0:
        var = sum((x - mean) ** 2 for x in vals) / len(vals)
        cv = math.sqrt(var) / mean
        return max(0.12, min(0.55, cv)), 'Observed'
    return 0.28, 'Illustrative (CV=0.28)'


def simulate_missed_turn_risk(
    primary_mean,
    primary_ahead,
    primary_counters,
    primary_workloads,
    primary_observed_history,
    dest_mean,
    dest_waiting,
    dest_counters,
    walk_out,
    walk_back,
    activity_duration,
    call_window_seconds=90,
    trials=400,
    seed=None,
):
    """Monte Carlo simulation estimating probability of missing a primary-stall call."""
    if primary_counters <= 0 or not primary_workloads:
        return dict(
            probability=1.0,
            percent=100,
            level='High',
            trials=0,
            variabilitySource='Unavailable',
            expectedReturnBufferMin=0.0,
            explanation='Primary stall counters are unavailable. Stay nearby.',
            drivers=['No active counters'],
        )

    cv_p, var_source = _observed_cv(primary_observed_history, primary_mean)
    cv_d = 0.28
    # Deterministic seed per queue shape when seed isn't supplied prevents UI jitter on identical polls
    if seed is None:
        seed = hash((
            round(primary_mean, 2),
            int(primary_ahead),
            int(primary_counters),
            int(dest_waiting),
            int(walk_out),
            int(walk_back),
            int(activity_duration),
        )) & 0xFFFFFFFF
    rng = random.Random(seed)
    call_grace_min = max(0.0, float(call_window_seconds) / 60.0)

    misses = 0
    strict_misses = 0
    buffers = []

    for _ in range(trials):
        # Primary queue wait with service variability + small counter slowdown probability
        eff_counters = primary_counters
        if primary_counters > 1 and rng.random() < 0.05:
            eff_counters = primary_counters - 1
        work = [max(0.0, w * rng.uniform(0.82, 1.18)) for w in primary_workloads[:eff_counters]]
        if not work:
            work = [0.0]
        for _ in range(max(0, int(primary_ahead))):
            idx = work.index(min(work))
            work[idx] += _sample_positive_normal(rng, primary_mean, cv_p)
        primary_wait = min(work)

        # Round-trip away time: walk out + destination wait + activity + walk back
        w_out_s = _sample_positive_normal(rng, float(walk_out), 0.18) if walk_out > 0 else 0.0
        w_back_s = _sample_positive_normal(rng, float(walk_back), 0.18) if walk_back > 0 else 0.0
        act_s = _sample_positive_normal(rng, float(activity_duration), 0.20) if activity_duration > 0 else 0.0

        d_counters = max(1, int(dest_counters))
        d_work = [0.0] * d_counters
        for _ in range(max(0, int(dest_waiting))):
            idx = d_work.index(min(d_work))
            d_work[idx] += _sample_positive_normal(rng, dest_mean, cv_d)
        dest_wait = min(d_work)

        away = w_out_s + dest_wait + act_s + w_back_s
        buf = primary_wait - away
        buffers.append(buf)
        if away > primary_wait:
            strict_misses += 1
        if away > primary_wait + call_grace_min * 0.5:
            misses += 1

    prob = misses / trials
    strict_prob = strict_misses / trials
    pct = int(round(prob * 100))
    avg_buf = sum(buffers) / len(buffers)

    if pct < 20:
        level = 'Low'
        explanation = f'Estimated {pct}% chance of missing your turn across {trials} simulated runs.'
    elif pct < 50:
        level = 'Medium'
        explanation = f'Moderate risk ({pct}%) if queues move faster than average. Leave early if you go.'
    else:
        level = 'High'
        explanation = f'High risk ({pct}%) of missing your turn during this break. Better to stay nearby.'

    drivers = []
    if primary_ahead <= 3:
        drivers.append('Few visitors ahead in primary queue')
    if dest_waiting >= 4:
        drivers.append('Destination queue variability adds uncertainty')
    if walk_out + walk_back >= 4:
        drivers.append('Longer round-trip walk leaves less margin')
    if primary_counters >= 2:
        drivers.append('Multiple active counters can speed up your turn')
    if not drivers:
        drivers.append('Normal queue variance around current estimates')

    return dict(
        probability=round(prob, 3),
        strictProbability=round(strict_prob, 3),
        percent=pct,
        level=level,
        trials=trials,
        variabilitySource=var_source,
        expectedReturnBufferMin=round(avg_buf, 1),
        explanation=explanation,
        drivers=drivers,
    )


def congestion_level(eta, paused=False):
    if paused:
        return 'Paused'
    if eta is None:
        return 'Unavailable'
    if eta <= 5:
        return 'Calm'
    if eta <= 12:
        return 'Moderate'
    return 'Busy'


def forecast_stall(stall_pub, mean, arrival_rate, cancel_rate, horizon_min, max_counters=2):
    """Predict queue length and wait time at Now (0), +15 min, or +30 min."""
    if stall_pub['paused']:
        return dict(
            horizonMin=horizon_min,
            projectedWaiting=stall_pub['waiting'],
            eta=None,
            level='Paused',
            source='paused',
            label='Stall paused',
            isEstimate=horizon_min > 0,
            recommendedCounters=stall_pub['counters'],
            counterAdvice=None,
        )

    counters = max(1, int(stall_pub['counters']))
    service_rate = counters / max(0.5, float(mean))
    net_rate = float(arrival_rate) - float(service_rate) - float(cancel_rate) * 0.15

    if horizon_min == 0:
        proj_q = int(stall_pub['waiting'])
        fb_eta = float(stall_pub['etaExact'] if stall_pub.get('etaExact') is not None else stall_pub['eta'] or 0)
        pred = predict_wait_rf(proj_q, counters, mean, arrival_rate, cancel_rate, fb_eta)
        return dict(
            horizonMin=0,
            projectedWaiting=proj_q,
            eta=stall_pub['eta'],
            rfEta=pred['eta'],
            level=congestion_level(stall_pub['eta']),
            source=pred['source'],
            label=pred['label'],
            isEstimate=False,
            recommendedCounters=counters,
            counterAdvice=None,
        )

    # Project bounded queue growth/drain over horizon_min
    proj_q = int(max(0, min(28, round(stall_pub['waiting'] + net_rate * horizon_min))))
    fb_eta = (proj_q * float(mean)) / counters
    pred = predict_wait_rf(proj_q, counters, mean, arrival_rate, cancel_rate, fb_eta)
    eta = pred['eta']

    advice = None
    rec_counters = counters
    if counters < max_counters and eta is not None and eta >= 10:
        alt_fb = (proj_q * float(mean)) / (counters + 1)
        alt_pred = predict_wait_rf(proj_q, counters + 1, mean, arrival_rate, cancel_rate, alt_fb)
        if alt_pred['eta'] is not None and eta - alt_pred['eta'] >= 3:
            rec_counters = counters + 1
            advice = f"Consider opening counter {rec_counters} (est. {eta} min → {alt_pred['eta']} min)."

    return dict(
        horizonMin=horizon_min,
        projectedWaiting=proj_q,
        eta=eta,
        level=congestion_level(eta),
        source=pred['source'],
        label=pred['label'],
        isEstimate=True,
        recommendedCounters=rec_counters,
        counterAdvice=advice,
    )


def recommend_activities(stalls_pub, current_stall_id, walk_fn, prefs):
    """Rank festival stalls transparently based on visitor preferences and live queue state."""
    interests = {str(x).lower() for x in (prefs.get('interests') or [])}
    budget = prefs.get('budgetInr')
    budget = 250 if budget is None else max(0, int(budget))
    available_min = max(5, int(prefs.get('availableMinutes') or 20))
    max_walk = max(1, int(prefs.get('maxWalkMinutes') or 5))
    prefer_indoor = bool(prefs.get('preferIndoor', True))

    origin_id = current_stall_id or 'pizza'
    ranked = []
    for s in stalls_pub:
        if s['paused'] or s['eta'] is None:
            continue
        if current_stall_id and s['id'] == current_stall_id:
            continue
        price = int(s.get('avgPriceInr', 0))
        walk_out = int(walk_fn(origin_id, s['id']))
        walk_back = int(walk_fn(s['id'], origin_id)) if current_stall_id else 0
        total_time = walk_out + int(s['eta']) + int(s.get('activityDuration', 0)) + walk_back
        tags = {str(x).lower() for x in (s.get('interests') or [])}
        overlap = sorted(interests & tags)

        score = 50
        reasons = []

        # Interests
        if interests:
            if overlap:
                score += 24 * len(overlap)
                reasons.append('Matches ' + ', '.join(t.title() for t in overlap))
            else:
                score -= 10

        # Budget
        if price <= budget:
            score += 18 if price == 0 else 12
            reasons.append('Free' if price == 0 else f'₹{price} within ₹{budget}')
        else:
            score -= 30
            reasons.append(f'Above budget (₹{price})')

        # Walking preference
        if walk_out <= max_walk:
            score += max(0, (max_walk - walk_out + 1) * 5)
            reasons.append(f'{walk_out} min walk')
        else:
            score -= 22
            reasons.append(f'{walk_out} min walk (above max)')

        # Time fit
        if total_time <= available_min:
            score += 20
            reasons.append(f'Fits in {total_time} min total')
        else:
            score -= min(35, (total_time - available_min) * 4)
            reasons.append(f'Needs ~{total_time} min')

        # Indoor / warmth preference
        if prefer_indoor:
            if s['indoor']:
                score += 16
                reasons.append('Indoor warm zone')
            else:
                score -= 18
        elif not s['indoor']:
            score += 5

        ranked.append(dict(
            id=s['id'],
            name=s['name'],
            category=s['category'],
            indoor=s['indoor'],
            avgPriceInr=price,
            interests=list(s.get('interests') or []),
            walkOut=walk_out,
            walkBack=walk_back,
            eta=s['eta'],
            totalMinutes=total_time,
            fitsBudget=price <= budget,
            fitsTime=total_time <= available_min,
            fitsWalk=walk_out <= max_walk,
            score=max(0, min(100, int(score))),
            reasons=reasons,
        ))

    ranked.sort(key=lambda r: (-r['score'], r['totalMinutes'], r['avgPriceInr']))
    return ranked
