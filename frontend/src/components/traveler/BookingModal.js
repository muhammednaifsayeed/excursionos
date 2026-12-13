import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';

function formatSlotLabel(isoString) {
  try {
    const d = new Date(isoString);
    const day = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return `${day} · ${time}`;
  } catch {
    return isoString;
  }
}

export default function BookingModal({
  visible,
  tour,
  user,
  formatPrice,
  onClose,
  onConfirmBooking,
  submitting = false,
}) {
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const slots = useMemo(() => {
    if (tour?.schedules && tour.schedules.length > 0) {
      return tour.schedules.map((s) => ({
        id: s.id,
        label: `${formatSlotLabel(s.departure_time)} (${s.available_seats} seats)`,
        availableSeats: s.available_seats,
      }));
    }
    return [
      { id: 'slot-today-2pm', label: 'Today · 2:00 PM', availableSeats: tour?.available_seats || 12 },
      { id: 'slot-today-5pm', label: 'Today · 5:00 PM', availableSeats: tour?.available_seats || 12 },
      { id: 'slot-tomorrow-10am', label: 'Tomorrow · 10:00 AM', availableSeats: tour?.available_seats || 12 },
    ];
  }, [tour]);

  const [guestCount, setGuestCount] = useState(1);
  const [selectedSlot, setSelectedSlot] = useState(slots[0]);
  const [passengerName, setPassengerName] = useState(user?.userName || 'Traveler');
  const [passengerEmail, setPassengerEmail] = useState(user?.userEmail || 'traveler@excursionos.io');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (visible) {
      setGuestCount(1);
      setSelectedSlot(slots[0]);
      setPassengerName(user?.userName || 'Traveler');
      setPassengerEmail(user?.userEmail || 'traveler@excursionos.io');
      setErrorMsg('');
    }
  }, [visible, tour?.id, user?.userName, user?.userEmail, slots]);

  if (!tour) return null;

  const maxSeats = Math.max(
    1,
    selectedSlot?.availableSeats ?? tour.available_seats ?? tour.max_capacity ?? 12
  );
  const unitCents = tour.price_cents || 1500;
  const totalCents = unitCents * guestCount;
  const unitPriceFormatted = formatPrice
    ? formatPrice(unitCents)
    : `$${(unitCents / 100).toFixed(2)}`;
  const totalPriceFormatted = formatPrice
    ? formatPrice(totalCents)
    : `$${(totalCents / 100).toFixed(2)}`;

  const handleCheckout = async () => {
    if (!passengerName.trim() || !passengerEmail.trim()) {
      setErrorMsg('Please enter primary passenger name and email.');
      return;
    }
    setErrorMsg('');
    try {
      await onConfirmBooking({
        tour,
        scheduleId: selectedSlot?.id,
        guestCount,
        selectedSlot: selectedSlot?.label || 'Next Departure',
        passengerName: passengerName.trim(),
        passengerEmail: passengerEmail.trim(),
        totalCents,
      });
    } catch (error) {
      setErrorMsg(error?.message || 'Booking could not be confirmed. Please retry.');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.modalCard, isMobile && styles.mobileModalCard]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>
            <View style={styles.headerRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.eyebrow}>CHECKOUT · {unitPriceFormatted} / GUEST</Text>
                <Text style={styles.title}>{tour.title}</Text>
                <Text style={styles.subLocation}>
        {tour.harbor_or_meeting_point || tour.location}
                </Text>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Text style={styles.closeText}>Close</Text>
              </TouchableOpacity>
            </View>

        {/* Guest Stepper */}
            <View style={styles.sectionBox}>
              <Text style={styles.sectionLabel}>Guests</Text>
              <View style={styles.stepperRow}>
                <View style={styles.stepperControls}>
                  <TouchableOpacity
                    style={[styles.stepBtn, guestCount <= 1 && styles.stepBtnDisabled]}
                    onPress={() => setGuestCount((c) => Math.max(1, c - 1))}
                    disabled={guestCount <= 1}
                  >
                    <Text style={styles.stepBtnText}>−</Text>
                  </TouchableOpacity>
                  <Text style={styles.guestCountText}>
        {guestCount} {guestCount === 1 ? 'Guest' : 'Guests'}
                  </Text>
                  <TouchableOpacity
                    style={[
                      styles.stepBtn,
                      guestCount >= maxSeats && styles.stepBtnDisabled,
                    ]}
                    onPress={() => setGuestCount((c) => Math.min(maxSeats, c + 1))}
                    disabled={guestCount >= maxSeats}
                  >
                    <Text style={styles.stepBtnText}>+</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.unitCalc}>
        {unitPriceFormatted} × {guestCount}
                </Text>
              </View>
            </View>

        {/* Dynamic Departure Slots */}
            <View style={styles.sectionBox}>
              <Text style={styles.sectionLabel}>Departure Slot</Text>
              <View style={styles.slotsCol}>
        {slots.map((slot) => {
                  const active = selectedSlot?.id === slot.id;
                  return (
                    <TouchableOpacity
                      key={slot.id}
                      style={[styles.slotPill, active && styles.slotPillActive]}
                      onPress={() => setSelectedSlot(slot)}
                    >
                      <Text style={[styles.slotText, active && styles.slotTextActive]}>
        {slot.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

        {/* Primary Passenger Details */}
            <View style={styles.sectionBox}>
              <Text style={styles.sectionLabel}>Passenger Info</Text>
              <TextInput
                style={styles.input}
                placeholder="Passenger Full Name"
                placeholderTextColor="#94a3b8"
                value={passengerName}
                onChangeText={setPassengerName}
              />
              <TextInput
                style={styles.input}
                placeholder="Email for Digital Pass"
                placeholderTextColor="#94a3b8"
                value={passengerEmail}
                onChangeText={setPassengerEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>

        {/* Summary */}
            <View style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalValue}>{totalPriceFormatted}</Text>
              </View>
            </View>

        {Boolean(errorMsg) && <Text style={styles.errorText}>{errorMsg}</Text>}

            <TouchableOpacity
              style={[styles.payBtn, submitting && { opacity: 0.65 }]}
              onPress={handleCheckout}
              disabled={submitting}
              activeOpacity={0.85}
            >
              <Text style={styles.payBtnText}>
        {submitting
                  ? 'Issuing Pass...'
                  : ` Pay ${totalPriceFormatted} & Generate Digital Pass`}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '90%',
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  mobileModalCard: { width: '94%' },
  scrollBody: {
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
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
    marginTop: 2,
  },
  subLocation: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  sectionBox: {
    gap: 7,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  stepperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    padding: 10,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#0284c7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnDisabled: {
    backgroundColor: '#cbd5e1',
  },
  stepBtnText: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 20,
  },
  guestCountText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
    minWidth: 72,
    textAlign: 'center',
  },
  unitCalc: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748b',
  },
  slotsCol: {
    gap: 6,
  },
  slotPill: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  slotPillActive: {
    backgroundColor: '#e0f2fe',
    borderColor: '#0284c7',
  },
  slotText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  slotTextActive: {
    color: '#0369a1',
    fontWeight: '800',
  },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: '#0f172a',
  },
  summaryCard: {
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0f172a',
  },
  totalValue: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0284c7',
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#dc2626',
  },
  payBtn: {
    backgroundColor: '#0284c7',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  payBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
  },
});
