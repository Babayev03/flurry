import type { ConfigContext, ExpoConfig } from 'expo/config';

// GitHub Pages serves the site from /flurry. Only the web export may know that:
// in an iPhone build the folder would collide with the app's own file, which is also called Flurry.
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  ...(process.env.BASE_URL ? { experiments: { baseUrl: process.env.BASE_URL } } : {}),
});
