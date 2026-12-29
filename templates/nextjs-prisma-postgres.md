# Template: Next.js 14 + Prisma + PostgreSQL

> Reference stack blueprint for **shipready v1.0.0** Generate Mode. Every generated application adapts this structure to the user's domain while keeping all 8 production dimensions intact.

---

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14 (App Router, `output: 'standalone'`) |
| Language | TypeScript (`strict: true`) |
| Database | PostgreSQL 16 |
| ORM | Prisma 5 (singleton client, migrations, idempotent seed) |
| Auth | NextAuth.js v4 (`@auth/prisma-adapter`, JWT sessions, bcrypt 12 rounds) |
| Validation | Zod (shared schemas for API routes, forms, and startup env) |
| Forms | react-hook-form + `@hookform/resolvers/zod` |
| Styling | Tailwind CSS + `clsx` + `tailwind-merge` + `class-variance-authority` |
| Logging | Pino (`pino-pretty` in development, redaction enabled) |
| Rate Limiting | `@upstash/ratelimit` + `@upstash/redis` (Pass 1 may use in-memory fallback) |
| Email | Resend + react-email (when email is needed) |
| Payments | Stripe (only when billing is implied) |
| Deployment | Vercel + multi-stage Docker + GitHub Actions CI |

---

## Project Layout

```
my-app/
├── .dockerignore
├── .env.example
├── .gitignore
├── .github/
│   └── workflows/
│       └── ci.yml
├── Dockerfile
├── README.md
├── SHIPREADY.md
├── docker-compose.yml
├── next.config.ts
├── package.json
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   │   └── 001_init/
│   │       └── migration.sql
│   └── seed.ts
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx
│   │   │   └── register/page.tsx
│   │   ├── (dashboard)/
│   │   │   ├── layout.tsx
│   │   │   └── [feature]/
│   │   │       ├── page.tsx
│   │   │       ├── loading.tsx
│   │   │       └── error.tsx
│   │   ├── admin/
│   │   │   ├── layout.tsx          # Server-side ADMIN role check
│   │   │   └── page.tsx
│   │   ├── api/
│   │   │   ├── auth/[...nextauth]/route.ts
│   │   │   ├── health/route.ts     # Public DB/cache probe (200 or 503)
│   │   │   └── v1/
│   │   │       └── [resources]/
│   │   │           ├── route.ts
│   │   │           └── [id]/route.ts
│   │   ├── error.tsx               # Root error boundary ('use client')
│   │   ├── globals.css
│   │   ├── layout.tsx              # next/font setup
│   │   ├── loading.tsx
│   │   └── not-found.tsx
│   ├── components/
│   │   ├── forms/
│   │   └── ui/                     # Button, Input, Label, Alert, Skeleton, EmptyState, ErrorState, Pagination, Spinner
│   ├── lib/
│   │   ├── api-response.ts         # Canonical { error, details?, code? } helpers
│   │   ├── auth.ts                 # NextAuth v4 authOptions
│   │   ├── auth/password.ts        # bcrypt hash/verify (cost 12)
│   │   ├── constants.ts            # Named business-rule constants
│   │   ├── env.ts                  # Zod startup env validation
│   │   ├── logger.ts               # Pino logger with redaction
│   │   ├── prisma.ts               # Singleton PrismaClient
│   │   ├── rate-limit.ts           # Upstash Redis limiter (or Pass 1 Map fallback)
│   │   ├── redis.ts                # Shared Upstash Redis client
│   │   ├── utils.ts                # cn() helper (clsx + tailwind-merge)
│   │   └── validations/            # Per-resource Zod schemas
│   ├── middleware.ts               # Auth, ADMIN guard (/admin & /api/admin), CORS, security headers
│   └── types/
│       ├── index.ts
│       └── next-auth.d.ts          # Session/JWT augmentation for id & role
├── tailwind.config.ts
└── tsconfig.json
```

---

## Required `package.json` Scripts

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "typecheck": "tsc --noEmit",
    "db:migrate": "prisma migrate dev",
    "db:deploy": "prisma migrate deploy",
    "db:seed": "prisma db seed",
    "db:studio": "prisma studio"
  },
  "prisma": {
    "seed": "tsx prisma/seed.ts"
  }
}
```

---

## Core Boilerplate Snippets

### `src/lib/utils.ts`

```typescript
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
```

### `src/lib/redis.ts`

```typescript
import { Redis } from '@upstash/redis'
import { env } from './env'

export const redis = new Redis({
  url: env.UPSTASH_REDIS_REST_URL,
  token: env.UPSTASH_REDIS_REST_TOKEN,
})
```

### `src/types/next-auth.d.ts`

```typescript
import type { DefaultSession } from 'next-auth'

declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      role: string
    } & DefaultSession['user']
  }

  interface User {
    role: string
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string
    role: string
  }
}
```

### `next.config.ts`

```typescript
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  output: 'standalone',
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
    ],
  },
}

export default nextConfig
```

### `tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": false,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

---

## Standard Contracts

- **API errors:** `{ error: string, details?: unknown, code?: string }` (never HTTP 200 on failure).
- **Single resource response:** resource object directly (camelCase, ISO 8601 UTC dates).
- **Paginated list response:** `{ data: T[], pagination: { page, limit, total, totalPages, hasNext, hasPrev } }`.
- **Health endpoint:** `GET /api/health` → `{ status, timestamp, version, services, uptime }` (200 healthy, 503 DB down).
- **Environment:** All variables validated in `src/lib/env.ts` and documented in `.env.example`.

---

*Next.js + Prisma + PostgreSQL template — shipready v1.0.0*
