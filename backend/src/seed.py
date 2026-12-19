import os
import sys
from repository import SQLite, Dynamo, transaction, seed

if __name__ == '__main__':
    target = os.getenv('STORAGE', 'sqlite')
    if '--dynamodb-local' in sys.argv or target == 'dynamodb-local':
        if os.getenv('MODE', 'sam') != 'sam':
            raise SystemExit('Refusing to seed DynamoDB outside MODE=sam')
        repo = Dynamo(local=True)
    else:
        if os.getenv('MODE', 'demo') != 'demo':
            raise SystemExit('Only local SQLite demo reset or MODE=sam DynamoDB Local seed supported')
        repo = SQLite(os.getenv('DB', 'local.db'))
    transaction(repo, lambda db, now: (db.clear(), db.update(seed(now))), True)
    print(f'Local fixtures restored ({target})')
