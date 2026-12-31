import { describe, expect, it } from 'vitest';
import { registerGetSiteOverviewTool } from '../src/tools/get-site-overview.js';
import { registerScanSiteTool } from '../src/tools/scan-site.js';
import { callTool, createEngine, redirect, sendPage, serve } from './helpers.js';

describe('pages that cannot be read', () => {
  it('gives no score when the site is down', async () => {
    const site = await serve(req => req.socket.destroy());
    const engine = createEngine();

    const report = await callTool(registerScanSiteTool, engine, { url: `${site.url}/` });
    const overview = await callTool(registerGetSiteOverviewTool, engine, { domain: '127.0.0.1' });

    expect(engine.getSiteOverview('127.0.0.1')?.score).toBe(null);
    expect(report).toContain('No page could be read');
    expect(report).toContain(`- ${site.url}/: `);
    expect(overview).toContain('**Overall Score:** none');
    expect(overview).not.toContain('100/100');
  });

  it('names the page that failed and still scores the others', async () => {
    const site = await serve((req, res) => {
      if (req.url === '/') return sendPage(res, 'Home', '<a href="/ok">ok</a><a href="/broken">broken</a>');
      if (req.url === '/ok') return sendPage(res, 'Fine');
      req.socket.destroy();
    });
    const engine = createEngine();

    const report = await callTool(registerScanSiteTool, engine, { url: `${site.url}/` });

    expect(report).toContain('1 page could not be read');
    expect(report).toContain(`- ${site.url}/broken: `);
    expect(report).toContain('**Pages Scanned:** 2');
    expect(typeof engine.getSiteOverview('127.0.0.1')?.score).toBe('number');
  });

  it('says so when robots.txt closes the start URL', async () => {
    const site = await serve((req, res) => {
      if (req.url === '/robots.txt') return void res.end('User-agent: *\nDisallow: /\n');
      sendPage(res, 'Home');
    });
    const engine = createEngine();

    const report = await callTool(registerScanSiteTool, engine, { url: `${site.url}/` });

    expect(report).toContain('closed by robots.txt');
    expect(engine.getSiteOverview('127.0.0.1')?.score).toBe(null);
  });
});

describe('redirects', () => {
  it('scans the whole site when the start URL redirects to another host', async () => {
    const site = await serve((req, res) => {
      const base = `http://localhost:${site.port}`;
      if (req.headers.host?.startsWith('127.0.0.1')) return redirect(res, `${base}${req.url}`);
      if (req.url === '/robots.txt') return void res.end('User-agent: *\nDisallow: /private/\n');
      if (req.url === '/') {
        return sendPage(res, 'Home', `<a href="${base}/">home</a><a href="${base}/two">2</a><a href="${base}/three">3</a><a href="${base}/private/a">p</a>`);
      }
      sendPage(res, `Page ${req.url}`);
    });

    const result = await createEngine().scanSite(`${site.url}/`);

    expect(result.pages.map(p => new URL(p.url).pathname).sort()).toEqual(['/', '/three', '/two']);
    expect(result.redirectedTo).toBe(`http://localhost:${site.port}/`);
    expect(result.duplicateContent).toEqual([]);
  });

  it('uses the robots.txt of the host the start URL redirects to', async () => {
    const seen: string[] = [];
    const site = await serve((req, res) => {
      seen.push(req.url!);
      if (req.url === '/robots.txt') return void res.end('User-agent: *\nDisallow: /private/\n');
      sendPage(res, 'Home', '<a href="/private/a">p</a>');
    });
    const door = await serve((req, res) => {
      if (req.url === '/') return redirect(res, `http://localhost:${site.port}/`);
      res.writeHead(404).end();
    });

    await createEngine().scanSite(`${door.url}/`);

    expect(seen).toContain('/');
    expect(seen).not.toContain('/private/a');
  });

  it('does not follow links on a page that redirected away from the site', async () => {
    const seen: string[] = [];
    const other = await serve((req, res) => {
      seen.push(req.url!);
      sendPage(res, 'Other site', '<a href="/more">more</a>');
    });
    const site = await serve((req, res) => {
      if (req.url === '/away') return redirect(res, `http://localhost:${other.port}/landing`);
      sendPage(res, 'Home', '<a href="/away">away</a>');
    });

    await createEngine().scanSite(`${site.url}/`);

    expect(seen).toEqual(['/landing']);
  });

  it('reports a page once when two links lead to it', async () => {
    const site = await serve((req, res) => {
      if (req.url === '/old') return redirect(res, '/mid');
      if (req.url === '/mid') return redirect(res, '/new');
      if (req.url === '/new') return sendPage(res, 'New');
      sendPage(res, 'Home', '<a href="/new">new</a><a href="/old">old</a>');
    });

    const result = await createEngine().scanSite(`${site.url}/`);

    expect(result.pagesScanned).toBe(2);
    expect(result.duplicateContent).toEqual([]);
    const newPage = result.pages.find(p => p.url.endsWith('/new'));
    expect(newPage?.issues.filter(i => i.ruleId === 'tech-redirect-chain')).toHaveLength(1);
  });

  it('reports two redirects in a row, but not one', async () => {
    const site = await serve((req, res) => {
      if (req.url === '/old') return redirect(res, '/mid');
      if (req.url === '/mid') return redirect(res, '/new');
      sendPage(res, 'New');
    });
    const engine = createEngine();
    const chainIssues = async (path: string) =>
      (await engine.scanUrl(site.url + path)).issues.filter(i => i.ruleId === 'tech-redirect-chain');

    expect(await chainIssues('/mid')).toHaveLength(0);
    const [issue] = await chainIssues('/old');
    expect(issue.actual).toBe(`${site.url}/old -> ${site.url}/mid -> ${site.url}/new`);
  });

  it('fails instead of looping when redirects never end', async () => {
    const site = await serve((_req, res) => redirect(res, '/again'));

    const result = await createEngine().scanSite(`${site.url}/`);

    expect(result.pagesScanned).toBe(0);
    expect(result.failedPages[0].error).toContain('redirects');
  });
});

it('resolves relative links against the address as it was linked', async () => {
  const site = await serve((req, res) => {
    if (req.url === '/') return sendPage(res, 'Home', '<a href="/docs/">docs</a>');
    if (req.url === '/docs/') return sendPage(res, 'Docs', '<a href="intro">intro</a>');
    if (req.url === '/docs/intro') return sendPage(res, 'Intro');
    res.writeHead(404).end();
  });

  const result = await createEngine().scanSite(`${site.url}/`);

  expect(result.pages.map(p => p.statusCode)).toEqual([200, 200, 200]);
});

it('never scans more pages than maxPages', async () => {
  const links = Array.from({ length: 10 }, (_, i) => `<a href="/${i}">${i}</a>`).join('');
  const site = await serve((req, res) => sendPage(res, `Page ${req.url}`, links));

  const result = await createEngine().scanSite(`${site.url}/`, { maxPages: 4 });

  expect(result.pagesScanned).toBe(4);
});
