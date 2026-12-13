import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppState } from '../../../App';
import { evaluateWeatherRadar, fetchLiveWeather } from '../../services/api';

function formatHourLabel(isoTime) {
  try {
    const d = new Date(isoTime);
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  } catch {
    return isoTime;
  }
}

export default function WeatherConciergeMFE() {
  const {
    location,
    formatPrice,
    setExploreCategory,
    setTravelerTab,
    setDisruption,
  } = useAppState();

  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [radarResult, setRadarResult] = useState(null);

  const lat = location?.lat ?? 8.558;
  const lng = location?.lng ?? 76.881;
  const cityName = location?.city || 'Trivandrum, Kerala';

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await fetchLiveWeather(lat, lng);
        if (mounted) setWeather(res);
      } catch {
        if (mounted) setWeather(null);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [lat, lng]);

  const handleSimulateStorm = async () => {
    setEvaluating(true);
    try {
      const res = await evaluateWeatherRadar({
        lat,
        lng,
        simulateStorm: true,
        reason: `Sudden Coastal Rain Surge near ${cityName}`,
      });
      setRadarResult(res);
      setDisruption({
        proposalId: 'PROP-NAPIER-VIP-01',
        title: 'Coastal High Swell & Rain Advisory: Boat Cruises Paused',
        message:
          'Automated indoor museum alternatives are ready for 1-Tap Instant Reschedule.',
      });
    } catch {
      setRadarResult({
        severity: 'SEVERE',
        weather: {
          temperature: weather?.temperature ?? 26.0,
          rain_probability: 88,
          windspeed: 46,
          condition: 'Severe Coastal Storm',
        },
        indoor_alternatives: [
          {
            id: 'napier-royal-museum-art-gallery-vip-pass',
            title: 'Napier Royal Museum & Art Gallery VIP Pass',
            harbor_or_meeting_point: 'Napier Museum Main Turnstile Gate',
            price_cents: 1000,
          },
        ],
      });
    } finally {
      setEvaluating(false);
    }
  };

  const handleFilterRainProof = () => {
    setExploreCategory('MUSEUM_INDOOR');
    setTravelerTab('EXPLORE');
  };

  const handleFilterBoats = () => {
    setExploreCategory('BOAT_CRUISE');
    setTravelerTab('EXPLORE');
  };

  const activeWeather = radarResult?.weather || weather;
  const isBoatSafe = activeWeather ? activeWeather.is_boat_safe !== false && radarResult?.severity !== 'SEVERE' : true;

  return (
    <View style={styles.screen}>
        {/* Live Weather Summary Hero */}
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={styles.aiBadge}>
            <Text style={styles.aiBadgeText}>AI WEATHER CONCIERGE</Text>
          </View>
          <Text style={styles.gpsLabel}>
        {cityName} ({Number(lat).toFixed(2)}°, {Number(lng).toFixed(2)}°)
          </Text>
        </View>

        <Text style={styles.heroTitle}>
        Live Coastal Weather &amp; Excursion Advisor
        </Text>

        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color="#38BDF8" />
            <Text style={styles.loadingLabel}>Fetching live coastal forecast...</Text>
          </View>
        ) : activeWeather ? (
          <>
            <View style={styles.liveMetricsStrip}>
              <View style={styles.liveChip}>
                <Text style={styles.liveChipText}>
        {activeWeather.temperature}°C
                </Text>
              </View>
              <View style={styles.liveChip}>
                <Text style={styles.liveChipText}>
        {activeWeather.windspeed} km/h Wind
                </Text>
              </View>
              <View style={styles.liveChip}>
                <Text style={styles.liveChipText}>
        {activeWeather.rain_probability}% Rain Chance
                </Text>
              </View>
              <View
                style={[
                  styles.liveChip,
                  isBoatSafe ? styles.chipSafe : styles.chipUnsafe,
                ]}
              >
                <Text style={styles.liveChipText}>
        {isBoatSafe ? 'Boat Cruises Safe' : 'Boat Cruises Paused'}
                </Text>
              </View>
            </View>

            <Text style={styles.heroAdvice}>
        {isBoatSafe
                ? `Current conditions in ${cityName} are ${activeWeather.condition.toLowerCase()} (${activeWeather.temperature}°C). Boat cruises and coastal walks are operating smoothly.`
                : `High rain & swell risk detected (${activeWeather.rain_probability}% rain, ${activeWeather.windspeed} km/h winds). We recommend switching to our rain-proof indoor museums and galleries.`}
            </Text>
          </>
        ) : (
          <Text style={styles.heroAdvice}>
        Unable to load live forecast right now. Rain-proof indoor museum passes remain available anytime.
          </Text>
        )}

        <View style={styles.ctaRow}>
          <TouchableOpacity
            style={styles.primaryCta}
            onPress={handleFilterRainProof}
          >
            <Text style={styles.primaryCtaText}>
        Browse Rain-Proof Indoor Excursions
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryCta}
            onPress={handleFilterBoats}
          >
            <Text style={styles.secondaryCtaText}>
        View Boat Cruises
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.stormBtn, evaluating && { opacity: 0.65 }]}
            onPress={handleSimulateStorm}
            disabled={evaluating}
          >
            <Text style={styles.stormBtnText}>
        {evaluating
                ? 'Evaluating Weather Radar...'
                : 'Simulate Storm / Rain Surge'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

        {/* Hourly Open-Meteo Forecast */}
      {weather?.hourly && weather.hourly.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Upcoming Coastal Forecast</Text>
          <View style={styles.forecastGrid}>
        {weather.hourly.map((slot) => {
              const safe = slot.rain_probability <= 75 && slot.windspeed <= 40;
              return (
                <View key={slot.time} style={styles.forecastCell}>
                  <Text style={styles.forecastTime}>
        {formatHourLabel(slot.time)}
                  </Text>
                  <Text style={styles.forecastIcon}>
        {slot.rain_probability > 50 ? 'Rain expected' : 'Mostly clear'}
                  </Text>
                  <Text style={styles.forecastTemp}>
        {slot.rain_probability}% Rain
                  </Text>
                  <Text style={styles.forecastSea}>
        Wind: {slot.windspeed} km/h
                  </Text>
                  <View
                    style={[
                      styles.suitabilityPill,
                      safe ? styles.suitGood : styles.suitIndoor,
                    ]}
                  >
                    <Text
                      style={[
                        styles.suitText,
                        safe ? styles.suitTextGood : styles.suitTextIndoor,
                      ]}
                    >
        {safe ? 'Ideal for Boats' : 'Prefer Indoor'}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* Automated Indoor Rebooking Recommendations (when radar detects severe weather) */}
      {radarResult?.severity === 'SEVERE' && (
        <View style={styles.recoveryCard}>
          <Text style={styles.recoveryEyebrow}>
        AUTOMATIC WEATHER PROTECTION
          </Text>
          <Text style={styles.recoveryTitle}>
        Recommended Rain-Proof Alternatives Nearby
          </Text>
          <Text style={styles.recoverySub}>
        Coastal boat departures are automatically protected. Switch seamlessly to any of these indoor destinations:
          </Text>

          <View style={styles.altList}>
        {(radarResult.indoor_alternatives || []).map((alt) => (
              <View key={alt.id} style={styles.altRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.altTitle}>{alt.title}</Text>
                  <Text style={styles.altSub}>
        {alt.harbor_or_meeting_point || alt.location}
                  </Text>
                </View>
                <View style={styles.altRight}>
                  <Text style={styles.altPrice}>
        {formatPrice ? formatPrice(alt.price_cents) : `$${(alt.price_cents / 100).toFixed(2)}`}
                  </Text>
                  <TouchableOpacity
                    style={styles.altBtn}
                    onPress={handleFilterRainProof}
                  >
                    <Text style={styles.altBtnText}>View Pass</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: 18,
    paddingBottom: 36,
  },
  heroCard: {
    backgroundColor: '#0f172a',
    borderRadius: 18,
    padding: 22,
    gap: 12,
  },
  heroTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  aiBadge: {
    backgroundColor: '#0369a1',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  aiBadgeText: {
    color: '#e0f2fe',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  gpsLabel: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '600',
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#ffffff',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  loadingLabel: {
    color: '#cbd5e1',
    fontSize: 13,
  },
  liveMetricsStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  liveChip: {
    backgroundColor: '#1e293b',
    borderColor: '#334155',
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipSafe: {
    backgroundColor: '#064e3b',
    borderColor: '#059669',
  },
  chipUnsafe: {
    backgroundColor: '#7f1d1d',
    borderColor: '#dc2626',
  },
  liveChipText: {
    color: '#f8fafc',
    fontSize: 12,
    fontWeight: '700',
  },
  heroAdvice: {
    fontSize: 14,
    color: '#bae6fd',
    lineHeight: 21,
    fontWeight: '500',
  },
  ctaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
  primaryCta: {
    backgroundColor: '#0284c7',
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 10,
  },
  primaryCtaText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
  },
  secondaryCta: {
    backgroundColor: '#1e293b',
    borderColor: '#334155',
    borderWidth: 1,
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 10,
  },
  secondaryCtaText: {
    color: '#e2e8f0',
    fontSize: 13,
    fontWeight: '700',
  },
  stormBtn: {
    backgroundColor: '#ea580c',
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 10,
  },
  stormBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 12,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0f172a',
  },
  forecastGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  forecastCell: {
    flex: 1,
    minWidth: 170,
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    alignItems: 'center',
    gap: 4,
  },
  forecastTime: {
    fontSize: 12,
    fontWeight: '800',
    color: '#334155',
  },
  forecastIcon: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginVertical: 2,
  },
  forecastTemp: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0f172a',
  },
  forecastSea: {
    fontSize: 11,
    color: '#64748b',
  },
  suitabilityPill: {
    marginTop: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  suitGood: {
    backgroundColor: '#dcfce7',
  },
  suitIndoor: {
    backgroundColor: '#fef3c7',
  },
  suitText: {
    fontSize: 11,
    fontWeight: '800',
  },
  suitTextGood: {
    color: '#15803d',
  },
  suitTextIndoor: {
    color: '#b45309',
  },
  recoveryCard: {
    backgroundColor: '#fff7ed',
    borderColor: '#fb923c',
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  recoveryEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: '#c2410c',
    letterSpacing: 0.7,
  },
  recoveryTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0f172a',
  },
  recoverySub: {
    fontSize: 13,
    color: '#7c2d12',
    lineHeight: 19,
  },
  altList: {
    gap: 8,
    marginTop: 4,
  },
  altRow: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#fed7aa',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  altTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
  },
  altSub: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  altRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  altPrice: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0f172a',
  },
  altBtn: {
    backgroundColor: '#0284c7',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  altBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
});
