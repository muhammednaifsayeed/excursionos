const mongoose = require('mongoose');

const itineraryStopSchema = new mongoose.Schema(
  {
    step: { type: Number, required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    durationMinutes: { type: Number, default: 20 },
    coordinates: {
      lat: { type: Number },
      lng: { type: Number },
    },
  },
  { _id: false }
);

const boatSpecsSchema = new mongoose.Schema(
  {
    vesselName: String,
    vesselType: String,
    lengthFt: Number,
    capacity: Number,
    amenities: [String],
    safetyGear: [String],
    accessible: { type: Boolean, default: false },
  },
  { _id: false }
);

const faqSchema = new mongoose.Schema(
  {
    question: { type: String, required: true },
    answer: { type: String, required: true },
  },
  { _id: false }
);

const tourContentSchema = new mongoose.Schema(
  {
    tourId: { type: String, required: true, unique: true, index: true },
    slug: { type: String, required: true, index: true },
    summary: { type: String, required: true },
    highlights: [{ type: String }],
    itinerary: [itineraryStopSchema],
    inclusions: [{ type: String }],
    exclusions: [{ type: String }],
    boatSpecs: boatSpecsSchema,
    meetingInstructions: { type: String },
    cancellationPolicy: {
      type: String,
      default: 'Free cancellation up to 24 hours before departure.',
    },
    media: {
      heroImage: { type: String },
      gallery: [{ type: String }],
    },
    faqs: [faqSchema],
    tags: [{ type: String, index: true }],
  },
  {
    timestamps: true,
    collection: 'tour_contents',
  }
);

module.exports = mongoose.model('TourContent', tourContentSchema);
