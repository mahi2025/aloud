import sqlite3
import os
from contextlib import closing

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
IS_VERCEL = bool(os.environ.get("VERCEL"))
DATABASE_DIR = "/tmp" if IS_VERCEL else os.path.join(BASE_DIR, "database")
DATABASE_PATH = os.path.join(DATABASE_DIR, "tts_history.db")


def create_database():
    os.makedirs(DATABASE_DIR, exist_ok=True)

    with closing(sqlite3.connect(DATABASE_PATH)) as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS voice_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                input_text TEXT NOT NULL,
                voice_name TEXT NOT NULL,
                language TEXT NOT NULL,
                speech_speed TEXT,
                pitch TEXT,
                audio_path TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        connection.commit()


if __name__ == "__main__":
    create_database()
    print("Database created successfully!")