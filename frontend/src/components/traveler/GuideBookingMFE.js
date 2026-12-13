import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useAppState } from '../../../App';
import { createGuideHire, fetchGuides, fetchGuideProfile } from '../../services/api';

const LANG_FILTERS = ['All', 'English', 'Malayalam', 'Hindi', 'German', 'French'];
const SPECIALTY_FILTERS = ['All', 'Heritage', 'Food', 'Boat', 'Photography'];

export default function GuideBookingMFE() {
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const isTablet = width >= 768 && width < 1024;
  const { formatPrice, currentUser } = useAppState();
  const [guides, setGuides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [langFilter, setLangFilter] = useState('All');
  const [specFilter, setSpecFilter] = useState('All');
  const [selectedGuide, setSelectedGuide] = useState(null);
  const [hours, setHours] = useState(4);
  const [submitting, setSubmitting] = useState(false);
  const [hireMessage, setHireMessage] = useState('');
  const [hireError, setHireError] = useState('');

  useEffect(() => {
    let mounted = true;
    const loadGuides = async () => {
      setLoading(true);
      try {
        const res = await fetchGuides();
        const payload = res?.data || res;
        const items = payload?.data?.items || payload?.items || [];
        const activeItems = Array.isArray(items) ? items.filter((guide) => guide.is_active !== false && guide.is_approved !== false) : [];
        if (mounted) {
          setGuides(activeItems);
          try { window.localStorage.setItem('excursionos_guides_cache', JSON.stringify(activeItems)); } catch {}
        }
      } catch {
        let cached = [];
        try {
          const parsed = JSON.parse(window.localStorage.getItem('excursionos_guides_cache') || '[]');
          if (Array.isArray(parsed)) cached = parsed.filter((guide) => guide.is_active !== false && guide.is_approved !== false);
        } catch {}
        if (mounted) setGuides(cached);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    loadGuides();
    return () => {
      mounted = false;
    };
  }, []);

  const filteredGuides = useMemo(() => {
    return guides.filter((g) => {
      const langs = Array.isArray(g.languages) ? g.languages : String(g.languages || '').split(',').map((value) => value.trim());
      const langOk = langFilter === 'All' || langs.includes(langFilter);
      const specOk =
        specFilter === 'All' ||
        `${g.specialty || ''} ${(Array.isArray(g.specialties) ? g.specialties : [g.specialties || '']).join(' ')}`.toLowerCase().includes(specFilter.toLowerCase());
      return langOk && specOk;
    });
  }, [guides, langFilter, specFilter]);

  const openGuideProfile = async (guide) => {
    setHireMessage('');
    setHireError('');
    setSelectedGuide(guide);
    try {
      const response = await fetchGuideProfile(guide.id);
      const profile = response?.data?.data || response?.data || response;
      if (profile?.id) setSelectedGuide({ ...guide, ...profile, name: profile.name || profile.full_name || guide.name });
    } catch {
      // Use the cached directory profile when details are temporarily unavailable.
    }
  };

  const handleConfirmHire = async () => {
    if (!selectedGuide) return;
    setSubmitting(true);
    setHireError('');
    try {
      const payload = {
        traveler_name: currentUser?.userName || currentUser?.name || 'Traveler',
        traveler_email: currentUser?.userEmail || currentUser?.email || 'traveler@excursionos.io',
        duration_hours: hours,
      };
      try {
        const response = await createGuideHire(selectedGuide.id, payload);
        const result = response?.data?.data || response?.data || response;
        setHireMessage(`Guide hire confirmed. Reference: ${result?.booking_reference || 'pending'}`);
      } catch (error) {
        if (error?.response) throw error;
        const localRequest = { ...payload, guide_id: selectedGuide.id, guide_name: selectedGuide.name, duration_hours: hours, status: 'pending-sync', booking_reference: `LOCAL-GH-${Date.now()}` };
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            const saved = JSON.parse(window.localStorage.getItem('excursionos_guide_hires') || '[]');
            window.localStorage.setItem('excursionos_guide_hires', JSON.stringify([localRequest, ...(Array.isArray(saved) ? saved : [])]));
          }
        } catch {}
        setHireMessage('Hire request saved on this device. Server synchronization is currently unavailable.');
      }
    } catch (error) {
      setHireError(error?.response?.data?.error?.message || error?.message || 'Guide hire could not be submitted.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.screen}>
      {!loading && guides.length > 0 && (
      <View style={styles.filterCard}>
        <View style={styles.filterRow}>
          <Text style={styles.filterLabel}>Language:</Text>
          {LANG_FILTERS.map((l) => (
            <TouchableOpacity
              key={l}
              onPress={() => setLangFilter(l)}
              style={[styles.chip, langFilter === l && styles.chipActive]}
            >
              <Text style={[styles.chipText, langFilter === l && styles.chipTextActive]}>
                {l}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.filterRow}>
          <Text style={styles.filterLabel}>Specialty:</Text>
          {SPECIALTY_FILTERS.map((s) => (
            <TouchableOpacity
              key={s}
              onPress={() => setSpecFilter(s)}
              style={[styles.chip, specFilter === s && styles.chipActive]}
            >
              <Text style={[styles.chipText, specFilter === s && styles.chipTextActive]}>
                {s}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      )}

      {/* Guide Cards Grid or Empty State */}
      {loading ? (
        <View style={styles.emptyCard}>
          <ActivityIndicator size="large" color="#0284C7" />
        </View>
      ) : guides.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyIcon}></Text>
          <Text style={styles.emptyTitle}>
            No Certified Guides Available in this Area Today
          </Text>
          <Text style={styles.emptySubtitle}>
            We haven't matched any certified local guides in this location yet. Browse our self-guided sights or check back for upcoming departures.
          </Text>
        </View>
      ) : (
      <View style={styles.grid}>
        {filteredGuides.map((g) => {
          const initials = (g.name || 'G')
            .split(' ')
            .slice(0, 2)
            .map((p) => p[0])
            .join('');
          const hourlyUsd = Number(g.hourly_rate);
          const hasRate = Number.isFinite(hourlyUsd) && hourlyUsd > 0;
          const rating = Number(g.rating);
          const languages = Array.isArray(g.languages) ? g.languages : String(g.languages || '').split(',').map((value) => value.trim()).filter(Boolean);
          const rateLabel = formatPrice
            ? (hasRate ? `${formatPrice(hourlyUsd * 100)}/hr` : 'Rate not listed')
            : (hasRate ? `$${hourlyUsd}/hr` : 'Rate not listed');

          return (
            <View key={g.id} style={[styles.card, isMobile ? styles.mobileCard : isTablet ? styles.tabletCard : styles.desktopCard]}>
              <View style={styles.cardTop}>
                {g.avatar_url ? <Image source={{ uri: g.avatar_url }} style={styles.avatar} /> : <View style={styles.avatar}><Text style={styles.avatarText}>{initials}</Text></View>}
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>
                    {g.name} | {Number.isFinite(rating) && rating > 0 ? `${rating.toFixed(1)} / 5.0` : 'New Guide'}
                  </Text>
                  <Text style={styles.verifiedBadge}>Verified License: {g.license_no || 'Certified'}</Text>
                </View>
                <Text style={styles.rateText}>{rateLabel}</Text>
              </View>

              <Text style={styles.specialty}>{(Array.isArray(g.specialties) && g.specialties.length ? g.specialties : [g.specialty]).filter(Boolean).join(', ')}</Text>

              <View style={styles.langRow}>
                {languages.map((lang) => (
                  <Text key={lang} style={styles.langPill}>
                     {lang}
                  </Text>
                ))}
              </View>

              <TouchableOpacity
                style={[styles.hireBtn, !hasRate && styles.disabledBtn]}
                disabled={!hasRate}
                onPress={() => {
                  setHours(4);
                  openGuideProfile({ ...g, hourlyUsd });
                }}
              >
                <Text style={styles.hireBtnText}>View Profile and Book</Text>
              </TouchableOpacity>
            </View>
          );
        })}
      </View>
      )}

      {/* Hours Selection Modal */}
      <Modal
        visible={Boolean(selectedGuide)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedGuide(null)}
      >
        <View style={styles.backdrop}>
          <View style={[styles.modalCard, isMobile && styles.mobileModalCard]}>
            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalScrollBody}>
            <Text style={styles.modalTitle}>
              Guide Profile and Booking
            </Text>
            <Text style={styles.modalSub}>{selectedGuide?.name} | Verified government license: {selectedGuide?.license_no || 'Not listed'}</Text>
            <Text style={styles.modalSub}>{selectedGuide?.bio || selectedGuide?.specialty || 'Professional certified local guide.'}</Text>
            <Text style={styles.modalSub}>Years of experience: {selectedGuide?.experience_years ?? selectedGuide?.years_experience ?? 'Not listed'}</Text>
            <Text style={styles.modalSub}>Tour specialties: {(Array.isArray(selectedGuide?.specialties) ? selectedGuide.specialties : [selectedGuide?.specialty]).filter(Boolean).join(', ') || 'Not listed'}</Text>
            <Text style={styles.modalSub}>Completed tours: {selectedGuide?.total_tours_completed ?? 0} | Rating: {Number(selectedGuide?.rating || 0).toFixed(1)} / 5.0</Text>
            <Text style={styles.hoursLabel}>Select Duration (Hours):</Text>
            <View style={styles.hoursRow}>
              {[2, 4, 8].map((h) => (
                <TouchableOpacity
                  key={h}
                  onPress={() => setHours(h)}
                  style={[styles.hourPill, hours === h && styles.hourPillActive]}
                >
                  <Text
                    style={[
                      styles.hourText,
                      hours === h && styles.hourTextActive,
                    ]}
                  >
                    {h} Hours
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.totalText}>
              Total:{' '}
              {selectedGuide
                ? formatPrice
                  ? formatPrice(Number(selectedGuide.hourly_rate || selectedGuide.hourlyUsd || 0) * hours * 100)
                  : `${Number(selectedGuide.hourly_rate || selectedGuide.hourlyUsd || 0) * hours}`
                : ''}
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setSelectedGuide(null)}
              >
                <Text style={styles.cancelText}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmBtn}
                onPress={handleConfirmHire}
                disabled={submitting}
              >
                <Text style={styles.confirmText}>
                  {submitting ? 'Submitting Hire...' : 'Book Guide For Excursion'}
                </Text>
              </TouchableOpacity>
            </View>
            {hireMessage ? <Text style={styles.hireMessage}>{hireMessage}</Text> : null}
            {hireError ? <Text style={styles.hireError}>{hireError}</Text> : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 16, paddingBottom: 32 },
  filterCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  filterLabel: { fontSize: 12, fontWeight: '800', color: '#475569', marginRight: 4 },
  chip: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    minHeight: 44,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: '#0284C7', borderColor: '#0284C7' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  chipTextActive: { color: '#FFFFFF' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  card: {
    flex: 1,
    minWidth: 290,
    maxWidth: 372,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  mobileCard: { flexBasis: '100%', minWidth: 0, maxWidth: '100%' },
  tabletCard: { flexBasis: '48%', minWidth: 0, maxWidth: '48%' },
  desktopCard: { flexBasis: '31%', minWidth: 0, maxWidth: '31%' },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 999,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  name: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  verifiedBadge: { fontSize: 11, fontWeight: '700', color: '#0284C7', marginTop: 2 },
  rateText: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  specialty: { fontSize: 13, fontWeight: '600', color: '#334155' },
  langRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  langPill: {
    fontSize: 11,
    fontWeight: '600',
    color: '#334155',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  hireBtn: {
    backgroundColor: '#0284C7',
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 9999,
    alignItems: 'center',
  },
  hireBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '90%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    gap: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 18px 48px rgba(15, 23, 42, 0.18)' }
      : { shadowColor: '#0F172A', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.12, shadowRadius: 18, elevation: 6 }),
  },
  mobileModalCard: { width: '94%', padding: 16 },
  modalScroll: { flexShrink: 1 },
  modalScrollBody: { gap: 12 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  modalSub: { fontSize: 13, color: '#475569' },
  hoursLabel: { fontSize: 12, fontWeight: '800', color: '#334155' },
  hoursRow: { flexDirection: 'row', gap: 8 },
  hourPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
  },
  hourPillActive: { backgroundColor: '#0284C7', borderColor: '#0284C7' },
  hourText: { fontSize: 13, fontWeight: '700', color: '#334155' },
  hourTextActive: { color: '#FFFFFF' },
  totalText: { fontSize: 16, fontWeight: '900', color: '#0284C7' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  cancelBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
  },
  cancelText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  confirmBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#0284C7',
  },
  confirmText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  hireMessage: { color: '#15803d', fontSize: 13, fontWeight: '700' },
  hireError: { color: '#b91c1c', fontSize: 13, fontWeight: '700' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 40,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  emptyContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 40,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 12px 28px rgba(15, 23, 42, 0.08)' }
      : { shadowColor: '#0F172A', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.08, shadowRadius: 18, elevation: 4 }),
  },
  emptyIcon: { fontSize: 44, marginBottom: 4 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  emptySubtitle: { fontSize: 14, color: '#64748B', textAlign: 'center', maxWidth: 480, lineHeight: 21 },
  disabledBtn: { opacity: 0.5 },
});
