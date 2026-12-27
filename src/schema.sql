CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  name TEXT NOT NULL,
  legal_name TEXT,
  display_name TEXT,
  company_type TEXT,
  region TEXT NOT NULL DEFAULT 'Рыбинск',
  public_id INTEGER UNIQUE,
  verified INTEGER NOT NULL DEFAULT 0,
  rating REAL NOT NULL DEFAULT 0,
  deals_count INTEGER NOT NULL DEFAULT 0,
  email TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 1,
  phone TEXT,
  inn TEXT,
  password_hash TEXT NOT NULL,
  package_key TEXT,
  package_status TEXT NOT NULL DEFAULT 'none',
  package_expires TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tariffs (
  package_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price_monthly REAL,
  price_yearly REAL,
  listings_limit INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  category TEXT NOT NULL,
  subcategory TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  condition TEXT NOT NULL,
  specs TEXT,
  price REAL NOT NULL,
  rent_period TEXT,
  deposit REAL,
  location TEXT NOT NULL DEFAULT 'Рыбинск',
  delivery INTEGER NOT NULL DEFAULT 0,
  photo_count INTEGER NOT NULL DEFAULT 3,
  video INTEGER NOT NULL DEFAULT 0,
  instruction INTEGER NOT NULL DEFAULT 0,
  docs INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS deals (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES listings(id),
  seller_id TEXT NOT NULL REFERENCES users(id),
  buyer_id TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL,
  rental_start TEXT,
  rental_end TEXT,
  rental_amount REAL,
  payment_day INTEGER,
  payment_status TEXT,
  next_payment TEXT
);

CREATE TABLE IF NOT EXISTS deal_messages (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL REFERENCES deals(id),
  from_user_id TEXT REFERENCES users(id),
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS partner_requests (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL REFERENCES deals(id),
  partner_id TEXT NOT NULL REFERENCES users(id),
  service TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  comment TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS request_files (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL REFERENCES deals(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  partner_request_id TEXT REFERENCES partner_requests(id),
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  package_key TEXT NOT NULL,
  amount REAL,
  status TEXT NOT NULL DEFAULT 'demo',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_verifications (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  topic TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL
);
