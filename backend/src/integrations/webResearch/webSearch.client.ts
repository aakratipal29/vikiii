import { env } from '../../config/env.js';

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  provider: 'tavily' | 'wikipedia_public';
}

/**
 * Executes a real web search using Tavily when WEB_SEARCH_API_KEY is configured,
 * or falls back to Wikipedia's public REST search API (real HTTP call, never mocked).
 */
export async function searchWeb(
  query: string,
  limit = 5
): Promise<{ results: WebSearchResult[]; provider: 'tavily' | 'wikipedia_public' }> {
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    return { results: [], provider: env.WEB_SEARCH_API_KEY ? 'tavily' : 'wikipedia_public' };
  }

  if (env.WEB_SEARCH_API_KEY) {
    const resp = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: env.WEB_SEARCH_API_KEY,
        query: cleanQuery,
        max_results: Math.min(limit, 10),
        include_answer: false,
      }),
    });

    if (!resp.ok) {
      throw new Error(`Tavily search failed with HTTP ${resp.status}`);
    }

    const data = (await resp.json()) as {
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };

    return {
      provider: 'tavily',
      results: (data.results ?? []).map((r) => ({
        title: r.title ?? 'Untitled Result',
        url: r.url ?? '',
        snippet: r.content ?? '',
        provider: 'tavily',
      })),
    };
  }

  // Real public Wikipedia OpenSearch/Query API fallback (zero API key required)
  const url = new URL('https://en.wikipedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('list', 'search');
  url.searchParams.set('srsearch', cleanQuery);
  url.searchParams.set('srlimit', String(Math.min(limit, 8)));
  url.searchParams.set('format', 'json');
  url.searchParams.set('utf8', '1');

  const resp = await fetch(url.toString(), {
    headers: { 'User-Agent': 'VikiiiAssistant/1.0' },
  });

  if (!resp.ok) {
    throw new Error(`Wikipedia search failed with HTTP ${resp.status}`);
  }

  const data = (await resp.json()) as {
    query?: {
      search?: Array<{ pageid: number; title: string; snippet: string }>;
    };
  };

  const results: WebSearchResult[] = (data.query?.search ?? []).map((item) => ({
    title: item.title,
    url: `https://en.wikipedia.org/?curid=${item.pageid}`,
    snippet: item.snippet.replace(/<[^>]+>/g, ''),
    provider: 'wikipedia_public',
  }));

  return { provider: 'wikipedia_public', results };
}
