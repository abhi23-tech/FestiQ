import hashlib
import json
import os
import re
import secrets
from functools import lru_cache
from repository import transaction, Dynamo
from service import CONFIG, operate, expire, require, Error

VALID_ROLES = {c['id'] for c in CONFIG['defaultStalls']} | {'admin'}

MODE = os.getenv('MODE', 'aws')
DEMO = MODE in ('demo', 'sam')
ORIGIN = os.getenv('ORIGIN', 'http://127.0.0.1:5173')


def environment_info():
    if MODE == 'sam':
        return dict(mode='sam', storage='dynamodb-local', label='AWS Local — SAM + DynamoDB Local')
    if MODE == 'aws':
        return dict(mode='aws', storage='dynamodb', label='AWS Cloud')
    if MODE == 'api':
        return dict(mode='api', storage='sqlite', label='Local API (SQLite)')
    return dict(mode='demo', storage='sqlite', label='SQLite Development')


@lru_cache
def keys(issuer):
    import jwt
    return jwt.PyJWKClient(issuer + '/.well-known/jwks.json')


def staff(token):
    import jwt
    issuer = os.environ['ISSUER']
    try:
        claims = jwt.decode(
            token,
            keys(issuer).get_signing_key_from_jwt(token).key,
            algorithms=['RS256'],
            issuer=issuer,
            options={'verify_aud': False, 'require': ['exp', 'sub']},
        )
    except jwt.PyJWTError:
        raise Error('Invalid staff login', 401)
    require(
        claims.get('token_use') == 'access' and claims.get('client_id') == os.environ['CLIENT'],
        'Invalid client',
        401,
    )
    role = json.loads(os.environ['ASSIGNMENTS']).get(claims['sub'])
    require(role in VALID_ROLES, 'No staff assignment', 403)
    return claims['sub'], role


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def log_error(request_id, status, kind, path=''):
    print(json.dumps(dict(level='ERROR', requestId=request_id, status=status, error=kind, path=path)))


def request(repo, method, path, headers, raw, query=None):
    require(headers.get('origin', ORIGIN) == ORIGIN, 'Origin denied', 403)
    require(len(raw.encode('utf-8')) < 4096, 'Request too large', 413)
    try:
        body = json.loads(raw or '{}')
    except ValueError:
        raise Error('Invalid JSON', 400)
    require(isinstance(body, dict), 'Expected JSON object', 400)
    if method == 'OPTIONS':
        return {}
    env_info = environment_info()
    if method == 'GET' and path == '/health':
        return dict(status='ok', environment=env_info)
    auth = headers.get('authorization', '')
    user = digest(auth.removeprefix('Guest '))
    identity = None
    if auth.startswith('Bearer ') and not DEMO:
        identity = staff(auth[7:])
    key = headers.get('idempotency-key', '')
    create = method == 'POST' and path in ('/sessions/guest', '/sessions/demo')
    if method != 'GET' and not create:
        require(re.fullmatch('[A-Za-z0-9_-]{12,80}', key), 'Send Idempotency-Key', 400)

    def apply(db, now):
        expire(db, now)
        if create:
            role = 'guest'
            if path.endswith('demo'):
                require(DEMO, 'Demo disabled', 403)
                password = body.get('password')
                accounts = json.loads(os.getenv('DEMO_USERS', '{}'))
                role = accounts.get(body.get('name')) if isinstance(body.get('name'), str) else None
                require(
                    role in VALID_ROLES
                    and isinstance(password, str)
                    and secrets.compare_digest(password.encode(), os.getenv('DEMO_PASSWORD', '').encode())
                    and password,
                    'Invalid demo login',
                    401,
                )
            require(len(db['sessions']) < 256, 'Session limit', 429)
            token = secrets.token_urlsafe(32)
            db['sessions'][digest(token)] = dict(role=role, until=now + 86400)
            return dict(token=token, role=role, environment=env_info)
        owner, role = identity or (
            user,
            db['sessions'].get(user, {}).get('role') if auth.startswith('Guest ') else None,
        )
        rid = digest(owner + ':' + key)
        signature = digest(method + path + raw)
        if role and method != 'GET' and rid in db['retries']:
            old = db['retries'][rid]
            require(old['signature'] == signature, 'Key already used')
            return old['result']
        result = operate(db, method, path, body, owner, role, now, DEMO, environment=env_info, query=query)
        if method != 'GET':
            cache = db['retries']
            require(len(cache) < 128, 'Too many changes. Wait a moment.', 429)
            cache[rid] = dict(signature=signature, result=result, until=now + 120)
        return result

    return transaction(repo, apply, DEMO)


def respond(repo, method, path, headers, raw, request_id='local', query=None):
    try:
        return 200, request(repo, method, path, headers, raw, query=query)
    except Error as e:
        if e.status >= 500:
            log_error(request_id, e.status, type(e).__name__, path)
        return e.status, {'error': str(e), 'requestId': request_id}
    except Exception as e:
        log_error(request_id, 500, type(e).__name__, path)
        return 500, {'error': 'Service unavailable. Retry shortly.', 'requestId': request_id}


def cors():
    return {
        'Access-Control-Allow-Origin': ORIGIN,
        'Access-Control-Allow-Headers': 'Authorization,Content-Type,Idempotency-Key',
        'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS',
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
    }


def handler(event, context):
    req_id = getattr(context, 'aws_request_id', None) or event.get('requestContext', {}).get('requestId', 'lambda')
    status, data = respond(
        Dynamo(MODE == 'sam'),
        event['requestContext']['http']['method'],
        event['rawPath'],
        {k.lower(): v for k, v in (event.get('headers') or {}).items()},
        event.get('body') or '',
        request_id=req_id,
        query=event.get('queryStringParameters') or {},
    )
    return dict(statusCode=status, headers=cors(), body=json.dumps(data))
