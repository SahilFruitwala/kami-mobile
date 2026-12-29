import * as WebBrowser from 'expo-web-browser';

import { API_URL } from '@/lib/api/client';

/** Public pages on the KAMI website, opened in the in-app browser. */
export const openPrivacy = () => void WebBrowser.openBrowserAsync(`${API_URL}/privacy`);
export const openSupport = () => void WebBrowser.openBrowserAsync(`${API_URL}/support`);
