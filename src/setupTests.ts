// jest-dom adds custom jest matchers for asserting on DOM nodes.
import '@testing-library/jest-dom';
import i18n from './i18n';

beforeEach(() => { void i18n.changeLanguage('vi'); });

// jsdom (Jest 27 của CRA) chưa có crypto.randomUUID.
if (!globalThis.crypto?.randomUUID) {
  let counter = 0;
  Object.defineProperty(globalThis, 'crypto', {
    value: { ...globalThis.crypto, randomUUID: () => `req-${++counter}` },
    configurable: true,
  });
}
