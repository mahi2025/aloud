from contextlib import closing
import asyncio
import os
import re
import sqlite3
import uuid

from flask import Flask, jsonify, render_template, request, send_from_directory
import edge_tts

from database import DATABASE_PATH, create_database

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
IS_VERCEL = bool(os.environ.get("VERCEL"))
AUDIO_FOLDER = "/tmp/audio" if IS_VERCEL else os.path.join(BASE_DIR, "static", "audio")
os.makedirs(AUDIO_FOLDER, exist_ok=True)

MAX_TEXT_LENGTH = 5000
MIN_SPEED = -50
MAX_SPEED = 100
MIN_PITCH = -50
MAX_PITCH = 50

SPEED_PATTERN = re.compile(r"^([+-]?)(\d{1,3})%$")
PITCH_PATTERN = re.compile(r"^([+-]?)(\d{1,3})Hz$")

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024

# Ensure SQLite schema exists on startup
create_database()

# Available voices
VOICES = {
    "en-US-GuyNeural",
    "en-US-JennyNeural",
    "am-ET-AmehaNeural",
    "am-ET-MekdesNeural",
}


def get_db_connection():
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def normalize_speed(value):
    if value is None or value == "":
        return "+0%"
    if not isinstance(value, str):
        return None
    match = SPEED_PATTERN.match(value.strip())
    if not match:
        return None
    sign, digits = match.groups()
    number = int(digits)
    if sign == "-":
        number = -number
    if number < MIN_SPEED or number > MAX_SPEED:
        return None
    return f"{number:+d}%"


def normalize_pitch(value):
    if value is None or value == "":
        return "+0Hz"
    if not isinstance(value, str):
        return None
    match = PITCH_PATTERN.match(value.strip())
    if not match:
        return None
    sign, digits = match.groups()
    number = int(digits)
    if sign == "-":
        number = -number
    if number < MIN_PITCH or number > MAX_PITCH:
        return None
    return f"{number:+d}Hz"


def build_audio_url(stored_audio_path):
    if not stored_audio_path or not isinstance(stored_audio_path, str):
        return ""
    filename = os.path.basename(stored_audio_path.replace("\\", "/").strip())
    return f"/audio/{filename}" if filename else ""


def remove_file_safely(relative_audio_path):
    if not relative_audio_path or not isinstance(relative_audio_path, str):
        return
    normalized = relative_audio_path.replace("\\", "/").strip()
    if not normalized:
        return
    if normalized.startswith("static/audio/"):
        normalized = normalized[len("static/audio/"):]
    elif normalized.startswith("audio/"):
        normalized = normalized[len("audio/"):]
    audio_root = os.path.realpath(AUDIO_FOLDER)
    full_path = os.path.realpath(os.path.join(audio_root, normalized))
    if os.path.commonpath([audio_root, full_path]) == audio_root and os.path.isfile(full_path):
        os.remove(full_path)


# Serve generated audio files (supports both local static/audio and Vercel /tmp/audio)
@app.route("/audio/<filename>")
def serve_audio(filename):
    return send_from_directory(AUDIO_FOLDER, filename)


# Home page
@app.route("/")
def home():
    return render_template("index.html")


# Generate speech
@app.route("/api/generate", methods=["POST"])
def generate_speech():
    audio_full_path = None

    try:
        data = request.get_json(silent=True)

        if not isinstance(data, dict):
            return jsonify({
                "success": False,
                "message": "Invalid JSON request body.",
            }), 400

        raw_text = data.get("text", "")
        voice = data.get("voice", "")
        speed = normalize_speed(data.get("speed", "+0%"))
        pitch = normalize_pitch(data.get("pitch", "+0Hz"))

        if not isinstance(raw_text, str):
            return jsonify({
                "success": False,
                "message": "Text must be a string.",
            }), 400

        text = raw_text.strip()

        if not text:
            return jsonify({
                "success": False,
                "message": "Please enter some text.",
            }), 400

        if len(text) > MAX_TEXT_LENGTH:
            return jsonify({
                "success": False,
                "message": f"Text must be {MAX_TEXT_LENGTH} characters or fewer.",
            }), 400

        if not isinstance(voice, str) or voice not in VOICES:
            return jsonify({
                "success": False,
                "message": "Invalid voice selection.",
            }), 400

        if speed is None:
            return jsonify({
                "success": False,
                "message": f"Invalid speed. Use a percentage between {MIN_SPEED}% and +{MAX_SPEED}%.",
            }), 400

        if pitch is None:
            return jsonify({
                "success": False,
                "message": f"Invalid pitch. Use a value between {MIN_PITCH}Hz and +{MAX_PITCH}Hz.",
            }), 400

        filename = f"{uuid.uuid4().hex}.mp3"
        relative_audio_path = f"audio/{filename}" if IS_VERCEL else f"static/audio/{filename}"
        audio_full_path = os.path.join(AUDIO_FOLDER, filename)

        # Generate audio
        async def create_audio():
            communicate = edge_tts.Communicate(
                text,
                voice,
                rate=speed,
                pitch=pitch,
            )
            await communicate.save(audio_full_path)

        asyncio.run(create_audio())

        if not os.path.isfile(audio_full_path) or os.path.getsize(audio_full_path) == 0:
            raise RuntimeError("Generated audio file is missing or empty.")

        # Determine language
        language = "Amharic" if voice.startswith("am-") else "English"

        # Save history
        with closing(get_db_connection()) as connection:
            cursor = connection.execute(
                """
                INSERT INTO voice_history
                (input_text, voice_name, language, speech_speed, pitch, audio_path)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    text,
                    voice,
                    language,
                    speed,
                    pitch,
                    relative_audio_path,
                ),
            )
            history_id = cursor.lastrowid
            connection.commit()

        return jsonify({
            "success": True,
            "message": "Speech generated successfully!",
            "audio_url": build_audio_url(relative_audio_path),
            "history_id": history_id,
        })

    except Exception as error:
        if audio_full_path and os.path.isfile(audio_full_path):
            try:
                os.remove(audio_full_path)
            except OSError:
                pass

        print("Speech generation error:", error)

        return jsonify({
            "success": False,
            "message": "Unable to generate speech. Please try again.",
        }), 500


# Get history
@app.route("/api/history", methods=["GET"])
def get_history():
    try:
        with closing(get_db_connection()) as connection:
            history = connection.execute(
                """
                SELECT *
                FROM voice_history
                ORDER BY id DESC
                """
            ).fetchall()

        history_list = []
        for item in history:
            normalized_path = (item["audio_path"] or "").replace("\\", "/")
            history_list.append({
                "id": item["id"],
                "input_text": item["input_text"],
                "voice_name": item["voice_name"],
                "language": item["language"],
                "speech_speed": item["speech_speed"],
                "pitch": item["pitch"],
                "audio_path": normalized_path,
                "audio_url": build_audio_url(normalized_path),
                "created_at": item["created_at"],
            })

        return jsonify({
            "success": True,
            "history": history_list,
        })

    except Exception as error:
        print("History error:", error)

        return jsonify({
            "success": False,
            "message": "Unable to load history.",
        }), 500


# Delete one history record
@app.route("/api/history/<int:history_id>", methods=["DELETE"])
def delete_history(history_id):
    try:
        with closing(get_db_connection()) as connection:
            record = connection.execute(
                """
                SELECT audio_path
                FROM voice_history
                WHERE id = ?
                """,
                (history_id,),
            ).fetchone()

            if record is None:
                return jsonify({
                    "success": False,
                    "message": "History record not found.",
                }), 404

            audio_path = record["audio_path"]

            connection.execute(
                """
                DELETE FROM voice_history
                WHERE id = ?
                """,
                (history_id,),
            )
            connection.commit()

        remove_file_safely(audio_path)

        return jsonify({
            "success": True,
            "message": "History deleted successfully.",
        })

    except Exception as error:
        print("Delete error:", error)

        return jsonify({
            "success": False,
            "message": "Unable to delete history.",
        }), 500


# Run application
if __name__ == "__main__":
    debug_mode = os.environ.get("FLASK_DEBUG", "false").lower() in ("1", "true", "yes")
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="127.0.0.1", port=port, debug=debug_mode)
