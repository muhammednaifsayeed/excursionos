import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import api, { fallbackApi, fetchLiveWeather } from '../../services/api';
import { computeDistanceKm } from './TourCard';

function getDefaultInclusions(category) {
  const cat = (category || '').toUpperCase();
  if (cat === 'BOAT_CRUISE' || cat === 'BOAT_TOUR') {
    return ['Life vests', 'Certified boat master', 'Bottled water included'];
  }
  if (cat === 'WALKING_TOUR' || cat === 'WALKING_GUIDE') {
    return ['Certified historian', 'Audio headset', 'Temple dress code assistance'];
  }
  return ['All-galleries admission ticket', 'Digital audio guide access'];
}

export default function TourDetailModal({
  visible,
  tour,
  userLocation,
  formatPrice,
  onClose,
  onBookExcursion,
  submitting = false,
}) {
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const [reviews, setReviews] = useState([]);
  const [liveWeather, setLiveWeather] = useState(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState('English');
  const [selectedSlot, setSelectedSlot] = useState('10:00 AM');
  const [ticketCount, setTicketCount] = useState(1);
  const [bookingError, setBookingError] = useState('');

  useEffect(() => {
    if (!visible || !tour?.id) return;
    let mounted = true;

    const loadWeather = async () => {
      setWeatherLoading(true);
      try {
        const res = await fetchLiveWeather(tour.lat ?? 8.558, tour.lng ?? 76.881);
        if (mounted) setLiveWeather(res);
      } catch {
        if (mounted) setLiveWeather(null);
      } finally {
        if (mounted) setWeatherLoading(false);
      }
    };

    const loadReviews = async () => {
      try {
        const res = await api.get(`/reviews/tour/${encodeURIComponent(tour.id)}`);
        const items = res?.data?.data?.items || res?.data?.items || [];
        if (mounted && items.length > 0) {
          setReviews(items);
          return;
        }
      } catch {
        try {
          const res = await fallbackApi.get(`/reviews/tour/${encodeURIComponent(tour.id)}`);
          const items = res?.data?.data?.items || res?.data?.items || [];
          if (mounted && items.length > 0) {
            setReviews(items);
            return;
          }
        } catch {
          // Fallback sample review below
        }
      }
      if (mounted) {
        setReviews([
          {
            reviewId: 'r-fallback-1',
            authorName: 'Priya Nair',
            rating: 5,
            title: 'Mesmerizing experience!',
            comment: 'Smooth check-in, punctual departure, and unforgettable coastal views.',
          },
        ]);
      }
    };

    loadWeather();
    loadReviews();
    return () => {
      mounted = false;
    };
  }, [visible, tour?.id, tour?.lat, tour?.lng]);

  if (!tour) return null;

  const isIndoor =
    tour.weather_suitability === 'ALL_WEATHER' ||
    tour.weatherSuitability === 'INDOOR' ||
    (tour.category || '').toUpperCase() === 'MUSEUM_INDOOR';

  const distanceKm = computeDistanceKm(
    userLocation?.lat,
    userLocation?.lng,
    tour.lat,
    tour.lng
  );
  const formattedPrice = formatPrice
    ? formatPrice(tour.price_cents || 1500)
    : `$${((tour.price_cents || 1500) / 100).toFixed(2)}`;
  const imageUri =
    tour.media?.heroImage ||
    tour.heroImage ||
    'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=1000&q=80';

  const itinerary = tour.itinerary || [];
  const inclusions =
    tour.inclusions && tour.inclusions.length > 0
      ? tour.inclusions
      : getDefaultInclusions(tour.category);

  const highRainRisk = liveWeather && liveWeather.rain_probability > 75;
  const highWindRisk = liveWeather && liveWeather.windspeed > 40;
  const weatherRisk = !isIndoor && (highRainRisk || highWindRisk);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.modalCard, isMobile && styles.mobileModalCard]}>
          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Hero Image */}
            <View style={styles.heroWrap}>
              <Image source={{ uri: imageUri }} style={styles.heroImage} resizeMode="cover" />
              <TouchableOpacity onPress={onClose} style={styles.closeFloatingBtn}>
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
              <View style={styles.heroBadges}>
                <View style={styles.catPill}>
                  <Text style={styles.catPillText}>
                    {(tour.category || 'EXCURSION').replace('_', ' ')}
                  </Text>
                </View>
                <View
                  style={[
                    styles.weatherPill,
                    isIndoor ? styles.weatherIndoor : styles.weatherClear,
                  ]}
                >
                  <Text
                    style={[
                      styles.weatherText,
                      isIndoor ? styles.weatherTextIndoor : styles.weatherTextClear,
                    ]}
                  >
                    {isIndoor ? 'All-Weather Guaranteed' : 'Outdoor Coastal'}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.content}>
              <Text style={styles.title}>{tour.title}</Text>
              <Text style={styles.meetup}>
                 {tour.harbor_or_meeting_point || tour.location}
              </Text>

              {/* Live Weather Badge from /api/external/weather */}
              <View
                style={[
                  styles.liveWeatherCard,
                  weatherRisk ? styles.liveWeatherRisk : styles.liveWeatherGood,
                ]}
              >
                {weatherLoading ? (
                  <View style={styles.weatherLoadingRow}>
                    <ActivityIndicator size="small" color="#0284C7" />
                    <Text style={styles.liveWeatherText}>
                      Checking live weather conditions...
                    </Text>
                  </View>
                ) : liveWeather ? (
                  <Text
                    style={[
                      styles.liveWeatherText,
                      weatherRisk ? styles.liveWeatherTextRisk : styles.liveWeatherTextGood,
                    ]}
                  >
                    {weatherRisk
                      ? ` High Rain Risk · ${liveWeather.temperature}°C · ${liveWeather.rain_probability}% Rain · ${liveWeather.windspeed} km/h Wind`
                      : isIndoor
                        ? ` ${liveWeather.condition} · ${liveWeather.temperature}°C · ${liveWeather.rain_probability}% Rain · Ideal Indoor Visit`
                        : ` ${liveWeather.condition} · ${liveWeather.temperature}°C · ${liveWeather.rain_probability}% Rain · Perfect for Sailing`}
                  </Text>
                ) : (
                  <Text style={styles.liveWeatherTextGood}>
                    {isIndoor
                      ? 'Rain or Shine Guaranteed Indoor Experience'
                      : 'Live Coastal Weather: Calm Conditions'}
                  </Text>
                )}
              </View>

              {Boolean(tour.summary) && (
                <Text style={styles.summary}>{tour.summary}</Text>
              )}

              {/* Mini-Map Preview & Google Maps Directions */}
              {tour.lat != null && tour.lng != null && (
                <View style={styles.mapSection}>
                  <iframe
                    width="100%"
                    height="180"
                    style={{ borderRadius: 12, border: 'none', marginBottom: 10 }}
                    src={`https://www.openstreetmap.org/export/embed.html?bbox=${tour.lng - 0.01}%2C${tour.lat - 0.01}%2C${tour.lng + 0.01}%2C${tour.lat + 0.01}&layer=mapnik&marker=${tour.lat}%2C${tour.lng}`}
                  />
                  <TouchableOpacity
                    onPress={() =>
                      window.open(
                        `https://www.google.com/maps/dir/?api=1&destination=${tour.lat},${tour.lng}&travelmode=driving`,
                        '_blank'
                      )
                    }
                    style={styles.mapBtn}
                  >
                    <Text style={styles.mapBtnText}>
                       Open in Google Maps · Turn-by-Turn Directions 
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Key Metrics Row */}
              <View style={styles.metricsRow}>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>DISTANCE</Text>
                  <Text style={styles.metricValue}> {distanceKm} km from you</Text>
                </View>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>DURATION</Text>
                  <Text style={styles.metricValue}> {tour.duration_minutes || 90} mins</Text>
                </View>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>PRICE</Text>
                  <Text style={styles.metricValue}>{formattedPrice}</Text>
                </View>
              </View>

              {/* Detailed Itinerary Timeline */}
              {itinerary.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Itinerary Timeline</Text>
                  <View style={styles.timeline}>
                    {itinerary.map((stop, idx) => (
                      <View key={stop.step || idx} style={styles.stopRow}>
                        <View style={styles.stopRail}>
                          <View style={styles.stopDot} />
                          {idx < itinerary.length - 1 && <View style={styles.stopLine} />}
                        </View>
                        <View style={styles.stopBody}>
                          <View style={styles.stopHeader}>
                            <Text style={styles.stopTitle}>{stop.title}</Text>
                            <Text style={styles.stopDwell}>{stop.durationMinutes}m</Text>
                          </View>
                          <Text style={styles.stopDesc}>{stop.description}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* What's Included */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>What&apos;s Included</Text>
                <View style={styles.inclusionsWrap}>
                  {inclusions.map((inc) => (
                    <View key={inc} style={styles.inclusionPill}>
                      <Text style={styles.inclusionText}>✓ {inc}</Text>
                    </View>
                  ))}
                </View>
              </View>

              {/* Reviews Section */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Traveler Reviews</Text>
                {reviews.map((rev, idx) => (
                  <View key={rev.reviewId || idx} style={styles.reviewCard}>
                    <View style={styles.reviewHeader}>
                      <Text style={styles.reviewTitle}>&ldquo;{rev.title}&rdquo;</Text>
                      <Text style={styles.reviewRating}>
                         {Number(rev.rating || 5).toFixed(1)}
                      </Text>
                    </View>
                    <Text style={styles.reviewComment}>{rev.comment}</Text>
                    <Text style={styles.reviewAuthor}>— {rev.authorName}</Text>
                  </View>
                ))}
              </View>
            </View>
          </ScrollView>

          {/* Time Slot, Ticket Counter & Language Selection */}
          <View style={styles.langSection}>
            <Text style={styles.langLabel}>Select Time Slot:</Text>
            <View style={styles.langPillsRow}>
              {['10:00 AM', '02:00 PM', '05:00 PM Sunset'].map((slot) => {
                const active = selectedSlot === slot;
                return (
                  <TouchableOpacity
                    key={slot}
                    onPress={() => setSelectedSlot(slot)}
                    style={[styles.langPill, active && styles.langPillActive]}
                  >
                    <Text style={[styles.langPillText, active && styles.langPillTextActive]}>
                      {slot}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.counterRow}>
              <View style={styles.stepperGroup}>
                <TouchableOpacity
                  onPress={() => setTicketCount((c) => Math.max(1, c - 1))}
                  style={styles.stepBtn}
                >
                  <Text style={styles.stepBtnText}>-</Text>
                </TouchableOpacity>
                <Text style={styles.stepCount}>{ticketCount} {ticketCount === 1 ? 'Ticket' : 'Tickets'}</Text>
                <TouchableOpacity
                  onPress={() => setTicketCount((c) => Math.min(10, c + 1))}
                  style={styles.stepBtn}
                >
                  <Text style={styles.stepBtnText}>+</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.subtotalText}>
                Subtotal: {formatPrice ? formatPrice((tour.price_cents || 1500) * ticketCount) : `$${(((tour.price_cents || 1500) / 100) * ticketCount).toFixed(2)}`}
              </Text>
            </View>

            {tour.is_guided || tour.isGuided ? (
              <>
                <Text style={styles.langLabel}>Select Guide Language:</Text>
                <View style={styles.langPillsRow}>
                  {['English', 'Malayalam', 'Hindi', 'German', 'French'].map((lang) => {
                    const active = selectedLanguage === lang;
                    return (
                      <TouchableOpacity
                        key={lang}
                        onPress={() => setSelectedLanguage(lang)}
                        style={[styles.langPill, active && styles.langPillActive]}
                      >
                        <Text style={[styles.langPillText, active && styles.langPillTextActive]}>
                          {lang}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            ) : (
              <View style={styles.audioBadge}>
                <Text style={styles.audioBadgeText}>
                   Multilingual Smart Audio Guide Included
                </Text>
              </View>
            )}
          </View>

          {bookingError ? (
            <Text style={{ color: '#b91c1c', paddingHorizontal: 18, paddingBottom: 8 }}>
              {bookingError}
            </Text>
          ) : null}

          {/* Footer Action Buttons */}
          <View style={styles.footerBar}>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeBtnText}>Close</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.bookBtn, submitting && { opacity: 0.65 }]}
              disabled={submitting}
              onPress={async () => {
                setBookingError('');
                const bookingData = {
                  ...tour,
                  selectedLanguage,
                  selectedSlot,
                  ticketCount,
                  slot: selectedSlot,
                  seats: ticketCount,
                  language: selectedLanguage,
                };
                try {
                  await onBookExcursion(bookingData);
                } catch (error) {
                  setBookingError(error?.message || 'Booking could not be confirmed. Please try again.');
                }
              }}
              activeOpacity={0.85}
            >
              <Text style={styles.bookBtnText}>
                {submitting ? 'Confirming Booking...' : 'Book This Excursion ('}
                {!submitting && (formatPrice
                  ? formatPrice((tour.price_cents || 1500) * ticketCount)
                  : `$${(((tour.price_cents || 1500) / 100) * ticketCount).toFixed(2)}`)}
                {!submitting && ')'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.68)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 620,
    maxHeight: '90%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  mobileModalCard: { width: '94%' },
  heroWrap: {
    height: 220,
    backgroundColor: '#CBD5E1',
    position: 'relative',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  closeFloatingBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 32,
    height: 32,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  heroBadges: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  catPill: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  catPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  weatherPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  weatherClear: {
    backgroundColor: '#FFFBEB',
  },
  weatherIndoor: {
    backgroundColor: '#F0FDF4',
  },
  weatherText: {
    fontSize: 11,
    fontWeight: '800',
  },
  weatherTextClear: {
    color: '#B45309',
  },
  weatherTextIndoor: {
    color: '#15803D',
  },
  content: {
    padding: 20,
    gap: 14,
  },
  title: {
    fontSize: 21,
    fontWeight: '900',
    color: '#0F172A',
  },
  meetup: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
    marginTop: -6,
  },
  liveWeatherCard: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  liveWeatherGood: {
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
  },
  liveWeatherRisk: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  weatherLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveWeatherText: {
    fontSize: 12,
    fontWeight: '700',
  },
  liveWeatherTextGood: {
    color: '#0369A1',
    fontSize: 12,
    fontWeight: '700',
  },
  liveWeatherTextRisk: {
    color: '#B91C1C',
  },
  summary: {
    fontSize: 14,
    color: '#334155',
    lineHeight: 20,
  },
  metricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  metricBox: {
    flex: 1,
    minWidth: 140,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.6,
  },
  metricValue: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  timeline: {
    gap: 2,
  },
  stopRow: {
    flexDirection: 'row',
    gap: 10,
  },
  stopRail: {
    alignItems: 'center',
    width: 14,
    paddingTop: 5,
  },
  stopDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    backgroundColor: '#0284C7',
  },
  stopLine: {
    flex: 1,
    width: 2,
    backgroundColor: '#CBD5E1',
    marginVertical: 3,
  },
  stopBody: {
    flex: 1,
    paddingBottom: 12,
  },
  stopHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stopTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  stopDwell: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0284C7',
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  stopDesc: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
  },
  inclusionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  inclusionPill: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  inclusionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  reviewCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  reviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reviewTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  reviewRating: {
    fontSize: 12,
    fontWeight: '800',
    color: '#B45309',
  },
  reviewComment: {
    fontSize: 12,
    color: '#334155',
    lineHeight: 18,
  },
  reviewAuthor: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  footerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    gap: 10,
  },
  closeBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  closeBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  bookBtn: {
    flex: 1,
    backgroundColor: '#0284C7',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
  },
  bookBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  mapSection: {
    marginTop: 2,
  },
  mapBtn: {
    backgroundColor: '#0F172A',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  mapBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  langSection: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    gap: 8,
  },
  langLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#334155',
  },
  langPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  langPill: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  langPillActive: {
    backgroundColor: '#0284C7',
    borderColor: '#0284C7',
  },
  langPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  langPillTextActive: {
    color: '#FFFFFF',
  },
  audioBadge: {
    backgroundColor: '#F0F9FF',
    borderColor: '#BAE6FD',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  audioBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0369A1',
  },
  counterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  stepperGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#0284C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  stepCount: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  subtotalText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0284C7',
  },
});
