import { organizationsDb, OrganizationPreference } from '../models/database';

const DEFAULT_USER_ID = 'default';

export interface OrganizationWithPreference {
  login: string;
  enabled: boolean;
  isNew: boolean;
}

export interface OrganizationPreferenceInput {
  login: string;
  enabled: boolean;
}

/**
 * Organizations service for managing org preferences
 */
export const organizationsService = {
  /**
   * Get all organization preferences for user
   */
  async getPreferences(userId: string = DEFAULT_USER_ID): Promise<OrganizationPreference[]> {
    return organizationsDb.getAll(userId);
  },

  /**
   * Merge GitHub orgs with saved preferences
   * Known orgs: use saved enabled status
   * New orgs: disabled by default (enabled = false, isNew = true)
   */
  mergeWithPreferences(
    githubOrgs: { login: string }[],
    savedPreferences: OrganizationPreference[],
  ): OrganizationWithPreference[] {
    const prefsMap = new Map<string, OrganizationPreference>();
    for (const pref of savedPreferences) {
      prefsMap.set(pref.org_login, pref);
    }

    return githubOrgs.map(org => {
      const savedPref = prefsMap.get(org.login);
      if (savedPref) {
        return {
          login: org.login,
          enabled: savedPref.enabled,
          isNew: false,
        };
      }
      return {
        login: org.login,
        enabled: false,
        isNew: true,
      };
    });
  },

  /**
   * Save organization preferences
   */
  async savePreferences(
    preferences: OrganizationPreferenceInput[],
    userId: string = DEFAULT_USER_ID
  ): Promise<void> {
    const dbPrefs = preferences.map(p => ({
      org_login: p.login,
      enabled: p.enabled,
    }));
    organizationsDb.bulkUpsert(userId, dbPrefs);
  },

  /**
   * Get list of enabled organization logins
   */
  async getEnabledOrgs(userId: string = DEFAULT_USER_ID): Promise<string[]> {
    const prefs = organizationsDb.getAll(userId);
    return prefs.filter(p => p.enabled).map(p => p.org_login);
  },

  /**
   * Delete all org preferences for user
   */
  async deleteAllPreferences(userId: string = DEFAULT_USER_ID): Promise<void> {
    organizationsDb.deleteAll(userId);
  }
};
