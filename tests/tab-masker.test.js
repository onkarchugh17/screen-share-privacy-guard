'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const SSPG = require('../src/shared/defaults.js');

function createMockDom() {
  const attrs = (initial = {}) => {
    const map = new Map(Object.entries(initial));
    return {
      isConnected: true,
      dataset: {},
      getAttribute(name) {
        return map.has(name) ? map.get(name) : null;
      },
      setAttribute(name, val) {
        map.set(name, String(val));
      },
      removeAttribute(name) {
        map.delete(name);
      },
      remove() {
        this.isConnected = false;
      }
    };
  };

  const metaDesc = attrs({ name: 'description', content: 'Private Inbox Details' });
  const ogTitle = attrs({ property: 'og:title', content: 'My Secret Doc' });
  const iconLink = attrs({ rel: 'icon', href: 'https://mail.google.com/favicon.ico' });

  const doc = {
    title: 'Inbox (4) - rahul@company.com',
    head: {
      children: [],
      appendChild(node) {
        this.children.push(node);
      }
    },
    documentElement: {},
    createElement(tag) {
      return { tagName: tag.toUpperCase(), ...attrs() };
    },
    querySelectorAll(selector) {
      if (selector === 'meta[name="description"]') return [metaDesc];
      if (selector === 'meta[property="og:title"]') return [ogTitle];
      if (selector.includes('link[rel')) return [iconLink];
      return [];
    }
  };

  return { doc, metaDesc, ogTitle, iconLink };
}

test('TabMasker masks and restores title, meta tags, and favicon', () => {
  const { doc, metaDesc, ogTitle, iconLink } = createMockDom();
  globalThis.document = doc;
  globalThis.MutationObserver = class {
    observe() {}
    disconnect() {}
  };

  require('../src/content/tab-masker.js');
  const masker = new SSPG.TabMasker();

  masker.apply(SSPG.DEFAULT_SETTINGS);
  assert.equal(doc.title, '🔒 Private Tab');
  assert.equal(metaDesc.getAttribute('content'), 'Content hidden during screen sharing.');
  assert.equal(ogTitle.getAttribute('content'), 'Protected Page');
  assert.ok(iconLink.getAttribute('href').startsWith('data:image/svg+xml'));

  masker.restore();
  assert.equal(doc.title, 'Inbox (4) - rahul@company.com');
  assert.equal(metaDesc.getAttribute('content'), 'Private Inbox Details');
  assert.equal(ogTitle.getAttribute('content'), 'My Secret Doc');
  assert.equal(iconLink.getAttribute('href'), 'https://mail.google.com/favicon.ico');

  delete globalThis.document;
  delete globalThis.MutationObserver;
});
