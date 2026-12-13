const crypto = require('crypto');
const logger = require('./src/utils/logger');
const { connectPostgres, closePostgres, withTransaction } = require('./src/config/postgres');
const { connectMongo, closeMongo } = require('./src/config/mongo');
const { connectRedis, closeRedis, delCachePattern } = require('./src/config/redis');
const { initPostgresSchema } = require('./src/db/postgresSchema');
const TourContent = require('./src/models/TourContent');
const ReviewMedia = require('./src/models/ReviewMedia');

async function seed() {
  logger.info('Starting ExcursionOS 6-Tour Trivandrum polyglot seed...');

  await Promise.all([connectPostgres(), connectMongo(), connectRedis()]);
  await initPostgresSchema();

  const seeded = await withTransaction(async (client) => {
    await client.query('DELETE FROM bookings');
    await client.query('DELETE FROM tour_schedules');
    await client.query('DELETE FROM tours');
    await client.query('DELETE FROM guides');
    await client.query("DELETE FROM users WHERE role = 'guide'");
    await client.query('DELETE FROM outbox_events');

    // 1. Sample Traveler
    const travelerRes = await client.query(
      `INSERT INTO users (full_name, email, phone, role)
       VALUES ('Priya Nair', 'priya.nair@example.com', '+91-98470-11223', 'traveler')
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id, full_name`
    );
    const traveler = travelerRes.rows[0];

    // 2. 6 Real Trivandrum Excursions
    const tourDefs = [
      {
        slug: 'akkulam-lake-speedboat-backwater-safari',
        title: 'Akkulam Lake Speedboat & Backwater Safari',
        category: 'BOAT_CRUISE',
        location: 'Akkulam, Trivandrum',
        harbor: 'Akkulam Boat Club, Jetty #2',
        lat: 8.5280,
        lng: 76.8920,
        weather: 'WEATHER_SENSITIVE',
        duration: 90,
        priceCents: 2500,
        total: 12,
        remaining: 8,
        guideId: null,
        rating: 4.9,
      },
      {
        slug: 'padmanabhaswamy-temple-east-fort-heritage-trail',
        title: 'Sree Padmanabhaswamy Temple & East Fort Heritage Trail',
        category: 'WALKING_TOUR',
        location: 'East Fort, Trivandrum',
        harbor: 'East Fort Clock Tower Plaza, Gate A',
        lat: 8.4828,
        lng: 76.9436,
        weather: 'WEATHER_SENSITIVE',
        duration: 110,
        priceCents: 1800,
        total: 12,
        remaining: 5,
        guideId: null,
        rating: 4.9,
      },
      {
        slug: 'kovalam-lighthouse-beach-catamaran-sailing',
        title: 'Kovalam Lighthouse Beach Catamaran Sailing',
        category: 'BOAT_CRUISE',
        location: 'Kovalam, Trivandrum',
        harbor: 'Lighthouse Beach South Jetty, Berth 3',
        lat: 8.3988,
        lng: 76.9785,
        weather: 'WEATHER_SENSITIVE',
        duration: 105,
        priceCents: 3500,
        total: 10,
        remaining: 6,
        guideId: null,
        rating: 4.8,
      },
      {
        slug: 'poovar-island-mangrove-safari-golden-sand',
        title: 'Poovar Island Mangrove Safari & Golden Sand Beach',
        category: 'BOAT_CRUISE',
        location: 'Poovar, Trivandrum',
        harbor: 'Poovar Boat Club Slipway',
        lat: 8.3180,
        lng: 77.0620,
        weather: 'WEATHER_SENSITIVE',
        duration: 110,
        priceCents: 4000,
        total: 16,
        remaining: 10,
        guideId: null,
        rating: 4.9,
      },
      {
        slug: 'napier-royal-museum-art-gallery-vip-pass',
        title: 'Napier Royal Museum & Art Gallery VIP Pass',
        category: 'MUSEUM_INDOOR',
        location: 'Museum Junction, Trivandrum',
        harbor: 'Napier Museum Main Turnstile Gate',
        lat: 8.5085,
        lng: 76.9550,
        weather: 'ALL_WEATHER',
        duration: 120,
        priceCents: 1000,
        total: 60,
        remaining: 45,
        guideId: null,
        rating: 4.85,
      },
      {
        slug: 'veli-tourist-village-waterfront-gardens',
        title: 'Veli Tourist Village & Waterfront Gardens',
        category: 'MUSEUM_INDOOR',
        location: 'Veli, Trivandrum',
        harbor: 'Veli Lake Entry Turnstile',
        lat: 8.5120,
        lng: 76.8870,
        weather: 'ALL_WEATHER',
        duration: 105,
        priceCents: 800,
        total: 50,
        remaining: 30,
        guideId: null,
        rating: 4.75,
      },
    ];

    const insertedTours = [];
    const now = Date.now();
    const hourMs = 3600 * 1000;

    for (const td of tourDefs) {
      const operator = td.category === 'BOAT_CRUISE'
        ? (td.slug.startsWith('akkulam') || td.slug.startsWith('kovalam')
          ? { license: 'KL-MAR-2024-01', name: 'Kerala Coastal Catamarans' }
          : { license: 'KL-MAR-2024-02', name: 'Malabar Heritage Houseboats' })
        : { license: 'KL-WALK-2024-05', name: 'Travancore Historical Expeditions' };
      const tRes = await client.query(
        `INSERT INTO tours (
           slug, title, category, location, harbor_or_meeting_point,
           lat, lng, weather_suitability,
           duration_minutes, price_cents, currency, max_capacity, guide_id, rating_avg, review_count,
           operator_license, agency_name
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'USD', $11, $12, $13, 1, $14, $15)
         RETURNING *`,
        [
          td.slug,
          td.title,
          td.category,
          td.location,
          td.harbor,
          td.lat,
          td.lng,
          td.weather,
          td.duration,
          td.priceCents,
          td.total,
          td.guideId,
          td.rating,
          operator.license,
          operator.name,
        ]
      );
      const tour = tRes.rows[0];
      insertedTours.push(tour);

      const departures = [
        new Date(now + 2 * hourMs),
        new Date(now + 5 * hourMs),
        new Date(now + 24 * hourMs),
      ];
      for (const dep of departures) {
        dep.setMinutes(0, 0, 0);
        await client.query(
          `INSERT INTO tour_schedules (tour_id, departure_time, available_seats, booked_seats, status)
           VALUES ($1, $2, $3, $4, 'open')
           ON CONFLICT (tour_id, departure_time) DO NOTHING`,
          [tour.id, dep.toISOString(), td.remaining, td.total - td.remaining]
        );
      }
    }

    return { traveler, tours: insertedTours };
  });

  // 3. MongoDB Rich TourContent (Authentic Images, Itineraries & Inclusions)
  await TourContent.deleteMany({});
  const [t1, t2, t3, t4, t5, t6] = seeded.tours;

  await TourContent.insertMany([
    {
      tourId: t1.id,
      slug: t1.slug,
      summary: 'Speedboat safari across Akkulam Lake mangroves and the serene Veli Estuary.',
      itinerary: [
        { step: 1, title: 'Akkulam Boathouse', description: 'Boarding & safety briefing at Jetty #2.', durationMinutes: 20 },
        { step: 2, title: 'Veli Estuary Mangrove Channel', description: 'Navigate lush mangrove canopies and bird sanctuaries.', durationMinutes: 40 },
        { step: 3, title: 'Sunset Slipway', description: 'Golden-hour return glide to Akkulam Boat Club.', durationMinutes: 30 },
      ],
      inclusions: ['Life vests', 'Certified boat master', 'Bottled water included'],
      media: {
        heroImage: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?auto=format&fit=crop&w=1000&q=80',
        gallery: [],
      },
      tags: ['boating', 'akkulam', 'backwaters'],
    },
    {
      tourId: t2.id,
      slug: t2.slug,
      summary: 'Guided heritage walk through East Fort ramparts, Kuthiramalika Palace, and Agraharam lanes.',
      itinerary: [
        { step: 1, title: 'East Fort Ramparts', description: 'Meet your guide at Clock Tower Plaza Gate A.', durationMinutes: 25 },
        { step: 2, title: 'Kuthiramalika Palace Courtyard', description: 'Explore Travancore teakwood carvings and royal history.', durationMinutes: 45 },
        { step: 3, title: 'Temple Agraharam Street', description: 'Historic Brahmin quarter walk & heritage insights.', durationMinutes: 40 },
      ],
      inclusions: ['Certified historian', 'Audio headset', 'Temple dress code assistance'],
      media: {
        heroImage: 'https://images.unsplash.com/photo-1590050752117-238cb0fb12b1?auto=format&fit=crop&w=1000&q=80',
        gallery: [],
      },
      tags: ['walking', 'heritage', 'east-fort'],
    },
    {
      tourId: t3.id,
      slug: t3.slug,
      summary: 'Sail beneath the iconic Kovalam Lighthouse aboard a stabilized coastal catamaran.',
      itinerary: [
        { step: 1, title: 'South Jetty Boarding', description: 'Meet your guide at Berth 3.', durationMinutes: 15 },
        { step: 2, title: 'Lighthouse Bay Sailing', description: 'Open-water catamaran sailing along the rocky headland.', durationMinutes: 60 },
        { step: 3, title: "Eve's Beach Swell Point", description: 'Coastal panorama & return to South Jetty.', durationMinutes: 30 },
      ],
      inclusions: ['Life vests', 'Certified boat master', 'Bottled water included'],
      media: {
        heroImage: 'https://images.unsplash.com/photo-1544551763-46a013bb70d5?auto=format&fit=crop&w=1000&q=80',
        gallery: [],
      },
      tags: ['boating', 'kovalam', 'sailing'],
    },
    {
      tourId: t4.id,
      slug: t4.slug,
      summary: 'Neyyar River mangrove forest safari to the Poovar Golden Sand estuary.',
      itinerary: [
        { step: 1, title: 'Neyyar River Slip', description: 'Depart Poovar Boat Club Slipway.', durationMinutes: 20 },
        { step: 2, title: 'Mangrove Forest Canal', description: 'Quiet eco-cruise through dense mangrove tunnels.', durationMinutes: 50 },
        { step: 3, title: 'Golden Sand Estuary', description: 'Where the river meets the Arabian Sea.', durationMinutes: 40 },
      ],
      inclusions: ['Life vests', 'Certified boat master', 'Bottled water included'],
      media: {
        heroImage: 'https://images.unsplash.com/photo-1593693397690-362cb9666fc2?auto=format&fit=crop&w=1000&q=80',
        gallery: [],
      },
      tags: ['boating', 'poovar', 'mangroves'],
    },
    {
      tourId: t5.id,
      slug: t5.slug,
      summary: 'Self-guided VIP admission to Indo-Saracenic galleries, Travancore bronzes, and Raja Ravi Varma paintings.',
      itinerary: [
        { step: 1, title: 'Indo-Saracenic Art Wing', description: 'Direct turnstile entry with QR pass.', durationMinutes: 45 },
        { step: 2, title: 'Bronze Gallery', description: 'Ancient Chola & Travancore metal sculptures.', durationMinutes: 30 },
        { step: 3, title: 'Sri Chitra Art Gallery', description: 'Masterpieces of Indian & Mughal art.', durationMinutes: 45 },
      ],
      inclusions: ['All-galleries admission ticket', 'Digital audio guide access'],
      media: {
        heroImage: 'https://images.unsplash.com/photo-1566127444979-b3d2b654e3d7?auto=format&fit=crop&w=1000&q=80',
        gallery: [],
      },
      tags: ['museum', 'indoor', 'rain-proof', 'self-guided'],
    },
    {
      tourId: t6.id,
      slug: t6.slug,
      summary: 'Self-paced lakeside waterfront gardens, Kanayi Kunhiraman sculptures, and floating bridge.',
      itinerary: [
        { step: 1, title: 'Kanayi Sculptures', description: 'Explore monumental coastal sculptures.', durationMinutes: 30 },
        { step: 2, title: 'Veli Floating Bridge', description: 'Walk across the lagoon floating bridge.', durationMinutes: 30 },
        { step: 3, title: 'Waterfront Gardens', description: 'Relax along landscaped coastal lawns.', durationMinutes: 45 },
      ],
      inclusions: ['All-galleries admission ticket', 'Digital audio guide access'],
      media: {
        heroImage: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1000&q=80',
        gallery: [],
      },
      tags: ['gardens', 'veli', 'self-guided'],
    },
  ]);

  // 4. Sample Reviews in MongoDB
  await ReviewMedia.deleteMany({});
  await ReviewMedia.insertMany([
    {
      reviewId: crypto.randomUUID(),
      tourId: t1.id,
      guideId: null,
      userId: seeded.traveler.id,
      authorName: seeded.traveler.full_name,
      rating: 5,
      title: 'Mesmerizing sunset cruise!',
      comment: 'The guide navigated the Veli mangrove channels effortlessly. Best 90 minutes near Techno Park.',
      verifiedBooking: true,
      helpfulCount: 6,
    },
    {
      reviewId: crypto.randomUUID(),
      tourId: t2.id,
      guideId: null,
      userId: seeded.traveler.id,
      authorName: seeded.traveler.full_name,
      rating: 5,
      title: 'Incredible royal history walk',
      comment: 'The guide explained every detail of Kuthiramalika Palace and helped with temple dress code.',
      verifiedBooking: true,
      helpfulCount: 4,
    },
    {
      reviewId: crypto.randomUUID(),
      tourId: t5.id,
      guideId: null,
      userId: seeded.traveler.id,
      authorName: seeded.traveler.full_name,
      rating: 5,
      title: 'Seamless self-entry during rain',
      comment: 'Walked right into Napier Museum with the QR pass and explored at our own pace.',
      verifiedBooking: true,
      helpfulCount: 3,
    },
  ]);

  await delCachePattern('tours:*');
  await delCachePattern('tour:*');
  await delCachePattern('guides:*');

  logger.info('6-Tour Trivandrum seed completed successfully!', {
    toursCount: seeded.tours.length,
  });

  await Promise.all([closeRedis(), closeMongo(), closePostgres()]);
}

seed().catch((err) => {
  logger.error('Seed failed', { error: err.message, stack: err.stack });
  process.exit(1);
});
