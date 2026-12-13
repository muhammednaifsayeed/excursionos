# ExcursionOS Architecture Mapping

**Hackathon Project Brief #07 of 30: Local Sightseeing, Boat Tour & Guide Booking App**  
**TRV Techno Park Phase 1 - Travancore Hall**

This document maps the ExcursionOS product workflows and system architecture to the requirements for Hackathon Project Brief #07.

## Core Product Workflows Matrix

| Workflow | User and system flow | Key capabilities |
| --- | --- | --- |
| Same-Day Tour Discovery & QR Pass | Traveler discovers a tour, selects an open departure and language, then books and receives a QR ticket. | Same-day tour search; remaining open seats; language selector; booking confirmation; HMAC-SHA256 QR tickets. |
| Live Tour Bus & Guide Meetup Pin | Traveler opens the booked tour’s pickup view and follows the exact meeting pin while checking guide arrival status. | Exact pickup pin; live guide arrival status; conditional routing to a boat pier or land entrance. |
| Weather Cancellation & Instant Swap | Open-Meteo weather data signals a storm risk; the event pipeline propagates the cancellation and presents the traveler with rebooking or refund actions. | Autonomous storm detection via Open-Meteo; RabbitMQ change data capture (CDC); one-tap rebooking or refund. |

## Technical Architecture Mapping

| Layer | Components and responsibilities |
| --- | --- |
| **Layer 1: Cross-Platform & MFE Architecture** | Unified React Native Expo container for Web, Android, and iOS; Tour Search MFE (`TourDiscoveryMFE.js`); Live Pickup Map MFE (`LivePickupRadar.js`) with conditional Boat Pier vs. Land Entrance routing; Guide Check-In MFE (`GuideOpsMFE.js`); Express Backend-For-Frontend (BFF) on port 5000. |
| **Layer 2: Caching & Polyglot Database Topology** | Redis 7 caches remaining tour seats and daily departure schedules; PostgreSQL 16 stores relational ticket bookings, guide payouts, HMAC hashes, and refunds; MongoDB 7 stores tour photos, traveler reviews, and GPS pickup logs. |
| **Layer 3: Event Streaming & Change Data Capture (CDC)** | RabbitMQ 3 topic exchange (`tour_events`) captures status changes and seat bookings; an autonomous CDC trigger handles `CANCELLED_WEATHER`. |
| **Layer 4: Security & Monitoring** | Automated 30-minute guide absence watchdog alert cron; DevSecOps CodeQL static analysis and dependency vulnerability scans. |
| **Layer 5: Legacy System Integration (Anti-Corruption Layer)** | Bi-directional CSV sync engine bridges modern PostgreSQL booking manifests with on-premise legacy Java booking software. |

## Complete ASCII Dataflow Topology

```text
+---------------------+       +---------------------+       +---------------------+
| Traveler MFE        |       | Guide MFE           |       | Agency MFE          |
| - Tour discovery    |       | - Guide check-in    |       | - Operations        |
| - Booking / QR pass |       | - Meetup status     |       | - Manifest access   |
| - Pickup map        |       | - GPS pickup logs   |       | - CSV sync actions  |
+----------+----------+       +----------+----------+       +----------+----------+
           |                             |                             |
           +-----------------------------+-----------------------------+
                                         |
                                         v
                         +-------------------------------+
                         | React Native Expo Container   |
                         | Web / Android / iOS            |
                         +---------------+---------------+
                                         |
                                         | HTTPS / JSON API
                                         v
                         +-------------------------------+
                         | Express BFF                   |
                         | Port 5000                     |
                         | Auth, validation, orchestration|
                         +---+----------+----------+------+
                             |          |          |
              +--------------+          |          +----------------+
              |                         |                           |
              v                         v                           v
       +-------------+          +----------------+           +-------------+
       | Redis 7     |          | PostgreSQL 16  |           | MongoDB 7   |
       | Seat cache  |          | Bookings       |           | Tour photos|
       | Schedules   |          | Guides / QR    |           | Reviews    |
       +------+------+          | Refunds / data |           | GPS logs   |
              |                 +-------+--------+           +-------------+
              |                         |
              | cache invalidation      | outbox / CDC events
              |                         v
              |                 +----------------+
              +---------------->| RabbitMQ 3     |
                                | topic exchange |
                                | tour_events    |
                                +-------+--------+
                                        |
                                        | status / seat / weather events
                                        v
                                +----------------+
                                | Event consumers|
                                | Weather cancel |
                                | Rebook / refund|
                                +-------+--------+
                                        |
                                        | booking manifest export/import
                                        v
                                +-----------------------+
                                | Legacy Java CSV Bridge|
                                | Bi-directional sync   |
                                +-----------+-----------+
                                            |
                                            v
                                +-----------------------+
                                | On-premise Legacy Java|
                                | Booking Software     |
                                +-----------------------+

External data/services:
  Open-Meteo -- weather observations --> Express BFF / weather workflow
  CodeQL and dependency scanners ------> CI / DevSecOps security monitoring
  30-minute guide watchdog ------------> Guide absence alerts
```
