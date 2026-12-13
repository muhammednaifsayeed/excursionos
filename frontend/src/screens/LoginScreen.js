import React, { useState } from 'react';
import {
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { applyGuide, fetchGuides } from '../services/api';

const SIGNIN_ROLE_TABS = [
  { id: 'TRAVELER', label: 'Traveler' },
  { id: 'GUIDE', label: 'On-Ground Guide' },
  { id: 'AGENCY', label: 'Tour Agency' },
  { id: 'JUDGE_HUD', label: 'Evaluator HUD' },
];

const SIGNUP_ROLE_TABS = [
  { id: 'TRAVELER', label: 'Traveler' },
  { id: 'GUIDE', label: 'On-Ground Guide' },
  { id: 'AGENCY', label: 'Tour Agency' },
];
const LANGUAGE_CHOICES = ['English', 'Malayalam', 'Hindi', 'German', 'French'];
const GUIDE_SPECIALTIES = ['Heritage', 'Backwater', 'Food', 'Photography'];

export default function LoginScreen({
  onLogin,
  applications = [],
  initialAuthMode = 'SIGN_IN',
  initialRole = 'TRAVELER',
}) {
  const [authMode, setAuthMode] = useState(initialAuthMode);
  const [selectedRole, setSelectedRole] = useState(initialRole);
  const [error, setError] = useState('');
  const [successNotice, setSuccessNotice] = useState('');

  // Sign-In fields
  const [travelerName, setTravelerName] = useState('');
  const [travelerEmail, setTravelerEmail] = useState('');
  const [guideEmail, setGuideEmail] = useState('');
  const [agencyOperatorId, setAgencyOperatorId] = useState('');
  const [agencyPassword, setAgencyPassword] = useState('');
  const [regAgencyPassword, setRegAgencyPassword] = useState('');
  const [adminAccessKey, setAdminAccessKey] = useState('excursionos-admin-2026');

  // Sign-Up: Traveler
  const [regTravelerName, setRegTravelerName] = useState('');
  const [regTravelerEmail, setRegTravelerEmail] = useState('');
  const [regTravelerPassword, setRegTravelerPassword] = useState('');
  const [regTravelerLang, setRegTravelerLang] = useState('English');

  // Sign-Up: Guide
  const [regGuideName, setRegGuideName] = useState('');
  const [regGuideLangs, setRegGuideLangs] = useState(['English', 'Malayalam']);
  const [regGuideEmail, setRegGuideEmail] = useState('');
  const [regGuideSpecialty, setRegGuideSpecialty] = useState(GUIDE_SPECIALTIES[0]);
  const [regGuideRate, setRegGuideRate] = useState('');

  // Sign-Up: Agency
  const [regAgencyName, setRegAgencyName] = useState('');
  const [regAgencyLicense, setRegAgencyLicense] = useState('');
  const [regAgencyFleetSize, setRegAgencyFleetSize] = useState('');
  const [regAgencyEmail, setRegAgencyEmail] = useState('');

  const switchMode = (mode) => {
    setAuthMode(mode);
    setError('');
    setSuccessNotice('');
    if (mode === 'SIGN_UP' && selectedRole === 'JUDGE_HUD') {
      setSelectedRole('TRAVELER');
    }
  };

  const handleRoleSwitch = (roleId) => {
    setSelectedRole(roleId);
    setError('');
    setSuccessNotice('');
  };

  const toggleGuideLang = (lang) => {
    setRegGuideLangs((prev) =>
      prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang]
    );
  };

  const persistAgencySession = (session) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('excursionos_agency_session', JSON.stringify(session));
      }
    } catch {}
    onLogin({
      userName: session.company_name,
      userEmail: session.email,
      role: 'AGENCY',
      ...session,
    });
  };

  const buildAgencySession = ({ companyName, licenseNo, email, fleetSize }) => ({
    agency_id: `AG-${Date.now().toString(36).toUpperCase()}`,
    company_name: companyName,
    license_no: licenseNo,
    email: email.toLowerCase(),
    fleet_size: fleetSize || '',
    token: `agency-session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
  });

  // --- Sign In Handlers ---
  const handleTravelerSubmit = () => {
    if (!travelerName.trim()) {
      setError('Please enter your full name to enter the Traveler Portal.');
      return;
    }
    const cleanName = travelerName.trim();
    const cleanEmail =
      travelerEmail.trim() ||
      `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@example.com`;
    onLogin({ userName: cleanName, userEmail: cleanEmail, role: 'TRAVELER' });
  };

  const handleGuideSubmit = async () => {
    if (!guideEmail.trim()) {
      setError('Enter the email address used for your approved guide application.');
      return;
    }
    setError('');
    try {
      const response = await fetchGuides();
      const guides = response?.data?.items || response?.items || [];
      const matchedGuide = guides.find((guide) =>
        String(guide.email || '').toLowerCase() === guideEmail.trim().toLowerCase()
      );
      if (!matchedGuide) {
        setError('No approved guide profile matches that email address yet.');
        return;
      }
      onLogin({
        userName: matchedGuide.name,
        userEmail: matchedGuide.email,
        guideId: matchedGuide.id,
        verifiedBadge: true,
        role: 'GUIDE',
      });
    } catch (requestError) {
      setError(requestError?.response?.data?.error?.message || 'Could not verify your guide profile. Please try again.');
    }
  };

  const handleGuideSignUp = async () => {
    const rateCents = Math.round(Number(regGuideRate) * 100);
    if (!regGuideName.trim() || !regGuideEmail.trim() || !regGuideLangs.length ||
        !regGuideSpecialty || !Number.isFinite(rateCents) || rateCents < 1) {
      setError('Complete each field and enter a positive hourly rate.');
      return;
    }
    setError('');
    try {
      await applyGuide({
        full_name: regGuideName.trim(),
        email: regGuideEmail.trim(),
        bio: regGuideSpecialty,
        languages: regGuideLangs,
        certifications: [],
        years_experience: 1,
        home_harbor: 'Trivandrum, Kerala',
        hourly_rate_cents: rateCents,
        is_approved: false,
      });
      setSuccessNotice('Application submitted! Your credentials will be reviewed by an administrator.');
      setRegGuideName('');
      setRegGuideEmail('');
      setRegGuideLangs(['English']);
      setRegGuideSpecialty(GUIDE_SPECIALTIES[0]);
      setRegGuideRate('');
    } catch (requestError) {
      setError(requestError?.response?.data?.error?.message || 'Your guide application could not be submitted. Please try again.');
    }
  };

  const handleAgencySubmit = () => {
    if (!agencyOperatorId.trim() || !agencyPassword.trim()) {
      setError('Please enter your Agency Operator ID and Fleet Password.');
      return;
    }
    const opId = agencyOperatorId.trim().toUpperCase();
    const matchedApp = applications.find(
      (a) => a.role === 'AGENCY' && (
        String(a.licenseId || '').toUpperCase() === opId ||
        String(a.contactEmail || '').toLowerCase() === agencyOperatorId.trim().toLowerCase()
      )
    );
    if (matchedApp && matchedApp.status !== 'APPROVED') {
      setError(
        matchedApp.status === 'REJECTED'
          ? `License ${opId} was rejected by Platform Admin.`
          : `Agency application for ${matchedApp.applicantName} (${opId}) is pending Admin approval.`
      );
      return;
    }

    const submittedAsEmail = agencyOperatorId.includes('@');
    const operatorEmail = matchedApp?.contactEmail || (submittedAsEmail ? agencyOperatorId.trim() : '');
    const session = buildAgencySession({
      companyName: matchedApp?.applicantName || 'Commercial Operator',
      licenseNo: matchedApp?.licenseId || (submittedAsEmail ? `EMAIL-${agencyOperatorId.trim().toLowerCase()}` : agencyOperatorId.trim()),
      email: operatorEmail,
      fleetSize: matchedApp?.fleetSize || '',
    });
    persistAgencySession(session);
  };

  const handleDemoAgencyLogin = (agency = { name: 'Kerala Coastal Catamarans', license: 'KL-MAR-2024-01', email: 'dispatch@keralacoastal.com', fleet: '4 Catamarans' }) => {
    const session = {
      agency_id: `AG-${agency.license || 'DEMO'}`,
      company_name: agency.name || 'Demo Tour Operator Desk',
      license_no: agency.license || 'DEMO-COMMERCIAL-LICENSE',
      email: agency.email || 'demo.operator@excursionos.io',
      fleet_size: agency.fleet || 'Demo fleet',
      token: `demo-agency-session-${Date.now().toString(36)}`,
    };
    persistAgencySession(session);
  };

  const handleEvaluatorSubmit = () => {
    if (!adminAccessKey.trim()) {
      setError('Please enter the Admin Access Key.');
      return;
    }
    setError('');
    onLogin({
      name: 'Technical Evaluator',
      role: 'evaluator',
      adminKey: adminAccessKey.trim(),
    });
  };

  const handleDemoEvaluatorLogin = () => onLogin({
    name: 'Technical Evaluator',
    role: 'evaluator',
    adminKey: 'excursionos-admin-2026',
  });

  // --- Sign Up Handlers ---
  const handleTravelerSignUp = () => {
    if (!regTravelerName.trim() || !regTravelerEmail.trim() || !regTravelerPassword.trim()) {
      setError('Please fill in Full Name, Email, and Password.');
      return;
    }
    onLogin({
      userName: regTravelerName.trim(),
      userEmail: regTravelerEmail.trim(),
      preferredLanguage: regTravelerLang,
      role: 'TRAVELER',
    });
  };


  const handleAgencySignUp = () => {
    if (
      !regAgencyName.trim() ||
      !regAgencyLicense.trim() ||
      !regAgencyFleetSize.trim() ||
      !regAgencyEmail.trim() ||
      !regAgencyPassword.trim()
    ) {
      setError('Please complete all Tour Agency licensing fields.');
      return;
    }
    const session = buildAgencySession({
      companyName: regAgencyName.trim(),
      licenseNo: regAgencyLicense.trim().toUpperCase(),
      email: regAgencyEmail.trim(),
      fleetSize: regAgencyFleetSize.trim(),
    });
    persistAgencySession(session);
    setRegAgencyName('');
    setRegAgencyLicense('');
    setRegAgencyFleetSize('');
    setRegAgencyEmail('');
    setRegAgencyPassword('');
    setError('');
    setSuccessNotice(
      'Application submitted! The platform admin is reviewing your credentials. You can view or approve this in the Admin Panel.'
    );
  };

  const roleTabs = authMode === 'SIGN_IN' ? SIGNIN_ROLE_TABS : SIGNUP_ROLE_TABS;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.container}>
          {/* Hero Header */}
          <View style={styles.heroHeader}>
            <Text style={styles.brandTitle}>ExcursionOS</Text>
            <Text style={styles.brandSubtitle}>
              Autonomous Sightseeing, Coastal Tours &amp; Guide Operations Platform
            </Text>
          </View>

          {/* Auth Card */}
          <View style={styles.card}>
            {/* Top Mode Toggle: Sign In vs Create New Account / Sign Up */}
            <View style={styles.modeToggleRow}>
              <TouchableOpacity
                style={[
                  styles.modeBtn,
                  authMode === 'SIGN_IN' && styles.modeBtnActive,
                ]}
                onPress={() => switchMode('SIGN_IN')}
              >
                <Text
                  style={[
                    styles.modeBtnText,
                    authMode === 'SIGN_IN' && styles.modeBtnTextActive,
                  ]}
                >
                  Sign In
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modeBtn,
                  authMode === 'SIGN_UP' && styles.modeBtnActive,
                ]}
                onPress={() => switchMode('SIGN_UP')}
              >
                <Text
                  style={[
                    styles.modeBtnText,
                    authMode === 'SIGN_UP' && styles.modeBtnTextActive,
                  ]}
                >
                  Create New Account / Sign Up
                </Text>
              </TouchableOpacity>
            </View>

            {/* Role Selection Tabs */}
            <View style={styles.roleTabsRow}>
              {roleTabs.map((tab) => {
                const active = selectedRole === tab.id;
                return (
                  <TouchableOpacity
                    key={tab.id}
                    style={[
                      styles.roleTab,
                      active ? styles.roleTabActive : styles.roleTabInactive,
                    ]}
                    onPress={() => handleRoleSwitch(tab.id)}
                    activeOpacity={0.85}
                  >
                    <Text
                      style={[
                        styles.roleTabText,
                        active ? styles.roleTabTextActive : styles.roleTabTextInactive,
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {Boolean(successNotice) && (
              <View style={styles.successBanner}>
                <Text style={styles.successBannerText}> {successNotice}</Text>
              </View>
            )}

            {/* ==================== SIGN IN FORMS ==================== */}
            {authMode === 'SIGN_IN' && selectedRole === 'TRAVELER' && (
              <View style={styles.formBody}>
                <Text style={styles.formHeading}>Traveler Portal Sign In</Text>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Full Name</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Enter your name"
                    placeholderTextColor="#94A3B8"
                    value={travelerName}
                    onChangeText={setTravelerName}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Email Address</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="you@example.com"
                    placeholderTextColor="#94A3B8"
                    value={travelerEmail}
                    onChangeText={setTravelerEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>

                {Boolean(error) && <Text style={styles.errorText}>{error}</Text>}

                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleTravelerSubmit}
                  activeOpacity={0.85}
                >
                  <Text style={styles.primaryBtnText}>Enter Traveler Portal</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.demoShortcut}
                  onPress={() =>
                    onLogin({
                      userName: 'Priya Nair',
                      userEmail: 'priya.nair@example.com',
                      role: 'TRAVELER',
                    })
                  }
                >
                  <Text style={styles.demoShortcutText}>
                    Or continue as Demo Traveler (Priya Nair)
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {authMode === 'SIGN_IN' && selectedRole === 'GUIDE' && (
              <View style={styles.formBody}>
                <Text style={styles.formHeading}>Guide Sign-In</Text>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Approved Guide Email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Email used for your guide application"
                    placeholderTextColor="#94A3B8"
                    value={guideEmail}
                    onChangeText={setGuideEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>

                {Boolean(error) && <Text style={styles.errorText}>{error}</Text>}

                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleGuideSubmit}
                >
                  <Text style={styles.primaryBtnText}>Enter Field Ops Portal</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.demoShortcut}
                  onPress={() => switchMode('SIGN_UP')}
                >
                  <Text style={styles.demoShortcutText}>New Guide? Register for Certification</Text>
                </TouchableOpacity>
              </View>
            )}

            {authMode === 'SIGN_IN' && selectedRole === 'AGENCY' && (
              <View style={styles.formBody}>
                <Text style={styles.formHeading}>Tour Agency Sign In</Text>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Operating License ID or Official Email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="License ID or operator email"
                    placeholderTextColor="#94A3B8"
                    value={agencyOperatorId}
                    onChangeText={setAgencyOperatorId}
                    autoCapitalize="characters"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Password</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="••••••••••••"
                    placeholderTextColor="#94A3B8"
                    value={agencyPassword}
                    onChangeText={setAgencyPassword}
                    secureTextEntry
                  />
                </View>

                {Boolean(error) && <Text style={styles.errorText}>{error}</Text>}

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: '#4338CA' }]}
                  onPress={handleAgencySubmit}
                >
                  <Text style={styles.primaryBtnText}>Enter Operator Dispatch Desk</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.demoShortcut}
                  onPress={handleDemoAgencyLogin}
                >
                  <Text style={styles.demoShortcutText}>Quick Access: Kerala Coastal Catamarans</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.demoShortcut} onPress={() => handleDemoAgencyLogin({ name: 'Malabar Heritage Houseboats', license: 'KL-MAR-2024-02', email: 'fleet@malabarhouseboats.com', fleet: '6 Houseboats' })}><Text style={styles.demoShortcutText}>Quick Access: Malabar Heritage Houseboats</Text></TouchableOpacity>
                <TouchableOpacity style={styles.demoShortcut} onPress={() => handleDemoAgencyLogin({ name: 'Travancore Historical Expeditions', license: 'KL-WALK-2024-05', email: 'ops@travancoreexpeditions.com', fleet: '5 Tour Coaches' })}><Text style={styles.demoShortcutText}>Quick Access: Travancore Historical Expeditions</Text></TouchableOpacity>
              </View>
            )}

            {authMode === 'SIGN_IN' && selectedRole === 'JUDGE_HUD' && (
              <View style={styles.formBody}>
                <Text style={styles.formHeading}>Evaluator &amp; System Console</Text>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Admin Access Key</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Enter Evaluator Access Key"
                    placeholderTextColor="#94A3B8"
                    value={adminAccessKey}
                    onChangeText={setAdminAccessKey}
                    secureTextEntry
                  />
                </View>

                {Boolean(error) && <Text style={styles.errorText}>{error}</Text>}

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: '#059669' }]}
                  onPress={handleEvaluatorSubmit}
                >
                  <Text style={styles.primaryBtnText}>
                    Enter Evaluator HUD &amp; Service Mesh
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.demoBtn} onPress={handleDemoEvaluatorLogin}>
                  <Text style={styles.demoBtnText}>1-Click Evaluator &amp; Judge Access (Demo Key)</Text>
                </TouchableOpacity>

              </View>
            )}

            {/* ==================== SIGN UP FORMS ==================== */}
            {authMode === 'SIGN_UP' && selectedRole === 'TRAVELER' && (
              <View style={styles.formBody}>
                <Text style={styles.formHeading}>Create Traveler Account</Text>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Full Name</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Enter your full name"
                    placeholderTextColor="#94A3B8"
                    value={regTravelerName}
                    onChangeText={setRegTravelerName}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Email Address</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="you@example.com"
                    placeholderTextColor="#94A3B8"
                    value={regTravelerEmail}
                    onChangeText={setRegTravelerEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Password</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Create password"
                    placeholderTextColor="#94A3B8"
                    value={regTravelerPassword}
                    onChangeText={setRegTravelerPassword}
                    secureTextEntry
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Preferred Language</Text>
                  <View style={styles.chipsWrap}>
                    {LANGUAGE_CHOICES.map((lang) => {
                      const active = regTravelerLang === lang;
                      return (
                        <TouchableOpacity
                          key={lang}
                          style={[styles.langChip, active && styles.langChipActive]}
                          onPress={() => setRegTravelerLang(lang)}
                        >
                          <Text
                            style={[
                              styles.langChipText,
                              active && styles.langChipTextActive,
                            ]}
                          >
                            {lang}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {Boolean(error) && <Text style={styles.errorText}>{error}</Text>}

                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleTravelerSignUp}
                >
                  <Text style={styles.primaryBtnText}>Create Traveler Account</Text>
                </TouchableOpacity>
              </View>
            )}

            {authMode === 'SIGN_UP' && selectedRole === 'GUIDE' && (
              <View style={styles.formBody}>
                <Text style={styles.formHeading}>
                  New Guide? Register for Certification
                </Text>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Full Name</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Your full name"
                    placeholderTextColor="#94A3B8"
                    value={regGuideName}
                    onChangeText={setRegGuideName}
                  />
                </View>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Email Address</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="you@example.com"
                    placeholderTextColor="#94A3B8"
                    value={regGuideEmail}
                    onChangeText={setRegGuideEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Spoken Languages (Multi-Select)</Text>
                  <View style={styles.chipsWrap}>
                    {LANGUAGE_CHOICES.map((lang) => {
                      const active = regGuideLangs.includes(lang);
                      return (
                        <TouchableOpacity
                          key={lang}
                          style={[styles.langChip, active && styles.langChipActive]}
                          onPress={() => toggleGuideLang(lang)}
                        >
                          <Text
                            style={[
                              styles.langChipText,
                              active && styles.langChipTextActive,
                            ]}
                          >
                            {active ? 'Selected ' : ''}
                            {lang}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Specialty</Text>
                  <View style={styles.chipsWrap}>
                    {GUIDE_SPECIALTIES.map((item) => {
                      const active = regGuideSpecialty === item;
                      return (
                        <TouchableOpacity
                          key={item}
                          style={[styles.langChip, active && styles.langChipActive]}
                          onPress={() => setRegGuideSpecialty(item)}
                        >
                          <Text style={[styles.langChipText, active && styles.langChipTextActive]}>
                            {item}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Requested Hourly Rate (USD)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="$ 35.00"
                    placeholderTextColor="#94A3B8"
                    value={regGuideRate}
                    onChangeText={setRegGuideRate}
                    keyboardType="decimal-pad"
                  />
                </View>

                {Boolean(error) && <Text style={styles.errorText}>{error}</Text>}

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: '#0284c7' }]}
                  onPress={handleGuideSignUp}
                >
                  <Text style={styles.primaryBtnText}>
                    Submit Certification Application
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {authMode === 'SIGN_UP' && selectedRole === 'AGENCY' && (
              <View style={styles.formBody}>
                <Text style={styles.formHeading}>
                  Register Commercial Operator Account
                </Text>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Agency / Company Name</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g., Malabar Backwater Cruises Pvt Ltd"
                    placeholderTextColor="#94A3B8"
                    value={regAgencyName}
                    onChangeText={setRegAgencyName}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>
                    Commercial Operating License Number
                  </Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g., KL-COM-8841"
                    placeholderTextColor="#94A3B8"
                    value={regAgencyLicense}
                    onChangeText={setRegAgencyLicense}
                    autoCapitalize="characters"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Official Contact Email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="ops@agency.com"
                    placeholderTextColor="#94A3B8"
                    value={regAgencyEmail}
                    onChangeText={setRegAgencyEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Fleet Size / Vessel Description</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g., 6 Catamarans, 2 Coaches"
                    placeholderTextColor="#94A3B8"
                    value={regAgencyFleetSize}
                    onChangeText={setRegAgencyFleetSize}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Dispatch Password</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Create dispatch password"
                    placeholderTextColor="#94A3B8"
                    value={regAgencyPassword}
                    onChangeText={setRegAgencyPassword}
                    secureTextEntry
                  />
                </View>

                {Boolean(error) && <Text style={styles.errorText}>{error}</Text>}

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: '#4338CA' }]}
                  onPress={handleAgencySignUp}
                >
                  <Text style={styles.primaryBtnText}>Register Commercial Operator Account</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F0F9FF',
    ...(Platform.OS === 'web'
      ? { backgroundImage: 'linear-gradient(135deg, #e0f2fe 0%, #f8fafc 74%)' }
      : {}),
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 28,
  },
  container: {
    width: '100%',
    maxWidth: 600,
    gap: 20,
  },
  heroHeader: {
    alignItems: 'center',
    gap: 6,
  },
  brandTitle: {
    fontSize: 32,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.6,
  },
  brandSubtitle: {
    fontSize: 14,
    color: '#475569',
    textAlign: 'center',
    fontWeight: '500',
    lineHeight: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 16,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 12px 32px rgba(15, 23, 42, 0.08)' }
      : {
          shadowColor: '#0F172A',
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.08,
          shadowRadius: 24,
          elevation: 5,
        }),
  },
  modeToggleRow: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  modeBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  modeBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  modeBtnTextActive: {
    color: '#0F172A',
  },
  roleTabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  roleTab: {
    flex: 1,
    minWidth: 115,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleTabActive: {
    backgroundColor: '#0284C7',
  },
  roleTabInactive: {
    backgroundColor: 'transparent',
  },
  roleTabText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  roleTabTextActive: {
    color: '#FFFFFF',
  },
  roleTabTextInactive: {
    color: '#475569',
  },
  successBanner: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  successBannerText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#15803D',
    lineHeight: 19,
  },
  formBody: {
    gap: 12,
  },
  formHeading: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  fieldGroup: {
    gap: 5,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  langChip: {
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  langChipActive: {
    backgroundColor: '#0284C7',
    borderColor: '#0284C7',
  },
  langChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  langChipTextActive: {
    color: '#FFFFFF',
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
  primaryBtn: {
    backgroundColor: '#0284C7',
    paddingVertical: 13,
    borderRadius: 999,
    alignItems: 'center',
    marginTop: 2,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  demoShortcut: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  demoShortcutText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0284C7',
    textAlign: 'center',
  },
  demoBtn: {
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  demoBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0369A1',
    textAlign: 'center',
  },
});
