/** The operating system secure store is missing, locked or restricted. Never fall back to files. */
export class SecureStoreUnavailableError extends Error {}
