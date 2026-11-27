import { GoogleGenAI } from '@google/genai';

export interface ModelDiscoveryStatus {
  configured: boolean;
  activeModel: string;
  candidateModels: string[];
  discoveredFreeModels: string[];
  blockedModels: Array<{ model: string; reason: string; until: number }>;
  lastDiscoveryAt: string | null;
  discoverySource: 'live-api' | 'fallback-seeds' | 'unconfigured';
}

// Verified free-tier fallback models (never deprecated 1.x / 2.0, never paid-only tiers)
const CURATED_FREE_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
] as const;

const DISCOVERY_TTL_MS = 6 * 60 * 60 * 1000; // Re-scan Google models every 6 hours
const BLOCK_TTL_MS = 6 * 60 * 60 * 1000; // Cooldown for paid-only / 404 models
const RATE_LIMIT_COOLDOWN_MS = 90 * 1000; // Short cooldown for transient RPM 429s

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Deprecated / prohibited legacy model families
const DEPRECATED_MODEL_REGEX =
  /^gemini-(?:1(?:\.\d+)?|2\.0)(?:[-_.]|$)|^gemini-pro(?:$|[-_.])|^gemini-ultra(?:$|[-_.])|^gemini-exp-(?:1114|1121|1206)/i;

// Known paid-only tiers/codenames & non-text/chat specialized modalities
const PAID_OR_NON_CHAT_REGEX =
  /(?:^|[-_.])(pro|ultra|max|carbon|neon|argon|krypton|xenon|radon|deep-?think|nano-?banana|image|imagen|tts|live|audio|transcribe|embedding|embed|omni|veo|genie|lyria|decision|aqa|robotics|computer-?use|vision|tuning|customtools|moderation|safety|shield)(?:$|[-_.])/i;

// Lightweight tier indicators (ranked slightly below free flagship of the same version)
const LITE_TIER_REGEX = /(?:^|[-_.])(lite|mini|nano|micro|small)(?:$|[-_.])/i;

export function normalizeModelId(rawName: string): string {
  return String(rawName || '')
    .trim()
    .replace(/^models\//i, '');
}

export function isDeprecatedModel(modelId: string): boolean {
  return DEPRECATED_MODEL_REGEX.test(modelId);
}

export function isPaidOrSpecializedModel(modelId: string): boolean {
  return PAID_OR_NON_CHAT_REGEX.test(modelId);
}

/**
 * Determines whether a discovered Google model ID is eligible as a free-tier
 * general text/multimodal model. Works even when Google introduces brand-new
 * version numbers or codenames (e.g. gemini-4-hydrogen, gemini-5-spark, etc.).
 */
export function isEligibleFreeGeminiModel(
  rawName: string,
  supportedActions?: string[]
): boolean {
  const modelId = normalizeModelId(rawName);
  if (!modelId) return false;

  // Must belong to the Gemini family
  if (!/^gemini-/i.test(modelId)) return false;

  // Must support generateContent if action metadata is present
  if (Array.isArray(supportedActions) && supportedActions.length > 0) {
    const supportsGenerate = supportedActions.some(
      (action) => String(action).toLowerCase() === 'generatecontent'
    );
    if (!supportsGenerate) return false;
  }

  if (isDeprecatedModel(modelId)) return false;
  if (isPaidOrSpecializedModel(modelId)) return false;

  return true;
}

/**
 * Extracts a YYYYMM numeric release date if embedded in a model ID
 * (e.g. -05-2026, -2026-05, -09-2025, -202509) for tie-breaking newer snapshots.
 */
function extractReleaseDateScore(modelId: string): number {
  const ymdMatch = modelId.match(/(?:^|[-_.])(202\d|203\d)[-_. ]?(0[1-9]|1[0-2])(?:[-_. ]?(0[1-9]|[12]\d|3[01]))?/);
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10);
    const month = parseInt(ymdMatch[2], 10);
    const day = ymdMatch[3] ? parseInt(ymdMatch[3], 10) : 1;
    return (year - 2020) * 400 + month * 32 + day;
  }

  const mmyyyyMatch = modelId.match(/(?:^|[-_.])(0[1-9]|1[0-2])[-_.](202\d|203\d)(?:$|[-_.])/);
  if (mmyyyyMatch) {
    const month = parseInt(mmyyyyMatch[1], 10);
    const year = parseInt(mmyyyyMatch[2], 10);
    return (year - 2020) * 400 + month * 32;
  }

  return 0;
}

/**
 * Ranks free-tier Gemini models from newest/strongest to oldest/fallback.
 * Handles both numeric versions with classic names (gemini-3.8-flash),
 * element/codename schemes (gemini-4-hydrogen, gemini-5-helium), and
 * unversioned rolling aliases (gemini-flash-latest) or brand-new names.
 */
export function scoreFreeGeminiModel(modelId: string): number {
  const lower = normalizeModelId(modelId).toLowerCase();
  let score = 0;

  // 1. Parse semantic version number if present: gemini-<major>(.<minor>)?
  const versionMatch = lower.match(/^gemini-(\d+)(?:\.(\d+))?(?:$|[-_.])/);
  if (versionMatch) {
    const major = parseInt(versionMatch[1], 10);
    const minor = versionMatch[2] ? parseInt(versionMatch[2], 10) : 0;
    score += major * 10000 + minor * 1000;
  } else if (lower === 'gemini-flash-latest') {
    // Evergreen rolling alias — strong fallback right below explicit Gemini 4+ flagships
    score += 39500;
  } else if (lower === 'gemini-flash-lite-latest') {
    score += 38500;
  } else if (lower.endsWith('-latest')) {
    // Any new rolling free alias Google might introduce (e.g. gemini-hydrogen-latest)
    score += 40500;
  } else {
    // Brand-new unversioned Gemini codename (e.g. gemini-nova / gemini-spark)
    score += 40200;
  }

  // 2. Tier preference within the same version
  if (LITE_TIER_REGEX.test(lower)) {
    score += 150;
  } else {
    // Free flagship tier (hydrogen, flash, or any new non-lite free codename)
    score += 300;
  }

  // 3. Stability preference: stable > preview > exp
  if (/(?:^|[-_.])(exp|experimental)(?:$|[-_.])/.test(lower)) {
    score += 10;
  } else if (/(?:^|[-_.])preview(?:$|[-_.])/.test(lower)) {
    score += 45;
  } else {
    score += 90;
  }

  // 4. Verified free baseline tie-breaker
  if (lower === 'gemini-4-hydrogen') {
    score += 25;
  } else if (lower === 'gemini-3.1-flash-lite') {
    score += 15;
  }

  // 5. Release date tie-breaker (scaled small so it never overrides major.minor version)
  const dateScore = extractReleaseDateScore(lower);
  if (dateScore > 0) {
    score += Math.min(dateScore / 100, 40);
  }

  return score;
}

interface ClassifiedError {
  isApiKeyError: boolean;
  isPaidOrUnavailableModel: boolean;
  isTransientRateLimit: boolean;
  isTransientServer: boolean;
  reason: string;
}

function classifyGeminiError(err: any): ClassifiedError {
  const status = Number(err?.status || err?.statusCode || err?.code || 0);
  const rawMessage = String(err?.message || err || '');
  const lower = rawMessage.toLowerCase();

  const isApiKeyError =
    status === 401 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('unauthenticated') ||
    lower.includes('invalid api key');

  // Paid-tier detection on free keys: Google returns 429 with limit: 0 / billing required,
  // or 403 PERMISSION_DENIED, or 404 NOT_FOUND for unavailable/unreleased models.
  const hasZeroQuotaLimit =
    /limit\s*[:=]\s*0\b/i.test(rawMessage) ||
    /"quota_limit_value"\s*:\s*"0"/i.test(rawMessage) ||
    lower.includes('free_tier_requests') && lower.includes('limit: 0');

  const isPaidOrUnavailableModel =
    !isApiKeyError &&
    (status === 404 ||
      status === 403 ||
      lower.includes('not_found') ||
      lower.includes('is not found') ||
      lower.includes('not supported for generatecontent') ||
      lower.includes('permission_denied') ||
      lower.includes('billing') ||
      lower.includes('paid tier') ||
      lower.includes('not available on the free') ||
      ((status === 429 || lower.includes('resource_exhausted')) && hasZeroQuotaLimit));

  const isTransientRateLimit =
    !isPaidOrUnavailableModel &&
    (status === 429 ||
      lower.includes('429') ||
      lower.includes('resource_exhausted') ||
      lower.includes('rate limit') ||
      lower.includes('quota'));

  const isTransientServer =
    status === 503 ||
    status === 502 ||
    status === 504 ||
    status === 500 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('high demand') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout');

  let reason = 'unknown';
  if (isApiKeyError) reason = 'invalid_api_key';
  else if (hasZeroQuotaLimit || status === 403 || lower.includes('billing')) reason = 'paid_or_restricted_model';
  else if (status === 404 || lower.includes('not_found')) reason = 'model_not_found';
  else if (isTransientRateLimit) reason = 'temporary_rate_limit';
  else if (isTransientServer) reason = 'server_overloaded';

  return {
    isApiKeyError,
    isPaidOrUnavailableModel,
    isTransientRateLimit,
    isTransientServer,
    reason,
  };
}

/**
 * Strips parameters deprecated on Gemini 4+ models (temperature, topP, topK,
 * candidateCount, thinkingBudget) while preserving valid config fields.
 */
function sanitizeConfigForModel(modelId: string, config?: Record<string, any>): Record<string, any> | undefined {
  if (!config) return undefined;
  const versionMatch = modelId.toLowerCase().match(/^gemini-(\d+)/);
  const major = versionMatch ? parseInt(versionMatch[1], 10) : 0;

  if (major >= 4) {
    const sanitized: Record<string, any> = { ...config };
    delete sanitized.temperature;
    delete sanitized.topP;
    delete sanitized.topK;
    delete sanitized.candidateCount;
    if (sanitized.thinkingConfig && 'thinkingBudget' in sanitized.thinkingConfig) {
      const { thinkingBudget: _removed, ...restThinking } = sanitized.thinkingConfig;
      if (Object.keys(restThinking).length > 0) {
        sanitized.thinkingConfig = restThinking;
      } else {
        delete sanitized.thinkingConfig;
      }
    }
    return sanitized;
  }

  return config;
}

class GeminiFreeModelManager {
  private cachedClient: GoogleGenAI | null = null;
  private cachedApiKey = '';

  private discoveredModels: string[] = [];
  private lastDiscoveryTs = 0;
  private discoverySource: 'live-api' | 'fallback-seeds' | 'unconfigured' = 'unconfigured';
  private discoveryInFlight: Promise<string[]> | null = null;

  private activeModel: string = CURATED_FREE_MODELS[0];
  private blockedModels = new Map<string, { until: number; reason: string }>();

  getClient(): GoogleGenAI | null {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return null;
    }
    if (this.cachedClient && this.cachedApiKey === apiKey) {
      return this.cachedClient;
    }
    this.cachedApiKey = apiKey;
    this.cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    return this.cachedClient;
  }

  private getConfiguredOverrideModel(): string | null {
    const envModel = normalizeModelId(process.env.GEMINI_MODEL_NAME || '');
    if (!envModel) return null;
    if (isDeprecatedModel(envModel) || isPaidOrSpecializedModel(envModel)) {
      console.warn(
        `[GeminiAutoUpdate] Bo qua GEMINI_MODEL_NAME="${envModel}" vi khong thuoc nhom model mien phi hop le.`
      );
      return null;
    }
    return envModel;
  }

  private pruneExpiredBlocks(): void {
    const now = Date.now();
    for (const [model, entry] of this.blockedModels.entries()) {
      if (entry.until <= now) {
        this.blockedModels.delete(model);
      }
    }
  }

  private isBlocked(modelId: string): boolean {
    const entry = this.blockedModels.get(modelId);
    if (!entry) return false;
    if (entry.until <= Date.now()) {
      this.blockedModels.delete(modelId);
      return false;
    }
    return true;
  }

  private blockModel(modelId: string, reason: string, ttlMs: number): void {
    this.blockedModels.set(modelId, {
      until: Date.now() + ttlMs,
      reason,
    });
  }

  /**
   * Queries Google's live Models API to discover newly released free-tier Gemini
   * models (including models with brand-new naming conventions), ranks them,
   * and caches the result.
   */
  async discoverFreeModels(forceRefresh = false): Promise<string[]> {
    const ai = this.getClient();
    if (!ai) {
      this.discoverySource = 'unconfigured';
      return [...CURATED_FREE_MODELS];
    }

    const now = Date.now();
    if (
      !forceRefresh &&
      this.lastDiscoveryTs > 0 &&
      now - this.lastDiscoveryTs < DISCOVERY_TTL_MS &&
      this.discoveredModels.length > 0
    ) {
      return this.getRankedCandidateModels();
    }

    if (this.discoveryInFlight) {
      return this.discoveryInFlight;
    }

    this.discoveryInFlight = (async () => {
      try {
        const found = new Set<string>();
        const pager = await ai.models.list({ config: { pageSize: 100 } });
        let count = 0;
        for await (const model of pager) {
          count++;
          const rawName = (model as any)?.name || '';
          const actions: string[] | undefined =
            (model as any)?.supportedActions || (model as any)?.supportedGenerationMethods;

          if (isEligibleFreeGeminiModel(rawName, actions)) {
            found.add(normalizeModelId(rawName));
          }
          // Safety cap against runaway pagination
          if (count >= 300) break;
        }

        const rankedLive = Array.from(found).sort(
          (a, b) => scoreFreeGeminiModel(b) - scoreFreeGeminiModel(a)
        );

        this.discoveredModels = rankedLive;
        this.lastDiscoveryTs = Date.now();
        this.discoverySource = rankedLive.length > 0 ? 'live-api' : 'fallback-seeds';

        const merged = this.getRankedCandidateModels();
        if (merged.length > 0 && !this.isBlocked(merged[0])) {
          this.activeModel = merged[0];
        }

        console.log(
          `[GeminiAutoUpdate] Da quet ${count} model tu Google. Chon uu tien mien phi: ${merged.slice(0, 5).join(', ')}`
        );
        return merged;
      } catch (err: any) {
        console.warn(
          '[GeminiAutoUpdate] Khong the lay danh sach model truc tuyen, dung danh sach mien phi du phong:',
          err?.message || err
        );
        this.lastDiscoveryTs = Date.now() - DISCOVERY_TTL_MS + 5 * 60 * 1000; // Retry in 5 min
        this.discoverySource = 'fallback-seeds';
        return this.getRankedCandidateModels();
      } finally {
        this.discoveryInFlight = null;
      }
    })();

    return this.discoveryInFlight;
  }

  /**
   * Returns deduplicated, score-sorted candidate free models combining:
   * optional env override -> live-discovered free models -> curated verified free seeds.
   */
  getRankedCandidateModels(): string[] {
    this.pruneExpiredBlocks();

    const pool = new Set<string>();
    for (const m of this.discoveredModels) pool.add(m);
    for (const m of CURATED_FREE_MODELS) pool.add(m);

    const sorted = Array.from(pool).sort(
      (a, b) => scoreFreeGeminiModel(b) - scoreFreeGeminiModel(a)
    );

    const envOverride = this.getConfiguredOverrideModel();
    if (envOverride) {
      return [envOverride, ...sorted.filter((m) => m !== envOverride)];
    }

    return sorted;
  }

  /**
   * Executes generateContent against the newest working free Gemini model.
   * Automatically skips paid-only / 404 newly-named models on first failure
   * and self-heals to the next verified free model.
   */
  async generateContentWithAutoFreeModel(requestPayload: {
    contents: any;
    config?: Record<string, any>;
  }): Promise<{ response: any; model: string }> {
    const ai = this.getClient();
    if (!ai) {
      throw new Error('GEMINI_API_KEY is not configured on the server.');
    }

    // Trigger lazy discovery (or background refresh if stale)
    if (this.lastDiscoveryTs === 0) {
      await this.discoverFreeModels(false);
    } else if (Date.now() - this.lastDiscoveryTs >= DISCOVERY_TTL_MS) {
      void this.discoverFreeModels(true);
    }

    const allCandidates = this.getRankedCandidateModels();
    const available = allCandidates.filter((m) => !this.isBlocked(m));
    const candidatesToTry = available.length > 0 ? available : [...CURATED_FREE_MODELS];

    // Put the last known working active model first if it's still the highest unblocked
    // or if we already verified it works and no newer unblocked model exists ahead of it.
    let lastError: any = null;
    let triedTransientRetry = false;

    for (const model of candidatesToTry) {
      const sanitizedConfig = sanitizeConfigForModel(model, requestPayload.config);
      try {
        const response = await ai.models.generateContent({
          contents: requestPayload.contents,
          config: sanitizedConfig,
          model,
        });
        this.activeModel = model;
        return { response, model };
      } catch (err: any) {
        lastError = err;
        const info = classifyGeminiError(err);

        if (info.isApiKeyError) {
          throw err;
        }

        if (info.isPaidOrUnavailableModel) {
          console.warn(
            `[GeminiAutoUpdate] Tu dong loai bo "${model}" (${info.reason}) va chuyen sang model mien phi khac.`
          );
          this.blockModel(model, info.reason, BLOCK_TTL_MS);
          continue;
        }

        if (info.isTransientRateLimit) {
          this.blockModel(model, info.reason, RATE_LIMIT_COOLDOWN_MS);
          await sleep(250);
          continue;
        }

        if (info.isTransientServer) {
          if (!triedTransientRetry) {
            triedTransientRetry = true;
            await sleep(400);
            try {
              const retryResponse = await ai.models.generateContent({
                contents: requestPayload.contents,
                config: sanitizedConfig,
                model,
              });
              this.activeModel = model;
              return { response: retryResponse, model };
            } catch (retryErr: any) {
              lastError = retryErr;
            }
          }
          continue;
        }

        // Unknown / payload-specific error (e.g. malformed schema or input): try next model once
        console.warn(`[GeminiAutoUpdate] Loi khi goi "${model}":`, err?.message || err);
      }
    }

    throw lastError || new Error('Khong tim thay phien ban Gemini mien phi kha dung.');
  }

  getStatus(): ModelDiscoveryStatus {
    this.pruneExpiredBlocks();
    const configured = !!this.getClient();
    const candidates = this.getRankedCandidateModels();
    const active =
      candidates.find((m) => !this.isBlocked(m)) || this.activeModel || CURATED_FREE_MODELS[0];

    return {
      configured,
      activeModel: active,
      candidateModels: candidates.slice(0, 8),
      discoveredFreeModels: this.discoveredModels.slice(0, 12),
      blockedModels: Array.from(this.blockedModels.entries()).map(([model, v]) => ({
        model,
        reason: v.reason,
        until: v.until,
      })),
      lastDiscoveryAt: this.lastDiscoveryTs ? new Date(this.lastDiscoveryTs).toISOString() : null,
      discoverySource: configured ? this.discoverySource : 'unconfigured',
    };
  }
}

export const geminiModelManager = new GeminiFreeModelManager();
