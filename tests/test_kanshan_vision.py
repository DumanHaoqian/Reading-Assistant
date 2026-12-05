import base64
import http.client
import io
import json
import os
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import patch
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import kanshan_server as app


PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg=="
WEBP = "data:image/webp;base64,UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoCAAIAAUAmJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAA="


def payload(*urls):
    return {"article": {"title": "本篇", "id": "article", "text": "文章全文和最后一段。"}, "mode": "chat",
            "images": [{"dataUrl": url} for url in urls]}


class VisionTest(unittest.TestCase):
    def test_poe_receives_the_full_context_and_separate_image_blocks(self):
        data = payload(PNG, WEBP)
        model_reply = json.dumps({"reply": "看到了两张图。", "memory": "聊到两张图。"})
        upstream = {"choices": [{"message": {"content": model_reply}}]}
        with patch.dict(os.environ, {"POE_API_KEY": "test-token"}), patch.object(app, "build_opener") as opener:
            opener.return_value.open.return_value = io.BytesIO(json.dumps(upstream).encode())
            self.assertEqual(app.chat(data)["reply"], "看到了两张图。")
        request = opener.return_value.open.call_args.args[0]
        message = json.loads(request.data)["messages"][-1]
        self.assertEqual(message["role"], "user")
        text, *pictures = message["content"]
        context = json.loads(text["text"])
        self.assertEqual(text["type"], "text")
        self.assertEqual(context["article"]["text"], data["article"]["text"])
        self.assertTrue(context["question"])
        self.assertNotIn("base64", text["text"])
        self.assertEqual(pictures, [{"type": "image_url", "image_url": {"url": url}} for url in (PNG, WEBP)])

    def test_text_alongside_images_is_kept_and_images_skip_history_compaction(self):
        data = payload(PNG)
        data.update(question="第一个图讲什么？", history=[{"role": "user", "content": "之前的讨论"}] * 10)
        with patch.object(app, "poe_complete", side_effect=['{"memory":"聊过"}', '{"reply":"答复","memory":"笔记"}']) as model:
            app.chat(data)
        compact, answer = model.call_args_list
        self.assertNotIn("images", compact.kwargs)
        self.assertEqual(answer.kwargs["images"], [PNG])
        self.assertEqual(answer.args[1]["question"], data["question"])

    def test_only_valid_inline_image_types_are_accepted(self):
        for url, status in [("http://example.org/img.png", 415), ("data:image/png;base64,AAAA", 415),
                            ("data:image/svg+xml;base64,AAAA", 415), ("data:image/jpeg;base64,Cg@=", 400),
                            (WEBP.replace("webp", "jpeg"), 415)]:
            with self.subTest(status=status, head=url[:22]), self.assertRaises(app.ApiError) as failure:
                app.chat(payload(url))
            self.assertEqual(failure.exception.status, status)

    def test_chat_endpoint_accepts_inline_image_above_the_text_only_body_limit(self):
        # Large PNG files used to be rejected before reaching the chat handler.
        with app.make_server(port=0) as server:
            worker = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": .05}, daemon=True)
            worker.start()
            connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)
            try:
                small = base64.b64decode(PNG.split(",")[1])
                comment = b"tEXtComment\0" + b"x" * app.BODY_LIMIT
                chunk = (len(comment) - 4).to_bytes(4, "big") + comment + zlib.crc32(comment).to_bytes(4, "big")
                url = "data:image/png;base64," + base64.b64encode(small[:-12] + chunk + small[-12:]).decode()
                with patch.object(app, "poe_complete", return_value='{"reply":"图片到了","memory":"看图"}') as model:
                    body = json.dumps(payload(url))
                    connection.request("POST", "/api/kanshan/chat", body, {"Content-Type": "application/json"})
                    response = connection.getresponse()
                    self.assertEqual(response.status, 200, response.read())
                    self.assertEqual(model.call_args.kwargs["images"], [url])
            finally:
                connection.close()
                server.shutdown()
                worker.join()

    def test_input_limits_before_model_call(self):
        with patch.object(app, "IMAGE_LIMIT", 200), patch.object(app, "IMAGE_TOTAL_LIMIT", 100), patch.object(app, "poe_complete") as model:
            for data, status in [(payload(*[PNG] * 5), 413), (payload(PNG, WEBP), 413),
                                 (payload("data:image/png;base64," + base64.b64encode(b"x" * 201).decode()), 413),
                                 ({**payload(PNG), "mode": "invite"}, 400), (payload(), 400)]:
                with self.subTest(status=status), self.assertRaises(app.ApiError) as failure:
                    app.chat(data)
                self.assertEqual(failure.exception.status, status)
            model.assert_not_called()


if __name__ == "__main__":
    unittest.main()
