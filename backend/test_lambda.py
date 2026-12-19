"""Offline Lambda contract checks. No AWS client or credentials required."""
import json
import os
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, "src")
import handler
from repository import Dynamo
from service import Error


class LambdaContract(unittest.TestCase):
    def test_aws_routes_without_cloud(self):
        # Exercise adapter request shapes using an in-process table double.
        repo = Dynamo.__new__(Dynamo)
        repo.key = {"pk": "EVENT#PUNE"}
        repo.table = Mock()
        repo.table.get_item.return_value = {}

        def invoke(path, method="GET"):
            event = {"rawPath": path, "requestContext": {"http": {"method": method}}}
            return handler.handler(event, None)

        with patch.object(handler, "MODE", "aws"), patch.object(handler, "DEMO", False), patch.object(handler, "Dynamo", return_value=repo):
            health = json.loads(invoke("/health")["body"])
            self.assertEqual(health["environment"]["label"], "AWS Cloud")
            result = invoke("/stalls")
            self.assertEqual(result["statusCode"], 200)
            body = json.loads(result["body"])
            self.assertEqual(body["stalls"][0]["active"], 0)
            self.assertEqual(body["environment"]["storage"], "dynamodb")
            repo.table.get_item.assert_called_once_with(Key=repo.key, ConsistentRead=True)
            first = repo.table.put_item.call_args.kwargs
            self.assertEqual(first["ConditionExpression"], "attribute_not_exists(pk)")
            repo.table.get_item.return_value = {"Item": first["Item"]}
            self.assertEqual(invoke("/sessions/demo", "POST")["statusCode"], 403)
            self.assertEqual(invoke("/sessions/guest", "POST")["statusCode"], 200)
            update = repo.table.put_item.call_args.kwargs
            self.assertEqual(update["ExpressionAttributeValues"], {":old": 1})
            self.assertEqual(update["Item"]["v"], 2)

    def test_sam_environment_label(self):
        repo = Dynamo.__new__(Dynamo)
        repo.key = {"pk": "EVENT#PUNE"}
        repo.table = Mock()
        with patch.object(handler, "MODE", "sam"), patch.object(handler, "DEMO", True), patch.object(handler, "Dynamo", return_value=repo):
            event = {"rawPath": "/health", "requestContext": {"http": {"method": "GET"}}}
            resp = handler.handler(event, None)
            self.assertEqual(resp["statusCode"], 200)
            env = json.loads(resp["body"])["environment"]
            self.assertEqual(env["label"], "AWS Local — SAM + DynamoDB Local")
            self.assertEqual(env["storage"], "dynamodb-local")

    def test_conflict(self):
        repo = Dynamo.__new__(Dynamo)
        repo.key = {"pk": "EVENT#PUNE"}
        repo.table = Mock()

        class Conflict(Exception):
            pass

        repo.table.meta.client.exceptions.ConditionalCheckFailedException = Conflict
        repo.table.put_item.side_effect = Conflict()
        self.assertFalse(repo.save(1, "{}"))

    def test_cloud_blocks_local_credentials(self):
        with patch.dict(os.environ, {"AWS_ACCESS_KEY_ID": "local", "TABLE": "Test"}):
            with self.assertRaises(Error):
                Dynamo(local=False)
