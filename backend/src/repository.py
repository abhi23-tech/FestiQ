import json
import os
import random
import sqlite3
import time
from contextlib import closing
from urllib.parse import urlparse
from service import seed, Error

LOCAL_HOSTS = {'127.0.0.1', 'localhost', 'host.docker.internal', 'festiq-ddb'}


def validate_local_endpoint(url):
    parsed = urlparse(url)
    if parsed.scheme not in ('http', 'https') or parsed.hostname not in LOCAL_HOSTS:
        raise Error('Refusing non-local DynamoDB endpoint in local SAM mode', 500)
    return url


class SQLite:
    def __init__(self, path='local.db'):
        self.path = path
        with closing(sqlite3.connect(path)) as con, con:
            con.execute('CREATE TABLE IF NOT EXISTS event (id INTEGER PRIMARY KEY, v INTEGER, data TEXT)')

    def read(self):
        with closing(sqlite3.connect(self.path)) as con, con:
            return con.execute('SELECT v,data FROM event WHERE id=1').fetchone() or (0, None)

    def save(self, v, data):
        with closing(sqlite3.connect(self.path)) as con, con:
            if not v:
                return con.execute('INSERT OR IGNORE INTO event VALUES (1,1,?)', (data,)).rowcount
            return con.execute('UPDATE event SET v=v+1,data=? WHERE id=1 AND v=?', (data, v)).rowcount


class Dynamo:
    def __init__(self, local):
        opts = {}
        if local:
            endpoint = os.getenv('DYNAMODB_ENDPOINT', 'http://host.docker.internal:8001')
            validate_local_endpoint(endpoint)
            opts = dict(
                endpoint_url=endpoint,
                region_name=os.getenv('AWS_REGION', 'us-east-1'),
                aws_access_key_id='local',
                aws_secret_access_key='local',
            )
        elif os.getenv('DYNAMODB_ENDPOINT'):
            raise Error('DYNAMODB_ENDPOINT override is disallowed in AWS Cloud mode', 500)
        elif os.getenv('AWS_ACCESS_KEY_ID') == 'local':
            raise Error('Local dummy credentials cannot be used against AWS Cloud', 500)
        import boto3
        self.table = boto3.resource('dynamodb', **opts).Table(os.environ['TABLE'])
        self.key = {'pk': 'EVENT#PUNE'}

    def read(self):
        item = self.table.get_item(Key=self.key, ConsistentRead=True).get('Item', {})
        return int(item.get('v', 0)), item.get('data')

    def save(self, v, data):
        try:
            self.table.put_item(
                Item=self.key | dict(v=v + 1, data=data),
                ConditionExpression='v = :old' if v else 'attribute_not_exists(pk)',
                **({'ExpressionAttributeValues': {':old': v}} if v else {}),
            )
            return True
        except self.table.meta.client.exceptions.ConditionalCheckFailedException:
            return False


def transaction(repo, fn, fixtures):
    for attempt in range(8):
        version, old = repo.read()
        now = time.time()
        db = json.loads(old) if old else seed(now, fixtures)
        result = fn(db, now)
        data = json.dumps(db, separators=(',', ':'))
        if len(data) > 390000:
            raise Error('Event at capacity', 503)
        if data == old or repo.save(version, data):
            return result
        base_delay = min(0.25, 0.005 * (2 ** attempt))
        time.sleep(base_delay * (0.5 + random.random()))
    raise Error('Queue is busy. Please retry shortly.', 503)
