import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import kanshan_zhihu as search


class ZhihuSearchTest(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {"ZHIHU_ACCESS_SECRET": "test-value"})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.network = patch.object(search.http.client, "HTTPSConnection")
        self.factory = self.network.start()
        self.addCleanup(self.network.stop)
        self.connection = self.factory.return_value
        self.response = self.connection.getresponse.return_value
        self.response.status = 200
        search._cache.clear()

    def send_json(self, payload):
        self.response.read.return_value = json.dumps(payload).encode()

    def test_contract_attribution_and_filtering(self):
        source = "https://zhuanlan.zhihu.com/p/123?utm_medium=openapi_platform"
        item = {"Url": source, "Title": "<em>检索</em>评测", "AuthorName": "作者",
                "ContentText": "词项 A &amp; B<br>召回"}
        self.send_json({"Code": 0, "Data": {"Items": [
            item, dict(item, Url=source + "&tag=duplicate"),
            dict(item, Url="https://link.zhihu.com/?target=external"),
            dict(item, Url="https://www.zhihu.com.attacker.example/answer/12"),
            dict(item, Url="https://zhihu.com@external.example/answer/12"),
            dict(item, Url="https://[broken"),
            dict(item, Url="https://www.zhihu.com/question/55/answer/12"),
        ]}})
        hits = search.search_related("中文  评测")
        self.assertEqual(len(hits), 2)
        self.assertEqual(hits[0], {"title": "检索评测", "url": source,
                                  "author": "作者", "excerpt": "词项 A & B 召回"})
        self.factory.assert_called_once_with("developer.zhihu.com", timeout=search.TIMEOUT)
        call = self.connection.request.call_args
        self.assertEqual(call.args[0], "GET")
        parts = urlsplit(call.args[1])
        self.assertEqual(parts.path, "/api/v1/content/zhihu_search")
        self.assertEqual(parse_qs(parts.query), {"Count": ["5"], "Query": ["中文 评测"]})
        self.assertNotIn("test-value", parts.query)
        headers = call.kwargs["headers"]
        self.assertEqual(headers["Authorization"], "Bearer test-value")
        self.assertTrue(headers["X-Request-Timestamp"].isdigit())
        hits[0]["title"] = ""
        self.assertEqual(search.search_related("中文 评测")[0]["title"], "检索评测")
        self.factory.assert_called_once()

    def test_empty_result_and_service_errors_are_distinct(self):
        self.send_json({"Code": 0, "Data": {"Items": []}})
        self.assertEqual(search.search_related("无结果"), [])
        for code, status in ((20001, 503), (30001, 429), (90001, 502)):
            with self.subTest(code=code):
                self.send_json({"Code": code, "Message": "secret in provider details"})
                with self.assertRaises(search.SearchError) as ctx:
                    search.search_related("网络问题")
                self.assertEqual(ctx.exception.status, status)
                self.assertNotIn("secret", str(ctx.exception))

    def test_network_failure_or_oversized_reply(self):
        self.response.read.side_effect = TimeoutError()
        with self.assertRaises(search.SearchError) as ctx:
            search.search_related("超时")
        self.assertEqual(ctx.exception.status, 504)
        self.response.read.side_effect = None
        self.response.read.return_value = b" " * (search.MAX_RESPONSE + 1)
        with self.assertRaises(search.SearchError) as ctx:
            search.search_related("过大")
        self.assertEqual(ctx.exception.status, 502)
        self.response.read.assert_called_with(search.MAX_RESPONSE + 1)

    def test_missing_configuration_and_empty_query_make_no_request(self):
        with patch.dict(os.environ, {"ZHIHU_ACCESS_SECRET": ""}):
            self.assertFalse(search.is_configured())
            with self.assertRaises(search.SearchError) as ctx:
                search.search_related("气候变化")
            self.assertEqual(ctx.exception.status, 503)
        with self.assertRaises(search.SearchError) as ctx:
            search.search_related("   ")
        self.assertEqual(ctx.exception.status, 400)
        self.factory.assert_not_called()
