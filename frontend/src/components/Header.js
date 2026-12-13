import React, { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';

export const TRAVELER_TABS = [
  { id: 'EXPLORE', label: 'Sights & Tours' },
  { id: 'GUIDES', label: 'Book Guides' },
  { id: 'BOOKINGS', label: 'My Passes' },
  { id: 'JOURNAL', label: 'Journal' },
];

export const LOCATION_PRESETS = [
  { id: 'GPS', label: 'Current GPS Location', city: 'Detecting GPS...', lat: 8.5580, lng: 76.8810 },
  { id: 'TRIVANDRUM', label: 'Trivandrum (Techno Park)', city: 'Trivandrum, Kerala', lat: 8.5580, lng: 76.8810 },
  { id: 'KOCHI', label: 'Fort Kochi', city: 'Fort Kochi, Kerala', lat: 9.9658, lng: 76.2421 },
  { id: 'GOA', label: 'Goa', city: 'Panaji, Goa', lat: 15.4909, lng: 73.8278 },
  { id: 'CUSTOM', label: 'Custom Location', city: 'Custom Harbor', lat: 8.5580, lng: 76.8810 },
];

const ROLE_DISPLAY = {
  TRAVELER: 'Traveler',
  GUIDE: 'Guide',
  AGENCY: 'Agency',
  JUDGE_HUD: 'Evaluator',
};

const WORKSPACE_TITLES = {
  GUIDE: 'Guide Field Ops Portal',
  AGENCY: 'Agency Fleet Dispatch Desk',
  JUDGE_HUD: 'Evaluator HUD & Service Mesh',
};

export const CURRENCY_OPTIONS = [
  { code: 'USD', symbol: '$', label: 'USD $' },
  { code: 'INR', symbol: '₹', label: 'INR ₹' },
  { code: 'EUR', symbol: '€', label: 'EUR €' },
  { code: 'GBP', symbol: '£', label: 'GBP £' },
];

export default function Header({
  currentUser,
  activeRole,
  onLogout,
  travelerTab,
  onSelectTravelerTab,
  location,
  onSelectLocationPreset,
  onDetectGps,
  onApplyCustomLocation,
  currency = 'USD',
  onSelectCurrency,
  upcomingCount = 0,
  isMobile: mobileProp,
}) {
  const { width } = useWindowDimensions();
  const isMobile = mobileProp ?? width < 768;
  const [locationMenuOpen, setLocationMenuOpen] = useState(false);
  const [currencyMenuOpen, setCurrencyMenuOpen] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customCity, setCustomCity] = useState(location?.city || 'Trivandrum, Kerala');
  const [customLat, setCustomLat] = useState(String(location?.lat ?? 8.5580));
  const [customLng, setCustomLng] = useState(String(location?.lng ?? 76.8810));

  const activeCurrencyMeta =
    CURRENCY_OPTIONS.find((c) => c.code === currency) || CURRENCY_OPTIONS[0];

  const shortCity = (location?.city || 'Trivandrum').split(',')[0].trim();
  const displayName = currentUser?.userName || 'Traveler';
  const roleLabel = ROLE_DISPLAY[activeRole] || 'Traveler';

  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  const handleChooseLocation = (preset) => {
    setLocationMenuOpen(false);
    if (preset.id === 'GPS') {
      onDetectGps();
    } else if (preset.id === 'CUSTOM') {
      setCustomModalOpen(true);
    } else {
      onSelectLocationPreset(preset);
    }
  };

  const handleSaveCustom = () => {
    const parsedLat = parseFloat(customLat);
    const parsedLng = parseFloat(customLng);
    onApplyCustomLocation({
      id: 'CUSTOM',
      city: customCity.trim() || 'Custom Location',
      lat: Number.isFinite(parsedLat) ? parsedLat : 8.5580,
      lng: Number.isFinite(parsedLng) ? parsedLng : 76.8810,
      isGpsDetected: false,
    });
    setCustomModalOpen(false);
  };

  const isCompactDesktop = !isMobile && width < 1100;
  const brandContent = (
    <View style={[styles.leftColumn, isMobile && styles.mobileLeftColumn]}>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => {
          if (activeRole === 'TRAVELER') onSelectTravelerTab('EXPLORE');
        }}
      >
        <View style={[styles.brandLockup, isMobile && styles.mobileBrandLockup]}>
          <View style={[styles.brandMark, isMobile && styles.mobileBrandMark]}>
            <Text style={styles.brandMarkText}>E</Text>
          </View>
          <View>
            <Text style={[styles.brandLogo, isMobile && styles.mobileBrandLogo]}>ExcursionOS</Text>
            <Text style={[styles.brandTagline, isMobile && styles.mobileBrandTagline]}>Explore {'\u2022'} Experience {'\u2022'} Travel</Text>
          </View>
        </View>
      </TouchableOpacity>
    </View>
  );
  const navigationContent = activeRole === 'TRAVELER' ? (
    <View style={[styles.centerColumn, isMobile && styles.mobileCenterColumn]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.tabsRow, isMobile ? styles.mobileTabsRow : styles.desktopTabsRow]}
      >
        {TRAVELER_TABS.map((tab) => {
          const isActive = travelerTab === tab.id;
          const tabLabel = tab.id === 'BOOKINGS' && upcomingCount > 0
            ? `My Passes (${upcomingCount})`
            : tab.label;
          return (
            <Pressable
              key={tab.id}
              onPress={() => onSelectTravelerTab(tab.id)}
              style={({ hovered }) => [
                styles.navTab,
                isMobile && styles.mobileNavTab,
                isCompactDesktop && styles.compactDesktopNavTab,
                isActive ? styles.navTabActive : hovered ? styles.navTabHover : styles.navTabInactive,
              ]}
            >
              <Text style={[styles.navTabText, isActive ? styles.navTabTextActive : styles.navTabTextInactive]} numberOfLines={1}>
                {tabLabel}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  ) : (
    <View style={[styles.centerColumn, isMobile && styles.mobileCenterColumn]}>
      <Text style={styles.workspaceBanner}>{WORKSPACE_TITLES[activeRole] || 'Operations Portal'}</Text>
    </View>
  );
  const rightContent = (
    <View style={[styles.rightColumn, isMobile && styles.mobileRightColumn]}>
      {activeRole === 'TRAVELER' && !isMobile && (
        <TouchableOpacity
          style={[styles.currencyPill, isMobile && styles.mobileCurrencyPill]}
          onPress={() => {
            setLocationMenuOpen(false);
            setCurrencyMenuOpen((value) => !value);
          }}
          activeOpacity={0.85}
        >
          <Text style={styles.currencyPillText}>{activeCurrencyMeta.label} {String.fromCharCode(9662)}</Text>
        </TouchableOpacity>
      )}
      <View style={[styles.userPill, isMobile && styles.mobileUserPill]}>
        <View style={styles.avatarCircle}><Text style={styles.avatarText}>{initials || 'T'}</Text></View>
        <Text style={[styles.userPillText, isCompactDesktop && styles.compactUserPillText, width < 480 && styles.narrowUserPillText]} numberOfLines={1}>
          {displayName} ({roleLabel}) {String.fromCharCode(9662)}
        </Text>
      </View>
      <TouchableOpacity
        style={[styles.logoutButton, isMobile && styles.mobileLogoutButton]}
        onPress={() => {
          setLocationMenuOpen(false);
          setCurrencyMenuOpen(false);
          onLogout();
        }}
        activeOpacity={0.85}
      >
        <Text style={styles.logoutText}>Log Out</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={styles.headerOuter}>
      <View style={[styles.headerBar, isMobile ? styles.mobileHeaderBar : styles.desktopHeaderBar]}>
        {isMobile ? (
          <>
            <View style={styles.mobileTopRow}>{brandContent}{rightContent}</View>
            {navigationContent}
          </>
        ) : (
          <>
            {brandContent}
            {navigationContent}
            {rightContent}
          </>
        )}
      </View>

      {/* Currency Dropdown */}
      {currencyMenuOpen && (
        <View style={styles.currencyDropdown}>
          <Text style={styles.dropdownHeading}>Display Currency</Text>
          {CURRENCY_OPTIONS.map((c) => (
            <TouchableOpacity
              key={c.code}
              style={[
                styles.dropdownItem,
                currency === c.code && styles.dropdownItemSelected,
              ]}
              onPress={() => {
                onSelectCurrency?.(c.code);
                setCurrencyMenuOpen(false);
              }}
            >
              <Text style={styles.dropdownItemText}>{c.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Location Dropdown */}
      {locationMenuOpen && (
        <View style={styles.locationDropdown}>
          <Text style={styles.dropdownHeading}>Select City · 25 km Radius</Text>
          {LOCATION_PRESETS.map((preset) => (
            <TouchableOpacity
              key={preset.id}
              style={styles.dropdownItem}
              onPress={() => handleChooseLocation(preset)}
            >
              <Text style={styles.dropdownItemText}>{preset.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Custom Location Modal */}
      <Modal
        visible={customModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCustomModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Set Custom Location</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="City or Neighborhood"
              placeholderTextColor="#94A3B8"
              value={customCity}
              onChangeText={setCustomCity}
            />
            <View style={styles.modalCoordsRow}>
              <TextInput
                style={[styles.modalInput, { flex: 1 }]}
                placeholder="Latitude"
                placeholderTextColor="#94A3B8"
                value={customLat}
                onChangeText={setCustomLat}
                keyboardType="numeric"
              />
              <TextInput
                style={[styles.modalInput, { flex: 1 }]}
                placeholder="Longitude"
                placeholderTextColor="#94A3B8"
                value={customLng}
                onChangeText={setCustomLng}
                keyboardType="numeric"
              />
            </View>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setCustomModalOpen(false)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSaveBtn}
                onPress={handleSaveCustom}
              >
                <Text style={styles.modalSaveText}>Apply</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  headerOuter: {
    position: 'relative',
    zIndex: 100,
    backgroundColor: '#FFFFFF',
  },
  headerBar: {
    minHeight: 72,
    paddingHorizontal: 28,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 2px 10px rgba(0,0,0,0.04)' }
      : {
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.04,
          shadowRadius: 8,
          elevation: 2,
        }),
  },
  desktopHeaderBar: { flexWrap: 'nowrap', gap: 12 },
  mobileHeaderBar: { minHeight: 0, paddingHorizontal: 10, paddingVertical: 8, flexWrap: 'wrap', gap: 4 },
  mobileTopRow: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  leftColumn: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    flexShrink: 0,
  },
  mobileLeftColumn: { flexShrink: 1 },
  brandLockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  mobileBrandLockup: { gap: 6 },
  brandMark: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: '#dbeafe',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mobileBrandMark: { width: 34, height: 34 },
  brandMarkText: {
    fontSize: 22,
  },
  brandLogo: {
    fontSize: 23,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
  },
  mobileBrandLogo: { fontSize: 18 },
  brandTagline: {
    color: '#334155',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
  },
  mobileBrandTagline: { display: 'none' },
  locationPill: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  locationPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  centerColumn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 0,
    flex: 1,
    justifyContent: 'center',
    minWidth: 0,
  },
  mobileCenterColumn: { flexBasis: '100%', width: '100%', flex: 1, minWidth: '100%', justifyContent: 'flex-start' },
  tabsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexGrow: 1, gap: 12 },
  desktopTabsRow: { paddingHorizontal: 4 },
  mobileTabsRow: { minWidth: '100%', paddingHorizontal: 10, paddingVertical: 8, justifyContent: 'flex-start', gap: 8 },
  navTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 20,
    paddingVertical: 11,
    paddingHorizontal: 15,
    minHeight: 44,
  },
  mobileNavTab: { flexShrink: 0, paddingVertical: 8, paddingHorizontal: 14 },
  compactDesktopNavTab: { paddingHorizontal: 9 },
  navTabActive: {
    backgroundColor: '#0284C7',
  },
  navTabInactive: {
    backgroundColor: 'transparent',
  },
  navTabHover: {
    backgroundColor: '#F8FAFC',
  },
  navTabText: {
    fontSize: 13,
  },
  navTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  navTabTextInactive: {
    color: '#475569',
    fontWeight: '500',
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  badgeActive: {
    backgroundColor: '#FFFFFF',
  },
  badgeInactive: {
    backgroundColor: '#0284C7',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  badgeTextActive: {
    color: '#0284C7',
  },
  badgeTextInactive: {
    color: '#FFFFFF',
  },
  workspaceBanner: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  rightColumn: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 10,
    justifyContent: 'flex-end',
    flexShrink: 0,
  },
  mobileRightColumn: { gap: 4, flexShrink: 0 },
  userPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderWidth: 1,
    borderRadius: 24,
    paddingVertical: 4,
    paddingLeft: 5,
    paddingRight: 12,
  },
  avatarCircle: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  userPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    maxWidth: 210,
  },
  compactUserPillText: { maxWidth: 92 },
  narrowUserPillText: { display: 'none' },
  mobileUserPill: { paddingRight: 5 },
  logoutButton: {
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 13,
  },
  logoutText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B91C1C',
  },
  currencyPill: {
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 11,
  },
  mobileCurrencyPill: { paddingHorizontal: 4 },
  mobileLogoutButton: { paddingHorizontal: 6 },
  currencyPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  currencyDropdown: {
    position: 'absolute',
    top: 64,
    right: 220,
    width: 170,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 6,
    zIndex: 200,
    gap: 2,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 10px 25px rgba(15,23,42,0.12)' }
      : {
          shadowColor: '#0F172A',
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.12,
          shadowRadius: 20,
          elevation: 8,
        }),
  },
  dropdownItemSelected: {
    backgroundColor: '#F0F9FF',
  },
  locationDropdown: {
    position: 'absolute',
    top: 64,
    left: 190,
    width: 240,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 6,
    zIndex: 200,
    gap: 2,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 10px 25px rgba(15,23,42,0.12)' }
      : {
          shadowColor: '#0F172A',
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.12,
          shadowRadius: 20,
          elevation: 8,
        }),
  },
  dropdownHeading: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  dropdownItem: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  dropdownItemText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0F172A',
  },
  modalCoordsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 4,
  },
  modalCancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  modalCancelText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  modalSaveBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#0284C7',
  },
  modalSaveText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
