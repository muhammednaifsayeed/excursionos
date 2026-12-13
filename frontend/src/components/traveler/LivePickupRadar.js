import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import api, { fallbackApi } from '../../services/api';

const INITIAL_MESSAGES = [];
const isConfirmedBooking = (booking) =>
  ['confirmed', 'CONFIRMED'].includes(booking?.status);

export default function LivePickupRadar({ activeBooking: propBooking, userLocation }) {
  const [guideArrived, setGuideArrived] = useState(true);
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [draft, setDraft] = useState('');
  const [audioLaunched, setAudioLaunched] = useState(false);
  const [activeBooking, setActiveBooking] = useState(() => {
    try {
      const stored = typeof window !== 'undefined' && window.localStorage
        ? JSON.parse(window.localStorage.getItem('excursion_active_booking'))
        : null;
      if (isConfirmedBooking(stored)) return stored;
      return isConfirmedBooking(propBooking) ? propBooking : null;
    } catch {
      return isConfirmedBooking(propBooking) ? propBooking : null;
    }
  });

  useEffect(() => {
    if (isConfirmedBooking(propBooking)) {
      setActiveBooking(propBooking);
      return;
    }
    try {
      const stored = typeof window !== 'undefined' && window.localStorage
        ? JSON.parse(window.localStorage.getItem('excursion_active_booking'))
        : null;
      setActiveBooking(isConfirmedBooking(stored) ? stored : null);
    } catch {
      setActiveBooking(null);
    }
  }, [propBooking]);

  const syncBookingRows = (rows) => {
    if (!Array.isArray(rows)) return;
    const confirmed = rows.find(isConfirmedBooking) || null;
    setActiveBooking(confirmed);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem('excursion_all_bookings', JSON.stringify(rows));
      if (confirmed) window.localStorage.setItem('excursion_active_booking', JSON.stringify(confirmed));
      else window.localStorage.removeItem('excursion_active_booking');
    }
  };

  useEffect(() => {
    let mounted = true;
    const loadPersisted = async () => {
      try {
        const res = await api.get('/bookings');
        const rows = res?.data?.data || res?.data || [];
        if (mounted && Array.isArray(rows)) return syncBookingRows(rows);
      } catch {
        try {
          const res = await fallbackApi.get('/bookings');
          const rows = res?.data?.data || res?.data || [];
          if (mounted && Array.isArray(rows)) syncBookingRows(rows);
        } catch {}
      }
    };
    loadPersisted();
    return () => {
      mounted = false;
    };
  }, []);

  if (!isConfirmedBooking(activeBooking)) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyTitle}>No Active Passes Today</Text>
        <Text style={styles.emptySubtitle}>
          Your previous booking was successfully refunded. Explore &apos;Sights &amp; Tours&apos; to book your next excursion.
        </Text>
      </View>
    );
  }

  const category = String(activeBooking.category || '').toLowerCase();
  const title = String(
    activeBooking.title || activeBooking.tour_title || activeBooking.tourTitle || ''
  ).toLowerCase();
  const isBoatTour = Boolean(
    category.includes('boat') ||
    title.includes('cruise') ||
    title.includes('safari') ||
    title.includes('catamaran')
  );

  const targetLat = activeBooking.lat ?? 8.558;
  const targetLng = activeBooking.lng ?? 76.881;

  if (!isBoatTour) {
    return (
      <View style={styles.card}>
        <Text style={styles.eyebrow}>ADMISSION &amp; ARRIVAL</Text>
        <Text style={styles.title}>Venue Arrival &amp; Admission Guide</Text>
        <Text style={styles.entranceText}>
          Venue: {activeBooking.title || activeBooking.tour_title || activeBooking.tourTitle}
        </Text>
        <Text style={styles.entranceText}>
          Departure / Slot: {activeBooking.slot || activeBooking.slotLabel || 'Open Admission Today'}
        </Text>

        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.navBtn}
            onPress={() => {
              if (typeof window !== 'undefined') {
                window.open(
                  `https://www.google.com/maps/dir/?api=1&destination=${targetLat},${targetLng}&travelmode=driving`,
                  '_blank'
                );
              }
            }}
          >
            <Text style={styles.navBtnText}>
              Navigate to Entrance Gate
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.audioBtn}
            onPress={() => setAudioLaunched((v) => !v)}
          >
            <Text style={styles.audioBtnText}>
              {audioLaunched ? 'Audio Guide Playing' : 'Play Digital Audio Guide'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.badgesRow}>
          <Text style={styles.infoBadge}>Verified Admission Pass - Valid All Day</Text>
          <Text style={styles.infoBadge}>Mobile QR Accepted at Turnstile</Text>
        </View>
      </View>
    );
  }

  const handleSend = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setMessages((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        sender: 'You',
        role: 'Explorer',
        text: trimmed,
        time: 'Just now',
      },
    ]);
    setDraft('');
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.eyebrow}>LIVE HARBOR MEETUP</Text>
          <Text style={styles.title}>Active Meetup Radar &amp; Group Channel</Text>
        </View>

        <TouchableOpacity
          onPress={() => setGuideArrived((v) => !v)}
          style={[
            styles.beaconPill,
            guideArrived ? styles.beaconArrived : styles.beaconEnRoute,
          ]}
        >
          <Text style={styles.beaconText}>
            {guideArrived
              ? 'Guide: Arrived at Pier 4'
              : 'Guide: En Route (2 mins)'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.splitRow}>
        {/* Radar Visual */}
        <View style={styles.radarBox}>
          <View style={styles.radarOuterRing}>
            <View style={styles.radarInnerRing}>
              <View style={styles.targetPin}>
                <Text style={styles.pinLabel}>
                  {activeBooking.tourTitle || activeBooking.title} Meetup Pin
                </Text>
              </View>
            </View>
            <View style={styles.userPin}>
              <Text style={styles.userPinText}>You</Text>
            </View>
            <View style={styles.peerPin}>
              <Text style={styles.peerPinText}>4 Mesh Peers</Text>
            </View>
          </View>

          <View style={styles.coordsRow}>
            <Text style={styles.coordText}>
              You: {Number(userLocation?.lat ?? 8.558).toFixed(4)}° N,{' '}
              {Number(userLocation?.lng ?? 76.881).toFixed(4)}° E
            </Text>
            <Text style={styles.coordText}>
              Target: {Number(targetLat).toFixed(4)}° N, {Number(targetLng).toFixed(4)}° E
            </Text>
          </View>
          <View style={styles.routePill}>
            <Text style={styles.routeText}>350m - approximately 4 minutes walking</Text>
          </View>
        </View>

        {/* Group Safety Mesh & Chat */}
        <View style={styles.meshBox}>
          <View style={styles.meshHeader}>
            <Text style={styles.meshTitle}>Group Safety Mesh &amp; Chat</Text>
            <Text style={styles.meshBadge}>Mutual Beacon Active</Text>
          </View>

          <View style={styles.chatList}>
            {messages.map((msg) => (
              <View key={msg.id} style={styles.chatBubble}>
                <View style={styles.chatMeta}>
                  <Text style={styles.chatSender}>
                    {msg.sender} · {msg.role}
                  </Text>
                  <Text style={styles.chatTime}>{msg.time}</Text>
                </View>
                <Text style={styles.chatBody}>{msg.text}</Text>
              </View>
            ))}
          </View>

          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder="Broadcast to tour group..."
              placeholderTextColor="#94a3b8"
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={handleSend}
            />
            <TouchableOpacity style={styles.sendBtn} onPress={handleSend}>
              <Text style={styles.sendBtnText}>Send</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 10,
  },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a', textAlign: 'center' },
  emptySubtitle: { fontSize: 14, color: '#64748b', textAlign: 'center', lineHeight: 21 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0284c7',
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0f172a',
  },
  beaconPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  beaconArrived: {
    backgroundColor: '#f0fdf4',
    borderColor: '#86efac',
  },
  beaconEnRoute: {
    backgroundColor: '#fefce8',
    borderColor: '#fde047',
  },
  beaconText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0f172a',
  },
  splitRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  radarBox: {
    flex: 1,
    minWidth: 280,
    backgroundColor: '#0f172a',
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    gap: 10,
  },
  radarOuterRing: {
    width: 210,
    height: 210,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#0284c7',
    backgroundColor: 'rgba(14, 165, 233, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  radarInnerRing: {
    width: 118,
    height: 118,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetPin: {
    alignItems: 'center',
  },
  pinLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#e0f2fe',
    marginTop: 2,
  },
  userPin: {
    position: 'absolute',
    bottom: 24,
    left: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0284c7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  userPinText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  peerPin: {
    position: 'absolute',
    top: 20,
    right: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderColor: '#38bdf8',
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  peerPinText: {
    color: '#bae6fd',
    fontSize: 10,
    fontWeight: '600',
  },
  coordsRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  coordText: {
    fontSize: 11,
    color: '#94a3b8',
    fontFamily: 'monospace',
  },
  routePill: {
    backgroundColor: '#1e293b',
    borderColor: '#38bdf8',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  routeText: {
    color: '#e0f2fe',
    fontSize: 12,
    fontWeight: '700',
  },
  meshBox: {
    flex: 1.2,
    minWidth: 280,
    backgroundColor: '#f8fafc',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'space-between',
    gap: 10,
  },
  meshHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  meshTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
  },
  meshBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0f766e',
    backgroundColor: '#ccfbf1',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  chatList: {
    gap: 8,
  },
  chatBubble: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  chatMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  chatSender: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0284c7',
  },
  chatTime: {
    fontSize: 10,
    color: '#94a3b8',
  },
  chatBody: {
    fontSize: 13,
    color: '#334155',
    lineHeight: 18,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0f172a',
  },
  sendBtn: {
    backgroundColor: '#0284c7',
    paddingHorizontal: 16,
    borderRadius: 10,
    justifyContent: 'center',
  },
  sendBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyStateText: {
    fontSize: 13,
    color: '#64748b',
    fontWeight: '600',
    textAlign: 'center',
    paddingVertical: 12,
  },
  entranceText: {
    fontSize: 13,
    color: '#334155',
    fontWeight: '500',
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  navBtn: {
    backgroundColor: '#0284c7',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  navBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  audioBtn: {
    backgroundColor: '#0f172a',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  audioBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  infoBadge: {
    backgroundColor: '#f8fafc',
    borderColor: '#cbd5e1',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
});
