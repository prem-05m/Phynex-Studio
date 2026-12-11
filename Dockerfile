# Stage 1: Build React + Vite frontend
FROM node:22-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: FastAPI + FFmpeg + Pillow + Built Frontend
FROM python:3.12-slim
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UPLOAD_DIR=/app/uploads \
    OUTPUT_DIR=/app/outputs \
    FRONTEND_DIST_DIR=/app/static \
    MAX_UPLOAD_MB=500 \
    MAX_CONCURRENT_RENDERS=2

# Install FFmpeg & FFprobe for audio inspection and MP4 rendering
RUN apt-get update && \
    apt-get install -y --no-install-recommends ffmpeg && \
    rm -rf /var/lib/apt/lists/*

# Install Python dependencies
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend source & bundled fonts
COPY backend/app ./app
COPY backend/fonts ./fonts

# Copy built frontend static bundle
COPY --from=frontend-builder /app/frontend/dist ./static

RUN mkdir -p /app/uploads /app/outputs

EXPOSE 10000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000}"]
