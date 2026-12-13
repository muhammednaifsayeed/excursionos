const { query, withTransaction } = require('../config/postgres');
const { delCachePattern } = require('../config/redis');
const logger = require('../utils/logger');

const MOCK_GUIDE_NAMES = [
  'Captain Elena Vance',
  'Marco Bellini',
  'Captain Anand Kumar',
  'Meera Nambiar',
  'Captain Suresh Nair',
  'Captain Rajesh Pillai',
];

const SCHEMA_SQL = `
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(180) UNIQUE NOT NULL,
  phone VARCHAR(40),
  role VARCHAR(30) NOT NULL DEFAULT 'traveler' CHECK (role IN ('traveler', 'guide', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS guides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bio TEXT NOT NULL,
  languages TEXT[] NOT NULL DEFAULT ARRAY['English'],
  certifications TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  years_experience INT NOT NULL DEFAULT 1,
  home_harbor VARCHAR(160) NOT NULL,
  hourly_rate_cents INT CHECK (hourly_rate_cents IS NULL OR hourly_rate_cents >= 0),
  rating_avg NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  review_count INT NOT NULL DEFAULT 0,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  application_status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (application_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id)
);

ALTER TABLE guides ADD COLUMN IF NOT EXISTS license_no VARCHAR(100);
ALTER TABLE guides ADD COLUMN IF NOT EXISTS specialties TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE guides ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE guides ADD COLUMN IF NOT EXISTS total_tours_completed INT NOT NULL DEFAULT 0;
ALTER TABLE guides ADD COLUMN IF NOT EXISTS avatar_url TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS guides_license_no_unique_idx ON guides (license_no) WHERE license_no IS NOT NULL AND license_no <> '';

CREATE TABLE IF NOT EXISTS guide_hires (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_reference VARCHAR(40) UNIQUE NOT NULL,
  guide_id UUID NOT NULL REFERENCES guides(id) ON DELETE RESTRICT,
  traveler_name VARCHAR(120) NOT NULL,
  traveler_email VARCHAR(180) NOT NULL,
  scheduled_for TIMESTAMPTZ NOT NULL,
  duration_hours INT NOT NULL DEFAULT 4 CHECK (duration_hours > 0),
  total_cents INT NOT NULL CHECK (total_cents >= 0),
  status VARCHAR(30) NOT NULL DEFAULT 'confirmed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(160) UNIQUE NOT NULL,
  title VARCHAR(200) NOT NULL,
  category VARCHAR(50) NOT NULL,
  location VARCHAR(160) NOT NULL,
  harbor_or_meeting_point VARCHAR(200) NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  image_url TEXT,
  weather_suitability VARCHAR(40) NOT NULL DEFAULT 'WEATHER_SENSITIVE',
  duration_minutes INT NOT NULL CHECK (duration_minutes > 0),
  price_cents INT NOT NULL CHECK (price_cents >= 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  max_capacity INT NOT NULL CHECK (max_capacity > 0),
  guide_id UUID REFERENCES guides(id) ON DELETE RESTRICT,
  operator_license VARCHAR(120),
  agency_name VARCHAR(200),
  rating_avg NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  review_count INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent schema migrations for existing tables
ALTER TABLE tours ALTER COLUMN guide_id DROP NOT NULL;
ALTER TABLE tours ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;
ALTER TABLE tours ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;
ALTER TABLE tours ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE tours ADD COLUMN IF NOT EXISTS weather_suitability VARCHAR(40) NOT NULL DEFAULT 'WEATHER_SENSITIVE';
ALTER TABLE tours ADD COLUMN IF NOT EXISTS operator_license VARCHAR(120);
ALTER TABLE tours ADD COLUMN IF NOT EXISTS agency_name VARCHAR(200);
ALTER TABLE tours DROP CONSTRAINT IF EXISTS tours_category_check;
ALTER TABLE tours ADD CONSTRAINT tours_category_check CHECK (
  category IN (
    'BOAT_CRUISE', 'MUSEUM_INDOOR', 'WALKING_TOUR', 'CULTURAL_SHOW', 'MOUNTAIN_TREK',
    'boat_tour', 'sightseeing', 'walking_guide', 'island_hopping', 'sunset_cruise'
  )
);

CREATE TABLE IF NOT EXISTS tour_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_id UUID NOT NULL REFERENCES tours(id) ON DELETE CASCADE,
  departure_time TIMESTAMPTZ NOT NULL,
  available_seats INT NOT NULL CHECK (available_seats >= 0),
  booked_seats INT NOT NULL DEFAULT 0 CHECK (booked_seats >= 0),
  guide_checked_in BOOLEAN NOT NULL DEFAULT FALSE,
  guide_checked_in_at TIMESTAMPTZ,
  guide_checkin_lat DOUBLE PRECISION,
  guide_checkin_lng DOUBLE PRECISION,
  status VARCHAR(30) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'full', 'departed', 'cancelled')),
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tour_id, departure_time)
);

CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_reference VARCHAR(40) UNIQUE NOT NULL,
  tour_id UUID NOT NULL REFERENCES tours(id) ON DELETE RESTRICT,
  schedule_id UUID NOT NULL REFERENCES tour_schedules(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  guest_count INT NOT NULL CHECK (guest_count > 0),
  passenger_name VARCHAR(120) NOT NULL,
  total_cents INT NOT NULL CHECK (total_cents >= 0),
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  status VARCHAR(30) NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'CONFIRMED', 'cancelled', 'completed', 'BOARDED', 'REFUNDED', 'WEATHER_ALERT')),
  hmac_token VARCHAR(64),
  slot TEXT,
  refund_reference VARCHAR(80) UNIQUE,
  special_requests TEXT,
  idempotency_key VARCHAR(120) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent migrations for existing installations.
ALTER TABLE guides ALTER COLUMN is_verified SET DEFAULT FALSE;
ALTER TABLE guides ADD COLUMN IF NOT EXISTS application_status VARCHAR(20) NOT NULL DEFAULT 'PENDING';
UPDATE guides SET application_status = 'APPROVED'
  WHERE is_verified = TRUE AND application_status = 'PENDING';
ALTER TABLE guides DROP CONSTRAINT IF EXISTS guides_application_status_check;
ALTER TABLE guides ADD CONSTRAINT guides_application_status_check
  CHECK (application_status IN ('PENDING', 'APPROVED', 'REJECTED'));
ALTER TABLE guides ADD COLUMN IF NOT EXISTS hourly_rate_cents INT
  CHECK (hourly_rate_cents IS NULL OR hourly_rate_cents >= 0);
ALTER TABLE tour_schedules ADD COLUMN IF NOT EXISTS guide_checked_in BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE tour_schedules ADD COLUMN IF NOT EXISTS guide_checked_in_at TIMESTAMPTZ;
ALTER TABLE tour_schedules ADD COLUMN IF NOT EXISTS guide_checkin_lat DOUBLE PRECISION;
ALTER TABLE tour_schedules ADD COLUMN IF NOT EXISTS guide_checkin_lng DOUBLE PRECISION;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS hmac_token VARCHAR(64);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS passenger_name VARCHAR(120);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS slot TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_reference VARCHAR(80);
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_status_check CHECK (status IN ('confirmed', 'CONFIRMED', 'cancelled', 'completed', 'BOARDED', 'REFUNDED', 'WEATHER_ALERT'));
UPDATE bookings b SET passenger_name = u.full_name FROM users u
  WHERE b.user_id = u.id AND b.passenger_name IS NULL;
ALTER TABLE bookings ALTER COLUMN passenger_name SET NOT NULL;
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_status_check
  CHECK (status IN ('confirmed', 'CONFIRMED', 'cancelled', 'completed', 'BOARDED', 'REFUNDED'));

CREATE TABLE IF NOT EXISTS booking_refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE RESTRICT,
  refund_reference VARCHAR(80) NOT NULL UNIQUE,
  amount_cents INT NOT NULL CHECK (amount_cents >= 0),
  currency VARCHAR(10) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agencies (
  license_no VARCHAR(120) PRIMARY KEY,
  company_name VARCHAR(200) NOT NULL,
  fleet_size VARCHAR(100) NOT NULL,
  email VARCHAR(180) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS outbox_events (
  id BIGSERIAL PRIMARY KEY,
  event_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  aggregate_type VARCHAR(80) NOT NULL,
  aggregate_id VARCHAR(120) NOT NULL,
  event_type VARCHAR(120) NOT NULL,
  payload JSONB NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'failed')),
  retry_count INT NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_tours_category_active ON tours(category, is_active);
CREATE INDEX IF NOT EXISTS idx_tours_location ON tours(location);
CREATE INDEX IF NOT EXISTS idx_schedules_tour_time ON tour_schedules(tour_id, departure_time);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_schedule ON bookings(schedule_id);
CREATE INDEX IF NOT EXISTS idx_outbox_pending ON outbox_events(status, created_at) WHERE status = 'pending';
`;

async function initPostgresSchema() {
  await query(SCHEMA_SQL);
  await query(
    `INSERT INTO agencies (license_no, company_name, fleet_size, email) VALUES
      ('KL-MAR-2024-01', 'Kerala Coastal Catamarans', '4 Catamarans', 'dispatch@keralacoastal.com'),
      ('KL-MAR-2024-02', 'Malabar Heritage Houseboats', '6 Houseboats', 'fleet@malabarhouseboats.com'),
      ('KL-WALK-2024-05', 'Travancore Historical Expeditions', '5 Tour Coaches', 'ops@travancoreexpeditions.com')
     ON CONFLICT (license_no) DO NOTHING`
  );
  const deletedGuides = await withTransaction(async (client) => {
    await client.query(
      `UPDATE tours SET guide_id = NULL
       WHERE guide_id IN (
         SELECT g.id FROM guides g JOIN users u ON u.id = g.user_id
         WHERE u.full_name = ANY($1::text[])
       )`,
      [MOCK_GUIDE_NAMES]
    );
    return client.query(
      `DELETE FROM guides g USING users u
       WHERE g.user_id = u.id AND u.full_name = ANY($1::text[])`,
      [MOCK_GUIDE_NAMES]
    );
  });
  await delCachePattern('guides:*');
  if (deletedGuides.rowCount > 0) {
    logger.warn(`Removed ${deletedGuides.rowCount} retired mock guide profile(s)`);
  }
  logger.info('PostgreSQL schema verified/initialized');
}

module.exports = {
  initPostgresSchema,
};
