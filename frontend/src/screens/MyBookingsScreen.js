import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useAppState } from '../../App';
import DigitalPassModal from '../components/traveler/DigitalPassModal';
import WeatherRecoveryBanner from '../components/traveler/WeatherRecoveryBanner';
import { fetchTours, getWeatherStatus } from '../services/api';

const FILTERS = ['All Passes', 'Upcoming', 'Active', 'Completed', 'Cancelled'];
const CONFIRMED = ['confirmed', 'CONFIRMED'];
const COMPLETED = ['completed', 'COMPLETED'];
const REFUNDED = ['refunded', 'REFUNDED', 'cancelled', 'CANCELLED'];
const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=1200&q=85';

const statusOf = (booking) => String(booking?.status || '').toUpperCase();
const titleOf = (booking) => booking?.title || booking?.tour_title || booking?.tourTitle || 'Booked Excursion';
const dateOf = (booking) => {
  const value = booking?.created_at || booking?.createdAt;
  if (!value) return 'Date pending';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date pending' : date.toLocaleDateString();
};
const refOf = (booking) => booking?.booking_ref || booking?.booking_reference || booking?.bookingReference || 'EXC-TRV-20481';
const seatsOf = (booking) => booking?.seats || booking?.guest_count || booking?.guestCount || 1;
const isConfirmed = (booking) => CONFIRMED.includes(booking?.status);
const isMarinePass = (booking) => /boat|coast|cruise|marine|island_hopping/i.test(String(booking?.category || ''));

export default function MyBookingsScreen() {
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const isTablet = width >= 768 && width < 1024;
  const {
    bookings = [], location, formatPrice, disruption, setDisruption,
    rescheduleBookingToIndoor, refundBooking,
  } = useAppState();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All Passes');
  const [selectedPass, setSelectedPass] = useState(null);
  const [passModalVisible, setPassModalVisible] = useState(false);
  const [refundingId, setRefundingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [isDisrupted, setIsDisrupted] = useState(false);
  const [indoorTourId, setIndoorTourId] = useState(null);
  const [indoorScheduleId, setIndoorScheduleId] = useState(null);
  useEffect(() => {
    let active = true;
    const refresh = () => getWeatherStatus().then((result) => { if (active) setIsDisrupted(Boolean(result?.isDisrupted)); }).catch(() => {});
    refresh();
    const timer = setInterval(refresh, 5000);
    fetchTours().then((result) => {
      const items = result?.data?.items || result?.items || [];
      const museum = items.find((tour) => String(tour.title || '').toLowerCase().includes('napier') && tour.category === 'MUSEUM_INDOOR') || items.find((tour) => tour.category === 'MUSEUM_INDOOR');
      if (active && museum) {
        setIndoorTourId(museum.id);
        const schedule = (museum.schedules || []).find((item) => item.status === 'open' && Number(item.available_seats ?? item.availableSeats ?? 0) > 0);
        setIndoorScheduleId(schedule?.id || schedule?.schedule_id || null);
      }
    }).catch(() => {});
    return () => { active = false; clearInterval(timer); };
  }, []);

  const sortedBookings = useMemo(() => [...bookings].sort((a, b) => {
    const first = new Date(a.created_at || a.createdAt || 0).getTime();
    const second = new Date(b.created_at || b.createdAt || 0).getTime();
    return second - first;
  }), [bookings]);
  const activeBookings = sortedBookings.filter(isConfirmed);
  const primaryBooking = activeBookings[0] || null;
  const pastBookings = sortedBookings.filter((booking) => !isConfirmed(booking));
  const completedCount = sortedBookings.filter((booking) => COMPLETED.includes(booking.status)).length;
  const refundedCount = sortedBookings.filter((booking) => REFUNDED.includes(booking.status)).length;
  const upcomingCount = activeBookings.length;
  const hasOutdoorBooked = activeBookings.some((booking) => booking.weatherSuitability !== 'INDOOR');
  const matchingBookings = sortedBookings.filter((booking) => {
    const haystack = `${titleOf(booking)} ${refOf(booking)}`.toLowerCase();
    const matchesQuery = haystack.includes(query.trim().toLowerCase());
    const status = statusOf(booking);
    const matchesFilter = filter === 'All Passes' ||
      (filter === 'Upcoming' && CONFIRMED.includes(status)) ||
      (filter === 'Active' && CONFIRMED.includes(status)) ||
      (filter === 'Completed' && COMPLETED.includes(status)) ||
      (filter === 'Cancelled' && REFUNDED.includes(status));
    return matchesQuery && matchesFilter;
  });
  const visibleUpcomingPasses = matchingBookings.filter(isConfirmed);

  const openPass = (booking) => {
    setSelectedPass(booking);
    setPassModalVisible(true);
  };
  const openMap = (booking) => {
    if (typeof window === 'undefined') return;
    const lat = booking.lat ?? location?.lat;
    const lng = booking.lng ?? location?.lng;
    const destination = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
      ? `${lat},${lng}`
      : encodeURIComponent(booking.harbor_or_meeting_point || booking.harborSlip || `${titleOf(booking)} Main Entrance`);
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${destination}`, '_blank', 'noopener,noreferrer');
  };
  const handleRefund = async (booking) => {
    setRefundingId(booking.id);
    setNotice('');
    try {
      await refundBooking(booking.id);
      setNotice('Your pass was refunded successfully.');
    } catch (error) {
      setNotice(error?.message || 'The refund could not be completed. Please try again.');
    } finally {
      setRefundingId(null);
    }
  };
  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.page, isMobile && styles.pageMobile, isTablet && styles.pageTablet]}>
      <View style={styles.walletHeader}>
        <View style={styles.walletTitleBlock}>
          <Text style={styles.walletIcon}>WALLET</Text>
          <View style={styles.walletHeadingGroup}>
            <Text style={styles.walletTitle}>Your Travel Wallet</Text>
            <Text style={styles.walletSubtitle}>{upcomingCount} upcoming experience · {sortedBookings.length} total passes</Text>
          </View>
        </View>
        <View style={[styles.searchRow, isMobile && styles.searchRowMobile]}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => {}}
            placeholder="Search your passes by name or booking ID..."
            placeholderTextColor="#94a3b8"
            style={styles.searchInput}
          />
          <TouchableOpacity style={styles.findButton} onPress={() => {}}>
            <Text style={styles.findButtonText}>Find Passes</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.filterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterList}>
          {FILTERS.map((item) => (
            <TouchableOpacity key={item} onPress={() => setFilter(item)} style={[styles.filterPill, filter === item && styles.filterPillActive]}>
              <Text style={[styles.filterText, filter === item && styles.filterTextActive]}>{item}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <View style={styles.sortPill}><Text style={styles.sortText}>Newest First</Text></View>
      </View>

      <View style={styles.weatherNotice}>
        <View style={styles.weatherCopy}>
          <Text style={styles.infoMark}>i</Text>
          <View style={styles.weatherTextGroup}>
            <Text style={styles.weatherTitle}>Weather-aware booking protection</Text>
            <Text style={styles.weatherBody}>If weather disrupts your experience, you can reschedule or request a refund.</Text>
          </View>
        </View>
        <View style={styles.weatherLinks}>
          <Text style={styles.weatherLink}>How it works -&gt;</Text>
          <Text style={styles.weatherLink}>View policy -&gt;</Text>
        </View>
      </View>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {disruption && hasOutdoorBooked && primaryBooking ? (
        <WeatherRecoveryBanner
          disruption={disruption}
          activePass={primaryBooking}
          onRescheduleSuccess={async (request) => {
            const updated = await rescheduleBookingToIndoor(primaryBooking.id, request);
            setSelectedPass(updated);
            setPassModalVisible(true);
            setDisruption(null);
          }}
          onRefundSuccess={async () => {
            await refundBooking(primaryBooking.id);
            setDisruption(null);
          }}
        />
      ) : null}

      <View style={[styles.contentGrid, isMobile && styles.contentGridMobile]}>
        <View style={[styles.primaryColumn, isMobile && styles.primaryColumnMobile]}>
          {visibleUpcomingPasses.length > 0 ? visibleUpcomingPasses.map((pass) => (
            <View key={pass.id || refOf(pass)} style={[styles.ticketCard, isMobile && styles.ticketCardMobile]}>
              <View style={styles.ticketMain}>
                <View style={styles.imageWrap}>
                  <Image source={{ uri: pass.image_url || pass.imageUrl || FALLBACK_IMAGE }} style={styles.ticketImage} />
                  <Text style={styles.upcomingBadge}>UPCOMING</Text>
                  <Text style={isDisrupted && isMarinePass(pass) ? styles.alertBadge : styles.confirmedBadge}>{isDisrupted && isMarinePass(pass) ? 'Weather Alert' : 'Confirmed'}</Text>
                </View>
                <Text style={styles.ticketTitle}>{titleOf(pass)}</Text>
                <Text style={styles.ticketSubtitle}>{pass.category || 'Sightseeing Tour'} - Verified Admission Pass</Text>
                {isDisrupted && isMarinePass(pass) ? <View style={styles.passWeatherAlert}>
                  <Text style={styles.passWeatherText}>WEATHER ALERT: Excursion grounded due to rough seas/rain. Instant Swap to Indoor Museum available or request full 100% refund.</Text>
                  <View style={styles.passWeatherActions}>
                    <TouchableOpacity style={styles.swapButton} disabled={!indoorTourId || !indoorScheduleId} onPress={async () => { try { await rescheduleBookingToIndoor(pass.id, { newTourId: indoorTourId, slot: indoorScheduleId }); setNotice('Your pass was swapped to the Napier Museum Walk.'); } catch (error) { setNotice(error?.message || 'The indoor swap could not be completed.'); } }}><Text style={styles.recoveryButtonText}>Instant Swap: Napier Museum Walk</Text></TouchableOpacity>
                    <TouchableOpacity style={styles.refundButton} onPress={() => handleRefund(pass)}><Text style={styles.recoveryButtonText}>Claim Instant Refund</Text></TouchableOpacity>
                  </View>
                </View> : !isDisrupted && isMarinePass(pass) ? <Text style={styles.clearWeatherBadge}>Weather Clear - On Schedule</Text> : null}

                <View style={styles.metadataGrid}>
                  <Meta label="Booking ID" value={refOf(pass)} />
                  <Meta label="Date" value={dateOf(pass)} />
                  <Meta label="Departure" value={pass.slot || pass.slotLabel || pass.departure_time || '10:30 AM'} />
                  <Meta label="Party" value={`${seatsOf(pass)} ${Number(seatsOf(pass)) === 1 ? 'Traveler' : 'Travelers'}`} />
                  <Meta label="Meeting Point" value={pass.harbor_or_meeting_point || pass.harborSlip || `${titleOf(pass)} Main Entrance`} />
                  <Meta label="Status" value="Confirmed and verified" />
                </View>

                <View style={styles.ticketFooter}>
                  <View style={styles.guideStatus}>
                    <Text style={styles.guideTitle}>{pass.is_guided || pass.isGuided ? 'Guide confirmed' : 'Self-Guided Admission Pass'}</Text>
                    {pass.is_guided || pass.isGuided ? <Text style={styles.guideSub}>{pass.guide_name || pass.guideName || 'Your guide is assigned'}</Text> : null}
                  </View>
                  <View style={styles.footerActions}>
                    <TouchableOpacity onPress={() => openMap(pass)}><Text style={styles.linkButton}>View on Map</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => handleRefund(pass)} disabled={refundingId === pass.id}>
                      <Text style={styles.refundLink}>{refundingId === pass.id ? 'Processing...' : 'Cancel and Refund'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>

              <View style={styles.digitalPass}>
                <Text style={styles.digitalTitle}>Digital Boarding Pass</Text>
                <Image
                  source={{ uri: `https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(pass.hmac_token || pass.hmacToken || refOf(pass))}` }}
                  style={styles.qrImage}
                />
                <Text style={styles.offlineReady}>Offline verification ready</Text>
                <TouchableOpacity style={styles.viewPassButton} onPress={() => openPass(pass)}>
                  <Text style={styles.viewPassText}>View Full Pass -&gt;</Text>
                </TouchableOpacity>
              </View>
            </View>
          )) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No Active Passes Today</Text>
              <Text style={styles.emptyBody}>Explore Sights and Tours to book your next excursion.</Text>
            </View>
          )}

          <View style={styles.pastSection}>
            <Text style={styles.sectionTitle}>Past Experiences</Text>
            {matchingBookings.filter((booking) => !isConfirmed(booking)).length === 0 ? (
              <Text style={styles.noPastText}>{pastBookings.length ? 'No passes match your current search or filter.' : 'Completed and refunded passes will appear here.'}</Text>
            ) : matchingBookings.filter((booking) => !isConfirmed(booking)).map((booking) => (
              <View key={booking.id || refOf(booking)} style={styles.pastCard}>
                <Image source={{ uri: booking.image_url || booking.imageUrl || FALLBACK_IMAGE }} style={styles.pastImage} />
                <View style={styles.pastInfo}>
                  <Text style={styles.pastTitle}>{titleOf(booking)}</Text>
                  <Text style={styles.pastDate}>{dateOf(booking)}</Text>
                  <Text style={[styles.pastStatus, COMPLETED.includes(statusOf(booking)) ? styles.statusComplete : styles.statusRefunded]}>{statusOf(booking) === 'COMPLETED' ? 'Completed' : statusOf(booking) === 'REFUNDED' || statusOf(booking) === 'CANCELLED' ? 'Refunded' : statusOf(booking)}</Text>
                </View>
                <TouchableOpacity style={styles.pastDetailsButton} onPress={() => openPass(booking)}>
                  <Text style={styles.pastDetailsText}>View Details -&gt;</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </View>

        <View style={[styles.sidebar, isMobile && styles.sidebarMobile]}>
          <View style={styles.widget}>
            <Text style={styles.widgetTitle}>Pass at a glance</Text>
            <Counter label="Total Passes" value={sortedBookings.length} />
            <Counter label="Upcoming" value={upcomingCount} />
            <Counter label="Completed / Refunded" value={completedCount + refundedCount} />
          </View>
          <View style={[styles.widget, styles.helpWidget]}>
            <Text style={styles.widgetTitle}>Need help?</Text>
            <Text style={styles.widgetBody}>Our customer support team is here for you 24/7.</Text>
            <TouchableOpacity style={styles.supportButton} onPress={() => {}}><Text style={styles.supportText}>Contact Support -&gt;</Text></TouchableOpacity>
          </View>
          <View style={[styles.widget, styles.stepsWidget]}>
            <Text style={styles.widgetTitle}>Your next steps</Text>
            <Text style={styles.stepText}>Arrive 15 minutes before departure</Text>
            <Text style={styles.stepText}>Keep your QR pass ready</Text>
            <Text style={styles.stepText}>Meet at {primaryBooking?.harbor_or_meeting_point || primaryBooking?.harborSlip || 'venue entrance'}</Text>
          </View>
        </View>
      </View>

      <DigitalPassModal visible={passModalVisible} pass={selectedPass} onClose={() => setPassModalVisible(false)} />
    </ScrollView>
  );
}

function Meta({ label, value }) {
  return <View style={styles.metaItem}><Text style={styles.metaLabel}>{label}</Text><Text style={styles.metaValue} numberOfLines={2}>{value}</Text></View>;
}

function Counter({ label, value }) {
  return <View style={styles.counterRow}><Text style={styles.counterValue}>{value}</Text><Text style={styles.counterLabel}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  page: { width: '100%', maxWidth: 1248, alignSelf: 'center', padding: 24, gap: 14 },
  pageMobile: { padding: 12 },
  pageTablet: { paddingHorizontal: 16 },
  walletHeader: { backgroundColor: '#0f172a', borderRadius: 16, padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' },
  walletTitleBlock: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  walletIcon: { color: '#38bdf8', fontSize: 15, fontWeight: '900', borderWidth: 2, borderColor: '#0284c7', borderRadius: 10, padding: 9 },
  walletHeadingGroup: { gap: 2 },
  walletTitle: { color: '#ffffff', fontSize: 18, fontWeight: '800' },
  walletSubtitle: { color: '#94a3b8', fontSize: 13 },
  searchRow: { flexDirection: 'row', flex: 1, minWidth: 300, gap: 10 },
  searchRowMobile: { width: '100%', flexBasis: '100%', minWidth: 0 },
  searchInput: { flex: 1, minWidth: 120, backgroundColor: '#1e293b', borderColor: '#334155', borderWidth: 1, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, color: '#ffffff', fontSize: 14 },
  findButton: { minHeight: 44, backgroundColor: '#0284c7', borderRadius: 12, paddingHorizontal: 20, justifyContent: 'center' },
  findButtonText: { color: '#ffffff', fontWeight: '800', fontSize: 14 },
  filterBar: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 16, padding: 9, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  filterList: { flexDirection: 'row', gap: 8 },
  filterPill: { minHeight: 44, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: '#dbeafe', backgroundColor: '#f8fafc', paddingHorizontal: 16, paddingVertical: 9 },
  filterPillActive: { backgroundColor: '#0284c7', borderColor: '#0284c7' },
  filterText: { color: '#0f172a', fontSize: 13, fontWeight: '700' },
  filterTextActive: { color: '#ffffff' },
  sortPill: { borderRadius: 999, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#dbeafe', paddingHorizontal: 16, paddingVertical: 9 },
  sortText: { color: '#0f172a', fontSize: 13, fontWeight: '700' },
  weatherNotice: { backgroundColor: '#e0f2fe', borderColor: '#bae6fd', borderWidth: 1, borderRadius: 12, padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  weatherCopy: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 260 },
  infoMark: { width: 30, height: 30, borderRadius: 999, textAlign: 'center', textAlignVertical: 'center', color: '#ffffff', backgroundColor: '#0284c7', overflow: 'hidden', fontWeight: '900', fontSize: 20 },
  weatherTextGroup: { gap: 2, flex: 1 },
  weatherTitle: { color: '#0f172a', fontSize: 14, fontWeight: '800' },
  weatherBody: { color: '#334155', fontSize: 13 },
  weatherLinks: { flexDirection: 'row', gap: 16 },
  weatherLink: { color: '#0369a1', fontSize: 13, fontWeight: '800' },
  notice: { color: '#0369a1', fontWeight: '700', paddingHorizontal: 4 },
  contentGrid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 },
  contentGridMobile: { flexDirection: 'column' },
  primaryColumn: { flex: 2, minWidth: 330, gap: 18 },
  primaryColumnMobile: { width: '100%', minWidth: 0 },
  sidebar: { flex: 1, minWidth: 250, gap: 14 },
  sidebarMobile: { width: '100%', minWidth: 0 },
  ticketCard: { backgroundColor: '#ffffff', borderRadius: 18, borderWidth: 1, borderColor: '#e2e8f0', padding: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 14, shadowColor: '#0f172a', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 7 }, elevation: 3 },
  ticketCardMobile: { flexDirection: 'column' },
  ticketMain: { flex: 1.7, minWidth: 280, gap: 9 },
  imageWrap: { height: 200, position: 'relative', borderRadius: 12, overflow: 'hidden', backgroundColor: '#e0f2fe' },
  ticketImage: { width: '100%', height: '100%' },
  upcomingBadge: { position: 'absolute', top: 12, left: 12, backgroundColor: '#0284c7', borderRadius: 999, color: '#ffffff', paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden', fontSize: 12, fontWeight: '900' },
  confirmedBadge: { position: 'absolute', top: 12, right: 12, backgroundColor: '#dcfce7', borderRadius: 999, color: '#166534', paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden', fontSize: 12, fontWeight: '900' },
  alertBadge: { position: 'absolute', top: 12, right: 12, backgroundColor: '#fee2e2', borderRadius: 999, color: '#991b1b', paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden', fontSize: 12, fontWeight: '900' },
  passWeatherAlert: { backgroundColor: '#fef2f2', borderColor: '#fca5a5', borderWidth: 1, borderRadius: 12, padding: 12, gap: 10 },
  passWeatherText: { color: '#991b1b', fontSize: 13, fontWeight: '800', lineHeight: 19 },
  passWeatherActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swapButton: { backgroundColor: '#0369a1', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  refundButton: { backgroundColor: '#b91c1c', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  recoveryButtonText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  clearWeatherBadge: { alignSelf: 'flex-start', color: '#166534', backgroundColor: '#dcfce7', overflow: 'hidden', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, fontSize: 12, fontWeight: '800' },
  ticketTitle: { fontSize: 22, lineHeight: 28, color: '#0f172a', fontWeight: '900', marginTop: 2 },
  ticketSubtitle: { color: '#64748b', fontSize: 14 },
  metadataGrid: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', padding: 12, gap: 12, marginTop: 3 },
  metaItem: { flexBasis: '30%', flexGrow: 1, minWidth: 120, gap: 3 },
  metaLabel: { color: '#64748b', fontSize: 11, fontWeight: '700' },
  metaValue: { color: '#0f172a', fontSize: 13, fontWeight: '800' },
  ticketFooter: { borderTopWidth: 1, borderTopColor: '#e2e8f0', paddingTop: 12, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  guideStatus: { gap: 3 },
  guideTitle: { color: '#0f172a', fontSize: 13, fontWeight: '800' },
  guideSub: { color: '#15803d', fontSize: 12, fontWeight: '700' },
  footerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  linkButton: { color: '#0369a1', fontSize: 13, fontWeight: '800' },
  refundLink: { color: '#dc2626', fontSize: 13, fontWeight: '800' },
  digitalPass: { flex: 1, minWidth: 210, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', padding: 16, gap: 10 },
  digitalTitle: { color: '#0f172a', fontSize: 16, fontWeight: '900', textAlign: 'center' },
  qrImage: { width: 140, height: 140, marginVertical: 2 },
  offlineReady: { color: '#15803d', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  viewPassButton: { width: '100%', backgroundColor: '#0284c7', borderRadius: 999, paddingVertical: 12, alignItems: 'center' },
  viewPassText: { color: '#ffffff', fontSize: 14, fontWeight: '900' },
  widget: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 18, padding: 16, gap: 10, shadowColor: '#0f172a', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 2 },
  widgetTitle: { color: '#0f172a', fontSize: 17, fontWeight: '900', marginBottom: 2 },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 1, borderTopColor: '#e2e8f0', paddingTop: 9 },
  counterValue: { color: '#0f172a', fontSize: 20, fontWeight: '900', minWidth: 28 },
  counterLabel: { color: '#334155', fontSize: 13, flex: 1 },
  helpWidget: { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' },
  widgetBody: { color: '#334155', fontSize: 13, lineHeight: 19 },
  supportButton: { borderColor: '#93c5fd', borderWidth: 1, borderRadius: 999, paddingVertical: 9, alignItems: 'center', backgroundColor: '#ffffff' },
  supportText: { color: '#0369a1', fontSize: 13, fontWeight: '800' },
  stepsWidget: { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' },
  stepText: { color: '#334155', fontSize: 13, lineHeight: 20 },
  emptyCard: { backgroundColor: '#ffffff', borderRadius: 18, borderWidth: 1, borderColor: '#e2e8f0', padding: 32, alignItems: 'center', gap: 8 },
  emptyTitle: { color: '#0f172a', fontSize: 18, fontWeight: '900' },
  emptyBody: { color: '#64748b', fontSize: 14, textAlign: 'center' },
  pastSection: { gap: 12 },
  sectionTitle: { color: '#0f172a', fontSize: 18, fontWeight: '900' },
  noPastText: { color: '#64748b', fontSize: 13, paddingVertical: 12 },
  pastCard: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 18, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' },
  pastImage: { width: 150, height: 84, borderRadius: 12, backgroundColor: '#e0f2fe' },
  pastInfo: { flex: 1, minWidth: 140, gap: 5 },
  pastTitle: { color: '#0f172a', fontSize: 16, fontWeight: '900' },
  pastDate: { color: '#64748b', fontSize: 13 },
  pastStatus: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden', fontSize: 11, fontWeight: '800' },
  statusComplete: { backgroundColor: '#dcfce7', color: '#166534' },
  statusRefunded: { backgroundColor: '#fee2e2', color: '#991b1b' },
  pastDetailsButton: { borderColor: '#93c5fd', borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  pastDetailsText: { color: '#0369a1', fontSize: 13, fontWeight: '800' },
});
