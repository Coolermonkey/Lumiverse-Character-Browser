declare const browser: {
  CAMOUFOX_BUILD: string;
  browserChoice(): 'camoufox';
  profileDirectory(directory: string): string;
  savedPreset(directory: string, getRandomPreset: (...args: any[]) => any): any;
  launchJanitorBrowser(directory: string, mode: string): Promise<any>;
  verifyInterception(context: any): Promise<void>;
};
export default browser;
