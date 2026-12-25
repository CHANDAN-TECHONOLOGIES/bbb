"""Vercel serverless entrypoint — re-exports the FastAPI app.
The real application lives in app/main.py; keep this file at the project
root because Vercel's Python runtime discovers ASGI apps there."""
from app.main import app
