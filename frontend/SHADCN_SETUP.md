# shadcn/ui Setup Complete

This document describes the shadcn/ui setup for this project.

## What was installed

### Dependencies
- `class-variance-authority` - CVA for variant-based component styling
- `clsx` - Utility for constructing className strings
- `tailwind-merge` - Merge Tailwind CSS classes without conflicts
- `@radix-ui/react-slot` - Radix UI primitive for slots
- `lucide-react` - Icon library
- `@types/node` - TypeScript types for Node.js (dev dependency)

## Files Created

### 1. `/src/lib/utils.ts`
Utility function for merging Tailwind classes:
```typescript
import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
```

### 2. `/components.json`
Configuration file for shadcn/ui CLI. This tells shadcn where to place components and what aliases to use.

### 3. `/src/components/ui/` directory
Created for shadcn UI components. Components will be added here when you run `npx shadcn@latest add <component>`.

## Files Modified

### 1. `tsconfig.json`
Added path aliases for clean imports:
```json
{
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@/*": ["./src/*"]
    }
  }
}
```

### 2. `vite.config.ts`
Added path resolution for the @ alias:
```typescript
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // ... rest of config
});
```

### 3. `tailwind.config.js`
Added shadcn theming system with CSS variables:
- Container utilities
- Color system using HSL variables
- Border radius variables
- Animation keyframes for accordions
- Preserved existing primary color palette

### 4. `src/index.css`
Added CSS variables for light and dark themes:
- Light theme variables (`:root`)
- Dark theme variables (`.dark`)
- Base styles with Tailwind directives

## Using shadcn/ui

### Adding components
Use the shadcn CLI to add components:
```bash
npx shadcn@latest add button
npx shadcn@latest add card
npx shadcn@latest add dialog
# ... etc
```

Components will be added to `/src/components/ui/` and can be imported as:
```typescript
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
```

### Path aliases
You can now use clean imports throughout the project:
```typescript
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { MyComponent } from "@/components/MyComponent"
```

## Theme System

The project uses CSS variables for theming:
- Light mode: Default theme
- Dark mode: Activated via `.dark` class on a parent element
- Colors use HSL format for easy customization
- Existing primary color palette (50-900) preserved

## Build Verification

Build completed successfully with shadcn setup:
```
✓ tsc compilation passed
✓ vite build successful
✓ All dependencies resolved
```

## Next Steps

1. Add shadcn components as needed: `npx shadcn@latest add <component>`
2. Use the `cn()` utility for conditional styling
3. Leverage the theming system for consistent UI
4. Dark mode can be toggled by adding/removing `dark` class on root element
