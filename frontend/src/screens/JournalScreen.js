import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppState } from '../../App';
import { createReview, deleteReview, fetchReviews } from '../services/api';

const ENTRIES_KEY = 'excursionos_journal_entries';
const DELETED_KEY = 'excursionos_deleted_journal_entries';
const CATEGORY_OPTIONS = ['Heritage', 'Coastal', 'Nature', 'Museum', 'City Walk'];
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

function storage() {
  return typeof window !== 'undefined' ? window.localStorage : null;
}

function entryId(entry) {
  return String(entry?.reviewId || entry?.id || entry?._id || `${entry?.tourName || entry?.attraction || ''}:${entry?.visitedAt || entry?.createdAt || entry?.timestamp || ''}`);
}

function normalizeEntry(entry = {}) {
  const photos = Array.isArray(entry.photos) ? entry.photos : [];
  return {
    ...entry,
    id: entryId(entry),
    reviewId: entry.reviewId || entry.id || entry._id,
    attraction: entry.tourName || entry.tour_name || entry.attraction || entry.title || 'Landmark memory',
    category: entry.category || 'Landmark',
    rating: Number(entry.rating || 0),
    timestamp: entry.visitedAt || entry.visited_at || entry.createdAt || entry.created_at || entry.timestamp || '',
    reviewerName: entry.authorName || entry.traveler_name || entry.reviewerName || 'Traveler',
    caption: entry.comment || entry.caption || '',
    photoUrl: entry.photoUrl || entry.photo_url || photos[0]?.url || '',
    verifiedBooking: Boolean(entry.verifiedBooking || entry.verified_booking),
  };
}

function mergeEntries(...groups) {
  const merged = new Map();
  groups.flat().filter(Boolean).forEach((raw) => {
    const entry = normalizeEntry(raw);
    const id = entryId(entry);
    if (id && id !== ':') merged.set(id, { ...merged.get(id), ...entry });
  });
  return Array.from(merged.values()).sort((a, b) =>
    new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
  );
}

function readArray(key) {
  try {
    const parsed = JSON.parse(storage()?.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveEntries(entries) {
  try {
    storage()?.setItem(ENTRIES_KEY, JSON.stringify(entries));
  } catch {}
}

function responseItems(response) {
  const result = response?.data || response;
  const payload = result?.data || result;
  return Array.isArray(payload) ? payload : Array.isArray(payload?.items) ? payload.items : [];
}

function responseEntry(response) {
  const result = response?.data || response;
  return result?.data || result;
}

export default function JournalScreen() {
  const { journalEntries = [], setJournalEntries, bookings = [], currentUser, user } = useAppState();
  const [modalVisible, setModalVisible] = useState(false);
  const [tourName, setTourName] = useState('');
  const [visitedDate, setVisitedDate] = useState(today());
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [category, setCategory] = useState('Heritage');
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');

  const passSuggestions = useMemo(() => {
    let stored = [];
    try {
      const localPasses = JSON.parse(storage()?.getItem('excursionos_user_bookings') || '[]');
      if (Array.isArray(localPasses)) stored = localPasses;
    } catch {}
    const allBookings = [...bookings, ...readArray('excursion_all_bookings'), ...stored];
    const unique = new Map();
    allBookings.forEach((pass) => {
      const name = pass?.title || pass?.tour_title || pass?.tourTitle || pass?.tour_name;
      if (!name) return;
      const id = String(pass.tour_id || pass.tourId || name).toLowerCase();
      if (!unique.has(id)) unique.set(id, pass);
    });
    return Array.from(unique.values());
  }, [bookings]);

  useEffect(() => {
    let mounted = true;
    const tombstones = new Set(readArray(DELETED_KEY).map(String));
    const localEntries = readArray(ENTRIES_KEY).map(normalizeEntry);
    const visibleLocal = localEntries.filter((entry) => !tombstones.has(entryId(entry)));
    setJournalEntries((previous) => mergeEntries(visibleLocal, previous));

    fetchReviews({ limit: 250 }).then((response) => {
      if (!mounted) return;
      const remote = responseItems(response)
        .map(normalizeEntry)
        .filter((entry) => !tombstones.has(entryId(entry)));
      setJournalEntries((previous) => {
        const merged = mergeEntries(remote, visibleLocal, previous);
        saveEntries(merged);
        return merged;
      });
    }).catch(() => {
      // Keep locally saved entries available when the API cannot be reached.
    });

    return () => { mounted = false; };
  }, [setJournalEntries]);

  const chooseSuggestion = (pass) => {
    const name = pass.title || pass.tour_title || pass.tourTitle || pass.tour_name;
    setTourName(name);
    setSelectedBooking(pass);
    if (pass.category) setCategory(String(pass.category));
  };

  const handleTourNameChange = (value) => {
    setTourName(value);
    const match = passSuggestions.find((pass) =>
      String(pass.title || pass.tour_title || pass.tourTitle || pass.tour_name).toLowerCase() === value.trim().toLowerCase()
    );
    setSelectedBooking(match || null);
  };

  const resetForm = () => {
    setTourName('');
    setVisitedDate(today());
    setRating(5);
    setComment('');
    setPhotoUrl('');
    setCategory('Heritage');
    setSelectedBooking(null);
  };

  const handleSubmit = async () => {
    if (!tourName.trim() || !comment.trim()) {
      setFeedback('Enter a landmark name and a memory or review before saving.');
      return;
    }
    setSubmitting(true);
    setFeedback('');
    const traveler = currentUser || user || {};
    const createdAt = new Date().toISOString();
    const payload = {
      tour_id: selectedBooking?.tour_id || selectedBooking?.tourId || null,
      tour_name: tourName.trim(),
      traveler_name: traveler.userName || traveler.name || 'Traveler',
      traveler_id: selectedBooking?.user_id || selectedBooking?.userId || traveler.userId || traveler.id || traveler.email || traveler.userEmail,
      rating,
      comment: comment.trim(),
      photo_url: photoUrl.trim(),
      category,
      created_at: createdAt,
      visited_at: visitedDate,
    };

    try {
      const response = await createReview(payload);
      const saved = normalizeEntry({
        ...responseEntry(response),
        tourName: responseEntry(response)?.tourName || payload.tour_name,
        category: responseEntry(response)?.category || category,
        visitedAt: responseEntry(response)?.visitedAt || visitedDate,
        photoUrl: responseEntry(response)?.photoUrl || photoUrl.trim(),
        comment: responseEntry(response)?.comment || comment.trim(),
        authorName: responseEntry(response)?.authorName || payload.traveler_name,
      });
      setJournalEntries((previous) => {
        const next = mergeEntries([saved], previous);
        saveEntries(next);
        return next;
      });
      setModalVisible(false);
      resetForm();
      setFeedback('Memory saved to your travel journal.');
    } catch (error) {
      setFeedback(error?.response?.data?.error?.message || error?.message || 'Unable to save this memory. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (entry) => {
    const id = entryId(entry);
    try {
      if (entry.reviewId) await deleteReview(entry.reviewId);
    } catch {
      const tombstones = new Set(readArray(DELETED_KEY).map(String));
      tombstones.add(id);
      try { storage()?.setItem(DELETED_KEY, JSON.stringify(Array.from(tombstones))); } catch {}
    }
    setJournalEntries((previous) => {
      const next = previous.filter((item) => entryId(item) !== id);
      saveEntries(next);
      return next;
    });
  };

  const entries = journalEntries.map(normalizeEntry);

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.pageTitle}>Traveler Journal &amp; Landmark Log</Text>
          <Text style={styles.pageSubtitle}>Record visited places, memories, and reviews from your excursions.</Text>
        </View>
        {entries.length > 0 ? (
          <TouchableOpacity style={styles.primaryButton} onPress={() => { setFeedback(''); setModalVisible(true); }}>
            <Text style={styles.primaryButtonText}>+ Log Visited Landmark</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {feedback ? <Text style={styles.feedback}>{feedback}</Text> : null}

      {entries.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Traveler Journal &amp; Landmark Log</Text>
          <Text style={styles.emptySubtitle}>Record your visited attractions, write private notes, and share verified reviews for completed excursions.</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={() => { setFeedback(''); setModalVisible(true); }}>
            <Text style={styles.primaryButtonText}>+ Log Visited Landmark</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.memoryList}>
          {entries.map((entry) => (
            <View key={entryId(entry)} style={styles.memoryCard}>
              {entry.photoUrl ? <Image source={{ uri: entry.photoUrl }} style={styles.photo} resizeMode="cover" /> : null}
              <View style={styles.memoryContent}>
                <View style={styles.memoryHeader}>
                  <View style={styles.memoryTitleGroup}>
                    <Text style={styles.memoryTitle}>{entry.attraction}</Text>
                    <Text style={styles.categoryBadge}>{entry.category}</Text>
                  </View>
                  <Text style={styles.ratingText}>{entry.rating} / 5 Stars</Text>
                </View>
                <Text style={styles.metaText}>Date visited: {entry.timestamp ? new Date(entry.timestamp).toLocaleDateString() : 'Date not provided'}</Text>
                <Text style={styles.metaText}>Reviewer: {entry.reviewerName}{entry.verifiedBooking ? ' | Verified Pass' : ''}</Text>
                <Text style={styles.memoryNotes}>{entry.caption}</Text>
                <TouchableOpacity style={styles.deleteButton} onPress={() => handleDelete(entry)}>
                  <Text style={styles.deleteButtonText}>Delete Entry</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      <Modal visible={modalVisible} transparent animationType="fade" onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
            <View style={styles.formCard}>
              <View style={styles.formHeader}>
                <Text style={styles.formTitle}>Log Visited Landmark &amp; Memory</Text>
                <TouchableOpacity onPress={() => setModalVisible(false)}><Text style={styles.closeText}>Close</Text></TouchableOpacity>
              </View>
              <TextInput style={styles.input} placeholder="Landmark or tour name" placeholderTextColor="#64748b" value={tourName} onChangeText={handleTourNameChange} />
              {passSuggestions.length > 0 ? (
                <View style={styles.suggestionGroup}>
                  <Text style={styles.fieldLabel}>Choose from your passes</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
                    {passSuggestions.map((pass, index) => {
                      const name = pass.title || pass.tour_title || pass.tourTitle || pass.tour_name;
                      return <TouchableOpacity key={pass.id || pass.tour_id || index} style={[styles.optionPill, selectedBooking === pass && styles.optionPillActive]} onPress={() => chooseSuggestion(pass)}><Text style={[styles.optionText, selectedBooking === pass && styles.optionTextActive]}>{name}</Text></TouchableOpacity>;
                    })}
                  </ScrollView>
                </View>
              ) : null}
              <TextInput style={styles.input} placeholder="Date visited (YYYY-MM-DD)" placeholderTextColor="#64748b" value={visitedDate} onChangeText={setVisitedDate} />
              <Text style={styles.fieldLabel}>Rating</Text>
              <View style={styles.optionRow}>
                {[1, 2, 3, 4, 5].map((value) => <TouchableOpacity key={value} style={[styles.ratingPill, rating === value && styles.optionPillActive]} onPress={() => setRating(value)}><Text style={[styles.optionText, rating === value && styles.optionTextActive]}>{value}</Text></TouchableOpacity>)}
              </View>
              <TextInput style={[styles.input, styles.textArea]} placeholder="Memory notes or review" placeholderTextColor="#64748b" multiline value={comment} onChangeText={setComment} />
              <TextInput style={styles.input} placeholder="Photo URL (optional)" placeholderTextColor="#64748b" value={photoUrl} onChangeText={setPhotoUrl} autoCapitalize="none" />
              <Text style={styles.fieldLabel}>Category</Text>
              <View style={styles.optionRow}>
                {CATEGORY_OPTIONS.map((value) => <TouchableOpacity key={value} style={[styles.optionPill, category === value && styles.optionPillActive]} onPress={() => setCategory(value)}><Text style={[styles.optionText, category === value && styles.optionTextActive]}>{value}</Text></TouchableOpacity>)}
              </View>
              <TouchableOpacity style={[styles.primaryButton, submitting && styles.disabledButton]} onPress={handleSubmit} disabled={submitting}>
                <Text style={styles.primaryButtonText}>{submitting ? 'Saving Memory...' : 'Save to Travel Journal'}</Text>
              </TouchableOpacity>
              {feedback ? <Text style={styles.feedback}>{feedback}</Text> : null}
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 18, paddingBottom: 36 },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pageTitle: { color: '#0f172a', fontSize: 24, fontWeight: '900' },
  pageSubtitle: { color: '#475569', fontSize: 14, marginTop: 4 },
  emptyCard: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 18, padding: 36, alignItems: 'center', gap: 14, shadowColor: '#0f172a', shadowOpacity: 0.07, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  emptyTitle: { color: '#0f172a', fontSize: 20, fontWeight: '900', textAlign: 'center' },
  emptySubtitle: { color: '#475569', fontSize: 14, lineHeight: 21, textAlign: 'center', maxWidth: 680 },
  primaryButton: { alignSelf: 'flex-start', borderRadius: 999, backgroundColor: '#0284c7', paddingHorizontal: 20, paddingVertical: 12, alignItems: 'center' },
  primaryButtonText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  feedback: { color: '#0369a1', fontSize: 13, fontWeight: '700' },
  memoryList: { gap: 14 },
  memoryCard: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 18, padding: 14, gap: 14, shadowColor: '#0f172a', shadowOpacity: 0.05, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  photo: { width: 210, minHeight: 150, borderRadius: 12, backgroundColor: '#e2e8f0' },
  memoryContent: { flex: 1, minWidth: 240, gap: 8 },
  memoryHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  memoryTitleGroup: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  memoryTitle: { color: '#0f172a', fontSize: 18, fontWeight: '900' },
  categoryBadge: { overflow: 'hidden', borderRadius: 999, backgroundColor: '#e0f2fe', color: '#075985', paddingHorizontal: 10, paddingVertical: 5, fontSize: 12, fontWeight: '800' },
  ratingText: { color: '#0f172a', fontSize: 13, fontWeight: '800' },
  metaText: { color: '#64748b', fontSize: 13 },
  memoryNotes: { color: '#334155', fontSize: 14, lineHeight: 21, marginTop: 2 },
  deleteButton: { alignSelf: 'flex-start', borderWidth: 1, borderColor: '#fecaca', backgroundColor: '#fff7f7', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginTop: 4 },
  deleteButtonText: { color: '#b91c1c', fontSize: 12, fontWeight: '800' },
  modalBackdrop: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(15, 23, 42, 0.62)', padding: 16 },
  modalScroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  formCard: { width: '100%', maxWidth: 620, backgroundColor: '#ffffff', borderRadius: 18, borderWidth: 1, borderColor: '#cbd5e1', padding: 22, gap: 12 },
  formHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  formTitle: { color: '#0f172a', fontSize: 20, fontWeight: '900', flex: 1 },
  closeText: { color: '#0369a1', fontSize: 13, fontWeight: '800' },
  input: { width: '100%', color: '#0f172a', backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 11, paddingHorizontal: 13, paddingVertical: 11, fontSize: 14 },
  textArea: { minHeight: 110, textAlignVertical: 'top' },
  fieldLabel: { color: '#334155', fontSize: 13, fontWeight: '800' },
  suggestionGroup: { gap: 7 },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionPill: { borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  optionPillActive: { backgroundColor: '#0284c7', borderColor: '#0284c7' },
  optionText: { color: '#334155', fontSize: 13, fontWeight: '700' },
  optionTextActive: { color: '#ffffff' },
  ratingPill: { width: 40, height: 40, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc', borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  disabledButton: { opacity: 0.65 },
});
