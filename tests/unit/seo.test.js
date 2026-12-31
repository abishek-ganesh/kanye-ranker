/**
 * Keeps the static, crawlable copy in index.html and llms.txt in sync with
 * data/songs.json. The landing page once said "16 albums" and "300+ songs"
 * long after both were wrong.
 */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const songsData = JSON.parse(fs.readFileSync(path.join(root, 'data/songs.json'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const llms = fs.readFileSync(path.join(root, 'llms.txt'), 'utf8');
const doc = new DOMParser().parseFromString(html, 'text/html');

const songCount = songsData.songs.length;
const albums = songsData.albums;
const text = el => el.textContent.replace(/\s+/g, ' ').trim();

function structuredData() {
  const ld = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent);
  const byType = type => ld['@graph'].find(node => node['@type'] === type);
  return { app: byType('WebApplication'), faq: byType('FAQPage') };
}

describe('landing page copy matches songs.json', () => {
  test('meta description and FAQ use the real song count', () => {
    expect(doc.querySelector('meta[name="description"]').content).toContain(`${songCount} songs`);
    expect(text(doc.querySelector('.about-faq'))).toContain(`${songCount} of Kanye West`);
    expect(text(doc.querySelector('.about-faq'))).toContain(`${albums.length} albums`);
  });
});

describe('structured data', () => {
  test('parses and describes the real catalog', () => {
    const { app } = structuredData();
    expect(app.description).toContain(`${songCount} songs across ${albums.length} albums`);
    expect(app.offers.price).toBe('0');
  });

  test('FAQPage questions and answers match the visible FAQ exactly', () => {
    const { faq } = structuredData();
    // In the page source, even though the FAQ panel starts closed
    const visible = [...doc.querySelectorAll('.faq-item')].map(item => ({
      q: text(item.querySelector('h4')),
      a: text(item.querySelector('p'))
    }));
    const declared = faq.mainEntity.map(e => ({ q: e.name, a: e.acceptedAnswer.text }));
    expect(declared).toEqual(visible);
    expect(declared.length).toBeGreaterThan(0);
  });
});

describe('search and social tags', () => {
  const meta = sel => doc.querySelector(sel).content;

  test('social titles and descriptions match the page title and description', () => {
    const description = meta('meta[name="description"]');
    expect(meta('meta[property="og:title"]')).toBe(doc.title);
    expect(meta('meta[name="twitter:title"]')).toBe(doc.title);
    expect(meta('meta[property="og:description"]')).toBe(description);
    expect(meta('meta[name="twitter:description"]')).toBe(description);
  });

  test('title and description fit in a search result', () => {
    expect(doc.title.length).toBeLessThanOrEqual(60);
    expect(meta('meta[name="description"]').length).toBeLessThanOrEqual(160);
  });

  test('structured data ties the app to the Kanye West entity, so Ye and Yeezy resolve to him', () => {
    const { about } = structuredData().app;
    expect(about.alternateName).toEqual(expect.arrayContaining(['Ye', 'Yeezy']));
    expect(about.sameAs).toEqual(expect.arrayContaining([
      'https://en.wikipedia.org/wiki/Kanye_West',
      'https://www.wikidata.org/wiki/Q15935'
    ]));
  });
});

describe('album ranking page (/albums)', () => {
  const page = new DOMParser().parseFromString(fs.readFileSync(path.join(root, 'albums/index.html'), 'utf8'), 'text/html');
  const meta = sel => page.querySelector(sel).content;
  const url = 'https://www.kanyeranker.com/albums';
  const nodes = JSON.parse(page.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  const topSongs = id => songsData.songs
    .filter(s => s.albumId === id)
    .sort((a, b) => (b.spotifyStreams || 0) - (a.spotifyStreams || 0))
    .slice(0, 3)
    .map(s => KanyeUtils.getCensoredTitle(s.title))
    .join(' · ');

  test('lists every album in order with its year, cover and three most-streamed songs', () => {
    const rows = [...page.querySelectorAll('.album-row')];
    expect(rows.map(r => text(r.querySelector('h3')))).toEqual(albums.map(a => a.name));
    rows.forEach((row, i) => {
      expect(text(row.querySelector('.album-row-meta'))).toMatch(new RegExp(`· ${albums[i].year}$`));
      expect(text(row.querySelector('.album-row-songs'))).toBe(topSongs(albums[i].id));
      const cover = row.querySelector('img').getAttribute('src');
      expect(cover).toBe(`/assets/album-covers/${albums[i].coverArt}`);
      expect(fs.existsSync(path.join(root, cover))).toBe(true);
    });
  });

  test('album counts and structured data match songs.json', () => {
    const app = nodes.find(n => n['@type'] === 'WebApplication');
    const list = nodes.find(n => n['@type'] === 'ItemList');
    expect(text(page.querySelector('.albums-heading'))).toBe(`THE ${albums.length} ALBUMS`);
    expect(text(page.querySelector('.albums-lead'))).toContain(`all ${albums.length} are ranked`);
    expect(meta('meta[name="description"]')).toContain(`Rank ${albums.length} Kanye West`);
    expect(app.description).toContain(`${albums.length} Kanye West`);
    expect(app.url).toBe(url);
    expect(list.itemListElement.map(e => e.item.name)).toEqual(albums.map(a => a.name));
  });

  test('has its own title and address, and tags that fit a search result', () => {
    expect(page.title).not.toBe(doc.title);
    expect(page.title.length).toBeLessThanOrEqual(60);
    expect(meta('meta[name="description"]').length).toBeLessThanOrEqual(160);
    expect(page.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(url);
    ['og:title', 'og:description'].forEach(p => expect(meta(`meta[property="${p}"]`))
      .toBe(p === 'og:title' ? page.title : meta('meta[name="description"]')));
    expect(meta('meta[name="twitter:title"]')).toBe(page.title);
    expect(meta('meta[name="twitter:description"]')).toBe(meta('meta[name="description"]'));
  });

  test('search engines can find it: linked from the homepage, sitemap and llms.txt', () => {
    expect(doc.querySelector('.about-section a[href="/albums"]')).not.toBeNull();
    expect(fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8')).toContain(`<loc>${url}</loc>`);
    expect(llms).toContain(url);
  });

  test('uses root-relative files that exist, because it is served from /albums', () => {
    const refs = [...page.querySelectorAll('link[rel="stylesheet"], link[rel~="icon"], link[rel="apple-touch-icon"], script[src]')]
      .map(el => el.getAttribute('href') || el.getAttribute('src'))
      .filter(ref => !ref.startsWith('https://'));
    expect(refs.length).toBeGreaterThan(0);
    refs.forEach(ref => {
      expect(ref).toMatch(/^\//);
      expect(fs.existsSync(path.join(root, ref))).toBe(true);
    });
  });
});

describe('IndexNow', () => {
  test('the key in the workflow has a matching key file at the site root', () => {
    const workflow = fs.readFileSync(path.join(root, '.github/workflows/indexnow.yml'), 'utf8');
    const key = workflow.match(/INDEXNOW_KEY: ([0-9a-f]{32})/)[1];
    expect(fs.readFileSync(path.join(root, `${key}.txt`), 'utf8')).toBe(key);
  });
});

describe('llms.txt', () => {
  test('lists the real song count and every album', () => {
    expect(llms).toContain(`${songCount} of Kanye West's most-streamed songs across ${albums.length} albums`);
    albums.forEach(a => expect(llms).toContain(`- ${a.name} (${a.year})`));
  });
});

// Google drew the old icon at 18px inside a 28px white circle. Sites whose icon
// fills that circle declare the size of a large, square icon.
describe('site icons', () => {
  const pngSize = file => {
    const png = fs.readFileSync(path.join(root, file));
    expect(png.toString('latin1', 1, 4)).toBe('PNG');
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  };

  test.each(['icon', 'apple-touch-icon'])('%s is a large square PNG with its real size declared', rel => {
    const links = [...doc.querySelectorAll(`link[rel="${rel}"]`)];
    expect(links).toHaveLength(1);
    const [width, height] = pngSize(links[0].getAttribute('href'));
    expect(width).toBe(height);
    expect(width).toBeGreaterThan(48);
    expect(links[0].getAttribute('sizes')).toBe(`${width}x${height}`);
  });

  test('favicon.ico is a real icon, not an empty file', () => {
    const ico = fs.readFileSync(path.join(root, 'favicon.ico'));
    expect(ico.length).toBeGreaterThan(6);
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]);
  });
});
