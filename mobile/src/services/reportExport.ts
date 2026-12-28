import { Share } from 'react-native';
import * as Print from 'expo-print';
import { File } from 'expo-file-system';
import { DamageRecord } from '../types/damage';
import { formatCoordinates } from './locationHelper';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDateTR(iso: string): string {
  try {
    return new Date(iso).toLocaleString('tr-TR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case 'approved':
      return 'Onaylandı';
    case 'corrected':
      return 'Kullanıcı Tarafından Düzeltildi';
    case 'rejected':
      return 'Reddedildi';
    default:
      return 'Beklemede';
  }
}

async function toBase64Image(uri: string): Promise<string | null> {
  try {
    const file = new File(uri);
    const base64 = await file.base64();
    return `data:image/jpeg;base64,${base64}`;
  } catch {
    return null;
  }
}

/**
 * Shares one or more verified damage records directly to WhatsApp, Mail,
 * Telegram, Notes, or any other app via the OS native Share Sheet.
 */
export async function shareRecordsSummary(records: DamageRecord[]): Promise<void> {
  if (records.length === 0) return;

  const blocks = records.map((rec, idx) => {
    const active = rec.detections.filter((d) => d.status !== 'rejected');
    const damagesText =
      active.length === 0
        ? 'Hasar tespit edilmedi'
        : active
            .map(
              (d) =>
                `• ${d.finalClassCode} - ${d.finalDamageName} (%${Math.round(
                  d.confidence * 100
                )})`
            )
            .join('\n');

    const mapsLine = rec.location
      ? `Harita: https://www.google.com/maps?q=${rec.location.latitude},${rec.location.longitude}`
      : 'Harita: Konum bilgisi yok';

    return [
      records.length > 1 ? `--- Kayıt #${idx + 1} ---` : 'Yol Hasarı Bildirimi',
      `Tarih: ${formatDateTR(rec.createdAt)}`,
      `Konum: ${formatCoordinates(rec.location)}`,
      mapsLine,
      `Hasarlar:\n${damagesText}`,
      rec.notes ? `Not: ${rec.notes}` : null,
    ]
      .filter(Boolean)
      .join('\n');
  });

  await Share.share({
    title: 'Yol Hasarı Bildirimi',
    message: blocks.join('\n\n'),
  });
}

/**
 * Generates an official formatted PDF report with embedded photos and opens
 * the OS native Save-as-PDF / Print sheet.
 */
export async function exportRecordsAsPdf(records: DamageRecord[]): Promise<void> {
  const reportDate = formatDateTR(new Date().toISOString());

  const cardsHtml = await Promise.all(
    records.map(async (rec, idx) => {
      const imgData = await toBase64Image(rec.imageUri);
      const activeDetections = rec.detections.filter((d) => d.status !== 'rejected');
      const mapsLink = rec.location
        ? `https://www.google.com/maps?q=${rec.location.latitude},${rec.location.longitude}`
        : null;

      const detRows =
        activeDetections.length === 0
          ? '<tr><td colspan="4" style="text-align:center;color:#64748B;">Onaylı hasar kaydı bulunmuyor.</td></tr>'
          : activeDetections
              .map(
                (d) => `
              <tr>
                <td><strong>${escapeHtml(d.finalClassCode)}</strong></td>
                <td>${escapeHtml(d.finalDamageName)}</td>
                <td>%${(d.confidence * 100).toFixed(1)}</td>
                <td>${escapeHtml(statusLabel(d.status))}</td>
              </tr>`
              )
              .join('');

      return `
        <div class="card">
          <div class="card-header">
            <span>Kayıt #${idx + 1}</span>
            <span>${escapeHtml(formatDateTR(rec.createdAt))}</span>
          </div>
          <div class="meta">
            <div><strong>GPS Konumu:</strong> ${escapeHtml(formatCoordinates(rec.location))}
              ${mapsLink ? `(<a href="${mapsLink}">Haritada Aç</a>)` : ''}
            </div>
            <div><strong>Model:</strong> ${escapeHtml(rec.model)} v${escapeHtml(rec.modelVersion)} | <strong>Tahmin Süresi:</strong> ${rec.inferenceTimeMs.toFixed(1)} ms${rec.isMock ? ' <em>(Simülasyon Verisi)</em>' : ''}</div>
            ${rec.notes ? `<div><strong>Not:</strong> ${escapeHtml(rec.notes)}</div>` : ''}
          </div>
          ${imgData ? `<img class="photo" src="${imgData}" />` : ''}
          <table>
            <thead>
              <tr>
                <th>Kod</th>
                <th>Hasar Türü</th>
                <th>Güven Skoru</th>
                <th>Doğrulama Durumu</th>
              </tr>
            </thead>
            <tbody>${detRows}</tbody>
          </table>
        </div>
      `;
    })
  );

  const html = `
    <!DOCTYPE html>
    <html lang="tr">
      <head>
        <meta charset="utf-8" />
        <style>
          body { font-family: Arial, Helvetica, sans-serif; color: #0F172A; padding: 20px; font-size: 12px; }
          h1 { color: #1E3A8A; font-size: 18px; margin-bottom: 4px; }
          .subtitle { color: #475569; margin-bottom: 16px; font-size: 11px; }
          .card { border: 1px solid #CBD5E1; border-radius: 8px; padding: 12px; margin-bottom: 16px; page-break-inside: avoid; }
          .card-header { display: flex; justify-content: space-between; font-weight: bold; color: #1E3A8A; border-bottom: 1px solid #E2E8F0; padding-bottom: 6px; margin-bottom: 8px; }
          .meta { line-height: 1.6; margin-bottom: 8px; }
          .photo { width: 100%; max-height: 240px; object-fit: contain; background: #F1F5F9; border-radius: 6px; margin-bottom: 10px; }
          table { width: 100%; border-collapse: collapse; margin-top: 6px; }
          th, td { border: 1px solid #CBD5E1; padding: 6px; text-align: left; }
          th { background: #F1F5F9; color: #1E293B; }
          .footer { margin-top: 20px; font-size: 10px; color: #64748B; text-align: center; }
        </style>
      </head>
      <body>
        <h1>Yol Hasarı Tespit ve Bildirim Raporu</h1>
        <div class="subtitle">
          Rapor Tarihi: ${escapeHtml(reportDate)} • Toplam Kayıt: ${records.length}
        </div>
        ${cardsHtml.join('')}
        <div class="footer">
          Bu rapor kullanıcı doğrulamalı derin öğrenme sistemi (YOLOv8n) tarafından oluşturulmuştur.
        </div>
      </body>
    </html>
  `;

  await Print.printAsync({ html });
}

export async function exportRecordsAsJson(records: DamageRecord[]): Promise<void> {
  const payload = {
    project: 'Yol Hasarı Tespit Sistemi',
    exported_at: new Date().toISOString(),
    record_count: records.length,
    records: records.map((r) => ({
      id: r.id,
      created_at: r.createdAt,
      location: r.location,
      model: r.model,
      model_version: r.modelVersion,
      inference_time_ms: r.inferenceTimeMs,
      is_mock: r.isMock,
      notes: r.notes,
      detections: r.detections.filter((d) => d.status !== 'rejected'),
    })),
  };

  await Share.share({
    title: 'Yol Hasarı JSON Raporu',
    message: JSON.stringify(payload, null, 2),
  });
}
