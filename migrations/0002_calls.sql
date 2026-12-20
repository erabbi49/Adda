CREATE TABLE IF NOT EXISTS call_sessions (
 id TEXT PRIMARY KEY,
 conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 started_by TEXT NOT NULL REFERENCES users(id),
 call_type TEXT NOT NULL CHECK(call_type IN ('audio','video')),
 status TEXT NOT NULL DEFAULT 'ringing' CHECK(status IN ('ringing','active','ended')),
 created_at INTEGER NOT NULL,
 ended_at INTEGER
);
CREATE INDEX IF NOT EXISTS call_sessions_conversation_idx ON call_sessions(conversation_id,created_at DESC);
CREATE TABLE IF NOT EXISTS call_participants (
 call_id TEXT NOT NULL REFERENCES call_sessions(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'invited' CHECK(state IN ('invited','joined','declined','left')),
 joined_at INTEGER,
 PRIMARY KEY(call_id,user_id)
);
CREATE INDEX IF NOT EXISTS call_participants_user_idx ON call_participants(user_id,state);
CREATE TABLE IF NOT EXISTS call_signals (
 id TEXT PRIMARY KEY,
 call_id TEXT NOT NULL REFERENCES call_sessions(id) ON DELETE CASCADE,
 sender_id TEXT NOT NULL REFERENCES users(id),
 recipient_id TEXT NOT NULL REFERENCES users(id),
 signal_type TEXT NOT NULL CHECK(signal_type IN ('offer','answer','ice','hangup','reject')),
 payload TEXT,
 created_at INTEGER NOT NULL,
 consumed_at INTEGER
);
CREATE INDEX IF NOT EXISTS call_signals_recipient_idx ON call_signals(call_id,recipient_id,consumed_at,created_at);
