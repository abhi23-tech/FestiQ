import json
import os
import secrets
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, 'src')
import handler
import ml
from repository import SQLite


class AIFeatures(unittest.TestCase):
    def setUp(self):
        temp = tempfile.NamedTemporaryFile(dir='.', suffix='.db', delete=False)
        temp.close()
        self.addCleanup(os.unlink, temp.name)
        self.repo = SQLite(temp.name)
        p_demo = patch.object(handler, 'DEMO', True)
        p_demo.start()
        self.addCleanup(p_demo.stop)
        p_mode = patch.object(handler, 'MODE', 'demo')
        p_mode.start()
        self.addCleanup(p_mode.stop)
        self.now = 2400
        p_clk = patch('repository.time.time', side_effect=lambda: self.now)
        p_clk.start()
        self.addCleanup(p_clk.stop)
        self.g = self.req('', '/sessions/guest')['token']
        pw = secrets.token_hex()
        with patch.dict(os.environ, DEMO_USERS='{"vendor":"pizza"}', DEMO_PASSWORD=pw):
            self.v = self.req('', '/sessions/demo', body={'name': 'vendor', 'password': pw})['token']

    def req(self, token, path, method='POST', body=None, status=200, query=None):
        headers = {'idempotency-key': secrets.token_hex(10)}
        if token:
            headers['authorization'] = 'Guest ' + token
        code, res = handler.respond(self.repo, method, path, headers, json.dumps(body or {}), query=query or {})
        self.assertEqual(code, status, res)
        return res

    def test_rf_model_inference_and_fallback(self):
        pred = ml.predict_wait_rf(6, 1, 2.4, 0.4, 0.05, 14.4)
        self.assertEqual(pred['source'], 'rf-simulated')
        self.assertEqual(pred['trainingData'], 'simulated')
        self.assertIsNotNone(pred['modelMetrics'])
        self.assertGreater(pred['exact'], 5.0)
        self.assertLess(pred['exact'], 25.0)

        # Out of bounds falls back to weighted moving average / workload ETA
        fb = ml.predict_wait_rf(99, 1, 2.4, 0.4, 0.0, 237.6)
        self.assertEqual(fb['source'], 'fallback-wma')
        self.assertEqual(fb['eta'], 238)

        # Zero active counters falls back safely
        zero = ml.predict_wait_rf(5, 0, 2.4, 0.4, 0.0, None)
        self.assertEqual(zero['source'], 'fallback-wma')
        self.assertIsNone(zero['eta'])

    def test_monte_carlo_missed_turn_risk(self):
        low = ml.simulate_missed_turn_risk(
            primary_mean=2.4,
            primary_ahead=8,
            primary_counters=1,
            primary_workloads=[0.0],
            primary_observed_history=[],
            dest_mean=2.0,
            dest_waiting=1,
            dest_counters=1,
            walk_out=1,
            walk_back=1,
            activity_duration=1,
            call_window_seconds=90,
            trials=400,
            seed=7,
        )
        self.assertEqual(low['level'], 'Low')
        self.assertLess(low['percent'], 20)

        high = ml.simulate_missed_turn_risk(
            primary_mean=2.4,
            primary_ahead=2,
            primary_counters=1,
            primary_workloads=[0.0],
            primary_observed_history=[],
            dest_mean=2.5,
            dest_waiting=4,
            dest_counters=1,
            walk_out=2,
            walk_back=2,
            activity_duration=2,
            call_window_seconds=90,
            trials=400,
            seed=7,
        )
        self.assertEqual(high['level'], 'High')
        self.assertGreaterEqual(high['percent'], 50)
        self.assertTrue(high['drivers'])

    def test_warm_window_risk_recalculates_on_counter_change(self):
        joined = self.req(self.g, '/stalls/pizza/join')
        r1 = joined['warmWindow']['risk']
        self.assertIsNotNone(r1)
        self.assertEqual(r1['destinationId'], 'cocoa')

        # Opening second counter makes Pizza Palace much faster -> risk spikes dramatically
        self.req(self.v, '/vendor/stalls/pizza', method='PATCH', body={'counters': 2})
        after = self.req(self.g, '/planner', method='GET')
        r2 = after['warmWindow']['risk']
        self.assertIsNotNone(r2)
        self.assertGreater(r2['percent'], r1['percent'])
        self.assertEqual(r2['level'], 'High')

    def test_forecast_endpoint(self):
        res = self.req('', '/forecast', method='GET')
        self.assertEqual(len(res['rows']), 6)
        pizza = next(r for r in res['rows'] if r['id'] == 'pizza')
        horizons = [h['horizonMin'] for h in pizza['horizons']]
        self.assertEqual(horizons, [0, 15, 30])
        self.assertFalse(pizza['horizons'][0]['isEstimate'])
        self.assertTrue(pizza['horizons'][1]['isEstimate'])
        self.assertTrue(pizza['horizons'][2]['isEstimate'])

    def test_recommendations_endpoint(self):
        res = self.req(
            '',
            '/recommendations',
            method='GET',
            query={'interests': 'warm,drinks', 'budget': '100', 'time': '20', 'walk': '2', 'indoor': '1', 'current': 'pizza'},
        )
        recs = res['recommendations']
        self.assertEqual(len(recs), 5)
        self.assertTrue(all(r['id'] != 'pizza' for r in recs))
        self.assertEqual(recs[0]['id'], 'cocoa')
        self.assertTrue(recs[0]['fitsBudget'])
        self.assertTrue(recs[0]['indoor'])

        # Free-only preference puts Bonfire Lounge at #1
        free_res = self.req(
            '',
            '/recommendations',
            method='GET',
            query={'interests': 'warm', 'budget': '0', 'time': '25', 'walk': '3', 'indoor': '1'},
        )
        self.assertEqual(free_res['recommendations'][0]['id'], 'bonfire')
