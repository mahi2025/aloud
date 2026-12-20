import os
import tempfile
import unittest
from unittest.mock import patch

import app as tts_app
import database


class FakeCommunicate:
    """Mock edge_tts.Communicate that writes dummy MP3 bytes or raises an error."""

    should_fail = False
    write_empty = False
    last_call = None

    def __init__(self, text, voice, rate="+0%", pitch="+0Hz"):
        FakeCommunicate.last_call = {
            "text": text,
            "voice": voice,
            "rate": rate,
            "pitch": pitch,
        }

    async def save(self, path):
        if FakeCommunicate.should_fail:
            with open(path, "wb") as handle:
                handle.write(b"")
            raise RuntimeError("Simulated TTS failure")
        with open(path, "wb") as handle:
            if not FakeCommunicate.write_empty:
                handle.write(b"FAKE_MP3_DATA")


class TestTTSApp(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.temp_db_dir = os.path.join(self.temp_dir.name, "database")
        self.temp_db_path = os.path.join(self.temp_db_dir, "tts_history.db")
        self.temp_audio_dir = os.path.join(self.temp_dir.name, "static", "audio")
        os.makedirs(self.temp_audio_dir, exist_ok=True)

        FakeCommunicate.should_fail = False
        FakeCommunicate.write_empty = False
        FakeCommunicate.last_call = None

        self.db_patches = [
            patch.object(database, "DATABASE_DIR", self.temp_db_dir),
            patch.object(database, "DATABASE_PATH", self.temp_db_path),
            patch.object(tts_app, "DATABASE_PATH", self.temp_db_path),
            patch.object(tts_app, "BASE_DIR", self.temp_dir.name),
            patch.object(tts_app, "AUDIO_FOLDER", self.temp_audio_dir),
            patch.object(tts_app.edge_tts, "Communicate", FakeCommunicate),
        ]
        for p in self.db_patches:
            p.start()

        database.create_database()
        tts_app.app.config["TESTING"] = True
        self.client = tts_app.app.test_client()

    def tearDown(self):
        for p in reversed(self.db_patches):
            p.stop()
        self.temp_dir.cleanup()

    def test_home_page_loads(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Read", response.data)
        for required_id in (
            b'id="textInput"',
            b'id="languageSelect"',
            b'id="genderSelect"',
            b'id="speedRange"',
            b'id="speedValue"',
            b'id="pitchRange"',
            b'id="pitchValue"',
            b'id="resetSlidersBtn"',
            b'id="speedNormalLabel"',
            b'id="pitchNormalLabel"',
            b'id="generateBtn"',
            b'id="statusMessage"',
            b'id="audioResult"',
            b'id="audioPlayer"',
            b'id="downloadBtn"',
            b'id="historyList"',
            b'id="historySearch"',
            b'id="historyLanguageFilter"',
        ):
            self.assertIn(required_id, response.data)
        self.assertNotIn(b'id="refreshHistory"', response.data)

    def test_history_empty(self):
        response = self.client.get("/api/history")
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertTrue(data["success"])
        self.assertEqual(data["history"], [])

    def test_generate_and_list_and_delete(self):
        gen_resp = self.client.post(
            "/api/generate",
            json={
                "text": "Hello world",
                "voice": "en-US-JennyNeural",
                "speed": "+20%",
                "pitch": "-4Hz",
            },
        )
        self.assertEqual(gen_resp.status_code, 200)
        gen_data = gen_resp.get_json()
        self.assertTrue(gen_data["success"])
        self.assertEqual(
            FakeCommunicate.last_call,
            {
                "text": "Hello world",
                "voice": "en-US-JennyNeural",
                "rate": "+20%",
                "pitch": "-4Hz",
            },
        )

        audio_url = gen_data["audio_url"]
        self.assertTrue(audio_url.startswith("/audio/"))
        filename = os.path.basename(audio_url)
        full_path = os.path.join(self.temp_audio_dir, filename)
        self.assertTrue(os.path.isfile(full_path))

        # Verify audio route serves the generated file
        audio_resp = self.client.get(audio_url)
        self.assertEqual(audio_resp.status_code, 200)
        self.assertEqual(audio_resp.data, b"FAKE_MP3_DATA")
        audio_resp.close()

        # Verify history
        hist_resp = self.client.get("/api/history")
        self.assertEqual(hist_resp.status_code, 200)
        hist_data = hist_resp.get_json()
        self.assertTrue(hist_data["success"])
        self.assertEqual(len(hist_data["history"]), 1)
        record = hist_data["history"][0]
        self.assertEqual(record["language"], "English")
        self.assertEqual(record["speech_speed"], "+20%")
        self.assertEqual(record["pitch"], "-4Hz")
        self.assertEqual(record["audio_url"], audio_url)

        # Delete record and verify audio file is removed
        del_resp = self.client.delete(f"/api/history/{record['id']}")
        self.assertEqual(del_resp.status_code, 200)
        self.assertTrue(del_resp.get_json()["success"])
        self.assertFalse(os.path.exists(full_path))

    def test_delete_missing_record_returns_404(self):
        resp = self.client.delete("/api/history/99999")
        self.assertEqual(resp.status_code, 404)
        self.assertFalse(resp.get_json()["success"])

    def test_validation_errors(self):
        cases = [
            (None, 400),
            ({"text": 123, "voice": "en-US-GuyNeural"}, 400),
            ({"text": "   ", "voice": "en-US-GuyNeural"}, 400),
            ({"text": "a" * 5001, "voice": "en-US-GuyNeural"}, 400),
            ({"text": "hi", "voice": "invalid-voice"}, 400),
            ({"text": "hi", "voice": "en-US-GuyNeural", "speed": "fast"}, 400),
            ({"text": "hi", "voice": "en-US-GuyNeural", "speed": "+500%"}, 400),
            ({"text": "hi", "voice": "en-US-GuyNeural", "pitch": "high"}, 400),
            ({"text": "hi", "voice": "en-US-GuyNeural", "pitch": "-90Hz"}, 400),
        ]
        for payload, expected_status in cases:
            if payload is None:
                resp = self.client.post("/api/generate", data="not json", content_type="application/json")
            else:
                resp = self.client.post("/api/generate", json=payload)
            self.assertEqual(resp.status_code, expected_status, msg=f"Failed for payload={payload}")
            body = resp.get_json()
            self.assertFalse(body["success"])
            self.assertIn("message", body)

    def test_cleans_up_partial_file_on_tts_failure(self):
        FakeCommunicate.should_fail = True
        resp = self.client.post(
            "/api/generate",
            json={"text": "test", "voice": "am-ET-MekdesNeural"},
        )
        self.assertEqual(resp.status_code, 500)
        self.assertFalse(resp.get_json()["success"])
        self.assertEqual(os.listdir(self.temp_audio_dir), [])

    def test_cleans_up_empty_file_on_tts_empty_output(self):
        FakeCommunicate.write_empty = True
        resp = self.client.post(
            "/api/generate",
            json={"text": "test", "voice": "am-ET-AmehaNeural"},
        )
        self.assertEqual(resp.status_code, 500)
        self.assertEqual(os.listdir(self.temp_audio_dir), [])

    def test_remove_file_safely_blocks_path_traversal(self):
        outside_file = os.path.join(self.temp_dir.name, "secret.txt")
        with open(outside_file, "w") as handle:
            handle.write("do not delete")
        tts_app.remove_file_safely("secret.txt")
        self.assertTrue(os.path.isfile(outside_file))


if __name__ == "__main__":
    unittest.main()
