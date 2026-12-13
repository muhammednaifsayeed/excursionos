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
import { fetchAgencies, fetchTours, searchCityGeo } from '../../services/api';
import TourCard from './TourCard';
import TourDetailModal from './TourDetailModal';

const CATEGORY_CHIPS = [
  { id: 'ALL', label: 'All Sights' },
  { id: 'Boat Cruise', label: 'Boat Cruises' },
  { id: 'Museum', label: 'Museums & Palaces' },
  { id: 'Heritage Walk', label: 'Heritage Walks' },
  { id: 'Viewpoint & Nature', label: 'Nature & Parks' },
];

const HERO_IMAGE =
  'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=1400&q=90';

export default function TourDiscoveryMFE() {
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const isTablet = width >= 768 && width < 1024;
  const {
    formatPrice,
    exploreCategory,
    setExploreCategory,
    bookTourPass,
    setTravelerTab,
  } = useAppState();

  const [locationName, setLocationName] = useState('Trivandrum, Kerala');
  const [coords, setCoords] = useState({ lat: 8.558, lng: 76.881 });
  const [nearbyTours, setNearbyTours] = useState([]);
  const [toursLoading, setToursLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('DISTANCE');
  const [detailTour, setDetailTour] = useState(null);
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [agencies, setAgencies] = useState([]);
  const [selectedAgency, setSelectedAgency] = useState(null);

  useEffect(() => { fetchAgencies().then((result) => setAgencies(result?.items || [])).catch(() => {}); }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation?.getCurrentPosition) return;

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        setCoords({ lat: latitude, lng: longitude });

        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`
          );
          if (!response.ok) return;
          const data = await response.json();
          const address = data?.address || {};
          const city = address.city || address.town || address.village || address.municipality;
          const state = address.state;
          setLocationName(city && state ? `${city}, ${state}` : city || state || 'Your Location');
        } catch {
          setLocationName('Your Location');
        }
      },
      () => {},
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }, []);

  useEffect(() => {
    let active = true;
    const loadNearbyTours = async () => {
      setToursLoading(true);
      try {
        const response = await fetchTours({ lat: coords.lat, lng: coords.lng });
        const items = response?.data?.items || response?.items || [];
        if (active) setNearbyTours(Array.isArray(items) ? items : []);
      } catch {
        if (active) setNearbyTours([]);
      } finally {
        if (active) setToursLoading(false);
      }
    };
    loadNearbyTours();
    return () => {
      active = false;
    };
  }, [coords]);

  const filteredTours = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = nearbyTours.filter((tour) => {
      const category = tour.category || '';
      const categoryMatches =
        exploreCategory === 'ALL' ||
        category.toLowerCase() === exploreCategory.toLowerCase() ||
        (exploreCategory === 'Museum' && category === 'MUSEUM_INDOOR') ||
        (exploreCategory === 'Boat Cruise' && category === 'BOAT_CRUISE') ||
        (exploreCategory === 'Heritage Walk' && category === 'WALKING_TOUR');
      if (!categoryMatches) return false;
      if (!query) return true;

      return [tour.title, tour.summary, tour.location, category]
        .some((value) => String(value || '').toLowerCase().includes(query));
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'PRICE') {
        const priceA = a.price_usd ?? (a.price_cents ? a.price_cents / 100 : 15);
        const priceB = b.price_usd ?? (b.price_cents ? b.price_cents / 100 : 15);
        return priceA - priceB;
      }
      return (a.distance_km ?? 999) - (b.distance_km ?? 999);
    });
  }, [nearbyTours, searchQuery, exploreCategory, sortBy]);

  const handleOpenDetails = (tour) => {
    setDetailTour(tour);
    setDetailModalVisible(true);
  };

  const handleConfirmBooking = async (bookingPayload) => {
    setBookingSubmitting(true);
    try {
      const guestCount = bookingPayload.ticketCount || bookingPayload.seats || 1;
      const selectedSlot = bookingPayload.selectedSlot || bookingPayload.slot || '10:00 AM';
      await bookTourPass({
        tour: bookingPayload,
        guestCount,
        selectedSlot,
        totalCents: (bookingPayload.price_cents || 1500) * guestCount,
      });
      setDetailModalVisible(false);
      setDetailTour(null);
      setTravelerTab('BOOKINGS');
    } finally {
      setBookingSubmitting(false);
    }
  };

  const handleSearch = async () => {
    const query = searchQuery.trim();
    setExploreCategory('ALL');
    if (!query) return;

    const normalizedQuery = query.toLowerCase();
    const isKeyword =
      /museum|boat|cruise|heritage|walk|temple|park|nature|tour|activity|sight|viewpoint/i.test(query) ||
      nearbyTours.some((tour) =>
        [tour.title, tour.summary, tour.location, tour.category]
          .some((value) => String(value || '').toLowerCase().includes(normalizedQuery))
      );
    if (isKeyword) return;

    setIsSearching(true);
    try {
      const match = await searchCityGeo(query);
      const latitude = Number(match?.lat);
      const longitude = Number(match?.lng);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

      const matchedName = String(match.display_name || query)
        .split(',')
        .slice(0, 2)
        .map((part) => part.trim())
        .filter(Boolean)
        .join(', ');
      setLocationName(matchedName || query);
      setCoords({ lat: latitude, lng: longitude });
      setSearchQuery('');
    } catch {
      // Unmatched text remains as a live keyword filter on the displayed tours.
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <View style={styles.screen}>
      <View
        style={[
          styles.hero,
          isMobile && styles.heroMobile,
          Platform.OS === 'web' && {
            backgroundImage: 'linear-gradient(108deg, #e0f2fe 0%, #f8fafc 74%)',
          },
        ]}
      >
        <View style={[styles.heroCopy, isMobile && styles.heroCopyMobile]}>
          <Text style={[styles.heroLocation, isMobile && styles.heroLocationMobile]}>{locationName}</Text>
          <Text style={styles.heroSubtitle}>
            Discover the serene beauty of God&apos;s Own Country
          </Text>
          <View style={styles.heroSearch}>
            <TextInput
              style={styles.searchInput}
              placeholder="Search for tours, activities or places..."
              placeholderTextColor="#7891B8"
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={handleSearch}
              returnKeyType="search"
            />
            <TouchableOpacity style={styles.exploreButton} onPress={handleSearch} disabled={isSearching}>
              <Text style={styles.exploreButtonText}>
                {isSearching ? 'Searching...' : 'Explore'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        <Image source={{ uri: HERO_IMAGE }} style={[styles.heroImage, isMobile && styles.heroImageMobile]} resizeMode="cover" />
      </View>

      <View style={styles.toolbar}>
        <ScrollView
          horizontal
          style={styles.categoryScroll}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryRow}
        >
          {CATEGORY_CHIPS.map((chip) => {
            const active = exploreCategory === chip.id;
            return (
              <TouchableOpacity
                key={chip.id}
                style={[styles.categoryChip, active && styles.categoryChipActive]}
                onPress={() => setExploreCategory(chip.id)}
                activeOpacity={0.85}
              >
                <Text style={[styles.categoryChipText, active && styles.categoryChipTextActive]}>
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <TouchableOpacity
          style={styles.sortButton}
          onPress={() => setSortBy((value) => (value === 'DISTANCE' ? 'PRICE' : 'DISTANCE'))}
          activeOpacity={0.85}
        >
          <Text style={styles.sortButtonText}>
            {sortBy === 'DISTANCE'
              ? 'Nearest First'
              : 'Lowest Price'}
          </Text>
        </TouchableOpacity>
      </View>

      {toursLoading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#0284C7" />
          <Text style={styles.loadingText}>Finding nearby sights and tours...</Text>
        </View>
      ) : filteredTours.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No places match your search</Text>
          <TouchableOpacity
            style={styles.resetButton}
            onPress={() => {
              setSearchQuery('');
              setExploreCategory('ALL');
            }}
          >
            <Text style={styles.resetButtonText}>Show All Places</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.cardsGrid}>
          {filteredTours.map((tour) => (
            <TourCard
              key={tour.id}
              tour={tour}
              userLocation={coords}
              formatPrice={formatPrice}
              onPressCard={handleOpenDetails}
              onPressAgency={(tour) => setSelectedAgency(agencies.find((agency) => agency.license_no === tour.operator_license) || { company_name: tour.agency_name, license_no: tour.operator_license, fleet_size: 'Listed fleet', email: 'Contact through ExcursionOS', excursions: nearbyTours.filter((item) => item.operator_license === tour.operator_license) })}
              cardStyle={isMobile ? styles.mobileTourCard : isTablet ? styles.tabletTourCard : styles.desktopTourCard}
            />
          ))}
        </View>
      )}

      <TourDetailModal
        visible={detailModalVisible}
        tour={detailTour}
        userLocation={coords}
        formatPrice={formatPrice}
        onClose={() => setDetailModalVisible(false)}
        onBookExcursion={handleConfirmBooking}
        submitting={bookingSubmitting}
      />
      <Modal visible={Boolean(selectedAgency)} transparent animationType="fade" onRequestClose={() => setSelectedAgency(null)}>
        <View style={styles.agencyBackdrop}><View style={styles.agencyModal}>
          <Text style={styles.agencyTitle}>Agency Operator Profile</Text>
          <Text style={styles.agencyDetail}>{selectedAgency?.company_name}</Text>
          <Text style={styles.agencyDetail}>License Number: {selectedAgency?.license_no}</Text>
          <Text style={styles.agencyDetail}>Fleet Size: {selectedAgency?.fleet_size}</Text>
          <Text style={styles.agencyDetail}>Contact Email: {selectedAgency?.email}</Text>
          <Text style={styles.agencySection}>Excursions operated</Text>
          {(selectedAgency?.excursions || []).map((item) => <Text key={item.id} style={styles.agencyExcursion}>{item.title}</Text>)}
          {!(selectedAgency?.excursions || []).length ? <Text style={styles.agencyExcursion}>No excursions currently listed.</Text> : null}
          <TouchableOpacity style={styles.agencyClose} onPress={() => setSelectedAgency(null)}><Text style={styles.agencyCloseText}>Close Profile</Text></TouchableOpacity>
        </View></View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  agencyBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.6)', justifyContent: 'center', alignItems: 'center', padding: 18 },
  agencyModal: { width: '100%', maxWidth: 520, backgroundColor: '#ffffff', borderRadius: 18, padding: 22, gap: 10 },
  agencyTitle: { color: '#0f172a', fontSize: 20, fontWeight: '900' },
  agencyDetail: { color: '#334155', fontSize: 14 },
  agencySection: { color: '#0f172a', fontSize: 15, fontWeight: '800', marginTop: 8 },
  agencyExcursion: { color: '#475569', fontSize: 13 },
  agencyClose: { backgroundColor: '#0284c7', borderRadius: 10, alignItems: 'center', padding: 12, marginTop: 8 },
  agencyCloseText: { color: '#ffffff', fontWeight: '800' },
  screen: { gap: 20, paddingBottom: 36 },
  hero: {
    minHeight: 260,
    borderRadius: 24,
    padding: 28,
    overflow: 'visible',
    backgroundColor: '#E0F2FE',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 26,
    position: 'relative',
  },
  heroMobile: { padding: 16, gap: 16 },
  heroCopy: { flex: 1, minWidth: 300, zIndex: 1, gap: 10 },
  heroCopyMobile: { minWidth: 0, width: '100%' },
  heroLocation: { color: '#0F2F66', fontSize: 38, lineHeight: 46, fontWeight: '900' },
  heroLocationMobile: { fontSize: 28, lineHeight: 34 },
  heroSubtitle: { color: '#244878', fontSize: 18, fontWeight: '500' },
  heroSearch: {
    height: 60,
    marginTop: 14,
    padding: 6,
    paddingLeft: 18,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#DBEAFE',
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 3,
  },
  searchInput: { flex: 1, minWidth: 100, color: '#0F172A', fontSize: 15, outlineStyle: 'none' },
  exploreButton: {
    alignSelf: 'stretch',
    minHeight: 44,
    minWidth: 126,
    paddingHorizontal: 19,
    borderRadius: 999,
    backgroundColor: '#0284C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  exploreButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  heroImage: {
    width: '37%',
    minWidth: 280,
    height: 208,
    borderRadius: 20,
    backgroundColor: '#BAE6FD',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 9 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 5,
  },
  heroImageMobile: { width: '100%', minWidth: 0, height: 170 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 },
  categoryScroll: { flex: 1, minWidth: 0 },
  categoryRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 3 },
  categoryChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    paddingHorizontal: 17,
    paddingVertical: 12,
    minHeight: 44,
    borderRadius: 999,
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  categoryChipActive: { backgroundColor: '#0284C7', borderColor: '#0284C7' },
  categoryChipText: { color: '#0F172A', fontSize: 14, fontWeight: '700' },
  categoryChipTextActive: { color: '#FFFFFF' },
  sortButton: {
    backgroundColor: '#0F172A',
    minHeight: 44,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
  },
  sortButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  loadingBox: { paddingVertical: 52, alignItems: 'center', gap: 12 },
  loadingText: { color: '#64748B', fontSize: 14 },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 30,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  emptyTitle: { color: '#0F172A', fontSize: 18, fontWeight: '800' },
  resetButton: { backgroundColor: '#0284C7', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999 },
  resetButtonText: { color: '#FFFFFF', fontWeight: '800' },
  cardsGrid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: 18 },
  mobileTourCard: { flexBasis: '100%', minWidth: 0, maxWidth: '100%' },
  tabletTourCard: { flexBasis: '48%', minWidth: 0, maxWidth: '48%' },
  desktopTourCard: { flexBasis: '31%', minWidth: 0, maxWidth: '31%' },
});
