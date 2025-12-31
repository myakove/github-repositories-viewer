import { useState, useEffect, useMemo } from 'react';
import Fuse from 'fuse.js';
import { Search } from 'lucide-react';
import { api } from '../services/api';
import type { OrgRepository } from '../types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

interface OrganizationRepoListProps {
  orgLogin: string;
  onSave: () => void;
}

export function OrganizationRepoList({ orgLogin, onSave }: OrganizationRepoListProps) {
  const [repositories, setRepositories] = useState<OrgRepository[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  // Track initial state to detect changes
  const [initialState, setInitialState] = useState<Map<string, boolean>>(new Map());

  useEffect(() => {
    fetchRepositories();
  }, [orgLogin]);

  const fetchRepositories = async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await api.fetchOrgRepositories(orgLogin);
      setRepositories(response.repositories);

      // Store initial state for change detection
      const initialMap = new Map(
        response.repositories.map(repo => [repo.full_name, repo.excluded])
      );
      setInitialState(initialMap);
      setHasChanges(false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Check if current state differs from initial state
  const checkForChanges = (repos: OrgRepository[]) => {
    const changed = repos.some(repo => {
      const initialValue = initialState.get(repo.full_name);
      return initialValue !== undefined && initialValue !== repo.excluded;
    });
    setHasChanges(changed);
  };

  const handleToggleRepo = (fullName: string) => {
    const updated = repositories.map(repo =>
      repo.full_name === fullName
        ? { ...repo, excluded: !repo.excluded }
        : repo
    );
    setRepositories(updated);
    checkForChanges(updated);
  };

  const handleSelectAll = () => {
    const updated = repositories.map(repo => ({ ...repo, excluded: false }));
    setRepositories(updated);
    checkForChanges(updated);
  };

  const handleDeselectAll = () => {
    const updated = repositories.map(repo => ({ ...repo, excluded: true }));
    setRepositories(updated);
    checkForChanges(updated);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);

    try {
      await api.saveOrgRepositoryPreferences(
        orgLogin,
        repositories.map(repo => ({
          full_name: repo.full_name,
          excluded: repo.excluded,
        }))
      );

      // Update initial state after successful save
      const newInitialMap = new Map(
        repositories.map(repo => [repo.full_name, repo.excluded])
      );
      setInitialState(newInitialMap);
      setHasChanges(false);

      onSave();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  // Apply fuzzy search
  const filteredRepositories = useMemo(() => {
    if (!searchQuery || !searchQuery.trim()) {
      return repositories;
    }

    const fuse = new Fuse(repositories, {
      keys: [
        { name: 'name', weight: 2 },           // Repo name most important
        { name: 'full_name', weight: 1.5 },    // Full name (owner/repo)
        { name: 'description', weight: 1 },    // Description
      ],
      threshold: 0.4,        // 0.0 = exact, 1.0 = match anything
      ignoreLocation: true,  // Search entire string
      minMatchCharLength: 2,
    });

    const results = fuse.search(searchQuery);
    return results.map(result => result.item);
  }, [repositories, searchQuery]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 space-y-4" role="status" aria-live="polite">
        <div className="relative w-16 h-16" aria-hidden="true">
          {/* Outer rotating ring */}
          <div className="absolute inset-0 border-4 border-primary-200 dark:border-primary-800 rounded-full"></div>
          {/* Inner spinning gradient ring */}
          <div className="absolute inset-0 border-4 border-transparent border-t-primary-600 dark:border-t-primary-400 rounded-full animate-spin"></div>
          {/* Pulsing center dot */}
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-3 h-3 bg-primary-600 dark:bg-primary-400 rounded-full animate-pulse"></div>
          </div>
        </div>
        <div className="text-muted-foreground font-medium animate-pulse">
          Loading repositories...
        </div>
        <span className="sr-only">Loading repositories, please wait</span>
      </div>
    );
  }

  if (error && repositories.length === 0) {
    return (
      <div className="rounded-md bg-red-50 dark:bg-red-900/20 p-4">
        <div className="flex">
          <div className="flex-shrink-0">
            <svg className="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <div className="ml-3">
            <h3 className="text-sm font-medium text-red-800 dark:text-red-300">
              Error loading repositories
            </h3>
            <p className="mt-2 text-sm text-red-700 dark:text-red-400">
              {error}
            </p>
            <Button
              variant="link"
              onClick={fetchRepositories}
              className="mt-3 h-auto p-0 text-sm font-medium text-red-800 dark:text-red-300 hover:text-red-900 dark:hover:text-red-200"
            >
              Try again
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Error banner (shown at top when there are repos but save fails) */}
      {error && repositories.length > 0 && (
        <div className="rounded-md bg-red-50 dark:bg-red-900/20 p-3">
          <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
        </div>
      )}

      {/* Header with Search and Actions */}
      <div className="space-y-3">
        {/* Search Input */}
        <div className="relative">
          <Label htmlFor="repo-search" className="sr-only">
            Search repositories
          </Label>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input
            type="text"
            id="repo-search"
            placeholder="Search repositories..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between">
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleSelectAll}
              disabled={saving}
            >
              Select All
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleDeselectAll}
              disabled={saving}
            >
              Deselect All
            </Button>
          </div>
          <span className="text-sm text-muted-foreground">
            {repositories.filter(r => !r.excluded).length} of {repositories.length} selected
          </span>
        </div>
      </div>

      {/* Repository List */}
      <div className="space-y-1 max-h-[28rem] overflow-y-auto border rounded-md p-3 bg-background/50">
        {filteredRepositories.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            No repositories match your search.
          </p>
        ) : (
          filteredRepositories.map((repo) => (
            <div
              key={repo.full_name}
              className="flex items-start space-x-3 py-2.5 px-3 hover:bg-accent rounded-md transition-colors group"
            >
              <Checkbox
                id={`repo-${repo.full_name}`}
                checked={!repo.excluded}
                onCheckedChange={() => handleToggleRepo(repo.full_name)}
                disabled={saving}
                className="mt-0.5"
              />
              <div className="flex-1 min-w-0">
                <Label
                  htmlFor={`repo-${repo.full_name}`}
                  className="text-sm font-medium leading-snug cursor-pointer block"
                >
                  {repo.name}
                </Label>
                {repo.description && (
                  <p className="text-xs text-muted-foreground mt-1.5 line-clamp-2 leading-relaxed">
                    {repo.description}
                  </p>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Save Button */}
      <div className="flex justify-end pt-1">
        <Button
          onClick={handleSave}
          disabled={!hasChanges || saving}
          className="min-w-36"
          size="default"
        >
          {saving ? 'Saving...' : 'Save Repository Preferences'}
        </Button>
      </div>
    </div>
  );
}
