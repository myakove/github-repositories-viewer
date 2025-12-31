import { useState, useEffect } from 'react';
import { api } from '../services/api';
import type { OrganizationPreference } from '../types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { ChevronRight } from 'lucide-react';
import { OrganizationRepoList } from '@/components/OrganizationRepoList';

export function SettingsPage() {
  const [token, setToken] = useState('');
  const [hasCredentials, setHasCredentials] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Organization state
  const [organizations, setOrganizations] = useState<OrganizationPreference[]>([]);
  const [orgsLoading, setOrgsLoading] = useState(false);
  const [orgsSaving, setOrgsSaving] = useState(false);
  const [orgsMessage, setOrgsMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [orgsModified, setOrgsModified] = useState(false);
  const [activeOrgSheet, setActiveOrgSheet] = useState<string | null>(null);

  useEffect(() => {
    checkCredentials();
  }, []);

  useEffect(() => {
    if (hasCredentials) {
      fetchOrganizations();
    }
  }, [hasCredentials]);

  const checkCredentials = async () => {
    try {
      const status = await api.checkCredentials();
      setHasCredentials(status.exists);
    } catch (error) {
      console.error('Failed to check credentials:', error);
    }
  };

  const fetchOrganizations = async () => {
    setOrgsLoading(true);
    setOrgsMessage(null);
    try {
      const response = await api.fetchOrganizations();
      setOrganizations(response.organizations);
      setOrgsModified(false);
    } catch (error: any) {
      setOrgsMessage({ type: 'error', text: error.message || 'Failed to fetch organizations' });
    } finally {
      setOrgsLoading(false);
    }
  };

  const handleOrgToggle = (login: string) => {
    setOrganizations(prev =>
      prev.map(org =>
        org.login === login ? { ...org, enabled: !org.enabled } : org
      )
    );
    setOrgsModified(true);
  };

  const handleSaveOrgs = async () => {
    setOrgsSaving(true);
    setOrgsMessage(null);
    try {
      await api.saveOrganizationPreferences(
        organizations.map(org => ({ login: org.login, enabled: org.enabled }))
      );
      setOrgsMessage({ type: 'success', text: 'Organization preferences saved!' });
      setOrgsModified(false);
      setOrganizations(prev => prev.map(org => ({ ...org, isNew: false })));
      // Set flag to trigger refresh on RepositoriesPage
      localStorage.setItem('preferences_changed', 'true');
    } catch (error: any) {
      setOrgsMessage({ type: 'error', text: error.message || 'Failed to save preferences' });
    } finally {
      setOrgsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      await api.saveCredentials(token);
      setMessage({ type: 'success', text: 'GitHub token saved successfully!' });
      setHasCredentials(true);
      setToken('');
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Failed to save token' });
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('Are you sure you want to delete your stored credentials?')) {
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      await api.deleteCredentials();
      setMessage({ type: 'success', text: 'Credentials deleted successfully!' });
      setHasCredentials(false);
      setOrganizations([]);
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Failed to delete credentials' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto">
      <Tabs defaultValue="credentials" className="space-y-6">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="credentials">API Credentials</TabsTrigger>
          <TabsTrigger value="repositories">Repositories</TabsTrigger>
        </TabsList>

        <TabsContent value="credentials" className="space-y-6">
          {/* GitHub Token Section */}
          <Card>
            <CardHeader>
              <CardTitle>GitHub Settings</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {message && (
                <Alert variant={message.type === 'error' ? 'destructive' : 'success'}>
                  <AlertDescription>{message.text}</AlertDescription>
                </Alert>
              )}

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    Credentials Status
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {hasCredentials
                      ? 'GitHub token is configured'
                      : 'No GitHub token configured'}
                  </p>
                </div>
                <Badge variant={hasCredentials ? 'success' : 'warning'}>
                  {hasCredentials ? 'Configured' : 'Not Configured'}
                </Badge>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="token">
                    GitHub Personal Access Token
                  </Label>
                  <Input
                    type="password"
                    id="token"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                    required
                  />
                  <p className="text-sm text-muted-foreground">
                    Enter your GitHub Personal Access Token with <code className="px-1 py-0.5 bg-muted rounded">repo</code> scope.
                  </p>
                </div>

                <div className="flex space-x-3">
                  <Button
                    type="submit"
                    disabled={loading || !token}
                    className="flex-1"
                    variant="default"
                  >
                    {loading ? 'Saving...' : hasCredentials ? 'Update Token' : 'Save Token'}
                  </Button>

                  {hasCredentials && (
                    <Button
                      type="button"
                      onClick={handleDelete}
                      disabled={loading}
                      variant="destructive"
                    >
                      Delete
                    </Button>
                  )}
                </div>
              </form>

              <div className="pt-6 border-t border-border space-y-3">
                <h3 className="text-sm font-medium text-foreground">
                  How to create a Personal Access Token:
                </h3>
                <ol className="list-decimal list-inside space-y-2 text-sm text-muted-foreground">
                  <li>Go to GitHub Settings → Developer settings → Personal access tokens</li>
                  <li>Click "Generate new token (classic)"</li>
                  <li>Give it a name and select the <code className="px-1 py-0.5 bg-muted rounded">repo</code> scope</li>
                  <li>Generate the token and copy it</li>
                  <li>Paste it above and click "Save Token"</li>
                </ol>
                <p className="text-xs text-muted-foreground">
                  Your token is encrypted and stored securely on the server.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="repositories" className="space-y-6">
          {/* Organization Preferences Section */}
          {!hasCredentials ? (
            <Card>
              <CardContent className="pt-6">
                <p className="text-muted-foreground text-center py-8">
                  Please configure your GitHub credentials first in the API Credentials tab.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Organization Preferences</CardTitle>
                <CardDescription>
                  Select which organizations to include when fetching repositories.
                  New organizations are disabled by default to save API quota.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {orgsMessage && (
                  <Alert variant={orgsMessage.type === 'error' ? 'destructive' : 'success'}>
                    <AlertDescription>{orgsMessage.text}</AlertDescription>
                  </Alert>
                )}

                {orgsLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
                    <span className="ml-3 text-muted-foreground">Loading organizations...</span>
                  </div>
                ) : organizations.length === 0 ? (
                  <p className="text-muted-foreground py-4">
                    No organizations found. You may not have access to any GitHub organizations.
                  </p>
                ) : (
                  <>
                    <div className="space-y-3 max-h-[48rem] overflow-y-auto">
                      {organizations.map(org => (
                        <Card key={org.login}>
                          <CardContent className="flex items-center justify-between p-4">
                            <div className="flex items-center gap-4">
                              <Switch
                                checked={org.enabled}
                                onCheckedChange={() => handleOrgToggle(org.login)}
                              />
                              <div>
                                <p className="font-medium">{org.login}</p>
                                <p className="text-sm text-muted-foreground">Organization</p>
                              </div>
                              {org.isNew && <Badge variant="info">New</Badge>}
                            </div>
                            {org.enabled && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setActiveOrgSheet(org.login)}
                              >
                                Configure <ChevronRight className="h-4 w-4 ml-1" />
                              </Button>
                            )}
                          </CardContent>
                        </Card>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <span className="text-sm text-muted-foreground">
                        {organizations.filter(o => o.enabled).length} of {organizations.length} enabled
                      </span>
                      <Button
                        type="button"
                        onClick={handleSaveOrgs}
                        disabled={orgsSaving || !orgsModified}
                      >
                        {orgsSaving ? 'Saving...' : 'Save Preferences'}
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Repository Configuration Sheet */}
      <Sheet open={activeOrgSheet !== null} onOpenChange={(open) => !open && setActiveOrgSheet(null)}>
        <SheetContent side="right" className="w-[400px] sm:w-[540px]">
          <SheetHeader>
            <SheetTitle>{activeOrgSheet} Repositories</SheetTitle>
            <SheetDescription>
              Select which repositories to include when fetching
            </SheetDescription>
          </SheetHeader>
          <div className="mt-6">
            {activeOrgSheet && (
              <OrganizationRepoList
                orgLogin={activeOrgSheet}
                onSave={() => {
                  setOrgsModified(true);
                  setActiveOrgSheet(null);
                }}
              />
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
