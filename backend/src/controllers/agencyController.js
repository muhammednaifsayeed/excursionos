const { query } = require('../config/postgres');

async function list(req, res) {
  const { rows } = await query(`SELECT a.license_no, a.company_name, a.fleet_size, a.email,
      COALESCE(json_agg(json_build_object('id', t.id, 'title', t.title, 'category', t.category))
        FILTER (WHERE t.id IS NOT NULL), '[]'::json) AS excursions
    FROM agencies a LEFT JOIN tours t ON t.operator_license = a.license_no
    GROUP BY a.license_no ORDER BY a.company_name`);
  res.json({ items: rows });
}

module.exports = { list };
