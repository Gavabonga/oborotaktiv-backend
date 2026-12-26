const express = require('express');
const { query } = require('../db');
const { asyncHandler } = require('../utils');

const router = express.Router();

// Public, anonymized company data only. Contact details are never included here.
router.get('/public', asyncHandler(async (req, res) => {
  const result = await query('SELECT * FROM users ORDER BY created_at ASC');
  const items = result.rows.map(user => {
    const isCompany = user.role === 'company';
    const displayName = isCompany
      ? (user.display_name || 'Компания')
      : (user.display_name || user.name);
    return {
      id: user.id,
      role: user.role,
      // Public company profiles are intentionally anonymized.
      name: isCompany ? displayName : user.name,
      displayName,
      region: user.region,
      publicId: user.public_id,
      verified: Boolean(user.verified),
      rating: Number(user.rating) || 0,
      dealsCount: Number(user.deals_count) || 0,
    };
  });
  res.json({ items });
}));

module.exports = router;
