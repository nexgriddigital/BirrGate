'use client';

import { useSyncExternalStore } from 'react';

const emptySubscribe = () => () => {};
const DEFAULT_ORIGIN =
  'https://ais-dev-ipmim6kwlko442ovmznjxh-629376981246.europe-west2.run.app';

export function useGatewayOrigin(): string {
  return useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => DEFAULT_ORIGIN
  );
}

export function useGatewayApiBaseUrl(): string {
  const origin = useGatewayOrigin();
  return `${origin}/api/v1`;
}
