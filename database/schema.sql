-- Labour Link database (PostgreSQL)
-- Safe to run every time the server starts: it only creates what is missing.

CREATE TABLE IF NOT EXISTS services (
  id    SERIAL PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS users (
  id             SERIAL PRIMARY KEY,
  full_name      TEXT NOT NULL,
  email          TEXT NOT NULL UNIQUE,          -- always stored in lower case
  phone          TEXT NOT NULL,
  password_hash  TEXT NOT NULL,
  role           TEXT NOT NULL CHECK (role IN ('customer', 'labourer', 'admin')),
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS labourer_profiles (
  user_id              INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  service_id           INTEGER NOT NULL REFERENCES services(id),
  city                 TEXT NOT NULL,
  skills               TEXT NOT NULL DEFAULT '',   -- comma separated
  experience_years     INTEGER NOT NULL DEFAULT 0 CHECK (experience_years BETWEEN 0 AND 60),
  bio                  TEXT NOT NULL DEFAULT '',
  daily_rate           INTEGER NOT NULL DEFAULT 0 CHECK (daily_rate >= 0),  -- PKR
  is_available         BOOLEAN NOT NULL DEFAULT TRUE,
  verification_status  TEXT NOT NULL DEFAULT 'Not submitted'
    CHECK (verification_status IN ('Not submitted', 'Pending', 'Verified', 'Rejected'))
);

-- One row per working day. No row means the labourer does not work that day.
CREATE TABLE IF NOT EXISTS availability (
  id           SERIAL PRIMARY KEY,
  labourer_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday      INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),  -- 0 = Sunday
  start_time   TIME NOT NULL,
  end_time     TIME NOT NULL,
  UNIQUE (labourer_id, weekday),
  CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS verification_requests (
  id             SERIAL PRIMARY KEY,
  labourer_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_type  TEXT NOT NULL,
  file_name      TEXT NOT NULL,
  file_type      TEXT NOT NULL,
  file_data      BYTEA NOT NULL,
  status         TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Verified', 'Rejected')),
  admin_notes    TEXT NOT NULL DEFAULT '',
  reviewed_by    INTEGER REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at    TIMESTAMPTZ
);
-- A labourer can only have one request waiting at a time
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_verification
  ON verification_requests (labourer_id) WHERE status = 'Pending';

CREATE TABLE IF NOT EXISTS bookings (
  id            SERIAL PRIMARY KEY,
  customer_id   INTEGER NOT NULL REFERENCES users(id),
  labourer_id   INTEGER NOT NULL REFERENCES users(id),
  title         TEXT NOT NULL,
  details       TEXT NOT NULL,
  address       TEXT NOT NULL,
  job_date      DATE NOT NULL,
  job_time      TIME NOT NULL,
  agreed_price  INTEGER,                            -- PKR, set when a quote is accepted
  status        TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Accepted', 'In Progress', 'Completed', 'Declined', 'Cancelled')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quotations (
  id          SERIAL PRIMARY KEY,
  booking_id  INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  amount      INTEGER NOT NULL CHECK (amount > 0),   -- PKR
  note        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Accepted', 'Declined')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_quote
  ON quotations (booking_id) WHERE status = 'Pending';

CREATE TABLE IF NOT EXISTS messages (
  id           SERIAL PRIMARY KEY,
  sender_id    INTEGER NOT NULL REFERENCES users(id),
  receiver_id  INTEGER NOT NULL REFERENCES users(id),
  body         TEXT NOT NULL,
  is_read      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reviews (
  id           SERIAL PRIMARY KEY,
  booking_id   INTEGER NOT NULL UNIQUE REFERENCES bookings(id),  -- one review per booking
  customer_id  INTEGER NOT NULL REFERENCES users(id),
  labourer_id  INTEGER NOT NULL REFERENCES users(id),
  rating       INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment      TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message     TEXT NOT NULL,
  link        TEXT NOT NULL DEFAULT '',
  is_read     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS complaints (
  id           SERIAL PRIMARY KEY,
  booking_id   INTEGER NOT NULL REFERENCES bookings(id),
  customer_id  INTEGER NOT NULL REFERENCES users(id),
  subject      TEXT NOT NULL,
  details      TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'Open'
    CHECK (status IN ('Open', 'Investigating', 'Resolved', 'Dismissed')),
  decision     TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_search ON labourer_profiles (service_id, city);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings (customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_labourer ON bookings (labourer_id);
CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages (sender_id, receiver_id);
CREATE INDEX IF NOT EXISTS idx_reviews_labourer ON reviews (labourer_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id);
