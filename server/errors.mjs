export class PortalError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
