import { Router, Request, Response } from 'express';
import { Octokit } from 'octokit';
import crypto from 'crypto';
import { credentialsService } from '../services/credentials';
import { organizationsService, OrganizationPreferenceInput } from '../services/organizations';
import { cacheService } from '../services/cache';
import { repositoriesPreferencesService } from '../services/repositoriesPreferences';
import { fetchOrgRepositories } from '../services/github';

const router = Router();

const CACHE_KEY_PREFIX = 'repositories:';

/**
 * Create a secure hash of the token for use as a cache key
 */
function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex').substring(0, 16);
}

const ORGS_QUERY = `
  query($cursor: String) {
    viewer {
      organizations(first: 100, after: $cursor) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          login
        }
      }
    }
  }
`;

interface OrgNode {
  login: string;
}

interface OrgsQueryResponse {
  viewer: {
    organizations: {
      pageInfo: {
        hasNextPage: boolean;
        endCursor: string | null;
      };
      nodes: OrgNode[];
    };
  };
}

/**
 * Fetch organizations from GitHub API
 */
async function fetchGitHubOrgs(token: string): Promise<OrgNode[]> {
  const octokit = new Octokit({ auth: token });
  const allOrgs: OrgNode[] = [];
  let hasNextPage = true;
  let cursor: string | null = null;

  while (hasNextPage) {
    const response: OrgsQueryResponse = await octokit.graphql<OrgsQueryResponse>(ORGS_QUERY, { cursor });
    const orgs = response.viewer.organizations;
    allOrgs.push(...orgs.nodes);
    hasNextPage = orgs.pageInfo.hasNextPage;
    cursor = orgs.pageInfo.endCursor;
  }

  return allOrgs;
}

/**
 * GET /api/organizations
 * Returns organizations with their enabled/disabled status
 */
router.get('/', async (_req: Request, res: Response): Promise<void> => {
  try {
    const token = await credentialsService.getToken();

    if (!token) {
      res.status(401).json({
        error: 'No credentials configured. Please set up your GitHub token first.'
      });
      return;
    }

    const githubOrgs = await fetchGitHubOrgs(token);
    const savedPrefs = await organizationsService.getPreferences();
    const mergedOrgs = organizationsService.mergeWithPreferences(githubOrgs, savedPrefs);

    mergedOrgs.sort((a, b) => a.login.localeCompare(b.login));

    res.json({
      success: true,
      organizations: mergedOrgs,
    });
  } catch (error: any) {
    console.error('Error fetching organizations:', error);

    if (error.message?.includes('Bad credentials')) {
      res.status(401).json({
        error: 'Invalid GitHub token. Please update your credentials.',
        code: 'BAD_CREDENTIALS'
      });
      return;
    }

    res.status(500).json({
      error: 'Failed to fetch organizations',
      message: error.message,
    });
  }
});

/**
 * POST /api/organizations
 * Save organization preferences
 */
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const { organizations } = req.body as { organizations: OrganizationPreferenceInput[] };

    if (!organizations || !Array.isArray(organizations)) {
      res.status(400).json({
        error: 'Invalid request. Expected { organizations: [{ login, enabled }] }'
      });
      return;
    }

    for (const org of organizations) {
      if (typeof org.login !== 'string' || org.login.trim() === '' || typeof org.enabled !== 'boolean') {
        res.status(400).json({
          error: 'Each organization must have a non-empty login (string) and enabled (boolean)'
        });
        return;
      }
    }

    await organizationsService.savePreferences(organizations);

    // Invalidate repository cache so next fetch uses new preferences
    const token = await credentialsService.getToken();
    if (token) {
      const cacheKey = `${CACHE_KEY_PREFIX}${hashToken(token)}`;
      cacheService.delete(cacheKey);
      console.log('Repository cache invalidated due to org preference change');
    }

    res.json({
      success: true,
      message: 'Organization preferences saved successfully',
    });
  } catch (error: any) {
    console.error('Error saving organization preferences:', error);
    res.status(500).json({
      error: 'Failed to save organization preferences',
    });
  }
});

/**
 * GET /api/organizations/:orgLogin/repositories
 * Get repositories for a specific organization with exclusion preferences
 */
router.get('/:orgLogin/repositories', async (req: Request, res: Response): Promise<void> => {
  try {
    const { orgLogin } = req.params;

    if (!orgLogin || orgLogin.trim() === '') {
      res.status(400).json({
        error: 'Organization login is required'
      });
      return;
    }

    const token = await credentialsService.getToken();

    if (!token) {
      res.status(401).json({
        error: 'No credentials configured. Please set up your GitHub token first.'
      });
      return;
    }

    // Fetch repositories from GitHub
    const octokit = new Octokit({ auth: token });
    const graphqlRepos = await fetchOrgRepositories(octokit, orgLogin);

    // Get saved exclusion preferences for this org
    const savedPreferences = await repositoriesPreferencesService.getPreferencesForOrg(orgLogin);
    const excludedSet = new Set(savedPreferences.filter(p => p.excluded).map(p => p.repo_full_name));

    // Map to lightweight repo list with exclusion status
    const repositories = graphqlRepos.map(repo => ({
      full_name: repo.nameWithOwner,
      name: repo.name,
      description: repo.description,
      excluded: excludedSet.has(repo.nameWithOwner),
    }));

    res.json({
      success: true,
      organization: orgLogin,
      repositories,
    });
  } catch (error: any) {
    console.error(`Error fetching repositories for org ${req.params.orgLogin}:`, error);

    if (error.message?.includes('Bad credentials')) {
      res.status(401).json({
        error: 'Invalid GitHub token. Please update your credentials.',
        code: 'BAD_CREDENTIALS'
      });
      return;
    }

    if (error.message?.includes('Could not resolve') || error.status === 404) {
      res.status(404).json({
        error: `Organization '${req.params.orgLogin}' not found or access denied`,
        code: 'ORG_NOT_FOUND'
      });
      return;
    }

    res.status(500).json({
      error: 'Failed to fetch organization repositories',
      message: error.message,
    });
  }
});

/**
 * POST /api/organizations/:orgLogin/repositories
 * Save repository exclusion preferences for a specific organization
 */
router.post('/:orgLogin/repositories', async (req: Request, res: Response): Promise<void> => {
  try {
    const { orgLogin } = req.params;
    const { repositories } = req.body as { repositories: { full_name: string; excluded: boolean }[] };

    if (!orgLogin || orgLogin.trim() === '') {
      res.status(400).json({
        error: 'Organization login is required'
      });
      return;
    }

    if (!repositories || !Array.isArray(repositories)) {
      res.status(400).json({
        error: 'Invalid request. Expected { repositories: [{ full_name, excluded }] }'
      });
      return;
    }

    // Validate each repository preference
    for (const repo of repositories) {
      if (typeof repo.full_name !== 'string' || repo.full_name.trim() === '' || typeof repo.excluded !== 'boolean') {
        res.status(400).json({
          error: 'Each repository must have a non-empty full_name (string) and excluded (boolean)'
        });
        return;
      }
    }

    // Save preferences
    await repositoriesPreferencesService.savePreferences(orgLogin, repositories);

    // Invalidate repository cache so next fetch uses new preferences
    const token = await credentialsService.getToken();
    if (token) {
      const cacheKey = `${CACHE_KEY_PREFIX}${hashToken(token)}`;
      cacheService.delete(cacheKey);
      console.log('Repository cache invalidated due to repository preference change');
    }

    res.json({
      success: true,
      message: `Repository preferences for organization '${orgLogin}' saved successfully`,
      count: repositories.length,
    });
  } catch (error: any) {
    console.error(`Error saving repository preferences for org ${req.params.orgLogin}:`, error);
    res.status(500).json({
      error: 'Failed to save repository preferences',
      message: error.message,
    });
  }
});

export default router;
