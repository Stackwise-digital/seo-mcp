import { expect, it } from 'vitest';
import { FirehoseClient } from '../src/firehose/index.js';
import { registerAnalyzePageTool } from '../src/tools/analyze-page.js';
import { registerFirehoseManageTapsTool } from '../src/tools/firehose-manage-taps.js';
import { callTool, createEngine, sendPage, serve } from './helpers.js';

it('analyze_page reads the page again each time', async () => {
  let title = '';
  let requests = 0;
  const site = await serve((_req, res) => {
    requests++;
    sendPage(res, title);
  });
  const engine = createEngine();
  const args = { url: `${site.url}/`, focusAreas: ['technical'] };

  expect(await callTool(registerAnalyzePageTool, engine, args)).toContain('Missing <title> tag');
  title = 'A descriptive title for this page';
  expect(await callTool(registerAnalyzePageTool, engine, args)).not.toContain('Missing <title> tag');
  expect(requests).toBe(2);
});

it('accepts an empty alt on decorative images and reports a missing one', async () => {
  const site = await serve((_req, res) => sendPage(res, 'Images', '<img src="/line.png" alt=""><img src="/photo.png">'));

  const result = await createEngine().scanUrl(`${site.url}/`);

  expect(result.issues.find(i => i.ruleId === 'content-img-alt')?.message).toBe('1 image missing alt text');
});

it('never shows the full token of a new tap', async () => {
  const scanner = {
    firehoseCreateTap: async (name: string) => ({ id: 'tap-1', name, token: 'MADE-UP-TOKEN', token_prefix: 'MADE' }),
  };

  const reply = await callTool(registerFirehoseManageTapsTool, scanner, { action: 'create', name: 'demo' });

  expect(reply).toContain('MADE...');
  expect(reply).not.toContain('MADE-UP-TOKEN');
});

it('keeps the events already received when the Firehose stream times out', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('event: update\ndata: {"matched_at":"now"}\n\n'));
      setTimeout(() => controller.error(new DOMException('timed out', 'TimeoutError')), 10);
    },
  }));
  try {
    expect(await new FirehoseClient().consumeStream('made-up', { timeout: 1 })).toHaveLength(1);
  } finally {
    globalThis.fetch = realFetch;
  }
});
