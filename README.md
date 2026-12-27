This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

Use Node.js 24.22.1 or a newer Node.js 24 security patch. The Docker build
uses Node.js 24.22.1, and `.nvmrc` selects the same version for local development.
The Docker image uses Debian Bookworm slim for the official glibc-based
Node.js binaries on both AMD64 and ARM64.

The Firestore Node.js transport uses a scoped override for the patched
`@grpc/grpc-js` 1.14.6 release or newer. Firebase's current Firestore package
still pins the affected 1.9.x line; remove the override once its dependency
range includes a patched version.

```bash
nvm install
nvm use
npm ci
```

Then, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Season

The season is the current year, and moves to the next year from October on. Set
`FRC_SEASON` (for example `2027`) on the server to pin it. Event lists and event
quotas only count events of that season.

## Admin invitations

`master` can invite admins to any team. An `admin` can invite to their own team
when their account has the `canInvite` custom claim, which is set through an
invitation or in the member list. The invited person signs in with that email
and becomes an admin; the email must be verified. Invitations are stored in the Firestore
collection `adminInvitations`, which only the server may access: the security
rules must deny it to clients.

## Test teams and tests

The emulators need Java. They use a `demo-` project, which cannot reach real
Firebase resources, and the seed script refuses to run against anything else.

```bash
npm test                # Permission and format rules
npm run test:emulator   # API routes; starts and stops its own emulators
```

To try the dashboard with test teams, run each command in its own terminal:

```bash
npm run emulators

export FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
npm run seed:emulator   # Prints the test accounts
DEBUG=1 NEXT_PUBLIC_DEBUG=1 NEXT_PUBLIC_FIREBASE_API_KEY=fake \
  NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 npm run dev
```

Verification links for new test accounts are printed by the emulator.

## Rebuild the Docker image

After committing changes to `main`, create a new annotated tag following the
existing `release-v<version>` naming convention. Push `main` and the new tag
to `origin` to automatically start the Docker Publish workflow.

The workflow builds both `linux/amd64` and `linux/arm64` images and publishes
the image under the release tag. Manual workflow dispatch is also available
for rebuilding `main` and publishing the `latest` image.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
