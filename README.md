# Nexus Tools Monorepo

A modern monorepo containing five Next.js applications with shared packages.

## 📁 Project Structure

```
nexus-tools/
├── apps/
│   ├── nexus-home/        # Landing page that leads to the tools (port 3000)
│   ├── obo-code/          # Next.js app (port 3001)
│   ├── obo-blocks/        # Next.js app (port 3002)
│   ├── obo-playground/    # Next.js app (port 3003)
│   └── obo-lab/           # Next.js app (port 3004)
├── packages/
│   ├── design-system/            # RoboticGen design system: components, theme, palette
│   ├── projects/                 # Students' saved projects: database, API, useProjects
│   ├── auth/                     # NextAuth + Keycloak: config, middleware, routes, session
│   ├── esp32-uploader/           # Headless ESP32: serial, REPL, file manager, flashing
│   ├── monaco-editor/            # Monaco wrapper
│   ├── blockly-python-generator/ # Blocks, generator, theme, toolbox
│   ├── micropython-esp32/        # MicroPython blocks and flyouts
│   ├── pyodide-executor/         # Pyodide worker runner (obo-blocks, obo-playground)
│   ├── skulpt-executor/          # Skulpt runner (obo-code)
│   ├── eslint-config/            # Shared ESLint configurations
│   └── typescript-config/        # Shared TypeScript configurations
├── turbo.json             # Turborepo configuration
├── pnpm-workspace.yaml    # PNPM workspace configuration
└── package.json           # Root package.json
```

## 🚀 Getting Started

### Prerequisites

- Node.js >= 18.0.0
- pnpm >= 8.0.0

### Installation

1. Install pnpm globally (if not already installed):
   ```bash
   npm install -g pnpm
   ```

2. Install dependencies:
   ```bash
   pnpm install
   ```

### Development

Run all applications in development mode:
```bash
pnpm dev
```

Run a specific application:
```bash
pnpm dev:nexus-home      # http://localhost:3000
pnpm dev:obo-code        # http://localhost:3001
pnpm dev:obo-blocks      # http://localhost:3002
pnpm dev:obo-playground  # http://localhost:3003
pnpm dev:obo-lab         # http://localhost:3004
```

### Building

Build all applications:
```bash
pnpm build
```

Build a specific application:
```bash
pnpm build:nexus-home
pnpm build:obo-code
pnpm build:obo-blocks
pnpm build:obo-playground
pnpm build:obo-lab
```

### Other Commands

```bash
pnpm lint          # Run ESLint across all packages
pnpm lint:fix      # Fix ESLint issues
pnpm type-check    # Run TypeScript type checking
pnpm format        # Format code with Prettier
pnpm format:check  # Check code formatting
pnpm db:migrate    # Set up or update the projects database in apps/obo-code/.env.local (run before deploying)
pnpm clean         # Clean all build outputs and node_modules
```

## 🕹️ Obo Playground

A simulated OBO car on a 3D track. Students program it with blocks or Python, run it in the simulation, and can then run the same program on a real ESP32 car.

### Layout

- **Code panel** (left): the Blocks editor or the Python editor, switched from the panel's title. The Python editor has file tabs, so files opened from the car sit beside `main.py`.
- **Simulation** (centre): the track, Run / Reset, Program or Manual (arrow keys) driving, and the chase / top camera views.
- **Bottom panel**: Output, REPL and Flasher for the car. It starts hidden and opens when the car is used.
- **Right panel**: two tabs, *Sensors* (the simulated distance sensors, motion and motors, plus the track builder) and *Device files* (the files on the connected car).

The header buttons show and hide the code, bottom and right panels. Panel sizes and hidden panels are saved in the browser. The snowflake button turns the snow on or off (it is not shown when the system asks for reduced motion).

### Running on the ESP32 car

Talking to the car uses [Web Serial](https://developer.mozilla.org/docs/Web/API/Web_Serial_API), so it needs Chrome or Edge on a desktop, over `https://` or `localhost`.

1. Open **Device files** and press **Connect**, then pick the car's serial port.
2. **Run in ESP32** runs the current program on the car (blocks are converted to Python first). Its output goes to the **Output** tab, and **Stop** interrupts it and soft-resets the board, so the motors stop.
3. **Save Device** saves the program to the car as `main.py`, which runs whenever the car powers on. In the Python editor, the active tab is saved under its own file name.
4. Unplugging the car disconnects it in the app; plug it back in and connect again.

### Screen size

The playground needs about 1000 × 600 px. On touch screens smaller than that it shows a notice instead: phones are asked to use a computer or tablet, and an upright tablet is asked to turn sideways. Desktop windows are never blocked.

### Testing on a phone or tablet

`next.config.js` allows `*.trycloudflare.com` as a dev origin, so a device on another network can open the dev server through a Cloudflare quick tunnel:

```bash
pnpm dev:obo-playground
cloudflared tunnel --url http://localhost:3003
```

## 📦 Shared Packages

### @nexus-tools/design-system

The RoboticGen design system. Source-only: consumers compile it through their own
TypeScript and Tailwind, so an app's `globals.css` must `@source` this package
alongside importing its theme.

```tsx
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { CodeEditor } from "@nexus-tools/design-system/components/code-editor";
```

```css
@import 'tailwindcss';
@import '@nexus-tools/design-system/styles/theme.css';
@source '../../../../packages/design-system/src/**/*.{ts,tsx}';
```

### @nexus-tools/auth

NextAuth + Keycloak. The apps' `proxy.ts`, `[...nextauth]` route, login page
and firmware proxy are one-line re-exports of this package.

Signing in is optional by default: guests can use every tool, and the navbar
offers Sign in. Set `REQUIRE_LOGIN=true` to put every page behind Keycloak.

```tsx
import { authMiddleware } from "@nexus-tools/auth/middleware";
import { SessionProvider } from "@nexus-tools/auth/session-provider";
```

### @nexus-tools/esp32-uploader

Headless ESP32 support — hooks, serial transport, firmware catalog. No UI.

```tsx
import { useESP32Uploader, serialStreamManager } from "@nexus-tools/esp32-uploader";
```

## 🛠️ Technology Stack

- **Build System**: [Turborepo](https://turbo.build/repo)
- **Package Manager**: [pnpm](https://pnpm.io/)
- **Framework**: [Next.js 16](https://nextjs.org/) with React 19
- **Language**: [TypeScript](https://www.typescriptlang.org/)
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/) (CSS-first, no JS config)
- **Linting**: [ESLint](https://eslint.org/)
- **Formatting**: [Prettier](https://prettier.io/)

## 📝 Best Practices

### Monorepo Guidelines

1. **Shared Code**: Place reusable code in `packages/` directory
2. **App-Specific Code**: Keep application-specific code in `apps/` directory
3. **Consistent Styling**: Use components from `@nexus-tools/design-system`
4. **Auth**: Route protection and session handling belong in `@nexus-tools/auth`
5. **Code Quality**: Run `pnpm lint` and `pnpm type-check` before committing

### Adding a New Package

1. Create a new directory in `packages/`
2. Add a `package.json` with the package name `@nexus-tools/<package-name>`
3. Add the package as a dependency where needed: `"@nexus-tools/<package-name>": "workspace:*"`

### Adding a New App

1. Create a new directory in `apps/`
2. Copy the structure from an existing app
3. Update the `package.json` name and port
4. Add scripts to root `package.json` for convenience

## 🔧 Environment Variables

Each app has an `.env.example` file. Copy it to `.env.local` and fill in the values:

```bash
cp apps/obo-code/.env.example apps/obo-code/.env.local
```

Each app also needs Keycloak/NextAuth variables (`KEYCLOAK_URL`, `KEYCLOAK_REALM`, `KEYCLOAK_CLIENT_ID`, `KEYCLOAK_CLIENT_SECRET`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, and the `NEXT_PUBLIC_KEYCLOAK_*` equivalents) — these are included in each `.env.example`. Two things to know:

- `NEXTAUTH_URL` differs per app since each runs on its own port (obo-code: 3001, obo-blocks: 3002, obo-playground: 3003, obo-lab: 3004). Keycloak must have each of their `/api/auth/callback/keycloak` URLs registered as valid redirect URIs, and their `/login` URLs as valid post-logout redirect URIs.
- The `NEXT_PUBLIC_*` variables are inlined into the client bundle at build time, so they must be set before running `next build`, not just at runtime.
- `REQUIRE_LOGIN` decides whether students must sign in. Unset, empty or `false` (the default) opens the tools to guests; `true` restores the Keycloak gate on every page. Any value it does not recognise also keeps the gate, so a typo never makes a locked deployment public. It is read when the server starts: locally a restart picks up a change, on Vercel it takes a redeploy.
- `NEXTAUTH_SECRET` is required by NextAuth in production; leaving it unset makes `next build` fail with a `NO_SECRET` error. Generate one with `openssl rand -base64 32`.

## 📄 License

MIT
