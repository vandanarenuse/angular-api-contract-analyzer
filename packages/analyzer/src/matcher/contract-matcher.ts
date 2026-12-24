import type {
  AnalysisSummary,
  ApiCall,
  ContractAnalysisReport,
  HttpMethod,
  MatchResult,
  OpenApiAnalysisResult,
  OpenApiOperation,
  SourceAnalysisResult,
} from '../core/types.js';

export interface MatchOptions {
  baseUrlPrefixes?: string[];
  ignoreTrailingSlash?: boolean;
}

/**
 * Compares extracted Angular HttpClient calls against normalized OpenAPI operations.
 */
export function matchContracts(
  source: SourceAnalysisResult,
  openapi: OpenApiAnalysisResult,
  options: MatchOptions = {}
): ContractAnalysisReport {
  const prefixes = buildPrefixList(options.baseUrlPrefixes ?? [], openapi.servers);
  const ignoreTrailingSlash = options.ignoreTrailingSlash ?? true;

  const results: MatchResult[] = source.apiCalls.map((apiCall) =>
    matchSingleCall(apiCall, openapi.operations, prefixes, ignoreTrailingSlash)
  );

  const summary = buildSummary(results);

  return {
    summary,
    results,
    openapi,
    source,
    disclaimer:
      'Static path and HTTP method matching only. Endpoint mapping does not validate request/response payloads, headers, or runtime authorization.',
  };
}

function buildPrefixList(explicit: string[], serverUrls: string[]): string[] {
  const all = new Set<string>(explicit);
  for (const server of serverUrls) {
    all.add(server);
    if (/^https?:\/\//i.test(server)) {
      try {
        const parsed = new URL(server);
        if (parsed.pathname && parsed.pathname !== '/') {
          all.add(parsed.pathname);
        }
      } catch {
        // Ignore malformed server URLs
      }
    }
  }
  return [...all]
    .map((p) => (p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p))
    .filter((p) => p !== '' && p !== '/')
    .sort((a, b) => b.length - a.length);
}

function safeDecodeSegment(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

function normalizePathEncoding(rawPath: string): string {
  const leadingSlash = rawPath.startsWith('/');
  const segs = rawPath.split('/').filter((s, idx) => !(idx === 0 && s === ''));
  const decoded = segs.map((s) => (s.startsWith('{') && s.endsWith('}') ? s : safeDecodeSegment(s)));
  return (leadingSlash ? '/' : '') + decoded.join('/');
}

function stripBasePrefix(rawPath: string, prefixes: string[]): string {
  for (const prefix of prefixes) {
    if (prefix && rawPath.startsWith(prefix)) {
      const stripped = rawPath.slice(prefix.length);
      return stripped.startsWith('/') ? stripped : `/${stripped}`;
    }
  }
  // If full URL still has scheme://host, extract pathname
  if (/^https?:\/\//i.test(rawPath)) {
    try {
      const parsed = new URL(rawPath);
      return parsed.pathname;
    } catch {
      return rawPath;
    }
  }
  return rawPath;
}

function normalizeFrontendPath(rawPath: string, prefixes: string[], ignoreTrailingSlash: boolean): string {
  let cleaned = stripBasePrefix(rawPath, prefixes);
  cleaned = normalizePathEncoding(cleaned);
  if (ignoreTrailingSlash && cleaned.length > 1 && cleaned.endsWith('/')) {
    cleaned = cleaned.slice(0, -1);
  }
  return cleaned;
}

function isParameterizedSegmentMatch(
  frontendPath: string,
  openApiPath: string,
  ignoreTrailingSlash: boolean
): boolean {
  if (!ignoreTrailingSlash) {
    const fTrailing = frontendPath.length > 1 && frontendPath.endsWith('/');
    const oTrailing = openApiPath.length > 1 && openApiPath.endsWith('/');
    if (fTrailing !== oTrailing) return false;
  }

  const fSegs = frontendPath.split('/').filter(Boolean);
  const oSegs = normalizePathEncoding(openApiPath).split('/').filter(Boolean);
  if (fSegs.length !== oSegs.length) return false;

  let hasParamSegment = false;
  for (let i = 0; i < fSegs.length; i++) {
    const f = fSegs[i]!;
    const o = oSegs[i]!;
    const oIsParam = o.startsWith('{') && o.endsWith('}');
    const fIsParam = f.startsWith('{') && f.endsWith('}');
    if (oIsParam || fIsParam) {
      hasParamSegment = true;
      continue;
    }
    if (f !== o) {
      return false;
    }
  }
  return hasParamSegment;
}

function matchSingleCall(
  apiCall: ApiCall,
  operations: OpenApiOperation[],
  prefixes: string[],
  ignoreTrailingSlash: boolean
): MatchResult {
  if (apiCall.resolutionStatus === 'unresolved' || apiCall.normalizedPath === null) {
    return {
      apiCall,
      classification: 'unresolved',
      matchedOperation: null,
      availableMethods: [],
      explanation: `Call could not be statically resolved (${apiCall.notes.join(' ') || 'dynamic expression'}). Not classified as undocumented.`,
    };
  }

  const candidatePath = normalizeFrontendPath(apiCall.normalizedPath, prefixes, ignoreTrailingSlash);

  // 1. Exact literal path + method check
  const exactPathOps = operations.filter((op) => {
    const opPath = ignoreTrailingSlash && op.path.length > 1 && op.path.endsWith('/') ? op.path.slice(0, -1) : op.path;
    return opPath === candidatePath;
  });

  if (exactPathOps.length > 0) {
    const exactMethodMatch = exactPathOps.find((op) => op.method === apiCall.httpMethod);
    if (exactMethodMatch) {
      const isParameterized =
        apiCall.resolutionStatus === 'parameterized' || /\{[^}]+\}/.test(candidatePath);
      const classification = isParameterized ? 'matched-parameterized' : 'matched-exact';
      return {
        apiCall,
        classification,
        matchedOperation: exactMethodMatch,
        availableMethods: exactPathOps.map((o) => o.method),
        explanation: isParameterized
          ? `Parameterized match: ${apiCall.httpMethod} ${candidatePath} matches OpenAPI template "${exactMethodMatch.path}".`
          : `Exact match: ${apiCall.httpMethod} ${candidatePath} matches OpenAPI "${exactMethodMatch.path}".`,
      };
    }
    const available = exactPathOps.map((o) => o.method);
    return {
      apiCall,
      classification: 'method-mismatch',
      matchedOperation: null,
      availableMethods: available,
      explanation: `Path "${candidatePath}" exists in OpenAPI, but method ${apiCall.httpMethod} is not documented (available: ${available.join(', ')}).`,
    };
  }

  // 2. Parameterized path match
  const paramPathOps = operations.filter((op) =>
    isParameterizedSegmentMatch(candidatePath, op.path, ignoreTrailingSlash)
  );
  if (paramPathOps.length > 0) {
    const matchingMethodOps = paramPathOps.filter((op) => op.method === apiCall.httpMethod);
    const paramMethodMatch = matchingMethodOps[0];
    if (paramMethodMatch) {
      const ambiguityNote =
        matchingMethodOps.length > 1
          ? ` (Warning: ambiguous match across ${matchingMethodOps.length} OpenAPI operations: ${matchingMethodOps.map((o) => o.path).join(', ')})`
          : '';
      return {
        apiCall,
        classification: 'matched-parameterized',
        matchedOperation: paramMethodMatch,
        availableMethods: paramPathOps.map((o) => o.method),
        explanation: `Parameterized match: ${apiCall.httpMethod} ${candidatePath} matches OpenAPI template "${paramMethodMatch.path}".${ambiguityNote}`,
      };
    }
    const available = paramPathOps.map((o) => o.method);
    return {
      apiCall,
      classification: 'method-mismatch',
      matchedOperation: null,
      availableMethods: available,
      explanation: `Parameterized path "${candidatePath}" matches OpenAPI template "${paramPathOps[0]!.path}", but method ${apiCall.httpMethod} is not documented (available: ${available.join(', ')}).`,
    };
  }

  // 3. Undocumented endpoint
  return {
    apiCall,
    classification: 'undocumented',
    matchedOperation: null,
    availableMethods: [],
    explanation: `No OpenAPI operation matched ${apiCall.httpMethod} ${candidatePath}.`,
  };
}

function buildSummary(results: MatchResult[]): AnalysisSummary {
  let matchedExact = 0;
  let matchedParameterized = 0;
  let methodMismatches = 0;
  let undocumented = 0;
  let unresolved = 0;

  for (const r of results) {
    switch (r.classification) {
      case 'matched-exact':
        matchedExact++;
        break;
      case 'matched-parameterized':
        matchedParameterized++;
        break;
      case 'method-mismatch':
        methodMismatches++;
        break;
      case 'undocumented':
        undocumented++;
        break;
      case 'unresolved':
        unresolved++;
        break;
    }
  }

  const totalCalls = results.length;
  const resolvableCalls = totalCalls - unresolved;
  const matched = matchedExact + matchedParameterized;
  const mappingCoveragePercent =
    resolvableCalls === 0 ? 0 : Math.round((matched / resolvableCalls) * 10000) / 100;

  return {
    totalCalls,
    resolvableCalls,
    matchedExact,
    matchedParameterized,
    methodMismatches,
    undocumented,
    unresolved,
    mappingCoveragePercent,
  };
}
