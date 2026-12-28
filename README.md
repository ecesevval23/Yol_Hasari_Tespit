# Yol Hasarı Tespit ve Konum Tabanlı Haritalama Sistemi

Derin öğrenme (YOLOv8n) ve mobil kamera görüntüleri kullanarak yol yüzeyindeki hasarları (**D00 Boyuna Çatlak**, **D10 Enine Çatlak**, **D20 Timsah Sırtı Çatlak**, **D40 Çukur**) otomatik tespit eden, kullanıcı doğrulaması ile GPS konumunu eşleştiren, haritada gösteren ve PDF/JSON rapor üreten mobil uygulama ve REST API prototipi.

## Proje Yapısı

* **`backend/`** — Python + FastAPI + YOLOv8n (`yolov8n_best_final.pt` / `yolov8n_best_final.onnx`) REST API (`POST /predict`, `GET /health`, `GET /classes`, `GET /docs`).
* **`mobile/`** — React Native (Expo + TypeScript) mobil uygulaması (Android & iOS): kamera/galeri, EXIF GPS okuma, bounding box çizimi, kullanıcı doğrulaması, harita, çevrimdışı kuyruk, PDF/JSON rapor dışa aktarma, TR/EN dil desteği.
* **`render.yaml`** — Render.com bulut dağıtım yapılandırması (ONNX Runtime).

## Yerel Çalıştırma

### Backend
```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Mobil Uygulama
```bash
cd mobile
npm install
npx expo start
```
