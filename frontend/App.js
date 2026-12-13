import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Header from './src/components/Header';
import LoginScreen from './src/screens/LoginScreen';
import ExploreScreen from './src/screens/ExploreScreen';
import GuideBookingMFE from './src/components/traveler/GuideBookingMFE';
import MyBookingsScreen from './src/screens/MyBookingsScreen';
import JournalScreen from './src/screens/JournalScreen';
import GuideScreen from './src/screens/GuideScreen';
import AgencyScreen from './src/screens/AgencyScreen';
import JudgeHudScreen from './src/screens/JudgeHudScreen';
import {
  createBooking,
  fetchFxRates,
  fetchTours,
  rebookBooking as rebookBookingRequest,
  refundBooking as refundBookingRequest,
} from './src/services/api';

export const AppStateContext = createContext(null);

export function useAppState() {
  return useContext(AppStateContext);
}

function readStoredUser() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const user = JSON.parse(window.localStorage.getItem('excursion_user'));
    return user && typeof user === 'object' ? user : null;
  } catch {
    return null;
  }
}

function readStoredBookings() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  let stored = [];
  let active = null;
  try {
    const parsed = JSON.parse(window.localStorage.getItem('excursion_all_bookings') || '[]');
    if (Array.isArray(parsed)) stored = parsed;
  } catch {}
  try {
    active = JSON.parse(window.localStorage.getItem('excursion_active_booking') || 'null');
  } catch {}
  if (stored.length > 0) return stored;
  return active ? [active, ...stored] : stored;
}

const KNOWN_HUBS = [
  { city: 'Trivandrum, Kerala', lat: 8.5580, lng: 76.8810 },
  { city: 'Fort Kochi, Kerala', lat: 9.9658, lng: 76.2421 },
  { city: 'Panaji, Goa', lat: 15.4909, lng: 73.8278 },
];

function approximateCity(lat, lng) {
  let closest = { city: 'Trivandrum, Kerala', dist: Infinity };
  for (const hub of KNOWN_HUBS) {
    const d = Math.hypot(lat - hub.lat, lng - hub.lng);
    if (d < closest.dist) {
      closest = { city: hub.city, dist: d };
    }
  }
  return closest.dist < 0.7 ? closest.city : `${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E`;
}

export default function App() {
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const isTablet = width >= 768 && width < 1024;
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      return (typeof window !== 'undefined' && window.localStorage
        ? JSON.parse(window.localStorage.getItem('excursion_user'))
        : null) || { name: 'Priya Nair', userName: 'Priya Nair', role: 'traveler' };
    } catch {
      return { name: 'Priya Nair', userName: 'Priya Nair', role: 'traveler' };
    }
  });
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    const stored = readStoredUser();
    return Boolean(stored && String(stored.role).toUpperCase() !== 'JUDGE_HUD');
  });
  const [adminApiKey, setAdminApiKey] = useState(null);
  const [activeRole, setActiveRole] = useState(() =>
    String(readStoredUser()?.role || 'TRAVELER').toUpperCase()
  );
  const [guideSignupRequested, setGuideSignupRequested] = useState(false);

  const [travelerTab, setTravelerTab] = useState('EXPLORE');
  const [exploreCategory, setExploreCategory] = useState('ALL');

  const [location, setLocation] = useState({
    id: 'TRIVANDRUM',
    city: 'Trivandrum, Kerala',
    lat: 8.5580,
    lng: 76.8810,
    isGpsDetected: false,
  });

  const [tours, setTours] = useState([]);
  const [toursLoading, setToursLoading] = useState(true);
  const [bookings, setBookings] = useState(readStoredBookings);
  const [journalEntries, setJournalEntries] = useState([]);
  const [disruption, setDisruption] = useState(null);
  const [currency, setCurrency] = useState('USD');
  const [fxRates, setFxRates] = useState({ USD: 1, INR: 84.0, EUR: 0.92, GBP: 0.79 });
  const [applications, setApplications] = useState([]);

  const submitApplication = (appData) => {
    const entry = {
      id: `app-${Date.now()}`,
      ...appData,
      submittedAt: 'Just now',
    };
    setApplications((prev) => [entry, ...prev]);
    return entry;
  };

  const approveApplication = (appId) => {
    setApplications((prev) =>
      prev.map((a) =>
        a.id === appId
          ? { ...a, status: 'APPROVED', verifiedBadge: true }
          : a
      )
    );
  };

  const rejectApplication = (appId) => {
    setApplications((prev) =>
      prev.map((a) =>
        a.id === appId
          ? { ...a, status: 'REJECTED', verifiedBadge: false }
          : a
      )
    );
  };

  const detectBrowserGps = useCallback(() => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.geolocation ||
      typeof navigator.geolocation.getCurrentPosition !== 'function'
    ) {
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setLocation({
          id: 'GPS',
          city: approximateCity(lat, lng),
          lat,
          lng,
          isGpsDetected: true,
        });
      },
      () => {
        // Keep Trivandrum Techno Park coordinates if browser location permission is denied
      },
      { enableHighAccuracy: false, timeout: 4000 }
    );
  }, []);

  useEffect(() => {
    detectBrowserGps();
  }, [detectBrowserGps]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setToursLoading(true);
      try {
        const res = await fetchTours({
          lat: location.lat,
          lng: location.lng,
          radius: 25000,
        });
        const items = res?.data?.items || res?.items || [];
        if (mounted) {
          setTours(items);
        }
      } catch {
        if (mounted) setTours([]);
      } finally {
        if (mounted) setToursLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [location.lat, location.lng]);

  useEffect(() => {
    let mounted = true;
    fetchFxRates()
      .then((res) => {
        if (mounted && res?.rates) {
          setFxRates(res.rates);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('excursion_all_bookings', JSON.stringify(bookings));
      }
    } catch {}
  }, [bookings]);

  const formatPrice = useCallback(
    (priceCents) => {
      const usdAmount = (priceCents || 0) / 100;
      const rate = fxRates[currency] || 1;
      const converted = usdAmount * rate;
      const symbols = { USD: '$', INR: '₹', EUR: '€', GBP: '£' };
      const sym = symbols[currency] || '$';
      return currency === 'INR'
        ? `${sym}${Math.round(converted).toLocaleString()}`
        : `${sym}${converted.toFixed(2)}`;
    },
    [currency, fxRates]
  );

  const handleLogin = (userProfile) => {
    const { adminApiKey: explicitAdminKey, adminKey, ...profile } = userProfile;
    const role = String(profile.role || 'TRAVELER').toUpperCase() === 'EVALUATOR'
      ? 'JUDGE_HUD'
      : String(profile.role || 'TRAVELER').toUpperCase();
    const safeProfile = {
      ...profile,
      userName: profile.userName || profile.name,
      role,
    };
    setGuideSignupRequested(false);
    setCurrentUser(safeProfile);
    setActiveRole(safeProfile.role || 'TRAVELER');
    setAdminApiKey(explicitAdminKey || adminKey || null);
    setTravelerTab('EXPLORE');
    setIsAuthenticated(true);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('excursion_user', JSON.stringify(safeProfile));
      }
    } catch {}
  };

  const handleLogout = () => {
    setGuideSignupRequested(false);
    setIsAuthenticated(false);
    setAdminApiKey(null);
    setCurrentUser(null);
    setActiveRole('TRAVELER');
    setTravelerTab('EXPLORE');
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('excursion_user', JSON.stringify(null));
        if (activeRole === 'AGENCY') window.localStorage.removeItem('excursionos_agency_session');
      }
    } catch {}
  };

  const returnToOperatorGateway = () => {
    const gatewayUser = { name: 'Agency Operator', userName: 'Agency Operator', role: 'AGENCY' };
    setGuideSignupRequested(false);
    setAdminApiKey(null);
    setCurrentUser(gatewayUser);
    setActiveRole('AGENCY');
    setIsAuthenticated(false);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('excursion_user', JSON.stringify(gatewayUser));
      }
    } catch {}
  };

  const handleSetActiveRole = (role) => {
    const normalizedRole = String(role || 'TRAVELER').toUpperCase();
    setActiveRole(normalizedRole);
    setCurrentUser((previousUser) => {
      if (!previousUser) return previousUser;
      const updatedUser = { ...previousUser, role: normalizedRole };
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem('excursion_user', JSON.stringify(updatedUser));
        }
      } catch {}
      return updatedUser;
    });
  };

  const handleApplyAsGuide = () => {
    setGuideSignupRequested(true);
    setIsAuthenticated(false);
  };

  const bookTourPass = async ({
    tour,
    scheduleId,
    guestCount,
    selectedSlot,
    passengerName,
    passengerEmail,
    totalCents,
  }) => {
    const resolvedName = passengerName || currentUser?.userName || 'Traveler';
    const resolvedEmail = passengerEmail || currentUser?.userEmail || 'traveler@excursionos.io';
    let bookingReference = null;
    let hmacToken = null;
    let createdBooking = null;

    try {
      const res = await createBooking({
        tourId: tour.id,
        scheduleId: scheduleId || tour.schedules?.[0]?.id,
        passengerName: resolvedName,
        passengerEmail: resolvedEmail,
        tourTitle: tour.title,
        priceCents: tour.price_cents || (tour.price_usd ? tour.price_usd * 100 : 1500),
        language: tour.selectedLanguage || 'English',
        guestCount,
        specialRequests: `Slot: ${selectedSlot}`,
      });
      createdBooking = res?.data || res;
      if (createdBooking?.booking_reference) {
        bookingReference = createdBooking.booking_reference;
        hmacToken = createdBooking.hmac_token || null;
      }
    } catch {
      throw new Error('Booking could not be confirmed by the server. Please retry.');
    }
    if (!bookingReference || !hmacToken) {
      throw new Error('The server did not return a signed boarding pass. Please contact support.');
    }

    setTours((prev) =>
      prev.map((t) => {
        if (t.id !== tour.id) return t;
        const currSeats = t.available_seats ?? t.availableSeats ?? t.max_capacity ?? 12;
        const nextSeats = Math.max(0, currSeats - guestCount);
        return {
          ...t,
          available_seats: nextSeats,
          availableSeats: nextSeats,
        };
      })
    );

    const newBooking = {
      ...(createdBooking || {}),
      id: createdBooking?.id || `bk-${Date.now()}`,
      tourId: createdBooking?.tour_id || tour.id,
      tourTitle: createdBooking?.tour_title || createdBooking?.title || tour.title,
      title: createdBooking?.title || createdBooking?.tour_title || tour.title,
      category: createdBooking?.category || tour.category,
      image_url: createdBooking?.image_url || tour.image_url || tour.media?.heroImage || tour.heroImage,
      is_guided: createdBooking?.is_guided ?? tour.is_guided ?? tour.isGuided ?? Boolean(tour.guide_name),
      lat: createdBooking?.lat ?? tour.lat ?? 8.558,
      lng: createdBooking?.lng ?? tour.lng ?? 76.881,
      harborSlip: tour.harbor_or_meeting_point || tour.location,
      slotLabel: selectedSlot,
      passengerName: resolvedName,
      passengerEmail: resolvedEmail,
      guestCount,
      totalCents: createdBooking?.total_cents ?? totalCents,
      weatherSuitability:
        tour.weather_suitability === 'ALL_WEATHER' ? 'INDOOR' : 'CLEAR',
      bookingReference,
      hmacToken,
    };

    let storedBookings = [];
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const parsed = JSON.parse(window.localStorage.getItem('excursion_all_bookings') || '[]');
        if (Array.isArray(parsed)) storedBookings = parsed;
      }
    } catch {}
    const allPreviousBookings = [...bookings, ...storedBookings];
    const bookingIdentity = (booking) =>
      booking.booking_reference || booking.bookingReference || booking.id || JSON.stringify(booking);
    const nextBookings = [
      newBooking,
      ...allPreviousBookings.filter(
        (booking) => bookingIdentity(booking) !== bookingIdentity(newBooking)
      ),
    ].filter(
      (booking, index, all) =>
        all.findIndex((candidate) => bookingIdentity(candidate) === bookingIdentity(booking)) === index
    );
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('excursion_active_booking', JSON.stringify(newBooking));
        window.localStorage.setItem('excursion_all_bookings', JSON.stringify(nextBookings));
      }
    } catch {}
    setBookings(nextBookings);
    return newBooking;
  };

  const rescheduleBookingToIndoor = async (bookingId, { newTourId, slot }) => {
    const result = await rebookBookingRequest(bookingId, newTourId, slot);
    const row = result?.booking;
    if (!row?.id || !result?.new_hmac_token) {
      throw new Error('The server did not return the updated signed booking.');
    }
    const existing = bookings.find((booking) => String(booking.id) === String(bookingId)) || {};
    const updated = {
      ...existing,
      ...row,
      id: row.id,
      tourId: row.tour_id,
      tourTitle: row.tour_title || row.title,
      title: row.title || row.tour_title,
      category: row.category,
      passengerName: row.passenger_name || existing.passengerName,
      passengerEmail: existing.passengerEmail,
      guestCount: row.guest_count,
      totalCents: row.total_cents,
      bookingReference: row.booking_reference,
      hmacToken: result.new_hmac_token,
      slotLabel: row.departure_time || row.slot,
      harborSlip: row.harbor_or_meeting_point,
      weatherSuitability: 'INDOOR',
    };
    setBookings((prev) => prev.map((booking) =>
      String(booking.id) === String(bookingId) ? updated : booking
    ));
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('excursion_active_booking', JSON.stringify(updated));
      }
    } catch {}
    return updated;
  };

  const refundBooking = async (bookingId) => {
    const result = await refundBookingRequest(bookingId);
    if (result?.status !== 'REFUNDED') throw new Error('The refund was not confirmed by the server.');
    let stored = [];
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const parsed = JSON.parse(window.localStorage.getItem('excursion_all_bookings') || '[]');
        if (Array.isArray(parsed)) stored = parsed;
      }
    } catch {}
    const byId = new Map();
    [...stored, ...bookings].forEach((booking) => byId.set(String(booking.id), booking));
    const updatedBookings = Array.from(byId.values()).map((booking) =>
      String(booking.id) === String(bookingId) ? { ...booking, status: 'REFUNDED' } : booking
    );
    setBookings(updatedBookings);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('excursion_all_bookings', JSON.stringify(updatedBookings));
        const active = JSON.parse(window.localStorage.getItem('excursion_active_booking') || 'null');
        if (String(active?.id) === String(bookingId)) {
          const nextActive = updatedBookings.find((booking) =>
            ['confirmed', 'CONFIRMED'].includes(booking.status) && String(booking.id) !== String(bookingId)
          );
          if (nextActive) window.localStorage.setItem('excursion_active_booking', JSON.stringify(nextActive));
          else window.localStorage.removeItem('excursion_active_booking');
        }
      }
    } catch {}
    return result;
  };

  const contextValue = {
    isAuthenticated,
    currentUser,
    user: currentUser,
    setCurrentUser,
    onApplyAsGuide: handleApplyAsGuide,
    activeRole,
    adminApiKey,
    setActiveRole: handleSetActiveRole,
    travelerTab,
    setTravelerTab,
    exploreCategory,
    setExploreCategory,
    location,
    setLocation,
    tours,
    toursLoading,
    bookings,
    bookTourPass,
    rescheduleBookingToIndoor,
    refundBooking,
    journalEntries,
    setJournalEntries,
    disruption,
    setDisruption,
    applications,
    submitApplication,
    approveApplication,
    rejectApplication,
    currency,
    setCurrency,
    fxRates,
    formatPrice,
  };

  const upcomingCount = bookings.filter((booking) =>
    String(booking?.status || '').toLowerCase() === 'confirmed'
  ).length;

  const renderMainView = () => {
    if (activeRole === 'GUIDE') return <GuideScreen />;
    if (activeRole === 'AGENCY') return <AgencyScreen onReturnToGateway={returnToOperatorGateway} />;
    if (activeRole === 'JUDGE_HUD') return <JudgeHudScreen />;

    if (travelerTab === 'GUIDES') return <GuideBookingMFE />;
    if (travelerTab === 'BOOKINGS') return <MyBookingsScreen />;
    if (travelerTab === 'JOURNAL') return <JournalScreen />;
    return <ExploreScreen />;
  };

  return (
    <AppStateContext.Provider value={contextValue}>
      {!isAuthenticated ? (
        <LoginScreen
          onLogin={handleLogin}
          applications={applications}
          onSubmitApplication={submitApplication}
          initialAuthMode={guideSignupRequested ? 'SIGN_UP' : 'SIGN_IN'}
          initialRole={guideSignupRequested ? 'GUIDE' : String(readStoredUser()?.role || 'TRAVELER').toUpperCase()}
        />
      ) : (
        <SafeAreaView style={styles.container}>
          <StatusBar style="dark" />
          <Header
            currentUser={currentUser}
            activeRole={activeRole}
            onLogout={handleLogout}
            travelerTab={travelerTab}
            onSelectTravelerTab={setTravelerTab}
            location={location}
            onSelectLocationPreset={(preset) =>
              setLocation({
                id: preset.id,
                city: preset.city,
                lat: preset.lat,
                lng: preset.lng,
                isGpsDetected: false,
              })
            }
            onDetectGps={detectBrowserGps}
            onApplyCustomLocation={setLocation}
            currency={currency}
            onSelectCurrency={setCurrency}
            bookingsCount={bookings.length}
            upcomingCount={upcomingCount}
            isMobile={isMobile}
          />

          <ScrollView contentContainerStyle={[styles.mainContent, { paddingHorizontal: isMobile ? 10 : isTablet ? 16 : 20 }]}>
            <View style={styles.contentContainer}>{renderMainView()}</View>
          </ScrollView>
        </SafeAreaView>
      )}
    </AppStateContext.Provider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  mainContent: {
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  contentContainer: {
    maxWidth: 1440,
    width: '100%',
    alignSelf: 'center',
  },
});
