const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true, match: /^\d{10}$/ },
    // Optional: accounts created before email verification have none.
    email: { type: String, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, required: true, enum: ['owner', 'worker'] },
    hirerType: { type: String, enum: ['individual', 'business'] },
    shopName: { type: String, trim: true },
    shopType: { type: String, trim: true, maxlength: 80 },
    shopAddress: { type: String, trim: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

// Unique only among users who have an email.
userSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: 'string' } } }
);

module.exports = mongoose.model('User', userSchema);
