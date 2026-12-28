import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppSettings,
  DAMAGE_CLASS_LIST,
  HealthResponse,
} from '../types/damage';
import { checkServerHealth } from '../services/api';
import { DAMAGE_TRANSLATIONS, Language, STRINGS } from '../i18n/translations';

interface Props {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
}

export const SettingsScreen: React.FC<Props> = ({ settings, onUpdateSettings }) => {
  const lang = settings.language;
  const t = STRINGS[lang].settings;
  const dmgInfo = DAMAGE_TRANSLATIONS[lang];

  const [urlInput, setUrlInput] = useState(settings.apiBaseUrl);
  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  // Hidden developer settings: tap Version 5 times (or visible if mockMode is active)
  const [tapCount, setTapCount] = useState(0);
  const [showDev, setShowDev] = useState(false);

  const handleVersionTap = () => {
    const next = tapCount + 1;
    setTapCount(next);
    if (next >= 5 && !showDev) {
      setShowDev(true);
      Alert.alert(t.devTitle, t.devUnlocked);
    }
  };

  const handleLanguageChange = async (newLang: Language) => {
    if (newLang === settings.language) return;
    await onUpdateSettings({ ...settings, language: newLang });
  };

  const handleSaveUrl = async () => {
    const cleaned = urlInput.trim().replace(/\/+$/, '');
    if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) {
      Alert.alert(t.invalidUrlTitle, t.invalidUrlMsg);
      return;
    }
    await onUpdateSettings({ ...settings, apiBaseUrl: cleaned });
    Alert.alert(STRINGS[lang].analyze.savedTitle, t.urlSavedMsg);
  };

  const handleTestHealth = async () => {
    setTesting(true);
    setHealth(null);
    setHealthError(null);
    try {
      const cleaned = urlInput.trim().replace(/\/+$/, '');
      if (cleaned !== settings.apiBaseUrl) {
        await onUpdateSettings({ ...settings, apiBaseUrl: cleaned });
      }
      const res = await checkServerHealth(cleaned, 8000);
      setHealth(res);
    } catch (err) {
      setHealthError(
        err instanceof Error ? err.message : STRINGS[lang].analyze.connectionError
      );
    } finally {
      setTesting(false);
    }
  };

  const handleContactEmail = () => {
    const subject = encodeURIComponent(
      lang === 'tr' ? 'Yol Hasarı Tespit - Geri Bildirim' : 'Road Damage App - Feedback'
    );
    Linking.openURL(`mailto:yolhasaritespit@example.com?subject=${subject}`).catch(
      () => {}
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Language Switcher */}
      <View style={styles.card}>
        <Text style={styles.title}>{t.languageTitle}</Text>
        <Text style={styles.desc}>{t.languageSub}</Text>
        <View style={styles.langRow}>
          <TouchableOpacity
            style={[styles.langBtn, lang === 'tr' && styles.langBtnActive]}
            onPress={() => handleLanguageChange('tr')}
          >
            <Text style={[styles.langText, lang === 'tr' && styles.langTextActive]}>
              Türkçe
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.langBtn, lang === 'en' && styles.langBtnActive]}
            onPress={() => handleLanguageChange('en')}
          >
            <Text style={[styles.langText, lang === 'en' && styles.langTextActive]}>
              English
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Damage Types Guide */}
      <View style={styles.card}>
        <Text style={styles.title}>{t.guideTitle}</Text>
        <Text style={styles.desc}>{t.guideSub}</Text>
        <View style={styles.guideList}>
          {DAMAGE_CLASS_LIST.map((cls) => (
            <View key={cls.code} style={styles.guideItem}>
              <View style={[styles.guideDot, { backgroundColor: cls.color }]}>
                <Text style={styles.guideCode}>{cls.code}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.guideName}>{dmgInfo[cls.code].name}</Text>
                <Text style={styles.guideDesc}>{dmgInfo[cls.code].desc}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* About */}
      <View style={styles.card}>
        <Text style={styles.title}>{t.aboutTitle}</Text>
        <Text style={styles.desc}>{t.aboutDesc}</Text>
      </View>

      {/* Contact */}
      <View style={styles.card}>
        <Text style={styles.title}>{t.contactTitle}</Text>
        <Text style={styles.desc}>{t.contactDesc}</Text>
        <TouchableOpacity style={styles.contactBtn} onPress={handleContactEmail}>
          <Ionicons name="mail-outline" size={20} color="#1D4ED8" />
          <Text style={styles.contactBtnText}>{t.contactBtn}</Text>
        </TouchableOpacity>
      </View>

      {/* Hidden Developer Settings (Unlocked via 5 taps on Version) */}
      {(showDev || settings.mockMode) && (
        <View style={styles.devCard}>
          <View style={styles.devHeader}>
            <Ionicons name="construct-outline" size={20} color="#475569" />
            <Text style={styles.title}>{t.devTitle}</Text>
          </View>
          <Text style={styles.desc}>{t.devDesc}</Text>

          <TextInput
            style={styles.input}
            value={urlInput}
            onChangeText={setUrlInput}
            placeholder="http://192.168.1.100:8000"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />

          <View style={styles.row}>
            <TouchableOpacity style={[styles.btn, { flex: 1 }]} onPress={handleSaveUrl}>
              <Text style={styles.btnText}>{t.saveUrl}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btnOutline, { flex: 1 }]}
              onPress={handleTestHealth}
              disabled={testing}
            >
              {testing ? (
                <ActivityIndicator color="#1D4ED8" size="small" />
              ) : (
                <>
                  <Ionicons name="pulse" size={18} color="#1D4ED8" />
                  <Text style={styles.btnOutlineText}>{t.testUrl}</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          {health && (
            <View style={styles.okBox}>
              <Ionicons name="checkmark-circle" size={20} color="#16A34A" />
              <Text style={styles.okText}>
                {t.serverReady} ({health.model} v{health.model_version})
              </Text>
            </View>
          )}

          {healthError && (
            <View style={styles.errBox}>
              <Ionicons name="alert-circle" size={20} color="#DC2626" />
              <Text style={styles.errText}>{healthError}</Text>
            </View>
          )}

          <View style={styles.switchRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.switchTitle}>{t.demoMode}</Text>
              <Text style={styles.desc}>{t.demoModeDesc}</Text>
            </View>
            <Switch
              value={settings.mockMode}
              onValueChange={(val) => onUpdateSettings({ ...settings, mockMode: val })}
              trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
              thumbColor={settings.mockMode ? '#1D4ED8' : '#F8FAFC'}
            />
          </View>
        </View>
      )}

      {/* Version Footer (Tap 5 times to unlock Developer Settings) */}
      <TouchableOpacity
        style={styles.versionFooter}
        activeOpacity={0.6}
        onPress={handleVersionTap}
      >
        <Text style={styles.versionText}>{t.versionLabel}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, gap: 16, paddingBottom: 36 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    gap: 10,
    shadowColor: '#0F172A',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  devCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  devHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  desc: { fontSize: 14, color: '#64748B', lineHeight: 21 },

  langRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  langBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  langBtnActive: { backgroundColor: '#1D4ED8' },
  langText: { fontSize: 15, fontWeight: '700', color: '#475569' },
  langTextActive: { color: '#FFFFFF' },

  guideList: { gap: 12, marginTop: 4 },
  guideItem: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  guideDot: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideCode: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  guideName: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  guideDesc: { fontSize: 13, color: '#64748B', marginTop: 2 },

  contactBtn: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    marginTop: 4,
  },
  contactBtnText: { fontSize: 15, fontWeight: '700', color: '#1D4ED8' },

  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 15,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  row: { flexDirection: 'row', gap: 10 },
  btn: {
    height: 46,
    backgroundColor: '#1D4ED8',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  btnOutline: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
  },
  btnOutlineText: { color: '#1D4ED8', fontWeight: '700', fontSize: 15 },
  okBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDF4',
    padding: 12,
    borderRadius: 12,
  },
  okText: { flex: 1, fontSize: 14, color: '#166534', fontWeight: '600' },
  errBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    padding: 12,
    borderRadius: 12,
  },
  errText: { flex: 1, fontSize: 14, color: '#991B1B', fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  switchTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },

  versionFooter: { alignItems: 'center', paddingVertical: 12 },
  versionText: { fontSize: 13, color: '#94A3B8', fontWeight: '600' },
});
