# Pump Pilot

A mobile training app built with [Expo](https://expo.dev) and [Expo Router](https://docs.expo.dev/router/introduction).

## Stack

- Expo SDK 58 / React Native 0.88 / React 19
- Expo Router (file-based routing, typed routes)
- React Compiler enabled
- TypeScript (strict)

## Get started

```bash
npm install
npx expo start
```

## Project structure

```
src/
  app/          # Routes and layouts (screens only)
  components/   # Shared UI components
  constants/    # Theme tokens and app-wide constants
  hooks/        # Shared hooks
assets/         # App icons, splash screen, static images
```

Keep application code in `src/`; only routes and layouts belong in `src/app/`.

## Scripts

```bash
npm start          # start the dev server
npm run android    # start on Android
npm run ios        # start on iOS
npm run web        # start on the web
npm run lint       # lint the project
npx tsc --noEmit   # typecheck
```
