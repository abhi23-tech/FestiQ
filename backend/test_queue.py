import json
import os
import secrets
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

sys.path.insert(0, 'src')
import handler
from repository import SQLite, validate_local_endpoint
from service import (
    CALL_WINDOW,
    GRACE_WINDOW,
    Error,
    estimate,
    estimate_wait,
    safety_buffer,
    seed,
    service_mean,
    walk_time,
)


class Queue(unittest.TestCase):
    def setUp(self):
        temp = tempfile.NamedTemporaryFile(dir='.', suffix='.db', delete=False)
        temp.close()
        self.addCleanup(os.unlink, temp.name)
        self.repo = SQLite(temp.name)
        demo = patch.object(handler, 'DEMO', True)
        demo.start()
        self.addCleanup(demo.stop)
        mode = patch.object(handler, 'MODE', 'demo')
        mode.start()
        self.addCleanup(mode.stop)
        self.now = 1200
        clock = patch('repository.time.time', side_effect=lambda: self.now)
        clock.start()
        self.addCleanup(clock.stop)
        self.g = self.guest()
        self.other = self.guest()
        key = secrets.token_hex()
        with patch.dict(
            os.environ,
            DEMO_USERS='{"staff":"pizza","barista":"cocoa","admin":"admin"}',
            DEMO_PASSWORD=key,
        ):
            self.v = self.req('', '/sessions/demo', body=dict(name='staff', password=key))['token']
            self.b = self.req('', '/sessions/demo', body=dict(name='barista', password=key))['token']
            self.a = self.req('', '/sessions/demo', body=dict(name='admin', password=key))['token']
        self.root = '/vendor/stalls/pizza'
        self.join = '/stalls/pizza/join'

    def req(self, token, path, status=200, method='POST', key=None, body=None):
        code, result = handler.respond(
            self.repo,
            method,
            path,
            {'authorization': 'Guest ' + token, 'idempotency-key': key or secrets.token_hex()},
            json.dumps(body or {}),
        )
        self.assertEqual(code, status, result)
        return result

    def guest(self):
        return self.req('', '/sessions/guest')['token']

    def call(self, status=200):
        return self.req(self.v, self.root + '/call-next', status)

    def get(self, token=None):
        return self.req(token or self.g, '/me/ticket', method='GET')

    def setting(self, expected=200, token=None, root=None, **body):
        self.req(token or self.v, root or self.root, expected, 'PATCH', body=body)

    def test_health_and_environment(self):
        h = self.req('', '/health', method='GET')
        self.assertEqual(h['status'], 'ok')
        self.assertEqual(h['environment']['label'], 'SQLite Development')
        self.assertEqual(h['environment']['storage'], 'sqlite')

    def test_unified_eta_table(self):
        self.assertEqual(round(estimate_wait(5, 2.4, [0]), 2), 12.0)
        self.assertEqual(round(estimate_wait(5, 2.4, [0, 0]), 2), 4.8)
        self.assertEqual(round(estimate_wait(6, 2.4, [0]), 2), 14.4)
        self.assertEqual(round(estimate_wait(6, 2.4, [0, 0]), 2), 7.2)
        self.assertEqual(estimate_wait(0, 2.4, [0]), 0.0)
        self.assertIsNone(estimate_wait(3, 2.4, []))

        import math
        self.assertEqual(math.ceil(estimate_wait(5, 2.4, [0])), 12)
        self.assertEqual(math.ceil(estimate_wait(5, 2.4, [0, 0])), 5)
        self.assertEqual(math.ceil(estimate_wait(6, 2.4, [0])), 15)
        self.assertEqual(math.ceil(estimate_wait(6, 2.4, [0, 0])), 8)
        self.assertEqual(math.ceil(estimate_wait(0, 2.4, [0])), 0)

    def test_demo_warm_window_flow(self):
        r = self.req(self.g, self.join)
        t = r['ticket']
        self.assertEqual((t['code'], t['ahead'], t['eta']), ('P027', 6, 15))
        warm = r['warmWindow']
        self.assertEqual(warm['state'], 'INDOOR_BREAK')
        self.assertEqual(warm['buffer'], 3)
        p = warm['plan']
        self.assertEqual(
            (p['id'], p['walkOut'], p['queueEta'], p['activityDuration'], p['walkBack'], p['buffer'], p['totalRequired'], p['spare'], p['potentialIndoorTime']),
            ('cocoa', 2, 5, 1, 2, 3, 13, 2, 6),
        )
        # Vendor suggestion reflects all 7 waiting (17 -> 8 min, 9 min reduction)
        q = self.req(self.v, self.root + '/queue', method='GET')
        self.assertEqual(q['suggestion']['currentEta'], 17)
        self.assertEqual(q['suggestion']['withExtraCounterEta'], 8)
        self.assertEqual(q['suggestion']['reduction'], 9)

        # Open second counter -> ETA drops 15 -> 8, WarmWindow withdraws cocoa
        self.setting(counters=2)
        after = self.get()
        self.assertEqual(after['ticket']['eta'], 8)
        self.assertEqual(after['warmWindow']['state'], 'STAY_NEARBY')
        self.assertIsNone(after['plan'])
        self.assertTrue(after['warmWindow']['changed'])
        self.assertEqual(after['warmWindow']['prevEta'], 15)
        self.assertIn('opened another counter', after['warmWindow']['reason'])
        # Notice persists on subsequent poll while ETA remains 8
        after2 = self.get()
        self.assertIn('opened another counter', after2['warmWindow']['reason'])

        # Close counter 2 -> cocoa fits again
        self.setting(counters=1)
        restored = self.get()
        self.assertEqual(restored['warmWindow']['state'], 'INDOOR_BREAK')
        self.assertEqual(restored['plan']['id'], 'cocoa')

        # Process P021..P027
        for n in range(21, 28):
            called = self.call()
            self.assertEqual(called['code'], f'P0{n}')
            if n == 27:
                self.assertEqual(self.get()['warmWindow']['state'], 'RETURN_NOW')
            path = '/vendor/tickets/' + called['id']
            self.req(self.v, path + '/complete', 409)
            self.req(self.v, path + '/start')
            self.req(self.v, path + '/complete')
        self.call(409)
        self.assertEqual(self.get()['last']['state'], 'COMPLETED')

        # Analytics separates simulated (6) and observed (1)
        rows = {row['id']: row for row in self.req(self.a, '/admin/analytics', method='GET')['rows']}
        pizza = rows['pizza']
        self.assertEqual(pizza['served'], 7)
        self.assertEqual(pizza['simulatedServed'], 6)
        self.assertEqual(pizza['observedServed'], 1)
        self.assertEqual(pizza['samples'], 1)

    def test_destination_congestion_invalidates_plan(self):
        self.req(self.g, self.join)
        self.assertEqual(self.get()['warmWindow']['plan']['id'], 'cocoa')
        # Add another guest at Hot Chocolate so cocoa queue grows from 5 to 8 min
        self.req(self.other, '/stalls/cocoa/join')
        updated = self.get()
        # Cocoa now needs 2 + 8 + 1 + 2 + 3 = 16 > 15; Photo Booth needs 1 + 8 + 1 + 1 + 3 = 14 <= 15
        self.assertEqual(updated['plan']['id'], 'photo')
        # Pause cocoa and congest photo booth (5 waiting -> 10 min + 6 overhead = 16 > 15) -> STAY_NEARBY
        self.setting(token=self.b, root='/vendor/stalls/cocoa', paused=True)
        g3 = self.guest()
        self.req(g3, '/stalls/photo/join')
        still = self.get()
        self.assertEqual(still['warmWindow']['state'], 'STAY_NEARBY')
        self.assertIsNone(still['plan'])
        self.req(self.other, '/stalls/cocoa/join', 409)  # already in cocoa

    def test_destination_pause_and_full_invalidation(self):
        self.req(self.g, self.join)
        self.assertEqual(self.get()['warmWindow']['plan']['id'], 'cocoa')
        self.setting(token=self.b, root='/vendor/stalls/cocoa', paused=True)
        # Falls back to photo booth (1+8+1+1+3=14 <= 15)
        self.assertEqual(self.get()['plan']['id'], 'photo')
        # Adding two guests to photo pushes it over 15 min
        self.req(self.guest(), '/stalls/photo/join')
        after = self.get()
        self.assertEqual(after['warmWindow']['state'], 'STAY_NEARBY')
        self.assertIsNone(after['plan'])

    def test_grace_and_call_window_90s(self):
        self.assertEqual(CALL_WINDOW, 90)
        self.assertEqual(GRACE_WINDOW, 120)
        t = self.call()
        self.now += 89
        # Still called at 89s -> counter occupied
        self.call(409)
        self.now += 1
        # At 90s -> moves to GRACE, counter freed for P022
        self.assertEqual(self.call()['code'], 'P022')
        self.now += 120
        # P021 expired after 120s grace -> SKIPPED, P022 is now in GRACE
        self.req(self.v, '/vendor/tickets/' + t['id'] + '/skip')
        line = self.req(self.v, self.root + '/queue', method='GET')['line']
        self.assertEqual(line[0]['state'], 'GRACE')

    def test_reclaim_keeps_fifo(self):
        self.req(self.g, self.join)
        for _ in range(7):
            t = self.call()
            self.now += CALL_WINDOW + 1
        self.req(self.g, '/tickets/' + t['id'] + '/return')
        self.assertEqual(self.call()['code'], 'P027')

    def test_recover_abandoned_serving_ticket(self):
        t = self.call()
        self.req(self.v, '/vendor/tickets/' + t['id'] + '/start')
        r = self.req(self.v, '/vendor/tickets/' + t['id'] + '/recover')
        self.assertEqual(r['state'], 'ABANDONED')
        # Counter is released and next ticket can be called
        self.assertEqual(self.call()['code'], 'P022')

    def test_access_and_ownership(self):
        t = self.req(self.g, self.join)['ticket']
        self.req(self.g, '/stalls/photo/join', 409)
        self.req(self.other, '/tickets/' + t['id'] + '/cancel', 404)
        self.req(self.v, '/vendor/stalls/photo/call-next', 403)
        self.req(self.g, '/vendor/tickets/' + t['id'] + '/complete', 403)
        self.req(self.v, '/admin/analytics', 403, 'GET')
        self.req('', '/admin/analytics', 401, 'GET')
        self.req(self.g, '/tickets/' + t['id'] + '/cancel')
        self.assertIsNone(self.get()['ticket'])
        self.now += 86401
        self.req(self.g, '/me/ticket', 401, 'GET')

    def test_pause(self):
        self.setting(paused=True)
        self.call(409)
        self.req(self.g, self.join, 409)
        self.setting(paused=False)
        self.call()

    def test_races(self):
        with ThreadPoolExecutor(2) as pool:
            joins = list(pool.map(lambda u: self.req(u, self.join), [self.g, self.other]))
            self.assertEqual({j['ticket']['code'] for j in joins}, {'P027', 'P028'})
            self.setting(counters=2)
            calls = list(pool.map(lambda _: self.call(), range(2)))
            self.assertEqual({t['code'] for t in calls}, {'P021', 'P022'})
            t = next(t for t in calls if t['counter'] == 2)
            self.req(self.v, '/vendor/tickets/' + t['id'] + '/start')
            self.setting(409, counters=1)

    def test_repeat_idempotency(self):
        key = secrets.token_hex()
        with ThreadPoolExecutor(2) as pool:
            a, b = pool.map(lambda _: self.req(self.g, self.join, key=key), range(2))
            self.assertEqual(a, b)
        self.req(self.g, self.join, 409)

    def test_weighted_mean_and_source_separation(self):
        s = seed(0)['stalls']['pizza']
        self.assertEqual(service_mean(s), (2.4, 'Seeded'))
        s['simulatedHistory'] = [3.0, 3.0]
        self.assertEqual(service_mean(s), (3.0, 'Simulated'))
        s['observedHistory'] = [99, 1, 2, 3, 4, 5]
        self.assertEqual(service_mean(s)[1], 'Observed')
        # 6 waiting ahead, observed weighted mean = (1*1 + 2*2 + 3*3 + 4*4 + 5*5)/15 = 55/15 = 3.6667
        # 6 * 3.6667 = 22.0
        self.assertEqual(estimate(s, 0), (6, 22))
        s['line'][0].update(state='SERVING', started=0)
        # 1 serving with 3.6667 - 2 = 1.6667 remaining, 5 waiting ahead -> 1.6667 + 5*3.6667 = 20.0
        self.assertEqual(estimate(s, 120), (6, 20))

    def test_short_duration_rejected_from_observed_history(self):
        self.req(self.g, self.join)
        for _ in range(6):
            t = self.call()
            self.req(self.v, '/vendor/tickets/' + t['id'] + '/start')
            self.req(self.v, '/vendor/tickets/' + t['id'] + '/complete')
        t = self.call()
        self.req(self.v, '/vendor/tickets/' + t['id'] + '/start')
        self.now += 2  # below MIN_SERVICE_SEC (10s)
        self.req(self.v, '/vendor/tickets/' + t['id'] + '/complete')
        rows = {r['id']: r for r in self.req(self.a, '/admin/analytics', method='GET')['rows']}
        self.assertEqual(rows['pizza']['etaSource'], 'Simulated')
        self.assertEqual(rows['pizza']['observedServed'], 1)

    def test_metadata_walk_matrix_and_buffer(self):
        db = seed(0)
        self.assertFalse(db['stalls']['pizza']['indoor'])
        self.assertTrue(db['stalls']['cocoa']['indoor'])
        self.assertEqual(walk_time('pizza', 'cocoa'), 2)
        self.assertEqual(walk_time('cocoa', 'pizza'), 2)
        self.assertEqual(walk_time('cocoa', 'cocoa'), 0)
        self.assertEqual(safety_buffer(10), 3)
        self.assertEqual(safety_buffer(15), 3)
        self.assertEqual(safety_buffer(20), 4)

    def test_local_endpoint_guard(self):
        self.assertEqual(validate_local_endpoint('http://festiq-ddb:8000'), 'http://festiq-ddb:8000')
        self.assertEqual(validate_local_endpoint('http://host.docker.internal:8001'), 'http://host.docker.internal:8001')
        with self.assertRaises(Error):
            validate_local_endpoint('https://dynamodb.ap-south-1.amazonaws.com')

    def test_utf8_size_limit(self):
        raw = json.dumps({'x': 'é' * 2100}, ensure_ascii=False)
        self.assertLess(len(raw), 4096)
        self.assertGreaterEqual(len(raw.encode('utf-8')), 4096)
        code, result = handler.respond(self.repo, 'POST', '/sessions/guest', {}, raw)
        self.assertEqual(code, 413, result)
