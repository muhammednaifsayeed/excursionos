const mongoose = require('mongoose');

const eventAuditLogSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true, index: true },
    routingKey: { type: String, required: true, index: true },
    aggregateType: { type: String, required: true },
    aggregateId: { type: String, required: true, index: true },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
    source: { type: String, default: 'rabbitmq.tour_events' },
    processedAt: { type: Date, default: Date.now, index: true },
  },
  {
    timestamps: true,
    collection: 'event_audit_logs',
  }
);

module.exports = mongoose.model('EventAuditLog', eventAuditLogSchema);
