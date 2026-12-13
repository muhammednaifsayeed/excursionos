import React, { useMemo, useState } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';

function buildQrMatrix(seedStr, size = 11) {
  const matrix = [];
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r++) {
    const row = [];
    for (let c = 0; c < size; c++) {
      const isFinder =
        (r < 3 && c < 3) ||
        (r < 3 && c >= size - 3) ||
        (r >= size - 3 && c < 3);
      if (isFinder) {
        row.push(true);
      } else {
        const bit = ((hash >> ((r * size + c) % 24)) ^ (r * 7 + c * 13)) & 1;
        row.push(bit === 1);
      }
    }
    matrix.push(row);
  }
  return matrix;
}

export default function DigitalPassModal({ visible, pass, onClose }) {
  const { width } = useWindowDimensions();
  const isMobile = width < 768;
  const [verifiedTick, setVerifiedTick] = useState(false);

  const token = pass?.hmacToken || 'EXC-8A9F3C1D02E4B791';
  const qrMatrix = useMemo(() => buildQrMatrix(token, 11), [token]);

  if (!pass) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.modalCard, isMobile && styles.mobileModalCard]}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.eyebrow}>CRYPTOGRAPHIC BOARDING PASS</Text>
              <Text style={styles.title}>{pass.tourTitle}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.infoGrid}>
            <View style={styles.infoCell}>
              <Text style={styles.infoLabel}>PASSENGER</Text>
              <Text style={styles.infoValue}>{pass.passengerName}</Text>
            </View>
            <View style={styles.infoCell}>
              <Text style={styles.infoLabel}>PARTY SIZE</Text>
              <Text style={styles.infoValue}>{pass.guestCount} Guest(s)</Text>
            </View>
            <View style={styles.infoCellFull}>
              <Text style={styles.infoLabel}>HARBOR SLIP / BAY</Text>
              <Text style={styles.infoValue}>{pass.harborSlip}</Text>
            </View>
          </View>

          {/* Interactive QR Visual */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setVerifiedTick((v) => !v)}
            style={styles.qrContainer}
          >
            <View style={styles.qrGrid}>
              {qrMatrix.map((row, rIdx) => (
                <View key={rIdx} style={styles.qrRow}>
                  {row.map((cell, cIdx) => (
                    <View
                      key={cIdx}
                      style={[
                        styles.qrCell,
                        cell ? styles.qrCellDark : styles.qrCellLight,
                      ]}
                    />
                  ))}
                </View>
              ))}
            </View>
            <Text style={styles.qrHint}>
              {verifiedTick
                ? 'Signature Verified by Harbor Gate B'
                : 'Tap QR to simulate Gate Scanner verification'}
            </Text>
          </TouchableOpacity>

          <View style={styles.tokenBox}>
            <Text style={styles.tokenLabel}>HMAC-SHA256 TOKEN</Text>
            <Text style={styles.tokenValue} selectable>
              {token}
            </Text>
          </View>

          <TouchableOpacity style={styles.doneBtn} onPress={onClose}>
            <Text style={styles.doneBtnText}>Done</Text>
          </TouchableOpacity>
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
    maxWidth: 440,
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    gap: 14,
  },
  mobileModalCard: { width: '94%', maxHeight: '90%' },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  eyebrow: {
    fontSize: 11,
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
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 10,
  },
  infoCell: {
    width: '47%',
  },
  infoCellFull: {
    width: '100%',
  },
  infoLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748b',
    letterSpacing: 0.6,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0f172a',
    marginTop: 2,
  },
  qrContainer: {
    alignItems: 'center',
    paddingVertical: 12,
    backgroundColor: '#f0f9ff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#bae6fd',
    gap: 10,
  },
  qrGrid: {
    backgroundColor: '#ffffff',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  qrRow: {
    flexDirection: 'row',
  },
  qrCell: {
    width: 12,
    height: 12,
  },
  qrCellDark: {
    backgroundColor: '#0f172a',
  },
  qrCellLight: {
    backgroundColor: '#ffffff',
  },
  qrHint: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0369a1',
  },
  tokenBox: {
    backgroundColor: '#0f172a',
    borderRadius: 10,
    padding: 12,
  },
  tokenLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#38bdf8',
    letterSpacing: 0.7,
  },
  tokenValue: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '700',
    color: '#e2e8f0',
    fontFamily: 'monospace',
  },
  doneBtn: {
    backgroundColor: '#0284c7',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  doneBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
});
