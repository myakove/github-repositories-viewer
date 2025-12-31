import { repositoryPreferencesDb, RepositoryPreference } from '../models/database';

const DEFAULT_USER_ID = 'default';

export interface RepositoryPreferenceInput {
  full_name: string;
  excluded: boolean;
}

export interface OrgFetchStrategy {
  orgLogin: string;
  strategy: 'fetch_all' | 'fetch_specific';
  includedRepos?: string[];
}

const SELECTIVE_FETCH_THRESHOLD = 50;

/**
 * Repository preferences service for managing repo exclusions
 */
export const repositoriesPreferencesService = {
  /**
   * Get all excluded repository full_names for a user
   */
  async getExcludedRepos(userId: string = DEFAULT_USER_ID): Promise<string[]> {
    return repositoryPreferencesDb.getExcluded(userId);
  },

  /**
   * Get preferences for a specific org
   */
  async getPreferencesForOrg(orgLogin: string, userId: string = DEFAULT_USER_ID): Promise<RepositoryPreference[]> {
    return repositoryPreferencesDb.getByOrg(userId, orgLogin);
  },

  /**
   * Save preferences for an org (bulk upsert)
   */
  async savePreferences(
    orgLogin: string,
    preferences: RepositoryPreferenceInput[],
    userId: string = DEFAULT_USER_ID
  ): Promise<void> {
    for (const pref of preferences) {
      repositoryPreferencesDb.upsert(userId, orgLogin, pref.full_name, pref.excluded);
    }
  },

  /**
   * Delete all preferences for an org
   */
  async deleteOrgPreferences(orgLogin: string, userId: string = DEFAULT_USER_ID): Promise<void> {
    repositoryPreferencesDb.deleteByOrg(userId, orgLogin);
  },

  /**
   * Determine fetch strategy for each enabled org
   */
  async getFetchStrategies(
    enabledOrgs: string[],
    userId: string = DEFAULT_USER_ID
  ): Promise<OrgFetchStrategy[]> {
    const prefsCounts = repositoryPreferencesDb.getPreferencesCountByOrg(userId);

    return enabledOrgs.map(orgLogin => {
      const counts = prefsCounts.get(orgLogin);

      // No preferences = first time, fetch all
      if (!counts || counts.total === 0) {
        return { orgLogin, strategy: 'fetch_all' as const };
      }

      const includedCount = counts.total - counts.excluded;

      // If few included repos, fetch only those specifically
      if (includedCount <= SELECTIVE_FETCH_THRESHOLD && includedCount > 0) {
        const includedRepos = repositoryPreferencesDb.getIncludedByOrg(userId, orgLogin);
        return {
          orgLogin,
          strategy: 'fetch_specific' as const,
          includedRepos
        };
      }

      // Otherwise fetch all and filter later
      return { orgLogin, strategy: 'fetch_all' as const };
    });
  },
};
