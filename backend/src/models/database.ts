import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import config from '../config/config';

// Ensure data directory exists
const dataDir = path.dirname(config.databasePath);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Initialize database
const db: Database.Database = new Database(config.databasePath);

// Enable WAL mode for better concurrency
db.pragma('journal_mode = WAL');

// Create credentials table
db.exec(`
  CREATE TABLE IF NOT EXISTS credentials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL DEFAULT 'default',
    github_token TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_user_id ON credentials(user_id);
`);

// Create organization_preferences table
db.exec(`
  CREATE TABLE IF NOT EXISTS organization_preferences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL DEFAULT 'default',
    org_login TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_user_org ON organization_preferences(user_id, org_login);
`);

// Create repository_preferences table
db.exec(`
  CREATE TABLE IF NOT EXISTS repository_preferences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL DEFAULT 'default',
    org_login TEXT NOT NULL,
    repo_full_name TEXT NOT NULL,
    excluded INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_user_org_repo
    ON repository_preferences(user_id, org_login, repo_full_name);
`);

export interface Credential {
  id?: number;
  user_id: string;
  github_token: string;
  created_at?: string;
  updated_at?: string;
}

export interface OrganizationPreference {
  id?: number;
  user_id: string;
  org_login: string;
  enabled: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface RepositoryPreference {
  id?: number;
  user_id: string;
  org_login: string;
  repo_full_name: string;
  excluded: boolean;
  created_at?: string;
  updated_at?: string;
}

/**
 * Database operations for credentials
 */
export const credentialsDb = {
  /**
   * Store or update encrypted GitHub token
   */
  upsert(userId: string, encryptedToken: string): void {
    const stmt = db.prepare(`
      INSERT INTO credentials (user_id, github_token, updated_at)
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id)
      DO UPDATE SET github_token = ?, updated_at = CURRENT_TIMESTAMP
    `);

    stmt.run(userId, encryptedToken, encryptedToken);
  },

  /**
   * Retrieve encrypted token for user
   */
  get(userId: string): Credential | undefined {
    const stmt = db.prepare('SELECT * FROM credentials WHERE user_id = ?');
    return stmt.get(userId) as Credential | undefined;
  },

  /**
   * Delete credentials for user
   */
  delete(userId: string): void {
    const stmt = db.prepare('DELETE FROM credentials WHERE user_id = ?');
    stmt.run(userId);
  },

  /**
   * Check if credentials exist for user
   */
  exists(userId: string): boolean {
    const stmt = db.prepare('SELECT COUNT(*) as count FROM credentials WHERE user_id = ?');
    const result = stmt.get(userId) as { count: number };
    return result.count > 0;
  }
};

/**
 * Database operations for organization preferences
 */
export const organizationsDb = {
  /**
   * Get all organization preferences for a user
   */
  getAll(userId: string): OrganizationPreference[] {
    const stmt = db.prepare('SELECT * FROM organization_preferences WHERE user_id = ?');
    const rows = stmt.all(userId) as Array<{
      id: number;
      user_id: string;
      org_login: string;
      enabled: number;
      created_at: string;
      updated_at: string;
    }>;
    return rows.map(row => ({
      id: row.id,
      user_id: row.user_id,
      org_login: row.org_login,
      enabled: row.enabled === 1,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
  },

  /**
   * Bulk upsert organization preferences
   */
  bulkUpsert(userId: string, preferences: { org_login: string; enabled: boolean }[]): void {
    const stmt = db.prepare(`
      INSERT INTO organization_preferences (user_id, org_login, enabled, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, org_login)
      DO UPDATE SET enabled = ?, updated_at = CURRENT_TIMESTAMP
    `);

    const transaction = db.transaction((prefs: { org_login: string; enabled: boolean }[]) => {
      for (const pref of prefs) {
        stmt.run(userId, pref.org_login, pref.enabled ? 1 : 0, pref.enabled ? 1 : 0);
      }
    });

    transaction(preferences);
  },

  /**
   * Delete all preferences for a user
   */
  deleteAll(userId: string): void {
    const stmt = db.prepare('DELETE FROM organization_preferences WHERE user_id = ?');
    stmt.run(userId);
  }
};

/**
 * Database operations for repository preferences
 */
export const repositoryPreferencesDb = {
  /**
   * Get all repository preferences for a user
   */
  getAll(userId: string): RepositoryPreference[] {
    const stmt = db.prepare('SELECT * FROM repository_preferences WHERE user_id = ?');
    const rows = stmt.all(userId) as Array<{
      id: number;
      user_id: string;
      org_login: string;
      repo_full_name: string;
      excluded: number;
      created_at: string;
      updated_at: string;
    }>;
    return rows.map(row => ({
      id: row.id,
      user_id: row.user_id,
      org_login: row.org_login,
      repo_full_name: row.repo_full_name,
      excluded: row.excluded === 1,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
  },

  /**
   * Get repository preferences for a specific organization
   */
  getByOrg(userId: string, orgLogin: string): RepositoryPreference[] {
    const stmt = db.prepare('SELECT * FROM repository_preferences WHERE user_id = ? AND org_login = ?');
    const rows = stmt.all(userId, orgLogin) as Array<{
      id: number;
      user_id: string;
      org_login: string;
      repo_full_name: string;
      excluded: number;
      created_at: string;
      updated_at: string;
    }>;
    return rows.map(row => ({
      id: row.id,
      user_id: row.user_id,
      org_login: row.org_login,
      repo_full_name: row.repo_full_name,
      excluded: row.excluded === 1,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
  },

  /**
   * Get list of excluded repository full names for a user
   */
  getExcluded(userId: string): string[] {
    const stmt = db.prepare('SELECT repo_full_name FROM repository_preferences WHERE user_id = ? AND excluded = 1');
    const rows = stmt.all(userId) as Array<{ repo_full_name: string }>;
    return rows.map(row => row.repo_full_name);
  },

  /**
   * Get list of included (non-excluded) repository full names for an org
   */
  getIncludedByOrg(userId: string, orgLogin: string): string[] {
    const stmt = db.prepare(`
      SELECT repo_full_name
      FROM repository_preferences
      WHERE user_id = ? AND org_login = ? AND excluded = 0
    `);
    const rows = stmt.all(userId, orgLogin) as Array<{ repo_full_name: string }>;
    return rows.map(row => row.repo_full_name);
  },

  /**
   * Get count of total and excluded repos per org
   */
  getPreferencesCountByOrg(userId: string): Map<string, { total: number; excluded: number }> {
    const stmt = db.prepare(`
      SELECT
        org_login,
        COUNT(*) as total,
        SUM(CASE WHEN excluded = 1 THEN 1 ELSE 0 END) as excluded_count
      FROM repository_preferences
      WHERE user_id = ?
      GROUP BY org_login
    `);
    const rows = stmt.all(userId) as Array<{
      org_login: string;
      total: number;
      excluded_count: number
    }>;

    const result = new Map<string, { total: number; excluded: number }>();
    for (const row of rows) {
      result.set(row.org_login, { total: row.total, excluded: row.excluded_count });
    }
    return result;
  },

  /**
   * Upsert a repository preference
   */
  upsert(userId: string, orgLogin: string, repoFullName: string, excluded: boolean): void {
    const stmt = db.prepare(`
      INSERT INTO repository_preferences (user_id, org_login, repo_full_name, excluded, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, org_login, repo_full_name)
      DO UPDATE SET excluded = ?, updated_at = CURRENT_TIMESTAMP
    `);

    stmt.run(userId, orgLogin, repoFullName, excluded ? 1 : 0, excluded ? 1 : 0);
  },

  /**
   * Delete all repository preferences for a specific organization
   */
  deleteByOrg(userId: string, orgLogin: string): void {
    const stmt = db.prepare('DELETE FROM repository_preferences WHERE user_id = ? AND org_login = ?');
    stmt.run(userId, orgLogin);
  }
};

export default db;
