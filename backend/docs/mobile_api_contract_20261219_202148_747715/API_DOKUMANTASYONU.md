# Yol Hasarı Tespit REST API

## 1. Genel bilgiler

- API sürümü: 1.0.0
- Model: YOLOv8n
- Model sürümü: 1.0.0
- Backend: Python ve FastAPI
- Varsayılan cihaz: CPU
- Prototip güven eşiği: 0.25
- Durum: Yerel araştırma prototipi

API dört yol hasarı sınıfını tespit eder.
Sonuçları JSON biçiminde döndürür.

## 2. Sunucu adresi

Yerel örnek: http://127.0.0.1:8000

Bu adres sunucunun çalıştığı cihazı ifade eder.
Fiziksel telefon için erişilebilir bir sunucu adresi gerekir.
Mobil API adresi yapılandırılabilir olmalıdır.
Herkese açık sunucu henüz oluşturulmamıştır.

## 3. API adresleri

| Metot | Adres | Açıklama |
|---|---|---|
| GET | / | API bilgileri |
| GET | /health | Sunucu ve model kontrolü |
| GET | /classes | Hasar sınıfları |
| POST | /predict | Görüntü analizi |
| GET | /docs | Swagger UI |
| GET | /openapi.json | OpenAPI şeması |

## 4. Görüntü gönderme

- HTTP metodu: POST
- Endpoint: /predict
- Content-Type: multipart/form-data
- Dosya alanı: file
- Yanıt biçimi: application/json

Görüntü Base64 veya JSON olarak gönderilmez.
Multipart boundary istemci tarafından oluşturulur.

## 5. Görüntü kuralları

- Formatlar: ['JPEG', 'PNG']
- MIME türleri: ['image/jpeg', 'image/png']
- Maksimum dosya: 10 MiB
- Minimum kenar: 32 piksel
- Maksimum kenar: 8192 piksel
- Maksimum piksel: 25000000
- Animasyonlu görüntüler kabul edilmez.
- EXIF yön bilgisi düzeltilir.
- MIME, uzantı ve gerçek format uyuşmalıdır.
- Görüntüler kalıcı olarak kaydedilmez.

## 6. Hasar sınıfları

| ID | Kod | Açıklama |
|---|---|---|
| 0 | D00 | Boyuna çatlak |
| 1 | D10 | Enine çatlak |
| 2 | D20 | Timsah sırtı çatlak |
| 3 | D40 | Çukur |

## 7. Başarılı tahmin yanıtı

HTTP 200 döndürülür.

Aşağıdaki örnek gerçek API testinden alınmıştır.

    {
      "success": true,
      "model": "YOLOv8n",
      "model_version": "1.0.0",
      "image_width": 600,
      "image_height": 600,
      "damage_count": 1,
      "confidence_threshold": 0.25,
      "bbox_format": "xyxy",
      "bbox_coordinate_system": "original_image_pixels",
      "inference_time_ms": 211.204,
      "detections": [
        {
          "class_id": 3,
          "class_name": "D40",
          "damage_name": "Çukur",
          "confidence": 0.27993133664131165,
          "bbox": {
            "x_min": 452.8997802734375,
            "y_min": 498.4754333496094,
            "x_max": 522.0635375976562,
            "y_max": 529.8157348632812
          }
        }
      ]
    }

## 8. JSON alanlarının açıklaması

| Alan | Açıklama |
|---|---|
| success | İşlem başarılı mı |
| model | Model adı |
| model_version | Model sürümü |
| image_width | Düzeltilmiş görüntü genişliği |
| image_height | Düzeltilmiş görüntü yüksekliği |
| damage_count | Tahmin edilen hasar sayısı |
| confidence_threshold | Model güven eşiği |
| bbox_format | xyxy koordinat biçimi |
| bbox_coordinate_system | Görüntü piksel sistemi |
| inference_time_ms | Model tahmin süresi |
| detections | Hasar tahminleri |
| class_id | Sayısal sınıf kimliği |
| class_name | RDD2022 sınıf kodu |
| damage_name | Türkçe hasar adı |
| confidence | 0 ile 1 arasında güven skoru |
| bbox | Hasar kutusu koordinatları |

Güven skoru kesin doğruluk olasılığı değildir.
0.25 güven eşiği prototip varsayılanıdır.

## 9. Hasar bulunamaması

Hasar tahmini bulunmaması API hatası değildir.
HTTP 200 ve success=true döndürülür.
damage_count=0 ve detections=[] olur.
Bu sonuç yolun kesinlikle hasarsız olduğunu göstermez.

Örnek: examples/prediction_no_damage.json

## 10. Bounding box koordinatları

Koordinat başlangıcı görüntünün sol üst köşesidir.
x_min: Sol kenar
y_min: Üst kenar
x_max: Sağ kenar
y_max: Alt kenar

Koordinatlar EXIF yönü düzeltilmiş görüntüye aittir.
Mobil uygulama aynı yönlendirilmiş görüntüyü göstermelidir.

Contain veya fit-center gösteriminde dönüşüm:

    scale = min(view_width / image_width, view_height / image_height)
    offset_x = (view_width - image_width * scale) / 2
    offset_y = (view_height - image_height * scale) / 2
    screen_x = offset_x + original_x * scale
    screen_y = offset_y + original_y * scale

Crop veya cover gösteriminde dönüşüm ayrıca hesaplanır.

## 11. Hata yönetimi

| HTTP kodu | Açıklama |
|---|---|
| 400 | Boş veya geçersiz görüntü |
| 404 | Bilinmeyen API adresi |
| 405 | Desteklenmeyen HTTP metodu |
| 413 | Dosya boyutu sınırı aşıldı |
| 415 | Desteklenmeyen görüntü formatı |
| 422 | Geçersiz istek veya görüntü boyutu |
| 500 | Sunucu iç hatası |
| 503 | Model henüz hazır değil |

Hata yanıtı örneği:

    {
      "success": false,
      "error": {
        "code": "EMPTY_FILE",
        "message": "Görüntü dosyası boş."
      }
    }

Gerçek hata örnekleri examples klasöründedir.
Ağ hatalarında JSON yanıtı gelmeyebilir.
500 ve 503 kodları için ayrı istemci yönetimi önerilir.

## 12. Mobil uygulama işlem sırası

1. Kamera veya galeriden fotoğraf al.
2. Görüntü yönünü düzelt.
3. Dosya formatını ve boyutunu kontrol et.
4. Yükleniyor göstergesini göster.
5. POST /predict isteği gönder.
6. HTTP durum kodunu kontrol et.
7. JSON yanıtını işle.
8. Hasar kutularını görüntü üzerinde göster.
9. Kullanıcıya onayla, düzelt ve reddet seçenekleri sun.
10. Onaylanan bilgileri GPS ve zaman ile kaydet.

GPS ve zaman bilgisi mevcut predict isteğine dahil değildir.

## 13. Mobil istemci önerileri

- Önerilen başlangıç zaman aşımı: 30 saniye.
- API adresi değiştirilebilir olmalıdır.
- Tekrarlanan gönderimler engellenmelidir.
- Bağlantı hatasında yeniden deneme sunulmalıdır.
- Model tahminleri kullanıcı onayından geçmelidir.

## 14. Yerel sunucuyu çalıştırma

Backend klasöründe çalıştırılacak komutlar:

    python -m pip install -r requirements.txt
    python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

PyTorch ve diğer bağımlılıklar işletim sistemine göre uyarlanabilir.

Swagger: http://127.0.0.1:8000/docs

Örnek HTTP isteği:

    curl -X POST http://127.0.0.1:8000/predict -F "file=@road.jpg;type=image/jpeg"

## 15. Otomatik testler

    python -m pytest tests/test_api.py -v

Son doğrulanmış sonuç: 33/33 başarılı.

## 16. Mevcut sınırlılıklar

- Herkese açık sunucu henüz oluşturulmadı.
- Mobil cihaz entegrasyonu tamamlanmadı.
- HTTPS ve kimlik doğrulama eklenmedi.
- Sunucu seviyesinde istek ve kaynak sınırları gereklidir.
- Kapsamlı üretim yük testi yapılmadı.
- Bilimsel model doğruluğu yazılım test başarısından farklıdır.
- Sistem kullanıcı onaylı araştırma prototipidir.
