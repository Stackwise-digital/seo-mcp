export class TapStore {
  private tokens = new Map<string, string>();

  storeToken(tapId: string, token: string): void {
    this.tokens.set(tapId, token);
  }

  getToken(tapId: string): string | undefined {
    return this.tokens.get(tapId);
  }

  removeToken(tapId: string): void {
    this.tokens.delete(tapId);
  }

  hasToken(tapId: string): boolean {
    return this.tokens.has(tapId);
  }
}
