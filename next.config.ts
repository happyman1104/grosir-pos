import type { NextConfig } from "next";

if (
  typeof globalThis.localStorage !== "undefined" &&
  typeof globalThis.localStorage.getItem !== "function"
) {
  Object.defineProperty(globalThis, "localStorage", {
    value: undefined,
    configurable: true,
    writable: true,
  });
}

const nextConfig: NextConfig = {
  /* config options here */
};

export default nextConfig;
