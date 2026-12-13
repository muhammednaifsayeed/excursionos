import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export default function WeatherRecoveryBanner({
  disruption,
  activePass,
  onRescheduleSuccess,
  onRefundSuccess,
}) {
  const [processing, setProcessing] = useState(null);
  const [resolutionMsg, setResolutionMsg] = useState('');
  const alternatives = disruption.indoor_alternatives || [];
  const alternative = alternatives.find((tour) => tour.next_slot_id) || alternatives[0] || null;

  if (!disruption) return null;

  const handleInstantReschedule = async () => {
    setProcessing('reschedule');
    setResolutionMsg('');
    try {
      const slot = alternative?.next_slot_id || alternative?.slot;
      if (!activePass?.id || !alternative?.id || !slot) {
        throw new Error('A live replacement tour slot is not available yet.');
      }
      await onRescheduleSuccess({ newTourId: alternative.id, slot });
      setProcessing(null);
      setResolutionMsg('Rebooking confirmed. Your new signed pass is ready.');
    } catch (error) {
      setResolutionMsg(error.message || 'Rebooking failed. Please try again.');
      setProcessing(null);
    }
  };

  const handleInstantRefund = async () => {
    setProcessing('refund');
    setResolutionMsg('');
    try {
      await onRefundSuccess();
      setResolutionMsg('Refund recorded for this booking.');
    } catch (error) {
      setResolutionMsg(error.message || 'Refund failed. Please try again.');
    } finally {
      setProcessing(null);
    }
  };

  return (
    <View style={styles.banner}>
      <View style={styles.topRow}>
        <Text style={styles.urgentBadge}>
        Coastal High Swell Advisory: Boat Tour Suspended
        </Text>
        <Text style={styles.agenticTag}>Agentic Recovery Proposal</Text>
      </View>

      <Text style={styles.proposalTitle}>
        {alternative?.title
          ? `Recommended Alternative: ${alternative.title}`
          : 'No live indoor replacement tour is available'}
      </Text>
      <Text style={styles.proposalDesc}>
        Indoor climate-controlled heritage &amp; maritime gallery experience with private curator access — 100% weather-proof and 6 mins from Marine Drive Pier 4.
      </Text>

        {Boolean(resolutionMsg) && (
      <Text style={styles.resolutionText}>{resolutionMsg}</Text>
      )}

      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={[styles.rescheduleBtn, processing && styles.disabledBtn]}
          onPress={handleInstantReschedule}
          disabled={Boolean(processing)}
        >
          <Text style={styles.rescheduleBtnText}>
        {processing === 'reschedule'
              ? 'Rescheduling...'
              : ' 1-Tap Instant Reschedule (Maritime Museum)'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.refundBtn, processing && styles.disabledBtn]}
          onPress={handleInstantRefund}
          disabled={Boolean(processing)}
        >
          <Text style={styles.refundBtnText}>
        {processing === 'refund' ? 'Refunding...' : 'Request Instant Refund'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#fff7ed',
    borderWidth: 1.5,
    borderColor: '#fb923c',
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  urgentBadge: {
    fontSize: 13,
    fontWeight: '800',
    color: '#9a3412',
  },
  agenticTag: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0369a1',
    backgroundColor: '#e0f2fe',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  proposalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0f172a',
  },
  proposalDesc: {
    fontSize: 13,
    color: '#7c2d12',
    lineHeight: 19,
  },
  resolutionText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#15803d',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
  rescheduleBtn: {
    backgroundColor: '#0284c7',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
  },
  rescheduleBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
  },
  refundBtn: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
  },
  refundBtnText: {
    color: '#334155',
    fontSize: 13,
    fontWeight: '700',
  },
  disabledBtn: {
    opacity: 0.6,
  },
});
