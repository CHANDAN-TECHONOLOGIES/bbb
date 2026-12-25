FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
RUN mkdir -p uploads

EXPOSE 8000

# Apply migrations, seed required reference data (admin/categories/plans), then serve.
# Set SEED_DEMO=false in production to avoid demo businesses.
CMD ["sh", "-c", "python -m alembic upgrade head && SEED_DEMO=${SEED_DEMO:-false} python -m app.seed && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
