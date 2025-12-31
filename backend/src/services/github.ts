import { Octokit } from 'octokit';

// Constants
const GRAPHQL_PAGE_SIZE = 100; // Number of repositories to fetch per GraphQL request
const MAX_PAGES = 100; // Safety limit to prevent infinite loops (100 * 100 = 10,000 repos max)

// Repository Affiliation Types
type RepositoryAffiliation = 'OWNER' | 'COLLABORATOR' | 'ORGANIZATION_MEMBER';
const AFFILIATIONS: RepositoryAffiliation[] = ['OWNER', 'COLLABORATOR', 'ORGANIZATION_MEMBER'];

// GraphQL Response Types
interface GraphQLPageInfo {
  hasNextPage: boolean;
  endCursor: string | null;
}

interface GraphQLRepository {
  id: string;
  databaseId: number;
  name: string;
  nameWithOwner: string;
  url: string;
  description: string | null;
  isPrivate: boolean;
  isFork: boolean;
  stargazerCount: number;
  forkCount: number;
  defaultBranchRef: {
    name: string;
  } | null;
  createdAt: string;
  updatedAt: string;
  pushedAt: string | null;
  primaryLanguage: {
    name: string;
  } | null;
  owner: {
    login: string;
    avatarUrl: string;
  };
  issues: {
    totalCount: number;
  };
  pullRequests: {
    totalCount: number;
  };
  latestRelease: {
    tagName: string;
    name: string | null;
    publishedAt: string | null;
  } | null;
  watchers: {
    totalCount: number;
  };
}

interface GraphQLResponse {
  viewer: {
    repositories: {
      pageInfo: GraphQLPageInfo;
      nodes: GraphQLRepository[];
    };
  };
}

// Organization response types
interface GraphQLOrganization {
  login: string;
}

interface GraphQLOrganizationsResponse {
  viewer: {
    organizations: {
      pageInfo: GraphQLPageInfo;
      nodes: GraphQLOrganization[];
    };
  };
}

interface GraphQLOrgRepositoriesResponse {
  organization: {
    repositories: {
      pageInfo: GraphQLPageInfo;
      nodes: GraphQLRepository[];
    };
  };
}

/**
 * Wrapper for GraphQL calls with timeout to prevent hanging requests
 */
async function graphqlWithTimeout<T>(
  octokit: Octokit,
  query: string,
  variables: Record<string, unknown>,
  timeoutMs: number = 30000
): Promise<T> {
  return Promise.race([
    octokit.graphql<T>(query, variables),
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`GraphQL request timeout after ${timeoutMs}ms`)), timeoutMs)
    )
  ]);
}

// Public Repository Interface
export interface Repository {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  private: boolean;
  fork: boolean;
  stargazers_count: number;
  watchers_count: number;
  forks_count: number;
  open_issues_count: number;
  default_branch: string;
  created_at: string;
  updated_at: string;
  pushed_at: string;
  language: string | null;
  owner: {
    login: string;
    avatar_url: string;
  };
  latestRelease?: {
    tag_name: string;
    name: string;
    published_at: string;
  } | null;
  open_prs_count?: number;
}

export interface GitHubService {
  fetchRepositories(): Promise<Repository[]>;
}

/**
 * Builds GraphQL query for fetching repositories with specific affiliation
 */
function buildRepositoryQuery(affiliation: RepositoryAffiliation): string {
  return `
    query($cursor: String) {
      viewer {
        repositories(first: ${GRAPHQL_PAGE_SIZE}, after: $cursor, orderBy: {field: UPDATED_AT, direction: DESC}, affiliations: [${affiliation}]) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            id
            databaseId
            name
            nameWithOwner
            url
            description
            isPrivate
            isFork
            stargazerCount
            forkCount
            defaultBranchRef {
              name
            }
            createdAt
            updatedAt
            pushedAt
            primaryLanguage {
              name
            }
            owner {
              login
              avatarUrl
            }
            issues(states: OPEN) {
              totalCount
            }
            pullRequests(states: OPEN) {
              totalCount
            }
            latestRelease {
              tagName
              name
              publishedAt
            }
            watchers {
              totalCount
            }
          }
        }
      }
    }
  `;
}

/**
 * Builds GraphQL query for fetching user's organizations
 */
function buildOrganizationsQuery(): string {
  return `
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
}

/**
 * Builds GraphQL query for fetching organization repositories
 */
function buildOrgRepositoriesQuery(): string {
  return `
    query($orgLogin: String!, $cursor: String) {
      organization(login: $orgLogin) {
        repositories(first: ${GRAPHQL_PAGE_SIZE}, after: $cursor, orderBy: {field: UPDATED_AT, direction: DESC}) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            id
            databaseId
            name
            nameWithOwner
            url
            description
            isPrivate
            isFork
            stargazerCount
            forkCount
            defaultBranchRef {
              name
            }
            createdAt
            updatedAt
            pushedAt
            primaryLanguage {
              name
            }
            owner {
              login
              avatarUrl
            }
            issues(states: OPEN) {
              totalCount
            }
            pullRequests(states: OPEN) {
              totalCount
            }
            latestRelease {
              tagName
              name
              publishedAt
            }
            watchers {
              totalCount
            }
          }
        }
      }
    }
  `;
}

/**
 * Fetches all pages for a specific affiliation type
 */
async function fetchAllPagesForAffiliation(
  octokit: Octokit,
  affiliation: RepositoryAffiliation
): Promise<GraphQLRepository[]> {
  const query = buildRepositoryQuery(affiliation);
  const allRepos: GraphQLRepository[] = [];
  let hasNextPage = true;
  let cursor: string | null = null;
  let pageCount = 0;

  while (hasNextPage && pageCount < MAX_PAGES) {
    try {
      const response: GraphQLResponse = await graphqlWithTimeout<GraphQLResponse>(octokit, query, { cursor }, 30000);
      const repos = response.viewer.repositories;

      allRepos.push(...repos.nodes);
      hasNextPage = repos.pageInfo.hasNextPage;
      cursor = repos.pageInfo.endCursor;
      pageCount++;
    } catch (error: any) {
      console.error(`[${affiliation}] Failed on page ${pageCount + 1}:`, error.message || error);
      throw error;
    }
  }

  if (pageCount >= MAX_PAGES && hasNextPage) {
    console.warn(`[${affiliation}] Reached maximum page limit (${MAX_PAGES}). Some repositories may not be fetched.`);
  }

  console.log(`[${affiliation}] Fetched ${allRepos.length} repositories in ${pageCount} request(s)`);
  return allRepos;
}

/**
 * Fetches all organizations the user belongs to
 */
async function fetchAllOrganizations(octokit: Octokit): Promise<GraphQLOrganization[]> {
  const query = buildOrganizationsQuery();
  const allOrgs: GraphQLOrganization[] = [];
  let hasNextPage = true;
  let cursor: string | null = null;
  let pageCount = 0;

  while (hasNextPage && pageCount < MAX_PAGES) {
    try {
      const response: GraphQLOrganizationsResponse = await graphqlWithTimeout<GraphQLOrganizationsResponse>(octokit, query, { cursor }, 30000);
      const orgs = response.viewer.organizations;
      allOrgs.push(...orgs.nodes);
      hasNextPage = orgs.pageInfo.hasNextPage;
      cursor = orgs.pageInfo.endCursor;
      pageCount++;
    } catch (error: any) {
      console.error(`[ORGANIZATIONS] Failed on page ${pageCount + 1}:`, error.message || error);
      throw error;
    }
  }

  console.log(`[ORGANIZATIONS] Found ${allOrgs.length} organizations`);
  return allOrgs;
}

/**
 * Fetches all repositories for a specific organization
 */
export async function fetchOrgRepositories(octokit: Octokit, orgLogin: string): Promise<GraphQLRepository[]> {
  const query = buildOrgRepositoriesQuery();
  const allRepos: GraphQLRepository[] = [];
  let hasNextPage = true;
  let cursor: string | null = null;
  let pageCount = 0;

  while (hasNextPage && pageCount < MAX_PAGES) {
    try {
      const response: GraphQLOrgRepositoriesResponse = await graphqlWithTimeout<GraphQLOrgRepositoriesResponse>(octokit, query, { orgLogin, cursor }, 45000);
      const repos = response.organization.repositories;
      allRepos.push(...repos.nodes);
      hasNextPage = repos.pageInfo.hasNextPage;
      cursor = repos.pageInfo.endCursor;
      pageCount++;
    } catch (error: any) {
      if (error.message?.includes('Could not resolve') || error.status === 404) {
        console.warn(`[ORG:${orgLogin}] Cannot access repositories (access denied)`);
        return [];
      }
      console.error(`[ORG:${orgLogin}] Failed on page ${pageCount + 1}:`, error.message || error);
      throw error;
    }
  }

  console.log(`[ORG:${orgLogin}] Fetched ${allRepos.length} repositories in ${pageCount} request(s)`);
  return allRepos;
}

const SPECIFIC_BATCH_SIZE = 25;

/**
 * Builds a batched GraphQL query to fetch specific repositories using aliases
 */
function buildSpecificReposQuery(repos: { owner: string; name: string }[]): string {
  const repoQueries = repos.map((repo, index) => `
    repo${index}: repository(owner: "${repo.owner}", name: "${repo.name}") {
      id
      databaseId
      name
      nameWithOwner
      url
      description
      isPrivate
      isFork
      stargazerCount
      forkCount
      defaultBranchRef { name }
      createdAt
      updatedAt
      pushedAt
      primaryLanguage { name }
      owner { login avatarUrl }
      issues(states: OPEN) { totalCount }
      pullRequests(states: OPEN) { totalCount }
      latestRelease { tagName name publishedAt }
      watchers { totalCount }
    }
  `).join('\n');

  return `query { ${repoQueries} }`;
}

/**
 * Fetches specific repositories by their full names (owner/repo)
 * Batches requests to stay within GraphQL complexity limits
 */
export async function fetchSpecificRepositories(
  octokit: Octokit,
  repoFullNames: string[]
): Promise<GraphQLRepository[]> {
  if (repoFullNames.length === 0) return [];

  const parsedRepos = repoFullNames.map(fullName => {
    const [owner, ...nameParts] = fullName.split('/');
    return { owner, name: nameParts.join('/') };
  });

  const allRepos: GraphQLRepository[] = [];

  for (let i = 0; i < parsedRepos.length; i += SPECIFIC_BATCH_SIZE) {
    const batch = parsedRepos.slice(i, i + SPECIFIC_BATCH_SIZE);
    const query = buildSpecificReposQuery(batch);

    try {
      const response = await graphqlWithTimeout<Record<string, GraphQLRepository | null>>(
        octokit, query, {}, 30000
      );

      for (let j = 0; j < batch.length; j++) {
        const repo = response[`repo${j}`];
        if (repo) {
          allRepos.push(repo);
        }
      }
    } catch (error: any) {
      console.error(`[SPECIFIC] Batch failed:`, error.message);
    }
  }

  console.log(`[SPECIFIC] Fetched ${allRepos.length}/${repoFullNames.length} specific repositories`);
  return allRepos;
}

/**
 * Deduplicates repositories by databaseId
 */
function deduplicateRepositories(repositories: GraphQLRepository[]): GraphQLRepository[] {
  const seen = new Set<number>();
  const deduplicated: GraphQLRepository[] = [];

  for (const repo of repositories) {
    if (!seen.has(repo.databaseId)) {
      seen.add(repo.databaseId);
      deduplicated.push(repo);
    }
  }

  const duplicateCount = repositories.length - deduplicated.length;
  if (duplicateCount > 0) {
    console.log(`Removed ${duplicateCount} duplicate repositories`);
  }

  return deduplicated;
}

export interface FetchStrategies {
  specificRepos?: string[]; // List of specific repo full names to fetch (e.g., ['owner/repo1', 'owner/repo2'])
}

export function createGitHubService(token: string, enabledOrgs?: string[], fetchStrategies?: FetchStrategies): GitHubService {
  const octokit = new Octokit({ auth: token });

  return {
    async fetchRepositories(): Promise<Repository[]> {
      try {
        const startTime = Date.now();
        const strategy = enabledOrgs !== undefined
          ? `filtered mode (${enabledOrgs.length} enabled orgs, skipping ORGANIZATION_MEMBER)`
          : 'full mode (all affiliations + orgs)';
        console.log(`Fetching repositories - ${strategy}`);

        // If enabledOrgs is specified, skip ORGANIZATION_MEMBER to avoid duplicates
        // (we'll fetch org repos directly in Phase 2)
        const affiliationsToFetch = enabledOrgs !== undefined
          ? AFFILIATIONS.filter(a => a !== 'ORGANIZATION_MEMBER')
          : AFFILIATIONS;

        console.log(`[AFFILIATIONS] Fetching: ${affiliationsToFetch.join(', ')}`);

        // Phase 1: Fetch affiliations and organizations list in parallel
        const [affiliationResults, organizations] = await Promise.all([
          Promise.allSettled(
            affiliationsToFetch.map(affiliation => fetchAllPagesForAffiliation(octokit, affiliation))
          ),
          fetchAllOrganizations(octokit).catch(err => {
            console.warn('[ORGANIZATIONS] Failed to fetch:', err.message);
            return [] as GraphQLOrganization[];
          })
        ]);

        // Collect successful affiliation results
        const affiliationRepos: GraphQLRepository[][] = [];
        for (let i = 0; i < affiliationResults.length; i++) {
          const result = affiliationResults[i];
          if (result.status === 'fulfilled') {
            affiliationRepos.push(result.value);
          } else {
            console.warn(`[${affiliationsToFetch[i]}] Failed to fetch:`, result.reason.message || result.reason);
          }
        }

        // Phase 2: Filter organizations based on enabled preferences, then fetch
        let filteredOrganizations = organizations;
        if (enabledOrgs !== undefined) {
          const enabledSet = new Set(enabledOrgs);
          filteredOrganizations = organizations.filter(org => enabledSet.has(org.login));
          console.log(`[ORGANIZATIONS] Filtered to ${filteredOrganizations.length} enabled org(s) (of ${organizations.length} total)`);
        }

        let orgRepos: GraphQLRepository[][] = [];
        if (filteredOrganizations.length > 0) {
          console.log(`Fetching repositories from ${filteredOrganizations.length} organization(s)...`);
          const orgRepoResults = await Promise.allSettled(
            filteredOrganizations.map(org => fetchOrgRepositories(octokit, org.login))
          );

          for (let i = 0; i < orgRepoResults.length; i++) {
            const result = orgRepoResults[i];
            if (result.status === 'fulfilled') {
              orgRepos.push(result.value);
            } else {
              console.warn(`[ORG:${filteredOrganizations[i].login}] Failed:`, result.reason.message || result.reason);
            }
          }
        }

        // Phase 3: Fetch specific repositories if requested
        let specificRepos: GraphQLRepository[] = [];
        if (fetchStrategies?.specificRepos && fetchStrategies.specificRepos.length > 0) {
          console.log(`Fetching ${fetchStrategies.specificRepos.length} specific repositories...`);
          specificRepos = await fetchSpecificRepositories(octokit, fetchStrategies.specificRepos);
        }

        // Combine and deduplicate all results
        const allRepos = [...affiliationRepos.flat(), ...orgRepos.flat(), ...specificRepos];
        const uniqueRepos = deduplicateRepositories(allRepos);

        const elapsedMs = Date.now() - startTime;
        console.log(`Fetched ${uniqueRepos.length} unique repositories in ${elapsedMs}ms (${(elapsedMs / 1000).toFixed(2)}s)`);

        // Map GraphQL response to our Repository interface
        const repositories = uniqueRepos.map((repo: GraphQLRepository) => {
          return {
            id: repo.databaseId,
            name: repo.name,
            full_name: repo.nameWithOwner,
            html_url: repo.url,
            description: repo.description,
            private: repo.isPrivate,
            fork: repo.isFork,
            stargazers_count: repo.stargazerCount,
            watchers_count: repo.watchers.totalCount,
            forks_count: repo.forkCount,
            open_issues_count: repo.issues.totalCount,
            default_branch: repo.defaultBranchRef?.name || 'main',
            created_at: repo.createdAt,
            updated_at: repo.updatedAt,
            pushed_at: repo.pushedAt || '',
            language: repo.primaryLanguage?.name || null,
            owner: {
              login: repo.owner.login,
              avatar_url: repo.owner.avatarUrl,
            },
            latestRelease: repo.latestRelease ? {
              tag_name: repo.latestRelease.tagName,
              name: repo.latestRelease.name || repo.latestRelease.tagName,
              published_at: repo.latestRelease.publishedAt || '',
            } : null,
            open_prs_count: repo.pullRequests.totalCount,
          };
        });

        return repositories;
      } catch (error: any) {
        console.error('GitHub API Error:', error);

        // GraphQL-specific error handling
        if (error.errors) {
          const errorMessages = error.errors.map((e: any) => e.message).join(', ');
          throw new Error(`GraphQL API error: ${errorMessages}`);
        }

        // HTTP-level errors
        if (error.status) {
          throw new Error(`GitHub API HTTP ${error.status}: ${error.message}`);
        }

        throw new Error(`Failed to fetch repositories: ${error.message}`);
      }
    },
  };
}
