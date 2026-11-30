import os
import psycopg2
from dotenv import load_dotenv

# Load backend's .env to get PG_URI
load_dotenv(os.path.join(os.path.dirname(__file__), '..', 'backend', '.env'))

def get_db_connection():
    pg_uri = os.environ.get("PG_URI")
    if not pg_uri:
        raise ValueError("PG_URI is not set in environment variables.")
    return psycopg2.connect(pg_uri)
