import React, { useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useAppState } from '../../App';
import {
  authenticateGuide,
  fetchGuideProfile,
  guideCheckIn,
  updateGuideProfile,
  verifyTicket,
} from '../services/api';

const GUIDE_SESSION_KEY = 'excursionos_guide_session';

function readGuideSession() {
  try {
    if (typeof window === 'undefined') return null;
    return JSON.parse(window.localStorage.getItem(GUIDE_SESSION_KEY) || 'null');
  } catch {
    return null;
  }
}

function writeGuideSession(guide) {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(GUIDE_SESSION_KEY, JSON.stringify(guide));
  } catch {}
}

function toList(value) {
  if (Array.isArray(value)) return value.join(', ');
  return String(value || '');
}

function parseList(value) {
  return String(value || '').split(',').map((item) => item.trim()).filter(Boolean);
}

function apiData(response) {
  return response?.data?.data || response?.data || response;
}

export default function GuideScreen() {
  const { currentUser } = useAppState();
  const [guide, setGuide] = useState(readGuideSession);
  const [name, setName] = useState(currentUser?.userName || currentUser?.name || '');
  const [email, setEmail] = useState(currentUser?.userEmail || currentUser?.email || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [licenseNo, setLicenseNo] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [roster, setRoster] = useState([]);
  const [checkedIn, setCheckedIn] = useState(false);
  const [bookingReference, setBookingReference] = useState('');
  const [hmacToken, setHmacToken] = useState('');
  const [verificationMessage, setVerificationMessage] = useState('');

  const [avatarUrl, setAvatarUrl] = useState(guide?.avatar_url || '');
  const [experienceYears, setExperienceYears] = useState(String(guide?.experience_years ?? guide?.years_experience ?? 1));
  const [hourlyRate, setHourlyRate] = useState(String(guide?.hourly_rate ?? 25));
  const [languages, setLanguages] = useState(toList(guide?.languages) || 'English, Malayalam');
  const [specialties, setSpecialties] = useState(toList(guide?.specialties) || 'Heritage Walks, Coastal History');
  const [bio, setBio] = useState(guide?.bio || '');
  const [isActive, setIsActive] = useState(guide?.is_active !== false);

  useEffect(() => {
    if (!guide?.id) return;
    if (guide.localOnly) {
      try {
        const localRoster = JSON.parse(window.localStorage.getItem('excursionos_guide_hires') || '[]');
        setRoster(Array.isArray(localRoster) ? localRoster.filter((item) => String(item.guide_id) === String(guide.id)) : []);
      } catch { setRoster([]); }
      return;
    }
    let mounted = true;
    fetchGuideProfile(guide.id).then((response) => {
      if (!mounted) return;
      const profile = apiData(response);
      if (!profile || !profile.id) return;
      const merged = { ...guide, ...profile, name: profile.name || profile.full_name || guide.name };
      setGuide(merged);
      setRoster(Array.isArray(profile.roster) ? profile.roster : []);
      writeGuideSession(merged);
      setAvatarUrl(merged.avatar_url || '');
      setExperienceYears(String(merged.experience_years ?? merged.years_experience ?? 1));
      setHourlyRate(String(merged.hourly_rate ?? (merged.hourly_rate_cents ? merged.hourly_rate_cents / 100 : 25)));
      setLanguages(toList(merged.languages));
      setSpecialties(toList(merged.specialties));
      setBio(merged.bio || '');
      setIsActive(merged.is_active !== false);
    }).catch(() => {
      if (!mounted) return;
      let localRoster = [];
      try {
        const parsed = JSON.parse(window.localStorage.getItem('excursionos_guide_hires') || '[]');
        if (Array.isArray(parsed)) localRoster = parsed.filter((item) => String(item.guide_id) === String(guide.id));
      } catch {}
      setRoster(Array.isArray(guide.roster) ? [...guide.roster, ...localRoster] : localRoster);
    });
    return () => { mounted = false; };
  }, [guide?.id]);

  const guideName = guide?.name || guide?.full_name || 'Guide';
  const upcomingRoster = useMemo(() => roster.filter((item) =>
    !item.scheduled_for || new Date(item.scheduled_for).getTime() >= Date.now()
  ), [roster]);

  const handleAccess = async () => {
    if (!name.trim() || !email.trim() || !phone.trim() || !licenseNo.trim()) {
      setAuthError('Enter your full name, email, phone number, and certified guide license ID.');
      return;
    }
    setAuthBusy(true);
    setAuthError('');
    const payload = { name: name.trim(), email: email.trim(), phone: phone.trim(), license_no: licenseNo.trim() };
    try {
      const response = await authenticateGuide(payload);
      const record = apiData(response);
      if (!record?.id) throw new Error('The guide service returned an incomplete profile.');
      const session = { ...record, name: record.name || record.full_name || payload.name, email: record.email || payload.email, phone: record.phone || payload.phone };
      setGuide(session);
      writeGuideSession(session);
    } catch (error) {
      if (error?.response) {
        setAuthError(error?.response?.data?.error?.message || error?.message || 'Guide credentials could not be verified.');
        setAuthBusy(false);
        return;
      }
      const localSession = {
        id: `local-guide-${Date.now()}`,
        ...payload,
        name: payload.name,
        license_no: payload.license_no,
        bio: 'Certified local sightseeing guide.',
        languages: ['English', 'Malayalam'],
        specialties: ['Heritage Walks', 'Coastal History'],
        hourly_rate: 25,
        experience_years: 1,
        rating: 5,
        review_count: 1,
        total_tours_completed: 0,
        is_active: true,
        is_approved: true,
        localOnly: true,
      };
      setGuide(localSession);
      writeGuideSession(localSession);
      setBio(localSession.bio);
      setLanguages(toList(localSession.languages));
      setSpecialties(toList(localSession.specialties));
      setNotice('Guide session opened locally. Backend synchronization is currently unavailable.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveProfile = async () => {
    const rate = Number(hourlyRate);
    const years = Number(experienceYears);
    if (!Number.isFinite(rate) || rate < 0 || !Number.isFinite(years) || years < 0) {
      setNotice('Enter a valid hourly rate and years of experience.');
      return;
    }
    const changes = {
      avatar_url: avatarUrl.trim(),
      experience_years: Math.floor(years),
      hourly_rate: rate,
      languages: parseList(languages),
      specialties: parseList(specialties),
      bio: bio.trim(),
      is_active: isActive,
    };
    setProfileBusy(true);
    setNotice('');
    try {
      if (guide.localOnly) throw new Error('Local guide session');
      const response = await updateGuideProfile(guide.id, changes);
      const updated = { ...guide, ...apiData(response) };
      setGuide(updated);
      writeGuideSession(updated);
      setNotice('Profile published successfully.');
    } catch (error) {
      if (error?.response) {
        setNotice(error?.response?.data?.error?.message || error?.message || 'Profile could not be updated.');
        setProfileBusy(false);
        return;
      }
      const updated = { ...guide, ...changes, localOnly: true };
      setGuide(updated);
      writeGuideSession(updated);
      setNotice('Profile saved on this device. Backend synchronization is currently unavailable.');
    } finally {
      setProfileBusy(false);
    }
  };

  const handleSignOut = () => {
    try { if (typeof window !== 'undefined') window.localStorage.removeItem(GUIDE_SESSION_KEY); } catch {}
    setGuide(null);
    setRoster([]);
    setNotice('');
  };

  const handleCheckIn = async () => {
    const assignedTour = guide?.tours?.[0];
    if (!assignedTour?.id) {
      setNotice('No upcoming assigned excursion is available for check-in.');
      return;
    }
    try {
      await guideCheckIn(assignedTour.id, guide.id);
      setCheckedIn(true);
      setNotice('Arrival check-in confirmed.');
    } catch (error) {
      setNotice(error?.message || 'Guide check-in could not be completed.');
    }
  };

  const handleVerify = async () => {
    if (!bookingReference.trim() || !hmacToken.trim()) {
      setVerificationMessage('Enter a booking reference and HMAC token.');
      return;
    }
    try {
      const result = await verifyTicket(bookingReference.trim(), hmacToken.trim());
      setVerificationMessage(result?.verified ? `Verified pass for ${result.passenger}.` : 'Pass verification failed.');
    } catch {
      setVerificationMessage('Ticket verification service is unavailable.');
    }
  };

  if (!guide) {
    return (
      <View style={styles.screen}>
        <View style={styles.loginCard}>
          <Text style={styles.eyebrow}>GUIDE OPERATIONS</Text>
          <Text style={styles.title}>Access Guide Operations Hub</Text>
          <Text style={styles.subtitle}>Sign in with your certified guide credentials to manage your profile and upcoming excursions.</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Full Name" placeholderTextColor="#64748b" />
          <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="Email Address" placeholderTextColor="#64748b" autoCapitalize="none" keyboardType="email-address" />
          <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="Phone Number" placeholderTextColor="#64748b" keyboardType="phone-pad" />
          <TextInput style={styles.input} value={licenseNo} onChangeText={setLicenseNo} placeholder="Certified Guide License ID" placeholderTextColor="#64748b" autoCapitalize="characters" />
          {authError ? <Text style={styles.errorText}>{authError}</Text> : null}
          <TouchableOpacity style={[styles.primaryButton, authBusy && styles.disabledButton]} onPress={handleAccess} disabled={authBusy}>
            <Text style={styles.primaryButtonText}>{authBusy ? 'Verifying Credentials...' : 'Access Guide Operations Hub'}</Text>
          </TouchableOpacity>
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        </View>
      </View>
    );
  }

  const rating = Number(guide.rating ?? guide.rating_avg ?? 5).toFixed(1);
  const completed = Number(guide.total_tours_completed || 0);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.page}>
      <View style={styles.topBar}>
        <View style={styles.guideIdentity}>
          {avatarUrl ? <Image source={{ uri: avatarUrl }} style={styles.avatar} /> : <View style={styles.avatarFallback}><Text style={styles.avatarText}>{guideName.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</Text></View>}
          <View style={styles.identityText}>
            <Text style={styles.guideName}>{guideName}</Text>
            <Text style={styles.licenseBadge}>Certified Guide | License {guide.license_no || 'Pending'}</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.secondaryButton} onPress={handleSignOut}><Text style={styles.secondaryButtonText}>Sign Out Guide Session</Text></TouchableOpacity>
      </View>

      <View style={styles.metricsRow}>
        <Metric label="Rating" value={`${rating} / 5.0`} />
        <Metric label="Completed Tours" value={`${completed} Tours Completed`} />
        <TouchableOpacity style={styles.metricCard} onPress={() => setIsActive((value) => !value)}>
          <Text style={styles.metricLabel}>Availability</Text>
          <Text style={[styles.metricValue, isActive ? styles.available : styles.offDuty]}>{isActive ? 'Available for Instant Hire' : 'Off Duty'}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.profileCard}>
        <Text style={styles.sectionTitle}>Personal Profile Builder</Text>
        <TextInput style={styles.input} value={avatarUrl} onChangeText={setAvatarUrl} placeholder="Avatar / Photo URL" placeholderTextColor="#64748b" autoCapitalize="none" />
        <View style={styles.fieldsRow}>
          <TextInput style={[styles.input, styles.field]} value={experienceYears} onChangeText={setExperienceYears} placeholder="Years of Experience" placeholderTextColor="#64748b" keyboardType="numeric" />
          <TextInput style={[styles.input, styles.field]} value={hourlyRate} onChangeText={setHourlyRate} placeholder="Hourly Rate (USD)" placeholderTextColor="#64748b" keyboardType="decimal-pad" />
        </View>
        <TextInput style={styles.input} value={languages} onChangeText={setLanguages} placeholder="Spoken Languages, comma separated" placeholderTextColor="#64748b" />
        <TextInput style={styles.input} value={specialties} onChangeText={setSpecialties} placeholder="Tour Specialties, comma separated" placeholderTextColor="#64748b" />
        <TextInput style={[styles.input, styles.bioInput]} value={bio} onChangeText={setBio} placeholder="Professional Bio and Background" placeholderTextColor="#64748b" multiline />
        <TouchableOpacity style={[styles.primaryButton, profileBusy && styles.disabledButton]} onPress={handleSaveProfile} disabled={profileBusy}>
          <Text style={styles.primaryButtonText}>{profileBusy ? 'Publishing...' : 'Save & Publish Profile Changes'}</Text>
        </TouchableOpacity>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      </View>

      <View style={styles.rosterCard}>
        <View style={styles.rosterHeader}>
          <View><Text style={styles.sectionTitle}>Active Tour Roster</Text><Text style={styles.subtitle}>Upcoming assigned excursions and traveler check-in codes.</Text></View>
          {guide.tours?.length ? <TouchableOpacity style={styles.secondaryButton} onPress={handleCheckIn}><Text style={styles.secondaryButtonText}>{checkedIn ? 'Arrival Checked In' : 'Check In for Assigned Tour'}</Text></TouchableOpacity> : null}
        </View>
        {upcomingRoster.length ? upcomingRoster.map((item) => (
          <View key={item.id || item.booking_reference} style={styles.rosterRow}>
            <View style={styles.rosterCopy}>
              <Text style={styles.rosterName}>{item.traveler_name || 'Traveler'} | {item.roster_type === 'tour' ? 'Assigned Excursion' : 'Private Guide Hire'}</Text>
              <Text style={styles.rosterMeta}>{item.scheduled_for ? new Date(item.scheduled_for).toLocaleString() : 'Schedule pending'} | {item.duration_hours || 4} hours</Text>
            </View>
            <Text style={styles.codeBadge}>Check-in code: {item.booking_reference || 'Pending'}</Text>
          </View>
        )) : <Text style={styles.emptyRoster}>No upcoming assigned excursions yet.</Text>}
      </View>

      <View style={styles.rosterCard}>
        <Text style={styles.sectionTitle}>Traveler Pass Verification</Text>
        <View style={styles.fieldsRow}>
          <TextInput style={[styles.input, styles.field]} value={bookingReference} onChangeText={setBookingReference} placeholder="Booking reference" placeholderTextColor="#64748b" autoCapitalize="characters" />
          <TextInput style={[styles.input, styles.field]} value={hmacToken} onChangeText={setHmacToken} placeholder="HMAC token" placeholderTextColor="#64748b" autoCapitalize="characters" />
          <TouchableOpacity style={styles.primaryButton} onPress={handleVerify}><Text style={styles.primaryButtonText}>Verify Pass</Text></TouchableOpacity>
        </View>
        {verificationMessage ? <Text style={styles.notice}>{verificationMessage}</Text> : null}
      </View>
    </ScrollView>
  );
}

function Metric({ label, value }) {
  return <View style={styles.metricCard}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  page: { width: '100%', maxWidth: 1180, alignSelf: 'center', padding: 22, gap: 16 },
  loginCard: { width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: '#ffffff', padding: 26, borderRadius: 18, borderWidth: 1, borderColor: '#e2e8f0', gap: 12 },
  eyebrow: { color: '#0369a1', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#0f172a', fontSize: 23, fontWeight: '900' },
  subtitle: { color: '#64748b', fontSize: 13, lineHeight: 19 },
  topBar: { backgroundColor: '#ffffff', borderRadius: 18, borderWidth: 1, borderColor: '#e2e8f0', padding: 16, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  guideIdentity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 56, height: 56, borderRadius: 999, backgroundColor: '#e0f2fe' },
  avatarFallback: { width: 56, height: 56, borderRadius: 999, backgroundColor: '#0369a1', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#ffffff', fontSize: 17, fontWeight: '900' },
  identityText: { gap: 4 },
  guideName: { color: '#0f172a', fontSize: 20, fontWeight: '900' },
  licenseBadge: { color: '#166534', backgroundColor: '#dcfce7', borderRadius: 999, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 4, fontSize: 12, fontWeight: '800' },
  metricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metricCard: { flex: 1, minWidth: 200, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 16, padding: 15, gap: 5 },
  metricLabel: { color: '#64748b', fontSize: 12, fontWeight: '700' },
  metricValue: { color: '#0f172a', fontSize: 16, fontWeight: '900' },
  available: { color: '#15803d' },
  offDuty: { color: '#b91c1c' },
  profileCard: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 18, padding: 18, gap: 12 },
  rosterCard: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 18, padding: 18, gap: 12 },
  sectionTitle: { color: '#0f172a', fontSize: 18, fontWeight: '900' },
  input: { minWidth: 0, backgroundColor: '#f8fafc', borderColor: '#cbd5e1', borderWidth: 1, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 11, color: '#0f172a', fontSize: 14 },
  fieldsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { flex: 1, minWidth: 180 },
  bioInput: { minHeight: 110, textAlignVertical: 'top' },
  primaryButton: { alignSelf: 'flex-start', justifyContent: 'center', backgroundColor: '#0284c7', borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12 },
  primaryButtonText: { color: '#ffffff', fontSize: 13, fontWeight: '900' },
  secondaryButton: { justifyContent: 'center', backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  secondaryButtonText: { color: '#0369a1', fontSize: 12, fontWeight: '800' },
  disabledButton: { opacity: 0.6 },
  notice: { color: '#0369a1', fontSize: 13, fontWeight: '700' },
  errorText: { color: '#b91c1c', fontSize: 13, fontWeight: '700' },
  rosterHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rosterRow: { backgroundColor: '#f8fafc', borderColor: '#e2e8f0', borderWidth: 1, borderRadius: 12, padding: 12, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  rosterCopy: { flex: 1, minWidth: 220, gap: 4 },
  rosterName: { color: '#0f172a', fontSize: 14, fontWeight: '800' },
  rosterMeta: { color: '#64748b', fontSize: 12 },
  codeBadge: { color: '#075985', backgroundColor: '#e0f2fe', borderRadius: 999, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 6, fontSize: 11, fontWeight: '800' },
  emptyRoster: { color: '#64748b', fontSize: 13, paddingVertical: 8 },
});
