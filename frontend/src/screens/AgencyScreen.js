import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useAppState } from '../../App';
import {
  evaluateWeatherRadar,
  fetchBookings,
  fetchOperatorTours,
  getLegacyCsvUrl,
  publishTour,
  setWeatherDisrupted,
} from '../services/api';

const SESSION_KEY = 'excursionos_agency_session';
const BOOKINGS_CACHE = 'excursionos_agency_bookings';
const TOURS_CACHE = 'excursionos_agency_tours';
const DISRUPTIONS_KEY = 'excursionos_agency_disruptions';

function readStorage(key, fallback = null) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const value = window.localStorage.getItem(key);
    return value == null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try { if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

function responseData(response) {
  return response?.data?.data || response?.data || response;
}

function getRows(response) {
  const data = responseData(response);
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

function readSession() {
  const value = readStorage(SESSION_KEY);
  if (!value || typeof value !== 'object') return null;
  return {
    agency_id: value.agency_id || value.agencyId || `AG-${Date.now().toString(36).toUpperCase()}`,
    company_name: value.company_name || value.agencyName || value.userName || 'Commercial Operator',
    license_no: value.license_no || value.licenseId || value.operatorId || '',
    email: value.email || value.userEmail || '',
    fleet_size: value.fleet_size || value.fleetSize || '',
    token: value.token || '',
  };
}

function defaultDeparture() {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setHours(10, 0, 0, 0);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

const isConfirmed = (booking) => ['confirmed', 'CONFIRMED'].includes(booking?.status);
const isRefundedOrDisrupted = (booking) => ['REFUNDED', 'refunded', 'cancelled', 'CANCELLED'].includes(booking?.status);

export default function AgencyScreen({ onReturnToGateway }) {
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const isTablet = width >= 768 && width < 1024;
  const { fxRates, location } = useAppState();
  const [session, setSession] = useState(readSession);
  const tourCacheKey = `${TOURS_CACHE}:${session?.license_no || 'unlicensed'}`;
  const bookingsCacheKey = `${BOOKINGS_CACHE}:${session?.license_no || 'unlicensed'}`;
  const disruptionCacheKey = `${DISRUPTIONS_KEY}:${session?.license_no || 'unlicensed'}`;
  const [tours, setTours] = useState(() => {
    const cached = readStorage(`${TOURS_CACHE}:${session?.license_no || 'unlicensed'}`, []);
    return Array.isArray(cached) ? cached : [];
  });
  const [bookings, setBookings] = useState(() => {
    const cached = readStorage(`${BOOKINGS_CACHE}:${session?.license_no || 'unlicensed'}`, []);
    return Array.isArray(cached) ? cached : [];
  });
  const [dataLoading, setDataLoading] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState('');
  const [grossCurrency, setGrossCurrency] = useState('USD');
  const [disruptionCount, setDisruptionCount] = useState(() => Number(readStorage(`${DISRUPTIONS_KEY}:${session?.license_no || 'unlicensed'}`, 0)) || 0);

  const [tourTitle, setTourTitle] = useState('');
  const [tourCategory, setTourCategory] = useState('BOAT_CRUISE');
  const [maxSeats, setMaxSeats] = useState('12');
  const [price, setPrice] = useState('25');
  const [meetingPoint, setMeetingPoint] = useState('');
  const [departureTime, setDepartureTime] = useState(defaultDeparture);
  const [weatherSensitive, setWeatherSensitive] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [tourMessage, setTourMessage] = useState('');

  const [selectedWeatherTour, setSelectedWeatherTour] = useState('');
  const [weatherBusy, setWeatherBusy] = useState(false);
  const [weatherMessage, setWeatherMessage] = useState('');
  const [exportMessage, setExportMessage] = useState('');
  const [systemWeatherBusy, setSystemWeatherBusy] = useState(false);
  const [systemWeatherMessage, setSystemWeatherMessage] = useState('');

  const setSystemWeather = async (disrupted) => {
    setSystemWeatherBusy(true);
    setSystemWeatherMessage('');
    try {
      const result = await setWeatherDisrupted(disrupted);
      setSystemWeatherMessage(result?.message || (disrupted ? 'Severe storm disruption active' : 'Weather conditions clear'));
      await loadDashboard();
    } catch (error) {
      setSystemWeatherMessage(error?.response?.data?.error?.message || error?.message || 'Weather status could not be updated.');
    } finally { setSystemWeatherBusy(false); }
  };

  const loadDashboard = useCallback(async () => {
    if (!session?.license_no) {
      setTours([]);
      setBookings([]);
      setDataLoading(false);
      return;
    }
    setDataLoading(true);
    setRefreshMessage('');
    const [tourResult, bookingResult] = await Promise.allSettled([
      fetchOperatorTours(session?.license_no),
      fetchBookings(session?.license_no),
    ]);
    let hasRemoteData = false;
    if (tourResult.status === 'fulfilled') {
      const items = getRows(tourResult.value);
      const cachedTours = readStorage(tourCacheKey, []);
      const localDrafts = Array.isArray(cachedTours)
        ? cachedTours.filter((tour) => tour.localOnly && tour.operator_license === session?.license_no)
        : [];
      const ownItems = items.filter((tour) => tour.operator_license === session?.license_no);
      const mergedTours = [...ownItems, ...localDrafts.filter((draft) => !ownItems.some((tour) => String(tour.id) === String(draft.id)))];
      setTours(mergedTours);
      writeStorage(tourCacheKey, mergedTours);
      hasRemoteData = true;
    } else {
      const cached = readStorage(tourCacheKey, []);
      if (Array.isArray(cached)) setTours(cached);
    }
    if (bookingResult.status === 'fulfilled') {
      const rows = getRows(bookingResult.value);
      const ownRows = rows.filter((booking) => booking.operator_license === session?.license_no);
      setBookings(ownRows);
      writeStorage(bookingsCacheKey, ownRows);
      hasRemoteData = true;
    } else {
      const cached = readStorage(bookingsCacheKey, []);
      if (Array.isArray(cached)) setBookings(cached);
    }
    if (!hasRemoteData) setRefreshMessage('Showing locally cached operator data while the service is unavailable.');
    setDataLoading(false);
  }, [bookingsCacheKey, session?.license_no, tourCacheKey]);

  useEffect(() => {
    if (session) loadDashboard();
  }, [session, loadDashboard]);

  const ownedTours = useMemo(() => tours.filter((tour) => tour.operator_license === session?.license_no), [session?.license_no, tours]);
  const ownedTourIds = useMemo(() => new Set(ownedTours.map((tour) => String(tour.id))), [ownedTours]);
  const ownedTourTitles = useMemo(() => new Set(ownedTours.map((tour) => String(tour.title || '').trim().toLowerCase()).filter(Boolean)), [ownedTours]);
  const agencyBookings = useMemo(() => bookings.filter((booking) =>
    booking.operator_license === session?.license_no || ownedTourIds.has(String(booking.tour_id)) ||
    (!booking.tour_id && ownedTourTitles.has(String(booking.tour_title || booking.title || '').trim().toLowerCase())
  )), [bookings, ownedTourIds, ownedTourTitles, session?.license_no]);
  const activeBookings = useMemo(() => agencyBookings.filter(isConfirmed), [agencyBookings]);
  const confirmedSeats = activeBookings.reduce((sum, booking) => sum + Number(booking.guest_count ?? booking.seats ?? 1), 0);
  const grossCents = activeBookings.reduce((sum, booking) => sum + Number(booking.total_cents ?? booking.totalCents ?? 0), 0);
  const grossUsd = grossCents / 100;
  const grossAmount = grossCurrency === 'USD'
    ? `$${grossUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `INR ${(grossUsd * Number(fxRates?.INR || 84)).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
  const scheduledTours = ownedTours.filter((tour) => tour.is_active !== false && tour.isActive !== false);
  const refundedCount = agencyBookings.filter(isRefundedOrDisrupted).length + disruptionCount;
  const marineTours = scheduledTours.filter((tour) => !tour.localOnly && ['BOAT_CRUISE', 'boat_tour', 'sunset_cruise', 'island_hopping'].includes(tour.category));
  const selectedTour = marineTours.find((tour) => String(tour.id) === String(selectedWeatherTour));

  const handleSignOut = () => {
    try { if (typeof window !== 'undefined') window.localStorage.removeItem(SESSION_KEY); } catch {}
    setSession(null);
    onReturnToGateway?.();
  };

  useEffect(() => {
    if (session) writeStorage(SESSION_KEY, session);
  }, [session]);

  const handlePublishTour = async () => {
    if (!tourTitle.trim() || !meetingPoint.trim() || !Number(maxSeats) || Number(price) < 0 || !departureTime) {
      setTourMessage('Complete the tour title, seat capacity, price, meeting point, and departure time.');
      return;
    }
    setPublishing(true);
    setTourMessage('');
    const capacity = Math.max(1, Math.floor(Number(maxSeats)));
    const payload = {
      slug: `${tourTitle.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`,
      title: tourTitle.trim(),
      category: tourCategory,
      operator_license: session.license_no,
      agency_name: session.company_name,
      location: session?.region || 'Trivandrum, Kerala',
      lat: Number(location?.lat ?? 8.558),
      lng: Number(location?.lng ?? 76.881),
      harborOrMeetingPoint: meetingPoint.trim(),
      durationMinutes: 120,
      priceCents: Math.round(Number(price) * 100),
      currency: 'USD',
      maxCapacity: capacity,
      weatherSuitability: weatherSensitive ? 'WEATHER_SENSITIVE' : 'ALL_WEATHER',
      schedules: [{ departureTime: new Date(departureTime).toISOString(), availableSeats: capacity }],
      content: { summary: tourTitle.trim(), meetingInstructions: meetingPoint.trim() },
    };
    try {
      const response = await publishTour(payload);
      const created = responseData(response);
      if (!created?.id) throw new Error('The tour service did not return the published departure.');
      const ownedCreated = { ...created, operator_license: session.license_no, agency_name: session.company_name };
      const next = [ownedCreated, ...tours.filter((tour) => String(tour.id) !== String(created?.id))];
      setTours(next);
      writeStorage(tourCacheKey, next);
      setTourMessage('Departure published to the live tour roster.');
      setTourTitle('');
      setMeetingPoint('');
    } catch (error) {
      setTourMessage(error?.response?.data?.error?.message || error?.message || 'The departure could not be published.');
    } finally {
      setPublishing(false);
    }
  };

  const handleWeatherGrounding = async () => {
    if (!selectedTour) {
      setWeatherMessage('Select an active marine excursion first.');
      return;
    }
    setWeatherBusy(true);
    setWeatherMessage('');
    try {
      const response = await evaluateWeatherRadar({
        tourId: selectedTour.id,
        lat: selectedTour.lat ?? 8.558,
        lng: selectedTour.lng ?? 76.881,
        simulateStorm: true,
        reason: `Agency weather grounding for ${selectedTour.title}: adverse swell or storm`,
      });
      const result = response?.data || response;
      if (result?.severity !== 'SEVERE' && result?.success !== true) {
        throw new Error('The weather service did not confirm a grounding event.');
      }
      const nextCount = disruptionCount + 1;
      setDisruptionCount(nextCount);
      writeStorage(disruptionCacheKey, nextCount);
      setWeatherMessage(`Weather grounding issued for ${selectedTour.title}. ${result?.cancelled_schedule_ids?.length || 0} departure schedule(s) cancelled and CDC event queued.`);
      await loadDashboard();
    } catch (error) {
      setWeatherMessage(error?.response?.data?.error?.message || error?.message || 'Weather grounding could not be issued.');
    } finally {
      setWeatherBusy(false);
    }
  };

  const handleExport = async () => {
    const url = getLegacyCsvUrl(null, session?.license_no);
    setExportMessage('Preparing the current booking manifest...');
    try {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`CSV export returned ${response.status}.`);
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = blobUrl;
        anchor.download = 'manifest_legacy.csv';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(blobUrl);
        setExportMessage('Legacy CSV manifest downloaded.');
      } else {
        await Linking.openURL(url);
        setExportMessage('Legacy CSV export opened.');
      }
    } catch (error) {
      setExportMessage(error?.message || 'Legacy CSV export failed.');
    }
  };

  if (!session) {
    return (
      <View style={styles.loginScreen}>
        <View style={styles.loginCard}>
          <Text style={styles.eyebrow}>COMMERCIAL OPERATOR ACCESS</Text>
          <Text style={styles.loginTitle}>Agency operator session not found. Please log in through the operator gateway.</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={onReturnToGateway}>
            <Text style={styles.primaryButtonText}>Return to Operator Login Gateway</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.page, isMobile && styles.pageMobile, isTablet && styles.pageTablet]}>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.eyebrow}>COMMERCIAL OPERATIONS</Text>
          <Text style={styles.topTitle}>{session.company_name}</Text>
          <Text style={styles.topMeta}>[Verified Commercial Lic: {session.license_no || 'Not listed'}] | {session.email}{session.fleet_size ? ` | Fleet: ${session.fleet_size}` : ''}</Text>
        </View>
        <View style={styles.topActions}>
          <TouchableOpacity style={styles.refreshButton} onPress={loadDashboard} disabled={dataLoading}><Text style={styles.refreshText}>{dataLoading ? 'Refreshing...' : 'Refresh Data'}</Text></TouchableOpacity>
          <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}><Text style={styles.signOutText}>Sign Out Operator Session</Text></TouchableOpacity>
        </View>
      </View>
      {refreshMessage ? <Text style={styles.notice}>{refreshMessage}</Text> : null}
      <View style={styles.weatherControls}>
        <TouchableOpacity style={styles.weatherStormButton} onPress={() => setSystemWeather(true)} disabled={systemWeatherBusy}><Text style={styles.weatherControlText}>Simulate Storm &amp; Marine Swell Grounding</Text></TouchableOpacity>
        <TouchableOpacity style={styles.weatherRestoreButton} onPress={() => setSystemWeather(false)} disabled={systemWeatherBusy}><Text style={styles.weatherControlText}>Restore Clear Skies &amp; Normal Operations</Text></TouchableOpacity>
        {systemWeatherMessage ? <Text style={styles.notice}>{systemWeatherMessage}</Text> : null}
      </View>

      <View style={styles.metricsGrid}>
        <View style={styles.metricCard}><Text style={styles.metricLabel}>Gross Ticket Volume</Text><TouchableOpacity onPress={() => setGrossCurrency((value) => value === 'USD' ? 'INR' : 'USD')}><Text style={styles.metricValue}>{grossAmount}</Text></TouchableOpacity><Text style={styles.metricHint}>Tap amount to switch currency</Text></View>
        <Metric label="Confirmed Passengers" value={confirmedSeats} />
        <Metric label="Active Vessels / Scheduled Tours" value={scheduledTours.length} />
        <Metric label="Disruption / Refund Count" value={refundedCount} warning={refundedCount > 0} />
      </View>

      <View style={[styles.panelCard, isMobile && styles.panelCardMobile]}>
        <View style={styles.panelHeading}><View><Text style={styles.sectionTitle}>Live Passenger Manifest</Text><Text style={styles.panelSubtitle}>Confirmed bookings loaded from the PostgreSQL booking ledger.</Text></View><Text style={styles.counterPill}>{activeBookings.length} Active Bookings</Text></View>
        <ScrollView horizontal={true} showsHorizontalScrollIndicator={false}>
          <View style={styles.table}>
            <View style={[styles.tableRow, styles.tableHeader]}>
              <Cell header>Booking Ref</Cell><Cell header>Traveler Name</Cell><Cell header>Tour Title</Cell><Cell header>Departure Time</Cell><Cell header>Seats</Cell><Cell header>Status</Cell>
            </View>
            {agencyBookings.map((booking) => (
              <View key={booking.id || booking.booking_reference} style={styles.tableRow}>
                <Cell>{booking.booking_reference || booking.booking_ref || 'Pending'}</Cell>
                <Cell>{booking.passenger_name || booking.traveler_name || 'Traveler'}</Cell>
                <Cell>{booking.tour_title || booking.title || 'Excursion'}</Cell>
                <Cell>{booking.departure_time ? new Date(booking.departure_time).toLocaleString() : booking.slot || 'Schedule pending'}</Cell>
                <Cell>{booking.guest_count ?? booking.seats ?? 1}</Cell>
                <Cell><Text style={styles.statusConfirmed}>{booking.status}</Text></Cell>
              </View>
            ))}
            {agencyBookings.length === 0 ? <Text style={styles.emptyText}>No passenger bookings recorded yet for your fleet.</Text> : null}
          </View>
        </ScrollView>
        <View style={styles.exportRow}>
          <TouchableOpacity style={styles.secondaryButton} onPress={handleExport}><Text style={styles.secondaryButtonText}>Export Manifest for Legacy Operator System (CSV)</Text></TouchableOpacity>
          {exportMessage ? <Text style={styles.notice}>{exportMessage}</Text> : null}
        </View>
      </View>

      <View style={[styles.twoColumn, isMobile && styles.twoColumnMobile]}>
        <View style={[styles.panelCard, isMobile && styles.panelCardMobile]}>
          <Text style={styles.sectionTitle}>Fleet and Scheduled Tours</Text>
          <Text style={styles.panelSubtitle}>Current published departures from the tour service.</Text>
          {scheduledTours.map((tour) => {
            const tourBookings = activeBookings.filter((booking) => String(booking.tour_id) === String(tour.id));
            const seats = tourBookings.reduce((sum, booking) => sum + Number(booking.guest_count ?? booking.seats ?? 1), 0);
            const capacity = Number(tour.max_capacity || tour.maxCapacity || 0);
            const departure = tour.departure_time || tour.next_departure || tour.schedules?.[0]?.departure_time || tour.schedules?.[0]?.departureTime;
            return <View key={tour.id || tour.slug} style={styles.fleetRow}>
              <View style={styles.fleetInfo}><Text style={styles.fleetTitle}>{tour.title}{tour.localOnly ? ' | Local Draft' : ''}</Text><Text style={styles.fleetMeta}>{tour.category} | {tour.harbor_or_meeting_point || tour.harborOrMeetingPoint || 'Meeting point pending'}</Text><Text style={styles.fleetMeta}>Departure: {departure ? new Date(departure).toLocaleString() : 'Schedule available'}</Text></View>
              <Text style={styles.capacityText}>{seats} / {capacity || '—'} seats</Text>
            </View>;
          })}
          {scheduledTours.length === 0 ? <View style={styles.emptyState}><Text style={styles.emptyText}>No fleet vessels registered under license {session.license_no}.</Text><Text style={styles.panelSubtitle}>Publish your first departure using the form below.</Text></View> : null}
        </View>

        <View style={[styles.panelCard, isMobile && styles.panelCardMobile]}>
          <Text style={styles.sectionTitle}>Publish a Tour or Vessel Departure</Text>
          <TextInput style={styles.input} value={tourTitle} onChangeText={setTourTitle} placeholder="Tour Title" placeholderTextColor="#64748b" />
          <View style={styles.optionRow}>
            <SelectButton label="Boat Excursion" active={tourCategory === 'BOAT_CRUISE'} onPress={() => setTourCategory('BOAT_CRUISE')} />
            <SelectButton label="Land Walk" active={tourCategory === 'WALKING_TOUR'} onPress={() => setTourCategory('WALKING_TOUR')} />
          </View>
          <View style={styles.optionRow}>
            <TextInput style={[styles.input, styles.halfInput]} value={maxSeats} onChangeText={setMaxSeats} placeholder="Max Seats" placeholderTextColor="#64748b" keyboardType="numeric" />
            <TextInput style={[styles.input, styles.halfInput]} value={price} onChangeText={setPrice} placeholder="Price in USD" placeholderTextColor="#64748b" keyboardType="decimal-pad" />
          </View>
          <TextInput style={styles.input} value={meetingPoint} onChangeText={setMeetingPoint} placeholder="Meeting Point / Harbor Pier" placeholderTextColor="#64748b" />
          <TextInput style={styles.input} value={departureTime} onChangeText={setDepartureTime} placeholder="Departure Time" placeholderTextColor="#64748b" />
          <TouchableOpacity style={styles.toggleRow} onPress={() => setWeatherSensitive((value) => !value)}><Text style={[styles.toggle, weatherSensitive && styles.toggleActive]}>{weatherSensitive ? 'ON' : 'OFF'}</Text><Text style={styles.toggleLabel}>Weather-sensitive departure</Text></TouchableOpacity>
          {tourMessage ? <Text style={styles.notice}>{tourMessage}</Text> : null}
          <TouchableOpacity style={[styles.primaryButton, publishing && styles.disabled]} onPress={handlePublishTour} disabled={publishing}><Text style={styles.primaryButtonText}>{publishing ? 'Publishing...' : 'Publish Departure'}</Text></TouchableOpacity>
        </View>
      </View>

      <View style={styles.weatherPanel}>
        <View><Text style={styles.eyebrowRed}>MARINE SAFETY CONTROL</Text><Text style={styles.sectionTitle}>Emergency Weather Disruption Broadcast</Text><Text style={styles.panelSubtitle}>Weather grounding cancels the selected active marine schedule and queues the CANCELLED_WEATHER CDC event.</Text></View>
        <View style={styles.weatherActions}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
            {marineTours.map((tour) => <SelectButton key={tour.id} label={tour.title} active={String(tour.id) === String(selectedWeatherTour)} onPress={() => setSelectedWeatherTour(String(tour.id))} />)}
          </ScrollView>
          <TouchableOpacity style={[styles.dangerButton, weatherBusy && styles.disabled]} onPress={handleWeatherGrounding} disabled={weatherBusy || !selectedTour}><Text style={styles.dangerText}>{weatherBusy ? 'Issuing Weather Grounding...' : 'Issue Marine Weather Grounding (Adverse Swell / Storm)'}</Text></TouchableOpacity>
          {weatherMessage ? <Text style={styles.notice}>{weatherMessage}</Text> : null}
          {marineTours.length === 0 ? <Text style={styles.emptyText}>No active marine excursions are available for weather controls.</Text> : null}
        </View>
      </View>
    </ScrollView>
  );
}

function Metric({ label, value, warning = false }) {
  return <View style={styles.metricCard}><Text style={styles.metricLabel}>{label}</Text><Text style={[styles.metricValue, warning && styles.warningValue]}>{value}</Text></View>;
}

function Cell({ children, header = false }) {
  return <View style={styles.tableCell}><Text style={[styles.cellText, header && styles.cellHeader]}>{children}</Text></View>;
}

function SelectButton({ label, active, onPress }) {
  return <TouchableOpacity style={[styles.selectButton, active && styles.selectButtonActive]} onPress={onPress}><Text style={[styles.selectText, active && styles.selectTextActive]}>{label}</Text></TouchableOpacity>;
}

const styles = StyleSheet.create({
  weatherControls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, backgroundColor: '#ffffff', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#e2e8f0' },
  weatherStormButton: { backgroundColor: '#dc2626', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11 },
  weatherRestoreButton: { backgroundColor: '#15803d', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11 },
  weatherControlText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  page: { width: '100%', maxWidth: 1280, alignSelf: 'center', padding: 22, gap: 16 },
  pageMobile: { padding: 12 },
  pageTablet: { paddingHorizontal: 16 },
  loginScreen: { flex: 1, justifyContent: 'center', backgroundColor: '#f8fafc', padding: 20 },
  loginCard: { width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 20, padding: 26, gap: 13, shadowColor: '#0f172a', shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  eyebrow: { color: '#0369a1', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  eyebrowRed: { color: '#b91c1c', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  loginTitle: { color: '#0f172a', fontSize: 24, fontWeight: '900' },
  loginSubtitle: { color: '#64748b', fontSize: 14, lineHeight: 21 },
  input: { width: '100%', backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 11, paddingHorizontal: 13, paddingVertical: 11, color: '#0f172a', fontSize: 14 },
  errorText: { color: '#b91c1c', fontSize: 13, fontWeight: '700' },
  topBar: { backgroundColor: '#0f172a', borderRadius: 18, padding: 18, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 },
  topTitle: { color: '#ffffff', fontSize: 22, fontWeight: '900', marginTop: 3 },
  topMeta: { color: '#cbd5e1', fontSize: 12, marginTop: 4 },
  topActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  refreshButton: { minHeight: 44, justifyContent: 'center', borderColor: '#64748b', borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  refreshText: { color: '#e2e8f0', fontSize: 12, fontWeight: '800' },
  signOutButton: { minHeight: 44, justifyContent: 'center', backgroundColor: '#ffffff', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  signOutText: { color: '#0f172a', fontSize: 12, fontWeight: '800' },
  notice: { color: '#0369a1', fontSize: 13, fontWeight: '700' },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metricCard: { flex: 1, minWidth: 210, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 16, padding: 16, gap: 7 },
  metricLabel: { color: '#64748b', fontSize: 12, fontWeight: '700' },
  metricValue: { color: '#0f172a', fontSize: 22, fontWeight: '900' },
  metricHint: { color: '#94a3b8', fontSize: 11 },
  warningValue: { color: '#b91c1c' },
  panelCard: { flex: 1, minWidth: 300, backgroundColor: '#ffffff', borderRadius: 18, padding: 18, borderWidth: 1, borderColor: '#e2e8f0', gap: 12 },
  panelCardMobile: { minWidth: 0, width: '100%' },
  panelHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sectionTitle: { color: '#0f172a', fontSize: 18, fontWeight: '900' },
  panelSubtitle: { color: '#64748b', fontSize: 13, lineHeight: 19, marginTop: 3 },
  counterPill: { color: '#075985', backgroundColor: '#e0f2fe', overflow: 'hidden', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6, fontSize: 12, fontWeight: '800' },
  table: { minWidth: 900 },
  tableHeader: { backgroundColor: '#f1f5f9', borderTopLeftRadius: 10, borderTopRightRadius: 10 },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#e2e8f0', alignItems: 'center' },
  tableCell: { width: 150, paddingHorizontal: 11, paddingVertical: 12 },
  cellText: { color: '#334155', fontSize: 12 },
  cellHeader: { color: '#0f172a', fontWeight: '900' },
  statusConfirmed: { color: '#15803d', fontSize: 12, fontWeight: '800' },
  emptyText: { color: '#64748b', fontSize: 13, paddingVertical: 8 },
  emptyState: { backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', padding: 14, gap: 4 },
  exportRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 4 },
  secondaryButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', borderRadius: 999, backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe', paddingHorizontal: 16, paddingVertical: 11 },
  secondaryButtonText: { color: '#0369a1', fontSize: 13, fontWeight: '800' },
  twoColumn: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 },
  twoColumnMobile: { flexDirection: 'column' },
  fleetRow: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 12, padding: 12, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  fleetInfo: { flex: 1, minWidth: 190, gap: 4 },
  fleetTitle: { color: '#0f172a', fontSize: 14, fontWeight: '800' },
  fleetMeta: { color: '#64748b', fontSize: 12 },
  capacityText: { color: '#0369a1', fontSize: 12, fontWeight: '800' },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  halfInput: { flex: 1, minWidth: 125 },
  selectButton: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 999, backgroundColor: '#f8fafc', paddingHorizontal: 13, paddingVertical: 8 },
  selectButtonActive: { backgroundColor: '#0284c7', borderColor: '#0284c7' },
  selectText: { color: '#334155', fontSize: 12, fontWeight: '700' },
  selectTextActive: { color: '#ffffff' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  toggle: { color: '#475569', backgroundColor: '#e2e8f0', borderRadius: 999, overflow: 'hidden', paddingHorizontal: 11, paddingVertical: 6, fontSize: 11, fontWeight: '900' },
  toggleActive: { color: '#ffffff', backgroundColor: '#0284c7' },
  primaryButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', backgroundColor: '#0284c7', borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12 },
  primaryButtonText: { color: '#ffffff', fontSize: 13, fontWeight: '900' },
  disabled: { opacity: 0.6 },
  weatherPanel: { backgroundColor: '#fff7f7', borderColor: '#fecaca', borderWidth: 1, borderRadius: 18, padding: 18, gap: 14 },
  weatherActions: { gap: 10 },
  dangerButton: { alignSelf: 'flex-start', backgroundColor: '#b91c1c', borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12 },
  dangerText: { color: '#ffffff', fontSize: 13, fontWeight: '900' },
});
