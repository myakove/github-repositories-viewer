import { Link, Outlet, useLocation } from 'react-router-dom';
import { ThemeToggle } from './ThemeToggle';
import { Button } from '@/components/ui/button';

export function Layout() {
  const location = useLocation();

  return (
    <div className="min-h-screen bg-muted transition-colors">
      <nav className="bg-card shadow-sm border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-8">
              <h1 className="text-xl font-bold text-foreground">
                GitHub Repos Viewer
              </h1>
              <div className="flex space-x-2">
                <Button
                  asChild
                  variant={location.pathname === '/' ? 'default' : 'ghost'}
                  size="sm"
                >
                  <Link to="/">Repositories</Link>
                </Button>
                <Button
                  asChild
                  variant={location.pathname === '/settings' ? 'default' : 'ghost'}
                  size="sm"
                >
                  <Link to="/settings">Settings</Link>
                </Button>
              </div>
            </div>
            <ThemeToggle />
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Outlet />
      </main>
    </div>
  );
}
