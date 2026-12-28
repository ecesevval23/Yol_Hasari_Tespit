FROM python:3.12-slim

WORKDIR /app

COPY requirements_cloud.txt .
RUN pip install --no-cache-dir -r requirements_cloud.txt

COPY app ./app
COPY configs ./configs
COPY models/yolov8n_best_final.onnx ./models/yolov8n_best_final.onnx

# Lightweight ONNX Runtime mode (~150 MB RAM, fits Render Free 512 MB tier)
ENV USE_ONNX=1
ENV ORT_THREADS=2
ENV PORT=10000

EXPOSE 10000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000}"]
