# Mobil Geliştirici Başlangıç Rehberi

## İlk okunacak dosyalar

1. mobile_api_contract.json
2. API_DOKUMANTASYONU.md
3. examples/prediction_success.json
4. examples/prediction_no_damage.json
5. openapi.json

## Bağlantı bilgileri

- HTTP metodu: POST
- Endpoint: /predict
- Dosya alanı: file
- İstek tipi: multipart/form-data
- Yanıt tipi: application/json

Gerçek sunucu adresi entegrasyon aşamasında paylaşılacaktır.

## Mobil tarafta yapılacaklar

- Kamera ve galeri ekranı
- Fotoğraf seçme ve önizleme
- Görüntü yönünü düzeltme
- API istemcisi
- JSON veri modelleri
- Yükleniyor göstergesi
- Hata mesajları
- Hasar kutularını çizme
- Hasar sınıfı ve güven skorunu gösterme
- Kullanıcı onayı, düzeltmesi ve reddi
- GPS ve zaman bilgisi
- Yerel kayıt ve harita ekranı

## Gerçek sunucu olmadan geliştirme

Examples klasöründeki JSON yanıtları mock veri olarak kullanılabilir.
Mock veri kullanıldığı arayüzde belirtilmelidir.
Gerçek bağlantıda API adresi ve veri kaynağı değiştirilir.

## Önemli yanıt durumları

- success=true ve damage_count=0: Hasar tahmini bulunmadı.
- success=false: Sunucu hata yanıtı döndürdü.
- Yanıt alınamaması: Ağ veya zaman aşımı hatası.

## GPS ve kullanıcı onayı

Model tahminleri otomatik kesin hasar kaydı kabul edilmemelidir.
Onaylanan veya düzeltilen tespitler GPS ve zaman ile kaydedilir.

## Mevcut durum

- Backend otomatik testleri: 33/33 başarılı.
- Gerçek mobil bağlantı: Henüz tamamlanmadı.
- Herkese açık sunucu: Henüz oluşturulmadı.
