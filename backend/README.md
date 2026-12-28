---
title: Yol Hasari Tespit API
emoji: 🛣️
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
---

# Yol Hasarı Tespit REST API (YOLOv8n + FastAPI)

TÜBİTAK 2209-A kapsamında geliştirilen mobil yol hasarı tespit sisteminin sunucu bileşeni.

## Uç Noktalar
- `GET /health` — Sunucu ve model durumu
- `GET /classes` — Desteklenen 4 yol hasarı sınıfı (`D00`, `D10`, `D20`, `D40`)
- `POST /predict` — Görüntü analizi (`multipart/form-data`, `file` alanı)
- `GET /docs` — Swagger API dokümantasyonu

## Yerel Çalıştırma
```bash
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```
