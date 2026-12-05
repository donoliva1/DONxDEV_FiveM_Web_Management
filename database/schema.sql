CREATE DATABASE IF NOT EXISTS donxdev_fivem CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE donxdev_fivem;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NULL UNIQUE,
  password_hash VARCHAR(255) NULL,
  username VARCHAR(80) NOT NULL,
  discord_id VARCHAR(32) NULL UNIQUE,
  avatar VARCHAR(255) NULL,
  role ENUM('admin','moderator','user') NOT NULL DEFAULT 'user',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS players (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  license VARCHAR(80) NOT NULL UNIQUE,
  discord_id VARCHAR(32) NULL,
  display_name VARCHAR(100) NOT NULL,
  first_seen TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen TIMESTAMP NULL,
  total_playtime_seconds BIGINT UNSIGNED NOT NULL DEFAULT 0,
  last_session_started_at TIMESTAMP NULL,
  INDEX idx_players_name (display_name),
  INDEX idx_players_discord (discord_id)
);

CREATE TABLE IF NOT EXISTS player_identifiers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  player_id BIGINT UNSIGNED NOT NULL,
  identifier_type VARCHAR(32) NOT NULL,
  identifier_value VARCHAR(128) NOT NULL,
  UNIQUE KEY uq_identifier (identifier_type, identifier_value),
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS whitelist_applications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  character_name VARCHAR(100) NOT NULL,
  age TINYINT UNSIGNED NULL,
  experience TEXT NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  reviewed_by BIGINT UNSIGNED NULL,
  review_note TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TIMESTAMP NULL,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (reviewed_by) REFERENCES users(id),
  INDEX idx_whitelist_status (status)
);

CREATE TABLE IF NOT EXISTS bans (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  license VARCHAR(80) NOT NULL,
  player_name VARCHAR(100) NOT NULL,
  reason TEXT NOT NULL,
  banned_by BIGINT UNSIGNED NOT NULL,
  expires_at TIMESTAMP NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (banned_by) REFERENCES users(id),
  INDEX idx_bans_license_active (license, active)
);

CREATE TABLE IF NOT EXISTS play_sessions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  license VARCHAR(80) NOT NULL,
  player_name VARCHAR(100) NOT NULL,
  started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at TIMESTAMP NULL,
  duration_seconds INT UNSIGNED NULL,
  INDEX idx_sessions_license (license),
  INDEX idx_sessions_started (started_at)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  action VARCHAR(80) NOT NULL,
  target VARCHAR(128) NULL,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);
