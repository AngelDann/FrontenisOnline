import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export type SqliteDatabase = Database.Database;

export interface AppDatabase {
  db: SqliteDatabase;
  dbPath: string;
  dataDir: string;
  close: () => void;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  username_lower TEXT NOT NULL UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  avatar_id INTEGER NOT NULL DEFAULT 0,
  kit_color TEXT NOT NULL DEFAULT 'dark',
  character_id TEXT NOT NULL,
  racket_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS leaderboard (
  player_id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  avatar_id INTEGER NOT NULL DEFAULT 0,
  character_id TEXT NOT NULL,
  racket_id TEXT NOT NULL,
  is_registered INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,
  rank_id TEXT NOT NULL,
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  win_streak INTEGER NOT NULL DEFAULT 0,
  best_win_streak INTEGER NOT NULL DEFAULT 0,
  online_matches INTEGER NOT NULL DEFAULT 0,
  online_wins INTEGER NOT NULL DEFAULT 0,
  solo_matches INTEGER NOT NULL DEFAULT 0,
  solo_wins INTEGER NOT NULL DEFAULT 0,
  sets_won INTEGER NOT NULL DEFAULT 0,
  points_scored INTEGER NOT NULL DEFAULT 0,
  winners INTEGER NOT NULL DEFAULT 0,
  unforced_errors INTEGER NOT NULL DEFAULT 0,
  shots_total INTEGER NOT NULL DEFAULT 0,
  shots_good INTEGER NOT NULL DEFAULT 0,
  shots_perfect INTEGER NOT NULL DEFAULT 0,
  shots_smash INTEGER NOT NULL DEFAULT 0,
  jump_smashes INTEGER NOT NULL DEFAULT 0,
  dive_saves INTEGER NOT NULL DEFAULT 0,
  max_speed_kmh INTEGER NOT NULL DEFAULT 0,
  longest_rally INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_points ON leaderboard(points DESC);
CREATE INDEX IF NOT EXISTS idx_leaderboard_online ON leaderboard(online_matches);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  user_agent TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS user_state (
  user_id TEXT PRIMARY KEY,
  state_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
`;

export function openDatabase(dataDir: string): AppDatabase {
  mkdirSync(dataDir, { recursive: true });
  const dbPath = process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.join(dataDir, 'frontenis.db');

  mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA_SQL);

  let closed = false;
  return {
    db,
    dbPath,
    dataDir,
    close: () => {
      if (closed) return;
      closed = true;
      db.close();
    },
  };
}
