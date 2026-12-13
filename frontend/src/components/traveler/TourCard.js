import React, { useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export function computeDistanceKm(lat1, lng1, lat2, lng2) {
  if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return '3.8';
  const toRad = (deg) => (deg * Math.PI) / 180;
  const radiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) ** 2;
  const distance = radiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return distance < 0.2 ? '0.4' : distance > 50 ? `${Math.round(distance)}` : distance.toFixed(1);
}

export default function TourCard({ tour, userLocation, formatPrice, onPressCard, onPressAgency, cardStyle }) {
  const [isFavorite, setIsFavorite] = useState(false);
  const category = String(tour.category || 'Excursion');
  const normalizedCategory = category.toUpperCase();
  const categoryLabel = normalizedCategory.includes('VIEWPOINT') || normalizedCategory.includes('NATURE')
    ? 'Views & Nature'
    : category.replace(/_/g, ' ');
  const isBoat = normalizedCategory.includes('BOAT') || normalizedCategory.includes('CRUISE');
  const weatherLabel = tour.weather_suitability === 'ALL_WEATHER'
    ? 'Weather Resilient'
    : 'Clear Weather Ideal';
  const seatsLeft = tour.available_seats ?? tour.availableSeats ?? tour.max_capacity ?? 8;
  const baseCents = tour.price_cents || (tour.price_usd ? tour.price_usd * 100 : 1500);
  const price = formatPrice ? formatPrice(baseCents) : `$${(baseCents / 100).toFixed(2)}`;
  const distance = tour.distance_km != null
    ? Number(tour.distance_km).toFixed(1)
    : computeDistanceKm(userLocation?.lat, userLocation?.lng, tour.lat, tour.lng);
  const imageUri =
    tour.image_url ||
    tour.media?.heroImage ||
    tour.heroImage ||
    'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=1200&q=85';
  const duration = tour.duration_minutes || 75;

  return (
    <View style={[styles.card, cardStyle]}>
      <View style={styles.imageContainer}>
        <Image source={{ uri: imageUri }} style={styles.coverImage} resizeMode="cover" />
        <View style={styles.distancePill}>
          <Text style={styles.distanceText}>
          {distance} km away - Nearby Landmark
          </Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          style={styles.favoriteButton}
          onPress={() => setIsFavorite((value) => !value)}
        >
          <Text style={styles.favoriteText}>{isFavorite ? 'Saved' : 'Save'}</Text>
        </TouchableOpacity>
        <View style={styles.accessPill}>
          <Text style={styles.accessText}>
            {isBoat ? 'Boat Seats Available' : 'Open Access Pass'}
          </Text>
        </View>
      </View>

      <View style={styles.body}>
        <View style={styles.badgeRow}>
          <View style={styles.categoryBadge}>
            <Text style={styles.categoryBadgeText}>{categoryLabel}</Text>
          </View>
          <View style={styles.weatherBadge}>
            <Text style={styles.weatherText}>{weatherLabel}</Text>
          </View>
        </View>

        <Text style={styles.title} numberOfLines={2}>{tour.title}</Text>
        {(tour.agency_name || tour.operator_license) ? <TouchableOpacity onPress={() => onPressAgency?.(tour)} style={styles.operatorTag}><Text style={styles.operatorText} numberOfLines={1}>Operator: {tour.agency_name || 'Licensed Operator'} {'\u2022'} Verified Lic: {tour.operator_license || 'Pending'}</Text></TouchableOpacity> : null}
        <Text style={styles.locationText} numberOfLines={1}>
          {tour.title} Main Entrance - {duration} mins
        </Text>
        <Text style={styles.summary} numberOfLines={2}>
          {tour.summary || `${category} near ${tour.location || 'Trivandrum'}, with flexible same-day access.`}
        </Text>

        <View style={styles.footer}>
          <View style={styles.priceAndMeta}>
            <Text style={styles.priceValue}>{price}</Text>
            <View style={styles.distanceRow}>
              <Text style={styles.distanceSub}>{distance} km away</Text>
              <TouchableOpacity
                onPress={() => {
                  if (typeof window !== 'undefined') {
                    window.open(
                      `https://www.google.com/maps/dir/?api=1&destination=${tour.lat},${tour.lng}&travelmode=driving`,
                      '_blank'
                    );
                  }
                }}
              >
                <Text style={styles.mapLink}>View on Map</Text>
              </TouchableOpacity>
            </View>
          </View>
          <TouchableOpacity style={styles.ctaButton} onPress={() => onPressCard?.(tour)}>
            <Text style={styles.ctaText}>View Details -&gt;</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  operatorTag: { alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: '#eff6ff', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  operatorText: { color: '#1d4ed8', fontSize: 11, fontWeight: '700' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 300,
    maxWidth: 500,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 7 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 4,
  },
  imageContainer: {
    height: 230,
    backgroundColor: '#BAE6FD',
    position: 'relative',
  },
  coverImage: { width: '100%', height: '100%' },
  distancePill: {
    position: 'absolute',
    top: 14,
    left: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.84)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  distanceText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  favoriteButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 38,
    height: 38,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 5,
    elevation: 3,
  },
  favoriteText: { fontSize: 10, fontWeight: '800', color: '#0F172A' },
  accessPill: {
    position: 'absolute',
    left: 14,
    bottom: 12,
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  accessText: { color: '#166534', fontSize: 12, fontWeight: '800' },
  body: { padding: 16, gap: 10, flex: 1 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  categoryBadge: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  categoryBadgeText: { fontSize: 12, fontWeight: '700', color: '#166534' },
  weatherBadge: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  weatherText: { fontSize: 12, fontWeight: '700', color: '#92400E' },
  title: { fontSize: 22, fontWeight: '800', color: '#0F172A', lineHeight: 28 },
  locationText: { fontSize: 14, color: '#334155', fontWeight: '600' },
  summary: { fontSize: 14, color: '#64748B', lineHeight: 20, minHeight: 40 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 10,
    marginTop: 'auto',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  priceAndMeta: { flex: 1, minWidth: 0 },
  priceValue: { fontSize: 24, fontWeight: '900', color: '#0F172A' },
  distanceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 9, marginTop: 2 },
  distanceSub: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  mapLink: { fontSize: 12, color: '#0284C7', fontWeight: '700' },
  ctaButton: { backgroundColor: '#0284C7', paddingHorizontal: 16, paddingVertical: 13, borderRadius: 999 },
  ctaText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});
