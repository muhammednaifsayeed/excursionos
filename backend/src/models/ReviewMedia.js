const mongoose = require('mongoose');

const photoSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    caption: { type: String, default: '' },
  },
  { _id: false }
);

const reviewMediaSchema = new mongoose.Schema(
  {
    reviewId: { type: String, required: true, unique: true, index: true },
    tourId: { type: String, required: true, index: true },
    tourName: { type: String, default: '' },
    category: { type: String, default: '' },
    photoUrl: { type: String, default: '' },
    visitedAt: { type: String, default: '' },
    guideId: { type: String, default: null, index: true },
    userId: { type: String, required: true, index: true },
    authorName: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    title: { type: String, required: true },
    comment: { type: String, required: true },
    photos: [photoSchema],
    verifiedBooking: { type: Boolean, default: false },
    helpfulCount: { type: Number, default: 0 },
    guideReply: {
      message: String,
      repliedAt: Date,
    },
  },
  {
    timestamps: true,
    collection: 'review_media',
  }
);

reviewMediaSchema.index({ tourId: 1, createdAt: -1 });

module.exports = mongoose.model('ReviewMedia', reviewMediaSchema);
