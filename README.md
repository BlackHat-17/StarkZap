# GlobePay

Cross-border payment platform with StarkNet blockchain anchoring.

## Monorepo Structure

```
starkzap/
├── backend/        Express + TypeScript API
├── web/            React (Vite) web client — for testing
├── mobile_temp/    React Native Android app
├── contracts/      Cairo smart contracts (StarkNet)
└── .kiro/specs/    Feature specs
```

## Quick Start

### Backend
```bash
cd backend
cp .env.example .env   # set DATABASE_URL and JWT_SECRET
npm install
npx ts-node src/index.ts
```

### Web (testing UI)
```bash
cd web
npm install
npm run dev            # http://localhost:5173
```

### Mobile
```bash
cd mobile_temp
npm install --legacy-peer-deps
npx react-native start --reset-cache
# in another terminal:
npx react-native run-android
```

### Contracts
```bash
cd contracts
scarb build
```

## Environment Variables (backend/.env)

| Variable         | Description                        |
|------------------|------------------------------------|
| `DATABASE_URL`   | PostgreSQL connection string       |
| `JWT_SECRET`     | Secret for signing JWTs            |
| `PAYMASTER_MODE` | `mock` or `live`                   |

## Test OTP
Always `123456` in development.

## E2E Test
```bash
cd backend
npx ts-node src/e2e/workflow.test.ts
```
